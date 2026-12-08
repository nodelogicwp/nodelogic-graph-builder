<?php
/**
 * Elementor element widgets + Blocksy integration.
 *
 *   php tests/php/integrations-test.php
 *
 * Minimal WordPress / Elementor stubs. The block registry is loaded from the
 * plugin's real block.json files and render_block() runs the real block
 * templates, so the checks see the markup the graph runtime reads.
 */

namespace Elementor {
    class Controls_Manager
    {
        const TEXT = 'text';
        const NUMBER = 'number';
        const SELECT = 'select';
        const SWITCHER = 'switcher';
        const COLOR = 'color';
        const REPEATER = 'repeater';
        const HIDDEN = 'hidden';
        const RAW_HTML = 'raw_html';
        const TAB_CONTENT = 'content';
        const TAB_STYLE = 'style';
    }

    abstract class Widget_Base
    {
        public $nlSections = [];
        public $nlControls = [];
        public $nlSettings = [];
        public $nlId = 'abc1234';
        public function __construct($data = [], $args = null) {}
        public function get_id() { return $this->nlId; }
        protected function start_controls_section($id, $args) { $this->nlSections[$id] = $args; $this->nlSection = $id; }
        protected function end_controls_section() {}
        protected function add_control($id, $args) { $args['section'] = $this->nlSection; $this->nlControls[$id] = $args; }
        public function get_settings_for_display() { return $this->nlSettings; }
        public function nlRegister() { $this->register_controls(); return $this; }
        public function nlRender(array $settings) { $this->nlSettings = $settings; ob_start(); $this->render(); return (string) ob_get_clean(); }
    }
}

namespace {
    define('ABSPATH', __DIR__);
    $GLOBALS['nl'] = ['filters' => [], 'actions' => [], 'template' => 'twentytwentyfive', 'inline_css' => [], 'unique' => 0];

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
    function get_template() { return $GLOBALS['nl']['template']; }
    function is_post_type_viewable($type) { return in_array($type, ['post', 'page'], true); }
    function wp_add_inline_style($handle, $css) { $GLOBALS['nl']['inline_css'][$handle][] = $css; }
    function register_block_pattern($name, $args) { return true; }
    function selected($a, $b = true, $echo = true) { $r = (string) $a === (string) $b ? " selected='selected'" : ''; if ($echo) { echo $r; } return $r; }
    function checked($a, $b = true, $echo = true) { $r = (string) $a === (string) $b ? " checked='checked'" : ''; if ($echo) { echo $r; } return $r; }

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

    function render_block($parsed)
    {
        $parsed = apply_filters('render_block_data', $parsed, $parsed, null);
        $type = WP_Block_Type_Registry::get_instance()->get_registered($parsed['blockName']);
        if (!$type || !$type->render_file) {
            return '';
        }
        $attributes = $parsed['attrs'];
        foreach ($type->attributes as $key => $attribute) {
            if (!array_key_exists($key, $attributes) && array_key_exists('default', $attribute)) {
                $attributes[$key] = $attribute['default'];
            }
        }
        ob_start();
        include $type->render_file;
        return (string) ob_get_clean();
    }

    $root = dirname(__DIR__, 2);
    $registry = WP_Block_Type_Registry::get_instance();
    foreach (['buttons-block.json', 'array-list-block.json', 'trigger-group-block.json'] as $file) {
        $registry->load("$root/$file");
    }
    foreach (glob("$root/blocks/element-*/block.json") as $file) {
        $registry->load($file);
    }

    require "$root/blocksy.php";
    require "$root/elementor-elements.php";

    $pass = 0;
    $fail = 0;
    function check(string $label, bool $ok, string $detail = ''): void
    {
        global $pass, $fail;
        if ($ok) { $pass++; echo "PASS  $label\n"; return; }
        $fail++;
        echo "FAIL  $label" . ($detail !== '' ? "\n      $detail" : '') . "\n";
    }

    // ---------- Elementor widgets ----------
    $manager = new class {
        public $widgets = [];
        public function register($widget) { $this->widgets[$widget->get_name()] = $widget; }
    };
    nodelogic_elementor_register_element_widgets($manager);
    $map = nodelogic_elementor_element_blocks();
    check('10 element widgets registered', count($manager->widgets) === 10, implode(', ', array_keys($manager->widgets)));
    check('registered on elementor/widgets/register', in_array('nodelogic_elementor_register_element_widgets', $GLOBALS['nl']['actions']['elementor/widgets/register'] ?? [], true));

