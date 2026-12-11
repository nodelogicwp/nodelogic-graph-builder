<?php
/**
 * Frontend runtime (frontend.js) - loaded only where NodeLogic renders.
 *
 * The runtime used to be enqueued on every frontend page. It is now
 * registered on `init` and enqueued while a NodeLogic block or widget is
 * rendered, so pages without NodeLogic do not load it:
 *
 *  - Gutenberg: the `render_block` filter sees every NodeLogic block wherever
 *    it is rendered - post content, synced patterns (core/block), block theme
 *    templates and template parts, widget areas, Blocksy Content Blocks, and
 *    inserted presets (which are ordinary NodeLogic blocks). Block themes
 *    render the template before wp_head, hence registration on `init`.
 *  - Elementor: the logic widget and the element widgets enqueue from their
 *    render methods; `elementor/frontend/before_get_builder_content` also
 *    scans each builder document's data, so pages served from Elementor's
 *    element cache (render() not called) still get the runtime.
 *
 * A script enqueued while the page body renders is printed with the footer
 * scripts. Content rendered later in wp_footer (after the footer scripts)
 * is caught by a late print at wp_footer priority 1000.
 *
 * The Elementor editor never loads the runtime (unchanged).
 */

if (!defined('ABSPATH')) {
    exit;
}

if (!function_exists('nodelogic_graph_builder_frontend_blocks')) {
    /** Block names whose rendering needs the frontend runtime. */
    function nodelogic_graph_builder_frontend_blocks(): array
    {
        $blocks = [
            'custom/nodelogic-logic',
            'custom/nodelogic-preset-container',
            'custom/nodelogic-trigger-group',
            'custom/nodelogic-array-list',
            'custom/nodelogic-image',
            'custom/button-group',
            'custom/element-seekbar',
            'custom/element-number',
            'custom/element-text',
            'custom/element-radio',
            'custom/element-select',
            'custom/element-checkbox',
            'custom/element-label',
        ];
        $blocks = apply_filters('nodelogic_graph_builder_frontend_blocks', $blocks);
        return array_values(array_filter(array_map('strval', is_array($blocks) ? $blocks : [])));
    }

    /**
     * Elementor is an optional integration - this plugin is Gutenberg-first.
     * Guard the class reference so the site frontend does not fatal when
     * Elementor is inactive. is_edit_mode() is only ever true in the Elementor
     * editor, so "Elementor missing" always means "not the editor".
     */
    function nodelogic_graph_builder_in_elementor_editor(): bool
    {
        return class_exists('\Elementor\Plugin')
            && isset(\Elementor\Plugin::$instance->editor)
            && \Elementor\Plugin::$instance->editor
            && \Elementor\Plugin::$instance->editor->is_edit_mode();
    }

    /** Registers the runtime handle (idempotent). */
    function nodelogic_graph_builder_register_frontend_script(): void
    {
        if (wp_script_is('nodelogic-frontend', 'registered')) {
            return;
        }
        wp_register_script(
            'nodelogic-frontend',
            plugins_url('frontend.js', __FILE__),
            [],
            filemtime(__DIR__ . '/frontend.js'),
            true
        );
    }

    /**
     * Enqueues the runtime and its config once per request. Called while
     * NodeLogic content renders; a no-op in the Elementor editor.
     */
    function nodelogic_graph_builder_enqueue_frontend(): void
    {
        static $done = false;
        if ($done || nodelogic_graph_builder_in_elementor_editor()) {
            return;
        }
        $done = true;

        nodelogic_graph_builder_register_frontend_script();
        wp_enqueue_script('nodelogic-frontend');
        // Debug nodes show their output only to people who can edit content
        // (unless a node is set to "Everyone"). A page cached for visitors
        // carries false -- the safe direction.
        wp_add_inline_script(
            'nodelogic-frontend',
            'window.nodelogicFrontendConfig = ' . wp_json_encode([
                'logicEndpoint' => rest_url('nodelogic/v1/logic'),
                // Logged-in users only: lets the REST request run as that user,
                // so previews and unpublished pages (which need read permission)
                // load their graph. Visitors (cacheable pages) get no nonce.
                'restNonce' => is_user_logged_in() ? wp_create_nonce('wp_rest') : '',
            ]) . ';' .
            'window.nodelogicFrontendDebug = ' . wp_json_encode(['canDebug' => is_user_logged_in() && current_user_can('edit_posts')]) . ';',
            'before'
        );
    }

    /** render_block filter: a NodeLogic block is on the page. */
    function nodelogic_graph_builder_render_block_assets($block_content, $block = null)
    {
        static $names = null;
        if ($names === null) {
            $names = array_flip(nodelogic_graph_builder_frontend_blocks());
        }
        $name = is_array($block) ? (string) ($block['blockName'] ?? '') : '';
        if ($name !== '' && isset($names[$name])) {
            nodelogic_graph_builder_enqueue_frontend();
        }
        return $block_content;
    }

    /** True when Elementor data (JSON string or decoded) holds a NodeLogic widget. */
    function nodelogic_graph_builder_elementor_data_uses_nodelogic($data): bool
    {
        if (!is_string($data)) {
            $data = wp_json_encode($data);
        }
        return is_string($data) && preg_match('/"widgetType"\s*:\s*"nodelogic_/', $data) === 1;
    }

    /** elementor/frontend/before_get_builder_content: the document uses NodeLogic widgets. */
    function nodelogic_graph_builder_elementor_document_assets($document): void
    {
        if (!is_object($document) || !method_exists($document, 'get_main_id')) {
            return;
        }
        $post_id = (int) $document->get_main_id();
        if ($post_id > 0 && nodelogic_graph_builder_elementor_data_uses_nodelogic(get_post_meta($post_id, '_elementor_data', true))) {
            nodelogic_graph_builder_enqueue_frontend();
        }
    }

    /** Content rendered after the footer scripts (late wp_footer output). */
    function nodelogic_graph_builder_print_late_frontend(): void
    {
        if (wp_script_is('nodelogic-frontend', 'enqueued') && !wp_script_is('nodelogic-frontend', 'done')) {
            wp_print_scripts(['nodelogic-frontend']);
        }
    }
}

add_action('init', 'nodelogic_graph_builder_register_frontend_script');
add_filter('render_block', 'nodelogic_graph_builder_render_block_assets', 10, 2);
add_action('elementor/frontend/before_get_builder_content', 'nodelogic_graph_builder_elementor_document_assets', 10, 1);
add_action('wp_footer', 'nodelogic_graph_builder_print_late_frontend', 1000);
