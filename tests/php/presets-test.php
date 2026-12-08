<?php
/**
 * Starter presets + compile on save.
 *
 *   php tests/php/presets-test.php
 *
 * No WordPress needed (minimal stubs; the block registry is loaded from the
 * real block.json files and render_block() runs the real block templates).
 *
 * Presets (presets/presets.json, built by tools/build-presets.js):
 *  - registered once each, valid markup (nested containers included);
 *  - every Calculation input is wired - constants are visible Number nodes,
 *    no hidden manual values; every node belongs to a group and every group
 *    has an English description;
 *  - every Element / Output target exists in the preset;
 *  - END TO END: the preset markup (real templates) + the editor-compiled
 *    formula run in the real frontend.js (jsdom), and each preset's checks
 *    (default values, typing, selecting, clicking) show the expected text.
 *
 * Compile on save (compile-on-save.php): Gutenberg + Elementor sources,
 * unchanged graphs keep their artifact, removed logic blocks lose theirs,
 * synced patterns are followed, users who cannot edit the post compile nothing.
 */

define('ABSPATH', __DIR__);
$GLOBALS['nl'] = ['filters' => [], 'actions' => [], 'patterns' => [], 'meta' => [], 'options' => [], 'posts' => [], 'can_edit' => true, 'unique' => 0];

function add_action($hook, $cb, $priority = 10, $args = 1) { $GLOBALS['nl']['actions'][$hook][] = $cb; }
function add_filter($hook, $cb, $priority = 10, $args = 1) { $GLOBALS['nl']['filters'][$hook][] = [$cb, $args]; }
function apply_filters($hook, $value, ...$rest)
{
    foreach ($GLOBALS['nl']['filters'][$hook] ?? [] as [$cb, $args]) {
        $value = $cb(...array_slice(array_merge([$value], $rest), 0, max(1, $args)));
    }
    return $value;
}
function __($text, $domain = null) { return $text; }
function esc_attr($text) { return htmlspecialchars((string) $text, ENT_QUOTES, 'UTF-8'); }
function esc_html($text) { return htmlspecialchars((string) $text, ENT_QUOTES, 'UTF-8'); }
function sanitize_key($key) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower((string) $key)); }
function wp_json_encode($data, $flags = 0) { return json_encode($data, $flags); }
function wp_unique_id($prefix = '') { return $prefix . (++$GLOBALS['nl']['unique']); }
function selected($a, $b = true, $echo = true) { $r = (string) $a === (string) $b ? " selected='selected'" : ''; if ($echo) { echo $r; } return $r; }
function checked($a, $b = true, $echo = true) { $r = (string) $a === (string) $b ? " checked='checked'" : ''; if ($echo) { echo $r; } return $r; }
function register_block_pattern($name, $args) { $GLOBALS['nl']['patterns'][$name][] = $args; return true; }
function get_template() { return 'twentytwentyfive'; }
function is_post_type_viewable($type) { return in_array($type, ['post', 'page'], true); }
function is_wp_error($thing) { return $thing instanceof WP_Error; }
function get_post_meta($id, $key, $single = false) { return $GLOBALS['nl']['meta'][$id][$key] ?? ''; }
function update_post_meta($id, $key, $value) { $GLOBALS['nl']['meta'][$id][$key] = $value; return true; }
function delete_post_meta($id, $key) { unset($GLOBALS['nl']['meta'][$id][$key]); return true; }
function get_option($key, $default = false) { return $GLOBALS['nl']['options'][$key] ?? $default; }
function update_option($key, $value, $autoload = null) { $GLOBALS['nl']['options'][$key] = $value; return true; }
function current_user_can($cap, ...$args) { return $GLOBALS['nl']['can_edit']; }
function wp_is_post_revision($id) { return false; }
function wp_is_post_autosave($id) { return false; }
function get_post($id) { return $GLOBALS['nl']['posts'][$id] ?? null; }
function do_blocks($content) { return $content; } // children are rendered already
/** Minimal parse_blocks for block comments (self-closing or with inner blocks). */
function parse_blocks($content)
{
    $blocks = [];
    $stack = [];
    preg_match_all('/<!--\s+(\/)?wp:([a-z0-9\/-]+)(\s+(\{.*?\}))?\s*(\/)?-->/s', (string) $content, $matches, PREG_SET_ORDER);
    foreach ($matches as $m) {
        $name = strpos($m[2], '/') === false ? 'core/' . $m[2] : $m[2];
        if ($m[1] === '/') {
            $done = array_pop($stack);
            if ($stack) { $stack[count($stack) - 1]['innerBlocks'][] = $done; } else { $blocks[] = $done; }
            continue;
        }
        $block = ['blockName' => $name, 'attrs' => isset($m[4]) && $m[4] !== '' ? json_decode($m[4], true) : [], 'innerBlocks' => []];
        if (!empty($m[5])) {
            if ($stack) { $stack[count($stack) - 1]['innerBlocks'][] = $block; } else { $blocks[] = $block; }
        } else {
            $stack[] = $block;
        }
    }
    return $blocks;
}

