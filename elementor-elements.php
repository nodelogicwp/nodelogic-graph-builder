<?php
/**
 * Elementor: the Gutenberg element blocks as Elementor widgets.
 *
 * Every element block (Seekbar, Number Input, Text Input, Radio Group, Select,
 * Checkbox, Label, Button Group, Trigger Group, Array List) also appears in
 * Elementor's panel, in the "NodeLogic Graph Builder" category. The widget
 * controls are generated from the block's registered attributes, and the
 * widget renders through render_block() - the same PHP template as the block
 * - so the markup the graph runtime reads is identical in both editors.
 *
 * Element IDs: the ID control ("Element ID") is what Element / Output nodes
 * target. Left empty, the widget uses `nodelogic_<elementor element id>`,
 * which the graph editor also derives, so it shows up in its element list.
 *
 * Loaded from integrations.php on `elementor/init`.
 */

if (!defined('ABSPATH')) {
    exit;
}

if (!function_exists('nodelogic_elementor_element_blocks')) {
    /**
     * widget name => block config. `idKey` is the attribute holding the DOM id
     * the graph targets. Filterable: `nodelogic_elementor_element_blocks`.
     */
    function nodelogic_elementor_element_blocks(): array
    {
        $blocks = [
            'nodelogic_el_seekbar' => ['block' => 'custom/element-seekbar', 'title' => __('NodeLogic Seekbar', 'nodelogic-graph-builder'), 'icon' => 'eicon-slider-push', 'idKey' => 'sliderId', 'class' => 'NodeLogic_Elementor_El_Seekbar'],
            'nodelogic_el_number' => ['block' => 'custom/element-number', 'title' => __('NodeLogic Number Input', 'nodelogic-graph-builder'), 'icon' => 'eicon-number-field', 'idKey' => 'sliderId', 'class' => 'NodeLogic_Elementor_El_Number'],
            'nodelogic_el_text' => ['block' => 'custom/element-text', 'title' => __('NodeLogic Text Input', 'nodelogic-graph-builder'), 'icon' => 'eicon-text-field', 'idKey' => 'sliderId', 'class' => 'NodeLogic_Elementor_El_Text'],
            'nodelogic_el_radio' => ['block' => 'custom/element-radio', 'title' => __('NodeLogic Radio Group', 'nodelogic-graph-builder'), 'icon' => 'eicon-radio', 'idKey' => 'sliderId', 'class' => 'NodeLogic_Elementor_El_Radio'],
            'nodelogic_el_select' => ['block' => 'custom/element-select', 'title' => __('NodeLogic Select', 'nodelogic-graph-builder'), 'icon' => 'eicon-select', 'idKey' => 'sliderId', 'class' => 'NodeLogic_Elementor_El_Select'],
            'nodelogic_el_checkbox' => ['block' => 'custom/element-checkbox', 'title' => __('NodeLogic Checkbox', 'nodelogic-graph-builder'), 'icon' => 'eicon-checkbox', 'idKey' => 'sliderId', 'class' => 'NodeLogic_Elementor_El_Checkbox'],
            'nodelogic_el_label' => ['block' => 'custom/element-label', 'title' => __('NodeLogic Label', 'nodelogic-graph-builder'), 'icon' => 'eicon-t-letter', 'idKey' => 'sliderId', 'class' => 'NodeLogic_Elementor_El_Label'],
            'nodelogic_el_button_group' => ['block' => 'custom/button-group', 'title' => __('NodeLogic Button Group', 'nodelogic-graph-builder'), 'icon' => 'eicon-button', 'idKey' => 'groupId', 'class' => 'NodeLogic_Elementor_El_Button_Group'],
            'nodelogic_el_trigger_group' => ['block' => 'custom/nodelogic-trigger-group', 'title' => __('NodeLogic Trigger Group', 'nodelogic-graph-builder'), 'icon' => 'eicon-flash', 'idKey' => 'groupId', 'class' => 'NodeLogic_Elementor_El_Trigger_Group'],
            'nodelogic_el_array_list' => ['block' => 'custom/nodelogic-array-list', 'title' => __('NodeLogic Array List', 'nodelogic-graph-builder'), 'icon' => 'eicon-bullet-list', 'idKey' => 'listId', 'class' => 'NodeLogic_Elementor_El_Array_List'],
        ];
        return apply_filters('nodelogic_elementor_element_blocks', $blocks);
    }
}

