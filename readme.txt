=== NodeLogic Graph Builder – Calculator & Conditional Logic ===
Contributors: nodelogicwp
Tags: calculator, price calculator, cost calculator, conditional logic, elementor
Requires at least: 6.0
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.7.1
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Build price, loan and quote calculators in Gutenberg or Elementor. 11 ready-made presets, live results and conditional logic. No code.

== Description ==

**Add a working calculator to any page in one click, then make it yours.**

NodeLogic Graph Builder turns WordPress pages into interactive tools: price and cost calculators, loan and payment calculators, project quotes, plan pickers, converters and content that changes as visitors click. Results update live while visitors type, without page reloads.

Start from a ready-made preset, or build your own logic in a visual editor by connecting nodes instead of writing JavaScript.

= Ready-made calculator presets =

Insert a preset from the block inserter (category "NodeLogic Presets") and it works right away, without opening the graph editor:

* Price Calculator – unit price × quantity
* Estimate Calculator – slider and rate with a live estimate
* Discount Calculator – final price and how much the visitor saves
* Tip & Bill Splitter – total with tip and the amount per person
* Loan Payment Calculator – monthly payment and total cost of a loan
* BMI Calculator
* Temperature Converter
* Project Quote – pages × price per page + setup fee
* Plan Picker – plan and seats with a live price and messages
* Ticket Order – any number of ticket types with a running total
* FAQ Switcher – buttons that swap text and colors on click

Change labels, prices, colors and formulas to fit your site. A preset inserted twice on one page keeps working, because each copy gets its own element IDs.

= How it works =

1. Add input blocks: Number Input, Seekbar (slider), Select, Radio Group, Checkbox, Button Group or Text Input.
2. Add output blocks such as Label, Image or Array List.
3. Add the **NodeLogic Graph Builder Logic** block and open the visual graph editor.
4. Connect inputs to Calculation, Condition, Switch and other nodes, then connect the results to your outputs.
5. Publish. The graph is compiled when the page is saved, so visitors always get the latest version.

= Key features =

* **Visual logic editor** – drag nodes, connect wires, see the result. No JavaScript.
* **Live calculations** – math, rounding, percentages and loan formulas, recalculated as visitors type.
* **Conditional logic** – show different text, prices, colors or styles depending on what the visitor selects.
* **Interactive content** – buttons and triggers that change text, CSS and visibility on click.
* **Gutenberg and Elementor** – the input and output elements are available as blocks and as Elementor widgets.
* **Block themes** – logic works in templates, template parts and synced patterns. Blocksy Content Blocks and the Blocksy color palette are supported.
* **Version history** – every Save Graph keeps previous versions you can preview, compare and restore. Unsaved work survives a closed tab or a browser crash.
* **JSON import and export** – move a graph between pages or sites.
* **Private by design** – everything runs inside your WordPress. The free plugin sends no data to external services and needs no account or license.
* **Secure runtime** – visitors run only the graph saved by an editor in WordPress. Formulas changed in the browser are blocked.

= Who is it for? =

* Shops and service businesses that want a price or quote calculator on a product or offer page.
* Finance, real estate and insurance sites that need loan, payment or savings calculators.
* Agencies that build calculators and interactive pages for many clients.
* Anyone who wants interactive content without hiring a developer or learning JavaScript.

= NodeLogic Pro =

