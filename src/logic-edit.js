import { useState, useEffect, useCallback, useRef } from '@wordpress/element';
import { useBlockProps } from '@wordpress/block-editor';
import { Button } from '@wordpress/components';
import { select, dispatch } from '@wordpress/data';
import apiFetch from '@wordpress/api-fetch';
import GraphEditor from './components/graphEditor';
import { v4 as uuid } from 'uuid';

// editorId -> clientId of the logic block that owns it in this editor
// session. A block that shows up later with an id another LIVE block already
// owns is a copy (Duplicate, copy/paste, pattern insert): it gets its own id,
// so the two never share a runtime scope, server-side lookup or working copy.
const editorIdOwners = new Map();

// Numeric id of the edited post. The Site Editor uses string ids for
// templates ("theme//slug"); their database id is wp_id.
const currentPostId = () => {
    const editor = select('core/editor');
    const id = editor?.getCurrentPostId?.();
    if (Number(id) > 0) return Number(id);
    const wpId = Number(editor?.getCurrentPost?.()?.wp_id);
    return wpId > 0 ? wpId : 0;
};

// Each block regenerates at most once: a pathological setup can never loop.
const regeneratedClients = new Set();

const isInsideSyncedPattern = (clientId) => {
    try {
        const parents = select('core/block-editor').getBlockParentsByBlockName(clientId, 'core/block');
        return Array.isArray(parents) && parents.length > 0;
    } catch (error) {
        return false;
    }
};

const blockExists = (clientId) => {
    try {
        return Boolean(select('core/block-editor').getBlock(clientId));
    } catch (error) {
        return false;
    }
};

const extractOutputConfigs = (state) => {
    const outputConfigs = {};
    if (state && Array.isArray(state.elements)) {
        state.elements.forEach((el) => {
            if (el && el.type === 'output' && el.data?.selectedElement) {
                outputConfigs[el.data.selectedElement] = {
                    executeOnLoad: el.data.executeOnLoad !== false,
                };
            }
        });
    }
    return outputConfigs;
};


// ---------------------------------------------------------------------------
// Element ids of a preset copy
//
// A preset is a Container of element blocks followed by this Logic block, and
// its graph targets those elements by their fixed ids (sliderId, ...). When
// the same preset (or the old version of it) is already on the page, a second
// copy would share those ids: the graph of either copy would read and write
// the FIRST element with each id, and the copy "does nothing". So when this
// Logic block is new on the page (inserted / pasted / duplicated), the ids in
// the Container right before it that are already used elsewhere on the page
// get a suffix, and this block's graph is rewritten to the new ids.
// ---------------------------------------------------------------------------
const ELEMENT_ID_KEYS = ['sliderId', 'containerId', 'groupId', 'listId'];

const collectBlockIds = (block, into) => {
    const attrs = block?.attributes || {};
    ELEMENT_ID_KEYS.forEach((key) => {
        if (typeof attrs[key] === 'string' && attrs[key]) into.push(attrs[key]);
    });
    ['items', 'buttons'].forEach((key) => {
        (Array.isArray(attrs[key]) ? attrs[key] : []).forEach((item) => {
            if (item && typeof item.id === 'string' && item.id) into.push(item.id);
        });
    });
    (block?.innerBlocks || []).forEach((inner) => collectBlockIds(inner, into));
    return into;
};

const replaceIdsDeep = (value, map) => {
    if (typeof value === 'string') return Object.prototype.hasOwnProperty.call(map, value) ? map[value] : value;
    if (Array.isArray(value)) return value.map((item) => replaceIdsDeep(item, map));
    if (value && typeof value === 'object') {
        const next = {};
        Object.keys(value).forEach((key) => {
            const nextKey = Object.prototype.hasOwnProperty.call(map, key) ? map[key] : key;
            next[nextKey] = replaceIdsDeep(value[key], map);
        });
        return next;
    }
    return value;
};