    foreach ($manager->widgets as $name => $widget) {
        $widget->nlRegister();
        $config = $map[$name];
        check("$name: in the NodeLogic category with the element styles", $widget->get_categories() === ['nodelogic'] && $widget->get_style_depends() === ['nodelogic-frontend-style']);
        $idControl = $widget->nlControls[$config['idKey']] ?? null;
        check("$name: Element ID control, empty by default", $idControl && $idControl['type'] === 'text' && $idControl['default'] === '' && $idControl['section'] === 'nodelogic_content');
        check("$name: editorId is not exposed", !isset($widget->nlControls['editorId']));
        $styleInContent = array_filter(array_keys($widget->nlControls), static function ($key) use ($widget) {
            return nodelogic_elementor_is_style_attribute($key) && $widget->nlControls[$key]['section'] !== 'nodelogic_style';
        });
        check("$name: box / color settings live in the Style tab", !$styleInContent, implode(', ', $styleInContent));

        // Default render: fallback ID, markup from the block template.
        $html = $widget->nlRender([]);
        $fallback = 'nodelogic_abc1234';
        if ($name === 'nodelogic_el_trigger_group') {
            // No group id in the template: every trigger button is a target.
            check("$name: default triggers get stable element IDs", strpos($html, 'id="' . $fallback . '_1"') !== false && strpos($html, 'id="' . $fallback . '_2"') !== false, substr(trim($html), 0, 160));
            $html = $widget->nlRender(['items' => [['_id' => 'q', 'id' => 'buy', 'label' => 'Buy'], ['_id' => 'r', 'id' => '', 'label' => 'More']]]);
            check("$name: custom trigger ID kept, empty one filled", strpos($html, 'id="buy"') !== false && strpos($html, 'id="' . $fallback . '_2"') !== false);
            continue;
        }
        check("$name: renders with the fallback element ID", strpos($html, 'id="' . $fallback . '"') !== false || strpos($html, 'data-nodelogic-id="' . $fallback . '"') !== false, substr(trim($html), 0, 160));
        $html = $widget->nlRender([$config['idKey'] => 'my_field']);
        check("$name: custom element ID wins", strpos($html, '"my_field"') !== false && strpos($html, '"' . $fallback . '"') === false);
    }

    // Control types.
    $number = $manager->widgets['nodelogic_el_number'];
    check('number: min / max / value are NUMBER controls with block defaults', $number->nlControls['min']['type'] === 'number' && $number->nlControls['max']['default'] === 100 && $number->nlControls['value']['type'] === 'number');
    $radio = $manager->widgets['nodelogic_el_radio'];
    check('radio: options are a repeater (label / value) with the block defaults', $radio->nlControls['options']['type'] === 'repeater' && array_column($radio->nlControls['options']['fields'], 'name') === ['label', 'value'] && count($radio->nlControls['options']['default']) === 2);
    $seek = $manager->widgets['nodelogic_el_seekbar'];
    check('seekbar: colors are COLOR controls', $seek->nlControls['trackProgressColor']['type'] === 'color' && $seek->nlControls['thumbValueColor']['type'] === 'color');
    $buttons = $manager->widgets['nodelogic_el_button_group'];
    check('button group: showTitle is a switcher, borderStyle a select', $buttons->nlControls['showTitle']['type'] === 'switcher' && $buttons->nlControls['borderStyle']['type'] === 'select' && isset($buttons->nlControls['borderStyle']['options']['dashed']));
    check('button group: buttons repeater includes the per-button element ID', in_array('id', array_column($buttons->nlControls['buttons']['fields'], 'name'), true));

    // Settings -> attributes.
    $attrs = nodelogic_elementor_settings_to_attributes(
        ['min' => '5', 'max' => '', 'value' => 'abc', 'sliderId' => '', 'unknown' => 'x'],
        WP_Block_Type_Registry::get_instance()->get_registered('custom/element-number')->attributes,
        'sliderId',
        'F00D12'
    );
    ksort($attrs);
    check('settings: numbers cast, empty / invalid numbers fall back to block defaults, unknown keys dropped', $attrs === ['min' => 5, 'sliderId' => 'nodelogic_f00d12'], json_encode($attrs));
    $attrs = nodelogic_elementor_settings_to_attributes(
        ['options' => [['_id' => 'e1', 'label' => 'Small', 'value' => '10'], ['_id' => 'e2', 'label' => 'Large', 'value' => 20]]],
        WP_Block_Type_Registry::get_instance()->get_registered('custom/element-radio')->attributes,
        'sliderId',
        'x1'
    );
    check('settings: repeater _id removed, values as strings', $attrs['options'] === [['label' => 'Small', 'value' => '10'], ['label' => 'Large', 'value' => '20']], json_encode($attrs));

