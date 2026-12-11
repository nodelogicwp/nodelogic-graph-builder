<?php
/**
 * Frontend runtime loading (frontend-assets.php).
 *
 *   php tests/php/frontend-assets-test.php
 *
 * frontend.js is enqueued only on pages that render NodeLogic: never on a
 * plain page, always where a logic / element block (also inside a synced
 * pattern) or a NodeLogic Elementor widget renders, never in the Elementor
 * editor. Minimal WordPress stubs: a script registry that mirrors
 * WP_Scripts' register / enqueue / inline / print bookkeeping, and a
 * do_blocks() whose render_block() runs the real logic block template and
 * applies the `render_block` filter like core does.
 *
 * The runtime keeps a once-per-request flag, so every scenario runs in its
 * own PHP process (this file re-invoked with the scenario name).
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
        public $nlSettings = [];
        public function __construct($data = [], $args = null) {}
        public function get_id() { return 'abc1234'; }
        protected function start_controls_section($id, $args) {}
        protected function end_controls_section() {}
        protected function add_control($id, $args) {}
        public function get_settings_for_display() { return $this->nlSettings; }
        public function nlRender(array $settings) { $this->nlSettings = $settings; ob_start(); $this->render(); return (string) ob_get_clean(); }
    }

    class Plugin
    {
        public static $instance;
        public $editor;
    }
}

namespace {
    $root = dirname(__DIR__, 2);

    // ---------- parent: run every scenario in its own process ----------
    if (($argv[1] ?? '') === '') {
        $scenarios = [
            'plain_page' => 'plain page (paragraphs, headings, core/block without NodeLogic): runtime not enqueued',
            'logic_block' => 'page with a logic block: runtime enqueued with nodelogicFrontendConfig + nodelogicFrontendDebug (before)',
            'element_block' => 'page with only an element block: runtime enqueued',
            'synced_pattern' => 'logic block inside a synced pattern (core/block): runtime enqueued',
            'elementor_editor' => 'Elementor editor: logic block renders, runtime not enqueued',
            'elementor_logic_widget' => 'Elementor logic widget render: runtime enqueued',
            'elementor_element_widget' => 'Elementor Array List widget (bypasses render_block): runtime enqueued',
            'elementor_document' => 'Elementor document with NodeLogic widgets (element cache): runtime enqueued; others not',
            'late_footer' => 'content rendered after the footer scripts: printed at wp_footer 1000; nothing printed otherwise',
            'wiring' => 'main plugin requires frontend-assets.php and no longer enqueues the runtime site-wide; handle registered on init',
        ];
        $pass = 0;
        $fail = 0;
        foreach ($scenarios as $name => $label) {
            $out = [];
            $code = 0;
            exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(__FILE__) . ' ' . escapeshellarg($name) . ' 2>&1', $out, $code);
            $text = trim(implode("\n", $out));
            if ($code === 0 && $text === 'OK') {
                $pass++;
                echo "PASS  $label\n";
            } else {
                $fail++;
                echo "FAIL  $label\n      " . str_replace("\n", "\n      ", $text) . "\n";
            }
        }
        echo "\n$pass passed, $fail failed\n";
        exit($fail > 0 ? 1 : 0);
    }

    // ---------- child: WordPress stubs ----------
    define('ABSPATH', __DIR__);
    $GLOBALS['nl'] = [
        'filters' => [], 'actions' => [],
        'scripts' => [], 'queue' => [], 'done' => [], 'printed' => [],
        'logged_in' => false, 'can_edit' => false,
        'posts' => [], 'meta' => [], 'post_id' => 42,
    ];

    function add_action($hook, $cb, $priority = 10, $args = 1) { $GLOBALS['nl']['actions'][$hook][$priority][] = [$cb, $args]; }
    function add_filter($hook, $cb, $priority = 10, $args = 1) { $GLOBALS['nl']['filters'][$hook][$priority][] = [$cb, $args]; }
    function nl_callbacks(string $kind, string $hook): array
    {
        $by_priority = $GLOBALS['nl'][$kind][$hook] ?? [];
        ksort($by_priority);
        return $by_priority ? array_merge(...array_values($by_priority)) : [];
    }
    function apply_filters($hook, $value, ...$rest)
    {
        foreach (nl_callbacks('filters', $hook) as [$cb, $args]) {
            $value = $cb(...array_slice(array_merge([$value], $rest), 0, max(1, $args)));
        }
        return $value;
    }
    function do_action($hook, ...$rest)
    {
        foreach (nl_callbacks('actions', $hook) as [$cb, $args]) {
            $cb(...array_slice($rest, 0, $args));
        }
    }
    function __($text, $domain = null) { return $text; }
    function esc_attr($text) { return htmlspecialchars((string) $text, ENT_QUOTES, 'UTF-8'); }
    function esc_html($text) { return htmlspecialchars((string) $text, ENT_QUOTES, 'UTF-8'); }
    function sanitize_key($key) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower((string) $key)); }
    function wp_json_encode($data, $flags = 0) { return json_encode($data, $flags); }
    function plugins_url($path, $file) { return 'https://example.test/wp-content/plugins/nodelogic-graph-builder/' . ltrim($path, '/'); }
    function rest_url($path) { return 'https://example.test/wp-json/' . $path; }
    function is_user_logged_in() { return $GLOBALS['nl']['logged_in']; }
    function current_user_can($cap) { return $GLOBALS['nl']['can_edit']; }
    function wp_create_nonce($action) { return 'nonce-' . $action; }
    function get_the_ID() { return $GLOBALS['nl']['post_id']; }
    function get_queried_object_id() { return $GLOBALS['nl']['post_id']; }
    function get_post($id) { return $GLOBALS['nl']['posts'][$id] ?? null; }
    function get_post_meta($id, $key, $single = false) { return $GLOBALS['nl']['meta'][$id][$key] ?? ''; }

    // Script registry: the parts of WP_Scripts the runtime loader uses.
    function wp_register_script($handle, $src, $deps = [], $ver = false, $in_footer = false)
    {
        if (isset($GLOBALS['nl']['scripts'][$handle])) {
            return false;
        }
        $GLOBALS['nl']['scripts'][$handle] = ['src' => $src, 'ver' => $ver, 'footer' => $in_footer, 'before' => [], 'after' => []];
        return true;
    }
    function wp_enqueue_script($handle, $src = '', $deps = [], $ver = false, $in_footer = false)
    {
        if ($src !== '') {
            wp_register_script($handle, $src, $deps, $ver, $in_footer);
        }
        // Like WP_Dependencies::enqueue(): only registered handles are queued.
        if (isset($GLOBALS['nl']['scripts'][$handle]) && !in_array($handle, $GLOBALS['nl']['queue'], true)) {
            $GLOBALS['nl']['queue'][] = $handle;
        }
    }
    function wp_add_inline_script($handle, $data, $position = 'after')
    {
        if (!isset($GLOBALS['nl']['scripts'][$handle])) {
            return false;
        }
        $GLOBALS['nl']['scripts'][$handle][$position][] = $data;
        return true;
    }
    function wp_script_is($handle, $status = 'enqueued')
    {
        switch ($status) {
            case 'registered': return isset($GLOBALS['nl']['scripts'][$handle]);
            case 'enqueued': return in_array($handle, $GLOBALS['nl']['queue'], true);
            case 'done': return in_array($handle, $GLOBALS['nl']['done'], true);
        }
        return false;
    }
    function wp_print_scripts($handles = false)
    {
        foreach ((array) $handles as $handle) {
            if (isset($GLOBALS['nl']['scripts'][$handle]) && !in_array($handle, $GLOBALS['nl']['done'], true)) {
                $GLOBALS['nl']['done'][] = $handle;
                $GLOBALS['nl']['printed'][] = $handle;
            }
        }
    }
    /** wp_print_footer_scripts() at wp_footer priority 20: prints the queue. */
    function nl_print_footer_scripts(): void { wp_print_scripts($GLOBALS['nl']['queue']); }

    // Blocks: parse_blocks for block comments, render_block like core.
    function parse_blocks($content)
    {
        $blocks = [];
        $pattern = '/<!--\s+wp:([a-z0-9\/-]+)(\s+(\{.*?\}))?\s+(\/)?-->|<!--\s+\/wp:([a-z0-9\/-]+)\s+-->/s';
        $stack = [];
        $offset = 0;
        while (preg_match($pattern, $content, $m, PREG_OFFSET_CAPTURE, $offset)) {
            $offset = $m[0][1] + strlen($m[0][0]);
            if (!empty($m[5][0] ?? '')) { // closer
                $block = array_pop($stack);
                if ($stack) { $stack[count($stack) - 1]['innerBlocks'][] = $block; } else { $blocks[] = $block; }
                continue;
            }
            $name = strpos($m[1][0], '/') === false ? 'core/' . $m[1][0] : $m[1][0];
            $block = ['blockName' => $name, 'attrs' => json_decode($m[3][0] ?? '', true) ?: [], 'innerBlocks' => [], 'innerHTML' => '', 'innerContent' => []];
            if (!empty($m[4][0] ?? '')) { // self-closing
                if ($stack) { $stack[count($stack) - 1]['innerBlocks'][] = $block; } else { $blocks[] = $block; }
            } else {
                $stack[] = $block;
            }
        }
        return $blocks;
    }
    function render_block($parsed)
    {
        $inner = '';
        foreach ($parsed['innerBlocks'] ?? [] as $child) {
            $inner .= render_block($child);
        }
        $content = $inner;
        $root = dirname(__DIR__, 2);
        if ($parsed['blockName'] === 'custom/nodelogic-logic') {
            $attributes = $parsed['attrs'];
            ob_start();
            include "$root/logic-render.php";
            $content = (string) ob_get_clean();
        } elseif ($parsed['blockName'] === 'core/block') {
            // core/block's render callback: do_blocks() on the pattern post.
            $pattern = get_post((int) ($parsed['attrs']['ref'] ?? 0));
            $content = $pattern ? do_blocks($pattern->post_content) : '';
        } elseif ($parsed['blockName'] !== null) {
            $content = '<div class="' . esc_attr(str_replace('/', '-', $parsed['blockName'])) . '">' . $inner . '</div>';
        }
        return apply_filters('render_block', $content, $parsed, null);
    }
    function do_blocks($content)
    {
        return implode('', array_map('render_block', parse_blocks($content)));
    }

    function fail_with(string $message): void { echo $message . "\n"; exit(1); }
    function expect(bool $ok, string $message): void { if (!$ok) { fail_with($message . "\n" . json_encode(['queue' => $GLOBALS['nl']['queue'], 'printed' => $GLOBALS['nl']['printed']])); } }

    /** One frontend request: init, wp_enqueue_scripts, the page body, wp_footer. */
    function nl_request(callable $body): string
    {
        do_action('init');
        do_action('wp_enqueue_scripts');
        ob_start();
        $body();
        $html = (string) ob_get_clean();
        add_action('wp_footer', 'nl_print_footer_scripts', 20);
        do_action('wp_footer');
        return $html;
    }

    function nl_editor_mode(bool $on): void
    {
        \Elementor\Plugin::$instance = new \Elementor\Plugin();
        \Elementor\Plugin::$instance->editor = new class($on) {
            private $on;
            public function __construct($on) { $this->on = $on; }
            public function is_edit_mode() { return $this->on; }
        };
    }

    require "$root/frontend-assets.php";

    $plain = '<!-- wp:heading --><!-- /wp:heading --><!-- wp:paragraph --><!-- /wp:paragraph --><!-- wp:block {"ref":7} /-->';
    $GLOBALS['nl']['posts'][7] = (object) ['post_content' => '<!-- wp:paragraph --><!-- /wp:paragraph -->'];
    $logic = '<!-- wp:paragraph --><!-- /wp:paragraph --><!-- wp:custom/nodelogic-logic {"editorId":"calc_1"} /-->';

    switch ($argv[1]) {
        case 'plain_page':
            nl_editor_mode(false);
            nl_request(static function () use ($plain) { echo do_blocks($plain); });
            expect(wp_script_is('nodelogic-frontend', 'registered'), 'handle should still be registered');
            expect(!wp_script_is('nodelogic-frontend', 'enqueued'), 'runtime enqueued on a plain page');
            expect(!in_array('nodelogic-frontend', $GLOBALS['nl']['printed'], true), 'runtime printed on a plain page');
            break;

        case 'logic_block':
            $GLOBALS['nl']['logged_in'] = true;
            $GLOBALS['nl']['can_edit'] = true;
            $html = nl_request(static function () use ($logic) { echo do_blocks($logic); });
            expect(strpos($html, 'data-nodelogic-logic="1"') !== false, 'logic block markup missing');
            expect(wp_script_is('nodelogic-frontend', 'enqueued'), 'runtime not enqueued on a page with a logic block');
            expect(in_array('nodelogic-frontend', $GLOBALS['nl']['printed'], true), 'runtime not printed with the footer scripts');
            $script = $GLOBALS['nl']['scripts']['nodelogic-frontend'];
            expect($script['footer'] === true && substr($script['src'], -strlen('/frontend.js')) === '/frontend.js', 'runtime should be frontend.js in the footer');
            $before = implode('', $script['before']);
            expect(count($script['before']) === 1, 'config should be added once');
            expect($before === 'window.nodelogicFrontendConfig = ' . json_encode(['logicEndpoint' => 'https://example.test/wp-json/nodelogic/v1/logic', 'restNonce' => 'nonce-wp_rest']) . ';window.nodelogicFrontendDebug = {"canDebug":true};', "unexpected config: $before");
            break;

        case 'element_block':
            nl_request(static function () { echo do_blocks('<!-- wp:custom/element-seekbar {"sliderId":"s"} /-->'); });
            expect(wp_script_is('nodelogic-frontend', 'enqueued'), 'runtime not enqueued for an element block');
            $before = implode('', $GLOBALS['nl']['scripts']['nodelogic-frontend']['before']);
            expect(strpos($before, '"restNonce":""') !== false && strpos($before, '{"canDebug":false}') !== false, "visitors get no nonce and no debug: $before");
            break;

        case 'synced_pattern':
            $GLOBALS['nl']['posts'][9] = (object) ['post_content' => $logic];
            nl_request(static function () { echo do_blocks('<!-- wp:paragraph --><!-- /wp:paragraph --><!-- wp:block {"ref":9} /-->'); });
            expect(wp_script_is('nodelogic-frontend', 'enqueued'), 'runtime not enqueued for a logic block in a synced pattern');
            break;

        case 'elementor_editor':
            nl_editor_mode(true);
            $html = nl_request(static function () use ($logic) { echo do_blocks($logic); });
            expect(strpos($html, 'data-nodelogic-logic="1"') !== false, 'logic block markup missing');
            expect(!wp_script_is('nodelogic-frontend', 'enqueued'), 'runtime enqueued in the Elementor editor');
            break;

        case 'elementor_logic_widget':
            nl_editor_mode(false);
            require "$root/integrations.php";
            do_action('elementor/init');
            $manager = new class { public $widgets = []; public function register($w) { $this->widgets[$w->get_name()] = $w; } };
            do_action('elementor/widgets/register', $manager);
            expect(isset($manager->widgets['nodelogic_logic_widget']), 'logic widget not registered');
            $html = nl_request(static function () use ($manager) { echo $manager->widgets['nodelogic_logic_widget']->nlRender(['editor_id' => 'calc_9']); });
            expect(strpos($html, 'data-editor-id="calc_9"') !== false, 'logic widget markup missing');
            expect(wp_script_is('nodelogic-frontend', 'enqueued'), 'runtime not enqueued for the Elementor logic widget');
            break;

        case 'elementor_element_widget':
            nl_editor_mode(false);
            require "$root/elementor-elements.php";
            $widget = new NodeLogic_Elementor_El_Array_List();
            // Array List renders its markup directly (no render_block()).
            $html = nl_request(static function () use ($widget) { echo $widget->nlRender([]); });
            expect(strpos($html, 'data-nodelogic-array-list="1"') !== false, 'array list markup missing');
            expect(wp_script_is('nodelogic-frontend', 'enqueued'), 'runtime not enqueued for an Elementor element widget');
            break;

        case 'elementor_document':
            nl_editor_mode(false);
            $doc = static function (int $id) { return new class($id) { private $id; public function __construct($id) { $this->id = $id; } public function get_main_id() { return $this->id; } }; };
            $GLOBALS['nl']['meta'][50]['_elementor_data'] = '[{"elType":"container","elements":[{"elType":"widget","widgetType":"heading"}]}]';
            $GLOBALS['nl']['meta'][51]['_elementor_data'] = '[{"elType":"container","elements":[{"elType":"widget","widgetType":"nodelogic_logic_widget"}]}]';
            nl_request(static function () use ($doc) { do_action('elementor/frontend/before_get_builder_content', $doc(50), false, true); });
            expect(!wp_script_is('nodelogic-frontend', 'enqueued'), 'runtime enqueued for an Elementor document without NodeLogic');
            do_action('elementor/frontend/before_get_builder_content', $doc(51), false, true);
            expect(wp_script_is('nodelogic-frontend', 'enqueued'), 'runtime not enqueued for an Elementor document with a NodeLogic widget');
            break;

        case 'late_footer':
            do_action('init');
            do_action('wp_enqueue_scripts');
            add_action('wp_footer', 'nl_print_footer_scripts', 20);
            // A popup / content block rendered in wp_footer after the footer scripts.
            add_action('wp_footer', static function () use ($logic) { echo do_blocks($logic); }, 50);
            ob_start();
            do_action('wp_footer');
            ob_end_clean();
            expect(wp_script_is('nodelogic-frontend', 'done') && $GLOBALS['nl']['printed'] === ['nodelogic-frontend'], 'late NodeLogic content: runtime should be printed once at wp_footer 1000');
            break;

        case 'wiring':
            $main = str_replace("\r\n", "\n", (string) file_get_contents("$root/nodelogic-graph-builder.php"));
            expect(strpos($main, "require_once __DIR__ . '/frontend-assets.php';") !== false, 'main plugin does not load frontend-assets.php');
            expect(strpos($main, "'nodelogic-frontend',") === false && strpos($main, "plugins_url('frontend.js'") === false, 'main plugin still enqueues frontend.js itself');
            expect(strpos($main, "nodelogic_graph_builder_in_elementor_editor()") !== false, 'styles keep the Elementor editor guard');
            // Registered on init (block themes render templates before wp_head).
            $init = array_column(nl_callbacks('actions', 'init'), 0);
            expect(in_array('nodelogic_graph_builder_register_frontend_script', $init, true), 'handle not registered on init');
            break;

        default:
            fail_with('unknown scenario ' . $argv[1]);
    }
    echo "OK\n";
}