const renameBlockIds = (block, map) => {
    const attrs = block.attributes || {};
    const changes = {};
    ELEMENT_ID_KEYS.forEach((key) => {
        if (typeof attrs[key] === 'string' && map[attrs[key]]) changes[key] = map[attrs[key]];
    });
    ['items', 'buttons'].forEach((key) => {
        if (Array.isArray(attrs[key]) && attrs[key].some((item) => item && map[item.id])) {
            changes[key] = attrs[key].map((item) => (item && map[item.id] ? { ...item, id: map[item.id] } : item));
        }
    });
    if (Object.keys(changes).length) dispatch('core/block-editor').updateBlockAttributes(block.clientId, changes);
    (block.innerBlocks || []).forEach((inner) => renameBlockIds(inner, map));
};


/**
 * Renames id string literals in a compiled formula, including inside loop
 * bodies, which the editor encodes as char codes: __nodeFormulaBody([..]).
 */
export const renameIdsInFormula = (formula, map) => {
    const renameLiterals = (text) => text.replace(/"((?:[^"\\]|\\.)*)"/g, (match, inner) => (
        Object.prototype.hasOwnProperty.call(map, inner) ? JSON.stringify(map[inner]) : match
    ));
    const renameBodies = (text) => text.replace(/__nodeFormulaBody\(\[([\d,\s]*)\]\)/g, (match, codes) => {
        const body = codes.split(',').filter((code) => code.trim() !== '').map((code) => String.fromCharCode(Number(code))).join('');
        const next = renameBodies(renameLiterals(body));
        return `__nodeFormulaBody([${Array.from(next).map((char) => char.charCodeAt(0)).join(',')}])`;
    });
    return renameLiterals(renameBodies(formula));
};

/**
 * Returns the attribute changes for this Logic block (graph rewritten to the
 * new ids), after renaming the colliding ids of its preset Container; or null
 * when nothing collides.
 */
export const dedupePresetElementIds = (clientId, attributes) => {
    try {
        const store = select('core/block-editor');
        const rootId = store.getBlockRootClientId(clientId) || '';
        const order = store.getBlockOrder(rootId);
        const index = order.indexOf(clientId);
        const container = index > 0 ? store.getBlock(order[index - 1]) : null;
        if (!container || container.name !== 'custom/nodelogic-preset-container') return null;

        const ownIds = new Set(collectBlockIds(container, []));
        const otherIds = new Set();
        const walk = (blocks) => (blocks || []).forEach((block) => {
            if (block.clientId === container.clientId) return;
            collectBlockIds({ attributes: block.attributes }, []).forEach((id) => otherIds.add(id));
            walk(block.innerBlocks);
        });
        walk(store.getBlocks());

        const suffix = uuid().replace(/-/g, '').slice(0, 4);
        const map = {};
        ownIds.forEach((id) => {
            if (otherIds.has(id)) map[id] = `${id}_${suffix}`;
        });
        if (!Object.keys(map).length) return null;

        renameBlockIds(container, map);
        const formula = renameIdsInFormula(String(attributes.formula || ''), map);
        return {
            graphState: attributes.graphState ? { ...replaceIdsDeep(attributes.graphState, map), formula } : attributes.graphState,
            formula,
            outputConfigs: replaceIdsDeep(attributes.outputConfigs || {}, map),
            compiledGraphHash: '',
        };
    } catch (error) {
        return null;
    }
};