class WP_Error
{
    public $code;
    public function __construct($code = '', $message = '', $data = '') { $this->code = $code; }
}

final class WP_Block_Type
{
    public $name; public $attributes; public $render_file;
    public function __construct($name, $attributes, $render_file) { $this->name = $name; $this->attributes = $attributes; $this->render_file = $render_file; }
}

final class WP_Block_Type_Registry
{
    private static $instance;
    public $types = [];
    public static function get_instance() { return self::$instance ?: (self::$instance = new self()); }
    public function get_registered($name) { return $this->types[$name] ?? null; }
    public function load(string $json): void
    {
        $data = json_decode((string) file_get_contents($json), true);
        $render = isset($data['render']) ? dirname($json) . '/' . substr($data['render'], strlen('file:./')) : null;
        $this->types[$data['name']] = new WP_Block_Type($data['name'], $data['attributes'] ?? [], $render);
    }
}

function render_block_with_content(string $name, array $attributes, string $content = ''): string
{
    $type = WP_Block_Type_Registry::get_instance()->get_registered($name);
    if (!$type || !$type->render_file) {
        return '';
    }
    foreach ($type->attributes as $key => $attribute) {
        if (!array_key_exists($key, $attributes) && array_key_exists('default', $attribute)) {
            $attributes[$key] = $attribute['default'];
        }
    }
    ob_start();
    include $type->render_file;
    return (string) ob_get_clean();
}

/** Renders a preset block tree with the real templates. */
function render_preset_block(array $block): string
{
    $inner = implode("\n", array_map('render_preset_block', $block['children'] ?? []));
    return render_block_with_content($block['name'], $block['attrs'] ?? [], $inner);
}

$root = dirname(__DIR__, 2);
$registry = WP_Block_Type_Registry::get_instance();
foreach (['buttons-block.json', 'array-list-block.json', 'trigger-group-block.json', 'preset-container-block.json'] as $file) {
    $registry->load("$root/$file");
}
foreach (glob("$root/blocks/element-*/block.json") as $file) {
    $registry->load($file);
}
require "$root/nodelogic-graph-builder.php";

$pass = 0;
$fail = 0;
function check(string $label, bool $ok, string $detail = ''): void
{
    global $pass, $fail;
    if ($ok) { $pass++; echo "PASS  $label\n"; return; }
    $fail++;
    echo "FAIL  $label" . ($detail !== '' ? "\n      $detail" : '') . "\n";
}

/* ---------- Presets ---------- */
nodelogic_graph_builder_register_presets();
$presets = nodelogic_graph_builder_preset_definitions();
$patterns = $GLOBALS['nl']['patterns'];
check('11 presets (8 calculators + 3 advanced)', count($presets) === 11, implode(', ', array_keys($presets)));
check('built-in preset slugs kept', isset($presets['price-calculator-starter'], $presets['estimate-calculator-starter']));
check('the main file no longer registers its own (stale) presets', substr_count((string) file_get_contents("$root/nodelogic-graph-builder.php"), 'register_block_pattern(') === 0);
check('presets register on init after the category', in_array('nodelogic_graph_builder_register_presets', $GLOBALS['nl']['actions']['init'] ?? [], true));

