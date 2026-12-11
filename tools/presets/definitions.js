/*
 * Starter preset sources (block patterns, category "NodeLogic Presets").
 *
 * Edit here, then run `node tools/build-presets.js`: every graph is opened in
 * the REAL graph editor bundle (dist/build/elementor.js), saved with Save
 * Graph, and the editor's own published state (normalized graph + compiled
 * formula + groups) is written to presets/presets.json, which presets.php
 * registers. So a preset is always exactly what the editor itself would save.
 *
 * Rules for presets:
 *  - every constant is a Number / String node wired into its input (no hidden
 *    manual values inside Calculation nodes);
 *  - every graph is split into groups (Tools > Groups) with an English
 *    description of what the group does;
 *  - `checks` are end-to-end scenarios run by tests/php/presets-test.php
 *    against the real block markup and the real frontend runtime.
 */

/* ---------- blocks ---------- */
const label = (id, text) => ({ name: 'custom/element-label', attrs: { sliderId: id, nodelogicLabel: text } });
const number = (id, value, min, max) => ({ name: 'custom/element-number', attrs: { sliderId: id, min, max, value } });
const seekbar = (id, value, min, max, color = '#2563eb') => ({
    name: 'custom/element-seekbar',
    attrs: { sliderId: id, min, max, value, trackProgressColor: color, thumbValueColor: '#111827', thumbBackgroundColor: color },
});
const select = (id, value, options) => ({ name: 'custom/element-select', attrs: { sliderId: id, value, options } });
const triggers = (groupId, title, items) => ({ name: 'custom/nodelogic-trigger-group', attrs: { groupId, title, showTitle: false, items } });
const container = (containerId, attrs, children) => ({ name: 'custom/nodelogic-preset-container', attrs: { containerId, rows: children.length, columns: 1, ...attrs }, children });

/* ---------- graph builder ---------- */
const GROUP_COLORS = { input: '#38bdf8', logic: '#a78bfa', round: '#f59e0b', output: '#34d399', action: '#f472b6', data: '#2dd4bf' };

function graph(prefix) {
    const elements = [];
    const connections = [];
    const groups = [];
    const id = (key) => `${prefix}-${key}`;
    const g = {
        node(key, type, name, data, x, y) {
            elements.push({ id: id(key), name, type, x, y, data: data || {} });
            return key;
        },
        wire(from, to, input = 'input0', output = 'output0') {
            connections.push({ id: id(`w${connections.length + 1}`), fromId: id(from), fromOutput: output, toId: id(to), toInput: input });
        },
        /** Number constant (visible, editable node). */
        num(key, value, x, y, name) {
            return g.node(key, 'number', name || String(value), { value, valueText: String(value) }, x, y);
        },
        str(key, value, x, y, name) {
            return g.node(key, 'constant-string', name || value, { value }, x, y);
        },
        /** Reads the live value of a page element. */
        element(key, target, name, x, y) {
            return g.node(key, 'element', name, { selectedElement: target }, x, y);
        },
        ref(key, target, name, x, y) {
            return g.node(key, 'element-ref', name, { selectedElement: target, elementUseManualId: false, customElementId: '' }, x, y);
        },
        /** Calculation with every input wired; ops[i] joins input i and i+1. */
        calc(key, name, inputs, ops, x, y) {
            const inputOperations = {};
            ops.forEach((op, index) => { inputOperations[`input${index}`] = op; });
            g.node(key, 'calculation', name, { operation: ops[0] || '+', inputCount: inputs.length, inputValues: inputs.map(() => 0), inputOperations }, x, y);
            inputs.forEach((source, index) => g.wire(source, key, `input${index}`));
            return key;
        },
        condition(key, name, a, op, b, x, y) {
            g.node(key, 'condition', name, { operation: op }, x, y);
            g.wire(a, key, 'input0');
            g.wire(b, key, 'input1');
            return key;
        },
        /** round(x, d) with visible constants: (x*10^d + 0.5) - ((x*10^d + 0.5) % 1), then / 10^d. */
        round(key, source, decimals, x, y) {
            const factor = 10 ** decimals;
            g.num(`${key}-f`, factor, x, y + 150, `x${factor}`);
            g.num(`${key}-half`, 0.5, x, y + 230, '0.5');
            g.num(`${key}-one`, 1, x, y + 310, '1');
            g.calc(`${key}-scaled`, 'Scale and add 0.5', [source, `${key}-f`, `${key}-half`], ['*', '+'], x + 220, y);
            g.calc(`${key}-frac`, 'Fraction part', [`${key}-scaled`, `${key}-one`], ['%'], x + 220, y + 180);
            g.calc(key, `Rounded (${decimals} decimals)`, [`${key}-scaled`, `${key}-frac`, `${key}-f`], ['-', '/'], x + 460, y + 60);
            return [`${key}-f`, `${key}-half`, `${key}-one`, `${key}-scaled`, `${key}-frac`, key];
        },
        /** Output: input0 = Element pin, input1 = Value (from `fromOutput` of `source`). */
        output(key, target, source, name, x, y, fromOutput = 'output0') {
            g.node(key, 'output', name, { selectedElement: target, executeOnLoad: true, useIdInput: false, outputs: [], outputTargetElementPin: true }, x, y);
            if (source) g.wire(source, key, 'input1', fromOutput);
            return key;
        },
        group(kind, name, description, keys) {
            groups.push({ id: id(`group-${groups.length + 1}`), name, description, color: GROUP_COLORS[kind] || '#38bdf8', visible: true, showTerrain: true, memberIds: keys.flat().map(id) });
        },
        state() {
            return { elements, connections, formula: '', groups, updatedAt: 0 };
        },
    };
    return g;
}

