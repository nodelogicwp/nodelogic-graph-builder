/*
 * Preset copies get their own element ids (src/logic-edit.js).
 *
 * When a preset is inserted on a page that already uses its element ids, the
 * colliding ids of the copy get a suffix and its graph is rewritten:
 * renameIdsInFormula() must rename id literals everywhere in the compiled
 * formula - including loop bodies, which the editor stores as char codes
 * (__nodeFormulaBody([..])) - and leave everything else untouched;
 * replaceIdsDeep() renames ids in the graph state and outputConfigs keys.
 * The renamed formula must still run in the real frontend.js and drive the
 * renamed markup.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'));
const source = fs.readFileSync(path.join(ROOT, 'src', 'logic-edit.js'), 'utf8').replace(/\r\n/g, '\n');
let pass = 0;
let fail = 0;
const ok = (label, condition, detail = '') => { (condition ? pass++ : fail++); console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${condition ? '' : `  (${detail})`}`); };
const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));

const code = [
    slice('const replaceIdsDeep = ', 'const renameBlockIds = '),
    slice('export const renameIdsInFormula = ', '/**\n * Returns the attribute changes').replace('export const', 'const'),
    'module.exports = { replaceIdsDeep, renameIdsInFormula };',
].join('\n');
const mod = { exports: {} };
new Function('module', esbuild.transformSync(code, { loader: 'js', format: 'cjs' }).code)(mod);
const { replaceIdsDeep, renameIdsInFormula } = mod.exports;
ok('helpers extracted from logic-edit.js', typeof replaceIdsDeep === 'function' && typeof renameIdsInFormula === 'function');
ok('logic-edit dedupes on insert and on duplicate', (source.match(/dedupePresetElementIds\(clientId, attributes\)/g) || []).length === 2);

const presets = JSON.parse(fs.readFileSync(path.join(ROOT, 'presets', 'presets.json'), 'utf8'));
const tickets = presets.find((p) => p.slug === 'ticket-order-advanced');
const ids = ['nodelogic_tickets_items', 'nodelogic_tickets_count', 'nodelogic_tickets_types', 'nodelogic_tickets_total', 'nodelogic_tickets_price'];
const map = Object.fromEntries(ids.map((id) => [id, `${id}_ab12`]));

// A loop body that itself contains an id literal (encoded), to cover bodies.
const encode = (text) => `__nodeFormulaBody([${Array.from(text).map((c) => c.charCodeAt(0)).join(',')}])`;
const decodeAll = (text) => text.replace(/__nodeFormulaBody\(\[([\d,\s]*)\]\)/g, (m, codes) => decodeAll(codes.split(',').filter(Boolean).map((c) => String.fromCharCode(Number(c))).join('')));
const synthetic = `({ "a": __nodeArrayMapGraph([], ${encode('__nodeGetElement("nodelogic_tickets_items")')}), "b": "nodelogic_tickets_items_other", "c": "nodelogic_tickets_price" })`;
const renamedSynthetic = renameIdsInFormula(synthetic, map);
ok('ids inside encoded loop bodies are renamed', decodeAll(renamedSynthetic).includes('__nodeGetElement("nodelogic_tickets_items_ab12")'), decodeAll(renamedSynthetic));
ok('only exact id literals change (a longer id stays)', renamedSynthetic.includes('"nodelogic_tickets_items_other"') && renamedSynthetic.includes('"nodelogic_tickets_price_ab12"'));

const renamed = renameIdsInFormula(tickets.graphState.formula, map);
ok('no old id is left in the ticket formula (bodies decoded)', !ids.some((id) => new RegExp(`"${id}"`).test(decodeAll(renamed))), decodeAll(renamed).slice(0, 300));
ok('renaming twice with the same map is stable for other ids', renameIdsInFormula(renamed, map) === renamed);

const state = replaceIdsDeep(tickets.graphState, map);
const targets = state.elements.map((n) => n.data && (n.data.selectedElement || '')).filter(Boolean);
ok('graph state targets renamed', targets.length > 0 && targets.every((t) => !ids.includes(t)), targets.join(','));
ok('outputConfigs keys renamed', Object.keys(replaceIdsDeep(tickets.outputConfigs, map)).every((k) => k.endsWith('_ab12')));

// The renamed formula drives the renamed markup in the real runtime.
const FRONT = fs.readFileSync(path.join(ROOT, 'frontend.js'), 'utf8');
const html = `<!doctype html><body>
<div class="nodelogic-preset-container" data-nodelogic-id="nodelogic_tickets_items_ab12" data-nodelogic-container="1"><div class="slider-container" id="a" data-slider-id="a"><input id="a" type="number" min="0" max="20" value="2" class="slider-number" data-value="2"></div><div class="slider-container" id="b" data-slider-id="b"><input id="b" type="number" min="0" max="20" value="5" class="slider-number" data-value="5"></div></div>
<div class="slider-container" id="nodelogic_tickets_price_ab12" data-slider-id="nodelogic_tickets_price_ab12"><input id="nodelogic_tickets_price_ab12" type="number" min="0" max="9999" value="10" class="slider-number" data-value="10"></div>
<span id="nodelogic_tickets_count_ab12">0</span><span id="nodelogic_tickets_types_ab12">0</span><span id="nodelogic_tickets_total_ab12">0</span>
<div data-nodelogic-logic="1" id="lb" style="display:none"></div></body>`;
const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://site.test/', pretendToBeVisual: true });
// Browsers have CSS.escape (the runtime uses it to find data-nodelogic-id elements); jsdom does not.
dom.window.eval('window.CSS = window.CSS || { escape: (x) => String(x).replace(/[^a-zA-Z0-9_-]/g, (c) => "\\\\" + c) };');
dom.window.document.getElementById('lb').setAttribute('data-formula', renamed);
dom.window.document.getElementById('lb').setAttribute('data-output-configs', JSON.stringify(replaceIdsDeep(tickets.outputConfigs, map)));
const script = dom.window.document.createElement('script');
script.textContent = FRONT;
dom.window.document.body.appendChild(script);
dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded', { bubbles: true }));
setTimeout(() => {
    const t = (id) => dom.window.document.getElementById(id).textContent.trim();
    ok('renamed copy works in frontend.js (2 + 5 tickets, 2 types, x10)', t('nodelogic_tickets_count_ab12') === '7' && t('nodelogic_tickets_types_ab12') === '2' && t('nodelogic_tickets_total_ab12') === '70', `${t('nodelogic_tickets_count_ab12')} / ${t('nodelogic_tickets_types_ab12')} / ${t('nodelogic_tickets_total_ab12')}`);
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
}, 300);