$advancedTypes = [];
$cases = [];
foreach ($presets as $slug => $preset) {
    $name = 'nodelogic-graph-builder/' . $slug;
    check("$slug: registered once with title + description", count($patterns[$name] ?? []) === 1 && ($patterns[$name][0]['title'] ?? '') !== '' && ($patterns[$name][0]['description'] ?? '') !== '');
    $content = $patterns[$name][0]['content'] ?? '';
    $parsed = parse_blocks($content);
    check("$slug: markup = container + logic block", count($parsed) === 2 && $parsed[0]['blockName'] === 'custom/nodelogic-preset-container' && $parsed[1]['blockName'] === 'custom/nodelogic-logic');
    $logic = $parsed[1]['attrs'] ?? [];
    $state = $preset['graphState'];
    check("$slug: logic block carries the editor-compiled state", ($logic['formula'] ?? null) === $state['formula'] && ($logic['graphState']['formula'] ?? null) === $state['formula'] && strpos($state['formula'], '({ ') === 0);

    // Ids in the preset markup (nested containers included).
    $ids = [];
    $walk = static function (array $blocks) use (&$walk, &$ids): void {
        foreach ($blocks as $block) {
            foreach (['sliderId', 'containerId', 'groupId'] as $key) {
                if (!empty($block['attrs'][$key])) { $ids[$block['attrs'][$key]] = $block['blockName']; }
            }
            foreach ($block['attrs']['items'] ?? [] as $item) {
                if (!empty($item['id'])) { $ids[$item['id']] = 'trigger'; }
            }
            $walk($block['innerBlocks'] ?? []);
        }
    };
    $walk($parsed[0]['innerBlocks']);

    $nodes = [];
    foreach ($state['elements'] as $node) { $nodes[$node['id']] = $node; $advancedTypes[$node['type']] = true; }
    $wired = [];
    foreach ($state['connections'] as $c) { $wired[$c['toId']][$c['toInput']] = true; }
    $problems = [];
    foreach ($nodes as $id => $node) {
        if ($node['type'] === 'calculation') {
            $count = count($node['data']['inputValues'] ?? []);
            for ($i = 0; $i < max(2, $count); $i++) {
                if (empty($wired[$id]['input' . $i])) { $problems[] = "$id input$i has no wire (hidden manual value)"; }
            }
        }
        foreach (['selectedElement', 'actionTargetId'] as $key) {
            $target = (string) ($node['data'][$key] ?? '');
            if ($target !== '' && !isset($ids[$target])) { $problems[] = "$id targets missing #$target"; }
        }
        if ($node['type'] === 'output' && empty($node['data']['outputTargetElementPin'])) { $problems[] = "$id uses the legacy Output pin layout"; }
    }
    check("$slug: no hidden constants, every target exists", !$problems, implode('; ', array_slice($problems, 0, 4)));

    $grouped = [];
    $badGroups = [];
    foreach ($state['groups'] as $group) {
        if (trim((string) ($group['name'] ?? '')) === '' || strlen(trim((string) ($group['description'] ?? ''))) < 20) { $badGroups[] = $group['id'] ?? '?'; }
        if (preg_match('/[ąćęłńóśźż]/u', (string) ($group['description'] ?? ''))) { $badGroups[] = ($group['id'] ?? '?') . ' (not English)'; }
        foreach ($group['memberIds'] ?? [] as $member) { $grouped[$member] = true; }
    }
    $ungrouped = array_diff(array_keys($nodes), array_keys($grouped));
    check("$slug: every node is in a group with an English description", !$ungrouped && !$badGroups, implode(', ', array_merge($ungrouped, $badGroups)));

    $html = render_preset_block(['name' => 'custom/nodelogic-preset-container', 'attrs' => $parsed[0]['attrs'], 'children' => $preset['children']]);
    $cases[] = ['slug' => $slug, 'html' => $html, 'formula' => $state['formula'], 'outputConfigs' => $preset['outputConfigs'] ?? [], 'checks' => $preset['checks']];
}

foreach (['switch', 'case-value', 'case-default', 'node-branch', 'condition', 'not', 'element-ref', 'element-property', 'get-children', 'elements-by-class', 'array-for-each', 'array-sum', 'action-if', 'action-set-visibility', 'action-event', 'action-set-text', 'action-set-style', 'number', 'constant-string'] as $type) {
    check("advanced presets use the $type node", isset($advancedTypes[$type]));
}

// End to end in the real runtime.
$tmp = tempnam(sys_get_temp_dir(), 'nlp');
file_put_contents($tmp, json_encode($cases));
$json = shell_exec('node ' . escapeshellarg("$root/tests/php/presets-e2e.js") . ' ' . escapeshellarg($tmp));
@unlink($tmp);
$results = json_decode((string) $json, true);
check('end-to-end runner ran', is_array($results) && count($results) >= count($cases), substr((string) $json, 0, 400));
foreach ((array) $results as $r) {
    check("{$r['slug']}: {$r['check']} (real frontend.js)", (bool) $r['ok'], (string) $r['detail']);
}

// presets.json is what build-presets.js produces from the definitions.
$build = shell_exec('node ' . escapeshellarg("$root/tools/build-presets.js") . ' --check 2>&1');
check('presets/presets.json is up to date with tools/presets/definitions.js', strpos((string) $build, 'is up to date') !== false, trim((string) $build));

