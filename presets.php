<?php
/**
 * Starter presets (block patterns, category "NodeLogic Presets").
 *
 * Source: tools/presets/definitions.js. `node tools/build-presets.js` opens
 * every preset graph in the real graph editor, saves it with Save Graph and
 * writes the editor's published state (normalized graph, groups with their
 * descriptions, compiled formula) to presets/presets.json - this file only
 * turns that JSON into block patterns.
 *
 * A preset is a Container with its element blocks plus a Logic block. When
 * the page is saved, its graph is compiled on the server
 * (compile-on-save.php), so an inserted preset works without opening the
 * graph editor.
 */

if (!defined('ABSPATH')) {
    exit;
}

if (!function_exists('nodelogic_graph_builder_preset_definitions')) {
    /** Presets from presets/presets.json (empty list when missing / invalid). */
    function nodelogic_graph_builder_preset_definitions(): array
    {
        static $presets = null;
        if ($presets !== null) {
            return $presets;
        }
        $file = __DIR__ . '/presets/presets.json';
        $json = is_readable($file) ? (string) file_get_contents($file) : '';
        $decoded = json_decode($json, true);
        // The graph must reach the block exactly as the editor saved it: an
        // associative decode turns every empty object ({}, e.g. a node's
        // `data` without settings) into [], which the editor rejects as
        // "invalid settings data". So graphState / outputConfigs keep their
        // objects (stdClass) and are re-encoded unchanged.
        $objects = json_decode($json, false);
        $presets = [];
        foreach (is_array($decoded) ? $decoded : [] as $index => $preset) {
            if (is_array($preset) && !empty($preset['slug']) && is_array($preset['children'] ?? null) && is_array($preset['graphState'] ?? null)) {
                $preset['graphStateObject'] = $objects[$index]->graphState ?? null;
                $preset['outputConfigsObject'] = $objects[$index]->outputConfigs ?? new stdClass();
                $presets[(string) $preset['slug']] = $preset;
            }
        }
        return $presets;
    }

    /** One block (and its nested children) as block markup. */
    function nodelogic_graph_builder_preset_block_markup(array $block): string
    {
        $name = (string) ($block['name'] ?? '');
        $attrs = is_array($block['attrs'] ?? null) ? $block['attrs'] : [];
        $children = is_array($block['children'] ?? null) ? $block['children'] : [];
        $inner = implode("\n", array_map('nodelogic_graph_builder_preset_block_markup', $children));
        return nodelogic_graph_builder_block_comment($name, $attrs, $inner);
    }

    function nodelogic_graph_builder_preset_pattern_content(array $preset): string
    {
        $slug = (string) $preset['slug'];
        $container = nodelogic_graph_builder_preset_block_markup([
            'name' => 'custom/nodelogic-preset-container',
            'attrs' => [
                'containerId' => 'nodelogic_' . str_replace('-', '_', preg_replace('/-(starter|advanced)$/', '', $slug)),
                'rows' => count($preset['children']),
                'columns' => 1,
                'presetId' => preg_replace('/-(starter|advanced)$/', '', $slug),
            ],
            'children' => $preset['children'],
        ]);
        $state = $preset['graphStateObject'] ?? $preset['graphState'];
        $logic = nodelogic_graph_builder_block_comment('custom/nodelogic-logic', [
            'graphState' => $state,
            'formula' => (string) ($preset['graphState']['formula'] ?? ''),
            'outputConfigs' => $preset['outputConfigsObject'] ?? new stdClass(),
        ]);
        return $container . "\n" . $logic;
    }

    function nodelogic_graph_builder_register_presets(): void
    {
        if (!function_exists('register_block_pattern') || !function_exists('nodelogic_graph_builder_block_comment')) {
            return;
        }
        foreach (nodelogic_graph_builder_preset_definitions() as $slug => $preset) {
            register_block_pattern('nodelogic-graph-builder/' . $slug, [
                // phpcs:disable WordPress.WP.I18n.NonSingularStringLiteralText -- preset texts come from presets.json
                'title' => __((string) $preset['title'], 'nodelogic-graph-builder'),
                'description' => __((string) ($preset['description'] ?? ''), 'nodelogic-graph-builder'),
                // phpcs:enable
                'categories' => ['nodelogic-presets'],
                'keywords' => ['nodelogic', 'calculator', 'preset'],
                'content' => nodelogic_graph_builder_preset_pattern_content($preset),
            ]);
        }
    }
}

// After the pattern category (registered on init, priority 20).
add_action('init', 'nodelogic_graph_builder_register_presets', 21);