if (!function_exists('nodelogic_elementor_block_attributes')) {
    /** Registered attributes of a block (from the block registry). */
    function nodelogic_elementor_block_attributes(string $block_name): array
    {
        if (!class_exists('WP_Block_Type_Registry')) {
            return [];
        }
        $type = WP_Block_Type_Registry::get_instance()->get_registered($block_name);
        return ($type && is_array($type->attributes)) ? $type->attributes : [];
    }

    /** Fallback DOM id of a widget whose ID control is empty. */
    function nodelogic_elementor_fallback_id(string $elementor_id): string
    {
        return 'nodelogic_' . sanitize_key($elementor_id);
    }

    /** Attributes that belong in Elementor's Style tab. */
    function nodelogic_elementor_is_style_attribute(string $key): bool
    {
        return (bool) preg_match('/^(padding|margin|border|background|width$|height$|minHeight$|button(Background|Hover|Text|Gap|Layout|Justify|Align)$|container(Gap|Layout|Justify|Align)$|track|thumb)/', $key);
    }

    /** Known value lists for attributes the blocks accept as free strings. */
    function nodelogic_elementor_attribute_options(string $key): ?array
    {
        $flex = ['start' => __('Start', 'nodelogic-graph-builder'), 'center' => __('Center', 'nodelogic-graph-builder'), 'end' => __('End', 'nodelogic-graph-builder'), 'space-between' => __('Space between', 'nodelogic-graph-builder'), 'stretch' => __('Stretch', 'nodelogic-graph-builder')];
        switch ($key) {
            case 'backgroundMode':
                return ['default' => __('Default', 'nodelogic-graph-builder'), 'custom' => __('Custom color', 'nodelogic-graph-builder'), 'none' => __('None', 'nodelogic-graph-builder')];
            case 'borderStyle':
                return ['solid' => 'Solid', 'dashed' => 'Dashed', 'dotted' => 'Dotted', 'double' => 'Double', 'none' => 'None'];
            case 'buttonJustify':
            case 'buttonAlign':
            case 'containerJustify':
            case 'containerAlign':
                return $flex;
        }
        return null;
    }

    /** "trackProgressColor" -> "Track Progress Color". */
    function nodelogic_elementor_attribute_label(string $key): string
    {
        $labels = [
            'sliderId' => __('Element ID', 'nodelogic-graph-builder'),
            'groupId' => __('Element ID', 'nodelogic-graph-builder'),
            'listId' => __('Element ID', 'nodelogic-graph-builder'),
            'nodelogicLabel' => __('Text', 'nodelogic-graph-builder'),
            'checkboxLabel' => __('Checkbox label', 'nodelogic-graph-builder'),
            'checkboxOnValue' => __('Value when checked', 'nodelogic-graph-builder'),
            'checkboxOffValue' => __('Value when unchecked', 'nodelogic-graph-builder'),
            'emptyText' => __('Text while empty', 'nodelogic-graph-builder'),
        ];
        if (isset($labels[$key])) {
            return $labels[$key];
        }
        return ucfirst(strtolower(trim((string) preg_replace('/(?<!^)([A-Z])/', ' $1', $key))));
    }

    /**
     * Elementor control args for one block attribute, or null to skip it.
     */
    function nodelogic_elementor_control_for_attribute(string $key, array $attribute, string $id_key): ?array
    {
        if ($key === 'editorId' || $key === 'lock' || $key === 'metadata' || $key === 'className' || $key === 'style') {
            return null;
        }
        $type = (string) ($attribute['type'] ?? 'string');
        $default = $attribute['default'] ?? null;
        $control = ['label' => nodelogic_elementor_attribute_label($key)];

        if ($key === $id_key) {
            return $control + [
                'type' => \Elementor\Controls_Manager::TEXT,
                'default' => '',
                'placeholder' => __('auto', 'nodelogic-graph-builder'),
                'description' => __('The ID Element and Output nodes use for this element. Leave empty for an automatic, stable ID (nodelogic_ + the Elementor element ID).', 'nodelogic-graph-builder'),
                'label_block' => true,
            ];
        }

        if ($type === 'array') {
            $items = is_array($default) ? $default : [];
            $first = isset($items[0]) && is_array($items[0]) ? $items[0] : null;
            if ($first === null) {
                return null;
            }
            $fields = [];
            foreach (array_keys($first) as $field) {
                $fields[] = [
                    'name' => (string) $field,
                    'label' => $field === 'id' ? __('Element ID', 'nodelogic-graph-builder') : ucfirst((string) $field),
                    'type' => \Elementor\Controls_Manager::TEXT,
                    'default' => '',
                    'label_block' => true,
                ];
            }
            return $control + [
                'type' => \Elementor\Controls_Manager::REPEATER,
                'fields' => $fields,
                'default' => array_map(static function ($item): array {
                    return array_map('strval', is_array($item) ? $item : []);
                }, $items),
                'title_field' => isset($first['label']) ? '{{{ label }}}' : '',
            ];
        }

        if ($type === 'object') {
            return null;
        }

        if ($type === 'boolean') {
            return $control + [
                'type' => \Elementor\Controls_Manager::SWITCHER,
                'return_value' => 'yes',
                'default' => !empty($default) ? 'yes' : '',
            ];
        }

        if ($type === 'number' || $type === 'integer') {
            return $control + [
                'type' => \Elementor\Controls_Manager::NUMBER,
                'default' => is_numeric($default) ? $default + 0 : '',
            ];
        }

        $options = isset($attribute['enum']) && is_array($attribute['enum'])
            ? array_combine(array_map('strval', $attribute['enum']), array_map('strval', $attribute['enum']))
            : nodelogic_elementor_attribute_options($key);
        if ($options !== null) {
            $value = (string) ($default ?? '');
            if ($value !== '' && !isset($options[$value])) {
                $options = [$value => $value] + $options;
            }
            return $control + ['type' => \Elementor\Controls_Manager::SELECT, 'options' => $options, 'default' => $value !== '' ? $value : (string) array_key_first($options)];
        }

        if (is_string($default) && preg_match('/^(#[0-9a-f]{3,8}|rgba?\()/i', $default)) {
            return $control + ['type' => \Elementor\Controls_Manager::COLOR, 'default' => $default];
        }

        return $control + [
            'type' => \Elementor\Controls_Manager::TEXT,
            'default' => is_scalar($default) ? (string) $default : '',
            'label_block' => true,
        ];
    }

    /**
     * Elementor settings -> block attributes (types coerced to the block's
     * schema, repeater `_id`s dropped, empty ID replaced by the fallback).
     */
    function nodelogic_elementor_settings_to_attributes(array $settings, array $attributes, string $id_key, string $elementor_id): array
    {
        $result = [];
        foreach ($attributes as $key => $attribute) {
            if (!array_key_exists($key, $settings)) {
                // A list the widget has no setting for yet uses the block's
                // default items (their empty ids are filled in below).
                if (($attribute['type'] ?? '') === 'array' && is_array($attribute['default'] ?? null)) {
                    $settings[$key] = $attribute['default'];
                } else {
                    continue;
                }
            }
            $value = $settings[$key];
            switch ((string) ($attribute['type'] ?? 'string')) {
                case 'boolean':
                    $result[$key] = $value === 'yes' || $value === true || $value === '1' || $value === 1;
                    break;
                case 'number':
                case 'integer':
                    if ($value === '' || $value === null || !is_numeric($value)) {
                        continue 2; // block default applies
                    }
                    $result[$key] = $value + 0;
                    break;
                case 'array':
                    $result[$key] = array_values(array_map(static function ($item): array {
                        $item = is_array($item) ? $item : [];
                        unset($item['_id']);
                        return array_map(static function ($v) { return is_scalar($v) ? (string) $v : ''; }, $item);
                    }, is_array($value) ? $value : []));
                    break;
                case 'object':
                    break;
                default:
                    $result[$key] = is_scalar($value) ? (string) $value : '';
            }
        }
        if (($result[$id_key] ?? '') === '') {
            $result[$id_key] = nodelogic_elementor_fallback_id($elementor_id);
        }
        // Repeater items with an empty `id` (Trigger Group items, Button Group
        // buttons) get a stable one: the Trigger Group template skips items
        // without an id, and the graph targets each item by it.
        foreach ($result as $key => $value) {
            if (!is_array($value)) {
                continue;
            }
            foreach ($value as $index => $item) {
                if (is_array($item) && array_key_exists('id', $item) && trim((string) $item['id']) === '') {
                    $result[$key][$index]['id'] = nodelogic_elementor_fallback_id($elementor_id) . '_' . ($index + 1);
                }
            }
        }
        return $result;
    }

    /**
     * Array List has no PHP template (static block); same markup as its save().
     */
    function nodelogic_elementor_render_array_list(array $attributes): string
    {
        $rows = max(1, (int) ($attributes['rows'] ?? 3));
        $columns = max(1, (int) ($attributes['columns'] ?? 2));
        $height = max(0, (int) ($attributes['listHeight'] ?? 0));
        $items_style = 'grid-template-columns:repeat(' . $columns . ', minmax(0, 1fr))';
        if ($height > 0) {
            $items_style .= ';height:' . $height . 'px;max-height:' . $height . 'px;overflow-y:auto';
        }
        return sprintf(
            '<div class="nodelogic-array-list" data-nodelogic-id="%1$s" data-nodelogic-array-list="1" data-nodelogic-rows="%2$d" data-nodelogic-columns="%3$d"%4$s><div class="nodelogic-array-list__items" data-nodelogic-array-list-items="1" style="%5$s"></div><div class="nodelogic-array-list__empty" data-nodelogic-array-list-empty="1">%6$s</div></div>',
            esc_attr((string) ($attributes['listId'] ?? 'nodelogic-array-list')),
            $rows,
            $columns,
            $height > 0 ? ' data-nodelogic-list-height="' . $height . '"' : '',
            esc_attr($items_style),
            esc_html((string) ($attributes['emptyText'] ?? __('Array output will appear here.', 'nodelogic-graph-builder')))
        );
    }

    function nodelogic_elementor_render_element_block(string $block_name, array $attributes): string
    {
        if ($block_name === 'custom/nodelogic-array-list') {
            return nodelogic_elementor_render_array_list($attributes);
        }
        if (!function_exists('render_block')) {
            return '';
        }
        return render_block([
            'blockName' => $block_name,
            'attrs' => $attributes,
            'innerBlocks' => [],
            'innerHTML' => '',
            'innerContent' => [],
        ]);
    }
}