export default function LogicEdit({ attributes = {}, setAttributes, clientId }) {
    const { editorId, graphState, graphHistory, graphHistoryLimit, compiledGraphHash = '', formula: savedFormula = '' } = attributes;
    const [isModalOpen, setIsModalOpen] = useState(false);
    const hasUnpublishedRef = useRef(false);

    useEffect(() => {
        if (!editorId) {
            // New on the page (pattern / preset insert, paste).
            setAttributes({ editorId: uuid(), ...(dedupePresetElementIds(clientId, attributes) || {}) });
            return;
        }
        const owner = editorIdOwners.get(editorId);
        if (
            owner
            && owner !== clientId
            && blockExists(owner)
            && !isInsideSyncedPattern(clientId)
            && !regeneratedClients.has(clientId)
        ) {
            regeneratedClients.add(clientId);
            // A copy of a logic block that is already on the page (Duplicate).
            setAttributes({ editorId: uuid(), ...(dedupePresetElementIds(clientId, attributes) || {}) });
            return;
        }
        if (!owner || !blockExists(owner)) {
            editorIdOwners.set(editorId, clientId);
        }
    }, [editorId, clientId, setAttributes]);

    // Save Graph: MAIN (graphState + compiled formula) and its version
    // history change in ONE attribute update, so they can never disagree.
    const handlePublish = useCallback(({ state, history, historyLimit }) => {
        setAttributes({
            graphState: state,
            formula: state.formula,
            outputConfigs: extractOutputConfigs(state),
            graphHistory: history,
            graphHistoryLimit: historyLimit,
        });
        return true;
    }, [setAttributes]);

    const handleHistoryLimitChange = useCallback((limit) => {
        setAttributes({ graphHistoryLimit: limit });
    }, [setAttributes]);

    const handleCompile = useCallback(async ({ state }) => {
        const postId = currentPostId();
        const api = window.wpApiSettings || {};
        const root = api.root || `${window.location.origin}/wp-json/`;
        if (!postId || !window.fetch) return false;
        const response = await fetch(`${root.replace(/\/$/, '')}/nodelogic/v1/logic`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                ...(api.nonce ? { 'X-WP-Nonce': api.nonce } : {}),
            },
            body: JSON.stringify({
                post_id: postId,
                graph_id: editorId,
                formula: state.formula || '',
                graphState: state,
                outputConfigs: extractOutputConfigs(state),
            }),
        });
        if (!response.ok) return false;
        const result = await response.json();
        if (result?.hash) setAttributes({ compiledGraphHash: String(result.hash) });
        return true;
    }, [editorId, setAttributes]);

    // Saving the page compiles its graphs on the server (compile-on-save.php),
    // which cannot set compiledGraphHash: ask the server whether the graph
    // saved in this block is the compiled one.
    const resolveCompileStatus = useCallback(async () => {
        const postId = currentPostId();
        if (!postId || !editorId || !savedFormula) return 'not-compiled';
        const query = new URLSearchParams({ post_id: String(postId), editor_id: editorId, graph_id: editorId });
        const result = await apiFetch({ path: `/nodelogic/v1/logic?${query.toString()}` });
        return result && String(result.formula || '').trim() === String(savedFormula).trim() ? 'compiled' : 'not-compiled';
    }, [editorId, savedFormula]);

    const handleUnsavedChange = useCallback((hasUnpublished) => {
        hasUnpublishedRef.current = hasUnpublished;
    }, []);

    const requestClose = () => {
        if (
            hasUnpublishedRef.current
            && !window.confirm(
                'Close the graph editor?\n\n'
                + 'Your changes are not saved to the page yet. They stay in this browser\'s working copy '
                + 'and reopen the next time you edit this graph, but the page keeps using the last saved graph '
                + 'until you click "Save Graph" (and update the page).'
            )
        ) {
            return;
        }
        setIsModalOpen(false);
    };

    return (
        <>
            <div {...useBlockProps({ className: 'nodelogic-logic-editor-block' })}>
                <div style={{ padding: '12px', background: '#1e293b', borderRadius: '6px', color: '#e2e8f0', fontSize: '13px' }}>
                    <strong>NodeLogic Graph Builder - Logic Block</strong>
                    <p style={{ margin: '6px 0 10px', color: '#94a3b8', fontSize: '12px' }}>
                        This block holds the node-based logic graph for the whole page. Connect element nodes to target HTML elements.
                    </p>
                    <Button variant="primary" onClick={() => setIsModalOpen(true)}>
                        Edit Logic Graph
                    </Button>
                </div>
            </div>

            {isModalOpen && editorId && (
                <div className="nodelogic-gutenberg-overlay">
                    <div className="nodelogic-gutenberg-shell">
                    <GraphEditor
                        editorId={editorId}
                        initialState={graphState}
                        initialHistory={graphHistory}
                        historyLimit={graphHistoryLimit}
                        initialCompileStatus={compiledGraphHash ? 'compiled' : 'not-compiled'}
                        resolveCompileStatus={resolveCompileStatus}
                        forceInitialState
                        liveStateSync={false}
                        showTemplateTools={true}
                        mainElementType="logic"
                        editorHost="gutenberg"
                        onPublish={handlePublish}
                        onCompile={handleCompile}
                        onHistoryLimitChange={handleHistoryLimitChange}
                        onUnsavedChange={handleUnsavedChange}
                        onRequestClose={requestClose}
                    />
                    </div>
                </div>
            )}
        </>
    );
}
