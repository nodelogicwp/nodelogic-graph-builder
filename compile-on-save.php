<?php
/**
 * Compile graphs when the page is saved.
 *
 * The page runs only compiled graphs (the logic endpoint serves the compiled
 * artifact, never the formula in the page markup). Until now that artifact
 * was written only by the editor's "Compile Graph" button, so a graph that
 * was saved but not compiled - e.g. a preset inserted and published without
 * opening the graph editor - did nothing on the page.
 *
 * Now saving a post compiles every logic block / Elementor logic widget it
 * contains from the saved attributes (same artifact as the editor's compile
 * request: nodelogic_compile_graph_payload()), and drops artifacts of logic
 * blocks that were removed from the post. The editor's Save Graph also
 * compiles (graphEditor.tsx).
 *
 * Trust: only when the current user can edit the post (the same permission
 * the compile REST route requires) or from WP-CLI.
 */

if (!defined('ABSPATH')) {
    exit;
}

if (!function_exists('nodelogic_collect_gutenberg_logic_sources')) {
    /**
     * Logic blocks in parsed blocks (inner blocks included). Synced patterns
     * (core/block) are followed: their logic is edited - and compiled - on the
     * page that shows them, so it belongs to that page's artifacts too.
     */
    function nodelogic_collect_gutenberg_logic_sources(array $blocks, int $depth = 0, array &$seen_refs = []): array
    {
        $sources = [];
        if ($depth > 10) {
            return $sources;
        }
        foreach ($blocks as $block) {
            if (!is_array($block)) {
                continue;
            }
            if (($block['blockName'] ?? '') === 'core/block') {
                $ref = (int) ($block['attrs']['ref'] ?? 0);
                if ($ref > 0 && !isset($seen_refs[$ref])) {
                    $seen_refs[$ref] = true;
                    $pattern = get_post($ref);
                    if ($pattern && strpos((string) $pattern->post_content, 'wp:custom/nodelogic-logic') !== false) {
                        $sources = array_merge($sources, nodelogic_collect_gutenberg_logic_sources(parse_blocks((string) $pattern->post_content), $depth + 1, $seen_refs));
                    }
                }
                continue;
            }
            if (($block['blockName'] ?? '') === 'custom/nodelogic-logic') {
                $attrs = is_array($block['attrs'] ?? null) ? $block['attrs'] : [];
                $sources[] = [
                    'editorId' => (string) ($attrs['editorId'] ?? ''),
                    'formula' => is_string($attrs['formula'] ?? null) ? $attrs['formula'] : '',
                    'graphState' => is_array($attrs['graphState'] ?? null) ? $attrs['graphState'] : [],
                    'outputConfigs' => is_array($attrs['outputConfigs'] ?? null) ? $attrs['outputConfigs'] : [],
                ];
            }
            if (!empty($block['innerBlocks']) && is_array($block['innerBlocks'])) {
                $sources = array_merge($sources, nodelogic_collect_gutenberg_logic_sources($block['innerBlocks'], $depth + 1, $seen_refs));
            }
        }
        return $sources;
    }

    /** Logic widgets in Elementor data (decoded _elementor_data). */
    function nodelogic_collect_elementor_logic_sources($nodes): array
    {
        $sources = [];
        if (!is_array($nodes)) {
            return $sources;
        }
        $decode = static function ($value): array {
            if (is_string($value)) {
                $value = json_decode($value, true);
            }
            return is_array($value) ? $value : [];
        };
        foreach ($nodes as $node) {
            if (!is_array($node)) {
                continue;
            }
            if (($node['widgetType'] ?? '') === 'nodelogic_logic_widget') {
                $settings = is_array($node['settings'] ?? null) ? $node['settings'] : [];
                $editor_id = (string) ($settings['editor_id'] ?? '');
                if ($editor_id === '' && !empty($node['id'])) {
                    // The widget renders this fallback id when none is stored.
                    $editor_id = 'elementor-' . $node['id'];
                }
                $sources[] = [
                    'editorId' => $editor_id,
                    'formula' => is_string($settings['formula'] ?? null) ? $settings['formula'] : '',
                    'graphState' => $decode($settings['graph_state'] ?? []),
                    'outputConfigs' => $decode($settings['output_configs'] ?? []),
                ];
            }
            $sources = array_merge($sources, nodelogic_collect_elementor_logic_sources($node['elements'] ?? []));
        }
        return $sources;
    }

    /**
     * Compiles $sources into the post's artifacts (+ the global registry).
     * Unchanged graphs keep their artifact; artifacts of this post whose logic
     * block is gone are removed. Returns graph id => 'compiled' | 'unchanged'
     * | 'skipped' (empty / invalid graph).
     */
    function nodelogic_compile_post_graphs(int $post_id, array $sources): array
    {
        $compiled = nodelogic_compiled_graphs($post_id);
        $registry = nodelogic_compiled_graph_registry();
        $result = [];
        $present = [];
        $changed = false;

        foreach ($sources as $source) {
            $graph_id = sanitize_key((string) ($source['editorId'] ?? ''));
            if ($graph_id === '' || strlen($graph_id) > 190) {
                continue;
            }
            $present[$graph_id] = true;
            $artifact = nodelogic_compile_graph_payload($source);
            if (is_wp_error($artifact)) {
                // An empty graph has nothing to run: drop a stale artifact.
                $result[$graph_id] = 'skipped';
                unset($present[$graph_id]);
                continue;
            }
            $artifact['postId'] = $post_id;
            $existing = $compiled[$graph_id] ?? null;
            if (is_array($existing) && ($existing['hash'] ?? '') === $artifact['hash']) {
                $result[$graph_id] = 'unchanged';
                if (!isset($registry[$graph_id]) || ($registry[$graph_id]['hash'] ?? '') !== $artifact['hash']) {
                    $registry[$graph_id] = $existing;
                    $changed = true;
                }
                continue;
            }
            $compiled[$graph_id] = $artifact;
            $registry[$graph_id] = $artifact;
            $result[$graph_id] = 'compiled';
            $changed = true;
        }

        foreach (array_keys($compiled) as $graph_id) {
            if (!isset($present[$graph_id])) {
                unset($compiled[$graph_id]);
                if (isset($registry[$graph_id]) && (int) ($registry[$graph_id]['postId'] ?? 0) === $post_id) {
                    unset($registry[$graph_id]);
                }
                $changed = true;
            }
        }

        if ($changed) {
            if ($compiled) {
                update_post_meta($post_id, '_nodelogic_compiled_graphs', $compiled);
            } else {
                delete_post_meta($post_id, '_nodelogic_compiled_graphs');
            }
            update_option('_nodelogic_compiled_graph_registry', $registry, false);
        }
        return $result;
    }

    function nodelogic_can_compile_on_save(int $post_id): bool
    {
        if (defined('WP_CLI') && WP_CLI) {
            return true;
        }
        return function_exists('current_user_can') && current_user_can('edit_post', $post_id);
    }

    /** save_post: block editor / classic saves. */
    function nodelogic_compile_on_save_post($post_id, $post = null): void
    {
        $post_id = (int) $post_id;
        if ($post_id <= 0 || !is_object($post)) {
            return;
        }
        if ((function_exists('wp_is_post_revision') && wp_is_post_revision($post_id)) || (function_exists('wp_is_post_autosave') && wp_is_post_autosave($post_id))) {
            return;
        }
        if (!nodelogic_can_compile_on_save($post_id)) {
            return;
        }
        $content = (string) ($post->post_content ?? '');
        $may_have_logic = strpos($content, 'wp:custom/nodelogic-logic') !== false || strpos($content, 'wp:block ') !== false;
        if (!$may_have_logic && !nodelogic_compiled_graphs($post_id)) {
            return; // no logic, nothing compiled before
        }
        $sources = $may_have_logic ? nodelogic_collect_gutenberg_logic_sources(parse_blocks($content)) : [];
        // Elementor pages keep their logic in _elementor_data, handled below.
        if (!$sources && get_post_meta($post_id, '_elementor_edit_mode', true) === 'builder') {
            return;
        }
        nodelogic_compile_post_graphs($post_id, $sources);
    }

    /** Elementor: after the document (and its _elementor_data) is saved. */
    function nodelogic_compile_on_elementor_save($document): void
    {
        if (!is_object($document) || !method_exists($document, 'get_main_id')) {
            return;
        }
        $post_id = (int) $document->get_main_id();
        if ($post_id <= 0 || !nodelogic_can_compile_on_save($post_id)) {
            return;
        }
        $data = get_post_meta($post_id, '_elementor_data', true);
        $decoded = is_string($data) ? json_decode($data, true) : (is_array($data) ? $data : null);
        nodelogic_compile_post_graphs($post_id, nodelogic_collect_elementor_logic_sources($decoded));
    }
}

add_action('save_post', 'nodelogic_compile_on_save_post', 20, 2);
add_action('elementor/document/after_save', 'nodelogic_compile_on_elementor_save', 20, 1);
