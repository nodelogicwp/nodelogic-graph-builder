/*
 * Elementor element widgets in the logic editor's element list.
 *
 * collectElementorElementBlocks() (graphEditor.tsx) turns the Elementor
 * document into block-like objects for the NodeLogic element widgets, so the
 * element dropdowns list them like Gutenberg blocks. Its fallback IDs must
 * match the PHP render (elementor-elements.php): `nodelogic_<elementor id>`,
 * and `<fallback>_<n>` for repeater items without an id.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'));
const source = fs.readFileSync(path.join(ROOT, 'src', 'components', 'graphEditor.tsx'), 'utf8');
const start = source.indexOf('const collectElementorElementBlocks = ');
const end = source.indexOf('const collectDetectedElementsFromBlocks = ', start);
let pass = 0;
let fail = 0;
const check = (label, ok, detail = '') => {
    if (ok) { pass++; console.log(`PASS  ${label}`); return; }
    fail++;
    console.log(`FAIL  ${label}${detail ? `\n      ${detail}` : ''}`);
};

check('collectElementorElementBlocks found in graphEditor.tsx', start > 0 && end > start);
const js = esbuild.transformSync(`${source.slice(start, end)}\nmodule.exports = collectElementorElementBlocks;`, { loader: 'ts', format: 'cjs' }).code;
const mod = { exports: null };
new Function('module', 'exports', js)(mod, {});
const collect = mod.exports;

const widgetMap = {
    nodelogic_el_number: { block: 'custom/element-number', idKey: 'sliderId' },
    nodelogic_el_trigger_group: { block: 'custom/nodelogic-trigger-group', idKey: 'groupId' },
};
const backboneSettings = (obj) => ({ toJSON: () => obj });
const container = (id, widgetType, settings, children = []) => ({
    id,
    model: { get: (key) => (key === 'widgetType' ? widgetType : key === 'id' ? id : undefined) },
    settings: backboneSettings(settings),
    children,
});

// Current Elementor: documents.getCurrent().container.children
const modern = {
    documents: {
        getCurrent: () => ({
            container: {
                children: [
                    container('sec1', '', {}, [
                        container('A1B2C3D', 'nodelogic_el_number', { sliderId: '' }),
                        container('e5', 'nodelogic_el_number', { sliderId: 'qty' }),
                        container('t9', 'nodelogic_el_trigger_group', { items: [{ _id: 'x', id: '', label: 'Go' }, { _id: 'y', id: 'stop', label: 'Stop' }] }),
                        container('h1', 'heading', { title: 'Hi' }),
                    ]),
                ],
            },
        }),
    },
};
let blocks = collect(modern, widgetMap);
check('only NodeLogic element widgets are collected', blocks.length === 3, JSON.stringify(blocks.map((b) => b.name)));
check('widget -> block name', blocks[0].name === 'custom/element-number' && blocks[2].name === 'custom/nodelogic-trigger-group');
check('empty ID -> nodelogic_<elementor id> (lowercase, like sanitize_key)', blocks[0].attributes.sliderId === 'nodelogic_a1b2c3d', blocks[0].attributes.sliderId);
check('custom ID kept', blocks[1].attributes.sliderId === 'qty');
check('trigger items: empty id -> <fallback>_<n>, custom id kept', blocks[2].attributes.items[0].id === 'nodelogic_t9_1' && blocks[2].attributes.items[1].id === 'stop', JSON.stringify(blocks[2].attributes.items));

// Older Elementor: elementor.elements (Backbone collection of models)
const model = (id, widgetType, settings, children = []) => ({
    id,
    get: (key) => ({ id, widgetType, settings: backboneSettings(settings), elements: { models: children } }[key]),
});
const legacy = { elements: { models: [model('s', '', {}, [model('NUM1', 'nodelogic_el_number', { sliderId: '' })])] } };
blocks = collect(legacy, widgetMap);
check('legacy elementor.elements is walked', blocks.length === 1 && blocks[0].attributes.sliderId === 'nodelogic_num1', JSON.stringify(blocks));

check('no Elementor document -> empty list, no throw', Array.isArray(collect({}, widgetMap)) && collect({ documents: { getCurrent: () => { throw new Error('x'); } } }, widgetMap).length === 0);

// PHP and JS agree on the fallback format.
const php = fs.readFileSync(path.join(ROOT, 'elementor-elements.php'), 'utf8');
check("PHP fallback is 'nodelogic_' . sanitize_key(id)", php.includes("return 'nodelogic_' . sanitize_key($elementor_id);") && php.includes("nodelogic_elementor_fallback_id($elementor_id) . '_' . ($index + 1)"));

// The built Elementor bundle contains the detection.
const bundle = fs.readFileSync(path.join(ROOT, 'dist', 'build', 'elementor.js'), 'utf8');
check('dist/build/elementor.js is rebuilt with the detection', bundle.includes('nodelogicElementorElements'));

// Elementor (or another plugin) can load wp.data's core/block-editor store
// inside the Elementor editor. The host must come from the mount, not from
// that store: otherwise the editor reports "gutenberg" (AI assistant context)
// and reads an empty Gutenberg block list instead of the Elementor widgets.
const mount = fs.readFileSync(path.join(ROOT, 'src', 'elementor', 'elementor-editor.jsx'), 'utf8');
check('Elementor mount passes editorHost="elementor"', /<GraphEditor[\s\S]*?editorHost="elementor"[\s\S]*?\/>/.test(mount));
check('isGutenbergHost follows editorHost before guessing from wp.data', /const isGutenbergHost = editorHost\s*\?\s*editorHost === 'gutenberg'/.test(source));
check("element detection skips the block-editor store when editorHost is 'elementor'", source.includes("const selectStore = editorHost === 'elementor' ? null : dataApi?.select?.('core/block-editor');"));
check('dist/build/elementor.js is rebuilt with editorHost="elementor"', bundle.includes('editorHost:"elementor"'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
