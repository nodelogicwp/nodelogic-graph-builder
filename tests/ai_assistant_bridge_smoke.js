/*
 * REAL editor bundle (dist/build/elementor.js): the AI assistant bridge
 * window.nodelogicGraphEditorBridge used by NodeLogic PRO's AI panel.
 *  - registered per page graph editor (not for template/custom-node editors),
 *    removed again when the editor unmounts
 *  - getGraph: the WORKING copy; getNodeCatalog: every palette node with its
 *    real pins (labels, accepted types, output types) and default settings
 *  - inspectGraph: pins of the nodes of a proposed graph
 *  - applyGraph: strict validation (a damaged or cyclic proposal changes
 *    nothing), then replaces WORK with one undo step; MAIN changes only via
 *    Save Graph
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const BUNDLE = fs.readFileSync(path.join(ROOT, 'dist', 'build', 'elementor.js'), 'utf8');
let pass = 0;
let fail = 0;
const ok = (label, condition, detail) => { (condition ? pass++ : fail++); console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${condition ? '' : `  (${detail})`}`); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makeWindow() {
    const dom = new JSDOM('<!doctype html><body><div id="host"></div><div id="host2"></div></body>', { runScripts: 'dangerously', url: 'https://editor.test/', pretendToBeVisual: true });
    const w = dom.window;
    w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    if (!w.ResizeObserver) w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    w.scrollTo = () => {};
    const script = w.document.createElement('script');
    script.textContent = BUNDLE;
    w.document.body.appendChild(script);
    return w;
}

setTimeout(() => { console.log('HARD EXIT'); process.exit(1); }, 60000);

(async () => {
    const w = makeWindow();
    const events = [];
    w.addEventListener('nodelogic:graph-editor-ready', (e) => events.push(['ready', e.detail.editorId]));
    w.addEventListener('nodelogic:graph-editor-closed', (e) => events.push(['closed', e.detail.editorId]));
    let published = null;
    const graph = {
        elements: [
            { id: 'n1', name: '5', type: 'number', x: 40, y: 40, data: { value: 5, valueText: '5' } },
            { id: 'out', name: 'Output', type: 'output', x: 300, y: 40, data: { selectedElement: 'sink', outputTargetElementPin: true, executeOnLoad: true } },
        ],
        connections: [{ id: 'c1', fromId: 'n1', fromOutput: 'output0', toId: 'out', toInput: 'input1' }],
        formula: '', groups: [], updatedAt: 0,
    };
    const handle = w.mountElementorLogicEditor(w.document.getElementById('host'), {
        editorId: 'ai-bridge',
        graphState: graph,
        onPublish: ({ state }) => { published = state; return true; },
    });
    await sleep(500);

    const bridge = w.nodelogicGraphEditorBridge;
    const api = bridge && bridge.editors && bridge.editors['ai-bridge'];
    ok('bridge registered for the page graph editor', Boolean(api) && bridge.version === 1 && bridge.activeEditorId === 'ai-bridge', JSON.stringify(bridge && Object.keys(bridge)));
    ok('ready event fired', events.some(([kind, id]) => kind === 'ready' && id === 'ai-bridge'), JSON.stringify(events));
    ok('host is reported (no Gutenberg store here)', api && api.host === 'elementor', api && api.host);

    const current = api.getGraph();
    ok('getGraph returns the working copy', current.elements.length === 2 && current.connections.length === 1 && current.elements[0].id === 'n1', JSON.stringify(current).slice(0, 200));
    current.elements.length = 0;
    ok('getGraph returns a copy (mutations do not reach the editor)', api.getGraph().elements.length === 2, 'mutated');
    ok('getPageElements returns a list', Array.isArray(api.getPageElements()), typeof api.getPageElements());

    const catalog = api.getNodeCatalog();
    const byType = (type) => catalog.find((node) => node.type === type);
    ok('catalog lists the palette nodes', Array.isArray(catalog) && catalog.length > 40, catalog && catalog.length);
    ok('catalog types are unique', new Set(catalog.map((n) => n.customNodeId ? `c:${n.customNodeId}` : n.type)).size === catalog.length, 'duplicates');
    const calc = byType('calculation');
    ok('calculation node: category, growing inputs and a number output', calc && calc.category && calc.dynamicInputs === true && calc.inputs.length >= 1 && calc.outputs.length >= 1 && calc.outputs[0].pin === 'output0', JSON.stringify(calc));
    ok('calculation inputs accept numbers', calc && calc.inputs[0].accepts.includes('number'), JSON.stringify(calc && calc.inputs[0]));
    const output = byType('output');
    ok('output node: input0 is the Element pin, input1 the value', output && output.inputs.length >= 2 && output.inputs[0].accepts.includes('element'), JSON.stringify(output && output.inputs));
    ok('output default settings carry outputTargetElementPin', output && output.defaultData.outputTargetElementPin === true, JSON.stringify(output && output.defaultData));
    ok('no folders in the catalog', !catalog.some((n) => n.type === 'folder'), 'folder listed');
    ok('catalog is plain JSON', JSON.parse(JSON.stringify(catalog)).length === catalog.length, 'not serialisable');

    const inspected = api.inspectGraph({
        elements: [
            { id: 'a', type: 'number', data: { value: 2 } },
            { id: 'b', type: 'calculation', data: { operation: '+', inputCount: 3 } },
            { id: 'junk' },
        ],
    });
    ok('inspectGraph describes each valid node', inspected.a && inspected.b && !inspected.junk, JSON.stringify(Object.keys(inspected)));
    ok('inspectGraph marks nodes whose inputs grow with wiring', inspected.b && inspected.b.dynamicInputs === true && inspected.b.inputs.length >= 1, JSON.stringify(inspected.b && inspected.b.inputs));
    ok('number node has no inputs and one output', inspected.a && inspected.a.inputs.length === 0 && inspected.a.outputs.length === 1, JSON.stringify(inspected.a));

    // ---- applyGraph: refused proposals change nothing ----
    const before = JSON.stringify(api.getGraph());
    let result = api.applyGraph('not a graph');
    ok('a non-graph is refused', result.ok === false && result.errors.length > 0, JSON.stringify(result));
    result = api.applyGraph({ elements: [{ id: 'x', type: 'number', x: 0, y: 0, data: {} }, { id: 'x', type: 'number', x: 0, y: 0, data: {} }], connections: [] });
    ok('duplicate node ids are refused', result.ok === false && /Duplicate/.test(result.errors.join(' ')), JSON.stringify(result));
    result = api.applyGraph({
        elements: [
            { id: 'p', type: 'calculation', x: 0, y: 0, data: { operation: '+', inputCount: 2 } },
            { id: 'q', type: 'calculation', x: 0, y: 0, data: { operation: '+', inputCount: 2 } },
        ],
        connections: [
            { id: 'w1', fromId: 'p', fromOutput: 'output0', toId: 'q', toInput: 'input0' },
            { id: 'w2', fromId: 'q', fromOutput: 'output0', toId: 'p', toInput: 'input0' },
        ],
    });
    ok('a cyclic graph is refused', result.ok === false, JSON.stringify(result));
    ok('refused proposals leave the working copy unchanged', JSON.stringify(api.getGraph()) === before, 'changed');

    // ---- applyGraph: a valid proposal ----
    const proposal = {
        elements: [
            { id: 'ai-a', name: 'Price', type: 'number', x: 40, y: 40, data: { value: 29, valueText: '29' } },
            { id: 'ai-b', name: 'Qty', type: 'number', x: 40, y: 160, data: { value: 2, valueText: '2' } },
            { id: 'ai-calc', name: 'Total', type: 'calculation', x: 260, y: 100, data: { operation: '*', inputCount: 2, inputValues: [0, 0], inputOperations: { input0: '*' } } },
            { id: 'ai-out', name: 'Show total', type: 'output', x: 480, y: 100, data: { selectedElement: 'sink', outputTargetElementPin: true, executeOnLoad: true } },
        ],
        connections: [
            { id: 'ai-w1', fromId: 'ai-a', fromOutput: 'output0', toId: 'ai-calc', toInput: 'input0' },
            { id: 'ai-w2', fromId: 'ai-b', fromOutput: 'output0', toId: 'ai-calc', toInput: 'input1' },
            { id: 'ai-w3', fromId: 'ai-calc', fromOutput: 'output0', toId: 'ai-out', toInput: 'input1' },
            { id: 'ai-dangling', fromId: 'ai-calc', fromOutput: 'output0', toId: 'nowhere', toInput: 'input0' },
        ],
        groups: [{ id: 'g1', name: 'Pricing', description: 'AI', color: '#4f46e5', visible: true, showTerrain: true, memberIds: ['ai-a', 'ai-b', 'ai-calc'] }],
    };
    result = api.applyGraph(proposal, { label: 'AI: price calculator' });
    await sleep(200);
    ok('a valid proposal is applied', result.ok === true, JSON.stringify(result));
    ok('dangling connections are dropped with a warning', result.warnings.some((m) => /missing nodes/.test(m)), JSON.stringify(result.warnings));
    const applied = api.getGraph();
    ok('the working copy is the proposal', applied.elements.map((e) => e.id).join(',') === 'ai-a,ai-b,ai-calc,ai-out' && applied.connections.length === 3, JSON.stringify(applied.elements.map((e) => e.id)));
    ok('groups are kept', Array.isArray(applied.groups) && applied.groups[0] && applied.groups[0].name === 'Pricing', JSON.stringify(applied.groups));
    ok('the canvas shows the new nodes', Boolean(w.document.querySelector('[data-element-id="ai-calc"]')) && !w.document.querySelector('[data-element-id="n1"]'), 'canvas not updated');
    ok('a notice tells the user how to undo / publish', /AI proposal applied/.test(w.document.body.textContent || ''), 'no notice');
    ok('MAIN is not published by applyGraph', published === null, 'published');

    // Undo restores the previous working copy (Ctrl+Z on the canvas window).
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    await sleep(200);
    const undone = api.getGraph();
    ok('undo restores the graph from before the proposal', undone.elements.some((e) => e.id === 'n1') && !undone.elements.some((e) => e.id === 'ai-calc'), JSON.stringify(undone.elements.map((e) => e.id)));

    // ---- a second editor, then unmount ----
    w.mountElementorLogicEditor(w.document.getElementById('host2'), { editorId: 'second', graphState: graph, onPublish: () => true });
    await sleep(300);
    ok('a second editor registers and becomes active', Boolean(bridge.editors.second) && bridge.activeEditorId === 'second', bridge.activeEditorId);
    if (handle && typeof handle.unmount === 'function') {
        handle.unmount();
        await sleep(100);
        ok('unmount removes the editor from the bridge', !bridge.editors['ai-bridge'] && events.some(([kind, id]) => kind === 'closed' && id === 'ai-bridge'), JSON.stringify(Object.keys(bridge.editors)));
    } else {
        ok('mount returns an unmount handle', false, typeof handle);
    }

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