/* ---------- Compile on save ---------- */
$GLOBALS['nl']['options'] = [];
$GLOBALS['nl']['meta'] = [];
$price = $presets['price-calculator-starter']['graphState'];
$logicComment = static function (string $editorId, array $state): string {
    return '<!-- wp:custom/nodelogic-logic ' . json_encode(['editorId' => $editorId, 'graphState' => $state, 'formula' => $state['formula'], 'outputConfigs' => ['x' => ['executeOnLoad' => true]]]) . ' /-->';
};
$post = (object) ['ID' => 10, 'post_content' => "<!-- wp:paragraph -->\n<p>Hi</p>\n<!-- /wp:paragraph -->\n" . $logicComment('ABC-123', $price)];
nodelogic_compile_on_save_post(10, $post);
$compiled = get_post_meta(10, '_nodelogic_compiled_graphs', true);
$registry = get_option('_nodelogic_compiled_graph_registry', []);
check('save: logic block compiled into post meta + registry', isset($compiled['abc-123'], $registry['abc-123']) && $compiled['abc-123']['formula'] === $price['formula'] && $compiled['abc-123']['postId'] === 10);
check('save: the logic endpoint can serve it (same artifact shape as the editor compile)', isset($compiled['abc-123']['hash'], $compiled['abc-123']['outputConfigs']) && $compiled['abc-123']['version'] === 1);
$compiledAt = $compiled['abc-123']['compiledAt'];
$result = nodelogic_compile_post_graphs(10, nodelogic_collect_gutenberg_logic_sources(parse_blocks($post->post_content)));
check('save again: unchanged graph keeps its artifact', $result === ['abc-123' => 'unchanged'] && get_post_meta(10, '_nodelogic_compiled_graphs', true)['abc-123']['compiledAt'] === $compiledAt);

$GLOBALS['nl']['can_edit'] = false;
$post2 = (object) ['ID' => 11, 'post_content' => $logicComment('ZZZ', $price)];
nodelogic_compile_on_save_post(11, $post2);
check('save: a user who cannot edit the post compiles nothing', get_post_meta(11, '_nodelogic_compiled_graphs', true) === '');
$GLOBALS['nl']['can_edit'] = true;

// Synced pattern: its logic belongs to the page that shows it.
$GLOBALS['nl']['posts'][50] = (object) ['ID' => 50, 'post_content' => $logicComment('SYNCED-1', $presets['bmi-calculator-starter']['graphState'])];
$post->post_content .= "\n<!-- wp:block {\"ref\":50} /-->";
nodelogic_compile_on_save_post(10, $post);
$compiled = get_post_meta(10, '_nodelogic_compiled_graphs', true);
check('save: synced pattern logic compiled with the page', isset($compiled['synced-1'], $compiled['abc-123']));

// Removing the logic block removes its artifact.
$post->post_content = "<!-- wp:paragraph -->\n<p>No logic</p>\n<!-- /wp:paragraph -->";
nodelogic_compile_on_save_post(10, $post);
check('save: removed logic blocks lose their artifacts', get_post_meta(10, '_nodelogic_compiled_graphs', true) === '' && !isset(get_option('_nodelogic_compiled_graph_registry', [])['abc-123']));

// Elementor.
$GLOBALS['nl']['meta'][20]['_elementor_data'] = json_encode([
    ['id' => 'sec1', 'elType' => 'section', 'elements' => [
        ['id' => 'w1', 'elType' => 'widget', 'widgetType' => 'nodelogic_logic_widget', 'settings' => ['editor_id' => 'el-graph', 'formula' => $price['formula'], 'graph_state' => json_encode($price), 'output_configs' => '{}']],
        ['id' => 'w2', 'elType' => 'widget', 'widgetType' => 'nodelogic_logic_widget', 'settings' => ['formula' => $price['formula'], 'graph_state' => json_encode($price)]],
    ]],
]);
$document = new class { public function get_main_id() { return 20; } };
nodelogic_compile_on_elementor_save($document);
$compiled = get_post_meta(20, '_nodelogic_compiled_graphs', true);
check('Elementor save: logic widgets compiled (stored id and the elementor-<id> fallback)', isset($compiled['el-graph'], $compiled['elementor-w2']));
$GLOBALS['nl']['meta'][20]['_elementor_edit_mode'] = 'builder';
nodelogic_compile_on_save_post(20, (object) ['ID' => 20, 'post_content' => '<p>Elementor HTML</p>']);
check('Elementor page: the post content save does not wipe the widget artifacts', isset(get_post_meta(20, '_nodelogic_compiled_graphs', true)['el-graph']));

// Empty graph: nothing to run, stale artifact dropped.
$post3 = (object) ['ID' => 30, 'post_content' => $logicComment('EMPTY', array_merge($price, ['formula' => '']))];
$GLOBALS['nl']['meta'][30]['_nodelogic_compiled_graphs'] = ['empty' => ['hash' => 'old', 'postId' => 30]];
nodelogic_compile_on_save_post(30, $post3);
check('save: an empty graph drops its stale artifact', get_post_meta(30, '_nodelogic_compiled_graphs', true) === '');

check('hooks: save_post and elementor/document/after_save', in_array('nodelogic_compile_on_save_post', $GLOBALS['nl']['actions']['save_post'] ?? [], true) && in_array('nodelogic_compile_on_elementor_save', $GLOBALS['nl']['actions']['elementor/document/after_save'] ?? [], true));

echo "\n$pass passed, $fail failed\n";
exit($fail > 0 ? 1 : 0);