if (class_exists('\Elementor\Widget_Base') && !class_exists('NodeLogic_Elementor_Element_Widget')) {
    abstract class NodeLogic_Elementor_Element_Widget extends \Elementor\Widget_Base
    {
        abstract protected function nodelogic_widget_name(): string;

        protected function nodelogic_config(): array
        {
            return nodelogic_elementor_element_blocks()[$this->nodelogic_widget_name()] ?? ['block' => '', 'title' => '', 'icon' => 'eicon-flow', 'idKey' => 'sliderId'];
        }

        public function get_name()
        {
            return $this->nodelogic_widget_name();
        }

        public function get_title()
        {
            return $this->nodelogic_config()['title'];
        }

        public function get_icon()
        {
            return $this->nodelogic_config()['icon'];
        }

        public function get_categories()
        {
            return ['nodelogic'];
        }

        public function get_keywords()
        {
            return ['nodelogic', 'logic', 'calculator', 'form', 'field', 'graph'];
        }

        public function get_style_depends()
        {
            return ['nodelogic-frontend-style'];
        }

        protected function register_controls()
        {
            $config = $this->nodelogic_config();
            $groups = ['content' => [], 'style' => []];
            foreach (nodelogic_elementor_block_attributes($config['block']) as $key => $attribute) {
                $control = nodelogic_elementor_control_for_attribute((string) $key, is_array($attribute) ? $attribute : [], $config['idKey']);
                if ($control !== null) {
                    $groups[nodelogic_elementor_is_style_attribute((string) $key) ? 'style' : 'content'][(string) $key] = $control;
                }
            }
            foreach ($groups as $group => $controls) {
                if (!$controls) {
                    continue;
                }
                $this->start_controls_section('nodelogic_' . $group, [
                    'label' => $group === 'style' ? __('Appearance', 'nodelogic-graph-builder') : __('Element', 'nodelogic-graph-builder'),
                    'tab' => $group === 'style' ? \Elementor\Controls_Manager::TAB_STYLE : \Elementor\Controls_Manager::TAB_CONTENT,
                ]);
                foreach ($controls as $key => $control) {
                    $this->add_control($key, $control);
                }
                $this->end_controls_section();
            }
        }

        protected function render()
        {
            $config = $this->nodelogic_config();
            // The runtime loads only where NodeLogic renders (no-op in the
            // editor). Array List skips render_block(), so not left to it.
            if (function_exists('nodelogic_graph_builder_enqueue_frontend')) {
                nodelogic_graph_builder_enqueue_frontend();
            }
            $attributes = nodelogic_elementor_settings_to_attributes(
                (array) $this->get_settings_for_display(),
                nodelogic_elementor_block_attributes($config['block']),
                $config['idKey'],
                (string) $this->get_id()
            );
            // The block templates escape every value they print.
            echo nodelogic_elementor_render_element_block($config['block'], $attributes); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
        }
    }

    // Elementor instantiates widgets by class name, so every widget needs one.
    class NodeLogic_Elementor_El_Seekbar extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_seekbar'; } }
    class NodeLogic_Elementor_El_Number extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_number'; } }
    class NodeLogic_Elementor_El_Text extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_text'; } }
    class NodeLogic_Elementor_El_Radio extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_radio'; } }
    class NodeLogic_Elementor_El_Select extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_select'; } }
    class NodeLogic_Elementor_El_Checkbox extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_checkbox'; } }
    class NodeLogic_Elementor_El_Label extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_label'; } }
    class NodeLogic_Elementor_El_Button_Group extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_button_group'; } }
    class NodeLogic_Elementor_El_Trigger_Group extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_trigger_group'; } }
    class NodeLogic_Elementor_El_Array_List extends NodeLogic_Elementor_Element_Widget { protected function nodelogic_widget_name(): string { return 'nodelogic_el_array_list'; } }
}

if (!function_exists('nodelogic_elementor_register_element_widgets')) {
    function nodelogic_elementor_register_element_widgets($widgets_manager): void
    {
        if (!is_object($widgets_manager) || !method_exists($widgets_manager, 'register')) {
            return;
        }
        foreach (nodelogic_elementor_element_blocks() as $config) {
            $class = (string) ($config['class'] ?? '');
            if ($class !== '' && class_exists($class) && nodelogic_elementor_block_attributes((string) $config['block'])) {
                $widgets_manager->register(new $class());
            }
        }
    }

    /**
     * Map for the graph editor (window.nodelogicElementorElements): widget
     * name => block name + ID attribute, so the element list in the Elementor
     * logic editor shows these widgets like Gutenberg blocks.
     */
    function nodelogic_elementor_element_map_script(): string
    {
        $map = [];
        foreach (nodelogic_elementor_element_blocks() as $widget => $config) {
            $map[$widget] = ['block' => (string) $config['block'], 'idKey' => (string) $config['idKey']];
        }
        return 'window.nodelogicElementorElements = ' . wp_json_encode($map) . ';';
    }
}

add_action('elementor/widgets/register', 'nodelogic_elementor_register_element_widgets');