The free plugin is fully functional, with no time limit and no watermark. The optional [NodeLogic Pro](https://nodelogicwp.com/) extension adds:

* AI assistant that builds a graph from a plain-language description
* Database nodes (read and write tables) and form data
* Send Email node
* Graph templates and custom node UI

Source code: https://github.com/nodelogicwp/nodelogic-graph-builder

== Installation ==

1. In WordPress go to **Plugins → Add New**, search for "NodeLogic Graph Builder" and click **Install Now**, then **Activate**.
2. Open a page in the block editor and insert a preset from the **NodeLogic Presets** pattern category. It works as soon as you publish.
3. To build your own logic, add input and output blocks, add the **NodeLogic Graph Builder Logic** block and open the graph editor.
4. Connect nodes, click **Save Graph** and publish the page.

Using Elementor? Drag the NodeLogic element widgets onto the page, add the **NodeLogic Graph Builder** widget and open its graph editor.

== Frequently Asked Questions ==

= Do I need to know how to code? =

No. Presets work without any setup. For your own calculators you connect nodes in a visual editor. Formulas are built from nodes, not typed code.

= Where do I start? =

Insert a preset from the **NodeLogic Presets** pattern category, publish the page and try it. Then open the graph editor in the Logic block to see how it is built and change it.

= Does it work with Elementor? =

Yes. The input and output elements are available as Elementor widgets, and the logic editor in Elementor lists them like Gutenberg blocks.

= Does it work with block themes and Blocksy? =

Yes. Logic blocks work in block theme templates, template parts and synced patterns, and inside Blocksy Content Blocks. Element blocks with default colors follow the Blocksy palette.

= Can visitors change the formula in the browser? =

No. Visitors run only the graph that was saved in WordPress by an editor. A formula changed in the page source is blocked.

= Does this plugin make external HTTP requests? =

No. The free plugin works locally in WordPress, sends no data to external services and needs no account or license activation.

= Will my calculators slow down the page? =

Calculations run in the visitor's browser. The page loads the saved graph once, and every change after that is calculated locally, without a request to your server.

= Where is the JavaScript source code? =

The source is included in the `src/` directory. Build artifacts are in `build/`.

= What browsers are supported? =

All modern browsers (Chrome, Firefox, Safari, Edge). Calculators work on mobile; the graph editor is designed for desktop editing.

== Changelog ==

= 1.7.1 =
* Fixed: in Elementor the logic editor always knows it runs in Elementor and lists the NodeLogic widgets, even when another plugin loads the block editor data there (the PRO AI assistant saw "Gutenberg" and an empty page).
* Fixed: PRO AI assistant proposals that turn a number into text (for example a price shown as "120 zł") were rejected as a type mismatch.
* Improved: new plugin description, tags and FAQ on WordPress.org.
* Improved: the frontend script loads only on pages that show a NodeLogic block or widget (post content, synced patterns, block theme templates, Blocksy Content Blocks, Elementor), instead of on every page of the site.

= 1.7.0 =
* Compatibility: WordPress 7.2 (checked against its block editor, components, REST API and PHP 8.6 changes).
* New: starter presets (block patterns in the "NodeLogic Presets" category). An inserted preset works right away, without opening the graph editor.
* New: graphs are compiled when the page is saved, so a saved logic block always runs the latest graph. Save Graph in the editor also compiles (no separate Compile click).
* New: the element blocks (Seekbar, Number Input, Text Input, Radio Group, Select, Checkbox, Label, Button Group, Trigger Group, Array List) are also available as Elementor widgets, and the Elementor logic editor lists them like Gutenberg blocks.
* New: Blocksy integration. Logic blocks work inside Blocksy Content Blocks (hooks, popups, templates), and element blocks with default colors follow the Blocksy palette.
* New: logic blocks also work in block theme templates, template parts and synced patterns.
* New: rename a node with the "Node title" field in the side panel.
* New: editor bridge for the NodeLogic PRO AI assistant (only used when PRO is active; no external requests from the free plugin).
* Improved: a preset inserted twice on one page gets unique element IDs, and its graph is updated to match.
* Improved: previews and drafts load their own graph for logged-in users; a refused graph request names the reason in the browser console.
* Improved: block settings use the current WordPress control sizes (no deprecation warnings in the editor).
* Fixed: the block editor script loads once per page instead of once per block (no "block is already registered" warnings, faster editor start).

= 1.6.1 =
* New: Array Get Item by Index node - retrieve array items by index (supports negative indices).
* New: First Event Collector node - returns value from first triggered event in For Each subgraphs.
* New: Event Aggregator node - sums triggeredCount from all For Each subgraph events.
* Fixed: Event nodes can now trigger multiple times and connect to multiple targets.
* Fixed: Event Processor payload input now accepts element type.

= 1.6.0 =
* New: version history for every logic graph. Save Graph keeps 0-10 previous versions (set per block / widget) that you can preview, compare and restore.
* New: automatic working copy. Your edits are stored in the browser while you work; the page keeps its current graph until you click Save Graph, and unsaved work survives closing the editor or a browser crash (recovery is offered only when the content really differs).
* New: export and import graphs as JSON files, with validation and a summary of the changes before anything is replaced.
* New nodes: Raw HTML Element, Set Parent, Clone Element and Elements by Class (create and arrange page elements), Event OR, Event AND, Fallback Event and Event Trigger Action, and Debug nodes (Console Log, Console Warning, Message Log, Message Warning).
* Improved: Undo / Redo works per action (typing a word is one step) and keyboard shortcuts only affect the active editor.
* Improved: Set Parent, Clone Element and Debug nodes fed by a For Each item run once per item (e.g. one element per database row).
* Improved: a part of a graph that fails is skipped and reported in the browser console instead of stopping the whole logic block.
* Improved: several logic blocks on one page no longer take over each other's events, and elements without an HTML ID can be used as event targets.
* Fixed: two Output nodes targeting the same element no longer cancel each other.
* Fixed: Get Element Property and live values used by actions now always read the current state of the page.
* Fixed: Math Function now applies the selected function, Cut A / B / C respect Reverse, CSS Unit uses the value typed in the node, Image From Link uses the typed URL, and Show Notification / Trigger Event use a connected Value.
* Fixed: changing node settings was not saved unless a node was also moved; an emptied graph kept the previous logic running after Save Graph; restoring a draft could overwrite work without asking.
* Fixed: accidental text selection while dragging nodes, drags released outside the canvas, long node titles, CSS Join property fields overflowing the node, and node controls without a visible label or cut off.
* Fixed: the Elementor Logic Editor failing to open ("mountElementorLogicEditor() is unavailable") and not releasing its resources when closed.
* Fixed: PRO nodes (including Memory and API Status) missing in the Elementor graph editor.
* Changed: the CSS Text node is now called CSS Custom.

= 1.5.3 =
* Added Elementor preset widget and shared preset shortcode support for compatible builders.
* Added WordPress 7.1 iframe editor compatibility improvements.
* Added array operations, event nodes, action nodes, branching nodes, and viewport rendering optimizations.
* Fixed WordPress.org escaping and plugin metadata compatibility checks.

= 1.4.3 =
* Added Actions system — new Action nodes in the graph editor (Action Event, Action Block, Set Required, Set Min, Set Max, Set Length, Set Regex, Add Class, Remove Class, Toggle Class)
* Added Events nodes — Event Element Node, Event ID Node, Event Processor now available in the free version
* Fixed broken Calculation Node — formula evaluation was blocked when any action nodes were connected to an Output Node
* Fixed element freeze when actions were attached — output payload was incorrectly used as the element value, causing seekbar and other inputs to reset visually
* Fixed connection line endpoints for Action Nodes — pin positions now correctly align to the center of each pin

= 1.4.2 =
* Added manual height control for Array List blocks
* Improved pie and donut percentage rounding with configurable decimal precision
* Removed internal debug logging from the editor and runtime

= 1.4.1 =
* Improved calculation flow visualization with clearer numbered markers and curved input mapping arrows
* Added dynamic input-gap validation with node error highlighting and save blocking for invalid graphs
* Fixed sidebar icon/text rendering issues and general graph editor UI polish

= 1.4.0 =
* Renamed plugin to NodeLogic Graph Builder
* Updated slug/text domain and main plugin file naming
* Updated WordPress.org free build content and naming consistency
* Added/kept readable source files in `src/` and documented source location

== Upgrade Notice ==

= 1.7.1 =
Faster pages: the NodeLogic script now loads only on pages that use NodeLogic. Existing calculators keep working.

= 1.7.0 =
Tested with WordPress 7.2. Adds starter presets, compile on save, Elementor element widgets and Blocksy support. Existing graphs keep working.

= 1.6.1 =
Adds new array and event nodes for advanced calculator workflows. Events can now trigger multiple times, and Event Processor accepts element types. Existing graphs keep working.

= 1.6.0 =
Adds version history, an automatic working copy with crash recovery, and JSON import / export to the graph editor, plus new element, event and debug nodes and fixes for nodes that ignored their settings. Existing graphs keep working.

= 1.4.3 =
This release adds the Actions system to the graph editor and fixes several runtime issues related to action nodes, formula evaluation, and connection line alignment.

= 1.4.2 =
This release adds Array List height control, refines pie/donut percentages, and removes leftover debug output.

= 1.4.1 =
This release improves graph editor flow clarity and adds stronger validation for dynamic input chains.
