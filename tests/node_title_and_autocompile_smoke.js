/*
 * REAL editor bundle (dist/build/elementor.js):
 *  A. Node title: selecting a node shows a "Node title" field in the side
 *     panel; typing renames the node (canvas header + saved graph); an empty
 *     title falls back to the previous one on blur.
 *  B. Save Graph also compiles: the host's onCompile receives the published
 *     state with the compiled formula (no separate "Compile Graph" click).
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
    const dom = new JSDOM('<!doctype html><body><div id="host"></div></body>', { runScripts: 'dangerously', url: 'https://editor.test/', pretendToBeVisual: true });
    const w = dom.window;
    w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    if (!w.ResizeObserver) w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    w.scrollTo = () => {};
    const script = w.document.createElement('script');
    script.textContent = BUNDLE;
    w.document.body.appendChild(script);
    return w;
}

/** React-controlled input: use the native setter, then fire input. */
function typeInto(w, input, value) {
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
}

setTimeout(() => { console.log('HARD EXIT'); process.exit(1); }, 60000);

(async () => {
    const graph = {
        elements: [
            { id: 'n1', name: '5', type: 'number', x: 40, y: 40, data: { value: 5, valueText: '5' } },
            { id: 'out', name: 'Output', type: 'output', x: 300, y: 40, data: { selectedElement: 'sink', outputTargetElementPin: true, executeOnLoad: true } },
        ],
        connections: [{ id: 'c1', fromId: 'n1', fromOutput: 'output0', toId: 'out', toInput: 'input1' }],
        formula: '', groups: [], updatedAt: 0,
    };
    const w = makeWindow();
    let published = null;
    const compiled = [];
    w.mountElementorLogicEditor(w.document.getElementById('host'), {
        editorId: 'title-test',
        graphState: graph,
        onPublish: ({ state }) => { published = state; return true; },
        onCompile: async ({ state }) => { compiled.push(state); return true; },
    });
    await sleep(500);

    ok('no title field without a selection', !w.document.getElementById('nl-node-title-input'), 'field shown');
    const card = w.document.querySelector('[data-element-id="n1"]');
    ok('node card rendered', Boolean(card), 'missing card');
    const header = card && card.querySelector('.node-header');
    header.dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 50, clientY: 50 }));
    w.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 50, clientY: 50 }));
    await sleep(100);
    const input = w.document.getElementById('nl-node-title-input');
    ok('selecting a node shows the Node title field with its name', Boolean(input) && input.value === '5', input ? input.value : 'no field');

    if (input) {
        input.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
        typeInto(w, input, 'Unit price');
        await sleep(80);
        ok('typing renames the node on the canvas', card.querySelector('.node-header').textContent === 'Unit price', card.querySelector('.node-header').textContent);
        typeInto(w, input, '   ');
        input.dispatchEvent(new w.FocusEvent('focusout', { bubbles: true }));
        await sleep(80);
        ok('an empty title falls back to the previous one', w.document.querySelector('[data-element-id="n1"] .node-header').textContent === '5', w.document.querySelector('[data-element-id="n1"] .node-header').textContent);
        input.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
        typeInto(w, input, 'Unit price');
        await sleep(80);
    }

    const save = Array.from(w.document.querySelectorAll('button')).find((b) => /save graph/i.test(b.textContent || ''));
    save.click();
    for (let i = 0; i < 20 && !compiled.length; i += 1) await sleep(50);
    ok('Save Graph publishes the renamed node', published && published.elements.find((e) => e.id === 'n1').name === 'Unit price', JSON.stringify(published && published.elements.map((e) => e.name)));
    ok('Save Graph also compiles (onCompile called once)', compiled.length === 1, `calls: ${compiled.length}`);
    ok('the compiled state carries the same formula as the published one', compiled[0] && published && compiled[0].formula === published.formula && /"value": 5/.test(compiled[0].formula), compiled[0] && compiled[0].formula);
    await sleep(100);
    const compileButton = Array.from(w.document.querySelectorAll('button')).find((b) => /compiled|compile/i.test(b.textContent || ''));
    ok('the Compile button shows the compiled state', compileButton && /✓ Compiled/.test(compileButton.textContent), compileButton && compileButton.textContent);

    // C. Double-click on a node header selects it and focuses the title field.
    const header2 = w.document.querySelector('[data-element-id="out"] .node-header');
    header2.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    await sleep(150);
    const field = w.document.getElementById('nl-node-title-input');
    ok('double-click on a node header focuses its Node title field', field && w.document.activeElement === field && field.value === 'Output', field ? `${field.value} / active=${w.document.activeElement && w.document.activeElement.id}` : 'no field');

    // D. A graph that went through PHP (parse_blocks / serialize_blocks, e.g.
    //    a block pattern) has `data: []` for nodes without settings: it must
    //    still save (it used to fail with "invalid settings data").
    const w2 = makeWindow();
    let published2 = null;
    w2.mountElementorLogicEditor(w2.document.getElementById('host'), {
        editorId: 'php-roundtrip',
        graphState: {
            elements: [
                { id: 'k', name: '"a"', type: 'constant-string', x: 0, y: 0, data: { value: 'a' } },
                { id: 'v', name: '1', type: 'number', x: 0, y: 80, data: { value: 1, valueText: '1' } },
                { id: 'case', name: 'Case a', type: 'case-value', x: 200, y: 0, data: [] },
                { id: 'sw', name: 'Switch', type: 'switch', x: 400, y: 0, data: [] },
                { id: 'o', name: 'Out', type: 'output', x: 600, y: 0, data: { selectedElement: 'sink', outputTargetElementPin: true } },
            ],
            connections: [
                { id: 'c1', fromId: 'k', fromOutput: 'output0', toId: 'case', toInput: 'input0' },
                { id: 'c2', fromId: 'v', fromOutput: 'output0', toId: 'case', toInput: 'input1' },
                { id: 'c3', fromId: 'k', fromOutput: 'output0', toId: 'sw', toInput: 'input0' },
                { id: 'c4', fromId: 'case', fromOutput: 'output0', toId: 'sw', toInput: 'input1' },
                { id: 'c5', fromId: 'sw', fromOutput: 'output0', toId: 'o', toInput: 'input1' },
            ],
            formula: '', groups: [], updatedAt: 0,
        },
        onPublish: ({ state }) => { published2 = state; return true; },
    });
    await sleep(500);
    Array.from(w2.document.querySelectorAll('button')).find((b) => /save graph/i.test(b.textContent || '')).click();
    await sleep(300);
    // onPublish runs only after the structural validation passed.
    const dialogNode = Array.from(w2.document.querySelectorAll('div')).find((node) => /^Nothing was saved/.test((node.textContent || '').trim()));
    ok('regression guard: a graph with data: [] (PHP round trip) saves', Boolean(published2) && !dialogNode, dialogNode ? dialogNode.textContent.slice(0, 200) : 'not published');
    ok('its nodes are saved with object settings', published2 && published2.elements.every((e) => e.data && typeof e.data === 'object' && !Array.isArray(e.data)), JSON.stringify(published2 && published2.elements.map((e) => e.data)));

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
