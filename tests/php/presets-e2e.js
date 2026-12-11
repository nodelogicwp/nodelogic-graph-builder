/*
 * End-to-end preset runner, used by tests/php/presets-test.php.
 *
 *   node tests/php/presets-e2e.js <cases.json>
 *
 * Each case: { slug, html, formula, outputConfigs, checks }. `html` is the
 * preset markup rendered from the real block templates; the formula is the
 * one the real editor compiled. The REAL frontend.js runs it in jsdom (as a
 * legacy/test logic block: no server identity, formula on the element), and
 * every check applies its steps and compares what the visitor would see:
 *   set:    { elementId: value }  -> sets the field, fires input + change
 *   click:  elementId             -> clicks the element
 *   expect: { elementId: text }   -> textContent of the element
 *   hidden: { elementId: bool }   -> element.hidden
 *   style:  { elementId: { property: value } }
 * Prints a JSON array of { slug, check, ok, detail }.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const FRONT = fs.readFileSync(path.join(ROOT, 'frontend.js'), 'utf8');
const cases = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const escapeAttr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

async function runCase(testCase) {
    const results = [];
    const html = `<!doctype html><html><body>${testCase.html}
<div class="nodelogic-logic-block" data-nodelogic-logic="1" data-formula="${escapeAttr(testCase.formula)}" data-output-configs="${escapeAttr(JSON.stringify(testCase.outputConfigs || {}))}" style="display:none"></div>
</body></html>`;
    const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://site.test/', pretendToBeVisual: true });
    const w = dom.window;
    const warnings = [];
    w.console.warn = (...args) => warnings.push(args.map(String).join(' '));
    w.console.error = (...args) => warnings.push(args.map(String).join(' '));
    w.eval('window.CSS = window.CSS || { escape: (x) => String(x).replace(/[^a-zA-Z0-9_-]/g, (c) => "\\\\" + c) };');
    const script = w.document.createElement('script');
    script.textContent = FRONT;
    w.document.body.appendChild(script);
    w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
    await sleep(150);

    // The control a block renders for an id (wrapper div and input share it).
    const control = (id) => {
        const nodes = Array.from(w.document.querySelectorAll(`[id="${id}"]`));
        return nodes.find((node) => /^(INPUT|SELECT|TEXTAREA)$/.test(node.tagName))
            || nodes.map((node) => node.querySelector && node.querySelector('input, select, textarea')).find(Boolean)
            || null;
    };
    const target = (id) => w.document.getElementById(id) || w.document.querySelector(`[data-nodelogic-id="${id}"]`);

    for (const check of testCase.checks) {
        const problems = [];
        for (const [id, value] of Object.entries(check.set || {})) {
            const field = control(id);
            if (!field) { problems.push(`no field #${id}`); continue; }
            field.value = String(value);
            field.dispatchEvent(new w.Event('input', { bubbles: true }));
            field.dispatchEvent(new w.Event('change', { bubbles: true }));
        }
        if (check.click) {
            const el = target(check.click);
            if (!el) problems.push(`no element #${check.click} to click`);
            else el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
        }
        await sleep(120);
        for (const [id, text] of Object.entries(check.expect || {})) {
            const el = target(id);
            const got = el ? el.textContent.trim() : null;
            if (got !== String(text)) problems.push(`#${id} shows ${JSON.stringify(got)}, expected ${JSON.stringify(String(text))}`);
        }
        for (const [id, hidden] of Object.entries(check.hidden || {})) {
            const el = target(id);
            if (!el || Boolean(el.hidden) !== Boolean(hidden)) problems.push(`#${id} hidden=${el ? el.hidden : 'missing'}, expected ${hidden}`);
        }
        for (const [id, styles] of Object.entries(check.style || {})) {
            const el = target(id);
            for (const [prop, value] of Object.entries(styles)) {
                const got = el ? el.style.getPropertyValue(prop) : null;
                const normalize = (v) => String(v || '').replace(/rgb\((\d+), (\d+), (\d+)\)/, (m, r, g, b) => `#${[r, g, b].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`).replace(/\s+/g, ' ').trim();
                if (normalize(got) !== normalize(value)) problems.push(`#${id} ${prop}=${JSON.stringify(got)}, expected ${JSON.stringify(value)}`);
            }
        }
        const runtimeErrors = warnings.filter((line) => /NodeLogic|error|failed|not allowed/i.test(line));
        if (runtimeErrors.length) problems.push(`runtime reported: ${runtimeErrors.slice(0, 2).join(' | ')}`);
        results.push({ slug: testCase.slug, check: check.name, ok: problems.length === 0, detail: problems.join('; ') });
    }
    w.close();
    return results;
}

(async () => {
    const all = [];
    for (const testCase of cases) {
        try {
            all.push(...await runCase(testCase));
        } catch (error) {
            all.push({ slug: testCase.slug, check: 'runtime', ok: false, detail: String(error && error.stack || error) });
        }
    }
    process.stdout.write(JSON.stringify(all));
    process.exit(0);
})();
