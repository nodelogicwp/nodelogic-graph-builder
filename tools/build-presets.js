#!/usr/bin/env node
/*
 * Builds presets/presets.json from tools/presets/definitions.js.
 *
 *   node tools/build-presets.js           # write presets/presets.json
 *   node tools/build-presets.js --check   # exit 1 if the file is out of date
 *
 * Every preset graph is mounted in the REAL editor bundle
 * (dist/build/elementor.js, jsdom) and saved with the editor's own Save Graph
 * button; the state the editor publishes - migrated / normalized graph,
 * groups and the compiled formula - is what the preset stores. Run
 * `npm run build:elementor` first when the editor sources changed.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const BUNDLE = fs.readFileSync(path.join(ROOT, 'dist', 'build', 'elementor.js'), 'utf8');
const OUT = path.join(ROOT, 'presets', 'presets.json');
const definitions = require('./presets/definitions.js');

function makeWindow() {
    const dom = new JSDOM('<!doctype html><body><div id="host"></div></body>', {
        runScripts: 'dangerously', url: 'https://editor.test/', pretendToBeVisual: true,
    });
    const w = dom.window;
    w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    if (!w.ResizeObserver) w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    w.scrollTo = () => {};
    w.confirm = () => true;
    w.alert = () => {};
    w.console.error = () => {};
    w.console.warn = () => {};
    const script = w.document.createElement('script');
    script.textContent = BUNDLE;
    w.document.body.appendChild(script);
    return w;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function saveInRealEditor(preset) {
    const w = makeWindow();
    let published = null;
    w.mountElementorLogicEditor(w.document.getElementById('host'), {
        editorId: `preset-${preset.slug}`,
        graphState: preset.graph,
        onPublish: ({ state }) => { published = state; return true; },
        onStateChange: () => {},
        onFormulaChange: () => {},
    });
    await sleep(500);
    const button = Array.from(w.document.querySelectorAll('button')).find((b) => /save graph/i.test(b.textContent || ''));
    if (!button) throw new Error(`${preset.slug}: Save Graph button not found`);
    button.click();
    for (let i = 0; i < 20 && !published; i += 1) await sleep(50);
    if (!published) {
        const text = (w.document.body.textContent || '').replace(/\s+/g, ' ');
        const reason = (text.match(/(Nothing was saved.{0,300}|Save blocked.{0,200}|Save Graph failed.{0,200})/) || [])[1] || 'no publish callback';
        throw new Error(`${preset.slug}: the editor did not save the graph: ${reason}`);
    }
    w.close();
    return published;
}

/** Stable output: timestamps zeroed, keys in a fixed order. */
function normalizeState(state) {
    return {
        elements: state.elements,
        connections: state.connections,
        formula: state.formula,
        customNodeUi: state.customNodeUi ?? null,
        groups: state.groups || [],
        updatedAt: 0,
        formatVersion: state.formatVersion,
        revision: 1,
        publishedAt: 0,
        contentHash: state.contentHash || '',
    };
}

(async () => {
    const result = [];
    for (const preset of definitions) {
        const state = await saveInRealEditor(preset);
        if (!state.formula || !String(state.formula).trim()) {
            throw new Error(`${preset.slug}: the editor compiled an empty formula`);
        }
        const keptNodes = new Set(state.elements.map((node) => node.id));
        const lostNodes = preset.graph.elements.filter((node) => !keptNodes.has(node.id)).map((node) => node.id);
        const lostWires = preset.graph.connections.length - state.connections.length;
        if (lostNodes.length || lostWires > 0) {
            throw new Error(`${preset.slug}: the editor dropped nodes/wires on save (${lostNodes.join(', ') || `${lostWires} wire(s)`})`);
        }
        if ((state.groups || []).length !== preset.graph.groups.length) {
            throw new Error(`${preset.slug}: groups were not kept by the editor`);
        }
        // Same as the logic block's Save Graph (src/logic-edit.js extractOutputConfigs).
        const outputConfigs = {};
        state.elements.forEach((node) => {
            if (node.type === 'output' && node.data && node.data.selectedElement) {
                outputConfigs[node.data.selectedElement] = { executeOnLoad: node.data.executeOnLoad !== false };
            }
        });
        result.push({
            slug: preset.slug,
            title: preset.title,
            description: preset.description,
            children: preset.children,
            graphState: normalizeState(state),
            outputConfigs,
            checks: preset.checks || [],
        });
        console.log(`ok  ${preset.slug}  (${state.elements.length} nodes, ${state.connections.length} wires, ${(state.groups || []).length} groups, formula ${state.formula.length} chars)`);
    }
    const json = `${JSON.stringify(result, null, 2)}\n`;
    if (process.argv.includes('--check')) {
        const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
        if (current !== json) {
            console.error('presets/presets.json is out of date: run node tools/build-presets.js');
            process.exit(1);
        }
        console.log('presets/presets.json is up to date');
        process.exit(0);
    }
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, json);
    console.log(`wrote ${path.relative(ROOT, OUT)} (${result.length} presets)`);
    process.exit(0);
})().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
});