    $html = $radio->nlRender(['sliderId' => 'size', 'options' => [['_id' => 'a', 'label' => 'Small <b>', 'value' => 's"x']]]);
    check('radio: repeater options rendered and escaped by the block template', strpos($html, 'Small &lt;b&gt;') !== false && strpos($html, 's&quot;x') !== false && strpos($html, '<b>') === false);
    $html = $number->nlRender(['sliderId' => '"><script>alert(1)</script>']);
    check('element ID is escaped', strpos($html, '<script>') === false);
    $html = $manager->widgets['nodelogic_el_array_list']->nlRender(['listId' => 'results', 'columns' => '3', 'listHeight' => '200', 'emptyText' => 'Nothing <yet>']);
    check('array list: same markup as the block save()', strpos($html, 'data-nodelogic-array-list="1"') !== false && strpos($html, 'data-nodelogic-columns="3"') !== false && strpos($html, 'repeat(3, minmax(0, 1fr))') !== false && strpos($html, 'max-height:200px') !== false && strpos($html, 'Nothing &lt;yet&gt;') !== false);
    check('editor map script', nodelogic_elementor_element_map_script() === 'window.nodelogicElementorElements = ' . json_encode(array_map(static function ($c) { return ['block' => $c['block'], 'idKey' => $c['idKey']]; }, $map)) . ';');

    // ---------- Blocksy ----------
    $seekbarHtml = static function (array $settings = []) use ($seek): string { return $seek->nlRender($settings + ['sliderId' => 's']); };
    check('without Blocksy: colors unchanged', strpos($seekbarHtml(), 'var(--theme-palette') === false && !nodelogic_is_viewable_test('ct_content_block'));

    $GLOBALS['nl']['template'] = 'blocksy';
    check('Blocksy detected by the parent theme', nodelogic_blocksy_active());
    $html = $seekbarHtml();
    check('Blocksy: default seekbar colors follow the palette (with fallback)', strpos($html, 'background:var(--theme-palette-color-1, #2563eb)') !== false);
    $html = $seekbarHtml(['trackProgressColor' => '#ff0000']);
    check('Blocksy: a custom color is kept', strpos($html, 'background:#ff0000') !== false);
    $html = $buttons->nlRender(['groupId' => 'g']);
    check('Blocksy: default buttons use the Blocksy button colors', strpos($html, 'var(--theme-button-background-initial-color, var(--theme-palette-color-1, #1d4ed8))') !== false && strpos($html, 'var(--theme-button-text-initial-color, #ffffff)') !== false);
    $parsed = nodelogic_blocksy_block_palette(['blockName' => 'core/paragraph', 'attrs' => ['x' => 1]]);
    check('Blocksy: other blocks untouched', $parsed === ['blockName' => 'core/paragraph', 'attrs' => ['x' => 1]]);
    add_filter('nodelogic_blocksy_use_palette', '__return_false_test');
    function __return_false_test() { return false; }
    check('Blocksy: palette can be turned off', strpos($seekbarHtml(), 'var(--theme-palette') === false);
    $GLOBALS['nl']['filters']['nodelogic_blocksy_use_palette'] = [];

    nodelogic_blocksy_palette_css();
    check('Blocksy: stylesheet defaults follow the palette', strpos(implode('', $GLOBALS['nl']['inline_css']['nodelogic-frontend-style'] ?? []), '.btn_toggle.active{background:var(--theme-palette-color-1,#2563eb)!important;}') !== false);

    function nodelogic_is_viewable_test(string $type): bool
    {
        return (bool) apply_filters('nodelogic_logic_source_viewable', is_post_type_viewable($type), $type);
    }
    check('Blocksy: content blocks are a logic source', nodelogic_is_viewable_test('ct_content_block'));
    check('Blocksy: other private types stay private', !nodelogic_is_viewable_test('wp_template') && nodelogic_is_viewable_test('page'));
    $GLOBALS['nl']['template'] = 'twentytwentyfive';
    check('Blocksy inactive: content blocks are not a logic source', !nodelogic_is_viewable_test('ct_content_block'));

    // Main plugin: the endpoint uses the filterable check.
    $main = str_replace("\r\n", "\n", (string) file_get_contents("$root/nodelogic-graph-builder.php"));
    check('logic endpoint checks viewability through nodelogic_is_logic_source_viewable()', substr_count($main, 'nodelogic_is_logic_source_viewable((string)') === 2 && substr_count($main, 'is_post_type_viewable(') === 1);
    check('main plugin loads presets, Blocksy and registers the element style handle', strpos($main, "require_once __DIR__ . '/presets.php';") !== false && strpos($main, "require_once __DIR__ . '/blocksy.php';") !== false && strpos($main, "wp_register_style(\n        'nodelogic-frontend-style'") !== false);
    check('Elementor integration loads the element widgets', strpos((string) file_get_contents("$root/integrations.php"), "require_once __DIR__ . '/elementor-elements.php';") !== false);

    echo "\n$pass passed, $fail failed\n";
    exit($fail > 0 ? 1 : 0);
}