const presets = [];

/* ======================================================================
   Calculators (Element, Number, Calculation, Output)
   ====================================================================== */

{
    const g = graph('price-calculator');
    g.element('price', 'nodelogic_price_base', 'Unit price', 60, 80);
    g.element('qty', 'nodelogic_price_qty', 'Quantity', 60, 220);
    g.calc('total', 'Unit price x quantity', ['price', 'qty'], ['*'], 340, 140);
    g.output('out', 'nodelogic_price_total', 'total', 'Total', 620, 140);
    g.group('input', 'Inputs', 'Reads the unit price and the quantity the visitor enters.', ['price', 'qty']);
    g.group('logic', 'Total', 'Multiplies the unit price by the quantity.', ['total']);
    g.group('output', 'Result', 'Writes the total into the "Total" label.', ['out']);
    presets.push({
        slug: 'price-calculator-starter',
        title: 'Price Calculator Starter',
        description: 'A starter preset with unit price, quantity, and a calculated total output.',
        children: [
            label('nodelogic_price_title', 'Price Calculator'),
            label('nodelogic_price_base_label', 'Unit price'),
            number('nodelogic_price_base', 29, 0, 9999),
            label('nodelogic_price_qty_label', 'Quantity'),
            number('nodelogic_price_qty', 1, 1, 100),
            label('nodelogic_price_total_label', 'Total'),
            label('nodelogic_price_total', '29'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values', expect: { nodelogic_price_total: '29' } },
            { name: 'quantity 3', set: { nodelogic_price_qty: 3 }, expect: { nodelogic_price_total: '87' } },
        ],
    });
}

{
    const g = graph('estimate-calculator');
    g.element('hours', 'nodelogic_estimate_hours', 'Hours', 60, 80);
    g.element('rate', 'nodelogic_estimate_rate', 'Hourly rate', 60, 220);
    g.calc('total', 'Hours x rate', ['hours', 'rate'], ['*'], 340, 140);
    g.output('out', 'nodelogic_estimate_total', 'total', 'Estimate', 620, 140);
    g.group('input', 'Inputs', 'Reads the hours from the slider and the hourly rate.', ['hours', 'rate']);
    g.group('logic', 'Estimate', 'Multiplies the hours by the hourly rate.', ['total']);
    g.group('output', 'Result', 'Writes the estimate into the "Estimate" label.', ['out']);
    presets.push({
        slug: 'estimate-calculator-starter',
        title: 'Estimate Calculator Starter',
        description: 'A starter preset using a seekbar, a rate input, and a calculated estimate output.',
        children: [
            label('nodelogic_estimate_title', 'Estimate Calculator'),
            label('nodelogic_estimate_hours_label', 'Hours'),
            seekbar('nodelogic_estimate_hours', 3, 1, 12, '#f97316'),
            label('nodelogic_estimate_rate_label', 'Hourly rate'),
            number('nodelogic_estimate_rate', 120, 0, 9999),
            label('nodelogic_estimate_total_label', 'Estimate'),
            label('nodelogic_estimate_total', '360'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values', expect: { nodelogic_estimate_total: '360' } },
            { name: '8 hours', set: { nodelogic_estimate_hours: 8 }, expect: { nodelogic_estimate_total: '960' } },
        ],
    });
}

{
    const g = graph('discount-calculator');
    g.element('price', 'nodelogic_discount_price', 'Price', 60, 60);
    g.element('percent', 'nodelogic_discount_percent', 'Discount %', 60, 200);
    g.num('hundred', 100, 60, 340, '100');
    g.calc('keep', '100 - discount', ['hundred', 'percent'], ['-'], 300, 260);
    g.calc('final', 'Price x kept % / 100', ['price', 'keep', 'hundred'], ['*', '/'], 540, 120);
    const r1 = g.round('final-r', 'final', 2, 780, 60);
    g.calc('saved', 'Price - final price', ['price', 'final-r'], ['-'], 1300, 300);
    const r2 = g.round('saved-r', 'saved', 2, 1540, 300);
    g.output('out-final', 'nodelogic_discount_final', 'final-r', 'Final price', 1360, 60);
    g.output('out-saved', 'nodelogic_discount_saved', 'saved-r', 'You save', 2080, 360);
    g.group('input', 'Inputs', 'Reads the price and the discount percentage from the slider.', ['price', 'percent', 'hundred']);
    g.group('logic', 'Discount math', 'Final price = price x (100 - discount) / 100; savings = price - final price.', ['keep', 'final', 'saved']);
    g.group('round', 'Rounding', 'Rounds both amounts to 2 decimals (free plan: done with Calculation nodes).', [r1, r2]);
    g.group('output', 'Results', 'Writes the final price and the savings into their labels.', ['out-final', 'out-saved']);
    presets.push({
        slug: 'discount-calculator-starter',
        title: 'Discount Calculator',
        description: 'Price and a discount slider; shows the final price and how much the visitor saves.',
        children: [
            label('nodelogic_discount_title', 'Discount Calculator'),
            label('nodelogic_discount_price_label', 'Price'),
            number('nodelogic_discount_price', 120, 0, 999999),
            label('nodelogic_discount_percent_label', 'Discount (%)'),
            seekbar('nodelogic_discount_percent', 15, 0, 90, '#16a34a'),
            label('nodelogic_discount_final_label', 'Final price'),
            label('nodelogic_discount_final', '102'),
            label('nodelogic_discount_saved_label', 'You save'),
            label('nodelogic_discount_saved', '18'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values', expect: { nodelogic_discount_final: '102', nodelogic_discount_saved: '18' } },
            { name: '33% off 49.99', set: { nodelogic_discount_price: 49.99, nodelogic_discount_percent: 33 }, expect: { nodelogic_discount_final: '33.49', nodelogic_discount_saved: '16.5' } },
        ],
    });
}

{
    const g = graph('tip-splitter');
    g.element('bill', 'nodelogic_tip_bill', 'Bill', 60, 60);
    g.element('tip', 'nodelogic_tip_percent', 'Tip %', 60, 200);
    g.element('people', 'nodelogic_tip_people', 'People', 60, 340);
    g.num('hundred', 100, 60, 480, '100');
    g.calc('factor', '100 + tip', ['hundred', 'tip'], ['+'], 300, 260);
    g.calc('total', 'Bill x (100 + tip) / 100', ['bill', 'factor', 'hundred'], ['*', '/'], 540, 100);
    g.calc('each', 'Total / people', ['total', 'people'], ['/'], 540, 380);
    const r1 = g.round('total-r', 'total', 2, 780, 0);
    const r2 = g.round('each-r', 'each', 2, 780, 420);
    g.output('out-total', 'nodelogic_tip_total', 'total-r', 'Total with tip', 1360, 60);
    g.output('out-each', 'nodelogic_tip_each', 'each-r', 'Each pays', 1360, 480);
    g.group('input', 'Inputs', 'Reads the bill, the tip percentage and the number of people.', ['bill', 'tip', 'people', 'hundred']);
    g.group('logic', 'Bill math', 'Total = bill x (100 + tip) / 100; each person pays total / people.', ['factor', 'total', 'each']);
    g.group('round', 'Rounding', 'Rounds both amounts to 2 decimals.', [r1, r2]);
    g.group('output', 'Results', 'Writes the total with tip and the share per person.', ['out-total', 'out-each']);
    presets.push({
        slug: 'tip-splitter-starter',
        title: 'Tip & Bill Splitter',
        description: 'Bill, tip percentage and number of people; shows the total with tip and what each person pays.',
        children: [
            label('nodelogic_tip_title', 'Tip & Bill Splitter'),
            label('nodelogic_tip_bill_label', 'Bill amount'),
            number('nodelogic_tip_bill', 80, 0, 99999),
            label('nodelogic_tip_percent_label', 'Tip (%)'),
            seekbar('nodelogic_tip_percent', 15, 0, 30, '#f59e0b'),
            label('nodelogic_tip_people_label', 'Number of people'),
            number('nodelogic_tip_people', 2, 1, 50),
            label('nodelogic_tip_total_label', 'Total with tip'),
            label('nodelogic_tip_total', '92'),
            label('nodelogic_tip_each_label', 'Each person pays'),
            label('nodelogic_tip_each', '46'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values', expect: { nodelogic_tip_total: '92', nodelogic_tip_each: '46' } },
            { name: '3 people, 20%', set: { nodelogic_tip_people: 3, nodelogic_tip_percent: 20, nodelogic_tip_bill: 100 }, expect: { nodelogic_tip_total: '120', nodelogic_tip_each: '40' } },
        ],
    });
}

{
    // payment = P * r * (1 + r)^n / ((1 + r)^n - 1), r = annual % / 1200, n = years * 12
    const g = graph('loan-calculator');
    g.element('amount', 'nodelogic_loan_amount', 'Loan amount', 60, 40);
    g.element('rate', 'nodelogic_loan_rate', 'Interest % / year', 60, 180);
    g.element('years', 'nodelogic_loan_years', 'Years', 60, 320);
    g.num('c1200', 1200, 60, 460, '1200');
    g.num('c12', 12, 60, 540, '12');
    g.num('c1', 1, 60, 620, '1');
    g.calc('r', 'Monthly rate (rate / 1200)', ['rate', 'c1200'], ['/'], 300, 200);
    g.calc('n', 'Payments (years x 12)', ['years', 'c12'], ['*'], 300, 400);
    g.calc('growth', '(1 + r) ^ n', ['c1', 'r', 'n'], ['+', '**'], 540, 320);
    g.calc('top', 'P x r x (1 + r) ^ n', ['amount', 'r', 'growth'], ['*', '*'], 780, 120);
    g.calc('bottom', '(1 + r) ^ n - 1', ['growth', 'c1'], ['-'], 780, 400);
    g.calc('payment', 'Monthly payment', ['top', 'bottom'], ['/'], 1020, 240);
    const r1 = g.round('payment-r', 'payment', 2, 1260, 120);
    g.calc('total', 'Payment x payments', ['payment-r', 'n'], ['*'], 1780, 420);
    const r2 = g.round('total-r', 'total', 2, 2020, 420);
    g.output('out-payment', 'nodelogic_loan_payment', 'payment-r', 'Monthly payment', 1840, 140);
    g.output('out-total', 'nodelogic_loan_total', 'total-r', 'Total repaid', 2560, 480);
    g.group('input', 'Inputs', 'Reads the loan amount, the yearly interest rate and the term in years.', ['amount', 'rate', 'years', 'c1200', 'c12', 'c1']);
    g.group('logic', 'Amortized payment', 'Monthly payment = P x r x (1 + r)^n / ((1 + r)^n - 1), with r = rate / 1200 and n = years x 12; total = payment x n.', ['r', 'n', 'growth', 'top', 'bottom', 'payment', 'total']);
    g.group('round', 'Rounding', 'Rounds the payment and the total to 2 decimals.', [r1, r2]);
    g.group('output', 'Results', 'Writes the monthly payment and the total repaid.', ['out-payment', 'out-total']);
    presets.push({
        slug: 'loan-calculator-starter',
        title: 'Loan Payment Calculator',
        description: 'Loan amount, yearly interest and term; shows the monthly payment (amortized) and the total repaid. The interest rate must be above 0.',
        children: [
            label('nodelogic_loan_title', 'Loan Payment Calculator'),
            label('nodelogic_loan_amount_label', 'Loan amount'),
            number('nodelogic_loan_amount', 20000, 0, 10000000),
            label('nodelogic_loan_rate_label', 'Interest rate (% per year)'),
            number('nodelogic_loan_rate', 6, 0.1, 50),
            label('nodelogic_loan_years_label', 'Term (years)'),
            seekbar('nodelogic_loan_years', 5, 1, 30, '#2563eb'),
            label('nodelogic_loan_payment_label', 'Monthly payment'),
            label('nodelogic_loan_payment', '386.66'),
            label('nodelogic_loan_total_label', 'Total repaid'),
            label('nodelogic_loan_total', '23199.6'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values', expect: { nodelogic_loan_payment: '386.66', nodelogic_loan_total: '23199.6' } },
            { name: '10 years', set: { nodelogic_loan_years: 10 }, expect: { nodelogic_loan_payment: '222.04', nodelogic_loan_total: '26644.8' } },
        ],
    });
}

{
    const g = graph('bmi-calculator');
    g.element('weight', 'nodelogic_bmi_weight', 'Weight (kg)', 60, 60);
    g.element('height', 'nodelogic_bmi_height', 'Height (cm)', 60, 200);
    g.num('c100', 100, 60, 340, '100');
    g.num('c2', 2, 60, 420, '2');
    g.calc('meters', 'Height in m, squared', ['height', 'c100', 'c2'], ['/', '**'], 300, 240);
    g.calc('bmi', 'Weight / height²', ['weight', 'meters'], ['/'], 540, 120);
    const r = g.round('bmi-r', 'bmi', 1, 780, 60);
    g.output('out', 'nodelogic_bmi_result', 'bmi-r', 'BMI', 1340, 120);
    g.group('input', 'Inputs', 'Reads the weight and the height from the sliders.', ['weight', 'height', 'c100', 'c2']);
    g.group('logic', 'BMI', 'BMI = weight / (height in meters)².', ['meters', 'bmi']);
    g.group('round', 'Rounding', 'Rounds the BMI to 1 decimal.', [r]);
    g.group('output', 'Result', 'Writes the BMI into the "Your BMI" label.', ['out']);
    presets.push({
        slug: 'bmi-calculator-starter',
        title: 'BMI Calculator',
        description: 'Weight and height sliders; shows the body mass index with one decimal.',
        children: [
            label('nodelogic_bmi_title', 'BMI Calculator'),
            label('nodelogic_bmi_weight_label', 'Weight (kg)'),
            seekbar('nodelogic_bmi_weight', 70, 30, 200, '#0d9488'),
            label('nodelogic_bmi_height_label', 'Height (cm)'),
            seekbar('nodelogic_bmi_height', 175, 120, 220, '#0d9488'),
            label('nodelogic_bmi_result_label', 'Your BMI'),
            label('nodelogic_bmi_result', '22.9'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values', expect: { nodelogic_bmi_result: '22.9' } },
            { name: '90 kg', set: { nodelogic_bmi_weight: 90 }, expect: { nodelogic_bmi_result: '29.4' } },
        ],
    });
}

{
    const g = graph('temperature-converter');
    g.element('celsius', 'nodelogic_temp_celsius', 'Celsius', 60, 60);
    g.num('c9', 9, 60, 200, '9');
    g.num('c5', 5, 60, 280, '5');
    g.num('c32', 32, 60, 360, '32');
    g.calc('f', '°C x 9 / 5 + 32', ['celsius', 'c9', 'c5', 'c32'], ['*', '/', '+'], 300, 120);
    const r = g.round('f-r', 'f', 1, 540, 60);
    g.output('out', 'nodelogic_temp_fahrenheit', 'f-r', 'Fahrenheit', 1100, 120);
    g.group('input', 'Input', 'Reads the temperature in degrees Celsius.', ['celsius', 'c9', 'c5', 'c32']);
    g.group('logic', 'Conversion', '°F = °C x 9 / 5 + 32.', ['f']);
    g.group('round', 'Rounding', 'Rounds to 1 decimal.', [r]);
    g.group('output', 'Result', 'Writes the temperature in °F.', ['out']);
    presets.push({
        slug: 'temperature-converter-starter',
        title: 'Temperature Converter',
        description: 'Converts degrees Celsius to Fahrenheit as the visitor types.',
        children: [
            label('nodelogic_temp_title', 'Temperature Converter'),
            label('nodelogic_temp_celsius_label', 'Degrees Celsius'),
            number('nodelogic_temp_celsius', 20, -100, 1000),
            label('nodelogic_temp_fahrenheit_label', 'Degrees Fahrenheit'),
            label('nodelogic_temp_fahrenheit', '68'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values', expect: { nodelogic_temp_fahrenheit: '68' } },
            { name: '37 °C', set: { nodelogic_temp_celsius: 37 }, expect: { nodelogic_temp_fahrenheit: '98.6' } },
        ],
    });
}

{
    const g = graph('project-quote');
    g.element('pages', 'nodelogic_quote_pages', 'Pages', 60, 60);
    g.element('rate', 'nodelogic_quote_rate', 'Price per page', 60, 200);
    g.element('setup', 'nodelogic_quote_setup', 'Setup fee', 60, 340);
    g.calc('total', 'Pages x price + setup', ['pages', 'rate', 'setup'], ['*', '+'], 320, 180);
    g.output('out', 'nodelogic_quote_total', 'total', 'Quote', 600, 180);
    g.group('input', 'Inputs', 'Reads the number of pages, the price per page and the setup fee.', ['pages', 'rate', 'setup']);
    g.group('logic', 'Quote', 'Quote = pages x price per page + setup fee.', ['total']);
    g.group('output', 'Result', 'Writes the quote into the "Your quote" label.', ['out']);
    presets.push({
        slug: 'project-quote-starter',
        title: 'Project Quote',
        description: 'Number of pages, price per page and a setup fee; shows the live project quote.',
        children: [
            label('nodelogic_quote_title', 'Project Quote'),
            label('nodelogic_quote_pages_label', 'Number of pages'),
            seekbar('nodelogic_quote_pages', 5, 1, 30, '#7c3aed'),
            label('nodelogic_quote_rate_label', 'Price per page'),
            number('nodelogic_quote_rate', 150, 0, 99999),
            label('nodelogic_quote_setup_label', 'Setup fee'),
            number('nodelogic_quote_setup', 300, 0, 99999),
            label('nodelogic_quote_total_label', 'Your quote'),
            label('nodelogic_quote_total', '1050'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values', expect: { nodelogic_quote_total: '1050' } },
            { name: '12 pages', set: { nodelogic_quote_pages: 12 }, expect: { nodelogic_quote_total: '2100' } },
        ],
    });
}

/* ======================================================================
   Advanced
   ====================================================================== */

// Plan picker: Switch (match) + Case Value / Default, If Branch, Condition,
// Action If + Set Visibility.
{
    const g = graph('plan-picker');
    g.element('plan', 'nodelogic_plan_choice', 'Chosen plan', 60, 80);
    g.element('seats', 'nodelogic_plan_seats', 'Seats', 60, 640);

    // Price per seat: Switch over the plan value.
    g.str('k-basic', 'basic', 300, 0, '"basic"');
    g.num('p-basic', 9, 300, 80, '9');
    g.str('k-pro', 'pro', 300, 180, '"pro"');
    g.num('p-pro', 19, 300, 260, '19');
    g.str('k-biz', 'business', 300, 360, '"business"');
    g.num('p-biz', 39, 300, 440, '39');
    g.node('case-basic', 'case-value', 'Case basic', {}, 540, 20);
    g.node('case-pro', 'case-value', 'Case pro', {}, 540, 200);
    g.node('case-biz', 'case-value', 'Case business', {}, 540, 380);
    g.node('case-default', 'case-default', 'Default', {}, 540, 520);
    g.wire('k-basic', 'case-basic', 'input0'); g.wire('p-basic', 'case-basic', 'input1');
    g.wire('k-pro', 'case-pro', 'input0'); g.wire('p-pro', 'case-pro', 'input1');
    g.wire('k-biz', 'case-biz', 'input0'); g.wire('p-biz', 'case-biz', 'input1');
    g.wire('p-basic', 'case-default', 'input0');
    g.node('switch', 'switch', 'Price per seat', {}, 800, 240);
    g.wire('plan', 'switch', 'input0');
    g.wire('case-basic', 'switch', 'input1');
    g.wire('case-pro', 'switch', 'input2');
    g.wire('case-biz', 'switch', 'input3');
    g.wire('case-default', 'switch', 'input4');

    // Totals.
    g.calc('total', 'Price x seats', ['switch', 'seats'], ['*'], 1040, 420);
    g.output('out-price', 'nodelogic_plan_price', 'switch', 'Price per seat', 1300, 240);
    g.output('out-total', 'nodelogic_plan_total', 'total', 'Total per month', 1300, 420);

    // Volume: 10+ seats.
    g.num('c10', 10, 300, 720, '10');
    g.condition('volume', 'Seats >= 10', 'seats', '>=', 'c10', 540, 680);
    g.str('msg-yes', 'Volume pricing: talk to us for a 10% discount.', 800, 600, 'Volume message');
    g.str('msg-no', 'Add 10 or more seats for volume pricing.', 800, 760, 'Upsell message');
    g.node('branch-yes', 'node-branch', 'If 10+ seats', {}, 1040, 620);
    g.node('branch-no', 'node-branch', 'If fewer seats', {}, 1040, 780);
    g.wire('volume', 'branch-yes', 'input0'); g.wire('msg-yes', 'branch-yes', 'input1');
    g.node('not-volume', 'not', 'Not 10+', {}, 800, 860);
    g.wire('volume', 'not-volume', 'input0');
    g.wire('not-volume', 'branch-no', 'input0'); g.wire('msg-no', 'branch-no', 'input1');
    g.output('out-note-yes', 'nodelogic_plan_note', 'branch-yes', 'Note (10+ seats)', 1300, 620, 'output0');
    g.output('out-note-no', 'nodelogic_plan_note', 'branch-no', 'Note (fewer seats)', 1300, 780);

    // Badge visibility: Output (no value) -> Action If -> Set Visibility.
    g.output('out-badge', 'nodelogic_plan_badge', null, 'Volume badge', 1300, 960);
    g.node('badge-if', 'action-if', 'Show badge?', { actionIfCondition: false, valueText: '' }, 1540, 960);
    g.wire('out-badge', 'badge-if', 'input0');
    g.wire('volume', 'badge-if', 'input1');
    g.node('badge-show', 'action-set-visibility', 'Show', { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '', actionVisibility: 'show' }, 1780, 900);
    g.node('badge-hide', 'action-set-visibility', 'Hide', { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '', actionVisibility: 'hide' }, 1780, 1020);
    g.wire('badge-if', 'badge-show', 'input0', 'output0');
    g.wire('badge-if', 'badge-hide', 'input0', 'output1');

    g.group('input', 'Inputs', 'Reads the plan chosen in the select and the number of seats.', ['plan', 'seats']);
    g.group('logic', 'Price per seat (Switch)', 'Matches the plan value against basic / pro / business and returns its price per seat; unknown values fall back to the basic price.', ['k-basic', 'p-basic', 'k-pro', 'p-pro', 'k-biz', 'p-biz', 'case-basic', 'case-pro', 'case-biz', 'case-default', 'switch']);
    g.group('output', 'Prices', 'Writes the price per seat and the monthly total (price x seats).', ['total', 'out-price', 'out-total']);
    g.group('logic', 'Volume note (If Branch)', 'Seats >= 10 picks the volume message, otherwise the upsell message; both If Branch nodes write into the same note label, and only the branch that is true passes a value.', ['c10', 'volume', 'msg-yes', 'msg-no', 'branch-yes', 'branch-no', 'not-volume', 'out-note-yes', 'out-note-no']);
    g.group('action', 'Volume badge (Action If)', 'Shows the "Volume pricing" badge with 10+ seats and hides it otherwise.', ['out-badge', 'badge-if', 'badge-show', 'badge-hide']);
    presets.push({
        slug: 'plan-picker-advanced',
        title: 'Plan Picker (Switch, If Branch, Actions)',
        description: 'Select a plan and seats: a Switch node looks up the price, If Branch nodes choose a message and Action If shows a volume badge.',
        children: [
            label('nodelogic_plan_title', 'Choose your plan'),
            label('nodelogic_plan_choice_label', 'Plan'),
            select('nodelogic_plan_choice', 'pro', [{ label: 'Basic ($9 / seat)', value: 'basic' }, { label: 'Pro ($19 / seat)', value: 'pro' }, { label: 'Business ($39 / seat)', value: 'business' }]),
            label('nodelogic_plan_seats_label', 'Seats'),
            number('nodelogic_plan_seats', 5, 1, 500),
            label('nodelogic_plan_price_label', 'Price per seat'),
            label('nodelogic_plan_price', '19'),
            label('nodelogic_plan_total_label', 'Total per month'),
            label('nodelogic_plan_total', '95'),
            label('nodelogic_plan_note', 'Add 10 or more seats for volume pricing.'),
            label('nodelogic_plan_badge', 'Volume pricing'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values (pro, 5 seats)', expect: { nodelogic_plan_price: '19', nodelogic_plan_total: '95', nodelogic_plan_note: 'Add 10 or more seats for volume pricing.' }, hidden: { nodelogic_plan_badge: true } },
            { name: 'business, 12 seats', set: { nodelogic_plan_choice: 'business', nodelogic_plan_seats: 12 }, expect: { nodelogic_plan_price: '39', nodelogic_plan_total: '468', nodelogic_plan_note: 'Volume pricing: talk to us for a 10% discount.' }, hidden: { nodelogic_plan_badge: false } },
            { name: 'back to basic, 2 seats', set: { nodelogic_plan_choice: 'basic', nodelogic_plan_seats: 2 }, expect: { nodelogic_plan_price: '9', nodelogic_plan_total: '18', nodelogic_plan_note: 'Add 10 or more seats for volume pricing.' }, hidden: { nodelogic_plan_badge: true } },
        ],
    });
}

// Ticket order: Element Reference, Get Children, Elements by Class, For Each,
// Element Property, Array Sum.
{
    const g = graph('ticket-order');
    g.ref('items', 'nodelogic_tickets_items', 'Quantities box', 60, 80);
    g.node('children', 'get-children', 'Get Children', { getChildrenMode: 'all', getChildrenReturnAs: 'children', selectedElement: '', elementUseManualId: false, customElementId: '' }, 300, 80);
    g.wire('items', 'children', 'input0');
    g.node('each', 'array-for-each', 'For Each field', {}, 540, 80);
    g.wire('children', 'each', 'input0');
    g.node('value', 'element-property', 'Field value', { elementProperty: 'value', elementPropertyUseManual: false, elementPropertyType: 'number', elementPropertyMode: 'single', selectedElement: '', elementUseManualId: false, customElementId: '' }, 780, 80);
    g.wire('each', 'value', 'input0');
    g.node('sum', 'array-sum', 'Total tickets', {}, 1020, 80);
    g.wire('value', 'sum', 'input0');
    g.output('out-count', 'nodelogic_tickets_count', 'sum', 'Tickets', 1260, 80);

    g.str('cls', 'slider-number', 300, 300, '"slider-number"');
    g.node('fields', 'elements-by-class', 'Quantity fields', { classNames: 'slider-number' }, 540, 300);
    g.wire('cls', 'fields', 'input0');
    g.wire('items', 'fields', 'input1');
    g.output('out-types', 'nodelogic_tickets_types', 'fields', 'Ticket types', 1260, 300, 'output1');

    g.element('price', 'nodelogic_tickets_price', 'Ticket price', 780, 460);
    g.calc('total', 'Tickets x price', ['sum', 'price'], ['*'], 1020, 460);
    g.output('out-total', 'nodelogic_tickets_total', 'total', 'Order total', 1260, 460);

    g.group('data', 'Read all quantities (Get Children + For Each)', 'Gets every field inside the "Quantities" box, reads each field value with Element Property and adds them up with Array Sum.', ['items', 'children', 'each', 'value', 'sum', 'out-count']);
    g.group('data', 'Count ticket types (Elements by Class)', 'Finds the number fields (class "slider-number") inside the same box and writes how many ticket types there are.', ['cls', 'fields', 'out-types']);
    g.group('output', 'Order total', 'Multiplies the number of tickets by the ticket price.', ['price', 'total', 'out-total']);
    presets.push({
        slug: 'ticket-order-advanced',
        title: 'Ticket Order (Get Children, Arrays)',
        description: 'Any number of quantity fields in one box: Get Children, For Each, Element Property and Array Sum add them up; Elements by Class counts them.',
        children: [
            label('nodelogic_tickets_title', 'Tickets'),
            container('nodelogic_tickets_row', { rows: 1, columns: 2, presetId: 'ticket-order-row' }, [
                container('nodelogic_tickets_names', { presetId: 'ticket-order-names' }, [label('nodelogic_tickets_adult_label', 'Adults'), label('nodelogic_tickets_child_label', 'Children'), label('nodelogic_tickets_senior_label', 'Seniors')]),
                container('nodelogic_tickets_items', { presetId: 'ticket-order-items' }, [number('nodelogic_tickets_adult', 2, 0, 20), number('nodelogic_tickets_child', 1, 0, 20), number('nodelogic_tickets_senior', 0, 0, 20)]),
            ]),
            label('nodelogic_tickets_price_label', 'Ticket price'),
            number('nodelogic_tickets_price', 25, 0, 9999),
            label('nodelogic_tickets_count_label', 'Tickets'),
            label('nodelogic_tickets_count', '3'),
            label('nodelogic_tickets_types_label', 'Ticket types'),
            label('nodelogic_tickets_types', '3'),
            label('nodelogic_tickets_total_label', 'Order total'),
            label('nodelogic_tickets_total', '75'),
        ],
        graph: g.state(),
        checks: [
            { name: 'default values', expect: { nodelogic_tickets_count: '3', nodelogic_tickets_types: '3', nodelogic_tickets_total: '75' } },
            { name: 'more tickets', set: { nodelogic_tickets_senior: 4, nodelogic_tickets_adult: 1 }, expect: { nodelogic_tickets_count: '6', nodelogic_tickets_total: '150' } },
        ],
    });
}

// FAQ switcher: Trigger Group + Action Event (click) + Set Text / Set Style,
// Element Reference + Get Children (single) as the Output target.
{
    const g = graph('faq-switcher');
    g.ref('box', 'nodelogic_faq_box', 'Answer box', 60, 200);
    g.node('answer', 'get-children', 'Answer (2nd child)', { getChildrenMode: 'single', getChildrenSingleIndex: 1, getChildrenReturnAs: 'child', selectedElement: '', elementUseManualId: false, customElementId: '' }, 300, 200);
    g.wire('box', 'answer', 'input0');
    g.output('out', '', null, 'Answer text', 540, 200);
    g.wire('answer', 'out', 'input0');
    const topics = [
        ['shipping', 'nodelogic_faq_t_shipping', 'Orders ship within 2 business days; delivery takes 3-5 days.', '#38bdf8'],
        ['returns', 'nodelogic_faq_t_returns', 'You can return any item within 30 days for a full refund.', '#34d399'],
        ['payment', 'nodelogic_faq_t_payment', 'We accept all major cards and PayPal.', '#f472b6'],
    ];
    const actionKeys = [];
    topics.forEach(([key, trigger, text, color], index) => {
        const y = 60 + index * 220;
        g.node(`on-${key}`, 'action-event', `On click: ${key}`, { actionEventType: 'click', actionTargetId: trigger, actionTargetManualId: '', actionUseManualId: false }, 800, y);
        g.wire('out', `on-${key}`, 'input0');
        g.node(`text-${key}`, 'action-set-text', `Show ${key} answer`, { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '', valueText: text }, 1060, y - 30);
        g.node(`style-${key}`, 'action-set-style', `Accent ${key}`, { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '', actionStyleProperty: 'border-left', valueText: `4px solid ${color}` }, 1060, y + 60);
        g.wire(`on-${key}`, `text-${key}`, 'input0');
        g.wire(`on-${key}`, `style-${key}`, 'input0');
        actionKeys.push(`on-${key}`, `text-${key}`, `style-${key}`);
    });
    g.group('data', 'Answer target (Get Children)', 'Element Reference picks the answer box; Get Children returns its 2nd child (the answer text), which the Output targets through its Element pin.', ['box', 'answer', 'out']);
    g.group('action', 'Topic buttons (Action Event)', 'Each button click (Action Event) writes that topic\'s answer with Set Text and colors the answer border with Set Style.', actionKeys);
    presets.push({
        slug: 'faq-switcher-advanced',
        title: 'FAQ Switcher (Action Events)',
        description: 'Topic buttons swap the answer text and its accent color on click, using Action Event, Set Text, Set Style and Get Children.',
        children: [
            label('nodelogic_faq_title', 'Frequently asked questions'),
            triggers('nodelogic_faq_topics', 'Topics', topics.map(([key, trigger]) => ({ id: trigger, label: key.charAt(0).toUpperCase() + key.slice(1) }))),
            container('nodelogic_faq_box', { presetId: 'faq-switcher-box' }, [
                label('nodelogic_faq_heading', 'Answer'),
                label('nodelogic_faq_answer', 'Choose a topic above.'),
            ]),
        ],
        graph: g.state(),
        checks: [
            { name: 'before a click', expect: { nodelogic_faq_answer: 'Choose a topic above.' } },
            { name: 'click Returns', click: 'nodelogic_faq_t_returns', expect: { nodelogic_faq_answer: 'You can return any item within 30 days for a full refund.' }, style: { nodelogic_faq_answer: { 'border-left': '4px solid #34d399' } } },
            { name: 'click Payment', click: 'nodelogic_faq_t_payment', expect: { nodelogic_faq_answer: 'We accept all major cards and PayPal.' } },
        ],
    });
}

module.exports = presets;
