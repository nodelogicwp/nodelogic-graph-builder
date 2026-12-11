/*
 * Runtime -> logic endpoint authentication (frontend.js + main plugin file).
 *
 * Previews and unpublished pages need read permission, so the graph request
 * must run as the logged-in user: the page config carries a REST nonce for
 * logged-in users only, and the runtime sends it as X-WP-Nonce. Visitors send
 * no nonce. A refused request names the server's reason in the console.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const FRONT = fs.readFileSync(path.join(ROOT, 'frontend.js'), 'utf8');
// The page config is added where the runtime is enqueued (frontend-assets.php).
const MAIN = ['nodelogic-graph-builder.php', 'frontend-assets.php'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
let pass = 0;
let fail = 0;
const ok = (label, condition, detail = '') => { (condition ? pass++ : fail++); console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${condition ? '' : `  (${detail})`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FORMULA = '({ " nlOutTarget:o": { "__targetId": "out", "value": (__nodeGetElementProp(__nodeGetElement("qty"), "value") * 2) } })';

async function run(config, respond) {
    const html = `<!doctype html><body>
<div class="slider-container" id="qty" data-slider-id="qty"><input id="qty" type="number" value="4" class="slider-number" data-value="4"></div>
<span id="out" class="nodelogic-label">0</span>
<div class="nodelogic-logic-block" data-nodelogic-logic="1" data-editor-id="g-1" data-graph-id="g-1" data-post-id="12" style="display:none"></div></body>`;
    const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://site.test/page/', pretendToBeVisual: true });
    const w = dom.window;
    const requests = [];
    const warnings = [];
    w.console.warn = (...a) => warnings.push(a.map(String).join(' '));
    w.eval('window.CSS = window.CSS || { escape: (x) => String(x).replace(/[^a-zA-Z0-9_-]/g, (c) => "\\\\" + c) };');
    w.nodelogicFrontendConfig = config;
    w.fetch = async (url, init) => {
        requests.push({ url: String(url), headers: (init && init.headers) || {} });
        const { status, body } = respond();
        return { ok: status < 400, status, json: async () => body };
    };
    const script = w.document.createElement('script');
    script.textContent = FRONT;
    w.document.body.appendChild(script);
    // jsdom fires DOMContentLoaded itself (a manual one would start the runtime twice).
    await sleep(250);
    const result = { requests, warnings, out: w.document.getElementById('out').textContent };
    w.close();
    return result;
}

(async () => {
    ok('the page config has a REST nonce for logged-in users only', /'restNonce' => is_user_logged_in\(\) \? wp_create_nonce\('wp_rest'\) : ''/.test(MAIN));

    let r = await run({ logicEndpoint: 'https://site.test/wp-json/nodelogic/v1/logic', restNonce: 'abc123' }, () => ({ status: 200, body: { formula: FORMULA, outputConfigs: {} } }));
    ok('logged in: the graph request sends X-WP-Nonce', r.requests.length === 1 && r.requests[0].headers['X-WP-Nonce'] === 'abc123', JSON.stringify(r.requests));
    ok('logged in: the graph runs (4 x 2)', r.out === '8', r.out);

    r = await run({ logicEndpoint: 'https://site.test/wp-json/nodelogic/v1/logic', restNonce: '' }, () => ({ status: 200, body: { formula: FORMULA, outputConfigs: {} } }));
    ok('visitor: no nonce header', r.requests.length === 1 && !('X-WP-Nonce' in r.requests[0].headers), JSON.stringify(r.requests));
    ok('visitor: published graph still runs', r.out === '8', r.out);

    r = await run({ logicEndpoint: 'https://site.test/wp-json/nodelogic/v1/logic' }, () => ({ status: 404, body: { code: 'nodelogic_not_compiled', message: 'This graph has not been compiled.' } }));
    ok('a refused request names the server reason in the console', r.warnings.some((line) => line.includes('404 (nodelogic_not_compiled: This graph has not been compiled.)')), r.warnings.join(' | '));
    ok('a refused graph does not run', r.out === '0', r.out);

    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
