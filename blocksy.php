<?php
/**
 * Blocksy integration.
 *
 * 1. Content Blocks: Blocksy (Companion Pro) builds hooks, popups and custom
 *    templates as "Content Blocks" - a non-public post type edited in the block
 *    editor. A NodeLogic logic block saved inside one compiles its graph on
 *    that post, and the runtime refused to serve graphs of non-viewable post
 *    types, so the logic never ran where the content block was displayed.
 *    Published content blocks are now accepted as a logic source (drafts stay
 *    private: the endpoint still requires `publish` or read permission).
 *
 * 2. Colors: element blocks that keep their default colors (Seekbar, Button
 *    Group, Trigger Group, toggle buttons) follow the Blocksy palette and
 *    button colors, with the plugin's own colors as fallback. Colors chosen
 *    in a block's settings are never changed. Filter
 *    `nodelogic_blocksy_use_palette` (bool) turns this off.
 *
 * Blocksy is detected by the active (parent) theme or the Blocksy Companion
 * plugin; the content block post type is filterable
 * (`nodelogic_blocksy_content_block_post_types`, default `ct_content_block`).
 */

if (!defined('ABSPATH')) {
    exit;
}

if (!function_exists('nodelogic_blocksy_active')) {
    function nodelogic_blocksy_active(): bool
    {
        $active = (function_exists('get_template') && get_template() === 'blocksy')
            || class_exists('\Blocksy\Plugin')
            || defined('BLOCKSY_PLUGIN_BASE');
        return (bool) apply_filters('nodelogic_blocksy_active', $active);
    }

    /** @return string[] */
    function nodelogic_blocksy_content_block_post_types(): array
    {
        $types = apply_filters('nodelogic_blocksy_content_block_post_types', ['ct_content_block']);
        return array_values(array_filter(array_map('strval', is_array($types) ? $types : [])));
    }

    /**
     * nodelogic_logic_source_viewable filter: Blocksy content blocks are
     * rendered on public pages, so their (compiled) logic is public too. The
     * REST endpoint still checks the post status of the content block.
     */
    function nodelogic_blocksy_logic_source_viewable($viewable, $post_type)
    {
        if ($viewable || !nodelogic_blocksy_active()) {
            return $viewable;
        }
        return in_array((string) $post_type, nodelogic_blocksy_content_block_post_types(), true);
    }

    /**
     * Color attributes that follow the Blocksy palette while they keep their
     * default: block name => [attribute => [fallback default, CSS template]].
     * `%s` in the template is replaced by the attribute's default color.
     */
    function nodelogic_blocksy_palette_map(): array
    {
        $accent = 'var(--theme-palette-color-1, %s)';
        $button = 'var(--theme-button-background-initial-color, var(--theme-palette-color-1, %s))';
        $hover = 'var(--theme-button-background-hover-color, var(--theme-palette-color-2, %s))';
        $text = 'var(--theme-button-text-initial-color, %s)';
        return [
            'custom/element-seekbar' => [
                'trackProgressColor' => ['#2563eb', $accent],
                'thumbBackgroundColor' => ['#2563eb', $accent],
            ],
            'custom/button-group' => [
                'buttonBackground' => ['#1d4ed8', $button],
                'buttonHover' => ['', $hover],
                'buttonText' => ['#ffffff', $text],
            ],
            'custom/nodelogic-trigger-group' => [
                'buttonBackground' => ['#7c3aed', $button],
                'buttonHover' => ['', $hover],
                'buttonText' => ['#ffffff', $text],
            ],
        ];
    }

    /** render_block_data filter: swap untouched default colors for palette variables. */
    function nodelogic_blocksy_block_palette($parsed_block)
    {
        if (!is_array($parsed_block)) {
            return $parsed_block;
        }
        $name = (string) ($parsed_block['blockName'] ?? '');
        $map = nodelogic_blocksy_palette_map();
        if (!isset($map[$name]) || !nodelogic_blocksy_active() || !apply_filters('nodelogic_blocksy_use_palette', true)) {
            return $parsed_block;
        }
        $registered = [];
        if (class_exists('WP_Block_Type_Registry')) {
            $type = WP_Block_Type_Registry::get_instance()->get_registered($name);
            $registered = $type && is_array($type->attributes) ? $type->attributes : [];
        }
        $attrs = is_array($parsed_block['attrs'] ?? null) ? $parsed_block['attrs'] : [];
        foreach ($map[$name] as $key => [$fallback, $template]) {
            $default = (string) ($registered[$key]['default'] ?? $fallback);
            if ($default === '' || !preg_match('/^#[0-9a-f]{3,8}$/i', $default)) {
                continue; // nothing safe to fall back to
            }
            $current = $attrs[$key] ?? null;
            if ($current === null || $current === '' || strcasecmp((string) $current, $default) === 0) {
                $attrs[$key] = sprintf($template, $default);
            }
        }
        $parsed_block['attrs'] = $attrs;
        return $parsed_block;
    }

    /** Stylesheet defaults (toggle buttons, range thumb) follow the palette too. */
    function nodelogic_blocksy_palette_css(): void
    {
        if (!nodelogic_blocksy_active() || !apply_filters('nodelogic_blocksy_use_palette', true)) {
            return;
        }
        $css = '.btn_toggle.active{background:var(--theme-palette-color-1,#2563eb)!important;}'
            . '.slider::-webkit-slider-thumb{background:var(--theme-palette-color-1,#2563eb);}'
            . '.slider::-moz-range-thumb{background:var(--theme-palette-color-1,#2563eb);}';
        wp_add_inline_style('nodelogic-frontend-style', $css);
    }
}

add_filter('nodelogic_logic_source_viewable', 'nodelogic_blocksy_logic_source_viewable', 10, 2);
add_filter('render_block_data', 'nodelogic_blocksy_block_palette', 10, 1);
add_action('wp_enqueue_scripts', 'nodelogic_blocksy_palette_css', 20);
