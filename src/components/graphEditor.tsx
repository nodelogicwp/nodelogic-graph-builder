import * as React from 'react';
import { useState, useRef, useEffect, useLayoutEffect } from 'react';
// @ts-ignore: allow importing CSS in this environment without type declarations
// import './graphEditor.css';
import { TREE_DATA } from './graphEditor/treeData';
import {
    normalizeSnapshot,
    normalizeCustomNodeUiState,
    type CustomNodeUiSharedVariable,
    type CustomNodeUiState,
} from './graphEditor/persistence';
import {
    GRAPH_FORMAT_VERSION,
    HISTORY_LIMIT_DEFAULT,
    buildExportDocument,
    buildStoredRecord,
    canonicalGraphString,
    clampHistoryLimit,
    createGraphStorage,
    createPersistenceLog,
    createWorkSaveCoordinator,
    decideStartup,
    diffGraphs,
    evaluateRecoveryCandidates,
    isEffectivelyEmptyGraph,
    legacyDraftCandidate,
    normalizeHistory,
    parseImportText,
    pickGraphContent,
    preparePublish,
    readMainMeta,
    semanticHash,
    serializeExportDocument,
    summarizeDiff,
    validateGraphContent,
    type BackupEntry,
    type ExportSourceKind,
    type GraphContent,
    type GraphGroupLike,
    type GraphDiff,
    type GraphStorage,
    type MainHistoryEntry,
    type MainMeta,
    type RecoveryDecision,
    type StartupDecision,
    type StorageLike,
    type StoredGraphRecord,
    type WorkSaveCoordinator,
} from './graphEditor/graphStore';
import {
    PersistenceDialogFrame,
    GraphVersionPreview,
    DiffSummaryList,
    VersionsPanel,
    dialogButtonStyle,
    formatTimestamp,
    type VersionRef,
} from './graphEditor/persistenceUi';
import {
    migrateElementPropertyNodeData,
    isInternalResolutionAttr,
    elementPropertyOrderedKeys,
    elementPropertyOutputCount,
    genericElementProperties,
    type ElementPropertyMode,
    type ElementPropertySelectedEntry,
    type DetectedElementProperty,
    type DetectedPropertyType,
} from './graphEditor/elementPropertyModel';
import {
    detectElementProperties,
    detectElementChildren,
    getPreviewDocuments,
    detectFormFields,
    getPreviewChildAt,
    observePreviewDomChanges,
    resolvePreviewElement,
    type DetectedChild,
    type DetectedFormField,
} from './graphEditor/previewResolver';
import {
    migrateGetChildrenNodeData,
    readGetChildrenMode,
    readGetChildrenReturnAs,
    readGetChildrenSingleIndex,
    readGetChildrenSelectedIndices,
    getChildrenOutputsArray,
    getChildrenPinChildIndex,
    getChildrenOutputCount,
    type GetChildrenMode,
    type GetChildrenReturnAs,
} from './graphEditor/getChildrenModel';
import {
    DB_NODE_TYPES,
    DB_OP_TYPES,
    computeDbSignFingerprint,
    dbApiFetch,
    dbColumnsCacheKey,
    dbTablesCacheKey,
    getDbApiConfig,
    resolveDbChain,
    resolveEditorPostId,
    type DbColumnInfo,
    type DbEditorConnection,
} from './graphEditor/dbEditorApi';
import { analyzeRawHtmlCached, selectedRawHtmlSlots } from './graphEditor/rawHtmlModel';

interface PinStyle extends React.CSSProperties {
    '--pin-gradient'?: string;
}

type ArrayItemType = 'number' | 'string' | 'boolean' | 'color' | 'zip' | 'element';

// Canonical clamp for an array's element type. Accepts every supported element
// type (incl. 'element' for arrays of DOM element references); anything else /
// missing falls back to 'number'. Used everywhere an array's item type is read
// so a typed array (e.g. Array<element> from Get Children) is never silently
// downgraded to Array<number>.
const normalizeArrayItemType = (value: unknown): ArrayItemType =>
    value === 'string' || value === 'boolean' || value === 'color' || value === 'zip' || value === 'element'
        ? value
        : 'number';
type ArrayContextMode = 'current' | 'current-next' | 'current-previous' | 'current-previous-next';
const getArrayContextOffsets = (mode: unknown): number[] => {
    switch (mode as ArrayContextMode) {
        case 'current-next': return [0, 1];
        case 'current-previous': return [0, -1];
        case 'current-previous-next': return [0, -1, 1];
        default: return [0];
    }
};
type ArrayItemSchemaField = {
    id: string;
    label: string;
    type: 'number' | 'string' | 'boolean' | 'color' | 'zip' | 'case' | 'element';
    sourceNodeId?: string;
    sourcePin?: string;
    // Custom-node input schema pins carry a default value; read at runtime,
    // was missing from the type.
    defaultValue?: string;
};

interface TreeItem {
    id: string;
    name: string;
    type:
        | 'folder'
        | 'main'
        | 'output'
        | 'element'
        | 'element-id'
        | 'element-ref'
        | 'element-property'
        | 'get-children'
        | 'find-child'
        | 'raw-html'
        | 'set-parent'
        | 'debug-console-log'
        | 'debug-console-warn'
        | 'debug-message-log'
        | 'debug-message-warn'
        | 'clone-element'
        | 'elements-by-class'
        | 'number'
        | 'constant-boolean'
        | 'constant-string'
        | 'calculation'
        | 'node'
        | 'node-branch'
        | 'case-range'
        | 'case-value'
        | 'case-default'
        | 'switch'
        | 'switch-branch'
        | 'condition'
        | 'regex'
        | 'concat'
        | 'cut-a'
        | 'cut-b'
        | 'cut-c'
        | 'string-count-chars'
        | 'string-count-words'
        | 'string-find-start'
        | 'string-find-end'
        | 'string-to-number'
        | 'number-to-string'
        | 'bool-count'
        | 'color'
        | 'gradient'
        | 'math'
        | 'custom-node'
        | 'chart-data'
        | 'unzip'
        | 'memory-read-number'
        | 'memory-read-string'
        | 'memory-read-boolean'
        | 'memory-write-number'
        | 'memory-write-string'
        | 'memory-write-boolean'
        | 'memory-has'
        | 'memory-delete'
        | 'memory-increment'
        | 'memory-array-append'
        | 'memory-array-remove'
        | 'memory-array-read'
        | 'css-unit'
        | 'css-display'
        | 'css-color'
        | 'css-text'
        | 'css-join'
        | 'css-margin'
        | 'css-padding'
        | 'css-width'
        | 'css-height'
        | 'css-font-size'
        | 'array'
        | 'array-push'
        | 'array-pop'
        | 'array-sort'
        | 'array-remove-index'
        | 'array-replace-index'
        | 'image-from-link'
        | 'image-from-element'
        | 'api-request'
        | 'api-status'
        | 'api-field'
        | 'api-list-mapper'
        | 'action-event'
        | 'action-block'
        | 'action-if'
        | 'action-required'
        | 'action-min'
        | 'action-max'
        | 'action-length'
        | 'action-regex'
        | 'action-add-class'
        | 'action-remove-class'
        | 'action-toggle-class'
        | 'event-element'
        | 'event-id'
        | 'event-processor'
        // New action nodes
        | 'action-set-text'
        | 'action-set-html'
        | 'action-set-value'
        | 'action-set-attr'
        | 'action-set-style'
        | 'action-set-visibility'
        | 'action-enable'
        | 'action-disable'
        | 'action-focus'
        | 'action-scroll-to'
        | 'action-notify'
        | 'action-redirect'
        | 'action-trigger-event'
        // New event nodes
        | 'event-hover'
        | 'event-scroll'
        | 'event-page-load'
        | 'event-timer'
        | 'event-custom'
        // Event combinators + their matching Action trigger
        | 'event-or'
        | 'event-and'
        | 'fallback-event'
        | 'wait'
        | 'action-event-gate'
        // New array nodes
        | 'array-map'
        | 'array-filter'
        | 'array-reduce'
        | 'array-sum'
        | 'array-product'
        | 'array-find'
        | 'array-for-each'
        | 'array-for-each-context'
        | 'array-for-each-multi'
        | 'array-collect'
        | 'array-contains'
        | 'array-length'
        | 'array-merge'
        | 'array-unique'
        | 'array-get-index'
        | 'array-first-event'
        | 'array-event-aggregate'
        // Forms & Email (PRO palette; runtime lives here like api-request)
        | 'form-data'
        | 'send-email'
        // Database (PRO palette; execution is server-side, admin-signed)
        | 'db-connect'
        | 'db-table'
        | 'db-fields'
        | 'db-join'
        | 'db-filter'
        | 'db-sort'
        | 'db-select'
        | 'db-insert'
        | 'db-update'
        | 'db-delete';
    customNodeId?: string;
    children?: TreeItem[];
}

interface CanvasElement {
    id: string;
    name: string;
    type:
        | 'main'
        | 'element'
        | 'element-id'
        | 'element-ref'
        | 'element-property'
        | 'get-children'
        | 'find-child'
        | 'raw-html'
        | 'set-parent'
        | 'debug-console-log'
        | 'debug-console-warn'
        | 'debug-message-log'
        | 'debug-message-warn'
        | 'clone-element'
        | 'elements-by-class'
        | 'number'
        | 'constant-boolean'
        | 'constant-string'
        | 'calculation'
        | 'node'
        | 'node-branch'
        | 'case-range'
        | 'case-value'
        | 'case-default'
        | 'switch'
        | 'switch-branch'
        | 'condition'
        | 'regex'
        | 'concat'
        | 'cut-a'
        | 'cut-b'
        | 'cut-c'
        | 'string-count-chars'
        | 'string-count-words'
        | 'string-find-start'
        | 'string-find-end'
        | 'string-to-number'
        | 'number-to-string'
        | 'bool-count'
        | 'color'
        | 'gradient'
        | 'custom-node'
        | 'chart-data'
        | 'unzip'
        | 'output'
        | 'not'
        | 'and'
        | 'or'
        | 'clamp'
        | 'min-val'
        | 'max-val'
        | 'string-split'
        | 'string-replace'
        | 'string-trim'
        | 'string-includes'
        | 'string-upper'
        | 'string-lower'
        | 'number-parse'
        | 'number-to-base'
        | 'multi-concat'
        | 'object-build'
        | 'json-body'
        | 'css-unit'
        | 'css-display'
        | 'css-color'
        | 'css-text'
        | 'css-join'
        | 'css-margin'
        | 'css-padding'
        | 'css-width'
        | 'css-height'
        | 'css-font-size'
        | 'array'
        | 'array-push'
        | 'array-pop'
        | 'array-sort'
        | 'array-remove-index'
        | 'array-replace-index'
        | 'image-from-link'
        | 'image-from-element'
        | 'api-request'
        | 'api-status'
        | 'api-field'
        | 'api-list-mapper'
        | 'action-event'
        | 'action-block'
        | 'action-if'
        | 'action-required'
        | 'action-min'
        | 'action-max'
        | 'action-length'
        | 'action-regex'
        | 'action-add-class'
        | 'action-remove-class'
        | 'action-toggle-class'
        | 'operator'
        | 'math'
        | 'comparison'
        | 'logic'
        | 'constant'
        | 'variable'
        | 'memory-read-number'
        | 'memory-read-string'
        | 'memory-read-boolean'
        | 'memory-write-number'
        | 'memory-write-string'
        | 'memory-write-boolean'
        | 'memory-has'
        | 'memory-delete'
        | 'memory-increment'
        | 'memory-array-append'
        | 'memory-array-remove'
        | 'memory-array-read'
        | 'event-element'
        | 'event-id'
        | 'event-processor'
        | 'fallback'
        | 'wait'
        // New action nodes
        | 'action-set-text'
        | 'action-set-html'
        | 'action-set-value'
        | 'action-set-attr'
        | 'action-set-style'
        | 'action-set-visibility'
        | 'action-enable'
        | 'action-disable'
        | 'action-focus'
        | 'action-scroll-to'
        | 'action-notify'
        | 'action-redirect'
        | 'action-trigger-event'
        // New event nodes
        | 'event-hover'
        | 'event-scroll'
        | 'event-page-load'
        | 'event-timer'
        | 'event-custom'
        // Event combinators + their matching Action trigger
        | 'event-or'
        | 'event-and'
        | 'fallback-event'
        | 'action-event-gate'
        // New array nodes
        | 'array-map'
        | 'array-filter'
        | 'array-reduce'
        | 'array-sum'
        | 'array-product'
        | 'array-find'
        | 'array-for-each'
        | 'array-for-each-context'
        | 'array-for-each-multi'
        | 'array-collect'
        | 'array-contains'
        | 'array-length'
        | 'array-merge'
        | 'array-unique'
        | 'array-get-index'
        | 'array-first-event'
        | 'array-event-aggregate'
        // Forms & Email (PRO palette; runtime lives here like api-request)
        | 'form-data'
        | 'send-email'
        // Database (PRO palette; execution is server-side, admin-signed)
        | 'db-connect'
        | 'db-table'
        | 'db-fields'
        | 'db-join'
        | 'db-filter'
        | 'db-sort'
        | 'db-select'
        | 'db-insert'
        | 'db-update'
        | 'db-delete';
    x: number;
    y: number;
    data?: {
        formula?: string;
        inputCount?: number;
        operation?: string;
        value?: number | string | boolean;
        valueText?: string;
        selectedElement?: string;
        elementUseManualId?: boolean;
        customElementId?: string;
        customOutputType?: 'number' | 'string' | 'boolean' | 'color';
        outputs?: { name: string; type: 'number' | 'string' | 'boolean' | 'case' | 'color' }[];
        // For number/constant nodes
        inputValues?: number[];
        // For case nodes
        min?: number;
        max?: number;
        caseValue?: number | string | boolean;
        out?: string;
        // String logic nodes
        regexPattern?: string;
        reverse?: boolean;
        mathFunction?: string;
        colorValue?: string;
        gradientColorCount?: number;
        gradientColors?: string[];
        gradientFrom?: string;
        gradientMid?: string;
        gradientTo?: string;
        gradientAngle?: number;
        customNodeId?: string;
        customNodeName?: string;
        customInputSchema?: Array<{
            id: string;
            label: string;
            type: 'number' | 'string' | 'boolean' | 'color' | 'zip' | 'case';
            defaultValue?: string;
            sourceNodeId?: string;
            sourcePin?: string;
        }>;
        customOutputSchema?: Array<{
            id: string;
            label: string;
            type: 'number' | 'string' | 'boolean' | 'color' | 'zip' | 'case';
            defaultValue?: string;
            sourceNodeId?: string;
            sourcePin?: string;
        }>;
        customTemplateFormula?: string;
        customInputValues?: Array<string | number | boolean>;
        customSharedVariables?: CustomNodeUiSharedVariable[];
        unzipIndex?: number;
        outputMode?: 'zipped' | 'unzipped';
        // For switch node - dynamic conditions
        conditions?: string[];
        // For calculation - operations between inputs
        inputOperations?: { [key: string]: string };
        // For logic mode main-block: target element IDs per slot
        logicTargets?: string[];
        // Dynamic node width (px)
        nodeWidth?: number;
        // For constant nodes in customNodeMode: hide from custom node input pins
        hidden?: boolean;
        // For output node in customNodeMode: editable labels per input slot
        outputLabels?: string[];
        // For output node: marks that the leading "Element" target input pin has
        // been added. Absent on pre-existing graphs -> a one-time connection
        // reindex (input0..N -> input1..N+1) migrates them.
        outputTargetElementPin?: boolean;
        useIdInput?: boolean;
        executeOnLoad?: boolean;
        // For main-block (Zip Output) in customNodeMode: editable output labels
        zipOutputLabels?: string[];
        // For object-build: the JSON key name for each input pin (index-aligned)
        objectKeys?: string[];
        // For css-join: an optional CSS property name per input pin
        // (index-aligned). When set for a slot, that slot's value is joined
        // as "name: value" instead of the bare value -- lets e.g. CSS Color
        // + a Display value be combined into one real "color: X; display: Y"
        // declaration list, instead of joining two bare, property-less
        // values into meaningless text. Left blank, a slot behaves exactly
        // as before (a bare, already-complete string is joined verbatim).
        cssJoinPropertyNames?: string[];
        // For unzip: last live-detected field layout of its source (Form Data
        // fields / DB Select First Row columns), used whenever live detection
        // is momentarily unavailable so pins, wires and the formula survive.
        unzipSchemaSnapshot?: { sourceId: string; sourceOutputIndex: number; fields: ArrayItemSchemaField[]; nestedUnder?: string };
        // For json-body: the raw JSON text typed/pasted by the user
        jsonBodyText?: string;
        // For Element ID node
        elementId?: string;
        elementProperty?: string;
        elementPropertyUseManual?: boolean;
        elementPropertyType?: 'number' | 'string' | 'boolean';
        // Stage 2A: three-mode Element Property model. `single` reproduces the
        // legacy behaviour and keeps using `elementProperty` / `elementPropertyType`.
        // Legacy fields above are retained for read compatibility / migration.
        elementPropertyMode?: ElementPropertyMode;
        // Authoritative ordered selection for `custom` mode; `origin: 'custom'`
        // marks manually added keys. Not used by `single` / `all`.
        elementPropertySelected?: ElementPropertySelectedEntry[];
        // Get Children modes (see getChildrenModel). Legacy nodes have none and
        // are migrated to all/children (the original "one array of all children").
        getChildrenMode?: GetChildrenMode;
        getChildrenReturnAs?: GetChildrenReturnAs;
        getChildrenSingleIndex?: number;
        getChildrenSelected?: number[];
        // For Memory nodes
        variableKey?: string;
        defaultValue?: number | string | boolean;
        persistVariable?: boolean;
        // 'widget' (default): scoped to this logic block, so two duplicated
        // Elementor widget instances never collide on the same variable name.
        // 'page': unscoped, for intentional cross-widget sharing on one page.
        memoryScope?: 'widget' | 'page';
        incrementStep?: number;
        // For Event nodes
        eventElement?: string;
        eventId?: string;
        eventOption?: string;
        eventUseManualId?: boolean; // true = manual text input, false = dropdown from detectedElements
        eventType?: string;
        // For Action nodes
        actionEventType?: string;
        actionTargetId?: string;
        actionTargetManualId?: string;
        actionUseManualId?: boolean;
        actionRequired?: boolean;
        actionMin?: number;
        actionMax?: number;
        actionMinLength?: number;
        actionMaxLength?: number;
        actionRegexPattern?: string;
        actionClassName?: string;
        // For custom-node: true = single zip output (legacy), false/undefined = individual output pins
        zipOutput?: boolean;
        // For custom-node/constant carriers: no editable inputs, output carries type only
        customNodeTypeCarrier?: boolean;
        constantTypeCarrier?: boolean;
        // For string-split: delimiter and index
        splitDelimiter?: string;
        splitIndex?: number;
        // For string-replace: find and replace strings
        replaceFind?: string;
        replaceWith?: string;
        // For number-parse: radix (10, 16, 2, 8)
        parseRadix?: number;
        // For number-to-base: zero-pad width
        minLength?: number;
        // For output node: extended CSS properties
        outputCssProperty?: string;
        // For css-unit node: unit selector
        cssUnit?: string;
        cssUnitValue?: string;
        // For css-display node: display value
        cssDisplay?: string;
        // For css-text node: raw CSS text
        cssText?: string;
        // Array nodes
        arrayItemType?: ArrayItemType;
        arrayContextMode?: 'current' | 'current-next' | 'current-previous' | 'current-previous-next';
        arrayContextBoundaryMode?: 'empty' | 'skip';
        arrayTypeCarrier?: boolean;
        // Chart Data node
        chartDataLabel?: string;
        chartDataValue?: number | string;
        chartDataValueText?: string;
        chartDataTypeCarrier?: boolean;
        // Event Element node: only propagate on the bound event, not on every recalc
        passOnlyOnEvent?: boolean;
        arrayItemSchema?: ArrayItemSchemaField[];
        sortMode?: 'number-asc' | 'number-desc' | 'string-asc' | 'string-desc' | 'custom-asc' | 'custom-desc';
        arraySortField?: string;
        // Image nodes
        imageUrl?: string;
        elementSelector?: string;
        // API nodes
        apiUrl?: string;
        apiMethod?: string;
        // JSON object string, e.g. '{"Authorization":"Bearer xyz"}'
        apiHeaders?: string;
        apiTimeout?: number;
        apiFieldPath?: string;
        apiFieldType?: 'number' | 'string' | 'boolean' | 'color' | 'zip' | 'case';
        apiFieldFallback?: string;
        apiListPath?: string;
        apiListLabelField?: string;
        apiListValueField?: string;
        apiListMatchMode?: 'auto' | 'names' | 'types';
        apiListItemType?: ArrayItemType | 'case' | 'chart-data';
        apiListCustomNodeId?: string;
        apiListFieldMappings?: Array<{
            fieldId: string;
            path: string;
        }>;
        // Custom object splitter nodes
        sharedVariables?: CustomNodeUiSharedVariable[];
        // New action nodes data
        actionTargetSelector?: string;
        actionTargetUseManual?: boolean;
        actionAttrName?: string;
        actionStyleProperty?: string;
        actionVisibility?: 'show' | 'hide' | 'toggle';
        actionNotifyMessage?: string;
        actionNotifyDuration?: number;
        actionRedirectTarget?: '_self' | '_blank';
        actionEventName?: string;
        actionIfCondition?: boolean;
        // New event nodes data
        eventTimerInterval?: number;
        eventTimerMode?: 'interval' | 'timeout';
        eventCustomName?: string;
        eventHoverMode?: 'enter' | 'leave' | 'both';
        // event-and: how long, in ms, the first of the two events stays
        // "pending" waiting for the other one before the window expires
        eventAndWindowMs?: number;
        // fallback-event: literal Fallback value / hold time used when the
        // matching pin (input1 / input2) is not wired
        fallbackEventValue?: string;
        fallbackEventDurationMs?: number;
        arrayMultiCount?: number;
        // For-each / collect loop
        forEachArraySchemaItem?: ArrayItemSchemaField[];
        // array-reduce
        arrayReduceOperation?: 'sum' | 'product' | 'min' | 'max' | 'concat' | 'count';
        arrayReduceInitial?: string;
        // array-contains / array-find
        arraySearchField?: string;
        // array-merge
        arrayMergeMode?: 'concat' | 'union';
        // send-email: static fallbacks used only when the matching input pin
        // is left unwired (same convention as api-request's apiUrl).
        sendEmailRecipient?: string;
        sendEmailSubject?: string;
        sendEmailMessage?: string;
        // Defaults to false: a side-effecting, potentially abusable action
        // (sending mail) must be opt-in per node for anonymous/logged-out
        // visitors, never on by default.
        sendEmailAllowAnonymous?: boolean;
        // Database nodes. Column references in filter/sort/join-left are
        // "table.column". The server re-derives the whole query from these
        // SAVED fields and verifies dbSignature (an admin-only HMAC over
        // them); nothing here is ever trusted from a runtime request.
        dbConnectionId?: string;
        dbDatabase?: string;
        // Debug nodes
        debugLabel?: string;
        debugAudience?: 'editors' | 'everyone';
        // DOM nodes (Free)
        rawHtml?: string;
        rawHtmlSlots?: string[];
        setParentPosition?: 'start' | 'end';
        clonePlacement?: 'after' | 'detached';
        classNames?: string;
        childSelector?: string;
        dbTable?: string;
        dbFields?: string[];
        dbJoinType?: 'inner' | 'left' | 'right';
        dbJoinTable?: string;
        dbJoinLeftColumn?: string;
        dbJoinRightColumn?: string;
        dbJoinFields?: string[];
        dbFilterColumn?: string;
        dbFilterOperator?: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'starts' | 'ends' | 'empty' | 'notempty' | 'in';
        dbFilterValue?: string;
        dbSortColumn?: string;
        dbSortDirection?: 'asc' | 'desc';
        dbLimit?: number;
        dbOffset?: number;
        dbColumns?: string[];
        dbMaxRows?: number;
        dbExecutePolicy?: 'editors' | 'logged-in' | 'anyone';
        dbSignature?: string;
        dbSignatureError?: string;
    };
    valueType?: 'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'event' | 'array' | 'action' | 'element' | 'query' | 'dbconn';
    connections?: Connection[];
}

const MEMORY_NODE_TYPES = new Set<CanvasElement['type']>([
    'memory-read-number', 'memory-read-string', 'memory-read-boolean',
    'memory-write-number', 'memory-write-string', 'memory-write-boolean',
    'memory-has', 'memory-delete', 'memory-increment', 'memory-array-append', 'memory-array-remove', 'memory-array-read',
]);
const isMemoryNodeType = (type: CanvasElement['type']): boolean => MEMORY_NODE_TYPES.has(type);

interface Connection {
    id: string;
    fromId: string;
    fromOutput: string;
    toId: string;
    toInput: string;
    operation?: '+' | '-' | '*' | '/' | '**' | '%' | '===' | '!==' | '>' | '<' | '>=' | '<=';
    valueType?: 'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'event' | 'array' | 'action' | 'element' | 'query' | 'dbconn';
    connectionType?: 'normal' | 'case'; // New type for case connections
}

interface CalcFlowSegment {
    key: string;
    d: string;
    step: number;
    badgeX: number;
    badgeY: number;
    ghost?: boolean;
}

interface DetectedElement {
    id: string;
    type: 'slider' | 'input-number' | 'input-string' | 'checkbox' | 'radio' | 'select' | 'button-group' | 'image' | 'array-list' | 'chart' | 'custom-element' | 'trigger';
    name: string;
    outputs?: { name: string; type: 'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'array' }[];
}

interface SavedState {
    elements: CanvasElement[];
    connections: Connection[];
    formula: string;
    // Per-event formulas for the calculator/formula block; always {} for a
    // logic-mode graph but persisted for round-trip fidelity.
    eventFormulas?: Record<string, string>;
    customNodeUi?: CustomNodeUiState | null;
    groups?: GraphGroupLike[];
    updatedAt?: number;
    // MAIN metadata (format 2+). Metadata only: never used to decide whether
    // two graphs differ -- see graphStore.semanticEqual.
    formatVersion?: number;
    revision?: number;
    publishedAt?: number;
    contentHash?: string;
}

interface GraphTemplateItem {
    id: string;
    name: string;
    state: SavedState | null;
    updatedAt: number;
}

interface GraphEditorRuntimeWindow extends Window {
    nodelogicGraphBuilderBaseTreeData?: TreeItem[];
    nodelogicGraphBuilderConfig?: {
        enableTemplates?: boolean;
        enableCustomNodes?: boolean;
        treeData?: TreeItem[];
        extraTreeData?: TreeItem[];
        customNodes?: Array<Record<string, unknown>>;
    };
}

if (typeof window !== 'undefined') {
    const runtimeWindow = window as GraphEditorRuntimeWindow;
    if (!Array.isArray(runtimeWindow.nodelogicGraphBuilderBaseTreeData) || runtimeWindow.nodelogicGraphBuilderBaseTreeData.length === 0) {
        runtimeWindow.nodelogicGraphBuilderBaseTreeData = TREE_DATA as TreeItem[];
    }
}

const cloneTreeData = (items: TreeItem[]): TreeItem[] => {
    try {
        return JSON.parse(JSON.stringify(Array.isArray(items) ? items : []));
    } catch {
        return Array.isArray(items)
            ? items.map((item) => ({
                  ...item,
                  children: Array.isArray(item.children) ? cloneTreeData(item.children as TreeItem[]) : []
              }))
            : [];
    }
};

const mergeTreeData = (baseItems: TreeItem[] = [], extraItems: TreeItem[] = []): TreeItem[] => {
    const base = cloneTreeData(baseItems);
    const extra = cloneTreeData(extraItems);
    const extraById = new Map(extra.map((item) => [item.id, item]));
    const merged = base.map((baseItem) => {
        const extraItem = extraById.get(baseItem.id);
        if (!extraItem) {
            return {
                ...baseItem,
                children: Array.isArray(baseItem.children) ? mergeTreeData(baseItem.children as TreeItem[], []) : []
            };
        }

        return {
            ...extraItem,
            ...baseItem,
            children: mergeTreeData(
                Array.isArray(baseItem.children) ? (baseItem.children as TreeItem[]) : [],
                Array.isArray(extraItem.children) ? (extraItem.children as TreeItem[]) : []
            )
        };
    });

    extra.forEach((extraItem) => {
        if (!base.some((baseItem) => baseItem.id === extraItem.id)) {
            merged.push(extraItem);
        }
    });

    return merged;
};

const normalizeDetectedOutputType = (
    value: unknown,
    fallback: NonNullable<DetectedElement['outputs']>[number]['type'] = 'string'
): NonNullable<DetectedElement['outputs']>[number]['type'] => {
    const normalized = String(value ?? '').trim().toLowerCase();
    switch (normalized) {
        case 'number':
        case 'string':
        case 'boolean':
        case 'case':
        case 'color':
        case 'zip':
        case 'array':
            return normalized;
        default:
            return fallback;
    }
};

const escapeRegExp = (value: unknown): string => String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const detectElementOutputsFromCustomUi = (customNodeUi: unknown): NonNullable<DetectedElement['outputs']> => {
    const normalizedUi = normalizeCustomNodeUiState(customNodeUi);
    return (Array.isArray(normalizedUi?.sharedVariables) ? normalizedUi.sharedVariables : [])
        .map((item) => ({
            name: String(item?.label || item?.path || item?.id || '').trim(),
            type: normalizeDetectedOutputType(item?.type, 'string'),
        }))
        .filter((item) => item.name.length > 0);
};

const detectElementFromBlock = (block: any): DetectedElement | null => {
    if (!block || typeof block !== 'object') {
        return null;
    }

    const blockName = String(block.name || '').trim().toLowerCase();
    const attrs = block.attributes || {};
    const readId = (...values: unknown[]): string => {
        for (const value of values) {
            const candidate = String(value ?? '').trim();
            if (candidate.length > 0) {
                return candidate;
            }
        }
        return '';
    };

    const outputsForValue = (type: NonNullable<DetectedElement['outputs']>[number]['type']): NonNullable<DetectedElement['outputs']> => [
        { name: 'value', type },
    ];

    switch (blockName) {
        case 'custom/element-seekbar':
            return {
                id: readId(attrs.sliderId),
                type: 'slider',
                name: String(attrs.title || 'Seekbar'),
                outputs: outputsForValue('number'),
            };
        case 'custom/element-number':
            return {
                id: readId(attrs.sliderId),
                type: 'input-number',
                name: String(attrs.title || 'Number Input'),
                outputs: outputsForValue('number'),
            };
        case 'custom/element-text':
            return {
                id: readId(attrs.sliderId),
                type: 'input-string',
                name: String(attrs.title || 'Text Input'),
                outputs: outputsForValue('string'),
            };
        case 'custom/element-radio':
            return {
                id: readId(attrs.sliderId),
                type: 'radio',
                name: String(attrs.title || 'Radio Group'),
                outputs: outputsForValue('string'),
            };
        case 'custom/element-select':
            return {
                id: readId(attrs.sliderId),
                type: 'select',
                name: String(attrs.title || 'Select'),
                outputs: outputsForValue('string'),
            };
        case 'custom/element-checkbox':
            return {
                id: readId(attrs.sliderId),
                type: 'checkbox',
                name: String(attrs.title || 'Checkbox'),
                outputs: outputsForValue('boolean'),
            };
        case 'custom/element-label':
            return {
                id: readId(attrs.sliderId),
                type: 'input-string',
                name: String(attrs.nodelogicLabel || attrs.title || 'Label'),
                outputs: outputsForValue('string'),
            };
        case 'custom/button-group':
            return {
                id: readId(attrs.groupId),
                type: 'button-group',
                name: String(attrs.title || 'Button Group'),
                outputs: outputsForValue('string'),
            };
        case 'custom/nodelogic-image':
        case 'nodelogic/image':
            return {
                id: readId(attrs.imageId),
                type: 'image',
                name: String(attrs.title || 'Image'),
                outputs: outputsForValue('string'),
            };
        case 'custom/nodelogic-array-list':
        case 'nodelogic/array-list':
            return {
                id: readId(attrs.listId),
                type: 'array-list',
                name: String(attrs.title || 'Array List'),
                outputs: outputsForValue('array'),
            };
        case 'custom/nodelogic-trigger-group': {
            // Each item in the trigger group is a separate detectable element (event-only, no value output)
            // We return null here — individual items are collected in collectDetectedElementsFromBlocks
            return null;
        }
        case 'nodelogic/chart':
            return {
                id: readId(attrs.chartId),
                type: 'chart',
                name: String(attrs.title || 'Chart'),
                outputs: outputsForValue('array'),
            };
        case 'nodelogic/custom-element': {
            const customOutputs = detectElementOutputsFromCustomUi(attrs.customNodeUi);
            return {
                id: readId(attrs.elementId),
                type: 'custom-element',
                name: String(attrs.title || attrs.customNodeName || 'Custom Element'),
                outputs: customOutputs.length > 0 ? customOutputs : outputsForValue('zip'),
            };
        }
        default:
            return null;
    }
};

/**
 * Elementor document -> block-like objects ({ name, attributes, innerBlocks })
 * for the NodeLogic element widgets listed in `widgetMap`
 * (window.nodelogicElementorElements: widget name -> { block, idKey }).
 * An empty ID setting falls back to `nodelogic_<elementor id>`, exactly like
 * the widget's PHP render (nodelogic_elementor_fallback_id).
 */
const collectElementorElementBlocks = (elementorApi: any, widgetMap: Record<string, { block?: string; idKey?: string }>): any[] => {
    const toPlain = (value: any): any => {
        try {
            const raw = value && typeof value.toJSON === 'function' ? value.toJSON() : value;
            return JSON.parse(JSON.stringify(raw ?? {}));
        } catch {
            return {};
        }
    };
    const blocks: any[] = [];
    const visit = (id: string, widgetType: string, settings: any) => {
        const config = widgetMap[widgetType];
        if (!config || !config.block) return;
        const idKey = String(config.idKey || 'sliderId');
        const attributes = { ...(settings && typeof settings === 'object' ? settings : {}) };
        const fallbackId = `nodelogic_${String(id || '').toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;
        if (!String(attributes[idKey] || '').trim()) {
            attributes[idKey] = fallbackId;
        }
        // Same as the PHP render: repeater items with an empty id (Trigger
        // Group items, Button Group buttons) get `<fallback>_<n>`.
        Object.keys(attributes).forEach((key) => {
            const value = attributes[key];
            if (!Array.isArray(value)) return;
            attributes[key] = value.map((item: any, index: number) => (
                item && typeof item === 'object' && 'id' in item && !String(item.id || '').trim()
                    ? { ...item, id: `${fallbackId}_${index + 1}` }
                    : item
            ));
        });
        blocks.push({ name: config.block, attributes, innerBlocks: [] });
    };
    const walkContainers = (containers: any[]) => {
        (Array.isArray(containers) ? containers : []).forEach((container) => {
            const model = container?.model;
            const widgetType = String(model?.get?.('widgetType') || '');
            if (widgetType) {
                visit(String(container?.id || model?.get?.('id') || ''), widgetType, toPlain(container?.settings || model?.get?.('settings')));
            }
            walkContainers(container?.children || []);
        });
    };
    const walkModels = (models: any[]) => {
        (Array.isArray(models) ? models : []).forEach((model) => {
            const widgetType = String(model?.get?.('widgetType') || '');
            if (widgetType) {
                visit(String(model?.get?.('id') || model?.id || ''), widgetType, toPlain(model?.get?.('settings')));
            }
            const children = model?.get?.('elements');
            walkModels(children?.models || (Array.isArray(children) ? children : []));
        });
    };
    try {
        const container = elementorApi?.documents?.getCurrent?.()?.container;
        if (container && Array.isArray(container.children)) {
            walkContainers(container.children);
        } else if (elementorApi?.elements?.models) {
            walkModels(elementorApi.elements.models);
        }
    } catch {
        return blocks;
    }
    return blocks;
};

const collectDetectedElementsFromBlocks = (blocks: any[]): DetectedElement[] => {
    const results: DetectedElement[] = [];
    const seen = new Set<string>();

    const walk = (items: any[]): void => {
        items.forEach((block) => {
            const blockName = String(block?.name || '').trim().toLowerCase();

            // Trigger Group: each item with an id is a separate detectable trigger element
            if (blockName === 'custom/nodelogic-trigger-group') {
                const attrs = block?.attributes || {};
                const triggerItems = Array.isArray(attrs.items) ? attrs.items : [];
                triggerItems.forEach((item: any) => {
                    const itemId = String(item?.id || '').trim();
                    if (itemId && !seen.has(itemId)) {
                        seen.add(itemId);
                        results.push({
                            id: itemId,
                            type: 'trigger',
                            name: String(item?.label || itemId),
                            outputs: [], // triggers emit events, not values
                        });
                    }
                });
                return;
            }

            const detected = detectElementFromBlock(block);
            if (detected && detected.id && !seen.has(detected.id)) {
                seen.add(detected.id);
                results.push(detected);
            }

            if (Array.isArray(block?.innerBlocks) && block.innerBlocks.length > 0) {
                walk(block.innerBlocks);
            }
        });
    };

    walk(Array.isArray(blocks) ? blocks : []);
    return results;
};


// TreeNode component - stable, outside GraphEditor to prevent re-creation
const TreeNode: React.FC<{
    item: TreeItem;
    expandedFolders: Set<string>;
    onToggleFolder: (itemId: string) => void;
    onStartDrag: (e: React.MouseEvent, item: TreeItem) => void;
    isLockedNode: (item: TreeItem) => boolean;
    onLockedNodeClick: (item: TreeItem) => void;
}> = React.memo(({ item, expandedFolders, onToggleFolder, onStartDrag, isLockedNode, onLockedNodeClick }) => {
    const isExpanded = expandedFolders.has(item.id);
    const isDraggable = item.type !== 'folder';
    const isLocked = isDraggable && isLockedNode(item);
    const hasChildren = Array.isArray(item.children) && item.children.length > 0;

    return (
        <div className="tree-node">
            <div
                className="tree-item"
                data-draggable={isDraggable}
                data-locked={isLocked}
                data-item-id={item.id}
                onMouseDown={(e) => {
                    if (isDraggable) {
                        if (isLocked) {
                            e.preventDefault();
                            onLockedNodeClick(item);
                            return;
                        }
                        onStartDrag(e, item);
                    }
                }}
                onClick={(e) => {
                    if (isLocked) {
                        e.stopPropagation();
                        onLockedNodeClick(item);
                        return;
                    }
                    if (hasChildren) {
                        e.stopPropagation();
                        onToggleFolder(item.id);
                    }
                }}
            >
                {hasChildren && (
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            onToggleFolder(item.id);
                        }}
                        style={{
                            pointerEvents: 'auto',
                            fontSize: '32px',
                            width: '16px',
                            height: '16px',
                            minWidth: '16px',
                            minHeight: '16px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            lineHeight: 1,
                            padding: 0,
                        }}
                    >
                        {isExpanded ? '\u25BE' : '\u25B8'}
                    </button>
                )}
                {item.type === 'folder' ? '\u{1F4C1}' : '\u{1F527}'} {item.name}{isLocked ? ' (Locked)' : ''}
            </div>
            {isExpanded && hasChildren && (
                <div className="tree-children">
                    {item.children.map((child) => (
                        <TreeNode
                            key={child.id}
                            item={child}
                            expandedFolders={expandedFolders}
                            onToggleFolder={onToggleFolder}
                            onStartDrag={onStartDrag}
                            isLockedNode={isLockedNode}
                            onLockedNodeClick={onLockedNodeClick}
                        />
                    ))}
                </div>
            )}
        </div>
    );
});

// Recorded in WORK / recovery / export metadata (diagnostics only).
const PERSISTENCE_APP_VERSION = 'nodelogic-editor/2';

type ReplaceWorkReason = 'restore-version' | 'restore-backup' | 'import' | 'template' | 'discard' | 'recovery';

type PersistenceDialogState =
    | {
        kind: 'view';
        title: string;
        subtitle: string;
        content: GraphContent;
        exportRef: VersionRef;
        restorable: boolean;
    }
    | {
        kind: 'confirm-replace';
        title: string;
        reason: ReplaceWorkReason;
        label: string;
        content: GraphContent;
        notes: string[];
        confirmLabel: string;
        /** Runs after the working copy was replaced and saved. */
        onDone?: () => void;
    }
    | { kind: 'message'; tone: 'error' | 'info'; title: string; lines: string[] };

interface GraphPublishPayload {
    /** The new MAIN (graphState). */
    state: SavedState;
    /** Previous MAIN versions, newest first, already pruned to historyLimit. */
    history: MainHistoryEntry[];
    historyLimit: number;
}

interface GraphEditorProps {
    editorId: string;
    onFormulaChange?: (formula: string) => void;
    /** MAIN: the graph currently committed to the block / widget. */
    initialState?: SavedState | null;
    /** MAIN history stored by the host next to graphState (newest first). */
    initialHistory?: unknown;
    /** How many previous MAIN versions to keep (0-10). */
    historyLimit?: number;
    /**
     * Publish WORK -> MAIN. The host must apply state + history in ONE update
     * (so a failure can never leave a new MAIN with a stale history or the
     * reverse). Return false if it could not be applied.
     */
    onPublish?: (payload: GraphPublishPayload) => boolean | void;
    /** Compile the current working graph into the server-side runtime artifact. */
    onCompile?: (payload: GraphPublishPayload) => boolean | Promise<boolean>;
    initialCompileStatus?: 'not-compiled' | 'compiled';
    /**
     * Asks the host whether the saved graph is already compiled on the
     * server (e.g. compiled when the page was saved, which cannot update the
     * block's compiledGraphHash). Called once on open when the initial status
     * is 'not-compiled'.
     */
    resolveCompileStatus?: () => Promise<'compiled' | 'not-compiled' | null> | 'compiled' | 'not-compiled' | null;
    onHistoryLimitChange?: (limit: number) => void;
    /** Legacy publish callback (state only, no history). */
    onStateChange?: (state: SavedState) => void;
    /** WORK differs from MAIN (unpublished changes). */
    onUnsavedChange?: (hasUnsaved: boolean) => void;
    /** Close the host modal/overlay. Rendered in the graph toolbar. */
    onRequestClose?: () => void;
    forceInitialState?: boolean;
    templateMode?: boolean;
    customNodeMode?: boolean;
    showTemplateTools?: boolean;
    editingNodeId?: string;
    liveStateSync?: boolean;
    mainElementType?: 'range' | 'seekbar' | 'number' | 'checkbox' | 'info' | 'template' | 'logic';
    // Which page builder mounted the editor. Elementor passes 'elementor':
    // the editor must not guess from wp.data, because Elementor (or another
    // plugin) can load the core/block-editor store inside the Elementor editor.
    editorHost?: 'gutenberg' | 'elementor';
}

const INPUT_MAIN_TYPES = new Set<GraphEditorProps['mainElementType']>([
    'range',
    'seekbar',
    'number',
    'checkbox',
    'template',
]);

const GRADIENT_MIN_COLORS = 2;
const GRADIENT_MAX_COLORS = 8;
const GRADIENT_DEFAULT_COLORS = ['#ef4444', '#facc15', '#22c55e'];

const PIN_TYPE_COLORS: Record<string, string> = {
    number: '#2196f3',
    string: '#4caf50',
    boolean: '#e100ff',
    case: '#ff5100',
    color: '#00c7be',
    zip: '#f59e0b',
    css: '#a855f7',
    'css-unit': '#7c3aed',
    action: '#a855f7',
    array: '#10b981',
    event: '#dc2626',
    element: '#38bdf8',
    'chart-data': '#f59e0b',
    query: '#eab308',
    dbconn: '#f97316',
};

// PRO Database nodes: filter operators (values mirror the server's
// calcgraph_db_operators()) and the column-checklist geometry shared by the
// config UI and its height formula.
const DB_OPERATOR_OPTIONS: Array<[string, string]> = [
    ['eq', '='],
    ['neq', '!='],
    ['gt', '>'],
    ['gte', '>='],
    ['lt', '<'],
    ['lte', '<='],
    ['contains', 'contains'],
    ['starts', 'starts with'],
    ['ends', 'ends with'],
    ['empty', 'is empty'],
    ['notempty', 'is not empty'],
    ['in', 'in list (a,b,c)'],
];
// Math Function node choices (the runtime allow-lists exactly these Math members).
const MATH_FUNCTION_NAMES: ReadonlySet<string> = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sqrt', 'abs', 'log', 'exp', 'floor', 'ceil', 'round']);
// Nodes whose job is a side effect (not a value): always compiled as their
// own formula root, whether or not anything reads their Status output.
const SIDE_EFFECT_NODE_TYPES: ReadonlySet<string> = new Set(['send-email', 'db-insert', 'db-update', 'db-delete', 'set-parent', 'clone-element', 'debug-console-log', 'debug-console-warn', 'debug-message-log', 'debug-message-warn']);
// Free DOM nodes (create / move / copy / find elements). They use the special
// (labels | config | outputs) layout with renderDomNodeControls.
const DOM_NODE_TYPES: ReadonlySet<string> = new Set(['raw-html', 'set-parent', 'clone-element', 'elements-by-class', 'find-child']);
// Debug folder: show whatever reaches them in the console / a closable message.
const DEBUG_NODE_TYPES: ReadonlySet<string> = new Set(['debug-console-log', 'debug-console-warn', 'debug-message-log', 'debug-message-warn']);
const DEBUG_KIND_BY_TYPE: Record<string, string> = {
    'debug-console-log': 'log',
    'debug-console-warn': 'warn',
    'debug-message-log': 'message',
    'debug-message-warn': 'message-warn',
};
// Nodes drawn with the special layout + renderDomNodeControls.
const PANEL_NODE_TYPES: ReadonlySet<string> = new Set([...DOM_NODE_TYPES, ...DEBUG_NODE_TYPES]);
const RAW_HTML_BUTTON_H = 26;
const DB_CHECK_ROW_H = 20;
const DB_CHECKLIST_MAX_H = 120;
const DB_SMALL_BUTTON_H = 24;
const dbSmallButtonStyle: React.CSSProperties = { height: `${DB_SMALL_BUTTON_H}px`, padding: '0 8px', fontSize: '11px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(15,23,42,0.6)', color: '#e2e8f0', cursor: 'pointer' };
// information_schema DATA_TYPE values the server casts to JSON numbers.
const DB_NUMERIC_COLUMN_TYPES = new Set(['tinyint', 'smallint', 'mediumint', 'int', 'integer', 'bigint', 'decimal', 'numeric', 'float', 'double', 'real', 'year']);

const outputPropertyNames = ['value', 'background', 'color', 'disabled', 'custom-css'];
const outputInputLabels = ['Value', 'Background', 'Color', 'Disabled', 'CSS'];

const getConnectionLookupKey = (toId: string, toInput: string): string => `${toId}:${toInput}`;

const buildPinStyle = (types: string[]): PinStyle => {
    if (!types.length) return {};

    const step = 100 / types.length;
    const extended = [...types, types[0]];
    const gradient = `conic-gradient(${extended
        .map((type, index) => `${PIN_TYPE_COLORS[type] || '#000'} ${index * step}%`)
        .join(', ')})`;

    return {
        '--pin-gradient': gradient
    };
};

const getPinStyleByTypes = (types: string[]): PinStyle => buildPinStyle(types);

// Shared label for a node config control, matching the existing sidebar
// field-label style (e.g. "Variable Key", "Default Value"). Use this instead
// of a placeholder for any control whose purpose isn't obvious from context —
// placeholders disappear once a field has a non-empty default value, which is
// how several controls (API timeout, number-to-base pad width, css-join
// count) ended up effectively unlabeled.
const ConfigFieldLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>{children}</div>
);

const GraphEditor: React.FC<GraphEditorProps> = ({
    editorId,
    onFormulaChange,
    initialState = null,
    initialHistory = null,
    historyLimit: historyLimitProp,
    onPublish,
    onCompile,
    initialCompileStatus = 'not-compiled',
    resolveCompileStatus,
    onHistoryLimitChange,
    onStateChange,
    onUnsavedChange,
    onRequestClose,
    forceInitialState = false,
    templateMode = false,
    customNodeMode = false,
    showTemplateTools = false,
    editingNodeId = '',
    liveStateSync = true,
    mainElementType = 'info',
    editorHost,
}) => {
    // Pre-v2 storage keys: read once (as legacy recovery candidates), never written.
    const SAVE_KEY = `formulaEditor.save.${editorId}`;
    const AUTOSAVE_KEY = `formulaEditor.autosave.${editorId}`;
    // MAIN / WORK / RECOVERY persistence is for the page graph editors only;
    // the template / custom-node editors keep their host-managed state.
    const persistenceEnabled = !templateMode && !customNodeMode;

    const [isStateLoaded, setIsStateLoaded] = useState(false);
    const [workStatus, setWorkStatus] = useState<{ state: 'clean' | 'dirty' | 'error' | 'conflict'; message: string; savedAt: number }>({ state: 'clean', message: '', savedAt: 0 });
    const [mainInfo, setMainInfo] = useState<{ revision: number; publishedAt: number }>({ revision: 0, publishedAt: 0 });
    const [historyEntries, setHistoryEntries] = useState<MainHistoryEntry[]>([]);
    const [historyLimit, setHistoryLimitState] = useState<number>(() => clampHistoryLimit(historyLimitProp ?? HISTORY_LIMIT_DEFAULT));
    const [backupEntries, setBackupEntries] = useState<BackupEntry[]>([]);
    const [startupConflict, setStartupConflict] = useState<{ decision: StartupDecision; work: StoredGraphRecord; diff: GraphDiff } | null>(null);
    const [recoveryQueue, setRecoveryQueue] = useState<RecoveryDecision[]>([]);
    const [persistenceDialog, setPersistenceDialog] = useState<PersistenceDialogState | null>(null);
    const [undoRedoVersion, setUndoRedoVersion] = useState(0);
    const [runtimeConfigState, setRuntimeConfigState] = useState<NonNullable<GraphEditorRuntimeWindow['nodelogicGraphBuilderConfig']>>({});

    const [unsavedChanges, setUnsavedChanges] = useState(false);
    const [compileStatus, setCompileStatus] = useState<'not-compiled' | 'new' | 'compiled' | 'error'>(initialCompileStatus);
    // The block attribute only knows about compiles done from this editor;
    // the server may have compiled the saved graph when the page was saved.
    useEffect(() => {
        if (initialCompileStatus === 'compiled' || typeof resolveCompileStatus !== 'function') return undefined;
        let alive = true;
        Promise.resolve()
            .then(() => resolveCompileStatus())
            .then((status) => {
                if (alive && status === 'compiled') {
                    setCompileStatus((previous) => (previous === 'not-compiled' ? 'compiled' : previous));
                }
            })
            .catch(() => {});
        return () => { alive = false; };
    }, []);
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [groupPanelOpen, setGroupPanelOpen] = useState(false);
    const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
    const [selectionTool, setSelectionTool] = useState<'box' | 'lasso' | 'group' | null>(null);
    const [selectionGesture, setSelectionGesture] = useState<{ type: 'box' | 'lasso'; points: Array<{ x: number; y: number }> } | null>(null);
    const [sidebarSearch, setSidebarSearch] = useState('');
    const [zoom, setZoom] = useState(1);
    const [offsetX, setOffsetX] = useState(0);
    const [offsetY, setOffsetY] = useState(0);
    useEffect(() => {
        const syncRuntimeConfig = () => {
            if (typeof window === 'undefined') {
                return;
            }
            const nextConfig = (window as GraphEditorRuntimeWindow).nodelogicGraphBuilderConfig || {};
            const proConfig = (window as GraphEditorRuntimeWindow & {
                calcgraphProEditorConfig?: Record<string, unknown>;
            }).calcgraphProEditorConfig || {};
            const nextTreeData = Array.isArray((nextConfig as any).treeData) ? (nextConfig as any).treeData : [];
            const nextExtraTreeData = Array.isArray((nextConfig as any).extraTreeData) ? (nextConfig as any).extraTreeData : [];
            const proTreeData = Array.isArray((proConfig as any).treeData) ? (proConfig as any).treeData : [];
            const proExtraTreeData = Array.isArray((proConfig as any).extraTreeData) ? (proConfig as any).extraTreeData : [];
            const nextCustomNodes = Array.isArray((nextConfig as any).customNodes) && (nextConfig as any).customNodes.length > 0
                ? (nextConfig as any).customNodes
                : (Array.isArray((proConfig as any).customNodes) ? (proConfig as any).customNodes : []);
            const mergedTreeData = mergeTreeData(nextTreeData, nextExtraTreeData);
            const mergedProTreeData = mergeTreeData(proTreeData, proExtraTreeData);
            setRuntimeConfigState({
                ...nextConfig,
                ...(mergedTreeData.length > 0 ? { treeData: mergedTreeData } : {}),
                ...((mergedTreeData.length === 0 && mergedProTreeData.length > 0) ? { treeData: mergedProTreeData } : {}),
                ...(Array.isArray(nextCustomNodes) ? { customNodes: nextCustomNodes } : {}),
                ...(typeof (proConfig as any).hasAccess === 'boolean' && (proConfig as any).hasAccess
                    ? {
                        enableCustomNodes: Boolean((nextConfig as any).enableCustomNodes || (proConfig as any).enableCustomNodes),
                        enableTemplates: Boolean((nextConfig as any).enableTemplates || (proConfig as any).enableTemplates),
                    }
                    : {}),
            });
        };

        syncRuntimeConfig();

        if (typeof window === 'undefined') {
            return;
        }

        const handleRuntimeConfigUpdate = () => syncRuntimeConfig();
        window.addEventListener('nodelogic-graph-builder-config-updated', handleRuntimeConfigUpdate as EventListener);
        return () => {
            window.removeEventListener('nodelogic-graph-builder-config-updated', handleRuntimeConfigUpdate as EventListener);
        };
    }, []);

    useEffect(() => {
        const canvasEl = canvasRef.current;
        if (!canvasEl) {
            return;
        }

        const onWheel = (event: WheelEvent) => handleWheel(event);
        canvasEl.addEventListener('wheel', onWheel, { passive: false });

        return () => {
            canvasEl.removeEventListener('wheel', onWheel);
        };
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        const wpAny = (window as any).wp;
        const dataApi = wpAny?.data;
        const selectStore = editorHost === 'elementor' ? null : dataApi?.select?.('core/block-editor');
        if (!selectStore?.getBlocks || !dataApi?.subscribe) {
            // Elementor: the NodeLogic element widgets (elementor-elements.php)
            // are read from the Elementor document and mapped to the blocks
            // they render, so the element list matches the Gutenberg editor.
            const elementorAny = (window as any).elementor;
            const widgetMap = (window as any).nodelogicElementorElements;
            if (!elementorAny || !widgetMap || typeof widgetMap !== 'object') {
                return;
            }
            const syncElementorElements = () => {
                const blocks = collectElementorElementBlocks(elementorAny, widgetMap);
                const nextDetectedElements = collectDetectedElementsFromBlocks(blocks);
                const nextSignature = nextDetectedElements
                    .map((item) => `${item.id}:${item.type}:${item.name}`)
                    .join('|');
                if (nextSignature !== detectedElementsSignatureRef.current) {
                    detectedElementsSignatureRef.current = nextSignature;
                    setDetectedElements(nextDetectedElements);
                }
            };
            syncElementorElements();
            // Elementor has no single change subscription across versions;
            // a cheap poll while the logic editor is open keeps the list fresh.
            const timer = window.setInterval(syncElementorElements, 1500);
            return () => window.clearInterval(timer);
        }

        const syncDetectedElements = () => {
            const nextDetectedElements = collectDetectedElementsFromBlocks(selectStore.getBlocks());
            const nextSignature = nextDetectedElements
                .map((item) => `${item.id}:${item.type}:${item.name}:${(item.outputs || []).map((output) => `${output.name}:${output.type}`).join(',')}`)
                .join('|');
            if (nextSignature !== detectedElementsSignatureRef.current) {
                detectedElementsSignatureRef.current = nextSignature;
                setDetectedElements(nextDetectedElements);
            }
        };

        syncDetectedElements();
        const unsubscribe = dataApi.subscribe(syncDetectedElements);

        return () => {
            if (typeof unsubscribe === 'function') {
                unsubscribe();
            }
        };
    }, []);

    const runtimeConfig = runtimeConfigState || {};
    const templateToolsEnabled = Boolean(showTemplateTools && Boolean(runtimeConfig.enableTemplates));
    // Logic graphs use explicit Output nodes. The legacy main block remains only
    // for template and custom-node editors where it still represents their root.
    const shouldRenderMainBlock = customNodeMode || templateMode;
    const configuredCustomNodes = React.useMemo(
        () => (Array.isArray((runtimeConfig as any).customNodes) ? (runtimeConfig as any).customNodes : []),
        [runtimeConfigState]
    );
    const customNodeLibraryEnabled = Boolean(customNodeMode || runtimeConfig.enableCustomNodes || configuredCustomNodes.length > 0);
    const getCustomNodeRecordById = React.useCallback(
        (customNodeId?: string) => {
            const id = String(customNodeId || '').trim();
            if (!id) return null;
            return configuredCustomNodes.find((node: any) => String(node?.id || '').trim() === id) || null;
        },
        [configuredCustomNodes]
    );
    const getCustomNodeUiFieldSchema = React.useCallback((customNodeId?: string): ArrayItemSchemaField[] => {
        const record = getCustomNodeRecordById(customNodeId);
        const customUi = normalizeCustomNodeUiState(record?.state?.customNodeUi || record?.customNodeUi || null);
        const sharedVariables = Array.isArray(customUi?.sharedVariables) ? customUi.sharedVariables : [];
        return sharedVariables
            .map((item, index) => {
                const fieldLabel = String(item?.label || item?.path || item?.id || '').trim();
                if (!fieldLabel) {
                    return null;
                }
                return normalizeArraySchemaItem(
                    {
                        id: String(item?.id || '').trim() || `field-${index + 1}`,
                        label: fieldLabel,
                        type: item?.type === 'number' || item?.type === 'string' || item?.type === 'boolean' || item?.type === 'color' || item?.type === 'zip' || item?.type === 'case' ? item.type : 'string',
                        sourceNodeId: String(item?.sourceNodeId || '').trim() || undefined,
                        sourcePin: String(item?.path || '').trim() || undefined,
                    },
                    index,
                    fieldLabel
                );
            })
            .filter(Boolean) as ArrayItemSchemaField[];
    }, [getCustomNodeRecordById]);
    const getCustomNodeInputSchema = React.useCallback((customNodeId?: string): ArrayItemSchemaField[] => {
        const record = getCustomNodeRecordById(customNodeId);
        const inputSchema = Array.isArray(record?.inputSchema) ? record.inputSchema : [];
        return inputSchema
            .map((entry: any, index: number) => normalizeArraySchemaItem(
                entry,
                index,
                String(entry?.label || entry?.id || `Input ${index + 1}`)
            ))
            .filter(Boolean) as ArrayItemSchemaField[];
    }, [getCustomNodeRecordById]);
    const getCustomNodeOutputSchema = React.useCallback((customNodeId?: string): ArrayItemSchemaField[] => {
        const record = getCustomNodeRecordById(customNodeId);
        const explicitOutputSchema = Array.isArray(record?.outputSchema) ? record.outputSchema : [];
        if (explicitOutputSchema.length > 0) {
            return explicitOutputSchema
                .map((entry: any, index: number) => normalizeArraySchemaItem(
                    entry,
                    index,
                    String(entry?.label || entry?.id || `Output ${index + 1}`)
                ))
                .filter(Boolean) as ArrayItemSchemaField[];
        }
        return getCustomNodeUiFieldSchema(customNodeId);
    }, [getCustomNodeRecordById, getCustomNodeUiFieldSchema]);
    const getApiListMapperSchema = React.useCallback((element: CanvasElement): ArrayItemSchemaField[] => {
        const rawItemType = String(element.data?.apiListItemType || 'string').trim().toLowerCase();
        const itemType = rawItemType === 'case'
            ? 'zip'
            : rawItemType;

        if (itemType === 'zip') {
            const customNodeFields = getCustomNodeInputSchema(element.data?.apiListCustomNodeId);
            if (customNodeFields.length > 0) {
                return customNodeFields;
            }
            const storedMappings = Array.isArray(element.data?.apiListFieldMappings)
                ? element.data.apiListFieldMappings
                : [];
            return storedMappings
                .map((mapping, index) => normalizeArraySchemaItem(
                    {
                        id: String(mapping?.fieldId || '').trim() || `field-${index + 1}`,
                        label: String(mapping?.fieldId || '').trim() || `Field ${index + 1}`,
                        type: 'string',
                        sourceNodeId: element.id,
                        sourcePin: String(mapping?.path || '').trim() || undefined,
                    },
                    index,
                    String(mapping?.fieldId || '').trim() || `Field ${index + 1}`
                ))
                .filter(Boolean) as ArrayItemSchemaField[];
        }

        if (itemType === 'chart-data') {
            const labelField = String(element.data?.apiListLabelField || 'label').trim() || 'label';
            const valueField = String(element.data?.apiListValueField || 'value').trim() || 'value';
            return [
                normalizeArraySchemaItem(
                    {
                        id: labelField,
                        label: labelField,
                        type: 'string',
                        sourceNodeId: element.id,
                        sourcePin: labelField,
                    },
                    0,
                    labelField
                ),
                normalizeArraySchemaItem(
                    {
                        id: valueField,
                        label: valueField,
                        type: 'number',
                        sourceNodeId: element.id,
                        sourcePin: valueField,
                    },
                    1,
                    valueField
                ),
            ].filter(Boolean) as ArrayItemSchemaField[];
        }

        const valueField = String(element.data?.apiListValueField || '').trim() || 'value';
        return [
            normalizeArraySchemaItem(
                {
                    id: valueField,
                    label: valueField,
                    type: itemType as ArrayItemType,
                    sourceNodeId: element.id,
                    sourcePin: valueField,
                },
                0,
                valueField
            ),
        ];
    }, [getCustomNodeUiFieldSchema, getCustomNodeInputSchema]);
    const sidebarTreeData = React.useMemo(() => {
        const runtimeWindow = typeof window !== 'undefined' ? (window as GraphEditorRuntimeWindow) : undefined;
        const baseTreeData = Array.isArray(runtimeWindow?.nodelogicGraphBuilderBaseTreeData) && runtimeWindow.nodelogicGraphBuilderBaseTreeData.length > 0
            ? runtimeWindow.nodelogicGraphBuilderBaseTreeData
            : TREE_DATA;
        const runtimeTreeData = Array.isArray(runtimeConfigState.treeData) && runtimeConfigState.treeData.length > 0
            ? runtimeConfigState.treeData
            : Array.isArray(runtimeConfigState.extraTreeData) && runtimeConfigState.extraTreeData.length > 0
                ? runtimeConfigState.extraTreeData
                : [];
        const mergedTree = mergeTreeData(baseTreeData as TreeItem[], runtimeTreeData as TreeItem[]);
        const customNodeFolderChildren: TreeItem[] = configuredCustomNodes
            .map((node: any) => {
                const nodeId = String(node?.id || '').trim();
                if (!nodeId) {
                    return null;
                }
                return {
                    id: `custom-node-${nodeId}`,
                    name: String(node?.name || nodeId || 'Custom Node').trim() || 'Custom Node',
                    type: 'custom-node',
                    customNodeId: nodeId,
                } as TreeItem;
            })
            .filter(Boolean) as TreeItem[];
        if (!customNodeLibraryEnabled || customNodeFolderChildren.length === 0) {
            return mergedTree;
        }
        return [
            ...mergedTree,
            {
                id: 'custom-node-folder',
                name: 'Custom Nodes',
                type: 'folder',
                children: customNodeFolderChildren,
            } as TreeItem,
        ];
    }, [configuredCustomNodes, customNodeLibraryEnabled, runtimeConfigState]);

    const visibleSidebarTreeData = React.useMemo(() => {
        const query = sidebarSearch.trim().toLowerCase();
        if (!query) {
            return sidebarTreeData;
        }

        const filterTree = (items: TreeItem[]): TreeItem[] => items
            .map((item) => {
                const matchesName = item.name.toLowerCase().includes(query);
                const filteredChildren = Array.isArray(item.children) ? filterTree(item.children) : [];
                if (matchesName || filteredChildren.length > 0) {
                    return {
                        ...item,
                        children: filteredChildren,
                    };
                }
                return null;
            })
            .filter(Boolean) as TreeItem[];

        return filterTree(sidebarTreeData);
    }, [sidebarSearch, sidebarTreeData]);
    const createDefaultMainBlock = (): CanvasElement => ({
        id: 'main-block',
        name: 'Html Element',
        type: 'main',
        x: 0,
        y: 0,
        data: { formula: '' },
        connections: []
    });
    // Render projection of the working graph. Never call these directly:
    // every mutation goes through setElements / setConnections (user) or
    // setElementsSystem / setConnectionsSystem (derived bookkeeping), defined
    // below next to the undo/redo transaction logic.
    const [elements, setElementsState] = useState<CanvasElement[]>(() => (
        shouldRenderMainBlock ? [createDefaultMainBlock()] : []
    ));
    const [selected, setSelected] = useState<string | null>(shouldRenderMainBlock ? 'main-block' : null);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(shouldRenderMainBlock ? ['main-block'] : []));
    const selectedIdsRef = useRef<Set<string>>(new Set(shouldRenderMainBlock ? ['main-block'] : []));
    const [draggedItem, setDraggedItem] = useState<TreeItem | null>(null);
    const [isPanning, setIsPanning] = useState(false);
    const [isDraggingFromSidebar, setIsDraggingFromSidebar] = useState(false);
    const [isDraggingElement, setIsDraggingElement] = useState(false);
    const [draggedElementId, setDraggedElementId] = useState<string | null>(null);
    const [isClick, setIsClick] = useState(true);
    const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
    const [isConnecting, setIsConnecting] = useState(false);
    const [connectionStart, setConnectionStart] = useState<{elementId: string, type: 'input' | 'output', index: number} | null>(null);
    const [detectedElements, setDetectedElements] = useState<DetectedElement[]>([]);
    // The "-- Element --" dropdown (detectedElements) is populated exclusively
    // from wp.data's core/block-editor store (see the effect below) -- a
    // Gutenberg-only API. In Elementor this store is never present, so that
    // dropdown is permanently empty there and the Manual-ID toggle is a
    // switch with only one working position -- confusing dead UI, not a
    // real choice. Every shared Element-ID control skips straight to manual
    // ID entry (no dropdown, no toggle) outside a real Gutenberg host.
    const isGutenbergHost = editorHost
        ? editorHost === 'gutenberg'
        : (typeof window !== 'undefined'
            && typeof (window as any).wp?.data?.select === 'function'
            && !!(window as any).wp.data.select('core/block-editor')?.getBlocks);
    const [connections, setConnectionsState] = useState<Connection[]>([]);
    const [groups, setGroupsState] = useState<GraphGroupLike[]>([]);
    const [connectionInProgress, setConnectionInProgress] = useState<{
        elementId: string;
        pinType: 'input' | 'output';
        pinIndex: number;
        x: number;
        y: number;
        reconnectingConnection?: Connection | null;
    } | null>(null);
    const [isDraggingCanvasElement, setIsDraggingCanvasElement] = useState(false);
    const [dragPreview, setDragPreview] = useState<{ x: number; y: number; name: string } | null>(null);
    // Predictive delta tracking for smooth pin positions during drag/pan/zoom
    const [dragElementDelta, setDragElementDelta] = useState<{elementId: string; deltaX: number; deltaY: number} | null>(null);
    const [zoomDelta, setZoomDelta] = useState(1);
    const [offsetDelta, setOffsetDelta] = useState({ x: 0, y: 0 });
    const [canvasViewport, setCanvasViewport] = useState({ width: 0, height: 0 });

    const [formula, setFormula] = useState<string>("");
    const [customNodeUi, setCustomNodeUi] = useState<CustomNodeUiState | null>(null);
    const [cssEditorNodeId, setCssEditorNodeId] = useState<string | null>(null);
    // Raw HTML editor modal: the draft is applied on Done / closing, not per
    // keystroke -- half-typed HTML would change the detected structure and
    // drop wires mid-edit.
    const [rawHtmlEditor, setRawHtmlEditor] = useState<{ nodeId: string; draft: string } | null>(null);
    const [templates, setTemplates] = useState<GraphTemplateItem[]>([]);
    const [selectedTemplateId, setSelectedTemplateId] = useState('');
    const [templateInfo, setTemplateInfo] = useState('');
    const [floatingNotice, setFloatingNotice] = useState('');
    const [isTemplateBusy, setIsTemplateBusy] = useState(false);
    const [calcFlowByNode, setCalcFlowByNode] = useState<Record<string, CalcFlowSegment[]>>({});
    // Element Property: live-detected properties per element-property node id.
    // Serializable only (no DOM refs). Populated by an effect from previewResolver.
    const [elementPropertyDetections, setElementPropertyDetections] = useState<Record<string, DetectedElementProperty[]>>({});
    // Bumped when the editor preview DOM mutates, to re-run detection.
    const [previewDomVersion, setPreviewDomVersion] = useState(0);
    // UI-only (never persisted): which custom property lists are expanded.
    const [customPropertyListExpanded, setCustomPropertyListExpanded] = useState<Set<string>>(new Set());
    // UI-only: in-progress "add custom property" text per node id.
    const [customPropertyDraft, setCustomPropertyDraft] = useState<Record<string, string>>({});
    // UI-only type choice used while adding a custom Element Property.
    const [customPropertyDraftType, setCustomPropertyDraftType] = useState<Record<string, DetectedPropertyType>>({});
    // Get Children: live-detected direct children per get-children node id.
    const [elementChildrenDetections, setElementChildrenDetections] = useState<Record<string, DetectedChild[]>>({});
    const [expandedChildClasses, setExpandedChildClasses] = useState<Record<string, boolean>>({});
    const [formFieldDetections, setFormFieldDetections] = useState<Record<string, DetectedFormField[]>>({});
    // PRO Database nodes: admin-only schema (connections -> enabled tables ->
    // columns), loaded lazily once a DB node is on the canvas.
    const [dbConnections, setDbConnections] = useState<DbEditorConnection[] | null>(null);
    const [dbConnectionsError, setDbConnectionsError] = useState('');
    // Send Email "Send test email" diagnostic results, per node.
    const [emailTests, setEmailTests] = useState<Record<string, { sending: boolean; ok?: boolean; text: string }>>({});
    const [dbColumns, setDbColumns] = useState<Record<string, DbColumnInfo[] | 'loading' | 'error'>>({});
    // Usable tables per "connection|database" (DB Table dropdown).
    const [dbTables, setDbTables] = useState<Record<string, string[] | 'loading' | 'error'>>({});
    const dbColumnsRef = useRef<Record<string, DbColumnInfo[] | 'loading' | 'error'>>({});
    dbColumnsRef.current = dbColumns;
    // Declared here, next to their state: node-height math (dbConfigContentHeight)
    // calls them during render, long before the DB effects further down.
    const getDbColumnsFor = (connectionId: string, database: string, table: string): DbColumnInfo[] => {
        const entry = dbColumns[dbColumnsCacheKey(connectionId, database, table)];
        return Array.isArray(entry) ? entry : [];
    };

    const getDbTablesFor = (connectionId: string, database: string): string[] | 'loading' | 'error' => {
        const entry = dbTables[dbTablesCacheKey(connectionId, database)];
        return entry === undefined ? 'loading' : entry;
    };
    // DB Connect "Refresh": re-reads connections, databases, tables and
    // columns from the server, bypassing its schema cache (a database created
    // in the hosting panel a moment ago shows up immediately).
    const dbSchemaRefreshRef = useRef(false);
    const refreshDbSchema = () => {
        dbSchemaRefreshRef.current = true;
        setDbTables({});
        setDbColumns({});
        setDbConnectionsError('');
        setDbConnections(null);
    };

    // The row shape a DB Select returns, in the server's exact key order:
    // chosen base columns (or all readable ones), then each join's columns
    // keyed "table.column" (db-spec.php calcgraph_db_build_query). Unzip pin
    // counts read it during render, so it must stay declared up here
    // (tests/render_time_tdz_smoke.js).
    const getDbSelectSchema = (selectId: string, graphElements: CanvasElement[], graphConnections: Connection[]): ArrayItemSchemaField[] => {
        const chain = resolveDbChain(selectId, graphElements, graphConnections);
        if (!chain.table) return [];
        const columnsOf = (table: string): DbColumnInfo[] => {
            const entry = dbColumnsRef.current[dbColumnsCacheKey(chain.connectionId, chain.database, table)];
            return Array.isArray(entry) ? entry : [];
        };
        const byId = new Map(graphElements.map((el) => [el.id, el]));
        const chainNodes = chain.chainIds.map((id) => byId.get(id)).filter((node): node is CanvasElement => Boolean(node));
        const typeOf = (info: DbColumnInfo | undefined): ArrayItemSchemaField['type'] => (info && DB_NUMERIC_COLUMN_TYPES.has(info.type) ? 'number' : 'string');

        let fields: string[] = [];
        chainNodes.forEach((node) => {
            if (node.type === 'db-fields') fields = Array.isArray(node.data?.dbFields) ? node.data.dbFields : [];
        });
        const baseColumns = columnsOf(chain.table);
        const schema: ArrayItemSchemaField[] = (fields.length ? fields : baseColumns.map((column) => column.name)).map((name) => ({
            id: name,
            label: name,
            type: typeOf(baseColumns.find((column) => column.name === name)),
        }));
        chainNodes.forEach((node) => {
            if (node.type !== 'db-join') return;
            const joinTable = String(node.data?.dbJoinTable || '');
            const joinColumns = columnsOf(joinTable);
            (Array.isArray(node.data?.dbJoinFields) ? node.data.dbJoinFields : []).forEach((name) => {
                schema.push({ id: `${joinTable}.${name}`, label: `${joinTable}.${name}`, type: typeOf(joinColumns.find((column) => column.name === name)) });
            });
        });
        return schema;
    };

    const dbSignedFingerprintsRef = useRef<Record<string, string>>({});
    const dbSignTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
    // Op nodes whose signature request hasn't completed yet. While any is
    // pending, saving is blocked (Elementor: Save Graph; Gutenberg: the post
    // itself via lockPostSaving) -- otherwise a quick save would persist a
    // stale signature and the node would be refused on the live page.
    const dbPendingSignsRef = useRef<Set<string>>(new Set());
    const [dbPendingSignCount, setDbPendingSignCount] = useState(0);
    // Fingerprint each op node's signature request last COMPLETED for.
    const dbCompletedFingerprintsRef = useRef<Record<string, string>>({});
    // True when any DB op's current query shape hasn't finished being
    // (re-)authorized yet -- checked against live refs at click time, so a
    // Save in the very same tick as an edit is caught too.
    const hasUnsignedDbChanges = (): boolean => {
        if (!getDbApiConfig()?.canManage) return false;
        const postId = resolveEditorPostId();
        const current = elementsRef.current;
        return current.some((op) => DB_OP_TYPES.has(op.type)
            && dbCompletedFingerprintsRef.current[op.id] !== computeDbSignFingerprint(op.id, current, connectionsRef.current, postId, editorId));
    };
    const setDbSignPending = (opId: string, pending: boolean) => {
        const set = dbPendingSignsRef.current;
        if (pending) set.add(opId); else set.delete(opId);
        setDbPendingSignCount(set.size);
        try {
            const dispatch = (window as any).wp?.data?.dispatch?.('core/editor');
            if (dispatch?.lockPostSaving && dispatch?.unlockPostSaving) {
                // One lock per logic block, so two blocks on a page never
                // release each other's lock.
                const lockName = `nodelogic-db-authorization-${editorId}`;
                if (set.size > 0) dispatch.lockPostSaving(lockName);
                else dispatch.unlockPostSaving(lockName);
            }
        } catch {
            // Not the block editor.
        }
    };
    useEffect(() => () => {
        Object.values(dbSignTimersRef.current).forEach((timer) => clearTimeout(timer));
        try {
            (window as any).wp?.data?.dispatch?.('core/editor')?.unlockPostSaving?.(`nodelogic-db-authorization-${editorId}`);
        } catch {
            // Not the block editor.
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const canvasRef = useRef<HTMLDivElement>(null);
    const editorRootRef = useRef<HTMLDivElement | null>(null);
    const canvasMouseUpRef = useRef<(event: React.MouseEvent<HTMLElement>) => void>(() => {});
    const elementDragRef = useRef<{
        elementId: string;
        elementIds: string[];
        startX: number;
        startY: number;
        positions: Record<string, { x: number; y: number }>;
    } | null>(null);
    const sidebarDragRef = useRef<{
        startX: number;
        startY: number;
        item: TreeItem;
    } | null>(null);
    const floatingNoticeTimeoutRef = useRef<number | null>(null);
    const lastPanPointRef = useRef({ x: 0, y: 0 });
    const draggedItemRef = useRef<TreeItem | null>(draggedItem);
    const canvasMouseMoveRafRef = useRef<number | null>(null);
    const pendingCanvasMouseRef = useRef<{ x: number; y: number } | null>(null);
    const lastCanvasPointRef = useRef({ x: 80, y: 80 });
    const detectedElementsSignatureRef = useRef('');
    const calculationOperatorCountRef = useRef<Record<string, number>>({});
    const elementPropertyDetectionsRef = useRef<Record<string, DetectedElementProperty[]>>({});
    const elementPropertyDetectionSignatureRef = useRef('');
    const customPropertyListExpandedRef = useRef<Set<string>>(customPropertyListExpanded);
    const elementChildrenDetectionsRef = useRef<Record<string, DetectedChild[]>>({});
    const elementChildrenDetectionSignatureRef = useRef('');
    const formFieldDetectionsRef = useRef<Record<string, DetectedFormField[]>>({});
    const formFieldDetectionSignatureRef = useRef('');

    const buttonStyle = {
        width: '100%',
        padding: '8px',
        color: 'white',
        border: 'none',
        borderRadius: '4px',
        cursor: 'pointer',
        fontSize: '12px',
        fontWeight: 'bold',
        marginTop: '8px'
    };
    
    // Refs for state to avoid closure issues in global listeners
    const isDraggingFromSidebarRef = useRef(false);
    const isDraggingCanvasElementRef = useRef(false);
    const isPanningRef = useRef(false);
    const apiListMapperScrollLockRef = useRef(false);
    const connectionInProgressRef = useRef<typeof connectionInProgress>(null);
    const elementsRef = useRef(elements);
    const selectedRef = useRef(selected);
    const detectedElementsRef = useRef(detectedElements);
    const zoomRef = useRef(zoom);
    const offsetXRef = useRef(offsetX);
    const offsetYRef = useRef(offsetY);
    const connectionsRef = useRef(connections);
    const formulaRef = useRef(formula);
    const customNodeUiRef = useRef(customNodeUi);
    const groupsRef = useRef<GraphGroupLike[]>(groups);
    const hasInitializedRef = useRef(false);
    // Host callbacks, always the latest (a host may pass new closures).
    const onStateChangeRef = useRef<GraphEditorProps['onStateChange']>(onStateChange);
    onStateChangeRef.current = onStateChange;
    const onPublishRef = useRef<GraphEditorProps['onPublish']>(onPublish);
    onPublishRef.current = onPublish;
    const onCompileRef = useRef<GraphEditorProps['onCompile']>(onCompile);
    onCompileRef.current = onCompile;
    const onUnsavedChangeRef = useRef<GraphEditorProps['onUnsavedChange']>(onUnsavedChange);
    onUnsavedChangeRef.current = onUnsavedChange;
    const onFormulaChangeRef = useRef<GraphEditorProps['onFormulaChange']>(onFormulaChange);
    onFormulaChangeRef.current = onFormulaChange;
    const onHistoryLimitChangeRef = useRef<GraphEditorProps['onHistoryLimitChange']>(onHistoryLimitChange);
    onHistoryLimitChangeRef.current = onHistoryLimitChange;
    const isStateLoadedRef = useRef(isStateLoaded);
    const previousElementsCountRef = useRef(elements.length);
    // Previous values for delta calculation
    const prevZoomRef = useRef(zoom);
    const prevOffsetXRef = useRef(offsetX);
    const prevOffsetYRef = useRef(offsetY);
    // Refs for delta state to use in pin calculations
    const dragElementDeltaRef = useRef<{elementId: string; deltaX: number; deltaY: number} | null>(null);
    const zoomDeltaRef = useRef(1);
    const offsetDeltaRef = useRef({ x: 0, y: 0 });

    // ── Working graph: single source of truth + undo/redo transactions ─────
    //
    // elementsRef / connectionsRef always hold the LATEST working graph (WORK);
    // the React state is only its render projection. Every mutation goes
    // through one of the setters below, which update the ref eagerly -- so a
    // second mutation in the same tick, or one landing while another update is
    // still pending render, never computes from a stale copy -- and classify it:
    //   user   -> one undo checkpoint per user operation + WORK persistence
    //   system -> derived bookkeeping (type inference, stale-pin pruning, DB
    //             signatures, schema snapshots): no undo step, and it never
    //             turns a clean graph into "unpublished changes" by itself.
    type ElementsUpdate = CanvasElement[] | ((prev: CanvasElement[]) => CanvasElement[]);
    type ConnectionsUpdate = Connection[] | ((prev: Connection[]) => Connection[]);
    type UndoEntry = { elements: CanvasElement[]; connections: Connection[] };
    const MAX_UNDO = 100;
    // Repeated edits of the same field(s) within this window are one undo
    // step (typing "Hello" is one step, not five).
    const UNDO_COALESCE_MS = 1000;
    const undoStackRef = useRef<UndoEntry[]>([]);
    const redoStackRef = useRef<UndoEntry[]>([]);
    // The open undo transaction. `tick` groups every mutation made by one
    // synchronous handler (delete = drop wires + drop node) into one step.
    const undoTxRef = useRef<{ key: string; lastAt: number; tick: number; checkNoop: boolean } | null>(null);
    const undoTickRef = useRef(0);
    const undoTickScheduledRef = useRef(false);
    const changeCounterRef = useRef(0);
    // A user mutation happened since the graph was last loaded / published.
    const userTouchedRef = useRef(false);
    // Assigned further down, once the persistence functions exist. 'soon' =
    // a discrete structural edit (stored on the next tick); typing is
    // debounced.
    const schedulePersistRef = useRef<(origin: 'user' | 'system', pace?: 'soon' | 'debounced') => void>(() => {});

    const cloneUndoEntry = (entry: UndoEntry): UndoEntry => ({
        elements: JSON.parse(JSON.stringify(entry.elements || [])),
        connections: JSON.parse(JSON.stringify(entry.connections || [])),
    });

    const bumpUndoRedoVersion = () => setUndoRedoVersion((version) => version + 1);

    const pushUndoCheckpoint = (entry: UndoEntry) => {
        undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO - 1)), cloneUndoEntry(entry)];
        redoStackRef.current = [];
        bumpUndoRedoVersion();
    };

    // Identifies WHAT a mutation touched, so repeated edits of the same field
    // coalesce while anything structural (add/remove/move/wire) is its own step.
    const describeElementsChange = (prev: CanvasElement[], next: CanvasElement[]): string => {
        const unique = () => `#${++changeCounterRef.current}`;
        if (prev.length !== next.length) return `structure${unique()}`;
        const touched: string[] = [];
        for (let index = 0; index < next.length; index++) {
            const before = prev[index];
            const after = next[index];
            if (before === after) continue;
            if (!before || !after || before.id !== after.id) return `structure${unique()}`;
            if (before.x !== after.x || before.y !== after.y) return `move${unique()}`;
            const beforeData = (before.data || {}) as Record<string, unknown>;
            const afterData = (after.data || {}) as Record<string, unknown>;
            const keys = Array.from(new Set([...Object.keys(beforeData), ...Object.keys(afterData)]))
                .filter((key) => beforeData[key] !== afterData[key] && JSON.stringify(beforeData[key]) !== JSON.stringify(afterData[key]));
            if (before.name !== after.name) keys.push('@name');
            if (before.type !== after.type) keys.push('@type');
            if (keys.length) touched.push(`${after.id}:${keys.sort().join(',')}`);
        }
        // Only derived fields (valueType) changed: not a user decision.
        return touched.length ? `edit:${touched.join('|')}` : 'derived';
    };

    const endUndoTick = () => {
        undoTickScheduledRef.current = false;
        const tx = undoTxRef.current;
        if (tx && tx.checkNoop && tx.tick === undoTickRef.current) {
            tx.checkNoop = false;
            // An operation that ended where it started (re-selecting the same
            // option, a wire dragged off and back) leaves no empty undo step.
            const top = undoStackRef.current[undoStackRef.current.length - 1];
            if (top && canonicalGraphString(top as unknown as GraphContent) === canonicalGraphString({ elements: elementsRef.current, connections: connectionsRef.current } as unknown as GraphContent)) {
                undoStackRef.current = undoStackRef.current.slice(0, -1);
                undoTxRef.current = null;
                bumpUndoRedoVersion();
            }
        }
        undoTickRef.current += 1;
    };

    const recordUserMutation = (prevElements: CanvasElement[], prevConnections: Connection[], key: string) => {
        const now = Date.now();
        const tick = undoTickRef.current;
        const tx = undoTxRef.current;
        const sameOperation = tx !== null && tx.tick === tick;
        // Re-dragging a wire = detach on mousedown + attach on mouseup: one step.
        const wireRedrag = tx !== null && Boolean(connectionInProgressRef.current?.reconnectingConnection);
        const typing = tx !== null && key.startsWith('edit:') && tx.key === key && now - tx.lastAt < UNDO_COALESCE_MS;
        if (tx && (sameOperation || wireRedrag || typing)) {
            tx.lastAt = now;
            if (wireRedrag && tx.tick !== tick) tx.checkNoop = true;
            tx.tick = tick;
        } else {
            pushUndoCheckpoint({ elements: prevElements, connections: prevConnections });
            undoTxRef.current = { key, lastAt: now, tick, checkNoop: true };
        }
        if (!undoTickScheduledRef.current) {
            undoTickScheduledRef.current = true;
            Promise.resolve().then(endUndoTick);
        }
        userTouchedRef.current = true;
    };

    const applyElements = (update: ElementsUpdate, origin: 'user' | 'system') => {
        const prevElements = elementsRef.current;
        const prevConnections = connectionsRef.current;
        const next = typeof update === 'function' ? update(prevElements) : update;
        if (!Array.isArray(next) || next === prevElements) return;
        let effectiveOrigin = origin;
        let pace: 'soon' | 'debounced' = 'debounced';
        if (origin === 'user') {
            const key = describeElementsChange(prevElements, next);
            if (key === 'derived') effectiveOrigin = 'system';
            else recordUserMutation(prevElements, prevConnections, key);
            if (!key.startsWith('edit:')) pace = 'soon';
        }
        elementsRef.current = next;
        setElementsState(next);
        schedulePersistRef.current(effectiveOrigin, pace);
    };

    const applyConnections = (update: ConnectionsUpdate, origin: 'user' | 'system') => {
        const prevElements = elementsRef.current;
        // Captured BEFORE the updater runs: a few updaters assign
        // connectionsRef themselves.
        const prevConnections = connectionsRef.current;
        const next = typeof update === 'function' ? update(prevConnections) : update;
        if (!Array.isArray(next) || next === prevConnections) return;
        if (origin === 'user') recordUserMutation(prevElements, prevConnections, `structure#${++changeCounterRef.current}`);
        connectionsRef.current = next;
        setConnectionsState(next);
        schedulePersistRef.current(origin, origin === 'user' ? 'soon' : 'debounced');
    };

    const setElements = (update: ElementsUpdate) => applyElements(update, 'user');
    const setConnections = (update: ConnectionsUpdate) => applyConnections(update, 'user');
    const setElementsSystem = (update: ElementsUpdate) => applyElements(update, 'system');
    const setConnectionsSystem = (update: ConnectionsUpdate) => applyConnections(update, 'system');

    const restoreUndoEntry = (entry: UndoEntry) => {
        const restored = updateElementValueTypes(entry.elements, entry.connections);
        setConnectionsSystem(entry.connections);
        setElementsSystem(restored);
        undoTxRef.current = null;
        // Undo/redo are user actions on WORK.
        userTouchedRef.current = true;
        schedulePersistRef.current('user', 'soon');
    };

    const handleUndo = () => {
        const stack = undoStackRef.current;
        if (stack.length === 0) return;
        const current = cloneUndoEntry({ elements: elementsRef.current, connections: connectionsRef.current });
        const previous = stack[stack.length - 1];
        undoStackRef.current = stack.slice(0, -1);
        redoStackRef.current = [...redoStackRef.current, current];
        restoreUndoEntry(previous);
        bumpUndoRedoVersion();
    };

    const handleRedo = () => {
        const stack = redoStackRef.current;
        if (stack.length === 0) return;
        const current = cloneUndoEntry({ elements: elementsRef.current, connections: connectionsRef.current });
        const next = stack[stack.length - 1];
        redoStackRef.current = stack.slice(0, -1);
        undoStackRef.current = [...undoStackRef.current, current];
        restoreUndoEntry(next);
        bumpUndoRedoVersion();
    };

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const updateViewport = () => {
            setCanvasViewport({ width: canvas.clientWidth, height: canvas.clientHeight });
        };

        updateViewport();
        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(updateViewport);
            observer.observe(canvas);
            return () => observer.disconnect();
        }
        window.addEventListener('resize', updateViewport);
        return () => window.removeEventListener('resize', updateViewport);
    }, []);

    const handleTreeToggleFolder = (itemId: string) => {
        setExpandedFolders((prev) => {
            const next = new Set(prev);
            if (next.has(itemId)) {
                next.delete(itemId);
            } else {
                next.add(itemId);
            }
            return next;
        });
    };

    const handleTreeStartDrag = (event: React.MouseEvent, item: TreeItem) => {
        if (item.type === 'folder') {
            handleTreeToggleFolder(item.id);
            return;
        }

        setDraggedItem(item);
        draggedItemRef.current = item;
        setIsDraggingFromSidebar(true);
        isDraggingFromSidebarRef.current = true;
        setDragPreview(null);
        sidebarDragRef.current = {
            startX: event.clientX,
            startY: event.clientY,
            item,
        };
        event.preventDefault();
        event.stopPropagation();
    };

    const isNodeLockedForCurrentPlan = (_item: TreeItem) => false;

    const syncConnectionsAndTypes = (nextConnections: Connection[], origin: 'user' | 'system' = 'user') => {
        if (origin === 'user') setConnections(nextConnections);
        else setConnectionsSystem(nextConnections);
        // Re-inferring value types is always derived bookkeeping.
        setElementsSystem((prev) => updateElementValueTypes(prev, nextConnections));
    };

    const arePinTypesCompatible = (
        sourceType: CanvasElement['valueType'] | undefined,
        targetAcceptedTypes: Array<'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'event' | 'array' | 'action' | 'element' | 'query' | 'dbconn'>
    ): boolean => {
        if (!sourceType) {
            return false;
        }

        if (targetAcceptedTypes.includes(sourceType as any)) {
            return true;
        }

        if (sourceType === 'css-unit' && (targetAcceptedTypes.includes('css') || targetAcceptedTypes.includes('string'))) {
            return true;
        }

        if (sourceType === 'zip' && (targetAcceptedTypes.includes('number') || targetAcceptedTypes.includes('string') || targetAcceptedTypes.includes('array'))) {
            return true;
        }

        if (sourceType === 'action' && targetAcceptedTypes.includes('action')) {
            return true;
        }

        if (sourceType === 'case' && (targetAcceptedTypes.includes('number') || targetAcceptedTypes.includes('string') || targetAcceptedTypes.includes('boolean') || targetAcceptedTypes.includes('color'))) {
            return true;
        }

        if (sourceType === 'color' && targetAcceptedTypes.includes('string')) {
            return true;
        }

        return false;
    };

    const clearConnectionDrag = (restoreReconnectedConnection: boolean) => {
        const dragState = connectionInProgressRef.current;
        if (restoreReconnectedConnection && dragState?.reconnectingConnection) {
            const restored = dragState.reconnectingConnection;
            const nextConnections = connectionsRef.current.some((connection) => connection.id === restored.id)
                ? connectionsRef.current
                : [...connectionsRef.current, restored];
            syncConnectionsAndTypes(nextConnections);
        }

        setConnectionInProgress(null);
        connectionInProgressRef.current = null;
    };

    // elementsRef / connectionsRef / customNodeUiRef are written only by their
    // setters (see "Working graph" above): re-assigning them from the render
    // value here could roll them back to a stale projection.
    selectedRef.current = selected;
    selectedIdsRef.current = selectedIds;
    groupsRef.current = groups;
    detectedElementsRef.current = detectedElements;
    elementPropertyDetectionsRef.current = elementPropertyDetections;
    formFieldDetectionsRef.current = formFieldDetections;
    customPropertyListExpandedRef.current = customPropertyListExpanded;
    elementChildrenDetectionsRef.current = elementChildrenDetections;
    zoomRef.current = zoom;
    offsetXRef.current = offsetX;
    offsetYRef.current = offsetY;
    formulaRef.current = formula;
    draggedItemRef.current = draggedItem;
    isDraggingFromSidebarRef.current = isDraggingFromSidebar;
    isDraggingCanvasElementRef.current = isDraggingCanvasElement;
    isPanningRef.current = isPanning;
    connectionInProgressRef.current = connectionInProgress;
    dragElementDeltaRef.current = dragElementDelta;
    zoomDeltaRef.current = zoomDelta;
    offsetDeltaRef.current = offsetDelta;

    const elementsById = React.useMemo(() => {
        const map = new Map<string, CanvasElement>();
        elements.forEach((element) => {
            map.set(element.id, element);
        });
        return map;
    }, [elements]);

    const connectionsByTargetInput = React.useMemo(() => {
        const map = new Map<string, Connection>();
        connections.forEach((connection) => {
            map.set(getConnectionLookupKey(connection.toId, connection.toInput), connection);
        });
        return map;
    }, [connections]);

    const connectionsByTargetElement = React.useMemo(() => {
        const map = new Map<string, Connection[]>();
        connections.forEach((connection) => {
            const current = map.get(connection.toId) || [];
            current.push(connection);
            map.set(connection.toId, current);
        });
        return map;
    }, [connections]);

    const normalizeArraySchemaItem = (
        field: unknown,
        index: number,
        fallbackLabel: string
    ): ArrayItemSchemaField | null => {
        if (!field || typeof field !== 'object') return null;
        const item = field as Partial<ArrayItemSchemaField>;
        const normalizedType = item.type === 'number'
            || item.type === 'string'
            || item.type === 'boolean'
            || item.type === 'color'
            || item.type === 'zip'
            || item.type === 'case'
            || item.type === 'element'
            ? item.type
            : 'string';
        const label = typeof item.label === 'string' && item.label.trim().length > 0
            ? item.label.trim()
            : fallbackLabel;
        const id = typeof item.id === 'string' && item.id.trim().length > 0
            ? item.id.trim()
            : label || `field-${index + 1}`;
        return {
            id,
            label,
            type: normalizedType,
            sourceNodeId: typeof item.sourceNodeId === 'string' && item.sourceNodeId.trim().length > 0 ? item.sourceNodeId.trim() : undefined,
            sourcePin: typeof item.sourcePin === 'string' && item.sourcePin.trim().length > 0 ? item.sourcePin.trim() : undefined,
        };
    };

    const normalizeChartDataNodeData = (data: CanvasElement['data'] | undefined) => {
        const chartDataTypeCarrier = !!data?.chartDataTypeCarrier;
        const chartDataLabel = String(data?.chartDataLabel ?? 'label');
        const chartDataValueText = String(data?.chartDataValueText ?? data?.chartDataValue ?? '0');
        const chartDataValueNumber = Number(data?.chartDataValue ?? 0);
        const chartDataValue = Number.isFinite(chartDataValueNumber) ? chartDataValueNumber : 0;

        return {
            chartDataTypeCarrier,
            chartDataLabel,
            chartDataValueText,
            chartDataValue,
        };
    };

    const getArrayItemSchemaFromElement = (element?: CanvasElement | null): ArrayItemSchemaField[] => {
        if (!element) return [];
        if (element.type === 'array' && Array.isArray(element.data?.arrayItemSchema)) {
            return element.data.arrayItemSchema
                .map((item, index) => normalizeArraySchemaItem(item, index, `Field ${index + 1}`))
                .filter(Boolean) as ArrayItemSchemaField[];
        }

        if (element.type === 'custom-node') {
            const schema = Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0
                ? element.data.customOutputSchema
                : getCustomNodeOutputSchema(element.data?.customNodeId);
            return schema
                .map((item, index) => normalizeArraySchemaItem(item, index, item?.label || `Output ${index + 1}`))
                .filter(Boolean) as ArrayItemSchemaField[];
        }

        if (element.type === 'chart-data') {
            return [
                { id: 'label', label: 'label', type: 'string', sourceNodeId: element.id, sourcePin: 'label' },
                { id: 'value', label: 'value', type: 'number', sourceNodeId: element.id, sourcePin: 'value' },
            ];
        }

        if (element.type === 'unzip') {
            const schema = Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0
                ? element.data.customOutputSchema
                : getCustomNodeOutputSchema(element.data?.customNodeId);
            return schema
                .map((item, index) => normalizeArraySchemaItem(item, index, item?.label || `Output ${index + 1}`))
                .filter(Boolean) as ArrayItemSchemaField[];
        }

        if (element.type === 'api-list-mapper') {
            return getApiListMapperSchema(element);
        }

        return Array.isArray(element.data?.arrayItemSchema)
            ? element.data.arrayItemSchema
                .map((item, index) => normalizeArraySchemaItem(item, index, `Field ${index + 1}`))
                .filter(Boolean) as ArrayItemSchemaField[]
            : [];
    };

    const getArraySortFieldOptions = (element: CanvasElement): ArrayItemSchemaField[] => {
        const sourceConnection = connectionsByTargetInput.get(getConnectionLookupKey(element.id, 'input0'));
        if (!sourceConnection) return [];
        const sourceElement = elementsById.get(sourceConnection.fromId);
        const schema = getArrayItemSchemaFromElement(sourceElement);
        if (schema.length > 0) return schema;
        if (sourceElement?.type === 'array' && sourceElement.data?.arrayItemType === 'zip') {
            return [
                { id: 'label', label: 'label', type: 'string', sourceNodeId: sourceElement.id, sourcePin: 'label' },
                { id: 'value', label: 'value', type: 'zip', sourceNodeId: sourceElement.id, sourcePin: 'value' },
            ];
        }
        return [];
    };

    const getInputIndex = (inputName: string): number => {
        const match = /input(\d+)/.exec(String(inputName || ''));
        return match ? Number(match[1]) : -1;
    };

    const getMainValueAcceptedTypes = (): Array<'number' | 'string' | 'boolean'> => {
        if (mainElementType === 'range' || mainElementType === 'seekbar' || mainElementType === 'number') {
            return ['number'];
        }
        if (mainElementType === 'checkbox') {
            return ['boolean'];
        }
        return ['number', 'string', 'boolean'];
    };

    const normalizeGradientColorCount = (
        rawCount: unknown,
        fallback: number = GRADIENT_DEFAULT_COLORS.length
    ): number => {
        const parsed = Number(rawCount);
        if (!Number.isFinite(parsed)) {
            return Math.min(GRADIENT_MAX_COLORS, Math.max(GRADIENT_MIN_COLORS, fallback));
        }
        return Math.min(GRADIENT_MAX_COLORS, Math.max(GRADIENT_MIN_COLORS, Math.round(parsed)));
    };

    const ensureGradientColors = (rawColors: unknown, colorCount: number): string[] => {
        const fallbackColors = [...GRADIENT_DEFAULT_COLORS];
        const source = Array.isArray(rawColors) ? rawColors : [];
        const normalized = source
            .map((value) => String(value ?? '').trim())
            .filter((value) => value.length > 0);

        while (normalized.length < colorCount) {
            const fallback = fallbackColors[normalized.length % fallbackColors.length] || '#22c55e';
            normalized.push(fallback);
        }

        return normalized.slice(0, colorCount);
    };

    const getGradientColorCount = (element: CanvasElement): number => {
        if (element.type !== 'gradient') {
            return GRADIENT_DEFAULT_COLORS.length;
        }

        const fromLegacy = [element.data?.gradientFrom, element.data?.gradientMid, element.data?.gradientTo]
            .map((value) => String(value ?? '').trim())
            .filter((value) => value.length > 0).length;
        const gradientColors = Array.isArray(element.data?.gradientColors) ? element.data?.gradientColors : [];
        const fromArray = gradientColors.length;
        const fallback = Math.max(fromLegacy, fromArray, GRADIENT_DEFAULT_COLORS.length);
        return normalizeGradientColorCount(element.data?.gradientColorCount, fallback);
    };

    const getGradientColors = (element: CanvasElement): string[] => {
        const colorCount = getGradientColorCount(element);
        const rawArray = Array.isArray(element.data?.gradientColors) ? element.data?.gradientColors : [];

        if (rawArray.length > 0) {
            return ensureGradientColors(rawArray, colorCount);
        }

        const legacy = [element.data?.gradientFrom, element.data?.gradientMid, element.data?.gradientTo]
            .map((value) => String(value ?? '').trim())
            .filter((value) => value.length > 0);

        if (legacy.length > 0) {
            return ensureGradientColors(legacy, colorCount);
        }

        return ensureGradientColors([], colorCount);
    };

    const getGradientColorByIndex = (element: CanvasElement, index: number): string => {
        const colors = getGradientColors(element);
        return colors[index] || GRADIENT_DEFAULT_COLORS[index % GRADIENT_DEFAULT_COLORS.length] || '#22c55e';
    };

    const getAcceptedTypesForPin = (
        element: CanvasElement,
        inputIndex: number
    ): Array<'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'event' | 'array' | 'action' | 'element' | 'query' | 'dbconn'> => {
        if (element.type === 'event-processor' && inputIndex === 0) {
            return ['event'];
        }
        if (
            (element.type === 'event-element' || element.type === 'event-id' || element.type === 'event-hover' || element.type === 'event-scroll' || element.type === 'form-data')
            && inputIndex === 0
        ) {
            // Find Child may return Array<Element> when a Context loop has
            // different matches in different iterations. Runtime event
            // helpers accept both one live element and an element array.
            return element.type === 'form-data' ? ['element'] : ['element', 'array'];
        }
        if (
            element.type === 'action-event'
            || element.type === 'action-block'
            || element.type === 'action-if'
            || element.type === 'action-required'
            || element.type === 'action-min'
            || element.type === 'action-max'
            || element.type === 'action-length'
            || element.type === 'action-regex'
            || element.type === 'action-add-class'
            || element.type === 'action-remove-class'
            || element.type === 'action-toggle-class'
        ) {
            if (inputIndex === 0) return ['action'];
            // Element input pin: an optional, additive 2nd pin so the node can
            // operate on a dynamically wired live reference instead of only
            // its own Element ID control -- never conflicts with pin 0, which
            // stays the existing 'action' attach-to-parent slot.
            if (element.type === 'action-event' && inputIndex === 1) return ['element'];
            if (element.type === 'action-required' || element.type === 'action-if') return ['boolean'];
            if (element.type === 'action-min' || element.type === 'action-max' || element.type === 'action-length') return ['number'];
            return ['string'];
        }

        // Database nodes: input0 is always the Query chain (except DB Table,
        // which starts it). Insert/Update have one value pin per chosen
        // column, then the Trigger event last.
        if (element.type === 'db-table') {
            return ['dbconn'];
        }
        if (element.type === 'db-fields' || element.type === 'db-join' || element.type === 'db-sort') {
            return ['query'];
        }
        if (element.type === 'db-filter') {
            return inputIndex === 0 ? ['query'] : ['string', 'number', 'boolean', 'element', 'array'];
        }
        if (element.type === 'db-select') {
            return inputIndex === 0 ? ['query'] : ['number'];
        }
        if (element.type === 'db-insert' || element.type === 'db-update') {
            if (inputIndex === 0) return ['query'];
            const columnCount = Array.isArray(element.data?.dbColumns) ? element.data.dbColumns.length : 0;
            return inputIndex <= columnCount ? ['string', 'number', 'boolean', 'element'] : ['event'];
        }
        if (element.type === 'db-delete') {
            return inputIndex === 0 ? ['query'] : ['event'];
        }

        if (element.type === 'custom-node') {
            const schema = Array.isArray(element.data?.customInputSchema) ? element.data?.customInputSchema : [];
            const schemaPin = schema[inputIndex];
            if (!schemaPin) return ['number'];
            const pinType = schemaPin.type;
            return (pinType === 'string' || pinType === 'boolean' || pinType === 'color' || pinType === 'zip' || pinType === 'case' || pinType === 'element')
                ? [pinType]
                : ['number'];
        }

        if (element.type === 'unzip') {
            if (inputIndex === 0) return ['zip'];
            return ['number'];
        }

        if (element.type === 'output') {
            // Pin 0 is the new "Element" target input (except in custom-node mode,
            // where Output pins are label slots). Value pins follow, shifted by 1.
            if (!customNodeMode && inputIndex === 0) {
                return ['element'];
            }
            const valueIndex = customNodeMode ? inputIndex : inputIndex - 1;
            const outputAccepted: Array<Array<'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'array' | 'action'>> = [
                ['number', 'string', 'boolean', 'color', 'zip', 'array'],
                ['color', 'string'],
                ['color', 'string'],
                ['boolean'],
                ['css', 'string'],
            ];
            // An element as the value is mounted inside the target (Raw HTML,
            // Clone Element...). Not for custom-node label slots.
            if (!customNodeMode && valueIndex === 0) {
                return [...outputAccepted[0], 'element'];
            }
            return (outputAccepted[valueIndex] || ['number']) as Array<'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'event' | 'array' | 'action' | 'element' | 'query' | 'dbconn'>;
        }

        if (element.type === 'main') {
            if (customNodeMode) {
                return ['number', 'string', 'boolean', 'color'];
            }
            if (mainElementType === 'logic') {
                const slotPin = inputIndex % 4;
                if (slotPin === 0) return ['number', 'string', 'boolean', 'color', 'zip'];
                if (slotPin === 1 || slotPin === 2) return ['color', 'string'];
                return ['boolean'];
            }
            if (inputIndex === 0) return getMainValueAcceptedTypes();
            if (inputIndex === 1 || inputIndex === 2) return ['color', 'string'];
            return ['boolean'];
        }

        if (element.type === 'gradient') {
            const colorCount = getGradientColorCount(element);
            if (inputIndex < colorCount) {
                return ['color', 'string'];
            }
            return ['number'];
        }

        if (element.type === 'array') {
            if (customNodeLibraryEnabled) {
                return inputIndex === 0
                    ? ['number', 'string', 'boolean', 'color', 'zip', 'element']
                    : ['zip'];
            }
            return ['number', 'string', 'boolean', 'color', 'zip', 'case', 'array', 'element'];
        }
        if (element.type === 'array-push') {
            return inputIndex === 0 ? ['array'] : ['number', 'string', 'boolean', 'color', 'zip', 'case', 'array', 'element'];
        }
        if (element.type === 'array-pop' || element.type === 'array-sort') {
            return ['array'];
        }
        if (element.type === 'array-remove-index') {
            return inputIndex === 0 ? ['array'] : ['number'];
        }
        if (element.type === 'array-replace-index') {
            if (inputIndex === 0) return ['array'];
            if (inputIndex === 1) return ['number'];
            return ['number', 'string', 'boolean', 'color', 'zip', 'case', 'array', 'element'];
        }
        if (element.type === 'image-from-link') {
            return ['string'];
        }
        if (element.type === 'image-from-element') {
            return ['string', 'zip'];
        }
        if (element.type === 'api-request' || element.type === 'api-status') {
            return inputIndex === 0 ? ['string'] : ['zip'];
        }
        if (element.type === 'api-field') {
            if (inputIndex === 0) return ['zip'];
            if (inputIndex === 1) return ['string'];
            return ['string'];
        }
        if (element.type === 'api-list-mapper') {
            return ['zip'];
        }
        if (element.type === 'send-email') {
            return inputIndex === 3 ? ['event'] : ['string'];
        }

        if (element.type === 'chart-data') {
            return inputIndex === 0 ? ['string'] : ['number'];
        }
        if (element.type === 'element-property') {
            return ['element'];
        }
        if (element.type === 'get-children') {
            return ['element'];
        }
        if (element.type === 'find-child') {
            return inputIndex === 0 ? ['element'] : ['string'];
        }
        if (element.type === 'raw-html') {
            // One pin per checked slot of the HTML structure.
            const slot = selectedRawHtmlSlots(analyzeRawHtmlCached(String(element.data?.rawHtml || '')).slots, element.data?.rawHtmlSlots)[inputIndex];
            if (!slot) return ['string', 'number'];
            if (slot.type === 'color') return ['color', 'string'];
            if (slot.type === 'boolean') return ['boolean', 'string', 'number'];
            return ['string', 'number', 'boolean'];
        }
        if (element.type === 'set-parent') {
            return inputIndex === 2 ? ['event'] : ['element'];
        }
        if (element.type === 'clone-element') {
            return inputIndex === 1 ? ['event'] : ['element'];
        }
        if (element.type === 'elements-by-class') {
            return inputIndex === 0 ? ['string'] : ['element'];
        }
        if (DEBUG_NODE_TYPES.has(element.type)) {
            // Value accepts anything; Trigger is an event.
            return inputIndex === 1 ? ['event'] : ['number', 'string', 'boolean', 'color', 'zip', 'css', 'css-unit', 'array', 'element', 'event'];
        }

        const acceptedByIndex: Record<string, Array<Array<'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'event' | 'array' | 'action' | 'element' | 'query' | 'dbconn'>>> = {
            calculation: [['number']],
            element: [],
            condition: [
                ['number', 'string', 'boolean'],
                ['number', 'string', 'boolean'],
            ],
            case: [
                ['number', 'string', 'boolean'],
                ['number', 'string', 'boolean', 'color'],
            ],
            'case-range': [
                ['number'],
                ['number'],
                ['number', 'string', 'boolean', 'color', 'zip', 'css', 'element'],
            ],
            'case-value': [
                ['number', 'string', 'boolean'],
                ['number', 'string', 'boolean', 'color', 'zip', 'css', 'element'],
            ],
            'case-default': [
                ['number', 'string', 'boolean', 'color', 'zip', 'css', 'element'],
            ],
            switch: [
                ['number', 'string', 'boolean', 'element'],
                ['case'],
            ],
            node: [
                ['boolean'],
                ['number', 'string', 'boolean', 'color', 'zip', 'css', 'element'],
                ['number', 'string', 'boolean', 'color', 'zip', 'css', 'element'],
            ],
            regex: [['string']],
            concat: [['string'], ['string']],
            'cut-a': [['string'], ['string']],
            'cut-b': [['string'], ['number']],
            'cut-c': [['string'], ['number'], ['number']],
            'string-count-chars': [['string']],
            'string-count-words': [['string']],
            'string-find-start': [['string'], ['string']],
            'string-find-end': [['string'], ['string']],
            'string-to-number': [['string']],
            'number-to-string': [['number']],
            'bool-count': [['boolean']],
            color: [],
            gradient: [
                ['color', 'string'],
                ['color', 'string'],
                ['color', 'string'],
                ['number'],
            ],
            'string-split': [['string']],
            'string-replace': [['string']],
            'string-trim': [['string']],
            'string-upper': [['string']],
            'string-lower': [['string']],
            'string-includes': [['string'], ['string']],
            'number-parse': [['string']],
            'number-to-base': [['number']],
            'multi-concat': [['string']],
            'object-build': [['number', 'string', 'boolean', 'color', 'zip', 'case', 'array']],
            'json-body': [],
            'css-unit': [['number', 'string']],
            'css-margin': [['number', 'string'], ['number', 'string'], ['number', 'string'], ['number', 'string']],
            'css-padding': [['number', 'string'], ['number', 'string'], ['number', 'string'], ['number', 'string']],
            'css-width': [['number', 'string']],
            'css-height': [['number', 'string']],
            'css-font-size': [['number', 'string']],
            'css-display': [],
            'css-color': [['color', 'string']],
            'css-text': [],
            'css-join': [['css', 'string']],
            not: [['boolean']],
            and: [['boolean'], ['boolean']],
            or: [['boolean'], ['boolean']],
            // Fallback is type-preserving, so DOM Element references must be
            // accepted on both value inputs as well as the existing scalar /
            // structured types.  Without this, the output type could already
            // be inferred as `element`, but the editor rejected the wire at
            // the input compatibility check.
            fallback: [['number', 'string', 'boolean', 'color', 'zip', 'css', 'array', 'element'], ['number', 'string', 'boolean', 'color', 'zip', 'css', 'array', 'element']],
            'fallback-event': [['number', 'string', 'boolean', 'color', 'zip', 'css', 'array', 'element'], ['number', 'string', 'boolean', 'color', 'zip', 'css', 'array', 'element'], ['number']],
            wait: [['number', 'string', 'boolean', 'case', 'color', 'zip', 'css', 'css-unit', 'array', 'element', 'event', 'action', 'query', 'dbconn'], ['number']],
            clamp: [['number'], ['number'], ['number']],
            'min-val': [['number'], ['number']],
            'max-val': [['number'], ['number']],
            math: [['number']],
            operator: [['number'], ['number']],
            comparison: [['number'], ['number']],
            logic: [['boolean'], ['number', 'string', 'boolean', 'color', 'zip', 'css'], ['number', 'string', 'boolean', 'color', 'zip', 'css']],
            'memory-write-number': [['number'], ['boolean']],
            'memory-write-string': [['string'], ['boolean']],
            'memory-write-boolean': [['boolean'], ['boolean']],
            'memory-read-number': [],
            'memory-read-string': [],
            'memory-read-boolean': [],
            'memory-has': [],
            'memory-delete': [['boolean']],
            'memory-increment': [['boolean']],
            'memory-array-append': [['number', 'string', 'boolean', 'color', 'zip', 'css'], ['boolean']],
            'memory-array-remove': [['number', 'string', 'boolean', 'color', 'zip', 'css'], ['boolean']],
            'memory-array-read': [],
            'event-element': [],
            'event-id': [],
            'event-processor': [['event'], ['string', 'number', 'boolean', 'color', 'zip', 'array', 'element']],
            'action-required': [['action'], ['boolean']],
            'action-min': [['action'], ['number']],
            'action-max': [['action'], ['number']],
            'action-length': [['action'], ['number'], ['number']],
            'action-regex': [['action'], ['string']],
            'action-add-class': [['action'], ['string']],
            'action-remove-class': [['action'], ['string']],
            'action-toggle-class': [['action'], ['string']],
            // New action nodes — input0 = action chain, input1 = value
            'action-set-text': [['action'], ['string']],
            'action-set-html': [['action'], ['string']],
            'action-set-value': [['action'], ['number', 'string', 'boolean']],
            'action-set-attr': [['action'], ['string', 'number', 'boolean']],
            'action-set-style': [['action'], ['string', 'css', 'css-unit']],
            'action-set-visibility': [['action']],
            'action-enable': [['action']],
            'action-disable': [['action']],
            'action-focus': [['action']],
            'action-scroll-to': [['action']],
            'action-notify': [['action'], ['string']],
            'action-redirect': [['action'], ['string']],
            'action-trigger-event': [['action'], ['string']],
            'action-if': [['action'], ['boolean']],
            // New event nodes — no inputs
            'event-hover': [],
            'event-scroll': [],
            'event-page-load': [],
            'event-timer': [],
            'event-custom': [],
            // Event combinators: two Event inputs each
            'event-or': [['event'], ['event']],
            'event-and': [['event'], ['event']],
            // Action -> its trigger is an Event VALUE (a plain event, or an
            // event-or/event-and combinator), not a DOM eventType + target
            // like action-event
            'action-event-gate': [['action'], ['event']],
            'node-branch': [['boolean'], ['number', 'string', 'boolean', 'color', 'zip', 'array', 'element'], ['number', 'string', 'boolean', 'color', 'zip', 'array', 'element']],
            'switch-branch': [['number', 'string', 'boolean', 'color', 'zip', 'array', 'element'], ['number', 'string', 'boolean', 'color', 'zip', 'array', 'element'], ['case']],
            // New array nodes. `element` is a first-class array item type
            // (Array<element> from Get Children), so every pin that carries an
            // array *item* accepts it alongside the primitive item types.
            'array-map': [['array'], ['number', 'string', 'boolean', 'color', 'zip', 'element']],
            'array-filter': [['array'], ['boolean']],
            'array-reduce': [['array']],
            'array-sum': [['number']],
            'array-product': [['number']],
            'array-find': [['array'], ['number', 'string', 'boolean', 'element']],
            'array-for-each': [['array']],
            'array-for-each-context': [['array']],
            'array-for-each-multi': [['array']],
            'array-collect': [['number', 'string', 'boolean', 'color', 'zip', 'element']],
            'array-contains': [['array'], ['number', 'string', 'boolean', 'element']],
            'array-length': [['array']],
            'array-merge': [['array'], ['array']],
            'array-unique': [['array']],
            'array-get-index': [['array'], ['number']],
            'array-first-event': [['event'], ['number', 'string', 'boolean', 'color', 'zip', 'element']],
            'array-event-aggregate': [['event']],
            // form-data's only pin (Element, input0) is handled by the
            // Element-pin special case above, not this table.
            'send-email': [['string'], ['string'], ['string'], ['event']],
        };

        if (element.type === 'array-for-each-multi') {
            return inputIndex < Math.min(5, Math.max(1, Number(element.data?.arrayMultiCount) || 1)) ? ['array'] : ['number'];
        }
        const accepted = acceptedByIndex[element.type] || [];
        const resolved = accepted[inputIndex] || accepted[accepted.length - 1] || ['number'];
        return resolved as Array<'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'event' | 'array' | 'action' | 'element' | 'query' | 'dbconn'>;
    };

    // Used by getInputCount, which node-height math calls during render.
    const isMainInputType = INPUT_MAIN_TYPES.has(mainElementType);

    const getInputCount = (element: CanvasElement): number => {
        const incomingConnections = connectionsByTargetElement.get(element.id) || [];
        if (element.type === 'number') return 0;
        if (element.type === 'constant-boolean') return 0;
        if (element.type === 'constant-string') return 0;
        if (element.type === 'element') return 0;
        if (element.type === 'element-id') return 0;
        if (element.type === 'element-ref') return 0;
        if (element.type === 'element-property') return 1;
        if (element.type === 'get-children') return 1;
        if (element.type === 'find-child') return 2; // Element + Selector
        if (element.type === 'raw-html') {
            return selectedRawHtmlSlots(analyzeRawHtmlCached(String(element.data?.rawHtml || '')).slots, element.data?.rawHtmlSlots).length;
        }
        if (element.type === 'set-parent') return 3; // Element, Parent, Trigger
        if (element.type === 'clone-element') return 2; // Element, Trigger
        if (element.type === 'elements-by-class') return 2; // Class, Scope
        if (DEBUG_NODE_TYPES.has(element.type)) return 2; // Value, Trigger
        if (element.type === 'memory-read-number') return 0;
        if (element.type === 'memory-read-string') return 0;
        if (element.type === 'memory-read-boolean') return 0;
        if (element.type === 'memory-write-number') return 2;
        if (element.type === 'memory-write-string') return 2;
        if (element.type === 'memory-write-boolean') return 2;
        if (element.type === 'memory-has') return 0;
        if (element.type === 'memory-delete') return 1; // optional Trigger input pin
        if (element.type === 'memory-increment') return 1; // optional Trigger input pin
        if (element.type === 'memory-array-append') return 2; // Item, optional Trigger
        if (element.type === 'memory-array-remove') return 2; // Item, optional Trigger
        if (element.type === 'memory-array-read') return 0;
        if (element.type === 'event-element') return 1; // optional Element input pin
        if (element.type === 'event-id') return 1; // optional Element input pin
        if (element.type === 'event-processor') return 2;
        if (element.type === 'not') return 1;
        if (element.type === 'and') return 2;
        if (element.type === 'or') return 2;
        if (element.type === 'fallback') return 2;
        if (element.type === 'fallback-event') return 3; // Main, Fallback, Hold (ms)
        if (element.type === 'wait') return 2; // Value, milliseconds
        if (element.type === 'condition') return 2;
        if (element.type === 'regex') return 1;
        if (element.type === 'concat') return 2;
        if (element.type === 'cut-a') return 2;
        if (element.type === 'cut-b') return 2;
        if (element.type === 'cut-c') return 3;
        if (element.type === 'string-count-chars') return 1;
        if (element.type === 'string-count-words') return 1;
        if (element.type === 'string-find-start') return 2;
        if (element.type === 'string-find-end') return 2;
        if (element.type === 'string-to-number') return 1;
        if (element.type === 'number-to-string') return 1;
        if (element.type === 'bool-count') {
            const connectedInputIndexes = Array.from(new Set(incomingConnections
                .filter(c => c.toInput.startsWith('input'))
                .map(c => getInputIndex(c.toInput))
                .filter(i => !Number.isNaN(i))
            ));
            const highestConnectedIndex = connectedInputIndexes.length > 0 ? Math.max(...connectedInputIndexes) : -1;
            return Math.max(1, highestConnectedIndex + 1);
        }
        if (element.type === 'color') return 0;
        if (element.type === 'gradient') return getGradientColorCount(element) + 1;
        if (element.type === 'custom-node') {
            if (element.data?.customNodeTypeCarrier) return 0;
            const schema = Array.isArray(element.data?.customInputSchema) && element.data.customInputSchema.length > 0
                ? element.data.customInputSchema
                : getCustomNodeInputSchema(element.data?.customNodeId);
            return schema.length;
        }
        if (element.type === 'unzip') return 1;
        if (element.type === 'math') return 1;
        if (element.type === 'case-range') return connections.some(c => c.fromId === element.id && elements.find(candidate => candidate.id === c.toId)?.type === 'switch-branch') ? 2 : 3;
        if (element.type === 'case-value') return connections.some(c => c.fromId === element.id && elements.find(candidate => candidate.id === c.toId)?.type === 'switch-branch') ? 1 : 2;
        if (element.type === 'case-default') return 1;
        if (element.type === 'switch') {
            const defaultCaseConnection = incomingConnections.find((connection) => {
                if (getInputIndex(connection.toInput) <= 0) {
                    return false;
                }
                return elements.find((candidate) => candidate.id === connection.fromId)?.type === 'case-default';
            });
            if (defaultCaseConnection) {
                return getInputIndex(defaultCaseConnection.toInput) + 1;
            }
            const connectedCaseIndexes = Array.from(new Set(incomingConnections
                .filter(c => c.toInput.startsWith('input') && getInputIndex(c.toInput) > 0)
                .map(c => getInputIndex(c.toInput))
                .filter(i => !Number.isNaN(i))
            ));
            const highestConnectedIndex = connectedCaseIndexes.length > 0 ? Math.max(...connectedCaseIndexes) : 0;
            // Keep one empty Case pin after the last connected case so users can
            // continue branching without changing a setting first.
            return Math.max(2, highestConnectedIndex + 2);
        }
        if (element.type === 'switch-branch') {
            const caseConnections = incomingConnections.filter(c => c.toInput.startsWith('input') && getInputIndex(c.toInput) >= 2);
            const defaultConnection = caseConnections.find(c => elements.find(candidate => candidate.id === c.fromId)?.type === 'case-default');
            if (defaultConnection) return Math.max(3, getInputIndex(defaultConnection.toInput) + 1);
            const highestCaseIndex = caseConnections.reduce((max, connection) => Math.max(max, getInputIndex(connection.toInput)), 2);
            return Math.max(3, highestCaseIndex + 2);
        }
        if (element.type === 'node') return 3;
        if (element.type === 'node-branch') return 2;
        if (element.type === 'calculation') {
            const connectedInputIndexes = Array.from(new Set(connections
                .filter(c => c.toId === element.id && c.toInput.startsWith('input'))
                .map(c => getInputIndex(c.toInput))
                .filter(i => !Number.isNaN(i))
            ));
            const highestConnectedIndex = connectedInputIndexes.length > 0 ? Math.max(...connectedInputIndexes) : -1;
            return Math.max(1, highestConnectedIndex + 2);
        }
        if (element.type === 'main') {
            if (customNodeMode) {
                const connectedInputIndexes = Array.from(new Set(connections
                    .filter(c => c.toId === element.id && c.toInput.startsWith('input'))
                    .map(c => getInputIndex(c.toInput))
                    .filter(i => !Number.isNaN(i))
                ));
                const highestConnectedIndex = connectedInputIndexes.length > 0 ? Math.max(...connectedInputIndexes) : -1;
                return Math.max(1, highestConnectedIndex + 1);
            }
            if (mainElementType === 'logic') {
                const targets = Array.isArray(element.data?.logicTargets) ? element.data.logicTargets : [''];
                return Math.max(1, targets.length) * 4;
            }
            return isMainInputType ? 4 : 3;
        }
        if (element.type === 'constant' || element.type === 'variable') return 0;
        // Non-custom-node mode: Element target pin + Value pin only now.
        // Background/Color/Disabled/CSS were removed -- that functionality
        // is provided entirely by the Action System (action-set-style/
        // action-enable/action-disable) wired through the Output's own
        // "actions" fan-out (its output0 pin, unrelated to this input
        // count). Value is kept: it's the primary mechanism the whole
        // product uses for the common "compute a value, display it" case
        // with no event involved at all, not a rarely-used legacy pin.
        // Custom-node mode is untouched: those 5 slots are still the
        // editable zip-output field labels for the (separate, PRO)
        // custom-node-template feature.
        if (element.type === 'output') return customNodeMode ? outputPropertyNames.length : 2;
        if (element.type === 'clamp') return 3;
        if (element.type === 'min-val' || element.type === 'max-val') return 2;
        if (element.type === 'string-split') return 1;
        if (element.type === 'string-replace') return 1;
        if (element.type === 'string-trim' || element.type === 'string-upper' || element.type === 'string-lower') return 1;
        if (element.type === 'string-includes') return 2;
        if (element.type === 'number-parse') return 1;
        if (element.type === 'number-to-base') return 1;
        if (element.type === 'multi-concat') {
            return Number.isFinite(Number(element.data?.inputCount)) ? Math.max(2, Math.min(8, Number(element.data.inputCount))) : 3;
        }
        if (element.type === 'object-build') {
            return Number.isFinite(Number(element.data?.inputCount)) ? Math.max(1, Math.min(8, Number(element.data?.inputCount))) : 3;
        }
        if (element.type === 'json-body') return 0;
        if (element.type === 'css-join') {
            return Number.isFinite(Number(element.data?.inputCount)) ? Math.max(2, Math.min(8, Number(element.data.inputCount))) : 3;
        }
        if (element.type === 'css-unit') return 1;
        if (element.type === 'css-margin') return 4;
        if (element.type === 'css-padding') return 4;
        if (element.type === 'css-width') return 1;
        if (element.type === 'css-height') return 1;
        if (element.type === 'css-font-size') return 1;
        if (element.type === 'css-display') return 0;
        if (element.type === 'css-color') return 1;
        if (element.type === 'css-text') return 0;
        if (element.type === 'array') return 0;
        if (element.type === 'array-push') return 2;
        if (element.type === 'array-pop') return 1;
        if (element.type === 'array-sort') return 1;
        if (element.type === 'array-remove-index') return 2;
        if (element.type === 'array-replace-index') return 3;
        if (element.type === 'array-get-index') return 2;
        if (element.type === 'array-first-event') return 2;
        if (element.type === 'array-event-aggregate') return 1;
        if (element.type === 'action-event') return 2; // input0: attach-to-parent ('action'); input1: optional Element pin
        if (element.type === 'action-block') return 1;
        if (element.type === 'action-if') return 2;
        if (element.type === 'action-required') return 2;
        if (element.type === 'action-min' || element.type === 'action-max') return 2;
        if (element.type === 'action-length') return 3;
        if (element.type === 'action-regex') return 2;
        if (element.type === 'action-add-class' || element.type === 'action-remove-class' || element.type === 'action-toggle-class') return 2;
        // New action nodes — all accept 1 action input + optional value inputs
        if (element.type === 'action-set-text') return 2;      // action + text value
        if (element.type === 'action-set-html') return 2;      // action + html value
        if (element.type === 'action-set-value') return 2;     // action + value
        if (element.type === 'action-set-attr') return 2;      // action + attr value
        if (element.type === 'action-set-style') return 2;     // action + style value
        if (element.type === 'action-set-visibility') return 1; // action only
        if (element.type === 'action-enable') return 1;
        if (element.type === 'action-disable') return 1;
        if (element.type === 'action-focus') return 1;
        if (element.type === 'action-scroll-to') return 1;
        if (element.type === 'action-notify') return 2;
        if (element.type === 'action-redirect') return 2;
        if (element.type === 'action-trigger-event') return 2;
        // Action -> its trigger is a wired Event VALUE, not a DOM event type
        if (element.type === 'action-event-gate') return 2; // action + Trigger event
        // New event nodes
        if (element.type === 'event-hover') return 1; // optional Element input pin
        if (element.type === 'event-scroll') return 1; // optional Element input pin
        if (element.type === 'event-page-load') return 0;
        if (element.type === 'event-timer') return 0;
        if (element.type === 'event-custom') return 0;
        // Event combinators: two Event inputs each
        if (element.type === 'event-or') return 2;
        if (element.type === 'event-and') return 2;
        // New array nodes
        if (element.type === 'array-map') return 2;        // array + formula/value
        if (element.type === 'array-filter') return 2;     // array + condition
        if (element.type === 'array-reduce') return 1;     // array
        if (element.type === 'array-sum' || element.type === 'array-product') return 1; // loop value
        if (element.type === 'array-find') return 2;       // array + condition value
        if (element.type === 'array-for-each') return 1;   // array
        if (element.type === 'array-for-each-context') return 1; // array
        if (element.type === 'array-for-each-multi') return Math.min(5, Math.max(1, Number(element.data?.arrayMultiCount) || 1));
        if (element.type === 'array-collect') return 1;    // single item to collect
        if (element.type === 'array-contains') return 2;   // array + search value
        if (element.type === 'array-length') return 1;     // array
        if (element.type === 'array-merge') return 2;      // array a + array b
        if (element.type === 'array-unique') return 1;     // array
        if (element.type === 'image-from-link') return 1;
        if (element.type === 'image-from-element') return 1;
        if (element.type === 'api-request') return 2; // URL, optional Body
        if (element.type === 'api-status') return 2; // URL, optional Body
        if (element.type === 'api-field') return 2;
        if (element.type === 'api-list-mapper') return 1;
        if (element.type === 'form-data') return 1; // optional Element input pin (the <form>)
        if (element.type === 'send-email') return 4; // Recipient, Subject, Message, Trigger
        if (element.type === 'db-connect') return 0;
        if (element.type === 'db-table') return 1; // Connection (from DB Connect)
        if (element.type === 'db-fields' || element.type === 'db-join' || element.type === 'db-sort') return 1; // Query
        if (element.type === 'db-filter') return 2; // Query, Value
        if (element.type === 'db-select') return 3; // Query, Limit, Offset
        if (element.type === 'db-insert' || element.type === 'db-update') {
            // Query + one value pin per chosen column + Trigger
            return 2 + (Array.isArray(element.data?.dbColumns) ? element.data.dbColumns.length : 0);
        }
        if (element.type === 'db-delete') return 2; // Query, Trigger
        if (element.type === 'chart-data') return 2;
        if (element.type === 'operator' || element.type === 'comparison' || element.type === 'logic') return 2;
        return 1;
    };

    // ── Element Property helpers (Single / All / Custom) ───────────────────────
    const getElementPropertyMode = (element: CanvasElement): ElementPropertyMode => {
        const mode = element.data?.elementPropertyMode;
        return mode === 'all' || mode === 'custom' ? mode : 'single';
    };

    // Live-detected properties for a node, minus NodeLogic's internal resolution
    // attributes (kept out of the automatic "All" list).
    const getAutoDetectedProperties = (nodeId: string): DetectedElementProperty[] =>
        (elementPropertyDetectionsRef.current[nodeId] || []).filter(
            (property) => !isInternalResolutionAttr(property.key)
        );

    const getAutoDetectedPropertyKeys = (nodeId: string): string[] =>
        getAutoDetectedProperties(nodeId).map((property) => property.key);

    // Ordered list of property keys, one per output pin (see
    // elementPropertyOrderedKeys in elementPropertyModel for the mode rules).
    const resolveElementPropertyOrderedKeys = (element: CanvasElement): string[] =>
        elementPropertyOrderedKeys(element.data, getAutoDetectedPropertyKeys(element.id));

    const getElementPropertyKeyType = (
        element: CanvasElement,
        key: string
    ): 'number' | 'string' | 'boolean' => {
        if (!key) return 'string';
        const selectedEntry = Array.isArray(element.data?.elementPropertySelected)
            ? element.data.elementPropertySelected.find((entry) => entry?.key === key)
            : null;
        if (selectedEntry?.type === 'number' || selectedEntry?.type === 'string' || selectedEntry?.type === 'boolean') {
            return selectedEntry.type;
        }
        const detected = (elementPropertyDetectionsRef.current[element.id] || []).find(
            (property) => property.key === key
        );
        if (detected) return detected.type;
        if (getElementPropertyMode(element) === 'single') {
            const legacyType = element.data?.elementPropertyType;
            return legacyType === 'string' || legacyType === 'boolean' || legacyType === 'number'
                ? legacyType
                : 'number';
        }
        return 'string';
    };

    // ── Get Children helpers (Single / All / Custom + Child / Children) ────────
    const getGetChildrenDetectedChildren = (nodeId: string): DetectedChild[] =>
        elementChildrenDetectionsRef.current[nodeId] || [];
    
    const getGetChildrenCommonality = (nodeId: string): Map<number, 'common' | 'partial'> => {
        const commonality = new Map<number, 'common' | 'partial'>();
        const node = elements.find(el => el.id === nodeId);
        if (!node || node.type !== 'get-children') return commonality;
        
        // Check if connected to For Each
        const inputConn = connections.find(c => c.toId === nodeId && c.toInput === 'input0');
        const inputSource = inputConn ? elements.find(e => e.id === inputConn.fromId) : null;
        if (!inputSource || (inputSource.type !== 'array-for-each' && inputSource.type !== 'array-for-each-context' && inputSource.type !== 'array-for-each-multi')) return commonality;
        
        // Get For Each array source
        const arrayConn = connections.find(c => c.toId === inputSource.id && c.toInput === 'input0');
        const arraySource = arrayConn ? elements.find(e => e.id === arrayConn.fromId) : null;
        if (!arraySource) return commonality;
        
        // Collect all source elements
        const sourceElements: HTMLElement[] = [];
        if (arraySource.type === 'array-push') {
            // Get all pushed elements (input2, input3, input4...)
            connections
                .filter(c => c.toId === arraySource.id && c.toInput.startsWith('input') && getInputIndex(c.toInput) >= 2)
                .sort((a, b) => getInputIndex(a.toInput) - getInputIndex(b.toInput))
                .forEach(conn => {
                    const sourceEl = elements.find(e => e.id === conn.fromId);
                    const preview = resolveNodeOutputPreviewElement(sourceEl, parsePinIndex(conn.fromOutput), 0);
                    if (preview) sourceElements.push(preview);
                });
        }
        
        if (sourceElements.length < 2) return commonality;
        
        // Analyze children from all elements
        const childrenByElement = sourceElements.map(el => {
            const children = Array.from(el.children).filter(child => child.nodeType === 1) as HTMLElement[];
            return children.map(child => ({
                tag: child.tagName.toLowerCase(),
                id: child.id,
                classes: Array.from(child.classList).sort().join(' ')
            }));
        });
        
        // Build index map for first element
        const firstChildren = childrenByElement[0] || [];
        firstChildren.forEach((child, index) => {
            // Check if this child structure exists in ALL other elements at same index
            const isCommon = childrenByElement.slice(1).every(otherChildren => {
                const otherChild = otherChildren[index];
                return otherChild &&
                    otherChild.tag === child.tag &&
                    otherChild.id === child.id &&
                    otherChild.classes === child.classes;
            });
            commonality.set(index, isCommon ? 'common' : 'partial');
        });
        
        return commonality;
    };

    const getGetChildrenDetectedCount = (nodeId: string): number =>
        getGetChildrenDetectedChildren(nodeId).length;

    // ── Form Data helper (live-detected form fields, one output pin each) ──────
    const getAutoDetectedFormFields = (nodeId: string): DetectedFormField[] =>
        formFieldDetectionsRef.current[nodeId] || [];

    // Nodes whose output pin count is dynamic (mode / selection / live detection).
    const DYNAMIC_OUTPUT_NODE_TYPES: ReadonlySet<CanvasElement['type']> = new Set([
        'element-property',
        'get-children',
        'find-child',
        'unzip',
    ] as CanvasElement['type'][]);

    // Nodes whose output pin *type* (array vs element) can flip on a config
    // change and must invalidate now-incompatible connections. element-property
    // keeps count-only pruning (its scalar type is lenient by design).
    const TYPE_FLIP_OUTPUT_NODE_TYPES: ReadonlySet<CanvasElement['type']> = new Set([
        'get-children',
        'find-child',
        'unzip',
    ] as CanvasElement['type'][]);

    // Drop connections that originate from a dynamic-output node when, after a
    // mode / selection / detection change, the source pin no longer exists (all
    // dynamic nodes) OR — for type-flip nodes — its type is no longer compatible
    // with the target input (e.g. Get Children switched from Children/array to
    // Single/element while wired to For Each). Valid connections and every
    // non-dynamic node are preserved.
    const pruneStaleDynamicOutputConnections = (
        nextElements: CanvasElement[],
        nextConnections: Connection[]
    ): Connection[] => {
        const dynamicById = new Map<string, CanvasElement>();
        nextElements.forEach((element) => {
            if (DYNAMIC_OUTPUT_NODE_TYPES.has(element.type)) {
                dynamicById.set(element.id, element);
            }
        });
        if (dynamicById.size === 0) return nextConnections;
        const byId = new Map(nextElements.map((element) => [element.id, element]));
        return nextConnections.filter((connection) => {
            const sourceElement = dynamicById.get(connection.fromId);
            if (!sourceElement) return true;
            const outputIndex = Number.parseInt(
                String(connection.fromOutput || '').replace(/^output/i, ''),
                10
            );
            if (!Number.isFinite(outputIndex) || outputIndex < 0) return true;
            if (sourceElement.type === 'unzip' && isUnzipRemapPending(sourceElement)) return true;
            // Unknown is not "changed": never drop a wire because the schema it
            // depends on has not finished loading (or failed to load).
            if (sourceElement.type === 'unzip' && isUnzipDbSchemaPending(sourceElement)) return true;
            if (outputIndex >= getOutputCount(sourceElement)) return false;
            if (!TYPE_FLIP_OUTPUT_NODE_TYPES.has(sourceElement.type)) return true;
            // An Unzip whose schema is unknown right now (no live detection,
            // no snapshot -- e.g. a graph saved before snapshots existed,
            // opened without the form in the preview) reports a placeholder
            // 'number' type; that must not be treated as a real type change
            // that "invalidates" its existing wires.
            if (sourceElement.type === 'unzip' && !getUnzipKnownSchema(sourceElement)) {
                const unzipSource = resolveInput0Source(sourceElement);
                if (unzipSource && isUnzipSnapshotSource(unzipSource.source.type, unzipSource.outputIndex)) {
                    return true;
                }
            }
            const targetElement = byId.get(connection.toId);
            if (!targetElement) return true;
            const targetInputIndex = getInputIndex(connection.toInput);
            if (!Number.isFinite(targetInputIndex) || targetInputIndex < 0) return true;
            return arePinTypesCompatible(
                getOutputPinType(sourceElement, outputIndex),
                getAcceptedTypesForPin(targetElement, targetInputIndex)
            );
        });
    };

    // Highest output-pin index a node still has a live outgoing connection on,
    // + 1 (0 when it has none).
    const connectedOutputPinFloor = (elementId: string): number => {
        let floor = 0;
        (connectionsRef.current || []).forEach((connection) => {
            if (connection.fromId !== elementId) return;
            const match = /output(\d+)/i.exec(String(connection.fromOutput || ''));
            if (match) floor = Math.max(floor, Number(match[1]) + 1);
        });
        return floor;
    };

    // A dynamic-output node's pin count is normally exact (Single = 1; Custom =
    // the persisted selection length). Only the "All" modes derive it from live
    // preview-DOM detection, which is 0 on a headless save (no Elementor preview
    // iframe) and would otherwise make pruneStaleDynamicOutputConnections delete
    // every wire out of the node. For those — and ONLY those — clamp the count
    // up to the wiring that already exists, so a connected pin survives a
    // transient loss of detection. Config-driven shrinks (Single/Custom) are
    // left exact so their now-orphaned wires still prune.
    const isDetectionDrivenOutputCount = (element: CanvasElement): boolean => {
        if (element.type === 'element-property') {
            return getElementPropertyMode(element) === 'all';
        }
        if (element.type === 'get-children') {
            return (
                readGetChildrenMode(element.data) === 'all' &&
                readGetChildrenReturnAs(element.data) === 'child'
            );
        }
        // Unzip's schema is only live-detected (and thus at risk of a
        // transient 0 on a headless save) when it's unpacking a Form Data
        // node's Data output -- the ordinary custom-node-schema path already
        // persists customOutputSchema once and isn't detection-driven.
        if (element.type === 'unzip') {
            return !Array.isArray(element.data?.customOutputSchema) || element.data.customOutputSchema.length === 0;
        }
        return false;
    };

    // Resolves what a node's input0 pin is wired FROM -- its source element
    // AND which of the source's own output pins, or null when unwired. A
    // small, broadly-accessible helper for the height/pin-count functions
    // defined up here, which run long before the compiler's own
    // (differently-scoped) getConnectionForInput.
    const resolveInput0Source = (element: CanvasElement): { source: CanvasElement; outputIndex: number } | null => {
        const connection = connectionsRef.current.find(
            (candidate) => candidate.toId === element.id && candidate.toInput === 'input0'
        );
        if (!connection) return null;
        const source = elementsRef.current.find((candidate) => candidate.id === connection.fromId);
        if (!source) return null;
        const outputIndex = Number.parseInt(String(connection.fromOutput || '').replace(/^output/i, ''), 10);
        return { source, outputIndex: Number.isFinite(outputIndex) ? outputIndex : 0 };
    };

    // Unzip's per-field schema when its input0 traces back to a node whose
    // zip output has a KNOWN field layout -- one entry per field, named by
    // the field's real id (not a positional o0/field-1 convention key) --
    // instead of Unzip's original single-value-by-index design, which only
    // ever worked for a custom-node's own declared, positionally-keyed zip
    // shape. Two kinds of "known" here:
    //   - form-data (its Data/output0 only): LIVE-detected form fields,
    //     nested one level under `.values` in the runtime object.
    //   - send-email / api-status (their one zip output): a FIXED, static
    //     field list matching their runtime return shape exactly (see
    //     __nodeSendEmail / __nodeApiStatus in frontend.js) -- these never
    //     need live detection, the shape never changes.
    // `nestedUnder`, when set, is the one property name the compiler must
    // read through before indexing by field id (see the 'unzip' compiler
    // case) -- unset means the fields sit directly on the zip value itself.
    // DB Select whose Rows feed this For Each (following array ops that keep
    // the items as they are), or ''.
    const resolveForEachDbSelectId = (forEachId: string): string => {
        const ITEM_PRESERVING = new Set(['array-filter', 'array-sort', 'array-remove-index', 'array-unique', 'array-pop', 'array-push', 'array-merge', 'array-replace-index']);
        let nodeId = forEachId;
        for (let hop = 0; hop < 12; hop++) {
            const conn = connectionsRef.current.find((c) => c.toId === nodeId && c.toInput === 'input0');
            if (!conn) return '';
            const source = elementsRef.current.find((e) => e.id === conn.fromId);
            if (!source) return '';
            // (pin parsed inline: this runs during render, above parsePinIndex)
            if (source.type === 'db-select') return (Number.parseInt(String(conn.fromOutput || '').replace(/^output/i, ''), 10) || 0) === 0 ? source.id : '';
            if (!ITEM_PRESERVING.has(source.type)) return '';
            nodeId = source.id;
        }
        return '';
    };

    const getUnzipSchemaForSource = (
        sourceType: CanvasElement['type'] | undefined,
        sourceId: string | undefined,
        sourceOutputIndex: number
    ): { fields: ArrayItemSchemaField[]; nestedUnder?: string } | null => {
        if (sourceType === 'form-data' && sourceOutputIndex === 0 && sourceId) {
            const fields: ArrayItemSchemaField[] = getAutoDetectedFormFields(sourceId).map((field) => ({
                id: field.name,
                label: field.name,
                type: field.type === 'boolean' ? 'boolean' : field.type === 'array' ? 'zip' : 'string',
            }));
            return fields.length > 0 ? { fields, nestedUnder: 'values' } : null;
        }
        if (sourceType === 'send-email' && sourceOutputIndex === 0) {
            return {
                fields: [
                    { id: 'sending', label: 'Sending', type: 'boolean' },
                    { id: 'ok', label: 'Ok', type: 'boolean' },
                    { id: 'error', label: 'Error', type: 'string' },
                ],
            };
        }
        if (sourceType === 'db-select' && sourceOutputIndex === 1) {
            const fields = getDbSelectSchema(String(sourceId || ''), elementsRef.current, connectionsRef.current);
            return fields.length > 0 ? { fields } : null;
        }
        if (sourceType === 'array-for-each' && sourceOutputIndex === 0 && sourceId) {
            // The loop item of a For Each over DB Select's Rows (directly or
            // through item-preserving array ops) is one row: its columns.
            const selectId = resolveForEachDbSelectId(sourceId);
            if (!selectId) return null;
            const fields = getDbSelectSchema(selectId, elementsRef.current, connectionsRef.current);
            return fields.length > 0 ? { fields } : null;
        }
        if (sourceType === 'db-select' && sourceOutputIndex === 3) {
            return {
                fields: [
                    { id: 'ok', label: 'Ok', type: 'boolean' },
                    { id: 'loading', label: 'Loading', type: 'boolean' },
                    { id: 'error', label: 'Error', type: 'string' },
                    { id: 'count', label: 'Count', type: 'number' },
                ],
            };
        }
        if ((sourceType === 'db-insert' || sourceType === 'db-update' || sourceType === 'db-delete') && sourceOutputIndex === 0) {
            return {
                fields: [
                    { id: 'sending', label: 'Sending', type: 'boolean' },
                    { id: 'ok', label: 'Ok', type: 'boolean' },
                    { id: 'error', label: 'Error', type: 'string' },
                    { id: 'affectedRows', label: 'Affected Rows', type: 'number' },
                    { id: 'insertId', label: 'Insert ID', type: 'number' },
                ],
            };
        }
        if (sourceType === 'api-status' && sourceOutputIndex === 0) {
            return {
                fields: [
                    { id: 'ok', label: 'Ok', type: 'boolean' },
                    { id: 'status', label: 'Status', type: 'number' },
                    { id: 'statusText', label: 'Status Text', type: 'string' },
                    { id: 'error', label: 'Error', type: 'string' },
                    { id: 'loading', label: 'Loading', type: 'boolean' },
                ],
            };
        }
        return null;
    };

    // Sources whose field layout is only known through LIVE detection (form
    // fields in the preview, DB columns fetched asynchronously). Unzip keeps a
    // snapshot of it so its pins, pin types, wires and compiled formula don't
    // collapse whenever that detection is momentarily unavailable -- editor
    // just opened, Elementor without its preview, a save in between.
    const isUnzipSnapshotSource = (sourceType: CanvasElement['type'] | undefined, outputIndex: number): boolean =>
        (sourceType === 'form-data' && outputIndex === 0)
        || (sourceType === 'db-select' && outputIndex === 1)
        || (sourceType === 'array-for-each' && outputIndex === 0);

    // An Unzip's live field list differs from its snapshot (e.g. DB Fields
    // changed which columns a row has): its wires are about to be moved to
    // their fields' new pins by the snapshot effect -- until then nothing
    // may prune them by their stale pin index.
    // A DB-backed Unzip's pin TYPES come from column metadata that arrives
    // asynchronously (and can fail). Until every table of its query chain is
    // loaded, those columns read as a placeholder 'string' -- which must never
    // be mistaken for a real type change that invalidates (prunes) its wires.
    const isUnzipDbSchemaPending = (element: CanvasElement): boolean => {
        const resolved = resolveInput0Source(element);
        if (!resolved) return false;
        let selectId = '';
        if (resolved.source.type === 'db-select' && resolved.outputIndex === 1) selectId = resolved.source.id;
        else if (resolved.source.type === 'array-for-each' && resolved.outputIndex === 0) selectId = resolveForEachDbSelectId(resolved.source.id);
        if (!selectId) return false;
        const chain = resolveDbChain(selectId, elementsRef.current, connectionsRef.current);
        if (!chain.table) return false;
        const byId = new Map(elementsRef.current.map((node) => [node.id, node]));
        const tables = [chain.table, ...chain.chainIds
            .map((id) => byId.get(id))
            .filter((node): node is CanvasElement => Boolean(node) && node!.type === 'db-join')
            .map((node) => String(node.data?.dbJoinTable || ''))
            .filter(Boolean)];
        return tables.some((table) => !Array.isArray(dbColumnsRef.current[dbColumnsCacheKey(chain.connectionId, chain.database, table)]));
    };

    const isUnzipRemapPending = (element: CanvasElement): boolean => {
        const snapshot = element.data?.unzipSchemaSnapshot;
        if (!snapshot || !Array.isArray(snapshot.fields)) return false;
        const resolved = resolveInput0Source(element);
        if (!resolved || snapshot.sourceId !== resolved.source.id || snapshot.sourceOutputIndex !== resolved.outputIndex) return false;
        const live = getUnzipSchemaForSource(resolved.source.type, resolved.source.id, resolved.outputIndex);
        if (!live) return false;
        return live.fields.map((field) => field.id).join('\u0001') !== snapshot.fields.map((field) => field.id).join('\u0001');
    };

    // Live schema when it can be detected right now; otherwise the snapshot
    // persisted on this Unzip for the SAME source node + output pin.
    const resolveUnzipSchema = (
        element: CanvasElement,
        sourceType: CanvasElement['type'] | undefined,
        sourceId: string | undefined,
        sourceOutputIndex: number
    ): { fields: ArrayItemSchemaField[]; nestedUnder?: string } | null => {
        const live = getUnzipSchemaForSource(sourceType, sourceId, sourceOutputIndex);
        if (live) return live;
        const snapshot = element.data?.unzipSchemaSnapshot;
        if (
            snapshot
            && isUnzipSnapshotSource(sourceType, sourceOutputIndex)
            && snapshot.sourceId === sourceId
            && snapshot.sourceOutputIndex === sourceOutputIndex
            && Array.isArray(snapshot.fields)
            && snapshot.fields.length > 0
        ) {
            return { fields: snapshot.fields, nestedUnder: snapshot.nestedUnder };
        }
        return null;
    };

    const getUnzipKnownSchema = (element: CanvasElement): { fields: ArrayItemSchemaField[]; nestedUnder?: string } | null => {
        if (Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0) {
            return null; // an explicit/persisted schema always wins
        }
        const resolved = resolveInput0Source(element);
        if (!resolved) return null;
        return resolveUnzipSchema(element, resolved.source.type, resolved.source.id, resolved.outputIndex);
    };

    const getOutputCount = (element: CanvasElement): number => {
        if (element.type === 'element-property') {
            const base = elementPropertyOutputCount(element.data, getAutoDetectedPropertyKeys(element.id));
            return isDetectionDrivenOutputCount(element)
                ? Math.max(base, connectedOutputPinFloor(element.id))
                : base;
        }
        if (element.type === 'clone-element' || element.type === 'elements-by-class') return 2;
        if (element.type === 'find-child') {
            // Keep an already-created wire alive while preview detection is
            // temporarily unavailable (For Each subgraphs can be detected a
            // render later, and the live page has no editor preview DOM).
            // Without this floor the system-pruning pass sees zero matches,
            // removes the Find Child -> next-node connection, and the saved
            // graph loses the user's logic before it can run on the page.
            const detectedCount = (elementChildrenDetectionsRef.current[element.id] || []).length;
            return Math.max(detectedCount > 0 ? 1 : 0, connectedOutputPinFloor(element.id));
        }
        if (element.type === 'event-element' || element.type === 'event-id') {
            return 1;
        }
        if (element.type === 'get-children') {
            const base = getChildrenOutputCount(element.data, getGetChildrenDetectedCount(element.id));
            return isDetectionDrivenOutputCount(element)
                ? Math.max(base, connectedOutputPinFloor(element.id))
                : base;
        }
        switch (element.type) {
            case 'case-range':
            case 'case-value':
            case 'case-default':
            case 'switch':
            case 'node':
            case 'operator':
            case 'math':
            case 'comparison':
            case 'logic':
            case 'element':
            case 'element-id':
            case 'element-ref':
            case 'memory-read-number':
            case 'memory-read-string':
            case 'memory-read-boolean':
            case 'memory-write-number':
            case 'memory-write-string':
            case 'memory-write-boolean':
            case 'memory-has':
            case 'memory-delete':
            case 'memory-increment':
            case 'memory-array-append':
            case 'memory-array-remove':
            case 'memory-array-read':
            case 'event-id':
            case 'event-processor':
            case 'number':
            case 'constant-boolean':
            case 'constant-string':
            case 'regex':
            case 'concat':
            case 'cut-a':
            case 'cut-b':
            case 'cut-c':
            case 'string-count-chars':
            case 'string-count-words':
            case 'string-find-start':
            case 'string-find-end':
            case 'string-to-number':
            case 'number-to-string':
            case 'bool-count':
            case 'color':
            case 'gradient':
            case 'not':
            case 'and':
            case 'or':
            case 'fallback':
            case 'clamp':
            case 'min-val':
            case 'max-val':
            case 'string-split':
            case 'string-replace':
            case 'string-trim':
            case 'string-upper':
            case 'string-lower':
            case 'string-includes':
            case 'number-parse':
            case 'number-to-base':
            case 'multi-concat':
            case 'object-build':
            case 'json-body':
            case 'css-unit':
            case 'css-margin':
            case 'css-padding':
            case 'css-width':
            case 'css-height':
            case 'css-font-size':
            case 'css-display':
            case 'css-color':
            case 'css-text':
            case 'css-join':
                return 1;
            case 'custom-node': {
                if (!element.data?.zipOutput && !element.data?.customNodeTypeCarrier) {
                    const schema = Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0
                        ? element.data.customOutputSchema
                        : getCustomNodeOutputSchema(element.data?.customNodeId);
                    return Math.max(1, schema.length);
                }
                return 1;
            }
            case 'array':
                return 1;
            case 'array-push':
            case 'array-pop':
            case 'array-sort':
            case 'array-remove-index':
            case 'array-replace-index':
            case 'array-map':
            case 'array-filter':
            case 'array-for-each':
            case 'array-collect':
            case 'array-merge':
            case 'array-unique':
            case 'array-get-index':
            case 'array-first-event':
            case 'array-event-aggregate':
                return element.type === 'array-for-each' ? 2 : 1;
            case 'array-for-each-context':
                return getArrayContextOffsets(element.data?.arrayContextMode).length;
            case 'array-for-each-multi':
                // One item output per input array, plus the final Index output.
                return Math.min(6, Math.max(2, (Number(element.data?.arrayMultiCount) || 1) + 1));
            case 'array-sum':
            case 'array-product':
                return 1;
            case 'node-branch':
                return 2;
            case 'switch-branch': {
                const caseConnections = connections
                    .filter(c => c.toId === element.id && c.toInput.startsWith('input') && getInputIndex(c.toInput) >= 2)
                    .sort((a, b) => getInputIndex(a.toInput) - getInputIndex(b.toInput));
                return caseConnections.length;
            }
            case 'array-find':
                return 2;       // found item + boolean (found/not found)
            case 'array-contains':
                return 1;       // boolean
            case 'array-length':
                return 1;       // number
            case 'array-reduce':
                return 1;       // reduced value
            case 'event-hover':
            case 'event-scroll':
            case 'event-page-load':
            case 'event-timer':
            case 'event-custom':
            case 'event-or':
            case 'event-and':
                return 1;       // event output
            case 'form-data':
                return 2;       // Data (zip) + Submitted (event)
            case 'send-email':
                return 4;       // Status (zip), Sending / Sent / Failed (events)
            case 'db-connect':
            case 'db-table':
            case 'db-fields':
            case 'db-join':
            case 'db-filter':
            case 'db-sort':
                return 1;       // Connection / Query
            case 'db-select':
                return 4;       // Rows, First Row, Count, Status
            case 'db-insert':
            case 'db-update':
            case 'db-delete':
                return 1;       // Status (zip)
            case 'unzip': {
                const knownSchema = getUnzipKnownSchema(element);
                if (knownSchema) return Math.max(1, knownSchema.fields.length);
                const schema = Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0
                    ? element.data.customOutputSchema
                    : getCustomNodeOutputSchema(element.data?.customNodeId);
                return isDetectionDrivenOutputCount(element)
                    ? Math.max(Math.max(1, schema.length), connectedOutputPinFloor(element.id))
                    : Math.max(1, schema.length);
            }
            case 'image-from-link':
            case 'image-from-element':
            case 'api-request':
            case 'api-status':
            case 'api-field':
            case 'api-list-mapper':
            case 'chart-data':
                return 1;
            case 'action-event':
            case 'action-block':
            case 'action-event-gate':
                return 1;
            case 'action-if':
                return 2;
            case 'action-required':
            case 'action-min':
            case 'action-max':
            case 'action-length':
            case 'action-regex':
            case 'action-add-class':
            case 'action-remove-class':
            case 'action-toggle-class':
            case 'action-set-text':
            case 'action-set-html':
            case 'action-set-value':
            case 'action-set-attr':
            case 'action-set-style':
            case 'action-set-visibility':
            case 'action-enable':
            case 'action-disable':
            case 'action-focus':
            case 'action-scroll-to':
            case 'action-notify':
            case 'action-redirect':
            case 'action-trigger-event':
                return 0;
            case 'main':
                return 0;
            case 'output':
                return 1;
            default:
                return 1;
        }
    };

    const getArrayItemTypeFromSource = (
        source: CanvasElement | null | undefined,
        depth = 0,
        seen = new Set<string>()
    ): ArrayItemType => {
        if (!source || depth > 12 || seen.has(source.id)) return 'number';
        seen.add(source.id);
        if (source.type === 'get-children' && getChildrenOutputsArray(source.data)) return 'element';
        if (source.type === 'elements-by-class' || source.type === 'clone-element') return 'element';
        if (source.type === 'event-processor') {
            const payloadConnection = connections.find((connection) => connection.toId === source.id && connection.toInput === 'input1');
            const payloadSource = payloadConnection ? elementsById.get(payloadConnection.fromId) : null;
            return getArrayItemTypeFromSource(payloadSource, depth + 1, seen);
        }
        if (source.data?.arrayItemType !== undefined) return normalizeArrayItemType(source.data.arrayItemType);
        if (source.type === 'node-branch' || source.type === 'switch-branch' || source.type === 'fallback') {
            const valueInput = source.type === 'node-branch' ? 'input1' : 'input0';
            const valueConnection = connections.find((connection) => connection.toId === source.id && connection.toInput === valueInput);
            const valueSource = valueConnection ? elementsById.get(valueConnection.fromId) : null;
            return getArrayItemTypeFromSource(valueSource, depth + 1, seen);
        }
        if (source.type === 'node') {
            const branchSources = [1, 2]
                .map((index) => connections.find((connection) => connection.toId === source.id && connection.toInput === `input${index}`))
                .map((connection) => connection ? elementsById.get(connection.fromId) : null)
                .filter((candidate): candidate is CanvasElement => Boolean(candidate));
            for (const branchSource of branchSources) {
                const itemType = getArrayItemTypeFromSource(branchSource, depth + 1, new Set(seen));
                if (itemType !== 'number') return itemType;
            }
            return 'number';
        }
        const input = connections.find((connection) => connection.toId === source.id && connection.toInput === 'input0');
        if (!input) return 'number';
        const upstream = elementsById.get(input.fromId);
        return getArrayItemTypeFromSource(upstream, depth + 1, seen);
    };

    // Resolve the type carried through control-flow nodes from the actual
    // source pin, rather than trusting the branch node's previously inferred
    // valueType. Element-producing nodes (Find Child, Get Children, Element
    // Reference) otherwise become the default number type after an If/Switch
    // and can no longer feed Event Element.
    const resolveForwardedOutputType = (
        node: CanvasElement | null | undefined,
        inputIndex: number,
        depth = 0,
        seen = new Set<string>()
    ): CanvasElement['valueType'] | null => {
        if (!node || depth > 12 || seen.has(node.id)) return null;
        seen.add(node.id);
        const connection = connections.find(
            (candidate) => candidate.toId === node.id && candidate.toInput === `input${inputIndex}`
        );
        if (!connection) return null;
        const source = elementsById.get(connection.fromId);
        if (!source) return null;
        const outputMatch = /output(\d+)/i.exec(String(connection.fromOutput || 'output0'));
        const sourceIndex = outputMatch ? Number(outputMatch[1]) : 0;
        return getOutputPinType(source, Number.isFinite(sourceIndex) ? sourceIndex : 0);
    };

    const getOutputPinType = (element: CanvasElement, index: number): CanvasElement['valueType'] => {
        if (element.type === 'unzip' || (element.type === 'custom-node' && !element.data?.zipOutput && !element.data?.customNodeTypeCarrier)) {
            const schema = getUnzipKnownSchema(element)?.fields || (
                Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0
                    ? element.data.customOutputSchema
                    : getCustomNodeOutputSchema(element.data?.customNodeId)
            );
            const pinType = schema[index]?.type;
            if (pinType === 'string' || pinType === 'boolean' || pinType === 'color' || pinType === 'case' || pinType === 'zip') {
                return pinType;
            }
            return 'number';
        }
        if (element.type === 'custom-node' && element.data?.customNodeTypeCarrier) return 'zip';
        if (element.type === 'array') return 'array';
        if (element.type === 'array-push' || element.type === 'array-pop' || element.type === 'array-sort' || element.type === 'array-remove-index' || element.type === 'array-replace-index') return 'array';
        if (element.type === 'array-get-index') {
            const input = connections.find((connection) => connection.toId === element.id && connection.toInput === 'input0');
            const source = input ? elementsById.get(input.fromId) : null;
            return getArrayItemTypeFromSource(source);
        }
        if (element.type === 'array-for-each') {
            if (index === 1) return 'number';
            // Loop item type = the array's element type (e.g. 'element' for
            // Array<element> from Get Children). No longer clamped to 'number'.
            return normalizeArrayItemType(element.data?.arrayItemType);
        }
        if (element.type === 'array-for-each-context') {
            const input = connections.find((connection) => connection.toId === element.id && connection.toInput === 'input0');
            const source = input ? elementsById.get(input.fromId) : null;
            return getArrayItemTypeFromSource(source) || normalizeArrayItemType(element.data?.arrayItemType);
        }
        if (element.type === 'array-for-each-multi') {
            if (index === Math.min(5, Math.max(1, Number(element.data?.arrayMultiCount) || 1))) return 'number';
            return getArrayItemTypeFromSource(elementsById.get(connections.find((c) => c.toId === element.id && c.toInput === `input${Math.min(index, 4)}`)?.fromId || '')) || normalizeArrayItemType(element.data?.arrayItemType);
        }
        if (element.type === 'array-map' || element.type === 'array-filter' || element.type === 'array-collect' || element.type === 'array-merge' || element.type === 'array-unique') return 'array';
        if (element.type === 'array-find') return index === 0 ? 'array' : 'number';
        if (element.type === 'array-contains') return 'boolean';
        if (element.type === 'array-length') return 'number';
        if (element.type === 'array-sum' || element.type === 'array-product') return 'number';
        if (element.type === 'raw-html' || element.type === 'set-parent') return 'element';
        if (DEBUG_NODE_TYPES.has(element.type)) return element.valueType || 'string'; // pass-through
        if (element.type === 'clone-element') return index === 1 ? 'array' : 'element';
        if (element.type === 'elements-by-class') return index === 1 ? 'number' : 'array';
        if (element.type === 'find-child') {
            const detected = (elementChildrenDetectionsRef.current[element.id] || []).length;
            return detected > 1 ? 'array' : 'element';
        }
        if (element.type === 'get-children') {
            // Single, or Child return-as -> individual element pin(s).
            // Children return-as -> one array pin.
            return getChildrenOutputsArray(element.data) ? 'array' : 'element';
        }
        if (element.type === 'event-element' || element.type === 'event-id') return 'event';
        if (element.type === 'event-processor') {
            // Payload is a pass-through value. Preserve array and its item
            // metadata instead of falling back to the node's stale scalar
            // valueType when this output feeds For Each.
            return element.valueType || 'string';
        }
        if (element.type === 'array-reduce') return element.valueType || 'number';
        if (element.type === 'node') {
            return resolveForwardedOutputType(element, 1)
                || resolveForwardedOutputType(element, 2)
                || element.valueType
                || 'number';
        }
        if (element.type === 'node-branch') {
            return resolveForwardedOutputType(element, 1) || element.valueType || 'number';
        }
        if (element.type === 'switch-branch') {
            return resolveForwardedOutputType(element, 0) || element.valueType || 'number';
        }
        if (element.type === 'switch') {
            const caseConnections = connections
                .filter((connection) => connection.toId === element.id && getInputIndex(connection.toInput) > 0)
                .sort((a, b) => getInputIndex(a.toInput) - getInputIndex(b.toInput));
            for (const connection of caseConnections) {
                const caseElement = elementsById.get(connection.fromId);
                if (!caseElement) continue;
                const resultInput = caseElement.type === 'case-range' ? 2 : caseElement.type === 'case-value' ? 1 : 0;
                const resultType = resolveForwardedOutputType(caseElement, resultInput);
                if (resultType) return resultType;
                if (caseElement.type === 'case-default' || caseElement.type === 'case-value' || caseElement.type === 'case-range') {
                    const literal = caseElement.data?.out;
                    if (typeof literal === 'boolean') return 'boolean';
                    if (typeof literal === 'string' && literal.trim() !== '' && !Number.isFinite(Number(literal))) return 'string';
                }
            }
            return element.valueType || 'number';
        }
        if (element.type === 'event-hover' || element.type === 'event-scroll' || element.type === 'event-page-load' || element.type === 'event-timer' || element.type === 'event-custom' || element.type === 'event-or' || element.type === 'event-and') return 'event';
        if (element.type === 'case-range' || element.type === 'case-value' || element.type === 'case-default') return 'case';
        if (element.type === 'element-ref') return 'element';
        if (element.type === 'element-property') {
            const mode = getElementPropertyMode(element);
            if (mode === 'single') {
                return element.data?.elementPropertyType || element.valueType || 'number';
            }
            const key = resolveElementPropertyOrderedKeys(element)[index];
            return getElementPropertyKeyType(element, key || '');
        }
        if (element.type === 'image-from-link' || element.type === 'image-from-element') return 'string';
        if (element.type === 'api-request') return 'zip';
        if (element.type === 'api-status') return 'zip';
        if (element.type === 'api-field') {
            const apiFieldType = element.data?.apiFieldType;
            if (apiFieldType === 'string' || apiFieldType === 'boolean' || apiFieldType === 'color' || apiFieldType === 'case' || apiFieldType === 'zip' || apiFieldType === 'number') {
                return apiFieldType;
            }
            return 'string';
        }
        if (element.type === 'api-list-mapper') return 'array';
        if (element.type === 'form-data') return index === 1 ? 'event' : 'zip';
        if (element.type === 'send-email') return index === 0 ? 'zip' : 'event';
        if (element.type === 'db-connect') return 'dbconn';
        if (element.type === 'db-table' || element.type === 'db-fields' || element.type === 'db-join' || element.type === 'db-filter' || element.type === 'db-sort') return 'query';
        if (element.type === 'db-select') return (['array', 'zip', 'number', 'zip'] as const)[index] || 'zip';
        if (element.type === 'db-insert' || element.type === 'db-update' || element.type === 'db-delete') return 'zip';
        if (element.type === 'chart-data') return 'zip';
        if (element.type === 'action-event'
            || element.type === 'action-block'
            || element.type === 'action-if'
            || element.type === 'action-required'
            || element.type === 'action-min'
            || element.type === 'action-max'
            || element.type === 'action-length'
            || element.type === 'action-regex'
            || element.type === 'action-add-class'
            || element.type === 'action-remove-class'
            || element.type === 'action-toggle-class'
            || element.type === 'action-set-text'
            || element.type === 'action-set-html'
            || element.type === 'action-set-value'
            || element.type === 'action-set-attr'
            || element.type === 'action-set-style'
            || element.type === 'action-set-visibility'
            || element.type === 'action-enable'
            || element.type === 'action-disable'
            || element.type === 'action-focus'
            || element.type === 'action-scroll-to'
            || element.type === 'action-notify'
            || element.type === 'action-redirect'
            || element.type === 'action-trigger-event'
            || element.type === 'action-event-gate'
            || element.type === 'action-if') return 'action';
        if (element.type === 'output') return 'action';
        return element.valueType || 'number';
    };

    // ---- Config-area content height, in pixels, not an abstract row count ----
    //
    // A prior version of this file charged every "config row" a flat 34px +
    // 8px gap unit — the SAME unit `.input-row`/`.label-row` pin rows use.
    // That unit is CSS-locked correct for a pin row (style.css pins those
    // classes to min-height:34px !important), but most config-UI bodies are
    // bare <div>s with their OWN smaller gaps (3-4px, not 8px) — and, more
    // importantly, a `ConfigFieldLabel` sitting above a control is an EXTRA
    // text row the flat per-row unit never priced in at all. Charging a
    // labeled control (label + control) the same 42px as a bare control
    // silently undersizes the card by however tall the label actually is —
    // which is also why object-build (1 label + N controls) was undersized
    // specifically at low key counts, where there isn't enough of the
    // (over-priced) per-key rows left over to absorb the deficit.
    //
    // Fix: compute each node's config-area pixel height directly from the
    // SAME control/label counts its JSX actually renders (named constants
    // below), instead of forcing it through the pin-row unit. `CTRL_H` is
    // CSS-locked (`.input-control{height:32px!important}`) so it's exact;
    // `LABEL_ROW_H`/`CHECKBOX_ROW_H` are NOT CSS-locked (their line-height
    // depends on the host page's font stack, which this file cannot see or
    // control) so they carry a deliberate few px of headroom rather than
    // being computed to the exact assumed pixel — this is what was missing
    // from the previous, razor-margin hand-tuned constants (css-unit,
    // event-element, event-id) that kept reappearing as "still overflowing".
    // Realistic structural estimates, not padded with hidden slack (any
    // safety margin is added separately and explicitly — see
    // NL_HEIGHT_SAFETY_MARGIN below — so the two concerns don't get
    // conflated the way the old per-node hand-tuned constants did).
    const NL_CTRL_H = 32; // .input-control height, CSS-locked (style.css: height:32px !important)
    const NL_LABEL_ROW_H = 17; // ConfigFieldLabel: 11px font, ~14px line-box + 3px margin-bottom
    const NL_CHECKBOX_ROW_H = 18; // a single checkbox+text row at the same 11px font size
    // Line-height for that 11px text is NOT CSS-locked the way .input-control's
    // dimensions are — it depends on the host page's inherited font stack,
    // which this file cannot see or control. Any node whose height is decided
    // by config content (rather than pin count) gets this added once, so a
    // few px of real-world font-metric variance can't push it back into
    // overflow the way the previous single-pixel-tuned constants did.
    const NL_HEIGHT_SAFETY_MARGIN = 10;

    // Mirrors renderDbNodeControls' flex column (gap 4px): labels, controls,
    // column checklists (capped, scrollable) and hint lines. An authorization
    // error hint can wrap to ~3 lines at 10px, so it's budgeted as such.
    const dbConfigContentHeight = (element: CanvasElement): number => {
        const HINT = 14;
        const HINT_2 = 28;
        const HINT_3 = 42;
        const stack = (parts: number[]) => parts.reduce((sum, part) => sum + part, 0) + Math.max(0, parts.length - 1) * 4;
        const api = getDbApiConfig();
        if (!api || !api.canManage || dbConnectionsError || dbConnections === null) return HINT_2;
        const chain = resolveDbChain(element.id, elements, connections);
        const checklist = (count: number) => Math.min(DB_CHECKLIST_MAX_H, Math.max(1, count) * DB_CHECK_ROW_H + 10);
        const tableColumns = (table: string) => getDbColumnsFor(chain.connectionId, chain.database, table).length;
        const label = NL_LABEL_ROW_H;
        const ctrl = NL_CTRL_H;
        const policy = [label, ctrl, ...(element.data?.dbExecutePolicy === 'anyone' ? [HINT_2] : [])];
        const signature = element.data?.dbSignatureError ? HINT_3 : HINT;
        switch (element.type) {
            case 'db-connect':
                return stack([label, ctrl, label, ctrl, DB_SMALL_BUTTON_H, HINT_3]);
            case 'db-table':
                return chain.connectNode && chain.database ? stack([label, ctrl, HINT_3]) : HINT_2;
            case 'db-fields':
                return chain.table ? stack([label, checklist(tableColumns(chain.table)), HINT]) : HINT_2;
            case 'db-join': {
                if (!chain.table) return HINT_2;
                const joinTable = String(element.data?.dbJoinTable || '');
                return stack([label, ctrl, label, ctrl, label, ctrl, label, ctrl, label, checklist(joinTable ? tableColumns(joinTable) : 0)]);
            }
            case 'db-filter':
                return chain.table ? stack([label, ctrl, label, ctrl, ctrl + 2]) : HINT_2;
            case 'db-sort':
                return chain.table ? stack([label, ctrl, label, ctrl]) : HINT_2;
            case 'db-select':
                return stack([label, ctrl, label, ctrl, ...policy, signature]);
            case 'db-insert':
            case 'db-update':
                if (!chain.table) return HINT_2;
                return stack([
                    label,
                    checklist(tableColumns(chain.table)),
                    ...(element.type === 'db-update' ? [label, ctrl] : []),
                    ...policy,
                    HINT,
                    signature,
                ]);
            case 'db-delete':
                return stack([label, ctrl, ...policy, HINT_2, signature]);
            default:
                return 0;
        }
    };

    // Mirrors renderDomNodeControls (flex column, gap 4px).
    const domConfigContentHeight = (element: CanvasElement): number => {
        const HINT = 14;
        const HINT_2 = 28;
        const HINT_3 = 42;
        const stack = (parts: number[]) => parts.reduce((sum, part) => sum + part, 0) + Math.max(0, parts.length - 1) * 4;
        const label = NL_LABEL_ROW_H;
        const ctrl = NL_CTRL_H;
        switch (element.type) {
            case 'raw-html': {
                const analysis = analyzeRawHtmlCached(String(element.data?.rawHtml || ''));
                const rows = Math.min(DB_CHECKLIST_MAX_H, Math.max(1, analysis.slots.length) * DB_CHECK_ROW_H + 10);
                return stack([RAW_HTML_BUTTON_H, label, rows, analysis.removed.length ? HINT_3 : HINT]);
            }
            case 'set-parent':
            case 'clone-element':
                return stack([label, ctrl, HINT_3]);
            case 'elements-by-class': {
                const classWired = connectionsRef.current.some((c) => c.toId === element.id && c.toInput === 'input0');
                return classWired ? HINT_3 : stack([label, ctrl, HINT_3]);
            }
            case 'find-child': {
                const selectorWired = connectionsRef.current.some((c) => c.toId === element.id && c.toInput === 'input1');
                return selectorWired ? HINT_3 : stack([label, ctrl, HINT_3]);
            }
            case 'debug-console-log':
            case 'debug-console-warn':
            case 'debug-message-log':
            case 'debug-message-warn':
                return stack([label, ctrl, label, ctrl, HINT_3]);
            default:
                return HINT_2;
        }
    };

    const getConfigContentHeight = (element: CanvasElement): number => {
        if (DB_NODE_TYPES.has(element.type)) {
            return dbConfigContentHeight(element);
        }
        if (PANEL_NODE_TYPES.has(element.type)) {
            return domConfigContentHeight(element);
        }
        // "Base" label+select + "Minimum Digits" label+input, marginTop:4 between them
        if (element.type === 'number-to-base') {
            return NL_LABEL_ROW_H + NL_CTRL_H + 4 + NL_LABEL_ROW_H + NL_CTRL_H;
        }
        // "Base of the text" label + select
        if (element.type === 'number-parse') {
            return NL_LABEL_ROW_H + NL_CTRL_H;
        }
        // "Delimiter" label+input + "Part Index" label+input, gap:3px column
        if (element.type === 'string-split') {
            return NL_LABEL_ROW_H + NL_CTRL_H + 3 + NL_LABEL_ROW_H + NL_CTRL_H;
        }
        // find input + replace-with input, gap:3px column
        if (element.type === 'string-replace') {
            return NL_CTRL_H + 3 + NL_CTRL_H;
        }
        // "Inputs to join" label + input, "CSS property per input" label, one
        // optional property-name input per joined slot (gap:4px column, same
        // layout as object-build's per-key inputs). Both labels are kept to
        // one line (nowrap + ellipsis, full text in the tooltip): a wrapping
        // explanation paragraph here used to push the inputs out of the node.
        if (element.type === 'css-join') {
            const joinCount = Math.max(2, Math.min(8, Number(element.data?.inputCount) || 3));
            return NL_LABEL_ROW_H + NL_CTRL_H + 4 + NL_LABEL_ROW_H + (joinCount + 1) * 4 + joinCount * NL_CTRL_H;
        }
        // "Value" label + value input, gap:4px + unit select
        if (element.type === 'css-unit') {
            return NL_LABEL_ROW_H + NL_CTRL_H + 4 + NL_CTRL_H;
        }
        // "Number of Keys" label + select, gap:4px, then N key-name inputs
        // each with the same 4px gap before it (matches the actual flex
        // column gap:4px wrapping all of it, per key count).
        if (element.type === 'object-build') {
            const keyCount = Math.max(1, getInputCount(element));
            return NL_LABEL_ROW_H + NL_CTRL_H + (keyCount + 1) * 4 + keyCount * NL_CTRL_H;
        }
        // Three fallback inputs (Recipient/Subject/Message, 3px column gap)
        // + a bordered checkbox row (marginTop4+paddingTop4+border1) whose
        // label text is long enough to wrap onto ~2 lines at this node's width.
        if (element.type === 'send-email') {
            const base = (3 * NL_CTRL_H) + (2 * 3) + 4 + 4 + 1 + 30;
            if (!getDbApiConfig()?.canManage) return base;
            // + "Send test email" button, + its result (wraps to ~4 lines)
            const test = emailTests[element.id];
            // The result is 10px text in a ~150px column: ~24 chars per line.
            return base + 4 + 26 + (test && !test.sending ? 3 + Math.ceil(test.text.length / 24) * 14 : 0);
        }
        // "Window (ms)" label + number input -- the only literal config
        // field; its two Event pins (A/B) are already accounted for by the
        // generic pin-row formula in getNodeHeight, which takes the max
        // against this.
        if (element.type === 'event-and') {
            return NL_LABEL_ROW_H + NL_CTRL_H;
        }
        // "Only when event fires" checkbox row + a hint that can wrap to 2 lines.
        if (element.type === 'event-processor') {
            return NL_CHECKBOX_ROW_H + 3 + 28;
        }
        if (element.type === 'array-for-each-context') {
            return (NL_CTRL_H * 2) + 3;
        }
        return 0;
    };

    const getNodeHeight = (element: CanvasElement): number => {
        if (element.type === 'api-request') return 220;
        if (element.type === 'api-status') return 220;
        if (element.type === 'api-field') return 180;
        if (element.type === 'api-list-mapper') return 216;
        if (element.type === 'array-sort') return element.data?.sortMode?.startsWith('custom') ? 120 : 86;
        // action-event: ID select(32) + event-type select(32) + separator + checkbox — z paddinigiem
        if (element.type === 'action-event') return 168;
        // action-length/action-block/action-if: plain pin-row nodes (their
        // "config" -- Min/Max inputs, or a reverse-toggle checkbox -- renders
        // INSIDE a normal pin row, not as separate body content) -- fall
        // through to the generic pin-row formula below instead of a flat,
        // consistently-over-estimated constant.
        // event-element / event-id: target select/input(32) + gap4 + event-type
        // select(32) + a bordered separator (marginTop8+paddingTop8+
        // paddingBottom6+borderTop1+minHeight26, holding one checkbox row) --
        // exact structure of that JSX block, computed instead of hand-tuned
        // to a single pixel with no margin (which is why this kept coming
        // back as "still overflowing" after being hand-tuned twice already).
        if (element.type === 'event-element' || element.type === 'event-id') {
            const separatorHeight = 8 + 8 + 6 + 1 + Math.max(26, NL_CHECKBOX_ROW_H);
            return 44 + NL_CTRL_H + 4 + NL_CTRL_H + separatorHeight + NL_HEIGHT_SAFETY_MARGIN;
        }
        // css-unit: "Value" label + value input, gap4, unit select
        if (element.type === 'css-unit') {
            return 44 + getConfigContentHeight(element) + NL_HEIGHT_SAFETY_MARGIN;
        }
        // element-ref: dropdown/input(32) + separator + checkbox(20)
        if (element.type === 'element-ref') return 128;
        // element: ID control(32) + [Gutenberg only: bordered Manual-ID
        // separator + checkbox row] -- computed instead of a flat constant
        // that still assumed the now-removed eventType select.
        if (element.type === 'element') {
            const contentHeight = NL_CTRL_H + (isGutenbergHost ? 35 : 0);
            return 2 + 2 + 16 + 8 + Math.max(contentHeight, 34) + 16 + NL_HEIGHT_SAFETY_MARGIN;
        }
        // element-property: the mode select and everything below it only
        // ever render once a WIRED Element pin has resolved and its
        // properties were detected (see the config-panel JSX) -- before
        // that, the card holds only the hint line (the Element pin is the
        // only element source -- no ID controls).
        if (element.type === 'element-property') {
            const detectedKeys = getAutoDetectedPropertyKeys(element.id);
            const hintLineHeight = 14; // 10px-font hint line, always shown
            if (detectedKeys.length === 0) {
                return 2 + 2 + 16 + 8 + Math.max(hintLineHeight, 34) + 16 + NL_HEIGHT_SAFETY_MARGIN;
            }
            const outCount = getOutputCount(element);
            const outputsHeight = outCount > 0 ? outCount * 34 + (outCount - 1) * 8 : 22;
            let configHeight = hintLineHeight + 8 + NL_CTRL_H; // hint + gap + mode select
            if (getElementPropertyMode(element) === 'single') {
                configHeight += NL_CTRL_H; // the "Property" select itself
                if (String(element.data?.elementProperty || '').trim()) configHeight += 16; // "Type: X" line
            } else if (getElementPropertyMode(element) === 'all') {
                configHeight += Math.min(outCount, 5) * 16 + 22;
            } else {
                configHeight += 26; // "Properties" toggle row
                if (customPropertyListExpandedRef.current.has(element.id)) {
                    const selectedCount = (element.data?.elementPropertySelected || []).length;
                    const rows = Math.max(1, Math.min(8, Math.max(selectedCount, detectedKeys.length)));
                    configHeight += rows * 24 + 8;
                }
                // Add-custom input + custom-property type select (both are
                // stacked controls inside the same flex column).
                configHeight += 34 + 34 + 4;
            }
            return 2 + 2 + 16 + 8 + Math.max(outputsHeight, configHeight, 34) + 16 + NL_HEIGHT_SAFETY_MARGIN;
        }
        if (element.type === 'get-children') {
            const outCount = getOutputCount(element);
            let expandedLabelHeight = 0;
            for (let outputIndex = 0; outputIndex < outCount; outputIndex += 1) {
                const childIndex = readGetChildrenMode(element.data) === 'single'
                    ? readGetChildrenSingleIndex(element.data)
                    : getChildrenPinChildIndex(element.data, outputIndex);
                const child = childIndex === null
                    ? undefined
                    : getGetChildrenDetectedChildren(element.id).find((item) => item.index === childIndex);
                const classes = child?.classes || [];
                if (classes.length > 1) {
                    expandedLabelHeight += 16 + (expandedChildClasses[`${element.id}:${outputIndex}`] ? (classes.length - 1) * 14 : 0);
                }
            }
            const outputsHeight = outCount > 0
                ? outCount * 34 + (outCount - 1) * 8 + expandedLabelHeight
                : 22;
            const mode = readGetChildrenMode(element.data);
            const hintLineHeight = 14; // "Element: ..." line, always shown
            if (getGetChildrenDetectedCount(element.id) === 0) {
                // Nothing detected yet: only the hint line(s), no options.
                const hasElementPin = connections.some((c) => c.toId === element.id && c.toInput === 'input0');
                const contentHeight = hintLineHeight + (hasElementPin ? 5 + 28 : 0);
                return 2 + 2 + 16 + 8 + Math.max(outputsHeight, contentHeight, 34) + 16 + NL_HEIGHT_SAFETY_MARGIN;
            }
            let configHeight = hintLineHeight + 5 + 12 + 32 + 8; // hint + padding + mode select + gap
            if (mode === 'single') {
                configHeight += 34; // child <select>
            } else {
                configHeight += 18; // "N children detected" line
                if (mode === 'custom') {
                    configHeight += 26; // "Children ▸" toggle
                    if (customPropertyListExpandedRef.current.has(element.id)) {
                        const rows = Math.max(
                            1,
                            Math.min(8, Math.max(
                                readGetChildrenSelectedIndices(element.data).length,
                                getGetChildrenDetectedCount(element.id)
                            ))
                        );
                        configHeight += rows * 24 + 8;
                    }
                }
                configHeight += 22; // "Return as: Child / Children" row
            }
            return 2 + 2 + 16 + 8 + Math.max(outputsHeight, configHeight, 34) + 16;
        }
        if (element.type === 'find-child') return 44 + getConfigContentHeight(element) + NL_HEIGHT_SAFETY_MARGIN;
        // action-required/min/max/regex/add-class/remove-class/toggle-class,
        // action-set-text/html/value/attr/style, action-set-visibility,
        // action-enable/disable/focus/scroll-to, action-trigger-event/notify/
        // redirect: every one of these is a plain two-column pin-row layout
        // (NOT the special single-column layout below) -- their "config"
        // control (a select/input/checkbox) renders INSIDE a normal pin row,
        // never as separate body content below the pins. A flat per-type
        // height here was consistently an OVER-estimate (too much empty
        // space at the card's bottom, sometimes 40+px) because it duplicated
        // what the generic pin-row formula at the end of this function
        // already computes correctly from getInputCount/getOutputCount --
        // removed so they fall through to it, same as most other node types.
        if (element.type === 'event-hover' || element.type === 'event-scroll') {
            // Element control(32) [+ hover-mode select(32), event-hover only]
            // + the same bordered Manual-ID separator as event-element/id.
            const separatorHeight = 8 + 8 + 6 + 1 + Math.max(26, NL_CHECKBOX_ROW_H);
            const secondControl = element.type === 'event-hover' ? 4 + NL_CTRL_H : 0;
            return 44 + NL_CTRL_H + secondControl + separatorHeight + NL_HEIGHT_SAFETY_MARGIN;
        }
        if (element.type === 'event-page-load') return 44 + NL_CTRL_H + NL_HEIGHT_SAFETY_MARGIN;
        if (element.type === 'event-timer') {
            // Interval number input(32) + gap4 + interval/timeout select(32), no separator.
            return 44 + NL_CTRL_H + 4 + NL_CTRL_H + NL_HEIGHT_SAFETY_MARGIN;
        }
        if (element.type === 'event-custom') return 44 + NL_CTRL_H + NL_HEIGHT_SAFETY_MARGIN;
        // form-data / send-email fall through to the generic pin+config
        // formula below (see getConfigContentHeight) rather than a flat
        // constant: form-data's pin count grows with detected form fields,
        // and send-email's fixed 176 didn't leave room for its 4th (Trigger)
        // input row, which rendered clipped at the card's bottom-left edge.
        if (element.type === 'output' && !customNodeMode) {
            // getInputCount('output') in non-custom-node mode is 2 (Element
            // pin + Value) -- always, regardless of whether Value is wired;
            // both still render their own row in .labels-column. A previous
            // fix here only measured getOutputCount(element) (the output
            // side, ~0-1 for a sink node) and never looked at getInputCount
            // at all -- undersizing the card (worse still, back when this
            // node had 6 input pins pre-Action-System-migration). Must take
            // the max of both sides, same as the generic fallback below.
            const outCount = getOutputCount(element);
            const inCount = getInputCount(element);
            const maxRows = Math.max(inCount, outCount);
            const pinBasedHeight = 2 + 2 + 16 + 8 + (maxRows * 34) + (Math.max(0, maxRows - 1) * 8) + 16;
            // Config body (target select/input + a bordered separator with
            // up to 2 checkbox rows) needs this much regardless of pin count.
            const controlsHeight = 2 + 2 + 16 + 8 + 96 + 16;
            return Math.max(pinBasedHeight, controlsHeight);
        }
        const inputCount = getInputCount(element);
        const outputCount = getOutputCount(element);
        const maxPinRows = Math.max(inputCount, outputCount);
        // Pin rows use `.input-row`/`.label-row`/`.output-row`, CSS-locked to
        // min-height:34px !important (style.css) with an 8px column gap --
        // this part of the formula is exact, not estimated.
        const pinContentHeight = maxPinRows > 0 ? (maxPinRows * 34) + ((maxPinRows - 1) * 8) : 0;
        // Config content is a DIFFERENT, node-specific pixel total (see
        // getConfigContentHeight above) -- it must never be folded into the
        // pin-row unit (34px+8px), which is what silently undersized every
        // node that mixed pins with labeled config controls previously.
        const configContentHeight = getConfigContentHeight(element);
        const contentHeight = Math.max(pinContentHeight, configContentHeight, 34);
        // border(2*2) + paddingTop(16) + header(~8) + content + paddingBottom(16)
        const base = 2 + 2 + 16 + 8 + contentHeight + 16;
        // Only add the host-font safety margin when config content (not
        // CSS-locked pin rows) is what's actually deciding the card's height.
        return configContentHeight > pinContentHeight ? base + NL_HEIGHT_SAFETY_MARGIN : base;
    };

    const getNodeWidth = (element: CanvasElement): number => {
        const explicitWidth = Number(element.data?.nodeWidth);
        if (Number.isFinite(explicitWidth)) {
            return Math.max(120, Math.min(800, explicitWidth));
        }
        if (element.type === 'css-text') return 240;
        // Room for the one-line labels and the per-input property fields
        // (at 200 the config column was 124px and its text wrapped).
        if (element.type === 'css-join') return 240;
        if (element.type === 'array' || element.type.startsWith('array-')) return 220;
        if (element.type === 'chart-data' && element.data?.chartDataTypeCarrier) return 160;
        // Same config shape (target select/input + event-type select + Manual
        // ID toggle) as element-ref/event-hover/event-id, all 220 -- 280 here
        // was noticeably wider than every sibling with no matching content.
        if (element.type === 'action-event') return 220;
        if (element.type === 'action-length') return 240;
        if (element.type === 'event-element') return 220;
        if (element.type === 'event-id') return 220;
        if (element.type === 'element-ref') return 220;
        if (element.type === 'element-property') {
            return getElementPropertyMode(element) === 'single' ? 220 : 250;
        }
        if (element.type === 'get-children') {
            return readGetChildrenMode(element.data) === 'single' ? 220 : 240;
        }
        if (element.type === 'find-child') return 240;
        if (element.type === 'action-block') return 220;
        if (element.type === 'action-required'
            || element.type === 'action-min'
            || element.type === 'action-max'
            || element.type === 'action-regex'
            || element.type === 'action-add-class'
            || element.type === 'action-remove-class'
            || element.type === 'action-toggle-class') return 220;
        if (element.type === 'image-from-link' || element.type === 'image-from-element') return 220;
        // DB nodes use the special layout (pin labels | config | outputs side
        // by side), so their dropdowns/checklists need a wider card; Select's
        // four output labels ("First Row"...) and Join's two column pickers
        // need the most.
        if (element.type === 'event-processor') return 250;
        if (element.type === 'fallback-event') return 250;
        // 4 input labels | fallback inputs + test button | 4 output labels
        if (element.type === 'send-email') return 320;
        if (element.type === 'raw-html') return 340;
        if (PANEL_NODE_TYPES.has(element.type)) return 260;
        if (element.type === 'db-select' || element.type === 'db-join') return 340;
        if (DB_NODE_TYPES.has(element.type)) return 300;
        return 200;
    };

    const visibleElements = React.useMemo(() => {
        if (canvasViewport.width <= 0 || canvasViewport.height <= 0 || zoom <= 0) {
            return elements;
        }

        const margin = 360;
        const worldLeft = (-offsetX / zoom) - margin;
        const worldTop = (-offsetY / zoom) - margin;
        const worldRight = ((canvasViewport.width - offsetX) / zoom) + margin;
        const worldBottom = ((canvasViewport.height - offsetY) / zoom) + margin;

        return elements.filter((element) => {
            if (element.id === selected) return true;
            const width = getNodeWidth(element);
            const height = getNodeHeight(element);
            return element.x + width >= worldLeft
                && element.x <= worldRight
                && element.y + height >= worldTop
                && element.y <= worldBottom;
        });
    }, [canvasViewport.height, canvasViewport.width, elements, offsetX, offsetY, selected, zoom]);

    const visibleElementIds = React.useMemo(
        () => new Set(visibleElements.map((element) => element.id)),
        [visibleElements]
    );

    const calculatePinPosition = (
        element: CanvasElement,
        type: 'input' | 'output',
        index: number
    ): { x: number; y: number } => {
        const currentZoom = zoomRef.current * zoomDeltaRef.current;
        const currentOffsetX = offsetXRef.current + offsetDeltaRef.current.x;
        const currentOffsetY = offsetYRef.current + offsetDeltaRef.current.y;
        const nodeX = (element.x * currentZoom) + currentOffsetX;
        const nodeY = (element.y * currentZoom) + currentOffsetY;
        const nodeWidth = getNodeWidth(element) * currentZoom;
        const pinGap = 1 * currentZoom;

        // rowHeight: actual rendered height of the output row (event-element/event-id have no inputs)
        // For action-length input (index 0): 2 controls × 32px + 1 gap × 4px = 68px
        // For event-element body (output side): output row is standard 34px
        // All other rows: CSS min-height 34px
        const isTallActionInput = type === 'input' && index === 0 && (
            element.type === 'action-length'
        );
        const isTallArrayContextInput = type === 'input' && index === 0 && element.type === 'array-for-each-context';
        const rowHeight = isTallActionInput
            ? ((32 * 2) + 4)
            : isTallArrayContextInput
                ? ((32 * 2) + 3)
                : 34;

        // Y = border(2) + padding(16) + rowHeight/2 + index * (rowHeight + gap(8))
        const rowGap = 8;
        const usesActionRowLayout = element.type === 'output' || element.type.startsWith('action-');
        const topOffset = 2 + 16 + (usesActionRowLayout ? 10 : 0); // border, padding, and action layout margin
        const rowY = nodeY + ((topOffset + (rowHeight / 2) + (index * (rowHeight + rowGap))) * currentZoom);

        if (type === 'input') {
            return { x: nodeX - pinGap, y: rowY };
        }

        return { x: nodeX + nodeWidth + pinGap, y: rowY };
    };

    const calculatePinPositionWithDelta = (
        element: CanvasElement,
        type: 'input' | 'output',
        index: number,
        applyDelta: boolean = true
    ): { x: number; y: number } => {
        let elementX = element.x;
        let elementY = element.y;

        if (
            applyDelta
            && dragElementDeltaRef.current
            && elementDragRef.current?.elementIds.includes(element.id)
        ) {
            elementX += dragElementDeltaRef.current.deltaX;
            elementY += dragElementDeltaRef.current.deltaY;
        }

        const currentZoom = zoomRef.current * zoomDeltaRef.current;
        const currentOffsetX = offsetXRef.current + offsetDeltaRef.current.x;
        const currentOffsetY = offsetYRef.current + offsetDeltaRef.current.y;

        const nodeX = (elementX * currentZoom) + currentOffsetX;
        const nodeY = (elementY * currentZoom) + currentOffsetY;
        const nodeWidth = getNodeWidth(element) * currentZoom;
        const pinGap = 1 * currentZoom;

        // rowHeight: actual rendered height of the output row
        // For action-length input (index 0): 2 controls × 32px + 1 gap × 4px = 68px
        // All other rows: CSS min-height 34px
        const isTallActionInput = type === 'input' && index === 0 && (
            element.type === 'action-length'
        );
        const rowHeight = isTallActionInput
            ? ((32 * 2) + 4)
            : 34;

        // Y = border(2) + padding(16) + rowHeight/2 + index * (rowHeight + gap(8))
        const rowGap = 8;
        const usesActionRowLayout = element.type === 'output' || element.type.startsWith('action-');
        const topOffset = 2 + 16 + (usesActionRowLayout ? 10 : 0); // border, padding, and action layout margin
        const rowY = nodeY + ((topOffset + (rowHeight / 2) + (index * (rowHeight + rowGap))) * currentZoom);

        if (type === 'input') {
            return { x: nodeX - pinGap, y: rowY };
        }

        return { x: nodeX + nodeWidth + pinGap, y: rowY };
    };

    const getPinPosition = (
        element: CanvasElement,
        type: 'input' | 'output',
        index: number
    ): { x: number; y: number } => calculatePinPositionWithDelta(element, type, index, true);

    const getBezierPath = (
        fromPos: { x: number; y: number },
        toPos: { x: number; y: number }
    ): string => {
        const distance = Math.abs(fromPos.x - toPos.x);
        const controlPointDistance = Math.min(distance / 2, 100);
        return `M ${fromPos.x} ${fromPos.y} C ${fromPos.x + controlPointDistance} ${fromPos.y}, ${toPos.x - controlPointDistance} ${toPos.y}, ${toPos.x} ${toPos.y}`;
    };

    // Returns known DOM properties for a detected element type — used by Element Property node
    const getElementTypeProps = (
        detEl: DetectedElement | null | undefined
    ): Array<{ key: string; type: 'number' | 'string' | 'boolean' }> => {
        if (!detEl) return [];

        // Common HTML element properties by element type
        const commonProps: Array<{ key: string; type: 'number' | 'string' | 'boolean' }> = [
            { key: 'value', type: 'string' },
            { key: 'id', type: 'string' },
            { key: 'className', type: 'string' },
            { key: 'textContent', type: 'string' },
            { key: 'innerHTML', type: 'string' },
            { key: 'disabled', type: 'boolean' },
            { key: 'hidden', type: 'boolean' },
            { key: 'checked', type: 'boolean' },
        ];

        const typeSpecificProps: Record<string, Array<{ key: string; type: 'number' | 'string' | 'boolean' }>> = {
            'slider': [
                { key: 'value', type: 'number' },
                { key: 'min', type: 'number' },
                { key: 'max', type: 'number' },
                { key: 'step', type: 'number' },
                { key: 'disabled', type: 'boolean' },
            ],
            'input-number': [
                { key: 'value', type: 'number' },
                { key: 'min', type: 'number' },
                { key: 'max', type: 'number' },
                { key: 'step', type: 'number' },
                { key: 'disabled', type: 'boolean' },
                { key: 'placeholder', type: 'string' },
            ],
            'input-string': [
                { key: 'value', type: 'string' },
                { key: 'placeholder', type: 'string' },
                { key: 'disabled', type: 'boolean' },
                { key: 'maxLength', type: 'number' },
                { key: 'minLength', type: 'number' },
                { key: 'textContent', type: 'string' },
                { key: 'innerHTML', type: 'string' },
            ],
            'checkbox': [
                { key: 'checked', type: 'boolean' },
                { key: 'disabled', type: 'boolean' },
                { key: 'value', type: 'string' },
            ],
            'radio': [
                { key: 'value', type: 'string' },
                { key: 'checked', type: 'boolean' },
                { key: 'disabled', type: 'boolean' },
            ],
            'select': [
                { key: 'value', type: 'string' },
                { key: 'disabled', type: 'boolean' },
                { key: 'selectedIndex', type: 'number' },
            ],
            'button-group': [
                { key: 'value', type: 'string' },
                { key: 'disabled', type: 'boolean' },
            ],
            'image': [
                { key: 'src', type: 'string' },
                { key: 'alt', type: 'string' },
                { key: 'width', type: 'number' },
                { key: 'height', type: 'number' },
                { key: 'hidden', type: 'boolean' },
            ],
        };

        const specific = typeSpecificProps[detEl.type] || commonProps;

        // Also include any outputs from the detected element (in case of custom elements)
        const outputProps: Array<{ key: string; type: 'number' | 'string' | 'boolean' }> = (detEl.outputs || [])
            .filter(o => !specific.some(s => s.key === o.name))
            .map(o => ({
                key: o.name,
                type: (o.type === 'number' || o.type === 'boolean') ? o.type : 'string' as 'string',
            }));

        return [...specific, ...outputProps];
    };

    const renderInputControl = (element: CanvasElement, index: number): React.ReactNode => {
        const valuePinConnected = connections.some((connection) => connection.toId === element.id && connection.toInput === `input${index}`);
        const valuePinNode = element.type === 'action-required'
            || element.type === 'action-min'
            || element.type === 'action-max'
            || element.type === 'action-length'
            || element.type === 'action-regex'
            || element.type === 'action-add-class'
            || element.type === 'action-remove-class'
            || element.type === 'action-toggle-class'
            || element.type === 'action-set-text'
            || element.type === 'action-set-html'
            || element.type === 'action-set-value'
            || element.type === 'action-set-attr'
            || element.type === 'action-set-style'
            || element.type === 'action-notify'
            || element.type === 'action-redirect'
            || element.type === 'action-trigger-event'
            || element.type === 'action-if';
            
        if (element.type === 'action-if' && index === 1 && !valuePinConnected) {
            return <label className="reverse-toggle" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={element.data?.actionIfCondition === true} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionIfCondition: e.target.checked } } : elem)))} /> Condition</label>;
        }
        if (valuePinNode && index > 0 && valuePinConnected) return null;
        switch (element.type) {
            case 'fallback-event': {
                // Literal Fallback / Hold controls only while their pin is unwired.
                if (valuePinConnected || index === 0) return null;
                const update = (patch: Record<string, unknown>) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, ...patch } } : elem)));
                if (index === 1) {
                    return <input className="input-control" value={String(element.data?.fallbackEventValue ?? '')} placeholder="Fallback value" onClick={(e) => e.stopPropagation()} onChange={(e) => update({ fallbackEventValue: e.target.value })} />;
                }
                return <input type="number" min={0} step={100} className="input-control" value={String(element.data?.fallbackEventDurationMs ?? 3000)} onClick={(e) => e.stopPropagation()} onChange={(e) => update({ fallbackEventDurationMs: Math.max(0, Number(e.target.value) || 0) })} />;
            }
            case 'output':
                // The Output node uses the special layout; its target controls
                // live in the config column (Element pin / ID select / Use ID
                // Input). Nothing to render per input row here.
                return null;
            case 'action-set-text':
            case 'action-set-html':
            case 'action-set-value':
            case 'action-set-attr':
            case 'action-set-style':
            case 'action-set-visibility':
            case 'action-enable':
            case 'action-disable':
            case 'action-focus':
            case 'action-scroll-to':
            case 'action-notify':
            case 'action-redirect':
            case 'action-trigger-event': {
                if (index === 0 && element.type === 'action-set-visibility') return <select className="input-control" value={String(element.data?.actionVisibility || 'toggle')} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionVisibility: e.target.value as 'show' | 'hide' | 'toggle' } } : elem)))}><option value="show">Show</option><option value="hide">Hide</option><option value="toggle">Toggle</option></select>;
                // Attribute name / CSS property are the node's OWN config,
                // not "the value" -- they must render at index 0 (the
                // 'action' attach-to-parent pin's row, never subject to the
                // valuePinConnected gate above) so they stay visible once the
                // VALUE pin (index 1) is wired. Rendering them at index 1
                // instead (as a previous version of this file did) meant
                // `if (valuePinNode && index > 0 && valuePinConnected) return
                // null;` hid the field the instant a value was wired in,
                // permanently freezing actionAttrName/actionStyleProperty at
                // their default empty string -- e.g. "CSS Color -> Set
                // Style" silently no-op'd forever because the CSS property
                // field could never be typed into once a value was wired.
                if (index === 0 && element.type === 'action-set-attr') return <input className="input-control" value={String(element.data?.actionAttrName || '')} placeholder="Attribute name" onClick={(e) => e.stopPropagation()} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionAttrName: e.target.value } } : elem)))} />;
                if (index === 0 && element.type === 'action-set-style') return <input className="input-control" value={String(element.data?.actionStyleProperty || '')} placeholder="CSS property (e.g. color, background-color)" onClick={(e) => e.stopPropagation()} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionStyleProperty: e.target.value } } : elem)))} />;
                if (index === 0) return null;
                if (element.type === 'action-set-visibility') return <select className="input-control" value={String(element.data?.actionVisibility || 'toggle')} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionVisibility: e.target.value as 'show' | 'hide' | 'toggle' } } : elem)))}><option value="show">Show</option><option value="hide">Hide</option><option value="toggle">Toggle</option></select>;
                if (element.type === 'action-notify') return <input className="input-control" value={String(element.data?.actionNotifyMessage || '')} placeholder="Notification" onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionNotifyMessage: e.target.value } } : elem)))} />;
                if (element.type === 'action-trigger-event') return <input className="input-control" value={String(element.data?.actionEventName || '')} placeholder="Event name" onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionEventName: e.target.value } } : elem)))} />;
                if (element.type === 'action-redirect') return <input className="input-control" value={String(element.data?.valueText || '')} placeholder="URL" onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, valueText: e.target.value } } : elem)))} />;
                return <input className="input-control" value={String(element.data?.valueText ?? element.data?.value ?? '')} placeholder="Value" onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, valueText: e.target.value } } : elem)))} />;
            }
            case 'action-event': {
                if (index !== 0) return null;
                // input1 is the optional Element pin (input0 stays the
                // existing 'action' attach-to-parent slot rendered below).
                const elementPinConnected = connections.some((connection) => connection.toId === element.id && connection.toInput === 'input1');
                return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ fontSize: '10px', color: elementPinConnected ? '#86efac' : '#94a3b8' }}>
                            {elementPinConnected
                                ? 'Element: from connected pin (overrides the ID below)'
                                : 'Element: connect a pin, or use the ID below'}
                        </div>
                        {(!isGutenbergHost || element.data?.actionUseManualId) ? (
                            <input
                                type="text"
                                className="input-control"
                                value={String(element.data?.actionTargetManualId || '')}
                                placeholder="Element ID"
                                onChange={(e) => {
                                    const actionTargetManualId = e.target.value;
                                    setElements((prev) =>
                                        updateElementValueTypes(
                                            prev.map((elem) =>
                                                elem.id === element.id
                                                    ? { ...elem, data: { ...elem.data, actionTargetManualId } }
                                                    : elem
                                            )
                                        )
                                    );
                                }}
                            />
                        ) : (
                            <select
                                className="input-control"
                                value={String(element.data?.actionTargetId || '')}
                                onChange={(e) => {
                                    const actionTargetId = e.target.value;
                                    setElements((prev) =>
                                        updateElementValueTypes(
                                            prev.map((elem) =>
                                                elem.id === element.id
                                                    ? { ...elem, data: { ...elem.data, actionTargetId } }
                                                    : elem
                                            )
                                        )
                                    );
                                }}
                            >
                                <option value="">-- Element ID --</option>
                                {detectedElements.map((detectedEl) => (
                                    <option key={detectedEl.id} value={detectedEl.id}>
                                        {detectedEl.name} ({detectedEl.id})
                                    </option>
                                ))}
                            </select>
                        )}
                        <select
                            className="input-control"
                            value={String(element.data?.actionEventType || 'change')}
                            onChange={(e) => {
                                const actionEventType = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, actionEventType } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                        >
                            <option value="change">change</option>
                            <option value="input">input</option>
                            <option value="click">click</option>
                            <option value="focus">focus</option>
                            <option value="blur">blur</option>
                            <option value="keydown">keydown</option>
                            <option value="keyup">keyup</option>
                        </select>
                        {isGutenbergHost && (
                        <div style={{ marginTop: '4px', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '4px' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#94a3b8', cursor: 'pointer', userSelect: 'none' }}>
                                <input
                                    type="checkbox"
                                    checked={!!element.data?.actionUseManualId}
                                    onChange={(e) => {
                                        const actionUseManualId = e.target.checked;
                                        setElements((prev) =>
                                            updateElementValueTypes(
                                                prev.map((elem) =>
                                                    elem.id === element.id
                                                        ? { ...elem, data: { ...elem.data, actionUseManualId } }
                                                        : elem
                                                )
                                            )
                                        );
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    style={{ cursor: 'pointer' }}
                                />
                                Manual ID
                            </label>
                        </div>
                        )}
                    </div>
                );
            }
            case 'action-required':
                if (index === 1) return <label className="reverse-toggle" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={element.data?.actionRequired !== false} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionRequired: e.target.checked } } : elem)))} /> Required</label>;
                return null;
            case 'action-min':
                if (index === 1) return <input type="number" className="input-control" value={String(element.data?.actionMin ?? 0)} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionMin: Number(e.target.value) || 0 } } : elem)))} placeholder="Min" onClick={(e) => e.stopPropagation()} />;
                return null;
            case 'action-max':
                if (index === 1) return <input type="number" className="input-control" value={String(element.data?.actionMax ?? 100)} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionMax: Number(e.target.value) || 0 } } : elem)))} placeholder="Max" onClick={(e) => e.stopPropagation()} />;
                return null;
            case 'action-length':
                if (index === 1 || index === 2) return <input type="number" className="input-control" value={String(index === 1 ? (element.data?.actionMinLength ?? 0) : (element.data?.actionMaxLength ?? 0))} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, [index === 1 ? 'actionMinLength' : 'actionMaxLength']: Number(e.target.value) || 0 } } : elem)))} placeholder={index === 1 ? 'Min length' : 'Max length'} onClick={(e) => e.stopPropagation()} />;
                return null;
            case 'action-regex':
                if (index === 1) return <input type="text" className="input-control" value={String(element.data?.actionRegexPattern || '')} placeholder="Pattern" onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionRegexPattern: e.target.value } } : elem)))} onClick={(e) => e.stopPropagation()} />;
                return null;
            case 'action-add-class':
            case 'action-remove-class':
            case 'action-toggle-class':
                if (index === 1) return <input type="text" className="input-control" value={String(element.data?.actionClassName || '')} placeholder="CSS class" onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === element.id ? { ...elem, data: { ...elem.data, actionClassName: e.target.value } } : elem)))} onClick={(e) => e.stopPropagation()} />;
                return null;
            case 'action-block':
                if (index !== 0) return null;
                return (
                    <div className="input-control" style={{ padding: '10px', cursor: 'default' }}>
                        Action chain extender
                    </div>
                );
            case 'calculation': {
                const connected = connections.some((connection) => connection.toId === element.id && connection.toInput === `input${index}`);
                const inputValue = element.data?.inputValues?.[index] ?? 0;
                if (!connected) {
                    return (
                        <input
                            type="number"
                            className="input-control"
                            value={String(inputValue)}
                            onChange={(e) => {
                                const value = parseFloat(e.target.value) || 0;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) => {
                                            if (elem.id !== element.id) return elem;
                                            const currentInputs = [...(elem.data?.inputValues || [])];
                                            currentInputs[index] = value;
                                            return { ...elem, data: { ...elem.data, inputValues: currentInputs } };
                                        })
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            placeholder={`Input ${index + 1}`}
                        />
                    );
                }
                return null;
            }
            case 'case-range': {
                const hasMinConnection = connections.some((connection) => connection.toId === element.id && connection.toInput === 'input0');
                const hasMaxConnection = connections.some((connection) => connection.toId === element.id && connection.toInput === 'input1');
                const hasOutConnection = connections.some((connection) => connection.toId === element.id && connection.toInput === 'input2');
                if (index === 0) {
                    return !hasMinConnection ? (
                        <input
                            type="number"
                            className="input-control"
                            value={element.data?.min || 0}
                            onChange={(e) => {
                                const min = parseFloat(e.target.value) || 0;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, min } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            placeholder="Min"
                        />
                    ) : <div className="input-placeholder" />;
                }
                if (index === 1) {
                    return !hasMaxConnection ? (
                        <input
                            type="number"
                            className="input-control"
                            value={element.data?.max || 100}
                            onChange={(e) => {
                                const max = parseFloat(e.target.value) || 100;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, max } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            placeholder="Max"
                        />
                    ) : <div className="input-placeholder" />;
                }
                if (index === 2) {
                    return !hasOutConnection ? (
                        <input
                            type="text"
                            className="input-control"
                            value={element.data?.out || ''}
                            onChange={(e) => {
                                const out = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, out } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            placeholder="Out value"
                        />
                    ) : <div className="input-placeholder" />;
                }
                return null;
            }
            case 'case-value': {
                const hasValueConnection = connections.some((connection) => connection.toId === element.id && connection.toInput === 'input0');
                const hasOutConnection = connections.some((connection) => connection.toId === element.id && connection.toInput === 'input1');
                if (index === 0) {
                    return !hasValueConnection ? (
                        <input
                            type="text"
                            className="input-control"
                            value={String(element.data?.caseValue ?? '')}
                            onChange={(e) => {
                                const caseValue = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, caseValue } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            placeholder="Value"
                        />
                    ) : <div className="input-placeholder" />;
                }
                if (index === 1) {
                    return !hasOutConnection ? (
                        <input
                            type="text"
                            className="input-control"
                            value={element.data?.out || ''}
                            onChange={(e) => {
                                const out = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, out } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            placeholder="Out value"
                        />
                    ) : <div className="input-placeholder" />;
                }
                return null;
            }
            case 'case-default': {
                const hasOutConnection = connections.some((c) => c.toId === element.id && c.toInput === 'input0');
                // Check if connected to switch-branch
                const connectedToSwitchBranch = connections.some((c) => {
                    if (c.fromId !== element.id || c.fromOutput !== 'output0') return false;
                    const targetEl = elements.find(el => el.id === c.toId);
                    return targetEl?.type === 'switch-branch';
                });
                if (index !== 0) return null;
                // Hide control when connected to switch-branch, but keep placeholder for layout
                if (connectedToSwitchBranch) {
                    return <div className="input-placeholder" style={{ visibility: 'hidden' }} />;
                }
                return !hasOutConnection ? (
                    <input
                        type="text"
                        className="input-control"
                        value={element.data?.out || ''}
                        onChange={(e) => {
                            const out = e.target.value;
                            setElements((prev) =>
                                updateElementValueTypes(
                                    prev.map((elem) =>
                                        elem.id === element.id
                                            ? { ...elem, data: { ...elem.data, out } }
                                            : elem
                                    )
                                )
                            );
                        }}
                        onClick={(e) => e.stopPropagation()}
                        placeholder="Default value"
                    />
                ) : <div className="input-placeholder" />;
            }
            case 'regex':
                if (index !== 0) return null;
                return (
                    <input
                        type="text"
                        className="input-control"
                        value={element.data?.regexPattern || ''}
                        onChange={(e) => {
                            const regexPattern = e.target.value;
                            setElements((prev) =>
                                updateElementValueTypes(
                                    prev.map((elem) =>
                                        elem.id === element.id
                                            ? { ...elem, data: { ...elem.data, regexPattern } }
                                            : elem
                                    )
                                )
                            );
                        }}
                        onClick={(e) => e.stopPropagation()}
                        placeholder="/regex/i"
                    />
                );
            case 'cut-a':
            case 'cut-b':
            case 'cut-c':
                if (index !== 0) return null;
                return (
                    <label className="reverse-toggle" onClick={(e) => e.stopPropagation()}>
                        <input
                            type="checkbox"
                            checked={Boolean(element.data?.reverse)}
                            onChange={(e) => {
                                const reverse = e.target.checked;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, reverse } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                        />
                        Reverse
                    </label>
                );
            case 'gradient': {
                const colorCount = getGradientColorCount(element);
                const angleIndex = colorCount;
                if (index < colorCount) {
                    const hasColorConnection = connections.some((connection) => connection.toId === element.id && connection.toInput === `input${index}`);
                    const colorValue = getGradientColorByIndex(element, index);
                    return !hasColorConnection ? (
                        <input
                            type="text"
                            className="input-control"
                            value={colorValue}
                            onChange={(e) => {
                                const nextValue = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) => {
                                            if (elem.id !== element.id) return elem;
                                            const nextColors = ensureGradientColors(elem.data?.gradientColors, getGradientColorCount(elem));
                                            nextColors[index] = nextValue;
                                            return {
                                                ...elem,
                                                data: {
                                                    ...elem.data,
                                                    gradientColors: nextColors,
                                                    gradientFrom: nextColors[0],
                                                    gradientMid: nextColors[1],
                                                    gradientTo: nextColors[2],
                                                }
                                            };
                                        })
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            placeholder={`Color ${index + 1}`}
                        />
                    ) : <div className="input-placeholder" />;
                }
                if (index === angleIndex) {
                    return (
                        <input
                            type="number"
                            className="input-control"
                            value={String(element.data?.gradientAngle ?? 0)}
                            onChange={(e) => {
                                const gradientAngle = Number(e.target.value) || 0;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, gradientAngle } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                            placeholder="Angle"
                        />
                    );
                }
                return null;
            }
            case 'math':
                if (index !== 0) return null;
                return (
                    <select
                        className="input-control"
                        value={String(element.data?.mathFunction || 'sin')}
                        onChange={(e) => {
                            const mathFunction = e.target.value;
                            setElements((prev) =>
                                updateElementValueTypes(
                                    prev.map((elem) =>
                                        elem.id === element.id
                                            ? { ...elem, data: { ...elem.data, mathFunction } }
                                            : elem
                                    )
                                )
                            );
                        }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sqrt', 'abs', 'log', 'exp', 'floor', 'ceil', 'round'].map((name) => (
                            <option key={name} value={name}>{name}</option>
                        ))}
                    </select>
                );
            case 'array-sort':
                if (index !== 0) return null;
                const sortMode = String(element.data?.sortMode || 'number-asc');
                const arraySortFieldOptions = getArraySortFieldOptions(element);
                const showArraySortField = sortMode.startsWith('custom');
                return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <select
                            className="input-control"
                            value={sortMode}
                            onChange={(e) => {
                                const nextSortMode = e.target.value as NonNullable<CanvasElement['data']>['sortMode'];
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, sortMode: nextSortMode } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <option value="number-asc">Number asc</option>
                            <option value="number-desc">Number desc</option>
                            <option value="string-asc">String A-Z</option>
                            <option value="string-desc">String Z-A</option>
                            <option value="custom-asc">Custom field asc</option>
                            <option value="custom-desc">Custom field desc</option>
                        </select>
                        {showArraySortField ? (
                            arraySortFieldOptions.length > 0 ? (
                                <select
                                    className="input-control"
                                    value={String(element.data?.arraySortField || arraySortFieldOptions[0]?.id || '')}
                                    onChange={(e) => {
                                        const arraySortField = e.target.value;
                                        setElements((prev) =>
                                            updateElementValueTypes(
                                                prev.map((elem) =>
                                                    elem.id === element.id
                                                        ? { ...elem, data: { ...elem.data, arraySortField } }
                                                        : elem
                                                )
                                            )
                                        );
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <option value="">-- Field --</option>
                                    {arraySortFieldOptions.map((field) => (
                                        <option key={field.id} value={field.id}>
                                            {field.label} ({field.type})
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <input
                                    type="text"
                                    className="input-control"
                                    value={String(element.data?.arraySortField || '')}
                                    placeholder="Field path"
                                    onChange={(e) => {
                                        const arraySortField = e.target.value;
                                        setElements((prev) =>
                                            updateElementValueTypes(
                                                prev.map((elem) =>
                                                    elem.id === element.id
                                                        ? { ...elem, data: { ...elem.data, arraySortField } }
                                                        : elem
                                                )
                                            )
                                        );
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                />
                            )
                        ) : null}
                    </div>
                );
            case 'array': {
                if (index !== 0) return null;
                return (
                    <select
                        className="input-control"
                        value={String(element.data?.arrayItemType || 'number')}
                        onChange={(e) => {
                            const arrayItemType = e.target.value as ArrayItemType;
                            setElements((prev) =>
                                updateElementValueTypes(
                                    prev.map((elem) =>
                                        elem.id === element.id
                                            ? { ...elem, data: { ...elem.data, arrayItemType } }
                                            : elem
                                    )
                                )
                            );
                        }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <option value="number">Number</option>
                        <option value="string">String</option>
                        <option value="boolean">Boolean</option>
                        <option value="color">Color</option>
                        <option value="zip">Zip</option>
                        <option value="element">Element</option>
                    </select>
                );
            }
            case 'array-for-each-multi': {
                if (index !== 0) return null;
                const count = Math.min(5, Math.max(1, Number(element.data?.arrayMultiCount) || 2));
                return (
                    <select
                        className="input-control"
                        value={String(count)}
                        onChange={(e) => setElements((prev) => updateElementValueTypes(prev.map((elem) =>
                            elem.id === element.id ? { ...elem, data: { ...elem.data, arrayMultiCount: Math.min(5, Math.max(1, Number(e.target.value) || 1)) } } : elem
                        )))}
                        onClick={(e) => e.stopPropagation()}
                        title="Number of arrays processed in parallel"
                    >
                        {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} arrays</option>)}
                    </select>
                );
            }
            case 'array-for-each-context': {
                if (index !== 0) return null;
                const mode = (element.data?.arrayContextMode || 'current') as ArrayContextMode;
                const boundaryMode = element.data?.arrayContextBoundaryMode || 'empty';
                return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <select
                            className="input-control"
                            value={mode}
                            onChange={(e) => {
                                const arrayContextMode = e.target.value as ArrayContextMode;
                                setElements((prev) => updateElementValueTypes(prev.map((elem) =>
                                    elem.id === element.id ? { ...elem, data: { ...elem.data, arrayContextMode } } : elem
                                )));
                            }}
                            onClick={(e) => e.stopPropagation()}
                            title="Elements available in each iteration"
                        >
                            <option value="current">i</option>
                            <option value="current-next">i, i+1</option>
                            <option value="current-previous">i, i-1</option>
                            <option value="current-previous-next">i, i-1, i+1</option>
                        </select>
                        <select
                            className="input-control"
                            value={boundaryMode}
                            onChange={(e) => {
                                const arrayContextBoundaryMode = e.target.value as 'empty' | 'skip';
                                setElements((prev) => updateElementValueTypes(prev.map((elem) =>
                                    elem.id === element.id ? { ...elem, data: { ...elem.data, arrayContextBoundaryMode } } : elem
                                )));
                            }}
                            onClick={(e) => e.stopPropagation()}
                            title="What to do when a neighbour index is outside the array"
                        >
                            <option value="empty">Keep iteration (empty item)</option>
                            <option value="skip">Skip iteration</option>
                        </select>
                    </div>
                );
            }
            case 'chart-data': {
                if (element.data?.chartDataTypeCarrier) return null;
                if (index === 0) {
                    return (
                        <input
                            type="text"
                            className="input-control"
                            value={String(element.data?.chartDataLabel ?? 'label')}
                            placeholder="Label"
                            onChange={(e) => {
                                const chartDataLabel = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, chartDataLabel } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                        />
                    );
                }
                if (index === 1) {
                    return (
                        <input
                            type="number"
                            className="input-control"
                            value={String(element.data?.chartDataValueText ?? element.data?.chartDataValue ?? '')}
                            placeholder="Value"
                            onChange={(e) => {
                                const chartDataValueText = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, chartDataValueText } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onBlur={(e) => {
                                const raw = e.target.value.replace(',', '.');
                                const parsed = Number(raw);
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) => {
                                            if (elem.id !== element.id) return elem;
                                            const nextValue = Number.isFinite(parsed) ? parsed : Number(elem.data?.chartDataValue ?? 0);
                                            return {
                                                ...elem,
                                                data: {
                                                    ...elem.data,
                                                    chartDataValue: nextValue,
                                                    chartDataValueText: String(nextValue),
                                                }
                                            };
                                        })
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                        />
                    );
                }
                return null;
            }
            case 'api-request':
            case 'api-status': {
                if (index !== 0) return null;
                return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <input
                            type="text"
                            className="input-control"
                            value={String(element.data?.apiUrl || '')}
                            placeholder="API URL"
                            onChange={(e) => {
                                const apiUrl = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, apiUrl } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                        />
                        <select
                            className="input-control"
                            value={String(element.data?.apiMethod || 'GET').toUpperCase()}
                            onChange={(e) => {
                                const apiMethod = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, apiMethod } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((method) => (
                                <option key={method} value={method}>{method}</option>
                            ))}
                        </select>
                    </div>
                );
            }
            case 'api-field': {
                if (index !== 0) return null;
                return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <select
                            className="input-control"
                            value={String(element.data?.apiFieldType || 'string')}
                            onChange={(e) => {
                                const apiFieldType = e.target.value as NonNullable<CanvasElement['data']>['apiFieldType'];
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, apiFieldType } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            {['number', 'string', 'boolean', 'color', 'zip', 'case'].map((fieldType) => (
                                <option key={fieldType} value={fieldType}>{fieldType}</option>
                            ))}
                        </select>
                        <input
                            type="text"
                            className="input-control"
                            value={String(element.data?.apiFieldPath || '')}
                            placeholder="Field path"
                            onChange={(e) => {
                                const apiFieldPath = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, apiFieldPath } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                        />
                        <input
                            type="text"
                            className="input-control"
                            value={String(element.data?.apiFieldFallback || '')}
                            placeholder="Fallback"
                            onChange={(e) => {
                                const apiFieldFallback = e.target.value;
                                setElements((prev) =>
                                    updateElementValueTypes(
                                        prev.map((elem) =>
                                            elem.id === element.id
                                                ? { ...elem, data: { ...elem.data, apiFieldFallback } }
                                                : elem
                                        )
                                    )
                                );
                            }}
                            onClick={(e) => e.stopPropagation()}
                        />
                    </div>
                );
            }
            case 'api-list-mapper': {
                if (index !== 0) return null;
                return renderApiListMapperControls(element, (patch) => {
                    setElements((prev) =>
                        updateElementValueTypes(
                            prev.map((elem) =>
                                elem.id === element.id
                                    ? { ...elem, data: { ...elem.data, ...patch } }
                                    : elem
                            )
                        )
                    );
                });
            }
            case 'image-from-link':
                if (index !== 0) return null;
                return (
                    <input
                        type="text"
                        className="input-control"
                        value={String(element.data?.imageUrl || '')}
                        onChange={(e) => {
                            const imageUrl = e.target.value;
                            setElements((prev) =>
                                updateElementValueTypes(
                                    prev.map((elem) =>
                                        elem.id === element.id
                                            ? { ...elem, data: { ...elem.data, imageUrl } }
                                            : elem
                                    )
                                )
                            );
                        }}
                        onClick={(e) => e.stopPropagation()}
                        placeholder="Image URL"
                    />
                );
            case 'image-from-element':
                if (index !== 0) return null;
                return (
                    <input
                        type="text"
                        className="input-control"
                        value={String(element.data?.elementSelector || '')}
                        onChange={(e) => {
                            const elementSelector = e.target.value;
                            setElements((prev) =>
                                updateElementValueTypes(
                                    prev.map((elem) =>
                                        elem.id === element.id
                                            ? { ...elem, data: { ...elem.data, elementSelector } }
                                            : elem
                                    )
                                )
                            );
                        }}
                        onClick={(e) => e.stopPropagation()}
                        placeholder="Element selector"
                    />
                );
            default:
                return null;
        }
    };

    const renderOutputControl = (element: CanvasElement, index: number): React.ReactNode => {
        if (element.type === 'output' && customNodeMode) {
            return (
                <input
                    type="text"
                    className="input-control"
                    value={String((element.data?.outputLabels || outputInputLabels)[index] || '')}
                    onChange={(e) => {
                        const nextValue = e.target.value;
                        setElements((prev) =>
                            updateElementValueTypes(
                                prev.map((elem) => {
                                    if (elem.id !== element.id) return elem;
                                    const labels = [...(elem.data?.outputLabels || outputInputLabels)];
                                    labels[index] = nextValue;
                                    return { ...elem, data: { ...elem.data, outputLabels: labels } };
                                })
                            )
                        );
                    }}
                    onClick={(e) => e.stopPropagation()}
                    placeholder={`Output ${index + 1}`}
                />
            );
        }

        if (element.type === 'custom-node' && !element.data?.zipOutput && !element.data?.customNodeTypeCarrier) {
            return null;
        }

        if (element.type === 'array' || element.type.startsWith('array-') || element.type.startsWith('image-')) {
            return null;
        }

        return null;
    };

    const renderApiListMapperControls = (element: CanvasElement, updateApiNode: (patch: Record<string, unknown>) => void): React.ReactNode => {
        const itemType = String(element.data?.apiListItemType || 'string').trim().toLowerCase();
        const isZipMode = itemType === 'zip' || itemType === 'case';
        const isChartDataMode = itemType === 'chart-data';
        const customNodeId = String(element.data?.apiListCustomNodeId || '').trim();
        const customNodeFields = isZipMode ? getCustomNodeInputSchema(customNodeId) : [];
        const fieldMappings = Array.isArray(element.data?.apiListFieldMappings)
            ? element.data.apiListFieldMappings
            : [];

        const syncMappingsForFields = (nextCustomNodeId: string) => {
            const nextFields = getCustomNodeInputSchema(nextCustomNodeId);
            const nextMappings = nextFields.map((field, index) => {
                const existing = fieldMappings.find((mapping) => String(mapping?.fieldId || '').trim() === String(field.id || '').trim())
                    || fieldMappings[index]
                    || null;
                return {
                    fieldId: String(field.id || '').trim() || `field-${index + 1}`,
                    path: String(existing?.path || '').trim(),
                };
            });
            updateApiNode({
                        apiListCustomNodeId: nextCustomNodeId,
                        apiListFieldMappings: nextMappings,
                    });
                };

        return (
            <div
                className="api-list-mapper-scroll"
                style={{ display: 'flex', flexDirection: 'column', gap: '3px', maxHeight: '132px', overflowY: 'auto', paddingRight: '4px' }}
                onMouseEnter={() => { apiListMapperScrollLockRef.current = true; }}
                onMouseLeave={() => { apiListMapperScrollLockRef.current = false; }}
                onWheelCapture={(e) => e.stopPropagation()}
                onMouseDownCapture={(e) => e.stopPropagation()}
                onPointerDownCapture={(e) => e.stopPropagation()}
            >
                <ConfigFieldLabel>Match Mode</ConfigFieldLabel>
                <select
                    className="input-control"
                    value={String(element.data?.apiListMatchMode || 'auto')}
                    onChange={(e) => updateApiNode({ apiListMatchMode: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                >
                    <option value="auto">Auto</option>
                    <option value="names">Field names</option>
                    <option value="types">Field types</option>
                </select>

                <input
                    type="text"
                    className="input-control"
                    value={String(element.data?.apiListPath || '')}
                    placeholder="Array path"
                    onChange={(e) => updateApiNode({ apiListPath: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                />

                <ConfigFieldLabel>Item Type</ConfigFieldLabel>
                <select
                    className="input-control"
                    value={String(element.data?.apiListItemType || 'string')}
                    onChange={(e) => {
                        const nextType = e.target.value;
                        updateApiNode({
                            apiListItemType: nextType,
                            ...(nextType === 'zip' || nextType === 'case'
                                ? { apiListValueField: '' }
                                : nextType === 'chart-data'
                                    ? { apiListCustomNodeId: '', apiListFieldMappings: [], apiListLabelField: String(element.data?.apiListLabelField || 'label'), apiListValueField: String(element.data?.apiListValueField || 'value') }
                                    : { apiListCustomNodeId: '', apiListFieldMappings: [] }),
                        });
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <option value="number">number</option>
                    <option value="string">string</option>
                    <option value="boolean">boolean</option>
                    <option value="color">color</option>
                    <option value="zip">zip</option>
                    <option value="chart-data">chart data</option>
                    <option value="case">case</option>
                </select>

                {isZipMode ? (
                    <>
                        <select
                            className="input-control"
                            value={customNodeId}
                            onChange={(e) => syncMappingsForFields(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <option value="">Select custom node</option>
                            {configuredCustomNodes.map((node: any) => {
                                const nodeId = String(node?.id || '').trim();
                                if (!nodeId) {
                                    return null;
                                }
                                const nodeName = String(node?.name || nodeId).trim();
                                return (
                                    <option key={nodeId} value={nodeId}>{nodeName}</option>
                                );
                            })}
                        </select>
                        {customNodeFields.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                {customNodeFields.map((field, index) => {
                                    const mapping = fieldMappings.find((item) => String(item?.fieldId || '').trim() === String(field.id || '').trim())
                                        || fieldMappings[index]
                                        || null;
                                    return (
                                        <div
                                            key={`${field.id}-${index}`}
                                            style={{
                                                display: 'grid',
                                                gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.35fr)',
                                                gap: '6px',
                                                alignItems: 'center'
                                            }}
                                        >
                                            <div style={{
                                                fontSize: '11px',
                                                color: '#e5eef9',
                                                opacity: 1,
                                                lineHeight: 1.2,
                                                background: 'rgba(15, 23, 42, 0.55)',
                                                border: '1px solid rgba(255, 255, 255, 0.08)',
                                                borderRadius: '6px',
                                                padding: '2px 6px',
                                            }}>
                                                {field.label}
                                                <span style={{ opacity: 0.72 }}> ({field.type})</span>
                                            </div>
                                            <input
                                                type="text"
                                                className="input-control"
                                                value={String(mapping?.path || '')}
                                                placeholder={`Path for ${field.label}`}
                                                onChange={(e) => {
                                                    const nextPath = e.target.value;
                                                    const nextMappings = [...fieldMappings];
                                                    nextMappings[index] = {
                                                        fieldId: String(field.id || '').trim() || `field-${index + 1}`,
                                                        path: nextPath,
                                                    };
                                                    updateApiNode({
                                                        apiListCustomNodeId: customNodeId,
                                                        apiListFieldMappings: nextMappings,
                                                    });
                                                }}
                                                onClick={(e) => e.stopPropagation()}
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div style={{ fontSize: '11px', opacity: 0.75, lineHeight: 1.4 }}>
                                Select a custom node to map its input fields.
                            </div>
                        )}
                    </>
                ) : isChartDataMode ? (
                    <>
                        <input
                            type="text"
                            className="input-control"
                            value={String(element.data?.apiListLabelField || 'label')}
                            placeholder="Label field path"
                            onChange={(e) => updateApiNode({ apiListLabelField: e.target.value })}
                            onClick={(e) => e.stopPropagation()}
                        />
                        <input
                            type="text"
                            className="input-control"
                            value={String(element.data?.apiListValueField || 'value')}
                            placeholder="Value field path"
                            onChange={(e) => updateApiNode({ apiListValueField: e.target.value })}
                            onClick={(e) => e.stopPropagation()}
                        />
                    </>
                ) : (
                    <input
                        type="text"
                        className="input-control"
                        value={String(element.data?.apiListValueField || '')}
                        placeholder="Field path"
                        onChange={(e) => {
                            const nextPath = e.target.value;
                            updateApiNode({
                                apiListValueField: nextPath,
                                apiListLabelField: nextPath,
                            });
                        }}
                        onClick={(e) => e.stopPropagation()}
                    />
                )}
            </div>
        );
    };

    const renderSendEmailControls = (el: CanvasElement): React.ReactNode => {
        const updateSendEmail = (patch: Record<string, unknown>) => {
            setElements((prev) =>
                updateElementValueTypes(
                    prev.map((elem) => (elem.id === el.id ? { ...elem, data: { ...elem.data, ...patch } } : elem))
                )
            );
        };

        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }} onClick={(e) => e.stopPropagation()}>
                <input
                    type="text"
                    className="input-control"
                    value={String(el.data?.sendEmailRecipient || '')}
                    placeholder="Recipient (fallback)"
                    onChange={(e) => updateSendEmail({ sendEmailRecipient: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                />
                <input
                    type="text"
                    className="input-control"
                    value={String(el.data?.sendEmailSubject || '')}
                    placeholder="Subject (fallback)"
                    onChange={(e) => updateSendEmail({ sendEmailSubject: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                />
                <input
                    type="text"
                    className="input-control"
                    value={String(el.data?.sendEmailMessage || '')}
                    placeholder="Message (fallback)"
                    onChange={(e) => updateSendEmail({ sendEmailMessage: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                />
                <div style={{ marginTop: '4px', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '4px' }}>
                    <label className="reverse-toggle" onClick={(e) => e.stopPropagation()}>
                        <input
                            type="checkbox"
                            checked={!!el.data?.sendEmailAllowAnonymous}
                            onChange={(e) => updateSendEmail({ sendEmailAllowAnonymous: e.target.checked })}
                        />
                        Allow anonymous visitors to trigger this
                    </label>
                </div>
                {getDbApiConfig()?.canManage && (() => {
                    const test = emailTests[el.id];
                    const runTest = () => {
                        setEmailTests((prev) => ({ ...prev, [el.id]: { sending: true, text: '' } }));
                        dbApiFetch<{ ok?: boolean; to?: string; mailer?: string; from?: string; error?: string }>('send-email/test', 'POST', { to: String(el.data?.sendEmailRecipient || '') })
                            .then((result) => {
                                const ok = !!result?.ok;
                                const via = result?.mailer === 'smtp' ? 'SMTP' : result?.mailer === 'mail' ? 'PHP mail()' : (result?.mailer || 'the default mailer');
                                const text = ok
                                    ? `WordPress accepted it for ${result?.to} (via ${via}, from ${result?.from || 'unknown'}).${result?.mailer === 'mail' ? ' PHP mail() is often dropped or sent to spam - an SMTP plugin is recommended.' : ''} Not in the inbox? Check spam.`
                                    : `WordPress could not send: ${result?.error || 'unknown error'}`;
                                setEmailTests((prev) => ({ ...prev, [el.id]: { sending: false, ok, text } }));
                            })
                            .catch((error) => setEmailTests((prev) => ({ ...prev, [el.id]: { sending: false, ok: false, text: String(error?.message || error) } })));
                    };
                    return (
                        <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                            <button
                                type="button"
                                disabled={!!test?.sending}
                                onClick={(e) => { e.stopPropagation(); runTest(); }}
                                title="Sends a test message through WordPress (to the Recipient above, or to your own admin address)"
                                style={{ height: '26px', fontSize: '11px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(15,23,42,0.6)', color: '#e2e8f0', cursor: test?.sending ? 'default' : 'pointer' }}
                            >
                                {test?.sending ? 'Sending test...' : 'Send test email'}
                            </button>
                            {test && !test.sending && (
                                <div style={{ fontSize: '10px', lineHeight: 1.35, color: test.ok ? '#86efac' : '#fca5a5' }}>{test.text}</div>
                            )}
                        </div>
                    );
                })()}
            </div>
        );
    };

    const renderApiNodeControls = (el: CanvasElement): React.ReactNode => {
        const updateApiNode = (patch: Record<string, unknown>) => {
            setElements((prev) =>
                updateElementValueTypes(
                    prev.map((elem) => (elem.id === el.id ? { ...elem, data: { ...elem.data, ...patch } } : elem))
                )
            );
        };

        if (el.type === 'api-request' || el.type === 'api-status') {
            return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <input
                        type="text"
                        className="input-control"
                        value={String(el.data?.apiUrl || '')}
                        placeholder="API URL"
                        onChange={(e) => updateApiNode({ apiUrl: e.target.value })}
                        onClick={(e) => e.stopPropagation()}
                    />
                    <select
                        className="input-control"
                        value={String(el.data?.apiMethod || 'GET').toUpperCase()}
                        onChange={(e) => updateApiNode({ apiMethod: e.target.value })}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((method) => (
                            <option key={method} value={method}>{method}</option>
                        ))}
                    </select>
                    <input
                        type="text"
                        className="input-control"
                        value={String(el.data?.apiHeaders || '')}
                        placeholder='Headers JSON, e.g. {"Authorization":"Bearer ..."}'
                        onChange={(e) => updateApiNode({ apiHeaders: e.target.value })}
                        onClick={(e) => e.stopPropagation()}
                    />
                    <ConfigFieldLabel>Timeout (ms)</ConfigFieldLabel>
                    <input
                        type="number"
                        className="input-control"
                        value={String(el.data?.apiTimeout ?? 15000)}
                        placeholder="15000"
                        min={0}
                        onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            updateApiNode({ apiTimeout: Number.isFinite(v) && v > 0 ? v : 15000 });
                        }}
                        onClick={(e) => e.stopPropagation()}
                    />
                </div>
            );
        }

        if (el.type === 'api-field') {
            return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <ConfigFieldLabel>Field Type</ConfigFieldLabel>
                    <select
                        className="input-control"
                        value={String(el.data?.apiFieldType || 'string')}
                        onChange={(e) => updateApiNode({ apiFieldType: e.target.value })}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {['number', 'string', 'boolean', 'color', 'zip', 'case'].map((fieldType) => (
                            <option key={fieldType} value={fieldType}>{fieldType}</option>
                        ))}
                    </select>
                    <input
                        type="text"
                        className="input-control"
                        value={String(el.data?.apiFieldPath || '')}
                        placeholder="Field path"
                        onChange={(e) => updateApiNode({ apiFieldPath: e.target.value })}
                        onClick={(e) => e.stopPropagation()}
                    />
                    <input
                        type="text"
                        className="input-control"
                        value={String(el.data?.apiFieldFallback || '')}
                        placeholder="Fallback"
                        onChange={(e) => updateApiNode({ apiFieldFallback: e.target.value })}
                        onClick={(e) => e.stopPropagation()}
                    />
                </div>
            );
        }

        if (el.type === 'api-list-mapper') {
            return renderApiListMapperControls(el, updateApiNode);
        }

        return null;
    };

    const getInputLabel = (element: CanvasElement, index: number): string => {
        switch (element.type) {
            case 'raw-html': {
                const slot = selectedRawHtmlSlots(analyzeRawHtmlCached(String(element.data?.rawHtml || '')).slots, element.data?.rawHtmlSlots)[index];
                return slot ? slot.label : '';
            }
            case 'set-parent':
                return ['Element', 'Parent', 'Trigger'][index] || '';
            case 'clone-element':
                return ['Element', 'Trigger'][index] || '';
            case 'elements-by-class':
                return ['Class', 'Scope'][index] || '';
            case 'find-child':
                return ['Element', 'Selector'][index] || '';
            case 'debug-console-log':
            case 'debug-console-warn':
            case 'debug-message-log':
            case 'debug-message-warn':
                return index === 1 ? 'Trigger' : 'Value';
            case 'calculation':
                return `Input ${index + 1}`;
            case 'condition':
                if (index === 0) return 'Left';
                if (index === 1) return 'Right';
                return '';
            case 'switch': {
                if (index === 0) return 'Value';
                // Check if a case-default is connected to this exact pin index
                const defaultConn = connections.find((c) => {
                    if (c.toId !== element.id || getInputIndex(c.toInput) !== index) return false;
                    return elements.find((el) => el.id === c.fromId)?.type === 'case-default';
                });
                if (defaultConn) return 'Default';
                return `Case ${index}`;
            }
            case 'case-range':
                if (index === 0) return 'Min';
                if (index === 1) return 'Max';
                if (index === 2) return 'Out';
                return '';
            case 'case-value':
                if (index === 0) return 'Value';
                if (index === 1) return 'Out';
                return '';
            case 'case-default':
                if (index === 0) return 'Out';
                return '';
            case 'regex':
                return 'Text';
            case 'concat':
                return index === 0 ? 'A' : 'B';
            case 'cut-a':
                return index === 0 ? 'Text' : 'Find';
            case 'cut-b':
                return index === 0 ? 'Text' : 'Index';
            case 'cut-c':
                if (index === 0) return 'Text';
                if (index === 1) return 'Start';
                if (index === 2) return 'End';
                return '';
            case 'string-count-chars':
            case 'string-count-words':
            case 'string-to-number':
                return 'Text';
            case 'string-find-start':
            case 'string-find-end':
                return index === 0 ? 'Text' : 'Find';
            case 'number-to-string':
                return 'Value';
            case 'memory-write-number':
            case 'memory-write-string':
            case 'memory-write-boolean':
                return index === 0 ? 'Value' : 'Reset';
            case 'memory-delete':
            case 'memory-increment':
                return 'Trigger';
            case 'memory-array-append':
            case 'memory-array-remove':
                return index === 0 ? 'Item' : 'Trigger';
            case 'event-processor':
                return index === 0 ? 'Event' : 'Payload';
            case 'bool-count':
                return `Bool ${index + 1}`;
            case 'color':
                return '';
            case 'gradient': {
                const colorCount = getGradientColorCount(element);
                if (index < colorCount) {
                    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
                    const suffix = index < alphabet.length ? alphabet[index] : String(index + 1);
                    return `Color ${suffix}`;
                }
                if (index === colorCount) return 'Angle';
                return '';
            }
            case 'custom-node': {
                const schema = Array.isArray(element.data?.customInputSchema) ? element.data?.customInputSchema : [];
                return schema[index]?.label || `Input ${index + 1}`;
            }
            case 'unzip':
                return 'Zip';
            case 'math':
                return 'Value';
            case 'number':
                return 'Value';
            case 'constant-boolean':
            case 'constant-string':
                return '';
            case 'main':
                if (customNodeMode) {
                    return `Output ${index + 1}`;
                }
                if (mainElementType === 'logic') {
                    const slotIndex = Math.floor(index / 4);
                    const slotPin = index % 4;
                    const slotLabel = `[${slotIndex + 1}]`;
                    if (slotPin === 0) return `${slotLabel} Value`;
                    if (slotPin === 1) return `${slotLabel} Background`;
                    if (slotPin === 2) return `${slotLabel} Color`;
                    return `${slotLabel} Disabled`;
                }
                if (index === 0) return 'Value';
                if (index === 1) return 'Background';
                if (index === 2) return 'Color';
                if (index === 3) return 'Disabled';
                return '';
            case 'output': {
                if (!customNodeMode && index === 0) return 'Element';
                const valueIndex = customNodeMode ? index : index - 1;
                if (customNodeMode && element.data?.outputLabels) {
                    return element.data.outputLabels[valueIndex] || outputInputLabels[valueIndex] || '';
                }
                return outputInputLabels[valueIndex] || '';
            }
            case 'node':
                if (index === 0) return 'Condition';
                if (index === 1) return 'True';
                if (index === 2) return 'False';
                return '';
            case 'node-branch':
                if (index === 0) return 'Condition';
                return 'Value';
            case 'switch-branch':
                if (index === 0) return 'Value';
                if (index === 1) return 'Compare';
                // Check if a case-default is connected to this exact pin index
                const defaultConnSwitchBranch = connections.find((c) => {
                    if (c.toId !== element.id || getInputIndex(c.toInput) !== index) return false;
                    return elements.find((el) => el.id === c.fromId)?.type === 'case-default';
                });
                if (defaultConnSwitchBranch) return 'Default';
                return `Case ${index - 2}`;
            case 'css-unit':
                return 'Number';
            case 'css-margin':
            case 'css-padding':
                if (index === 0) return 'Top';
                if (index === 1) return 'Right';
                if (index === 2) return 'Bottom';
                return 'Left';
            case 'css-width':
            case 'css-height':
            case 'css-font-size':
                return 'Value';
            case 'css-color':
                return 'Color';
            case 'css-text':
            case 'css-display':
                return '';
            case 'and':
            case 'or':
                return index === 0 ? 'A' : 'B';
            case 'fallback':
                return index === 0 ? 'Primary' : 'Fallback';
            case 'fallback-event':
                return ['Main', 'Fallback', 'Hold (ms)'][index] || '';
            case 'wait':
                return index === 0 ? 'Value' : 'Wait (ms)';
            case 'clamp':
                if (index === 0) return 'Value';
                if (index === 1) return 'Min';
                return 'Max';
            case 'min-val':
            case 'max-val':
                return index === 0 ? 'A' : 'B';
            case 'string-split':
            case 'string-replace':
            case 'string-trim':
            case 'string-upper':
            case 'string-lower':
                return 'Text';
            case 'string-includes':
                return index === 0 ? 'Text' : 'Find';
            case 'number-parse':
                return 'Text';
            case 'number-to-base':
                return 'Number';
            case 'multi-concat':
                return `Text ${index + 1}`;
            case 'object-build':
                return String(element.data?.objectKeys?.[index] || `key${index + 1}`);
            case 'css-join':
                return `CSS ${index + 1}`;
            case 'array':
                return 'Type';
            case 'array-push':
                return index === 0 ? 'Array' : 'Value';
            case 'array-pop':
            case 'array-sort':
                return 'Array';
            case 'array-remove-index':
                return index === 0 ? 'Array' : 'Index';
            case 'array-replace-index':
                if (index === 0) return 'Array';
                if (index === 1) return 'Index';
                return 'Value';
            case 'image-from-link':
                return 'URL';
            case 'image-from-element':
                return 'Element';
            case 'get-children':
                return 'Element';
            case 'api-request':
            case 'api-status':
                return index === 0 ? 'URL' : 'Body';
            case 'api-field':
                return index === 0 ? 'Source' : 'Path';
            case 'api-list-mapper':
                return index === 0 ? 'Request Data' : `Input ${index + 1}`;
            case 'form-data':
                return 'Element';
            case 'send-email':
                return ['Recipient', 'Subject', 'Message', 'Trigger'][index] || `Input ${index + 1}`;
            case 'db-table':
                return 'Connection';
            case 'db-fields':
            case 'db-join':
            case 'db-sort':
                return 'Query';
            case 'db-filter':
                return index === 0 ? 'Query' : 'Value';
            case 'db-select':
                return ['Query', 'Limit', 'Offset'][index] || '';
            case 'db-insert':
            case 'db-update': {
                if (index === 0) return 'Query';
                const columns = Array.isArray(element.data?.dbColumns) ? element.data.dbColumns : [];
                return index <= columns.length ? String(columns[index - 1] || `Column ${index}`) : 'Trigger';
            }
            case 'db-delete':
                return index === 0 ? 'Query' : 'Trigger';
            case 'action-event':
                // input0 stays the existing 'action' attach-to-parent slot;
                // input1 is the Element pin, not a generic 'Value' pin.
                return index === 0 ? 'Action' : 'Element';
            case 'action-block':
            case 'action-if':
            case 'action-required':
            case 'action-min':
            case 'action-max':
            case 'action-length':
            case 'action-regex':
            case 'action-add-class':
            case 'action-remove-class':
            case 'action-toggle-class':
                if (index === 0) return 'Action';
                if (element.type === 'action-if') return 'Condition';
                if (element.type === 'action-length') return index === 1 ? 'Min' : 'Max';
                return 'Value';
            case 'event-element':
            case 'event-id':
            case 'event-hover':
            case 'event-scroll':
                return 'Element';
            case 'chart-data':
                return index === 0 ? 'Label' : 'Value';
            case 'element-property':
                return 'Element';
            // New action nodes
            case 'action-set-text':
            case 'action-set-html':
            case 'action-set-value':
            case 'action-set-attr':
            case 'action-set-style':
            case 'action-set-visibility':
            case 'action-enable':
            case 'action-disable':
            case 'action-focus':
            case 'action-scroll-to':
            case 'action-notify':
            case 'action-redirect':
            case 'action-trigger-event':
                if (index === 0) return 'Action';
                if (index === 1) return 'Value';
                return '';
            case 'action-event-gate':
                return index === 0 ? 'Action' : 'Trigger';
            // New event nodes — no inputs
            case 'event-or':
            case 'event-and':
                return index === 0 ? 'A' : 'B';
            // New array nodes
            case 'array-map':
                return index === 0 ? 'Array' : 'Value';
            case 'array-filter':
                return index === 0 ? 'Array' : 'Condition';
            case 'array-reduce':
                return 'Array';
            case 'array-sum':
            case 'array-product':
                return 'Value';
            case 'array-find':
                return index === 0 ? 'Array' : 'Value';
            case 'array-for-each':
                return index === 0 ? 'Array' : 'Index';
            case 'array-for-each-context':
                return 'Array';
            case 'array-for-each-multi':
                return `Array ${index + 1}`;
            case 'array-collect':
                return 'Item';
            case 'array-contains':
                return index === 0 ? 'Array' : 'Value';
            case 'array-length':
                return 'Array';
            case 'array-merge':
                return index === 0 ? 'Array A' : 'Array B';
            case 'array-unique':
                return 'Array';
            case 'array-get-index':
                return index === 0 ? 'Array' : 'Index';
            case 'array-first-event':
                return index === 0 ? 'Event' : 'Value';
            case 'array-event-aggregate':
                return 'Event';
            default:
                return `Input ${index + 1}`;
        }
    };

    const getOutputLabel = (element: CanvasElement, index: number): string => {
        switch (element.type) {
            case 'raw-html':
            case 'set-parent':
                return 'Element';
            case 'clone-element':
                return index === 1 ? 'All Clones' : 'Clone';
            case 'elements-by-class':
                return index === 1 ? 'Count' : 'Elements';
            case 'debug-console-log':
            case 'debug-console-warn':
            case 'debug-message-log':
            case 'debug-message-warn':
                return 'Value';
            case 'number-to-base':
                return 'Text';
            case 'number-parse':
                return 'Number';
            case 'case-range':
            case 'case-value':
            case 'case-default':
            case 'switch':
            case 'node':
            case 'calculation':
            case 'condition':
                return 'Result';
            case 'node-branch':
                return index === 0 ? 'True' : 'False';
            case 'switch-branch':
                {
                    const caseConnections = connections
                        .filter(c => c.toId === element.id && c.toInput.startsWith('input') && getInputIndex(c.toInput) >= 2)
                        .sort((a, b) => getInputIndex(a.toInput) - getInputIndex(b.toInput));
                    const source = caseConnections[index] ? elementsById.get(caseConnections[index].fromId) : null;
                    return source?.type === 'case-default' ? 'Default' : `Case ${index}`;
                }
            case 'element-id':
            case 'memory-read-number':
            case 'memory-read-string':
            case 'memory-read-boolean':
            case 'memory-write-number':
            case 'memory-write-string':
            case 'memory-write-boolean':
            case 'memory-has':
            case 'memory-delete':
            case 'memory-increment':
            case 'memory-array-append':
            case 'memory-array-remove':
            case 'memory-array-read':
            case 'json-body':
            case 'event-id':
            case 'event-processor':
            case 'element':
            case 'number':
            case 'constant-boolean':
            case 'constant-string':
            case 'operator':
            case 'math':
            case 'comparison':
            case 'logic':
            case 'constant':
            case 'variable':
            case 'not':
            case 'and':
            case 'or':
            case 'fallback':
            case 'fallback-event':
            case 'clamp':
                return 'Value';
            case 'wait':
                return 'Value';
            case 'event-element':
                return 'Event';
            case 'element-property': {
                const keys = resolveElementPropertyOrderedKeys(element);
                if (getElementPropertyMode(element) === 'single') {
                    return keys[0] || 'Value';
                }
                return keys[index] || `Output ${index + 1}`;
            }
            case 'element-ref':
                return 'Element';
            // New event nodes
            case 'event-hover':
            case 'event-scroll':
            case 'event-page-load':
            case 'event-timer':
            case 'event-custom':
            case 'event-or':
            case 'event-and':
                return 'Event';
            case 'form-data':
                return index === 1 ? 'Submitted' : 'Data';
            case 'send-email':
                return ['Status', 'Sending', 'Sent', 'Failed'][index] || '';
            case 'db-connect':
                return 'Connection';
            case 'db-table':
            case 'db-fields':
            case 'db-join':
            case 'db-filter':
            case 'db-sort':
                return 'Query';
            case 'db-select':
                return ['Rows', 'First Row', 'Count', 'Status'][index] || '';
            case 'db-insert':
            case 'db-update':
            case 'db-delete':
                return 'Status';
            // New array nodes
            case 'array-map':
            case 'array-filter':
            case 'array-collect':
            case 'array-merge':
            case 'array-unique':
                return 'Array';
            case 'array-sum':
            case 'array-product':
                return 'Result';
            case 'array-for-each':
                return index === 0 ? 'Item' : 'Index';
            case 'array-for-each-context':
                {
                    const offset = getArrayContextOffsets(element.data?.arrayContextMode)[index] ?? 0;
                    return offset < 0 ? 'Previous' : offset > 0 ? 'Next' : 'Item';
                }
            case 'array-for-each-multi':
                return index === Math.min(5, Math.max(1, Number(element.data?.arrayMultiCount) || 1)) ? 'Index' : `Item ${index + 1}`;
            case 'array-find':
                return index === 0 ? 'Indexes' : 'Count';
            case 'array-contains':
                return 'Result';
            case 'array-length':
                return 'Length';
            case 'array-get-index':
                return 'Item';
            case 'array-first-event':
                return 'First Value';
            case 'array-event-aggregate':
                return 'Event';
            case 'get-children': {
                const mode = readGetChildrenMode(element.data);
                if (mode === 'single') return 'Child';
                if (readGetChildrenReturnAs(element.data) === 'children') return 'Children';
                // Child return-as: one pin per selected/all child, labelled by its
                // live descriptor when known.
                const childIndex = getChildrenPinChildIndex(element.data, index);
                if (childIndex === null) return `Child ${index}`;
                const detected = getGetChildrenDetectedChildren(element.id).find(
                    (child) => child.index === childIndex
                );
                return detected ? detected.label : `Child ${childIndex}`;
            }
            case 'find-child': {
                const detected = getGetChildrenDetectedChildren(element.id);
                return detected.length > 1 ? `Matches (${detected.length})` : 'Child';
            }
            case 'array-reduce':
                return 'Value';
            case 'regex':
                return 'Match';
            case 'concat':
            case 'cut-a':
            case 'cut-b':
            case 'cut-c':
                return 'Text';
            case 'string-count-chars':
                return 'Characters';
            case 'string-count-words':
                return 'Words';
            case 'string-find-start':
                return 'Start';
            case 'string-find-end':
                return 'End';
            case 'string-to-number':
                return 'Number';
            case 'number-to-string':
                return 'Text';
            case 'bool-count':
                return 'Count';
            case 'string-trim':
            case 'string-upper':
            case 'string-lower':
                return 'Value';
            case 'string-includes':
                return 'Result';
            case 'color':
            case 'gradient':
                return 'Color';
            case 'custom-node':
                return element.data?.zipOutput || element.data?.customNodeTypeCarrier
                    ? 'Zip'
                    : (
                        (Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0)
                            ? (element.data.customOutputSchema[index]?.label || `Output ${index + 1}`)
                            : (getCustomNodeOutputSchema(element.data?.customNodeId)[index]?.label || `Output ${index + 1}`)
                    );
            case 'unzip': {
                const schema = getUnzipKnownSchema(element)?.fields || (
                    Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0
                        ? element.data.customOutputSchema
                        : getCustomNodeOutputSchema(element.data?.customNodeId)
                );
                return schema[index]?.label || `Output ${index + 1}`;
            }
            case 'css-unit':
            case 'css-margin':
            case 'css-padding':
            case 'css-width':
            case 'css-height':
            case 'css-font-size':
            case 'css-display':
            case 'css-color':
            case 'css-text':
            case 'css-join':
                return 'CSS';
            case 'array':
            case 'array-push':
            case 'array-pop':
            case 'array-sort':
            case 'array-remove-index':
            case 'array-replace-index':
                return 'Array';
            case 'image-from-link':
            case 'image-from-element':
                return 'Image';
            case 'api-request':
                return 'Data';
            case 'api-status':
                return 'Status';
            case 'api-field':
                return 'Value';
            case 'api-list-mapper':
                return 'Array';
            case 'output':
                return 'Action';
            case 'action-if':
                return index === 0 ? 'True' : 'False';
            case 'action-event':
            case 'action-event-gate':
            case 'action-block':
            case 'action-required':
            case 'action-min':
            case 'action-max':
            case 'action-length':
            case 'action-regex':
            case 'action-add-class':
            case 'action-remove-class':
            case 'action-toggle-class':
                return 'Action';
            case 'chart-data':
                return 'Zip';
            default:
                return `Output-${index + 1}`;
        }
    };

    const renderOutputLabel = (element: CanvasElement, index: number): React.ReactNode => {
        if (element.type !== 'get-children') return getOutputLabel(element, index);
        const mode = readGetChildrenMode(element.data);
        const detected = getGetChildrenDetectedChildren(element.id);
        const childIndex = mode === 'single' ? readGetChildrenSingleIndex(element.data) : getChildrenPinChildIndex(element.data, index);
        const child = childIndex === null ? undefined : detected.find((item) => item.index === childIndex);
        if (!child) return getOutputLabel(element, index);

        const classes = child.classes && child.classes.length > 0
            ? child.classes
            : child.className.replace(/^\./, '').split('.').filter(Boolean);
        const tag = child.tag ? child.tag.toLowerCase() : 'element';
        const lastClass = classes[classes.length - 1];
        const shortLabel = `${tag}${lastClass ? `.${lastClass}` : ''}`;
        const key = `${element.id}:${index}`;
        const expanded = !!expandedChildClasses[key];
        if (classes.length <= 1) return shortLabel;
        return (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.2 }}>
                {!expanded ? shortLabel : (
                    <>
                        <div>{shortLabel}</div>
                        {classes.slice(0, -1).map((className) => <div key={className}>.{className}</div>)}
                    </>
                )}
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        setExpandedChildClasses((previous) => ({ ...previous, [key]: !expanded }));
                    }}
                    style={{ border: 0, padding: 0, marginTop: 2, background: 'transparent', color: '#86efac', fontSize: '10px', cursor: 'pointer' }}
                >
                    {expanded ? 'Show less' : 'Show all classes'}
                </button>
            </div>
        );
    };

    const getConnectedInputIndexesForElement = (
        elementId: string,
        sourceConnections: Connection[] = connectionsRef.current
    ): number[] => {
        return Array.from(new Set(sourceConnections
            .filter((connection) => connection.toId === elementId && connection.toInput.startsWith('input'))
            .map((connection) => getInputIndex(connection.toInput))
            .filter((index) => Number.isFinite(index) && index >= 0)))
            .sort((a, b) => a - b);
    };

    const getDynamicInputGapErrors = (
        sourceElements: CanvasElement[],
        sourceConnections: Connection[]
    ): Record<string, string> => {
        const errors: Record<string, string> = {};

        sourceElements.forEach((element) => {
            const dynamicConfig = (() => {
                if (element.type === 'calculation') {
                    return { startIndex: 0, label: 'Input' };
                }
                if (element.type === 'bool-count') {
                    return { startIndex: 0, label: 'Bool' };
                }
                if (element.type === 'switch') {
                    return { startIndex: 1, label: 'Case' };
                }
                if (element.type === 'switch-branch') {
                    return { startIndex: 2, label: 'Case' };
                }
                if (element.type === 'main' && customNodeMode) {
                    return { startIndex: 0, label: 'Input' };
                }
                return null;
            })();

            if (!dynamicConfig) {
                return;
            }

            const connectedIndexes = getConnectedInputIndexesForElement(element.id, sourceConnections)
                .filter((index) => index >= dynamicConfig.startIndex);

            if (connectedIndexes.length === 0) {
                return;
            }

            const highestConnected = connectedIndexes[connectedIndexes.length - 1];
            for (let index = dynamicConfig.startIndex; index <= highestConnected; index += 1) {
                if (!connectedIndexes.includes(index)) {
                    const labelNumber = dynamicConfig.label === 'Case' ? index : index + 1;
                    errors[element.id] = `${dynamicConfig.label} ${labelNumber} is missing while lower pins are connected.`;
                    break;
                }
            }
        });

        return errors;
    };

    const resolveZipSchema = (
        elementId: string,
        allElements: CanvasElement[],
        allConnections: Connection[],
        depth = 0
    ): Array<{ id: string; label: string; type: string }> => {
        if (depth > 20) return [];
        const el = allElements.find((item) => item.id === elementId);
        if (!el) return [];

        if (el.type === 'custom-node') {
            return Array.isArray(el.data?.customOutputSchema) ? el.data.customOutputSchema : [];
        }

        if (el.type === 'chart-data') {
            return [
                { id: 'label', label: 'label', type: 'string' },
                { id: 'value', label: 'value', type: 'number' },
            ];
        }

        const traceInputs: string[] = [];
        if (el.type === 'switch') {
            traceInputs.push('input0');
            const caseConns = allConnections.filter((connection) => connection.toId === el.id && getInputIndex(connection.toInput) > 0);
            caseConns.forEach((connection) => traceInputs.push(connection.toInput));
        } else if (el.type === 'node') {
            traceInputs.push('input1', 'input2');
        } else if (el.type === 'case-range' || el.type === 'case-value') {
            traceInputs.push(el.type === 'case-range' ? 'input2' : 'input1');
        } else {
            const inConns = allConnections.filter((connection) => connection.toId === el.id);
            inConns.forEach((connection) => traceInputs.push(connection.toInput));
        }

        for (const inputName of traceInputs) {
            const conn = allConnections.find((connection) => connection.toId === el.id && connection.toInput === inputName);
            if (!conn) continue;
            const schema = resolveZipSchema(conn.fromId, allElements, allConnections, depth + 1);
            if (schema.length > 0) return schema;
        }

        return [];
    };

    const dynamicInputGapErrors = React.useMemo(
        () => getDynamicInputGapErrors(elements, connections),
        [elements, connections, customNodeMode]
    );
    const hasDynamicInputGapErrors = Object.keys(dynamicInputGapErrors).length > 0;

    const serializeGraphFormulaLiteral = (value: unknown): string => {
        if (value === null || value === undefined) {
            return '0';
        }

        if (typeof value === 'number' && Number.isFinite(value)) {
            return String(value);
        }

        if (typeof value === 'boolean') {
            return value ? 'true' : 'false';
        }

        if (typeof value === 'string') {
            return JSON.stringify(value);
        }

        if (Array.isArray(value)) {
            return `[${value.map((entry) => serializeGraphFormulaLiteral(entry)).join(', ')}]`;
        }

        if (typeof value === 'object') {
            try {
                return JSON.stringify(value);
            } catch {
                return JSON.stringify(String(value));
            }
        }

        return JSON.stringify(String(value));
    };

    // Loop bodies are formulas inside formulas. Encoding the body as UTF-16
    // code units avoids a second/third layer of quote escaping when nested
    // For Each Multi / Context loops contain object payloads and actions.
    const serializeGraphLoopBody = (value: string): string => (
        `__nodeFormulaBody([${Array.from(String(value)).map((char) => char.charCodeAt(0)).join(',')}])`
    );

    const buildGraphFormulaFromState = (
        allElements: CanvasElement[],
        allConnections: Connection[],
        depth = 0
    ): string => {
        if (depth > 20) {
            return '';
        }

        const elementMap = new Map(allElements.map((item) => [item.id, item]));
        const getConnectionForInput = (elementId: string, inputName: string): Connection | undefined => (
            allConnections.find((connection) => connection.toId === elementId && connection.toInput === inputName)
        );
        const getConnectedExpression = (elementId: string, inputName: string): string | null => {
            const connection = getConnectionForInput(elementId, inputName);
            if (!connection) {
                return null;
            }

            const sourceElement = elementMap.get(connection.fromId);
            if (!sourceElement) {
                return null;
            }

            const outputIndex = Number.parseInt(String(connection.fromOutput || '').replace(/^output/i, ''), 10);
            return buildNodeExpression(sourceElement, Number.isFinite(outputIndex) && outputIndex >= 0 ? outputIndex : 0, depth + 1);
        };
        const getOutgoingConnections = (elementId: string, outputName: string = 'output0'): Connection[] => (
            allConnections.filter((connection) => connection.fromId === elementId && connection.fromOutput === outputName)
        );
        const buildActionPlanExpression = (
            element: CanvasElement,
            currentDepth = 0,
            inheritedTarget?: { elementExpr?: string; sourceId?: string }
        ): string | null => {
            if (!element || currentDepth > 24) {
                return null;
            }

            const childExpressions = getOutgoingConnections(element.id)
                .map((connection) => elementMap.get(connection.toId))
                .filter((child): child is CanvasElement => Boolean(child))
                .map((child) => buildActionPlanExpression(child, currentDepth + 1, inheritedTarget))
                .filter((entry): entry is string => Boolean(entry));

            switch (element.type) {
                case 'action-block':
                    return childExpressions.length > 0 ? `[${childExpressions.join(', ')}]` : null;
                case 'action-if': {
                    const falseChildExpressions = getOutgoingConnections(element.id, 'output1')
                        .map((connection) => elementMap.get(connection.toId))
                        .filter((child): child is CanvasElement => Boolean(child))
                        .map((child) => buildActionPlanExpression(child, currentDepth + 1, inheritedTarget))
                        .filter((entry): entry is string => Boolean(entry));
                    return `({ type: "actionIf", condition: ${getConnectedExpression(element.id, 'input1') || (element.data?.actionIfCondition ? 'true' : 'false')}, trueActions: [${childExpressions.join(', ')}], falseActions: [${falseChildExpressions.join(', ')}] })`;
                }
                case 'action-event': {
                    // Element input pin (input1 -- input0 stays the existing
                    // 'action' attach-to-parent slot, untouched) wins when
                    // wired -- a live reference, resolved fresh every
                    // execution, exactly like Output's Element pin. Falls back
                    // to the existing sourceId ID control (dropdown/manual)
                    // when unconnected; that fallback is untouched from before
                    // this change. If NEITHER is set, fall back to the
                    // enclosing Output's OWN target (inheritedTarget) -- e.g.
                    // "Output(targets X) -> Action Event -> Set Style" reads
                    // naturally as "when X fires this event, do this to X",
                    // without redundantly re-specifying X on the Action Event
                    // too. Previously, omitting a target here made this ENTIRE
                    // node (and everything wired under it) compile to `null` --
                    // silently dropped, no error -- which is exactly the
                    // "Set Style does nothing, no error" failure users hit.
                    const ownElementExpr = buildElementInstanceExpr(element, 1) || '';
                    const ownSourceId = String(element.data?.actionTargetManualId || element.data?.actionTargetId || '').trim();
                    const hasOwnTarget = Boolean(ownElementExpr || ownSourceId);
                    const elementExpr = hasOwnTarget ? ownElementExpr : String(inheritedTarget?.elementExpr || '');
                    const sourceId = hasOwnTarget
                        ? ownSourceId
                        : (!elementExpr ? String(inheritedTarget?.sourceId || '').trim() : '');
                    if (!elementExpr && !sourceId) {
                        return null;
                    }
                    const eventType = String(element.data?.actionEventType || 'change');
                    const actionsExpr = childExpressions.length > 0 ? `[${childExpressions.join(', ')}]` : '[]';
                    if (elementExpr) {
                        // __nodeId disambiguates wired action-event nodes for
                        // listener dedup (sourceId is empty in this branch, so
                        // it alone can't distinguish two different wired nodes).
                        // Keys are quoted (matches Output's __element/__executeOnLoad
                        // convention) so the safety-checker's identifier scan, which
                        // only inspects bare/unquoted identifiers, never sees them.
                        return `({ ${JSON.stringify('type')}: "event", ${JSON.stringify('__element')}: ${elementExpr}, ${JSON.stringify('__nodeId')}: ${JSON.stringify(element.id)}, ${JSON.stringify('eventType')}: ${serializeGraphFormulaLiteral(eventType)}, ${JSON.stringify('actions')}: ${actionsExpr} })`;
                    }
                    return `({ type: "event", sourceId: ${serializeGraphFormulaLiteral(sourceId)}, eventType: ${serializeGraphFormulaLiteral(eventType)}, actions: ${actionsExpr} })`;
                }
                case 'action-event-gate': {
                    // Fires its nested actions when the wired Trigger Event
                    // (input1 -- a plain event, or an event-or/event-and
                    // combinator) has occurred since it was last consumed --
                    // see nlConsumeEventOnce in frontend.js, the same
                    // "increments only on a genuinely new firing" primitive
                    // Send Email's own Trigger pin already relies on.
                    // __nodeId disambiguates this gate's own consumed-count
                    // bookkeeping from every other gate/Send Email node.
                    const triggerExpr = getConnectedExpression(element.id, 'input1') || 'null';
                    const actionsExpr = childExpressions.length > 0 ? `[${childExpressions.join(', ')}]` : '[]';
                    // Keys quoted (matches action-event's __element/__nodeId
                    // convention) so the safety-checker's bare-identifier scan
                    // never needs to see them.
                    return `({ type: "eventGate", ${JSON.stringify('trigger')}: ${triggerExpr}, ${JSON.stringify('__nodeId')}: ${JSON.stringify(element.id)}, actions: ${actionsExpr} })`;
                }
                case 'action-required':
                    return `({ type: "required", value: ${getConnectedExpression(element.id, 'input1') || (element.data?.actionRequired !== false ? 'true' : 'false')} })`;
                case 'action-min':
                    return `({ type: "min", value: ${getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(Number(element.data?.actionMin ?? 0))} })`;
                case 'action-max':
                    return `({ type: "max", value: ${getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(Number(element.data?.actionMax ?? 100))} })`;
                case 'action-length':
                    return `({ type: "length", min: ${getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(Number(element.data?.actionMinLength ?? 0))}, max: ${getConnectedExpression(element.id, 'input2') || serializeGraphFormulaLiteral(Number(element.data?.actionMaxLength ?? 0))} })`;
                case 'action-regex':
                    return `({ type: "regex", pattern: ${getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(String(element.data?.actionRegexPattern || ''))} })`;
                case 'action-add-class':
                    return `({ type: "addClass", className: ${getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(String(element.data?.actionClassName || ''))} })`;
                case 'action-remove-class':
                    return `({ type: "removeClass", className: ${getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(String(element.data?.actionClassName || ''))} })`;
                case 'action-toggle-class':
                    return `({ type: "toggleClass", className: ${getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(String(element.data?.actionClassName || ''))} })`;
                case 'action-set-text':
                case 'action-set-html':
                case 'action-set-value':
                case 'action-set-attr':
                case 'action-set-style':
                case 'action-set-visibility':
                case 'action-enable':
                case 'action-disable':
                case 'action-focus':
                case 'action-scroll-to':
                case 'action-notify':
                case 'action-redirect':
                case 'action-trigger-event': {
                    const valueExpression = getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(element.data?.valueText ?? element.data?.value ?? '');
                    switch (element.type) {
                        case 'action-set-text': return `({ type: "setText", value: ${valueExpression} })`;
                        case 'action-set-html': return `({ type: "setHtml", value: ${valueExpression} })`;
                        case 'action-set-value': return `({ type: "setValue", value: ${valueExpression} })`;
                        case 'action-set-attr': return `({ type: "setAttribute", name: ${serializeGraphFormulaLiteral(String(element.data?.actionAttrName || ''))}, value: ${valueExpression} })`;
                        case 'action-set-style': return `({ type: "setStyle", property: ${serializeGraphFormulaLiteral(String(element.data?.actionStyleProperty || ''))}, value: ${valueExpression} })`;
                        case 'action-set-visibility': return `({ type: "visibility", mode: ${serializeGraphFormulaLiteral(element.data?.actionVisibility || 'toggle')} })`;
                        case 'action-enable': return `({ type: "enable" })`;
                        case 'action-disable': return `({ type: "disable" })`;
                        case 'action-focus': return `({ type: "focus" })`;
                        case 'action-scroll-to': return `({ type: "scrollTo" })`;
                        // A wired Value replaces the typed message / event name
                        // (the node hides that field once the pin is wired); it
                        // used to be ignored, so the text could never be dynamic.
                        case 'action-notify': return `({ type: "notify", message: ${getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(String(element.data?.actionNotifyMessage || ''))}, duration: ${serializeGraphFormulaLiteral(Number(element.data?.actionNotifyDuration || 3000))} })`;
                        case 'action-redirect': return `({ type: "redirect", target: ${serializeGraphFormulaLiteral(element.data?.actionRedirectTarget || '_self')}, url: ${valueExpression} })`;
                        case 'action-trigger-event': return `({ type: "triggerEvent", name: ${getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(String(element.data?.actionEventName || ''))} })`;
                        default: return null;
                    }
                }
                default:
                    return null;
            }
        };
        let buildingLoopBody = false;
        const findLoopStart = (elementId: string, visited = new Set<string>()): CanvasElement | null => {
            if (visited.has(elementId)) return null;
            visited.add(elementId);
            const incoming = allConnections.filter((connection) => connection.toId === elementId);
            for (const connection of incoming) {
                const source = elementMap.get(connection.fromId);
                if (!source) continue;
                if (source.type === 'array-for-each' || source.type === 'array-for-each-context' || source.type === 'array-for-each-multi') return source;
                // These nodes intentionally leave the per-item subgraph and
                // produce one aggregate value/event. Do not resurrect the
                // upstream loop while resolving anything after them.
                if (source.type === 'array-collect'
                    || source.type === 'array-first-event'
                    || source.type === 'array-event-aggregate'
                    || source.type === 'array-sum'
                    || source.type === 'array-product'
                    || source.type === 'array-map'
                    || source.type === 'array-filter') continue;
                const loopStart = findLoopStart(source.id, visited);
                if (loopStart) return loopStart;
            }
            return null;
        };
        const findLoopChain = (elementId: string, visited = new Set<string>()): CanvasElement[] => {
            if (visited.has(elementId)) return [];
            const nextVisited = new Set(visited);
            nextVisited.add(elementId);
            let best: CanvasElement[] = [];
            for (const connection of allConnections.filter((candidate) => candidate.toId === elementId)) {
                const source = elementMap.get(connection.fromId);
                if (!source) continue;
                const parentChain = findLoopChain(source.id, nextVisited);
                // A collector/map/filter closes its own loop. When another
                // outer collector consumes that result, retain only the
                // parent loop context instead of reopening the inner loop.
                const closesLoop = source.type === 'array-collect'
                    || source.type === 'array-map'
                    || source.type === 'array-filter'
                    || source.type === 'array-reduce'
                    || source.type === 'array-sum'
                    || source.type === 'array-product'
                    || source.type === 'array-first-event'
                    || source.type === 'array-event-aggregate';
                const parent = closesLoop ? parentChain.slice(1) : parentChain;
                const candidate = source.type === 'array-for-each'
                    || source.type === 'array-for-each-context'
                    || source.type === 'array-for-each-multi'
                    ? [source, ...parent]
                    : parent;
                if (candidate.length > best.length) best = candidate;
            }
            return best;
        };
        const connectedInputExpressionFor = (
            targetElement: CanvasElement,
            inputIndex: number,
            fallback?: unknown
        ): string => {
            const connection = getConnectionForInput(targetElement.id, `input${inputIndex}`);
            if (connection) {
                const sourceElement = elementMap.get(connection.fromId);
                if (sourceElement) {
                    const sourceOutputIndex = Number.parseInt(String(connection.fromOutput || '').replace(/^output/i, ''), 10);
                    return buildNodeExpression(
                        sourceElement,
                        Number.isFinite(sourceOutputIndex) && sourceOutputIndex >= 0 ? sourceOutputIndex : 0,
                        depth + 1
                    );
                }
            }
            return fallback !== undefined ? serializeGraphFormulaLiteral(fallback) : '0';
        };
        // Shared Element-target resolution for every node that has an "Element
        // ID" selector control (mirrors Output's existing Element pin / ID
        // dropdown pattern, generalized): a connected Element input pin always
        // wins; when nothing is wired there, fall back to the node's own ID
        // control resolved through the SAME live element lookup used
        // everywhere else (__nodeGetElement). Both branches yield a live
        // reference expression, evaluated fresh every execution — never a
        // static id/value baked into the compiled formula. One resolution
        // model, reused, rather than a second concept of "target element".
        const resolveElementIdControl = (element: CanvasElement): string =>
            String(
                element.data?.elementUseManualId
                    ? (element.data?.customElementId || '')
                    : (element.data?.selectedElement || '')
            ).trim();
        const buildElementIdLookupExpr = (element: CanvasElement): string => {
            const id = resolveElementIdControl(element);
            return id ? `__nodeGetElement(${serializeGraphFormulaLiteral(id)})` : 'null';
        };
        // `fallbackId`, when passed, overrides which data field is treated as
        // the ID control (e.g. image-from-element's single `elementSelector`
        // text field instead of the standard selectedElement/customElementId
        // pair) — everything else about the resolution order is identical.
        const buildElementSourceExpr = (element: CanvasElement, inputIndex = 0, fallbackId?: string): string => {
            if (!customNodeMode) {
                const connection = getConnectionForInput(element.id, `input${inputIndex}`);
                if (connection) {
                    const sourceElement = elementMap.get(connection.fromId);
                    if (sourceElement) {
                        const sourceOutputIndex = Number.parseInt(String(connection.fromOutput || '').replace(/^output/i, ''), 10);
                        return buildNodeExpression(
                            sourceElement,
                            Number.isFinite(sourceOutputIndex) && sourceOutputIndex >= 0 ? sourceOutputIndex : 0,
                            depth + 1
                        );
                    }
                }
            }
            const id = fallbackId !== undefined ? fallbackId : resolveElementIdControl(element);
            return id ? `__nodeGetElement(${serializeGraphFormulaLiteral(id)})` : 'null';
        };
        const buildNodeExpression = (element: CanvasElement, outputIndex = 0, currentDepth = 0): string => {
            if (!element || currentDepth > 24) {
                return '0';
            }

            const connectedInputExpression = (inputIndex: number, fallback?: unknown): string => {
                const connExpr = getConnectedExpression(element.id, `input${inputIndex}`);
                if (connExpr !== null && connExpr !== undefined) {
                    return connExpr;
                }
                return fallback !== undefined ? serializeGraphFormulaLiteral(fallback) : '0';
            };

            switch (element.type) {
                case 'number': {
                    // `arrayTypeCarrier` is a removed feature; updateElementValueTypes
                    // strips it on load, so a plain scalar is the current contract.
                    const value = element.data?.valueText ?? element.data?.value ?? 0;
                    const parsed = Number(String(value).replace(',', '.'));
                    return Number.isFinite(parsed) ? String(parsed) : '0';
                }
                case 'constant-boolean':
                    return Boolean(element.data?.value) ? 'true' : 'false';
                case 'constant-string':
                    return serializeGraphFormulaLiteral(String(element.data?.value ?? ''));
                case 'color':
                    return serializeGraphFormulaLiteral(String(element.data?.colorValue || '#2563eb'));
                case 'element': {
                    // Always the element's VALUE -- this node never emits an
                    // event object (regardless of any legacy eventType data
                    // a previously-saved graph might still carry): getting an
                    // object back instead of a value here was the reported
                    // bug. Dedicated nodes (Event Hover/Scroll/ID/Element,
                    // Action Event) already cover "react to this DOM event",
                    // so this node has exactly one job now.
                    //
                    // The old `[${selectedElement}]` output looked like an
                    // Element-ID reference but was actually a bare AST
                    // Identifier with that raw id as its name -- at runtime,
                    // resolveFormulaIdentifier only recognizes a handful of
                    // fixed context names (plus the "oN" custom-node-output
                    // convention), so any real element id threw "Identifier
                    // is not allowed", which some caller silently swallowed
                    // into a default of 0. It never returned the element's
                    // real value, in EITHER manual-ID or dropdown mode (both
                    // just feed a plain DOM id string in here, exactly like
                    // element-ref does). Resolve the element the same safe
                    // way element-ref does, then read its live "value".
                    const useManual = !!element.data?.elementUseManualId;
                    const selectedElement = useManual
                        ? String(element.data?.customElementId || '').trim()
                        : String(element.data?.selectedElement || '').trim();
                    return selectedElement
                        ? `__nodeGetElementProp(__nodeGetElement(${serializeGraphFormulaLiteral(selectedElement)}), ${serializeGraphFormulaLiteral('value')})`
                        : '0';
                }
                case 'element-id':
                    return serializeGraphFormulaLiteral(String(element.data?.elementId || ''));
                case 'element-ref': {
                    // Returns a DOM element reference
                    const useManual = !!element.data?.elementUseManualId;
                    const elId = useManual
                        ? String(element.data?.customElementId || '').trim()
                        : String(element.data?.selectedElement || '').trim();
                    return elId ? `__nodeGetElement(${serializeGraphFormulaLiteral(elId)})` : 'null';
                }
                case 'element-property': {
                    // Extract a property/attribute from the Element input pin
                    // when wired, else the node's own Element ID control.
                    // outputIndex selects which key when the node has several pins
                    // (All / Custom); Single keeps its original single-value behaviour.
                    // Element pin only ('' = no ID-control fallback; legacy IDs
                    // were migrated to a wired Element Reference on load).
                    const sourceExpr = buildElementSourceExpr(element, 0, '');
                    const propKeys = resolveElementPropertyOrderedKeys(element);
                    const propKey = getElementPropertyMode(element) === 'single'
                        ? (propKeys[0] || '')
                        : (propKeys[outputIndex] || '');
                    if (!propKey) return '0';
                    const propType = getElementPropertyKeyType(element, propKey);
                    return `__nodeCoerceElementProperty(__nodeGetElementProp(${sourceExpr}, ${serializeGraphFormulaLiteral(propKey)}), ${serializeGraphFormulaLiteral(propType)})`;
                }
                case 'get-children': {
                    // Direct child elements of the connected element reference.
                    //   single ............. one child at a fixed index -> element
                    //   all + children ..... every child -> one array (legacy default)
                    //   custom + children .. selected children -> one array subset
                    //   all/custom + child . one child per output pin -> element pins
                    // Element input pin when wired, else the node's own Element ID control.
                    const ref = buildElementSourceExpr(element, 0, '');
                    const mode = readGetChildrenMode(element.data);
                    if (mode === 'single') {
                        return `__nodeGetChildAt(${ref}, ${readGetChildrenSingleIndex(element.data)})`;
                    }
                    if (readGetChildrenReturnAs(element.data) === 'children') {
                        if (mode === 'all') {
                            return `__nodeGetChildren(${ref})`;
                        }
                        const indices = readGetChildrenSelectedIndices(element.data);
                        // Pass the index list as a JSON string, not a bare array
                        // literal: a single-element numeric literal like `[3]`
                        // collides with the `[id]` dynamic-variable syntax and
                        // would be substituted away. __nodeGetChildrenSubset
                        // parses a JSON string of numbers.
                        return `__nodeGetChildrenSubset(${ref}, ${JSON.stringify(`[${indices.join(',')}]`)})`;
                    }
                    // Child return-as: the pin maps to a concrete child index
                    // that does NOT depend on live preview detection, so a wired
                    // pin still resolves on the frontend (all -> pin k = child k;
                    // custom -> the k-th selected index).
                    const childIndex = getChildrenPinChildIndex(element.data, outputIndex);
                    if (childIndex === null) return 'null';
                    return `__nodeGetChildAt(${ref}, ${childIndex})`;
                }
                case 'find-child': {
                    const parent = buildElementSourceExpr(element, 0, '');
                    const selector = connectedInputExpression(1, String(element.data?.childSelector || ''));
                    return `__nodeFindChild(${parent}, ${selector})`;
                }
                case 'event-element': {
                    // Element input pin wins when wired -- __nodeEvent accepts a
                    // live reference directly (no id needed, works even when the
                    // element has none, e.g. a For Each item). Falls back to the
                    // existing ID control (manual input or dropdown selection).
                    const elementExpr = buildElementInstanceExpr(element);
                    const targetId = String(
                        element.data?.eventUseManualId
                            ? (element.data?.eventId || '')
                            : (element.data?.eventElement || element.data?.eventId || '')
                    ).trim();
                    const evType = String(element.data?.eventType || 'click');
                    if (elementExpr) {
                        return `__nodeEvent(${elementExpr}, ${serializeGraphFormulaLiteral(evType)})`;
                    }
                    return targetId
                        ? `__nodeEvent(${serializeGraphFormulaLiteral(targetId)}, ${serializeGraphFormulaLiteral(evType)})`
                        : 'null';
                }
                case 'event-id': {
                    // Element input pin wins when wired, else the existing ID control.
                    const elementExpr = buildElementInstanceExpr(element);
                    const useManual = !!element.data?.eventUseManualId;
                    const targetId = useManual
                        ? String(element.data?.eventId || '').trim()
                        : String(element.data?.eventElement || '').trim();
                    const evType = String(element.data?.eventType || 'click');
                    if (elementExpr) {
                        return `__nodeEvent(${elementExpr}, ${serializeGraphFormulaLiteral(evType)})`;
                    }
                    return targetId
                        ? `__nodeEvent(${serializeGraphFormulaLiteral(targetId)}, ${serializeGraphFormulaLiteral(evType)})`
                        : 'null';
                }
                case 'event-hover': {
                    // Element input pin wins when wired, else the existing ID control.
                    const elementExpr = buildElementInstanceExpr(element);
                    const targetId = String(element.data?.eventUseManualId ? (element.data?.eventId || '') : (element.data?.eventElement || element.data?.selectedElement || '')).trim();
                    const hoverModeExpr = serializeGraphFormulaLiteral(element.data?.eventHoverMode || 'enter');
                    if (elementExpr) {
                        return `__nodeHoverEvent(${elementExpr}, ${hoverModeExpr})`;
                    }
                    return targetId ? `__nodeHoverEvent(${serializeGraphFormulaLiteral(targetId)}, ${hoverModeExpr})` : 'null';
                }
                case 'event-scroll': {
                    // Element input pin wins when wired, else the existing ID control.
                    const elementExpr = buildElementInstanceExpr(element);
                    const targetId = String(element.data?.eventUseManualId ? (element.data?.eventId || '') : (element.data?.eventElement || element.data?.selectedElement || '')).trim();
                    if (elementExpr) {
                        return `__nodeEvent(${elementExpr}, "scroll")`;
                    }
                    return targetId ? `__nodeEvent(${serializeGraphFormulaLiteral(targetId)}, "scroll")` : 'null';
                }
                case 'event-page-load': return '__nodePageLoadEvent()';
                case 'event-timer': return `__nodeTimerEvent(${serializeGraphFormulaLiteral(Number(element.data?.eventTimerInterval || 1000))}, ${serializeGraphFormulaLiteral(element.data?.eventTimerMode || 'interval')})`;
                case 'event-custom': return `__nodeCustomEvent(${serializeGraphFormulaLiteral(String(element.data?.eventCustomName || ''))})`;
                case 'event-or':
                    return `__nodeEventOr(${serializeGraphFormulaLiteral(element.id)}, ${connectedInputExpression(0)}, ${connectedInputExpression(1)})`;
                case 'event-and':
                    return `__nodeEventAnd(${serializeGraphFormulaLiteral(element.id)}, ${connectedInputExpression(0)}, ${connectedInputExpression(1)}, ${serializeGraphFormulaLiteral(Number(element.data?.eventAndWindowMs ?? 5000))})`;
                case 'raw-html': {
                    // HTML travels as ONE string literal; the runtime parses +
                    // sanitizes it once and updates only the checked slots.
                    const html = String(element.data?.rawHtml || '');
                    const slots = selectedRawHtmlSlots(analyzeRawHtmlCached(html).slots, element.data?.rawHtmlSlots);
                    const specs = slots.map((slot) => [slot.path.join('.'), slot.kind, slot.name]);
                    const values = slots.map((_, index) => getConnectedExpression(element.id, `input${index}`) || 'undefined');
                    return `__nodeRawHtml(${serializeGraphFormulaLiteral(element.id)}, ${serializeGraphFormulaLiteral(html)}, ${serializeGraphFormulaLiteral(specs)}, [${values.join(', ')}])`;
                }
                case 'set-parent': {
                    const target = getConnectedExpression(element.id, 'input0') || 'null';
                    const parent = getConnectedExpression(element.id, 'input1') || 'null';
                    const trigger = getConnectedExpression(element.id, 'input2');
                    const position = element.data?.setParentPosition === 'start' ? 'start' : 'end';
                    return `__nodeSetParent(${serializeGraphFormulaLiteral(element.id)}, ${target}, ${parent}, ${serializeGraphFormulaLiteral(position)}, ${trigger || 'null'}, ${trigger ? 'true' : 'false'})`;
                }
                case 'clone-element': {
                    const source = getConnectedExpression(element.id, 'input0') || 'null';
                    const trigger = getConnectedExpression(element.id, 'input1');
                    const placement = element.data?.clonePlacement === 'detached' ? 'detached' : 'after';
                    const member = outputIndex === 1 ? 'clones' : 'clone';
                    return `(__nodeCloneElement(${serializeGraphFormulaLiteral(element.id)}, ${source}, ${serializeGraphFormulaLiteral(placement)}, ${trigger || 'null'}, ${trigger ? 'true' : 'false'})).${member}`;
                }
                case 'debug-console-log':
                case 'debug-console-warn':
                case 'debug-message-log':
                case 'debug-message-warn': {
                    // Shows its Value (console / closable message) and passes
                    // it through unchanged, so it can sit inline in a chain.
                    const valueExpr = getConnectedExpression(element.id, 'input0') || 'undefined';
                    const trigger = getConnectedExpression(element.id, 'input1');
                    const label = String(element.data?.debugLabel || '').trim() || element.name || 'Debug';
                    const everyone = element.data?.debugAudience === 'everyone';
                    return `__nodeDebug(${serializeGraphFormulaLiteral(element.id)}, ${serializeGraphFormulaLiteral(DEBUG_KIND_BY_TYPE[element.type] || 'log')}, ${serializeGraphFormulaLiteral(label)}, ${valueExpr}, ${trigger || 'null'}, ${trigger ? 'true' : 'false'}, ${everyone ? 'true' : 'false'})`;
                }
                case 'elements-by-class': {
                    const classExpr = connectedInputExpression(0, String(element.data?.classNames || ''));
                    const scopeExpr = getConnectedExpression(element.id, 'input1') || 'null';
                    const query = `__nodeElementsByClass(${classExpr}, ${scopeExpr})`;
                    return outputIndex === 1 ? `__nodeArrayLength(${query})` : query;
                }
                case 'fallback':
                    return `__nodeFallback(${connectedInputExpression(0)}, ${connectedInputExpression(1)})`;
                case 'fallback-event': {
                    // Main unwired = "nothing ever appears" (undefined), not
                    // a 0 that would look like a real value.
                    const mainExpr = getConnectedExpression(element.id, 'input0') || 'undefined';
                    const rawFallback = String(element.data?.fallbackEventValue ?? '');
                    // A typed literal: numbers / booleans stay numbers / booleans.
                    const literalFallback: unknown = /^-?\d+(\.\d+)?$/.test(rawFallback.trim())
                        ? Number(rawFallback)
                        : rawFallback === 'true' ? true : rawFallback === 'false' ? false : rawFallback;
                    const fallbackExpr = getConnectedExpression(element.id, 'input1') || serializeGraphFormulaLiteral(literalFallback);
                    const holdExpr = getConnectedExpression(element.id, 'input2') || serializeGraphFormulaLiteral(Math.max(0, Number(element.data?.fallbackEventDurationMs ?? 3000)));
                    return `__nodeFallbackEvent(${serializeGraphFormulaLiteral(element.id)}, ${mainExpr}, ${fallbackExpr}, ${holdExpr})`;
                }
                case 'wait':
                    return `__nodeWait(${serializeGraphFormulaLiteral(element.id)}, ${connectedInputExpression(0)}, ${connectedInputExpression(1, 0)})`;
                case 'concat':
                case 'multi-concat': {
                    const inputCount = Math.max(2, getInputCount(element));
                    const parts = Array.from({ length: inputCount }, (_, index) => connectedInputExpression(index));
                    return `__nodeConcat(${parts.join(', ')})`;
                }
                // Object Builder: a generic, PRO-independent-in-the-compiler
                // reuse of the graph's existing 'zip' object value type (the
                // same runtime shape chart-data/custom-node "Zip Output"
                // already produce) -- one wired input per named key, output
                // typed 'zip' so it's directly wireable into anything that
                // already accepts a zip value (e.g. API Request's Body pin).
                // Plain JSON-quoted key names (NOT computed [key]: syntax --
                // key names are compile-time literals, so no computed
                // property is needed, and a bare `[identifier]` outside a
                // string is exactly the legacy calculator variable-reference
                // token that prepareFormulaForEval's replaceFormulaVarsOutsideStrings
                // rewrites on every formula; using it here silently corrupted
                // the object literal). A quoted string key handles arbitrary
                // user-typed text (spaces, quotes, reserved words) just as
                // safely without that collision.
                case 'object-build': {
                    const keyCount = Math.max(1, getInputCount(element));
                    const entries = Array.from({ length: keyCount }, (_, index) => {
                        const keyName = String(element.data?.objectKeys?.[index] || `key${index + 1}`);
                        const valueExpr = connectedInputExpression(index, '');
                        return `${serializeGraphFormulaLiteral(keyName)}: ${valueExpr}`;
                    });
                    return `({ ${entries.join(', ')} })`;
                }
                // JSON Body: the user pastes/types raw JSON; parsing happens
                // at RUNTIME via __nodeJsonParse (new, tiny, try/catch-safe
                // helper in frontend.js) rather than at compile time, so it
                // stays a normal graph node producing a value, not a
                // compile-time literal bake. The JSON text is embedded as a
                // single, safely-escaped STRING literal -- never interpolated
                // as raw object-literal syntax -- so there is no risk of the
                // computed-bracket/legacy-[identifier] collision object-build
                // hit above. Invalid JSON parses to `null`, which
                // __nodeApiSerializeBody (frontend.js) already turns into a
                // safe "{}" body via its existing `data ?? {}` fallback --
                // no API-specific handling needed here.
                case 'json-body':
                    return `__nodeJsonParse(${serializeGraphFormulaLiteral(String(element.data?.jsonBodyText ?? ''))})`;
                // The node's Reverse checkbox (data.reverse) selects the kept
                // part. The rewrite had passed a non-existent pin instead, so
                // Reverse did nothing and an unwired Text became "0".
                case 'cut-a':
                    return `__nodeCutA(${connectedInputExpression(0, '')}, ${connectedInputExpression(1, '')}, ${element.data?.reverse ? 'true' : 'false'})`;
                case 'cut-b':
                    return `__nodeCutB(${connectedInputExpression(0, '')}, ${connectedInputExpression(1, 0)}, ${element.data?.reverse ? 'true' : 'false'})`;
                case 'cut-c':
                    return `__nodeCutC(${connectedInputExpression(0, '')}, ${connectedInputExpression(1, 0)}, ${connectedInputExpression(2, 0)}, ${element.data?.reverse ? 'true' : 'false'})`;
                case 'string-trim':
                    return `${connectedInputExpression(0)}.trim()`;
                case 'string-upper':
                    return `${connectedInputExpression(0)}.toUpperCase()`;
                case 'string-lower':
                    return `${connectedInputExpression(0)}.toLowerCase()`;
                case 'string-to-number':
                    return `__nodeToNumber(${connectedInputExpression(0)})`;
                case 'number-to-string':
                    return `__nodeToString(${connectedInputExpression(0)})`;
                case 'number-parse':
                    return `__nodeParseRadix(${connectedInputExpression(0)}, ${serializeGraphFormulaLiteral(Number(element.data?.parseRadix ?? 10))})`;
                case 'number-to-base':
                    return `__nodeToBase(${connectedInputExpression(0)}, ${serializeGraphFormulaLiteral(Number(element.data?.parseRadix ?? 16))}, ${serializeGraphFormulaLiteral(Number(element.data?.minLength ?? 0))})`;
                case 'math': {
                    // Math Function: the chosen function applied to Value.
                    // The buildNodeExpression rewrite had dropped this case, so
                    // the node silently passed its input through unchanged.
                    // Exactly these Math members are allow-listed by the runtime.
                    const fn = String(element.data?.mathFunction || 'sin');
                    const safeFn = MATH_FUNCTION_NAMES.has(fn) ? fn : 'sin';
                    return `Math.${safeFn}(Number(${connectedInputExpression(0, 0)}))`;
                }
                case 'calculation': {
                    const defaultOperation = String(element.data?.operation || '+');
                    const operations = element.data?.inputOperations || {};
                    // getInputCount() keeps one extra empty slot for the "add
                    // input" affordance. Including it in the formula appends a
                    // spurious `OP 0` operand — harmless for +/- but it zeroes a
                    // `*`, and breaks `/` `%` `**`. Count only slots that are
                    // wired or carry an explicit manual value.
                    const wiredIdx = allConnections
                        .filter((c) => c.toId === element.id && /^input\d+$/i.test(String(c.toInput || '')))
                        .map((c) => getInputIndex(c.toInput));
                    const manualIdx = Array.isArray(element.data?.inputValues)
                        ? element.data.inputValues
                            .map((v, i) => (v !== undefined && v !== null && String(v).trim() !== '' ? i : -1))
                            .filter((i) => i >= 0)
                        : [];
                    const maxIdx = Math.max(-1, ...wiredIdx, ...manualIdx);
                    const inputCount = Math.max(1, maxIdx + 1);
                    const values = Array.from({ length: inputCount }, (_, index) => (
                        connectedInputExpression(index, element.data?.inputValues?.[index] ?? 0)
                    ));

                    if (values.length === 0) {
                        return '0';
                    }

                    if (values.length === 1) {
                        return values[0];
                    }

                    const allowedOperations = new Set(['+', '-', '*', '/', '**', '%', '===', '!==', '>', '<', '>=', '<=']);
                    let expression = values[0] || '0';
                    for (let i = 1; i < values.length; i += 1) {
                        const opKey = `input${i - 1}`;
                        const op = String(operations[opKey] || defaultOperation || '+').trim();
                        const safeOp = allowedOperations.has(op) ? op : '+';
                        expression = `(${expression} ${safeOp} ${values[i] || '0'})`;
                    }

                    return expression;
                }
                case 'condition': {
                    const requestedOperation = String(element.data?.operation || '===').trim();
                    const allowedOperations = new Set(['===', '!==', '>', '<', '>=', '<=']);
                    const operation = allowedOperations.has(requestedOperation) ? requestedOperation : '===';
                    return `(${connectedInputExpression(0)} ${operation} ${connectedInputExpression(1)})`;
                }
                case 'regex':
                    return `__nodeRegex(${connectedInputExpression(0)}, ${serializeGraphFormulaLiteral(String(element.data?.regexPattern || ''))})`;
                // Boolean-logic / math / string nodes that previously fell through
                // to `default` (a silent input0 pass-through). These use only
                // operators / members the evaluator already whitelists — no new
                // runtime helper, allow-list, or eval-context entry.
                case 'not':
                    return `(!(${connectedInputExpression(0, false)}))`;
                case 'and':
                    return `((${connectedInputExpression(0, false)}) && (${connectedInputExpression(1, false)}))`;
                case 'or':
                    return `((${connectedInputExpression(0, false)}) || (${connectedInputExpression(1, false)}))`;
                case 'clamp':
                    return `Math.min(Math.max(Number(${connectedInputExpression(0, 0)}), Number(${connectedInputExpression(1, 0)})), Number(${connectedInputExpression(2, 0)}))`;
                case 'min-val':
                    return `Math.min(Number(${connectedInputExpression(0, 0)}), Number(${connectedInputExpression(1, 0)}))`;
                case 'max-val':
                    return `Math.max(Number(${connectedInputExpression(0, 0)}), Number(${connectedInputExpression(1, 0)}))`;
                case 'string-includes':
                    return `String(${connectedInputExpression(0, '')}).includes(String(${connectedInputExpression(1, '')}))`;
                case 'string-count-chars':
                    return `String(${connectedInputExpression(0, '')}).length`;
                case 'string-count-words':
                    return `__nodeCountWords(${connectedInputExpression(0, '')})`;
                case 'string-find-start':
                    return `__nodeFindStart(${connectedInputExpression(0, '')}, ${connectedInputExpression(1, '')})`;
                case 'string-find-end':
                    return `__nodeFindEnd(${connectedInputExpression(0, '')}, ${connectedInputExpression(1, '')})`;
                case 'bool-count': {
                    const inputCount = Math.max(1, getInputCount(element));
                    const parts = Array.from({ length: inputCount }, (_, index) => connectedInputExpression(index));
                    return `__nodeCountTrue(${parts.join(', ')})`;
                }
                case 'string-split': {
                    const delimiter = String(element.data?.splitDelimiter ?? ',');
                    const index = Number(element.data?.splitIndex ?? 0);
                    return `(String(${connectedInputExpression(0, '')}).split(${serializeGraphFormulaLiteral(delimiter)})[${serializeGraphFormulaLiteral(index)}] ?? '')`;
                }
                case 'string-replace': {
                    const find = String(element.data?.replaceFind ?? '');
                    const replaceWith = String(element.data?.replaceWith ?? '');
                    return `String(${connectedInputExpression(0, '')}).split(${serializeGraphFormulaLiteral(find)}).join(${serializeGraphFormulaLiteral(replaceWith)})`;
                }
                // Memory nodes: runtime helpers (__nodeMemoryGet/Set/Has/Delete/
                // Increment/ArrayAppend/ArrayRemove) already exist in frontend.js;
                // these cases were entirely missing (silent input0 pass-through).
                // `memoryScope` ('widget' default | 'page') is a compile-time
                // literal baked into the call; the runtime combines it with the
                // per-logic-block blockScope so duplicated Elementor widgets never
                // collide on the same variable name -- see __nodeMemoryResolveKey.
                case 'memory-read-number':
                case 'memory-read-string':
                case 'memory-read-boolean': {
                    const key = serializeGraphFormulaLiteral(String(element.data?.variableKey || ''));
                    const persistExpr = element.data?.persistVariable ? 'true' : 'false';
                    const scope = serializeGraphFormulaLiteral(String(element.data?.memoryScope || 'widget'));
                    if (element.type === 'memory-read-number') {
                        const defaultExpr = serializeGraphFormulaLiteral(Number(element.data?.defaultValue ?? 0));
                        return `Number(__nodeMemoryGet(${key}, ${defaultExpr}, ${persistExpr}, ${scope}))`;
                    }
                    if (element.type === 'memory-read-boolean') {
                        const defaultExpr = serializeGraphFormulaLiteral(Boolean(element.data?.defaultValue ?? false));
                        return `!!(__nodeMemoryGet(${key}, ${defaultExpr}, ${persistExpr}, ${scope}))`;
                    }
                    const defaultExpr = serializeGraphFormulaLiteral(String(element.data?.defaultValue ?? ''));
                    return `__nodeToString(__nodeMemoryGet(${key}, ${defaultExpr}, ${persistExpr}, ${scope}))`;
                }
                case 'memory-write-number':
                case 'memory-write-string':
                case 'memory-write-boolean': {
                    const key = serializeGraphFormulaLiteral(String(element.data?.variableKey || ''));
                    const fallbackValue = element.type === 'memory-write-boolean' ? false : element.type === 'memory-write-string' ? '' : 0;
                    const valueExpr = connectedInputExpression(0, fallbackValue);
                    const resetExpr = connectedInputExpression(1, false);
                    const scope = serializeGraphFormulaLiteral(String(element.data?.memoryScope || 'widget'));
                    return `__nodeMemorySet(${key}, ${valueExpr}, ${resetExpr}, ${scope})`;
                }
                case 'memory-has': {
                    const key = serializeGraphFormulaLiteral(String(element.data?.variableKey || ''));
                    const scope = serializeGraphFormulaLiteral(String(element.data?.memoryScope || 'widget'));
                    return `__nodeMemoryHas(${key}, ${scope})`;
                }
                case 'memory-delete': {
                    const key = serializeGraphFormulaLiteral(String(element.data?.variableKey || ''));
                    // Unwired Trigger compiles to the literal `true`, so
                    // __nodeMemoryConsumeTrigger fires on every evaluation --
                    // matching plain memory-write's "apply every pass" default.
                    const triggerExpr = connectedInputExpression(0, true);
                    const scope = serializeGraphFormulaLiteral(String(element.data?.memoryScope || 'widget'));
                    return `__nodeMemoryDelete(${key}, ${triggerExpr}, ${scope})`;
                }
                case 'memory-increment': {
                    const key = serializeGraphFormulaLiteral(String(element.data?.variableKey || ''));
                    const stepExpr = serializeGraphFormulaLiteral(Number(element.data?.incrementStep ?? 1));
                    const triggerExpr = connectedInputExpression(0, true);
                    const persistExpr = element.data?.persistVariable ? 'true' : 'false';
                    const scope = serializeGraphFormulaLiteral(String(element.data?.memoryScope || 'widget'));
                    return `__nodeMemoryIncrement(${key}, ${stepExpr}, ${triggerExpr}, ${persistExpr}, ${scope})`;
                }
                case 'memory-array-append':
                case 'memory-array-remove': {
                    const key = serializeGraphFormulaLiteral(String(element.data?.variableKey || ''));
                    const itemExpr = connectedInputExpression(0, '');
                    const triggerExpr = connectedInputExpression(1, true);
                    const persistExpr = element.data?.persistVariable ? 'true' : 'false';
                    const scope = serializeGraphFormulaLiteral(String(element.data?.memoryScope || 'widget'));
                    const fn = element.type === 'memory-array-append' ? '__nodeMemoryArrayAppend' : '__nodeMemoryArrayRemove';
                    return `${fn}(${key}, ${itemExpr}, ${triggerExpr}, ${persistExpr}, ${scope})`;
                }
                case 'memory-array-read': {
                    // No new runtime function needed: __nodeMemoryGet already
                    // returns the raw stored value (or the default) and is what
                    // memory-array-append/remove call internally before mutating
                    // -- this just reads it, side-effect-free, defaulting to [].
                    const key = serializeGraphFormulaLiteral(String(element.data?.variableKey || ''));
                    const persistExpr = element.data?.persistVariable ? 'true' : 'false';
                    const scope = serializeGraphFormulaLiteral(String(element.data?.memoryScope || 'widget'));
                    return `__nodeMemoryGet(${key}, [], ${persistExpr}, ${scope})`;
                }
                // CSS / gradient / event-processor: the runtime helpers
                // (__nodeCssJoin, __nodeGradient, __nodeEventProcessor) and the
                // node config UIs already exist; the formula-gen cases were lost
                // in a generator rewrite. Restored here — no new runtime code.
                case 'css-unit': {
                    // Number pin when wired, else the node's own Value field
                    // (which used to be ignored: a standalone CSS Unit was "0px").
                    const ownValue = Number(String(element.data?.cssUnitValue ?? '0').replace(',', '.'));
                    return `(__nodeToString(${connectedInputExpression(0, Number.isFinite(ownValue) ? ownValue : 0)}) + ${serializeGraphFormulaLiteral(String(element.data?.cssUnit || 'px'))})`;
                }
                case 'css-display':
                    return serializeGraphFormulaLiteral(String(element.data?.cssDisplay || 'block'));
                case 'css-text':
                    return serializeGraphFormulaLiteral(String(element.data?.cssText || ''));
                case 'css-color':
                    // Relays a wired value when present (unchanged, backward
                    // compatible with existing graphs using it purely as a
                    // pass-through/type-tag) but ALSO works standalone: this
                    // node's palette name is literally "CSS Color" and it
                    // renders its own color-picker control (see the canvas UI
                    // below), so leaving it silently empty when nothing is
                    // wired -- its only previous behavior -- meant "CSS Color
                    // -> Set Style" produced an empty value with no error,
                    // despite looking like a self-contained color picker.
                    return `__nodeToString(${connectedInputExpression(0, String(element.data?.colorValue || '#2563eb'))})`;
                case 'css-width':
                case 'css-height':
                case 'css-font-size':
                    // Relay the value; the concrete CSS property is applied by
                    // the Output node's dedicated pin.
                    return `__nodeToString(${connectedInputExpression(0, '')})`;
                case 'css-margin':
                case 'css-padding': {
                    // Top / Right / Bottom / Left -> space-separated shorthand
                    // value, built from the wired sides only.
                    const wired = [0, 1, 2, 3].filter((i) => getConnectionForInput(element.id, `input${i}`));
                    if (wired.length === 0) return serializeGraphFormulaLiteral('');
                    const args: string[] = [];
                    wired.forEach((i, idx) => {
                        if (idx > 0) args.push('" "');
                        args.push(connectedInputExpression(i, ''));
                    });
                    return `__nodeConcat(${args.join(', ')})`;
                }
                case 'css-join': {
                    const inputCount = Math.max(2, getInputCount(element));
                    const propertyNames = Array.isArray(element.data?.cssJoinPropertyNames) ? element.data.cssJoinPropertyNames : [];
                    const parts = Array.from({ length: inputCount }, (_, i) => {
                        const valueExpr = connectedInputExpression(i, '');
                        const propName = String(propertyNames[i] || '').trim();
                        // A named slot becomes a real "name: value" declaration;
                        // an unnamed slot stays a bare joined string, exactly as
                        // before (backward compatible with existing graphs that
                        // already feed it complete "prop: value" literals).
                        return propName ? `__nodeConcat(${serializeGraphFormulaLiteral(`${propName}: `)}, ${valueExpr})` : valueExpr;
                    });
                    return `__nodeCssJoin(${parts.join(', ')})`;
                }
                case 'gradient': {
                    const colorCount = getGradientColorCount(element);
                    const colorExprs = Array.from({ length: colorCount }, (_, i) => {
                        const conn = getConnectionForInput(element.id, `input${i}`);
                        const src = conn ? elementMap.get(conn.fromId) : null;
                        return src
                            ? buildNodeExpression(src, Number.parseInt(String(conn!.fromOutput || '').replace(/^output/i, ''), 10) || 0, currentDepth + 1)
                            : serializeGraphFormulaLiteral(getGradientColorByIndex(element, i));
                    });
                    const angleConn = getConnectionForInput(element.id, `input${colorCount}`);
                    const angleSrc = angleConn ? elementMap.get(angleConn.fromId) : null;
                    const angleExpr = angleSrc
                        ? buildNodeExpression(angleSrc, Number.parseInt(String(angleConn!.fromOutput || '').replace(/^output/i, ''), 10) || 0, currentDepth + 1)
                        : String(Number(element.data?.gradientAngle ?? 90) || 90);
                    return `__nodeGradient(${angleExpr}, ${colorExprs.join(', ')})`;
                }
                case 'event-processor': {
                    const eventExpr = getConnectedExpression(element.id, 'input0') || 'undefined';
                    const payloadExpr = getConnectedExpression(element.id, 'input1') || 'undefined';
                    // Gated by default: the payload passes only on the pass in
                    // which the event actually fired. Only an EXPLICIT
                    // "pass always" (false) relays it unconditionally -- an
                    // unset option used to mean "always", which made
                    // Event -> Payload -> Value fire without any event.
                    // Pass node ID to create unique consumption key per processor instance
                    return `__nodeEventProcessor(${eventExpr}, ${payloadExpr}, ${element.data?.passOnlyOnEvent === false ? 'false' : 'true'}, ${JSON.stringify(element.id)})`;
                }
                case 'node': {
                    const condition = connectedInputExpression(0, true);
                    const whenTrue = getConnectedExpression(element.id, 'input1') || 'undefined';
                    const whenFalse = getConnectedExpression(element.id, 'input2') || 'undefined';
                    return `((${condition}) ? (${whenTrue}) : (${whenFalse}))`;
                }
                case 'node-branch': {
                    const condition = connectedInputExpression(0, false);
                    const value = connectedInputExpression(1, undefined);
                    return `((${condition}) ? (${outputIndex === 0 ? value : 'undefined'}) : (${outputIndex === 1 ? value : 'undefined'}))`;
                }
                case 'case-value':
                    return connectedInputExpression(1, element.data?.out ?? 0);
                case 'case-range':
                    return connectedInputExpression(2, element.data?.out ?? 0);
                case 'switch': {
                    const switchValue = connectedInputExpression(0, undefined);
                    const caseConnections = allConnections
                        .filter((connection) => (
                            connection.toId === element.id
                            && connection.toInput.startsWith('input')
                            && getInputIndex(connection.toInput) > 0
                        ))
                        .sort((a, b) => getInputIndex(a.toInput) - getInputIndex(b.toInput));

                    const caseClauses: Array<{ condition: string; result: string }> = [];
                    let defaultResult: string | null = null;

                    caseConnections.forEach((connection) => {
                        const caseElement = elementMap.get(connection.fromId);
                        if (!caseElement) return;

                        if (caseElement.type === 'case-default') {
                            defaultResult = connectedInputExpressionFor(caseElement, 0, caseElement.data?.out ?? 0);
                            return;
                        }

                        if (caseElement.type === 'case-value') {
                            caseClauses.push({
                                condition: `__nodeCaseEquals(${switchValue}, ${connectedInputExpressionFor(caseElement, 0, caseElement.data?.caseValue ?? 0)})`,
                                result: connectedInputExpressionFor(caseElement, 1, caseElement.data?.out ?? 0),
                            });
                            return;
                        }

                        if (caseElement.type === 'case-range') {
                            const min = connectedInputExpressionFor(caseElement, 0, caseElement.data?.min ?? 0);
                            const max = connectedInputExpressionFor(caseElement, 1, caseElement.data?.max ?? 0);
                            caseClauses.push({
                                condition: `(Number(${switchValue}) >= Math.min(Number(${min}), Number(${max})) && Number(${switchValue}) <= Math.max(Number(${min}), Number(${max})))`,
                                result: connectedInputExpressionFor(caseElement, 2, caseElement.data?.out ?? 0),
                            });
                        }
                    });

                    const ultimateFallback = defaultResult ?? '0';

                    return caseClauses.reduceRight(
                        (fallback, clause) => `((${clause.condition}) ? (${clause.result}) : (${fallback}))`,
                        ultimateFallback
                    );
                }
                case 'switch-branch': {
                    const branchValue = connectedInputExpression(0, undefined);
                    const compareValue = connectedInputExpression(1, undefined);
                    const cases = allConnections
                        // input0 = value, input1 = compare; only input2+
                        // are actual Case/Default branch selectors.
                        .filter(connection => connection.toId === element.id && getInputIndex(connection.toInput) >= 2)
                        .sort((a, b) => getInputIndex(a.toInput) - getInputIndex(b.toInput));
                    const selected = cases[outputIndex];
                    if (!selected) return 'undefined';
                    const caseElement = elementMap.get(selected.fromId);
                    if (!caseElement) return 'undefined';
                    const buildCaseCondition = (candidate: CanvasElement): string => {
                        if (candidate.type === 'case-range') {
                            const min = connectedInputExpressionFor(candidate, 0, 0);
                            const max = connectedInputExpressionFor(candidate, 1, 0);
                            return `(${compareValue} >= Math.min(${min}, ${max}) && ${compareValue} <= Math.max(${min}, ${max}))`;
                        }
                        return `__nodeCaseEquals(${compareValue}, ${connectedInputExpressionFor(candidate, 0, candidate.data?.caseValue ?? 0)})`;
                    };
                    const caseValue = caseElement.type === 'case-default'
                        ? `!(${cases
                            .map((connection) => elementMap.get(connection.fromId))
                            .filter((candidate): candidate is CanvasElement => Boolean(candidate) && candidate.type !== 'case-default')
                            .map(buildCaseCondition)
                            .join(' || ') || 'false'})`
                        : (() => {
                            const selectedCondition = buildCaseCondition(caseElement);
                            const selectedIndex = cases.findIndex((connection) => connection === selected);
                            const previousConditions = cases
                                .slice(0, selectedIndex)
                                .map((connection) => elementMap.get(connection.fromId))
                                .filter((candidate): candidate is CanvasElement => Boolean(candidate) && candidate.type !== 'case-default')
                                .map(buildCaseCondition);
                            return previousConditions.length > 0
                                ? `(${selectedCondition} && !(${previousConditions.join(' || ')}))`
                                : selectedCondition;
                        })();
                    return `((${caseValue}) ? (${branchValue}) : undefined)`;
                }
                case 'array': {
                    return '[]';
                }
                case 'array-push':
                    return `__nodeArrayPush(${connectedInputExpression(0)}, ${connectedInputExpression(1)})`;
                case 'array-pop':
                    return `__nodeArrayPop(${connectedInputExpression(0)})`;
                case 'array-sort':
                    return `__nodeArraySort(${connectedInputExpression(0)}, ${serializeGraphFormulaLiteral(element.data?.sortMode || 'number-asc')}, ${serializeGraphFormulaLiteral(element.data?.arraySortField || '')})`;
                case 'array-remove-index':
                    return `__nodeArrayRemove(${connectedInputExpression(0)}, ${connectedInputExpression(1)})`;
                case 'array-replace-index':
                    return `__nodeArrayReplace(${connectedInputExpression(0)}, ${connectedInputExpression(1)}, ${connectedInputExpression(2)})`;
                case 'array-map': {
                    const previousLoopMode = buildingLoopBody;
                    buildingLoopBody = true;
                    const mappedExpression = connectedInputExpression(1);
                    buildingLoopBody = previousLoopMode;
                    return `__nodeArrayMapGraph(${connectedInputExpression(0)}, ${serializeGraphLoopBody(mappedExpression)})`;
                }
                case 'array-filter': {
                    const previousLoopMode = buildingLoopBody;
                    buildingLoopBody = true;
                    const predicateExpression = connectedInputExpression(1);
                    buildingLoopBody = previousLoopMode;
                    return `__nodeArrayFilterGraph(${connectedInputExpression(0)}, ${serializeGraphLoopBody(predicateExpression)})`;
                }
                case 'array-reduce': return `__nodeArrayReduce(${connectedInputExpression(0)}, ${serializeGraphFormulaLiteral(element.data?.arrayReduceOperation || 'sum')}, ${serializeGraphFormulaLiteral(element.data?.arrayReduceInitial || '0')})`;
                case 'array-sum':
                case 'array-product': {
                    const sourceConnection = getConnectionForInput(element.id, 'input0');
                    const sourceElement = sourceConnection ? elementMap.get(sourceConnection.fromId) : null;
                    const loopStart = sourceElement?.type === 'array-for-each' || sourceElement?.type === 'array-for-each-context' || sourceElement?.type === 'array-for-each-multi'
                        ? sourceElement
                        : sourceElement ? findLoopStart(sourceElement.id) : null;
                    const operation = element.type === 'array-product' ? 'product' : 'sum';
                    if (!loopStart || !sourceElement) {
                        return `__nodeArrayReduceGraph([${connectedInputExpression(0)}], ${serializeGraphFormulaLiteral('__nodeLoopItem')}, ${serializeGraphFormulaLiteral(operation)})`;
                    }
                    const previousLoopMode = buildingLoopBody;
                    buildingLoopBody = true;
                    const sourceOutputIndex = Number.parseInt(String(sourceConnection?.fromOutput || 'output0').replace(/^output/i, ''), 10);
                    const valueExpression = buildNodeExpression(sourceElement, Number.isFinite(sourceOutputIndex) ? sourceOutputIndex : 0, currentDepth + 1);
                    buildingLoopBody = previousLoopMode;
                    if (loopStart.type === 'array-for-each-multi') {
                        const count = Math.min(5, Math.max(1, Number(loopStart.data?.arrayMultiCount) || 2));
                        const arrays = Array.from({ length: count }, (_, index) => connectedInputExpressionFor(loopStart, index, []));
                        return `__nodeArrayMultiReduceGraph([${arrays.join(', ')}], ${serializeGraphLoopBody(valueExpression)}, ${serializeGraphFormulaLiteral(operation)})`;
                    }
                    const arrayExpression = connectedInputExpressionFor(loopStart, 0, []);
                    return `__nodeArrayReduceGraph(${arrayExpression}, ${serializeGraphLoopBody(valueExpression)}, ${serializeGraphFormulaLiteral(operation)})`;
                }
                case 'array-find': return `__nodeUnzip(__nodeArrayFind(${connectedInputExpression(0)}, ${connectedInputExpression(1)}, ${serializeGraphFormulaLiteral(element.data?.arraySearchField || '')}), ${outputIndex})`;
                case 'array-for-each':
                    if (buildingLoopBody) return outputIndex === 1 ? '__nodeLoopIndex' : '__nodeLoopItem';
                    return `__nodeArrayForEach(${connectedInputExpression(0)})`;
                case 'array-for-each-context': {
                    const offsets = getArrayContextOffsets(element.data?.arrayContextMode);
                    if (buildingLoopBody) {
                        return `__nodeLoopItemAt(${offsets[outputIndex] ?? offsets[0] ?? 0})`;
                    }
                    return `__nodeArrayForEach(${connectedInputExpression(0)})`;
                }
                case 'array-for-each-multi': {
                    const arrayCount = Math.min(5, Math.max(1, Number(element.data?.arrayMultiCount) || 2));
                    if (buildingLoopBody) {
                        return outputIndex === arrayCount
                            ? '__nodeLoopIndex'
                            : `__nodeLoopMultiItemAt(${outputIndex})`;
                    }
                    const arrays = Array.from({ length: arrayCount }, (_, index) => connectedInputExpression(index, '[]'));
                    return `__nodeArrayForEachMulti([${arrays.join(', ')}])`;
                }
                case 'array-collect': {
                    const sourceConnection = getConnectionForInput(element.id, 'input0');
                    const sourceElement = sourceConnection ? elementMap.get(sourceConnection.fromId) : null;
                    const loopChain = findLoopChain(element.id).reverse();
                    const loopStart = sourceElement?.type === 'array-for-each' || sourceElement?.type === 'array-for-each-context' || sourceElement?.type === 'array-for-each-multi'
                        ? sourceElement
                        : sourceElement
                            ? findLoopStart(sourceElement.id)
                            : null;
                    if (!loopStart || !sourceElement) return `__nodeArrayCollect(${connectedInputExpression(0)})`;

                    const previousLoopMode = buildingLoopBody;
                    buildingLoopBody = true;
                    const sourceOutputIndex = Number.parseInt(String(sourceConnection?.fromOutput || '').replace(/^output/i, ''), 10);
                    const bodyExpression = buildNodeExpression(sourceElement, Number.isFinite(sourceOutputIndex) ? sourceOutputIndex : 0, currentDepth + 1);
                    buildingLoopBody = previousLoopMode;
                    if (loopChain.length > 0) {
                        return buildNestedLoopMapExpression(loopChain, bodyExpression);
                    }
                    if (loopStart.type === 'array-for-each-multi') {
                        const arrayCount = Math.min(5, Math.max(1, Number(loopStart.data?.arrayMultiCount) || 2));
                        const arrays = Array.from({ length: arrayCount }, (_, index) => connectedInputExpressionFor(loopStart, index, []));
                        return `__nodeArrayMultiMapGraph([${arrays.join(', ')}], ${serializeGraphLoopBody(bodyExpression)})`;
                    }
                    const arrayExpression = loopStart.type === 'array-for-each-multi'
                        ? `[${Array.from({ length: Math.min(5, Math.max(1, Number(loopStart.data?.arrayMultiCount) || 2)) }, (_, index) => connectedInputExpressionFor(loopStart, index, [])).join(', ')}]`
                        : connectedInputExpressionFor(loopStart, 0, []);
                    return loopStart.type === 'array-for-each-context'
                        ? `__nodeArrayContextMapGraph(${arrayExpression}, ${serializeGraphLoopBody(bodyExpression)}, ${JSON.stringify(getArrayContextOffsets(loopStart.data?.arrayContextMode))}, ${JSON.stringify(loopStart.data?.arrayContextBoundaryMode || 'empty')})`
                        : `__nodeArrayMapGraph(${arrayExpression}, ${serializeGraphLoopBody(bodyExpression)})`;
                }
                case 'array-contains': return `__nodeArrayContains(${connectedInputExpression(0)}, ${connectedInputExpression(1)})`;
                case 'array-length': return `__nodeArrayLength(${connectedInputExpression(0)})`;
                case 'array-merge': return `__nodeArrayMerge(${connectedInputExpression(0)}, ${connectedInputExpression(1)}, ${serializeGraphFormulaLiteral(element.data?.arrayMergeMode || 'concat')})`;
                case 'array-unique': return `__nodeArrayUnique(${connectedInputExpression(0)})`;
                case 'array-get-index': return `__nodeArrayGetIndex(${connectedInputExpression(0)}, ${connectedInputExpression(1)})`;
                case 'array-first-event': {
                    // Detect For Each loop like Collect Results
                    const eventConnection = getConnectionForInput(element.id, 'input0');
                    const eventElement = eventConnection ? elementMap.get(eventConnection.fromId) : null;
                    const loopStart = eventElement?.type === 'array-for-each' || eventElement?.type === 'array-for-each-context' || eventElement?.type === 'array-for-each-multi'
                        ? eventElement
                        : eventElement ? findLoopStart(eventElement.id) : null;
                    
                    if (!loopStart || !eventElement) return `__nodeArrayFirstEvent(undefined, ${connectedInputExpression(0)}, ${connectedInputExpression(1)}, ${JSON.stringify(element.id)})`;
                    
                    const arrayExpression = loopStart.type === 'array-for-each-multi'
                        ? `[${Array.from({ length: Math.min(5, Math.max(1, Number(loopStart.data?.arrayMultiCount) || 2)) }, (_, index) => connectedInputExpressionFor(loopStart, index, [])).join(', ')}]`
                        : connectedInputExpressionFor(loopStart, 0, []);
                    const previousLoopMode = buildingLoopBody;
                    buildingLoopBody = true;
                    
                    // Build event expression from input0
                    const eventOutputIndex = Number.parseInt(String(eventConnection?.fromOutput || '').replace(/^output/i, ''), 10);
                    const eventExpression = buildNodeExpression(eventElement, Number.isFinite(eventOutputIndex) ? eventOutputIndex : 0, currentDepth + 1);
                    
                    // Build value expression from input1
                    const valueExpression = connectedInputExpression(1);
                    
                    buildingLoopBody = previousLoopMode;
                    return loopStart.type === 'array-for-each-multi'
                        ? `__nodeArrayFirstEventMulti(${arrayExpression}, ${serializeGraphLoopBody(eventExpression)}, ${serializeGraphLoopBody(valueExpression)}, ${JSON.stringify(element.id)})`
                        : `__nodeArrayFirstEvent(${arrayExpression}, ${serializeGraphLoopBody(eventExpression)}, ${serializeGraphLoopBody(valueExpression)}, ${JSON.stringify(element.id)})`;
                }
                case 'array-event-aggregate': {
                    // Detect For Each loop like Collect Results
                    const eventConnection = getConnectionForInput(element.id, 'input0');
                    const eventElement = eventConnection ? elementMap.get(eventConnection.fromId) : null;
                    const loopStart = eventElement?.type === 'array-for-each' || eventElement?.type === 'array-for-each-context' || eventElement?.type === 'array-for-each-multi'
                        ? eventElement
                        : eventElement ? findLoopStart(eventElement.id) : null;
                    
                    if (!loopStart || !eventElement) return `__nodeArrayEventAggregate(undefined, ${connectedInputExpression(0)}, ${JSON.stringify(element.id)})`;
                    
                    const arrayExpression = loopStart.type === 'array-for-each-multi'
                        ? `[${Array.from({ length: Math.min(5, Math.max(1, Number(loopStart.data?.arrayMultiCount) || 2)) }, (_, index) => connectedInputExpressionFor(loopStart, index, [])).join(', ')}]`
                        : connectedInputExpressionFor(loopStart, 0, []);
                    const previousLoopMode = buildingLoopBody;
                    buildingLoopBody = true;
                    
                    // Build event expression from input0
                    const eventOutputIndex = Number.parseInt(String(eventConnection?.fromOutput || '').replace(/^output/i, ''), 10);
                    const eventExpression = buildNodeExpression(eventElement, Number.isFinite(eventOutputIndex) ? eventOutputIndex : 0, currentDepth + 1);
                    
                    buildingLoopBody = previousLoopMode;
                    return loopStart.type === 'array-for-each-multi'
                        ? `__nodeArrayEventAggregateMulti(${arrayExpression}, ${serializeGraphLoopBody(eventExpression)}, ${JSON.stringify(element.id)})`
                        : `__nodeArrayEventAggregate(${arrayExpression}, ${serializeGraphLoopBody(eventExpression)}, ${JSON.stringify(element.id)})`;
                }
                case 'image-from-link':
                    // URL pin when wired, else the node's own URL field (which
                    // used to be ignored: the node returned "0").
                    return `__nodeImageFromLink(${connectedInputExpression(0, String(element.data?.imageUrl || ''))})`;
                case 'image-from-element':
                    // Element input pin when wired, else its own elementSelector
                    // text field (previously ignored whenever nothing was wired).
                    return `__nodeImageFromElement(${buildElementSourceExpr(element, 0, String(element.data?.elementSelector || '').trim())})`;
                case 'api-request':
                case 'api-status': {
                    const urlExpr = connectedInputExpression(0, element.data?.apiUrl || '');
                    const methodExpr = serializeGraphFormulaLiteral(String(element.data?.apiMethod || 'GET').toUpperCase());
                    const bodyExpr = connectedInputExpression(1, '');
                    const headersExpr = serializeGraphFormulaLiteral(String(element.data?.apiHeaders || ''));
                    const timeoutExpr = serializeGraphFormulaLiteral(Number(element.data?.apiTimeout ?? 15000));
                    const fn = element.type === 'api-status' ? '__nodeApiStatus' : '__nodeApiRequest';
                    return `${fn}(${urlExpr}, ${methodExpr}, ${bodyExpr}, ${headersExpr}, ${timeoutExpr})`;
                }
                case 'api-field': {
                    const sourceExpr = connectedInputExpression(0);
                    const pathExpr = connectedInputExpression(1, element.data?.apiFieldPath || '');
                    const fallbackExpr = serializeGraphFormulaLiteral(element.data?.apiFieldFallback || '');
                    const baseExpr = `__nodeGetPath(${sourceExpr}, ${pathExpr}, ${fallbackExpr})`;
                    const fieldType = String(element.data?.apiFieldType || 'string');
                    switch (fieldType) {
                        case 'number':
                            return `__nodeToNumber(${baseExpr})`;
                        case 'boolean':
                            return `!!(${baseExpr})`;
                        case 'string':
                            return `__nodeToString(${baseExpr})`;
                        case 'color':
                        case 'zip':
                        case 'case':
                        default:
                            return baseExpr;
                    }
                }
                case 'api-list-mapper':
                    return `__nodeApiListMapper(${connectedInputExpression(0)}, ${serializeGraphFormulaLiteral(String(element.data?.apiListPath || ''))}, ${serializeGraphFormulaLiteral(String(element.data?.apiListLabelField || 'label'))}, ${serializeGraphFormulaLiteral(String(element.data?.apiListValueField || 'value'))}, ${serializeGraphFormulaLiteral(String(element.data?.apiListMatchMode || 'auto'))}, ${serializeGraphFormulaLiteral(String(element.data?.apiListItemType || 'string'))}, ${serializeGraphFormulaLiteral(String(element.data?.apiListCustomNodeId || ''))}, ${serializeGraphFormulaLiteral(Array.isArray(element.data?.apiListFieldMappings) ? element.data.apiListFieldMappings : [])})`;
                case 'form-data': {
                    // Element input pin wins when wired, else the shared ID control
                    // -- same resolution model as event-hover / element-ref.
                    const elementExpr = buildElementSourceExpr(element, 0);
                    const callExpr = `__nodeFormData(${elementExpr}, ${serializeGraphFormulaLiteral(element.id)})`;
                    // Both output pins read the SAME underlying resolution (one
                    // localStorage/transient lookup per formKey, memoized runtime-
                    // side) -- outputIndex just selects which facet of it. Per-
                    // field extraction is Unzip's job (see its own case below),
                    // wired from this node's Data (zip) output.
                    return outputIndex === 1 ? `(${callExpr}).event` : `(${callExpr}).data`;
                }
                case 'send-email': {
                    const recipientExpr = connectedInputExpression(0, element.data?.sendEmailRecipient || '');
                    const subjectExpr = connectedInputExpression(1, element.data?.sendEmailSubject || '');
                    const messageExpr = connectedInputExpression(2, element.data?.sendEmailMessage || '');
                    const triggerExpr = connectedInputExpression(3);
                    const callExpr = `__nodeSendEmail(${recipientExpr}, ${subjectExpr}, ${messageExpr}, ${triggerExpr}, ${serializeGraphFormulaLiteral(element.id)})`;
                    // Output 0 = Status (zip); 1..3 = Sending / Sent / Failed
                    // events, each a new firing whenever that transition
                    // happens (see __nodeSendEmail in frontend.js).
                    const eventMember = ['', 'sendingEvent', 'sentEvent', 'failedEvent'][outputIndex] || '';
                    return eventMember ? `(${callExpr}).${eventMember}` : callExpr;
                }
                // Database: the compiled formula carries only node ids and
                // RUNTIME values. Table/column/operator config never appears
                // here -- the server reads it from the saved graph and checks
                // the admin signature (dbSignature) before running anything.
                // DB Connect / DB Table carry no runtime value at all -- the
                // connection + database + table live only in the saved graph.
                case 'db-connect':
                    return `__nodeDbChain(${serializeGraphFormulaLiteral(element.id)}, null, undefined)`;
                case 'db-table':
                    return `__nodeDbChain(${serializeGraphFormulaLiteral(element.id)}, ${getConnectedExpression(element.id, 'input0') || 'null'}, undefined)`;
                case 'db-fields':
                case 'db-join':
                case 'db-sort':
                case 'db-filter': {
                    const upstreamExpr = getConnectedExpression(element.id, 'input0') || 'null';
                    // An unwired filter value compiles to `undefined`, so the
                    // runtime never sends one and the server uses the saved
                    // literal (which a request can never override).
                    const valueExpr = element.type === 'db-filter'
                        ? (getConnectedExpression(element.id, 'input1') || 'undefined')
                        : 'undefined';
                    return `__nodeDbChain(${serializeGraphFormulaLiteral(element.id)}, ${upstreamExpr}, ${valueExpr})`;
                }
                case 'db-select': {
                    const queryExpr = getConnectedExpression(element.id, 'input0') || 'null';
                    const limitExpr = getConnectedExpression(element.id, 'input1') || 'null';
                    const offsetExpr = getConnectedExpression(element.id, 'input2') || 'null';
                    const member = ['rows', 'firstRow', 'count', 'status'][outputIndex] || 'rows';
                    return `(__nodeDbSelect(${serializeGraphFormulaLiteral(element.id)}, ${queryExpr}, ${limitExpr}, ${offsetExpr})).${member}`;
                }
                case 'db-insert':
                case 'db-update':
                case 'db-delete': {
                    const queryExpr = getConnectedExpression(element.id, 'input0') || 'null';
                    const columns = element.type === 'db-delete'
                        ? []
                        : (Array.isArray(element.data?.dbColumns) ? element.data.dbColumns : []);
                    const valueExprs = columns.map((_, index) => getConnectedExpression(element.id, `input${index + 1}`) || 'null');
                    const triggerExpr = getConnectedExpression(element.id, `input${columns.length + 1}`) || 'null';
                    return `__nodeDbWrite(${serializeGraphFormulaLiteral(element.id)}, ${queryExpr}, [${valueExprs.join(', ')}], ${triggerExpr})`;
                }
                case 'chart-data':
                    return `({ label: ${connectedInputExpression(0, element.data?.chartDataLabel ?? '')}, value: ${connectedInputExpression(1, element.data?.chartDataValue ?? 0)} })`;
                case 'action-event':
                case 'action-block':
                case 'action-if':
                case 'action-required':
                case 'action-min':
                case 'action-max':
                case 'action-length':
                case 'action-regex':
                case 'action-add-class':
                case 'action-remove-class':
                case 'action-toggle-class': {
                    const actionExpression = buildActionPlanExpression(element, currentDepth + 1);
                    return actionExpression || 'null';
                }
                case 'custom-node': {
                    const inputSchema = Array.isArray(element.data?.customInputSchema) && element.data.customInputSchema.length > 0
                        ? element.data.customInputSchema
                        : getCustomNodeInputSchema(element.data?.customNodeId);
                    const outputSchema = Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0
                        ? element.data.customOutputSchema
                        : getCustomNodeOutputSchema(element.data?.customNodeId);
                    const rawTemplate = String(element.data?.customTemplateFormula || '').trim();
                    const isTypeCarrier = !!element.data?.customNodeTypeCarrier;
                    const shouldZipOutput = !!element.data?.zipOutput || isTypeCarrier;
                    const buildZipExpression = (): string => {
                        if (rawTemplate) {
                            let expression = rawTemplate;
                            const ownSourceIds = new Set<string>();

                            inputSchema.forEach((schemaPin, inputIndex) => {
                                const inputConn = getConnectionForInput(element.id, `input${inputIndex}`);
                                const sourceExpr = inputConn
                                    ? buildNodeExpression(
                                        elementMap.get(inputConn.fromId) || element,
                                        Number.parseInt(String(inputConn.fromOutput || '').replace(/^output/i, ''), 10) || 0,
                                        currentDepth + 1
                                    )
                                    : serializeGraphFormulaLiteral(
                                        Array.isArray(element.data?.customInputValues)
                                            ? element.data.customInputValues[inputIndex] ?? schemaPin?.defaultValue ?? ''
                                            : schemaPin?.defaultValue ?? ''
                                    );
                                const sourceNodeId = String(schemaPin?.sourceNodeId || schemaPin?.id || '').trim();
                                if (!sourceNodeId) {
                                    return;
                                }
                                ownSourceIds.add(sourceNodeId);
                                const pattern = new RegExp(`__customIn\\(("|')${escapeRegExp(sourceNodeId)}\\1\\)`, 'g');
                                expression = expression.replace(pattern, `(${sourceExpr})`);
                            });

                            ownSourceIds.forEach((id) => {
                                const pattern = new RegExp(`__customIn\\(("|')${escapeRegExp(id)}\\1\\)`, 'g');
                                expression = expression.replace(pattern, '0');
                            });

                            return `(${expression || '0'})`;
                        }

                        const schema = outputSchema.length > 0 ? outputSchema : inputSchema;
                        const entries = schema
                            .map((outputField, index) => {
                                const inputExpr = connectedInputExpression(index);
                                if (!inputExpr) return null;
                                const key = serializeGraphFormulaLiteral(String(outputField?.id || outputField?.label || `output-${index + 1}`));
                                return `${key}: ${inputExpr}`;
                            })
                            .filter(Boolean);

                        return entries.length > 0 ? `({ ${entries.join(', ')} })` : '({})';
                    };

                    const zipExpr = buildZipExpression();

                    if (shouldZipOutput) {
                        return zipExpr;
                    }
                    return `__nodeUnzip(${zipExpr}, ${outputIndex})`;
                }
                case 'unzip': {
                    const sourceConnection = getConnectionForInput(element.id, 'input0');
                    const sourceElement = sourceConnection ? elementMap.get(sourceConnection.fromId) : null;
                    const sourceOutputIndex = sourceConnection
                        ? Number.parseInt(String(sourceConnection.fromOutput || '').replace(/^output/i, ''), 10) || 0
                        : -1;
                    const hasPersistedSchema = Array.isArray(element.data?.customOutputSchema) && element.data.customOutputSchema.length > 0;
                    // Wired from a node whose zip output has a KNOWN, named
                    // field layout (Form Data's Data / Send Email's Status /
                    // API Status -- see getUnzipSchemaForSource) and no
                    // explicit schema already overrides it: unpack by the
                    // field's real NAME (bracket/computed member access), not
                    // __nodeUnzip's positional o0/field-1 convention, which
                    // none of these shapes follow.
                    const knownSchema = !hasPersistedSchema && sourceElement
                        ? resolveUnzipSchema(element, sourceElement.type, sourceElement.id, sourceOutputIndex)
                        : null;
                    if (knownSchema) {
                        const sourceExpr = connectedInputExpression(0);
                        const field = knownSchema.fields[outputIndex];
                        const fieldId = field?.id || '';
                        const defaultLiteral: unknown = field?.type === 'boolean' ? false : field?.type === 'zip' ? [] : field?.type === 'number' ? 0 : '';
                        const basePath = knownSchema.nestedUnder ? `.${knownSchema.nestedUnder}` : '';
                        return `__nodeFallback((${sourceExpr})${basePath}[${serializeGraphFormulaLiteral(fieldId)}], ${serializeGraphFormulaLiteral(defaultLiteral)})`;
                    }
                    const sourceExpr = connectedInputExpression(0);
                    const indexExpr = connectedInputExpression(1, element.data?.unzipIndex ?? 0);
                    return `__nodeUnzip(${sourceExpr}, ${indexExpr})`;
                }
                default: {
                    const fallbackConnection = getConnectionForInput(element.id, `input${outputIndex}`);
                    if (fallbackConnection) {
                        const sourceElement = elementMap.get(fallbackConnection.fromId);
                        if (sourceElement) {
                            const sourceOutputIndex = Number.parseInt(String(fallbackConnection.fromOutput || '').replace(/^output/i, ''), 10);
                            return buildNodeExpression(sourceElement, Number.isFinite(sourceOutputIndex) && sourceOutputIndex >= 0 ? sourceOutputIndex : 0, currentDepth + 1);
                        }
                    }
                    return serializeGraphFormulaLiteral(element.data?.value ?? element.data?.valueText ?? 0);
                }
            }
        };

        // Value pins are shifted by 1 because of the leading "Element" target pin.
        const outputValueOffset = customNodeMode ? 0 : 1;
        const buildElementInstanceExpr = (element: CanvasElement, inputIndex = 0): string | null => {
            if (customNodeMode) return null;
            const connection = getConnectionForInput(element.id, `input${inputIndex}`);
            if (!connection) return null;
            const sourceElement = elementMap.get(connection.fromId);
            if (!sourceElement) return null;
            const outputIndex = Number.parseInt(String(connection.fromOutput || '').replace(/^output/i, ''), 10);
            return buildNodeExpression(
                sourceElement,
                Number.isFinite(outputIndex) && outputIndex >= 0 ? outputIndex : 0,
                depth + 1
            );
        };

        const outputElements = allElements.filter((element) =>
            element.type === 'output'
            && (
                String(element.data?.selectedElement || '').trim()
                || (!customNodeMode && Boolean(getConnectionForInput(element.id, 'input0')))
            )
        );
        // The Output node's Element pin (or any value pin / action source) can be
        // driven by a `For Each` loop. When it is, the whole payload is a
        // per-item body evaluated once per array element: the entry value is
        // `__nodeArrayMapGraph(<array>, "<body>")`, an array of per-item payload
        // objects that applyLogicBlocks expands. Detected generically from any
        // input to the Output node — not special-cased to Get Children.
        const findOutputLoopStart = (outNode: CanvasElement): CanvasElement | null => {
            if (customNodeMode) return null;
            // Iterate the whole Output payload only when its *Element target* is
            // per-iteration — i.e. the Element pin (input0) is fed by a For Each.
            // A value pin that folds a loop into an array (Collect / Map /
            // Filter) is self-contained and must NOT trigger this.
            const elConn = allConnections.find((c) => c.toId === outNode.id && c.toInput === 'input0');
            const src = elConn ? elementMap.get(elConn.fromId) : null;
            if (src) {
                const elementLoop = src.type === 'array-for-each' || src.type === 'array-for-each-context' || src.type === 'array-for-each-multi'
                    ? src
                    : findLoopStart(src.id);
                if (elementLoop) return elementLoop;
            }

            // Event graphs commonly use a fixed Output target and put the
            // per-item value on Output's Value pin instead:
            // Context Item -> Find Child -> Event Element -> Event Processor.
            // In that shape input0 is not looped, so the old detector compiled
            // the event expression once against the whole array. Ordinary For
            // Each happened to work through another path, while For Each
            // Context lost the live item before Find Child could search it.
            // Detect a loop only through an event input path; ordinary array
            // values (Collect/Map/Filter) remain self-contained arrays.
            const eventTypes = new Set([
                'event-element', 'event-id', 'event-hover', 'event-scroll',
                'event-page-load', 'event-timer', 'event-custom', 'event-or',
                'event-and', 'event-fallback', 'event-processor',
            ]);
            const closingTypes = new Set([
                'array-collect', 'array-first-event', 'array-event-aggregate',
                'array-map', 'array-filter', 'array-reduce', 'array-sum', 'array-product',
            ]);
            const findEventLoopStart = (nodeId: string, visited = new Set<string>(), inEventPath = false): CanvasElement | null => {
                if (visited.has(nodeId)) return null;
                visited.add(nodeId);
                const node = elementMap.get(nodeId);
                if (!node) return null;
                if (node.type === 'array-for-each' || node.type === 'array-for-each-context' || node.type === 'array-for-each-multi') return node;
                if (closingTypes.has(node.type)) return null;
                const eventPath = inEventPath || eventTypes.has(node.type);

                const inputNames = node.type === 'event-processor'
                    ? ['input0']
                    : node.type === 'event-or' || node.type === 'event-and'
                        ? ['input0', 'input1']
                        : Array.from(new Set(
                            allConnections
                                .filter((connection) => connection.toId === node.id && connection.toInput.startsWith('input'))
                                .map((connection) => connection.toInput)
                        ));
                for (const inputName of inputNames) {
                    const connection = getConnectionForInput(node.id, inputName);
                    const upstream = connection ? elementMap.get(connection.fromId) : null;
                    if (!upstream) continue;
                    if (upstream.type === 'array-for-each' || upstream.type === 'array-for-each-context' || upstream.type === 'array-for-each-multi') return upstream;
                    if (eventPath || eventTypes.has(upstream.type)) {
                        const loop = findEventLoopStart(upstream.id, visited, eventPath || eventTypes.has(upstream.type));
                        if (loop) return loop;
                    }
                }
                return null;
            };

            const valueConnections = allConnections.filter((connection) =>
                connection.toId === outNode.id && connection.toInput !== 'input0'
            );
            for (const valueConnection of valueConnections) {
                const valueSource = elementMap.get(valueConnection.fromId);
                if (!valueSource) continue;
                const eventLoop = findEventLoopStart(valueSource.id)
                    || findLoopStart(valueSource.id);
                if (eventLoop) return eventLoop;
            }

            // The same shape can live in the Action tree instead of Output's
            // Value pin: Output -> Action Event, with Event Element wired to
            // the Action Event's Element input. Follow that target path too;
            // otherwise the listener is compiled once against the whole
            // Context array and never binds to each child.
            const visitedActions = new Set<string>();
            const findActionEventLoop = (nodeId: string): CanvasElement | null => {
                if (visitedActions.has(nodeId)) return null;
                visitedActions.add(nodeId);
                const node = elementMap.get(nodeId);
                if (!node) return null;
                const genericLoop = findLoopStart(node.id);
                if (genericLoop) return genericLoop;
                if (node.type === 'action-event' || node.type === 'action-event-gate') {
                    const targetConnection = getConnectionForInput(node.id, 'input1');
                    const targetSource = targetConnection ? elementMap.get(targetConnection.fromId) : null;
                    if (targetSource) {
                        const loop = findEventLoopStart(targetSource.id);
                        if (loop) return loop;
                    }

                    // Event Trigger Action has no Element target pin; its
                    // iteration dependency is the Trigger Event input.
                    if (node.type === 'action-event-gate') {
                        const triggerConnection = getConnectionForInput(node.id, 'input1');
                        const triggerSource = triggerConnection ? elementMap.get(triggerConnection.fromId) : null;
                        if (triggerSource) {
                            const loop = findEventLoopStart(triggerSource.id);
                            if (loop) return loop;
                        }
                    }
                }
                for (const childConnection of getOutgoingConnections(node.id)) {
                    const loop = findActionEventLoop(childConnection.toId);
                    if (loop) return loop;
                }
                return null;
            };
            for (const actionConnection of getOutgoingConnections(outNode.id)) {
                const actionLoop = findActionEventLoop(actionConnection.toId);
                if (actionLoop) return actionLoop;
            }
            return null;
        };
        const buildLoopMapExpression = (loopStart: CanvasElement, arrayExpression: string, bodyExpression: string): string => (
            loopStart.type === 'array-for-each-multi'
                ? `__nodeArrayMultiMapGraph([${Array.from({ length: Math.min(5, Math.max(1, Number(loopStart.data?.arrayMultiCount) || 2)) }, (_, index) => connectedInputExpressionFor(loopStart, index, [])).join(', ')}], ${serializeGraphLoopBody(bodyExpression)})`
                : loopStart.type === 'array-for-each-context'
                        ? `__nodeArrayContextMapGraph(${arrayExpression}, ${serializeGraphLoopBody(bodyExpression)}, ${JSON.stringify(getArrayContextOffsets(loopStart.data?.arrayContextMode))}, ${JSON.stringify(loopStart.data?.arrayContextBoundaryMode || 'empty')})`
                        : `__nodeArrayMapGraph(${arrayExpression}, ${serializeGraphLoopBody(bodyExpression)})`
        );
        const buildNestedLoopMapExpression = (loopChain: CanvasElement[], bodyExpression: string): string => {
            let expression = bodyExpression;
            for (let index = loopChain.length - 1; index >= 0; index -= 1) {
                const loopStart = loopChain[index];
                const previousLoopMode = buildingLoopBody;
                // The input of an inner loop is evaluated in its parent loop;
                // the outermost loop starts from the normal graph context.
                buildingLoopBody = index > 0;
                const arrayExpression = connectedInputExpressionFor(loopStart, 0, []);
                expression = buildLoopMapExpression(loopStart, arrayExpression, expression);
                buildingLoopBody = previousLoopMode;
            }
            return expression;
        };

        const payloadEntries = outputElements
            .map((element) => {
                const loopChain = findLoopChain(element.id).reverse();
                const loopStart = loopChain[loopChain.length - 1] || findOutputLoopStart(element);
                const prevLoopMode = buildingLoopBody;
                if (loopStart) buildingLoopBody = true;

                const elementInstanceExpr = buildElementInstanceExpr(element);
                const targetId = String(element.data?.selectedElement || '').trim();

                // Non-custom-node mode: only "value" remains (input1, kept --
                // see getInputCount). Background/Color/Disabled/CSS are
                // retired; that functionality now lives entirely in the
                // Action System (actionPairs, below), reached via this same
                // Output's actions fan-out. Custom-node mode is untouched:
                // those 5 slots still compile the editable zip-output fields
                // for the (separate, PRO) custom-node-template feature.
                const activeOutputPropertyNames = customNodeMode ? outputPropertyNames : ['value'];
                const valuePairs = activeOutputPropertyNames
                    .map((propName, index) => {
                        const connection = getConnectionForInput(element.id, `input${index + outputValueOffset}`);
                        if (!connection) return null;
                        const sourceElement = elementMap.get(connection.fromId);
                        if (!sourceElement) return null;
                        const outputIndex = Number.parseInt(String(connection.fromOutput || '').replace(/^output/i, ''), 10);
                        const expr = buildNodeExpression(
                            sourceElement,
                            Number.isFinite(outputIndex) && outputIndex >= 0 ? outputIndex : 0,
                            depth + 1
                        );
                        return `${JSON.stringify(propName)}: ${expr}`;
                    })
                    .filter(Boolean);

                // Action-tree children with no target of their own (no wired
                // Element pin, no manual/dropdown ID on the Action Event
                // itself) fall back to THIS Output's own resolved target --
                // see buildActionPlanExpression's 'action-event' case.
                const outputInheritedTarget = { elementExpr: elementInstanceExpr || undefined, sourceId: targetId || undefined };
                const actionPairs = getOutgoingConnections(element.id)
                    .map((connection) => elementMap.get(connection.toId))
                    .filter((child): child is CanvasElement => Boolean(child))
                    .map((child) => buildActionPlanExpression(child, depth + 1, outputInheritedTarget))
                    .filter((entry): entry is string => Boolean(entry));

                buildingLoopBody = prevLoopMode;

                // A connected Element pin is the authoritative target; the ID is
                // only used when nothing is wired to the Element pin.
                if (!elementInstanceExpr && !targetId) return null;
                if (valuePairs.length === 0 && actionPairs.length === 0) {
                    return null;
                }

                const payloadParts = [...valuePairs];
                if (actionPairs.length > 0) {
                    payloadParts.push(`actions: [${actionPairs.join(', ')}]`);
                }
                if (elementInstanceExpr) {
                    payloadParts.unshift(
                        `${JSON.stringify('__element')}: ${elementInstanceExpr}`,
                        `${JSON.stringify('__executeOnLoad')}: ${element.data?.executeOnLoad !== false ? 'true' : 'false'}`
                    );
                } else if (targetId) {
                    // Carry the configured target id INSIDE the payload (the
                    // runtime reads it back via __targetId) instead of using it
                    // as the entry's object key below. Two different Output
                    // nodes pointing at the same target id would otherwise
                    // collide on an identical key in the payload object
                    // literal -- by JS object-literal semantics only the LAST
                    // one written survives, silently discarding the other
                    // Output's entire payload (value AND actions), not merely
                    // going stale. See entryKey.
                    payloadParts.unshift(`${JSON.stringify('__targetId')}: ${JSON.stringify(targetId)}`);
                }

                // Every entry key is unique PER OUTPUT NODE, never derived from
                // the target id/element identity: a live DOM node can't be an
                // object key at all (elementInstanceExpr case, pre-existing),
                // and reusing the plain target-id string as the key let two
                // Output nodes targeting the same element collide (see above).
                // The runtime resolves the actual target from __element /
                // __targetId inside the payload, not from this key.
                const entryKey = elementInstanceExpr ? ` nlOutEl:${element.id}` : ` nlOutTarget:${element.id}`;
                const bodyObject = `{ ${payloadParts.join(', ')} }`;

                if (loopChain.length > 0 && (elementInstanceExpr || actionPairs.length > 0)) {
                    return `${JSON.stringify(entryKey)}: ${buildNestedLoopMapExpression(loopChain, `(${bodyObject})`)}`;
                }
                if (loopStart && (elementInstanceExpr || actionPairs.length > 0)) {
                    const arrayExpr = connectedInputExpressionFor(loopStart, 0, []);
                    return `${JSON.stringify(entryKey)}: ${buildLoopMapExpression(loopStart, arrayExpr, `(${bodyObject})`)}`;
                }
                return `${JSON.stringify(entryKey)}: ${bodyObject}`;
            })
            .filter(Boolean);

        // Side-effect nodes (Send Email, DB writes) must run even when nothing
        // reads their Status output -- previously they were only compiled if
        // some Output node happened to consume them, so e.g.
        // Form Data -> Unzip -> Send Email silently never sent anything.
        // Each gets its own root entry; the runtime evaluates it (which is
        // what fires the side effect, gated by its Trigger) and never applies
        // it to the DOM. Running the same node twice in one evaluation (also
        // consumed by an Output) is harmless: its trigger is consumed once.
        //
        // A side-effect node fed by a For Each loop item -- directly or through
        // ordinary nodes (DB Select Rows -> For Each -> Unzip -> Raw HTML ->
        // Set Parent) -- runs ONCE PER ITEM: its expression becomes the loop
        // body, the same per-item shape an Output with a looped Element pin
        // uses. Compiled as a plain root it read the loop's whole ARRAY where
        // one item was expected (Unzip compiled to `rows["name"]`); the
        // runtime refuses that member access, and the failure took the whole
        // logic block down.
        //
        // Only nodes whose runtime keys its work by the active loop path (one
        // DOM instance / trigger consumption per item) run per item. Send
        // Email and DB writes consume their Trigger per NODE, so inside a loop
        // they would silently fire for the first row only; they stay plain
        // roots (an entry that cannot evaluate is skipped and reported by the
        // runtime, never taking the rest of the block down).
        const LOOP_AWARE_SIDE_EFFECT_TYPES: ReadonlySet<string> = new Set(['set-parent', 'clone-element', ...DEBUG_NODE_TYPES]);
        const LOOP_CLOSING_NODE_TYPES = new Set([
            'array-collect', 'array-first-event', 'array-event-aggregate',
            'array-map', 'array-filter', 'array-reduce', 'array-sum', 'array-product',
        ]);
        const findOpenLoopStart = (elementId: string, visited = new Set<string>()): CanvasElement | null => {
            if (visited.has(elementId)) return null;
            visited.add(elementId);
            for (const connection of allConnections) {
                if (connection.toId !== elementId) continue;
                const source = elementMap.get(connection.fromId);
                if (!source) continue;
                if (source.type === 'array-for-each' || source.type === 'array-for-each-context' || source.type === 'array-for-each-multi') return source;
                // Collect / Map / Filter / Reduce / Sum / Product close their
                // loop: what they output is an aggregate value, not a
                // per-item value. Do not reopen the upstream loop for a debug
                // node or Output connected after one of these nodes.
                if (LOOP_CLOSING_NODE_TYPES.has(source.type)) continue;
                const loopStart = findOpenLoopStart(source.id, visited);
                if (loopStart) return loopStart;
            }
            return null;
        };
        const sideEffectEntries = customNodeMode
            ? []
            : allElements
                .filter((element) => SIDE_EFFECT_NODE_TYPES.has(element.type))
                .map((element) => {
                    const entryKey = JSON.stringify(` nlSide:${element.id}`);
                    const loopChain = findLoopChain(element.id).reverse();
                    if (LOOP_AWARE_SIDE_EFFECT_TYPES.has(element.type) && loopChain.length > 0) {
                        const previousLoopMode = buildingLoopBody;
                        buildingLoopBody = true;
                        const bodyExpression = buildNodeExpression(element, 0, depth + 1);
                        buildingLoopBody = previousLoopMode;
                        return `${entryKey}: { ${JSON.stringify('__nlSideEffect')}: true, ${JSON.stringify('value')}: ${buildNestedLoopMapExpression(loopChain, bodyExpression)} }`;
                    }
                    const loopStart = LOOP_AWARE_SIDE_EFFECT_TYPES.has(element.type) ? findOpenLoopStart(element.id) : null;
                    if (loopStart) {
                        const arrayExpr = connectedInputExpressionFor(loopStart, 0, []);
                        const previousLoopMode = buildingLoopBody;
                        buildingLoopBody = true;
                        const bodyExpression = buildNodeExpression(element, 0, depth + 1);
                        buildingLoopBody = previousLoopMode;
                        return `${entryKey}: { ${JSON.stringify('__nlSideEffect')}: true, ${JSON.stringify('value')}: ${buildLoopMapExpression(loopStart, arrayExpr, bodyExpression)} }`;
                    }
                    return `${entryKey}: { ${JSON.stringify('__nlSideEffect')}: true, ${JSON.stringify('value')}: ${buildNodeExpression(element, 0, depth + 1)} }`;
                });

        const allEntries = [...payloadEntries, ...sideEffectEntries];
        if (allEntries.length === 0) {
            return '';
        }

        return `({ ${allEntries.join(', ')} })`;
    };

    const updateElementValueTypes = (
        nextElements: CanvasElement[],
        nextConnections: Connection[] = connectionsRef.current
    ): CanvasElement[] => {
        const elementMap = new Map(nextElements.map((el) => [el.id, el]));

        const getConnectedType = (
            toId: string,
            toInput: string
        ): 'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'event' | 'array' | 'action' | 'element' | 'query' | 'dbconn' | null => {
            const conn = nextConnections.find((connection) => connection.toId === toId && connection.toInput === toInput);
            if (!conn) return null;
            const fromElement = elementMap.get(conn.fromId);
            if (!fromElement) return null;
            const outputMatch = /output(\d+)/i.exec(String(conn.fromOutput || 'output0'));
            const outputIndex = outputMatch ? Number(outputMatch[1]) : 0;
            // During a connection update the React `connections` closure can
            // still contain the previous graph. Resolve For Each Multi item
            // outputs against the incoming connection set being processed;
            // otherwise the last newly-connected array falls back to number
            // and cannot be wired into Element nodes.
            if (fromElement.type === 'array-for-each-multi') {
                const multiCount = Math.min(5, Math.max(1, Number(fromElement.data?.arrayMultiCount) || 1));
                if (outputIndex < multiCount) {
                    const itemInput = nextConnections.find((candidate) => candidate.toId === fromElement.id && candidate.toInput === `input${outputIndex}`);
                    const itemSource = itemInput ? elementMap.get(itemInput.fromId) : null;
                    if (itemSource?.type === 'get-children' && getChildrenOutputsArray(itemSource.data)) return 'element';
                    if (itemSource?.type === 'elements-by-class' || itemSource?.type === 'clone-element') return 'element';
                    if (itemSource?.data?.arrayItemType !== undefined) return normalizeArrayItemType(itemSource.data.arrayItemType);
                }
                if (outputIndex === multiCount) return 'number';
            }
            // Prefer the live pin resolver: a branch may carry a DOM Element
            // even when its persisted valueType is still the old default
            // number. Keep the stored type as a fallback for nodes whose type
            // is not represented by a special output resolver.
            return getOutputPinType(fromElement, outputIndex) || fromElement.valueType || null;
        };

        // Effective array *item* type of a source node, resolved from its
        // original data so it does not depend on this pass's element ordering
        // (elementMap holds pre-pass nodes). Teaches the one derived case that is
        // never persisted: a Get Children node emitting an array yields
        // Array<element>. Recurses through the array transform / For Each chain
        // (bounded) so e.g. Get Children -> Filter -> For Each keeps 'element'.
        // Returns undefined when there is nothing more specific than the source's
        // own valueType — callers keep their existing fallback for that.
        const ARRAY_ITEM_INHERITING_TYPES: ReadonlySet<string> = new Set([
            'array-push', 'array-pop', 'array-sort', 'array-remove-index',
            'array-replace-index', 'array-map', 'array-filter', 'array-collect',
            'array-merge', 'array-unique', 'array-for-each', 'array-for-each-multi', 'array-sum', 'array-product',
        ]);
        const resolveSourceArrayItemType = (
            node: CanvasElement | null | undefined,
            seen: Set<string> = new Set<string>()
        ): ArrayItemType | undefined => {
            if (!node || seen.has(node.id)) return undefined;
            seen.add(node.id);
            if (node.type === 'get-children') {
                return getChildrenOutputsArray(node.data) ? 'element' : undefined;
            }
            if (node.type === 'elements-by-class' || node.type === 'clone-element') {
                return 'element';
            }
            if (node.type === 'event-processor') {
                const payloadConnection = nextConnections.find(
                    (connection) => connection.toId === node.id && connection.toInput === 'input1'
                );
                const payloadSource = payloadConnection ? elementMap.get(payloadConnection.fromId) : null;
                return resolveSourceArrayItemType(payloadSource, seen);
            }
            if (node.data?.arrayItemType !== undefined) {
                return normalizeArrayItemType(node.data.arrayItemType);
            }
            if (node.type === 'node-branch' || node.type === 'switch-branch' || node.type === 'fallback') {
                const valueInput = node.type === 'node-branch' ? 'input1' : 'input0';
                const valueConnection = nextConnections.find(
                    (connection) => connection.toId === node.id && connection.toInput === valueInput
                );
                return valueConnection
                    ? resolveSourceArrayItemType(elementMap.get(valueConnection.fromId), seen)
                    : undefined;
            }
            if (node.type === 'node') {
                for (const valueInput of ['input1', 'input2']) {
                    const valueConnection = nextConnections.find(
                        (connection) => connection.toId === node.id && connection.toInput === valueInput
                    );
                    const itemType = valueConnection
                        ? resolveSourceArrayItemType(elementMap.get(valueConnection.fromId), new Set(seen))
                        : undefined;
                    if (itemType) return itemType;
                }
                return undefined;
            }
            if (ARRAY_ITEM_INHERITING_TYPES.has(node.type)) {
                const upstream = nextConnections.find(
                    (connection) => connection.toId === node.id && connection.toInput === 'input0'
                );
                return upstream
                    ? resolveSourceArrayItemType(elementMap.get(upstream.fromId), seen)
                    : undefined;
            }
            return undefined;
        };

        return nextElements.map((el) => {
            let valueType: 'number' | 'string' | 'boolean' | 'case' | 'color' | 'zip' | 'css' | 'css-unit' | 'event' | 'array' | 'action' | 'element' | 'query' | 'dbconn' = 'number';
            let nextData: CanvasElement['data'] | undefined;

            switch (el.type) {
                case 'number':
                    valueType = 'number';
                    break;
                case 'constant-boolean':
                    valueType = 'boolean';
                    break;
                case 'constant-string':
                    valueType = 'string';
                    break;
                case 'element': {
                    if (el.data?.elementUseManualId) {
                        // Manual ID: type is unknown at edit time, default to number
                        valueType = 'number';
                    } else {
                        const selectedElement = detectedElementsRef.current.find((detected) => detected.id === el.data?.selectedElement);
                        valueType = selectedElement?.outputs?.[0]?.type || 'number';
                    }
                    break;
                }
                case 'wait': {
                    valueType = getConnectedType(el.id, 'input0') || el.valueType || 'number';
                    break;
                }
                case 'node-branch': {
                    valueType = getConnectedType(el.id, 'input1') || getConnectedType(el.id, 'input2') || el.valueType || 'number';
                    break;
                }
                case 'switch-branch': {
                    valueType = getConnectedType(el.id, 'input0') || el.valueType || 'number';
                    break;
                }
                case 'calculation':
                    valueType = ['===', '!==', '>', '<', '>=', '<='].includes(String(el.data?.operation || ''))
                        ? 'boolean'
                        : 'number';
                    break;
                case 'condition':
                case 'regex':
                    valueType = 'boolean';
                    break;
                case 'concat':
                case 'cut-a':
                case 'cut-b':
                case 'cut-c':
                case 'string-split':
                case 'string-replace':
                case 'string-trim':
                case 'string-upper':
                case 'string-lower':
                    valueType = 'string';
                    break;
                case 'string-count-chars':
                case 'string-count-words':
                case 'string-find-start':
                case 'string-find-end':
                case 'string-to-number':
                case 'math':
                case 'bool-count':
                case 'number-parse':
                    valueType = 'number';
                    break;
                case 'number-to-string':
                    valueType = 'string';
                    break;
                case 'color':
                case 'gradient':
                    valueType = 'color';
                    break;
                case 'custom-node': {
                    const customInputSchema = Array.isArray(el.data?.customInputSchema) && el.data.customInputSchema.length > 0
                        ? el.data.customInputSchema
                        : getCustomNodeInputSchema(el.data?.customNodeId);
                    const customOutputSchema = Array.isArray(el.data?.customOutputSchema) && el.data.customOutputSchema.length > 0
                        ? el.data.customOutputSchema
                        : getCustomNodeOutputSchema(el.data?.customNodeId);
                    const isTypeCarrier = !!el.data?.customNodeTypeCarrier;
                    const shouldZipOutput = !!el.data?.zipOutput || isTypeCarrier;
                    if (!Array.isArray(el.data?.customInputSchema) || el.data.customInputSchema.length === 0) {
                        nextData = { ...(nextData || el.data), customInputSchema };
                    }
                    if (!shouldZipOutput) {
                        const firstOutputType = customOutputSchema[0]?.type;
                        valueType = firstOutputType === 'string'
                            || firstOutputType === 'boolean'
                            || firstOutputType === 'color'
                            || firstOutputType === 'case'
                                ? firstOutputType
                                : (firstOutputType === 'zip' ? 'zip' : 'number');
                        if (customOutputSchema.length > 0 && (!Array.isArray(el.data?.customOutputSchema) || el.data.customOutputSchema.length === 0)) {
                            nextData = { ...(nextData || el.data), customOutputSchema };
                        }
                    } else {
                        valueType = 'zip';
                        if (customOutputSchema.length > 0 && (!Array.isArray(el.data?.customOutputSchema) || el.data.customOutputSchema.length === 0)) {
                            nextData = { ...(nextData || el.data), customOutputSchema };
                        }
                        if (isTypeCarrier && !el.data?.zipOutput) {
                            nextData = { ...(nextData || el.data), zipOutput: true };
                        }
                    }
                    break;
                }
                case 'element-id':
                    valueType = el.data?.customOutputType || 'string';
                    break;
                case 'element-ref':
                    valueType = 'element';
                    break;
                case 'element-property': {
                    // Scalar node valueType stays as pin 0's type (per the agreed
                    // decision to keep getConnectedType scalar). Single keeps the
                    // legacy elementPropertyType path for backward compatibility.
                    if (getElementPropertyMode(el) === 'single') {
                        const propType = el.data?.elementPropertyType;
                        valueType = (propType === 'string' || propType === 'boolean') ? propType : 'number';
                    } else {
                        const firstKey = resolveElementPropertyOrderedKeys(el)[0] || '';
                        valueType = getElementPropertyKeyType(el, firstKey);
                    }
                    break;
                }
                case 'memory-read-number':
                    valueType = 'number';
                    break;
                case 'memory-read-string':
                    valueType = 'string';
                    break;
                case 'memory-read-boolean':
                    valueType = 'boolean';
                    break;
                case 'memory-write-number':
                case 'memory-write-string':
                case 'memory-write-boolean': {
                    const inputType = getConnectedType(el.id, 'input0');
                    valueType = inputType || (el.type === 'memory-write-string' ? 'string' : el.type === 'memory-write-boolean' ? 'boolean' : 'number');
                    break;
                }
                case 'memory-has':
                case 'memory-delete':
                    valueType = 'boolean';
                    break;
                case 'memory-increment':
                    valueType = 'number';
                    break;
                case 'memory-array-append':
                case 'memory-array-remove':
                case 'memory-array-read':
                    valueType = 'array';
                    break;
                case 'event-element':
                case 'event-id':
                    valueType = 'event';
                    break;
                case 'find-child': {
                    const detectedCount = (elementChildrenDetectionsRef.current[el.id] || []).length;
                    valueType = detectedCount > 1 ? 'array' : 'element';
                    break;
                }
                case 'event-processor': {
                    const payloadType = getConnectedType(el.id, 'input1');
                    valueType = payloadType || 'string';
                    if (payloadType === 'array') {
                        const payloadConnection = nextConnections.find(
                            (connection) => connection.toId === el.id && connection.toInput === 'input1'
                        );
                        const payloadSource = payloadConnection ? elementMap.get(payloadConnection.fromId) : null;
                        const inheritedItemType = payloadSource
                            ? (resolveSourceArrayItemType(payloadSource) ?? normalizeArrayItemType(payloadSource.data?.arrayItemType))
                            : undefined;
                        nextData = {
                            ...el.data,
                            arrayItemType: inheritedItemType || 'number',
                            arrayItemSchema: payloadSource ? getArrayItemSchemaFromElement(payloadSource) : [],
                        };
                    }
                    break;
                }
                case 'unzip':
                    valueType = 'number';
                    break;
                case 'case-range':
                case 'case-value':
                case 'case-default':
                    valueType = 'case';
                    break;
                case 'switch': {
                    const switchCaseConnections = nextConnections
                        .filter((connection) => connection.toId === el.id && getInputIndex(connection.toInput) > 0)
                        .sort((a, b) => getInputIndex(a.toInput) - getInputIndex(b.toInput));
                    const firstCase = switchCaseConnections[0];
                    const firstCaseElement = firstCase ? elementMap.get(firstCase.fromId) : null;
                    if (firstCaseElement?.type === 'case-range' || firstCaseElement?.type === 'case-value') {
                        const resultInputIndex = firstCaseElement.type === 'case-range' ? 2 : 1;
                        const connectedResultType = getConnectedType(firstCaseElement.id, `input${resultInputIndex}`);
                        if (connectedResultType) {
                            valueType = connectedResultType;
                        } else {
                            const literalResult = firstCaseElement.data?.out;
                            if (typeof literalResult === 'boolean') {
                                valueType = 'boolean';
                            } else if (typeof literalResult === 'number') {
                                valueType = 'number';
                            } else {
                                const textResult = String(literalResult ?? '').trim();
                                valueType = textResult !== '' && Number.isFinite(Number(textResult)) ? 'number' : 'string';
                            }
                        }
                    } else {
                        valueType = 'number';
                    }
                    break;
                }
                case 'node': {
                    const trueType = getConnectedType(el.id, 'input1');
                    const falseType = getConnectedType(el.id, 'input2');
                    valueType = trueType || falseType || el.valueType || 'number';
                    break;
                }
                case 'main':
                    valueType = getConnectedType(el.id, 'input0') || el.valueType || getMainValueAcceptedTypes()[0] || 'number';
                    break;
                case 'not':
                case 'and':
                case 'or':
                case 'string-includes':
                    valueType = 'boolean';
                    break;
                case 'fallback':
                case 'fallback-event': {
                    const primaryType = getConnectedType(el.id, 'input0');
                    const fallbackType = getConnectedType(el.id, 'input1');
                    valueType = primaryType || fallbackType || el.valueType || (el.type === 'fallback-event' ? 'string' : 'number');
                    break;
                }
                case 'clamp':
                case 'min-val':
                case 'max-val':
                    valueType = 'number';
                    break;
                case 'number-to-base':
                    valueType = 'string';
                    break;
                case 'multi-concat':
                    valueType = 'string';
                    break;
                case 'object-build':
                case 'json-body':
                    valueType = 'zip';
                    break;
                case 'css-unit':
                    valueType = 'css-unit';
                    break;
                case 'css-margin':
                case 'css-padding':
                case 'css-width':
                case 'css-height':
                case 'css-font-size':
                case 'css-display':
                case 'css-color':
                case 'css-text':
                case 'css-join':
                    valueType = 'css';
                    break;
                case 'raw-html':
                case 'set-parent':
                    valueType = 'element';
                    break;
                case 'debug-console-log':
                case 'debug-console-warn':
                case 'debug-message-log':
                case 'debug-message-warn':
                    valueType = getConnectedType(el.id, 'input0') || 'string';
                    break;
                case 'clone-element':
                    // Clone = element; All Clones = Array<element>.
                    valueType = 'element';
                    nextData = { ...el.data, arrayItemType: 'element', arrayItemSchema: [] };
                    break;
                case 'elements-by-class':
                    valueType = 'array';
                    nextData = { ...el.data, arrayItemType: 'element', arrayItemSchema: [] };
                    break;
                case 'get-children': {
                    // Single / Child return-as -> element output(s); Children
                    // return-as -> one Array<element>. The array carries its
                    // element type so downstream For Each / consumers pick it up.
                    if (getChildrenOutputsArray(el.data)) {
                        valueType = 'array';
                        nextData = { ...el.data, arrayItemType: 'element', arrayItemSchema: [] };
                    } else {
                        valueType = 'element';
                    }
                    break;
                }
                case 'array':
                case 'array-push':
                case 'array-pop':
                case 'array-sort':
                case 'array-remove-index':
                case 'array-replace-index':
                case 'array-map':
                case 'array-filter':
                case 'array-collect':
                case 'array-merge':
                case 'array-unique': {
                    valueType = 'array';
                    if (el.type === 'array') {
                        const typeConn = nextConnections.find((connection) => connection.toId === el.id && connection.toInput === 'input0');
                        const candidateElement = typeConn ? elementMap.get(typeConn.fromId) : null;
                        const candidateArrayType = normalizeArrayItemType(candidateElement?.data?.arrayItemType);
                        const candidateItemType = candidateElement?.data?.arrayItemType !== undefined
                            ? candidateArrayType
                            : candidateElement?.valueType;
                        const candidateArraySchema = getArrayItemSchemaFromElement(candidateElement);
                        if (
                            candidateItemType === 'number' || candidateItemType === 'string'
                            || candidateItemType === 'boolean' || candidateItemType === 'color'
                            || candidateItemType === 'zip' || candidateItemType === 'element'
                        ) {
                            nextData = { ...el.data, arrayItemType: candidateItemType, arrayItemSchema: candidateArraySchema };
                        }
                    } else {
                        // Pass-through / transform array nodes: inherit the element
                        // type of the incoming array so it survives the chain
                        // (e.g. Get Children -> Filter -> For Each stays Array<element>).
                        const sourceConnection = nextConnections.find((connection) => connection.toId === el.id && connection.toInput === 'input0');
                        const sourceElement = sourceConnection ? elementMap.get(sourceConnection.fromId) : null;
                        const inheritedType = normalizeArrayItemType(
                            resolveSourceArrayItemType(sourceElement)
                            ?? sourceElement?.data?.arrayItemType
                            ?? sourceElement?.valueType
                        );
                        const sourceSchema = getArrayItemSchemaFromElement(sourceElement);
                        // Only rewrite data when the inherited element type actually
                        // changed, so just loading a graph never marks it dirty.
                        if (el.data?.arrayItemType !== inheritedType) {
                            nextData = { ...el.data, arrayItemType: inheritedType };
                        }
                        if (el.type === 'array-sort') {
                            const currentField = String(el.data?.arraySortField || '').trim();
                            const hasField = sourceSchema.some((field) => field.id === currentField || field.label === currentField);
                            if (sourceSchema.length > 0 && (!currentField || !hasField)) {
                                nextData = { ...(nextData || el.data), arraySortField: sourceSchema[0].id };
                            }
                        }
                    }
                    break;
                }
                case 'array-for-each': {
                    const sourceConnection = nextConnections.find((connection) => connection.toId === el.id && connection.toInput === 'input0');
                    const sourceElement = sourceConnection ? elementMap.get(sourceConnection.fromId) : null;
                    // Loop item type = the incoming array's element type. Preserves
                    // 'element' (and every other type) instead of clamping to 'number'.
                    // resolveSourceArrayItemType is order-independent, so a Get
                    // Children (Array<element>) source is seen even when it is
                    // processed after this node in the same pass.
                    const normalizedItemType = normalizeArrayItemType(
                        resolveSourceArrayItemType(sourceElement)
                        ?? sourceElement?.data?.arrayItemType
                        ?? el.data?.arrayItemType
                    );
                    valueType = normalizedItemType;
                    nextData = {
                        ...el.data,
                        arrayItemType: normalizedItemType,
                        arrayItemSchema: getArrayItemSchemaFromElement(sourceElement),
                    };
                    break;
                }
                case 'array-for-each-context': {
                    const sourceConnection = nextConnections.find((connection) => connection.toId === el.id && connection.toInput === 'input0');
                    const sourceElement = sourceConnection ? elementMap.get(sourceConnection.fromId) : null;
                    const normalizedItemType = normalizeArrayItemType(
                        resolveSourceArrayItemType(sourceElement)
                        ?? sourceElement?.data?.arrayItemType
                        ?? el.data?.arrayItemType
                    );
                    valueType = normalizedItemType;
                    nextData = {
                        ...el.data,
                        arrayItemType: normalizedItemType,
                        arrayItemSchema: getArrayItemSchemaFromElement(sourceElement),
                        arrayContextMode: (el.data?.arrayContextMode || 'current') as ArrayContextMode,
                        arrayContextBoundaryMode: el.data?.arrayContextBoundaryMode || 'empty',
                    };
                    break;
                }
                case 'image-from-link':
                case 'image-from-element':
                    valueType = 'string';
                    break;
                // New event nodes
                case 'event-hover':
                case 'event-scroll':
                case 'event-page-load':
                case 'event-timer':
                case 'event-custom':
                case 'array-event-aggregate':
                    valueType = 'event';
                    break;
                // New array nodes with non-array output
                case 'array-find':
                case 'array-reduce':
                    valueType = el.valueType || 'number';
                    break;
                case 'array-get-index': {
                    const arrayConnection = nextConnections.find((connection) => connection.toId === el.id && connection.toInput === 'input0');
                    const arraySource = arrayConnection ? elementMap.get(arrayConnection.fromId) : null;
                    valueType = getArrayItemTypeFromSource(arraySource);
                    break;
                }
                case 'array-first-event': {
                    // Infer type from Value input (input1)
                    const valueConnection = nextConnections.find((connection) => connection.toId === el.id && connection.toInput === 'input1');
                    const valueElement = valueConnection ? elementMap.get(valueConnection.fromId) : null;
                    if (valueElement) {
                        // Use the connected element's value type
                        valueType = valueElement.valueType || 'number';
                    } else {
                        valueType = el.valueType || 'number';
                    }
                    break;
                }
                case 'array-contains':
                    valueType = 'boolean';
                    break;
                case 'array-length':
                    valueType = 'number';
                    break;
                case 'api-request':
                case 'api-status':
                    valueType = 'zip';
                    break;
                case 'db-connect':
                    valueType = 'dbconn';
                    break;
                case 'db-table':
                case 'db-fields':
                case 'db-join':
                case 'db-filter':
                case 'db-sort':
                    valueType = 'query';
                    break;
                case 'db-select':
                    // Rows: Array<zip> whose item schema is the selected columns,
                    // so For Each / Unzip show real column names.
                    valueType = 'array';
                    nextData = {
                        ...el.data,
                        arrayItemType: 'zip',
                        arrayItemSchema: getDbSelectSchema(el.id, nextElements, nextConnections),
                    };
                    break;
                case 'db-insert':
                case 'db-update':
                case 'db-delete':
                    valueType = 'zip';
                    break;
                case 'api-field': {
                    const apiFieldType = el.data?.apiFieldType;
                    valueType = apiFieldType === 'string' || apiFieldType === 'boolean' || apiFieldType === 'color' || apiFieldType === 'case' || apiFieldType === 'zip' || apiFieldType === 'number'
                        ? apiFieldType
                        : 'string';
                    break;
                }
                case 'api-list-mapper': {
                    valueType = 'array';
                    const normalizedApiListItemType = el.data?.apiListItemType === 'number'
                        || el.data?.apiListItemType === 'string'
                        || el.data?.apiListItemType === 'boolean'
                        || el.data?.apiListItemType === 'color'
                        || el.data?.apiListItemType === 'zip'
                        || el.data?.apiListItemType === 'chart-data'
                        || el.data?.apiListItemType === 'case'
                        ? el.data.apiListItemType
                        : 'string';
                    const normalizedScalarType = normalizedApiListItemType === 'case'
                        ? 'zip'
                        : normalizedApiListItemType === 'chart-data'
                            ? 'zip'
                        : normalizedApiListItemType;
                    const mapperSchema = normalizedApiListItemType === 'zip'
                        ? getApiListMapperSchema(el)
                        : normalizedApiListItemType === 'chart-data'
                            ? getApiListMapperSchema(el)
                        : [
                            normalizeArraySchemaItem(
                                {
                                    id: String(el.data?.apiListValueField || 'value').trim() || 'value',
                                    label: String(el.data?.apiListValueField || 'value').trim() || 'value',
                                    type: normalizedScalarType,
                                    sourceNodeId: el.id,
                                    sourcePin: String(el.data?.apiListValueField || 'value').trim() || 'value',
                                },
                                0,
                                String(el.data?.apiListValueField || 'value').trim() || 'value'
                            ),
                        ];
                    nextData = {
                        ...el.data,
                        apiListItemType: normalizedApiListItemType,
                        arrayItemType: normalizedScalarType,
                        arrayItemSchema: mapperSchema,
                    };
                    break;
                }
                case 'action-event':
                case 'action-block':
                case 'action-if':
                case 'action-required':
                case 'action-min':
                case 'action-max':
                case 'action-length':
                case 'action-regex':
                case 'action-add-class':
                case 'action-remove-class':
                case 'action-toggle-class':
                    valueType = 'action';
                    break;
                case 'chart-data':
                    valueType = 'zip';
                    (() => {
                        const normalizedChartData = normalizeChartDataNodeData(el.data);
                        const currentChartData = {
                            chartDataTypeCarrier: !!el.data?.chartDataTypeCarrier,
                            chartDataLabel: String(el.data?.chartDataLabel ?? 'label'),
                            chartDataValueText: String(el.data?.chartDataValueText ?? el.data?.chartDataValue ?? '0'),
                            chartDataValue: Number.isFinite(Number(el.data?.chartDataValue ?? 0)) ? Number(el.data?.chartDataValue ?? 0) : 0,
                        };

                        const chartDataChanged =
                            currentChartData.chartDataTypeCarrier !== normalizedChartData.chartDataTypeCarrier
                            || currentChartData.chartDataLabel !== normalizedChartData.chartDataLabel
                            || currentChartData.chartDataValueText !== normalizedChartData.chartDataValueText
                            || currentChartData.chartDataValue !== normalizedChartData.chartDataValue;

                        if (chartDataChanged) {
                            nextData = {
                                ...el.data,
                                ...normalizedChartData,
                            };
                        }
                    })();
                    break;
                default:
                    valueType = el.valueType || 'number';
                    break;
            }

            // `arrayTypeCarrier` is a removed feature (the "Array type carrier"
            // toggle no longer exists). A legacy saved graph can still carry it,
            // and buildNodeExpression would then emit a bare `[5]` / `[true]`
            // literal that collides with the `[id]` formula-variable syntax and
            // gets substituted away. Always rebuild the node when the flag is
            // present so the `arrayTypeCarrier: undefined` strip below runs.
            if (el.valueType === valueType && !nextData && el.data?.arrayTypeCarrier === undefined) {
                return el;
            }
            return {
                ...el,
                valueType,
                data: {
                    ...el.data,
                    ...(nextData || {}),
                    arrayTypeCarrier: undefined,
                }
            };
        });
    };

    const showInfoNotice = (reason: string) => {
        if (floatingNoticeTimeoutRef.current) {
            window.clearTimeout(floatingNoticeTimeoutRef.current);
        }
        setFloatingNotice(reason);
        floatingNoticeTimeoutRef.current = window.setTimeout(() => {
            setFloatingNotice('');
            floatingNoticeTimeoutRef.current = null;
        }, 3500);
    };

    const cloneCanvasElements = (items: CanvasElement[]): CanvasElement[] => {
        let cloned: CanvasElement[];
        try {
            cloned = JSON.parse(JSON.stringify(Array.isArray(items) ? items : []));
        } catch {
            cloned = Array.isArray(items) ? [...items] : [];
        }
        // Structural sanitisation for corrupted / hand-edited saved graphs: a
        // node with no id (or non-object data, non-finite x/y) would crash the
        // canvas render and break elementMap / connection lookups. Repair rather
        // than drop, so no user work is silently lost.
        const sanitised = (Array.isArray(cloned) ? cloned : [])
            .filter((element): element is CanvasElement => Boolean(element) && typeof element === 'object')
            .map((element, index) => {
                // Deterministic id (no Math.random): cloneCanvasElements runs
                // twice inside areSnapshotsEquivalent, and a non-stable id there
                // would make two normalisations of the same graph compare unequal.
                const id = typeof element.id === 'string' && element.id.trim() !== ''
                    ? element.id
                    : `recovered-node-${index}`;
                const type = typeof element.type === 'string' && element.type.trim() !== ''
                    ? element.type
                    : 'number';
                return {
                    ...element,
                    id,
                    type: type as CanvasElement['type'],
                    name: typeof element.name === 'string' ? element.name : type,
                    x: Number.isFinite(Number(element.x)) ? Number(element.x) : 0,
                    y: Number.isFinite(Number(element.y)) ? Number(element.y) : 0,
                    // PHP turns an empty JSON object into [] whenever WordPress
                    // re-serializes block attributes (parse_blocks /
                    // serialize_blocks: block patterns, Block Hooks, REST
                    // round trips). Node settings are always an object.
                    data: element.data && typeof element.data === 'object' && !Array.isArray(element.data) ? element.data : {},
                };
            });
        // Legacy normalization: element-property -> single; get-children -> all/children
        // (the original "one array of all children"). Both are idempotent and a
        // no-op for every other node, so running them on every clone/save keeps
        // loaded, saved and equivalence-checked state consistent.
        return sanitised.map((element) =>
            migrateGetChildrenNodeData(migrateElementPropertyNodeData(element))
        );
    };

    const cloneConnections = (items: Connection[]): Connection[] => {
        let raw: Connection[];
        try {
            raw = JSON.parse(JSON.stringify(Array.isArray(items) ? items : []));
        } catch {
            raw = Array.isArray(items) ? [...items] : [];
        }
        // Drop connections that can't be resolved (no endpoints) and coerce the
        // pin fields to safe strings so `.replace(/^output/…)` etc. never throw
        // on malformed saved data.
        return (Array.isArray(raw) ? raw : [])
            .filter((connection): connection is Connection =>
                Boolean(connection) && typeof connection === 'object'
                && typeof connection.fromId === 'string' && connection.fromId !== ''
                && typeof connection.toId === 'string' && connection.toId !== '')
            .map((connection, index) => ({
                ...connection,
                id: typeof connection.id === 'string' && connection.id !== '' ? connection.id : `conn-recovered-${index}`,
                fromOutput: typeof connection.fromOutput === 'string' && connection.fromOutput !== '' ? connection.fromOutput : 'output0',
                toInput: typeof connection.toInput === 'string' && connection.toInput !== '' ? connection.toInput : 'input0',
            }));
    };

    // One-time migration: the Output node gained a leading "Element" target
    // input pin, so every pre-existing Output value connection (input0..N) must
    // shift to (input1..N+1). Marked per node via data.outputTargetElementPin so
    // it never runs twice. No-op in custom-node mode (Output pins are label
    // slots there, not element targets) and for every non-Output node.
    // One-time migration: Element Property / Get Children lost their own
    // manual/dropdown Element-ID controls (the Element pin is the only source
    // now). A node that relied on such an ID (nothing wired to its Element
    // pin) gets an Element Reference with the SAME id settings, wired to that
    // pin -- identical resolution (__nodeGetElement(id)), so the graph keeps
    // working. The legacy fields are then dropped. Also renames "CSS Text"
    // nodes to the new "CSS Custom" label.
    const migrateLegacyElementIdControls = (
        els: CanvasElement[],
        conns: Connection[]
    ): { elements: CanvasElement[]; connections: Connection[] } => {
        const takenIds = new Set(els.map((el) => el.id));
        const uniqueId = (base: string) => {
            let candidate = base;
            let n = 2;
            while (takenIds.has(candidate)) candidate = `${base}-${n++}`;
            takenIds.add(candidate);
            return candidate;
        };
        const added: CanvasElement[] = [];
        const addedConns: Connection[] = [];
        let changed = false;
        const nextEls = els.map((el) => {
            if (el.type === 'css-text' && el.name === 'CSS Text') {
                changed = true;
                return { ...el, name: 'CSS Custom' };
            }
            if (el.type !== 'element-property' && el.type !== 'get-children') return el;
            const data = el.data || {};
            if (!('selectedElement' in data) && !('customElementId' in data) && !('elementUseManualId' in data)) return el;
            const { selectedElement, customElementId, elementUseManualId, ...rest } = data;
            changed = true;
            const legacyId = String(elementUseManualId ? (customElementId || '') : (selectedElement || '')).trim();
            const pinWired = conns.some((c) => c.toId === el.id && c.toInput === 'input0');
            if (legacyId && !pinWired) {
                const refId = uniqueId(`${el.id}-element`);
                added.push({
                    id: refId,
                    name: 'Element Reference',
                    type: 'element-ref',
                    x: el.x - 260,
                    y: el.y,
                    valueType: 'element',
                    data: {
                        elementUseManualId: !!elementUseManualId,
                        customElementId: String(customElementId || ''),
                        selectedElement: String(selectedElement || ''),
                    },
                } as CanvasElement);
                addedConns.push({ id: uniqueId(`${refId}-wire`), fromId: refId, fromOutput: 'output0', toId: el.id, toInput: 'input0' } as Connection);
            }
            return { ...el, data: rest };
        });
        if (!changed) return { elements: els, connections: conns };
        return { elements: [...nextEls, ...added], connections: [...conns, ...addedConns] };
    };

    const migrateOutputTargetElementPin = (
        els: CanvasElement[],
        conns: Connection[]
    ): { elements: CanvasElement[]; connections: Connection[] } => {
        ({ elements: els, connections: conns } = migrateLegacyElementIdControls(els, conns));
        if (customNodeMode) return { elements: els, connections: conns };
        const shiftNodeIds = new Set<string>();
        const nextEls = els.map((el) => {
            if (el.type !== 'output' || el.data?.outputTargetElementPin === true) return el;
            shiftNodeIds.add(el.id);
            return { ...el, data: { ...el.data, outputTargetElementPin: true } };
        });
        const shiftedConns = shiftNodeIds.size === 0 ? conns : conns.map((connection) => {
            if (!shiftNodeIds.has(connection.toId)) return connection;
            const match = /^input(\d+)$/i.exec(String(connection.toInput || ''));
            if (!match) return connection;
            return { ...connection, toInput: `input${Number(match[1]) + 1}` };
        });

        // Legacy Background/Color/Disabled/CSS Output pins were removed
        // (that functionality now lives entirely in the Action System);
        // Value (input1) was kept -- it's the primary mechanism the whole
        // product uses for the common "compute a value, display it" case.
        // By this point every output-type node's connections are normalized
        // to input0=Element, input1=Value, input2..5=the 4 retired pins
        // (the shift above already ran, or had already run in a prior
        // save). getInputCount('output') no longer reports pins 2-5 at all
        // in non-custom-node mode, so a stale connection there would never
        // be compiled (silently inert) but would also never be cleaned up
        // -- pin-position math has no bounds check against the live input
        // count, so it would render as a dangling wire pointing below the
        // now shorter card. Prune those connections outright, the same way
        // DYNAMIC_OUTPUT_NODE_TYPES connections are pruned when an output
        // pin disappears (pruneStaleDynamicOutputConnections) -- this is
        // the target-side equivalent for the one node type whose INPUT pin
        // count shrank instead.
        const outputNodeIds = new Set(els.filter((el) => el.type === 'output').map((el) => el.id));
        let didPrune = false;
        const nextConns = outputNodeIds.size === 0 ? shiftedConns : shiftedConns.filter((connection) => {
            if (!outputNodeIds.has(connection.toId)) return true;
            const match = /^input(\d+)$/i.exec(String(connection.toInput || ''));
            if (!match) return true;
            const keep = Number(match[1]) <= 1; // keep the Element pin (0) and Value (1)
            if (!keep) didPrune = true;
            return keep;
        });

        if (shiftNodeIds.size === 0 && !didPrune) return { elements: nextEls, connections: conns };
        return { elements: nextEls, connections: nextConns };
    };

    const normalizeSnapshotState = (snapshot: Partial<SavedState> | null | undefined): SavedState | null => {
        if (!snapshot || typeof snapshot !== 'object') {
            return null;
        }

        const migrated = migrateOutputTargetElementPin(
            cloneCanvasElements(Array.isArray(snapshot.elements) ? snapshot.elements : []),
            cloneConnections(Array.isArray(snapshot.connections) ? snapshot.connections : [])
        );
        return {
            elements: migrated.elements,
            connections: migrated.connections,
            formula: typeof snapshot.formula === 'string' ? snapshot.formula : '',
            customNodeUi: snapshot.customNodeUi ? normalizeCustomNodeUiState(snapshot.customNodeUi) : null,
            groups: Array.isArray(snapshot.groups) ? snapshot.groups : [],
            updatedAt: Number.isFinite(Number(snapshot.updatedAt)) ? Number(snapshot.updatedAt) : Date.now(),
        };
    };

    // Pre-v2 per-editor save slot. Only the template / custom-node editors
    // (persistence disabled) still read it, exactly as before.
    const readStoredSnapshot = (storageKey: string): SavedState | null => {
        if (typeof window === 'undefined' || !window.localStorage) {
            return null;
        }

        try {
            const raw = window.localStorage.getItem(storageKey);
            if (!raw) {
                return null;
            }
            return normalizeSnapshotState(JSON.parse(raw));
        } catch {
            return null;
        }
    };

    // ── Persistence: MAIN / WORK / RECOVERY / HISTORY / BACKUPS ─────────────
    // The rules (and their tests) live in graphEditor/graphStore.ts and
    // tests/graph_store_smoke.js; this block wires them to editor state.
    //
    //   user edit -> WORK (in memory) -> undo/redo
    //                  | next tick (structural) / <= 400 ms (typing) + on close / page hide
    //                  v
    //             WORK record (localStorage, revisioned, compare-and-swap)
    //   Save Graph: WORK -> validate -> compile -> checkpoint MAIN -> host
    //             commits MAIN + HISTORY atomically -> WORK rebased on MAIN
    //   crash / failed WORK write -> RECOVERY snapshot (per session), offered
    //             back only when its content differs from WORK and MAIN.
    const graphStorage = React.useMemo<GraphStorage>(() => {
        let storage: StorageLike | null = null;
        try {
            storage = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
        } catch {
            storage = null; // storage blocked (privacy settings, sandboxed frame)
        }
        return createGraphStorage(storage, editorId);
    }, [editorId]);

    // Decisions are logged with hashes / revisions / reasons -- never graph
    // content -- to window.__nodelogicPersistenceLog (last 300), so "why was a
    // recovery offered?" can always be answered.
    const persistLog = React.useMemo(() => createPersistenceLog(editorId, (entry) => {
        if (typeof window === 'undefined') return;
        const host = window as typeof window & { __nodelogicPersistenceLog?: unknown[] };
        if (!Array.isArray(host.__nodelogicPersistenceLog)) host.__nodelogicPersistenceLog = [];
        const buffer = host.__nodelogicPersistenceLog;
        buffer.push(entry);
        if (buffer.length > 300) buffer.splice(0, buffer.length - 300);
        // The console only hears about problems; routine events stay in the buffer.
        if (/failed|conflict|detected|quarantin/.test(entry.event)) {
            console.info('[NodeLogic persistence]', entry.event, entry.details || {});
        }
    }), [editorId]);

    const sessionIdRef = useRef(`s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
    const mainContentRef = useRef<GraphContent>({ elements: [], connections: [], customNodeUi: null });
    const mainMetaRef = useRef<MainMeta>({ formatVersion: 1, revision: 0, publishedAt: 0 });
    const mainHashRef = useRef('');
    const historyEntriesRef = useRef<MainHistoryEntry[]>([]);
    // Canonical WORK at the last clean point (load / publish). WORK equal to
    // it = no unpublished changes.
    const baselineCanonicalRef = useRef('');
    const lastPersistedCanonicalRef = useRef<string | null>(null);
    const lastRecoveryCanonicalRef = useRef<string | null>(null);
    const workCoordinatorRef = useRef<WorkSaveCoordinator | null>(null);
    const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const persistDueRef = useRef(0);
    // WORK writes wait until startup has decided what WORK is (and while the
    // user resolves a startup conflict).
    const persistenceReadyRef = useRef(false);
    const recoverySeqRef = useRef(0);
    const ownRecoveryWrittenRef = useRef(false);
    // snapshotId -> every storage key holding that snapshot (a pre-v2 draft
    // can exist twice with identical content).
    const recoveryKeysRef = useRef<Map<string, string[]>>(new Map());
    const unsavedChangesRef = useRef(false);
    const workStatusRef = useRef<'clean' | 'dirty' | 'error' | 'conflict'>('clean');
    const importFileInputRef = useRef<HTMLInputElement | null>(null);
    const PERSIST_INTERVAL_MS = 400;

    const makeLocalId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    const currentWorkContent = (): GraphContent => ({
        elements: elementsRef.current as unknown as GraphContent['elements'],
        connections: connectionsRef.current as unknown as GraphContent['connections'],
        customNodeUi: customNodeUiRef.current ?? null,
        groups: groupsRef.current,
    });

    const updateGroups = (next: GraphGroupLike[] | ((prev: GraphGroupLike[]) => GraphGroupLike[])) => {
        const resolved = typeof next === 'function' ? next(groupsRef.current) : next;
        groupsRef.current = resolved;
        setGroupsState(resolved);
        schedulePersistRef.current('user', 'soon');
    };

    const setCustomNodeUiValue = (next: CustomNodeUiState | null) => {
        customNodeUiRef.current = next;
        setCustomNodeUi(next);
    };

    const setDirtyState = (dirty: boolean) => {
        if (unsavedChangesRef.current === dirty) return;
        unsavedChangesRef.current = dirty;
        setUnsavedChanges(dirty);
        if (dirty) setCompileStatus('new');
        onUnsavedChangeRef.current?.(dirty);
    };

    const updateWorkStatus = (state: 'clean' | 'dirty' | 'error' | 'conflict', message = '', savedAt?: number) => {
        workStatusRef.current = state;
        setWorkStatus((prev) => ({ state, message, savedAt: savedAt ?? prev.savedAt }));
    };

    const refreshBackups = () => setBackupEntries(graphStorage.readBackups());

    const backupContent = (graph: GraphContent, reason: string, label: string): boolean => {
        const result = graphStorage.pushBackup({ id: makeLocalId(), reason, label, createdAt: Date.now(), graph });
        persistLog(result.ok ? 'backup-created' : 'backup-failed', { reason, contentHash: semanticHash(graph), error: result.error });
        return result.ok;
    };

    // Editor-side normal form of stored / imported content: the same
    // migrations every loaded graph goes through (idempotent).
    const normalizeGraphContent = (content: GraphContent): GraphContent => pickGraphContent(normalizeSnapshotState({
        elements: content.elements as unknown as CanvasElement[],
        connections: content.connections as unknown as Connection[],
        formula: '',
        customNodeUi: (content.customNodeUi as CustomNodeUiState | null) ?? null,
        groups: Array.isArray(content.groups) ? content.groups : [],
    }));

    // Emergency snapshot of the in-memory graph (page hide / crash / a WORK
    // write that failed or was refused).
    const writeRecoverySnapshot = (reason: string): boolean => {
        if (!persistenceEnabled || !graphStorage.available) return false;
        const known = workCoordinatorRef.current?.known;
        recoverySeqRef.current += 1;
        const content = currentWorkContent();
        const record = buildStoredRecord({
            kind: 'nodelogic-recovery',
            editorId,
            snapshotId: `${sessionIdRef.current}-r${recoverySeqRef.current}`,
            sessionId: sessionIdRef.current,
            revision: recoverySeqRef.current,
            afterWorkRevision: known && known.sessionId === sessionIdRef.current ? known.revision : -1,
            createdAt: Date.now(),
            baseMainHash: mainHashRef.current,
            reason,
            appVersion: PERSISTENCE_APP_VERSION,
            graph: content,
        });
        const result = graphStorage.writeRecovery(record);
        if (result.ok) {
            ownRecoveryWrittenRef.current = true;
            lastRecoveryCanonicalRef.current = canonicalGraphString(content);
        }
        persistLog(result.ok ? 'recovery-created' : 'recovery-write-failed', {
            reason,
            snapshotId: record.snapshotId,
            contentHash: record.contentHash,
            afterWorkRevision: record.afterWorkRevision,
            error: result.error,
        });
        return result.ok;
    };

    // Called only after WORK verifiably holds the latest state.
    const clearOwnRecoverySnapshot = (why: string) => {
        if (!ownRecoveryWrittenRef.current) return;
        const result = graphStorage.remove(graphStorage.keys.recovery(sessionIdRef.current));
        if (result.ok) {
            ownRecoveryWrittenRef.current = false;
            lastRecoveryCanonicalRef.current = null;
        }
        persistLog(result.ok ? 'recovery-superseded' : 'recovery-cleanup-failed', { why, error: result.error });
    };

    /**
     * Store WORK now (localStorage is synchronous). Returns true when the
     * in-memory graph is safely stored afterwards. A graph the user has not
     * touched is never written: derived bookkeeping on a clean graph only
     * moves the clean baseline.
     */
    const persistWorkNow = (trigger: string): boolean => {
        if (persistTimerRef.current) {
            clearTimeout(persistTimerRef.current);
            persistTimerRef.current = null;
        }
        if (!persistenceEnabled || !persistenceReadyRef.current) return false;
        const content = currentWorkContent();
        const canonical = canonicalGraphString(content);
        if (!userTouchedRef.current) {
            baselineCanonicalRef.current = canonical;
            setDirtyState(false);
            return true;
        }
        const dirty = canonical !== baselineCanonicalRef.current;
        setDirtyState(dirty);
        if (canonical === lastPersistedCanonicalRef.current) {
            if (workStatusRef.current !== 'conflict' && workStatusRef.current !== 'error') updateWorkStatus(dirty ? 'dirty' : 'clean');
            return true;
        }
        const coordinator = workCoordinatorRef.current;
        if (!coordinator || !graphStorage.available) {
            updateWorkStatus('error', 'This browser does not allow storing a working copy: your changes exist only while the editor is open. Use Save Graph to keep them.');
            persistLog('work-save-failed', { trigger, error: 'storage unavailable' });
            return false;
        }
        const outcome = coordinator.save((revision) => buildStoredRecord({
            kind: 'nodelogic-work',
            editorId,
            snapshotId: `${sessionIdRef.current}-w${revision}`,
            sessionId: sessionIdRef.current,
            revision,
            afterWorkRevision: -1,
            createdAt: Date.now(),
            baseMainHash: mainHashRef.current,
            reason: trigger,
            appVersion: PERSISTENCE_APP_VERSION,
            graph: content,
        }));
        if (outcome instanceof Promise) {
            // The localStorage adapter is synchronous; never expected here.
            persistLog('work-save-failed', { trigger, error: 'unexpected asynchronous storage' });
            return false;
        }
        if (outcome.status === 'committed') {
            lastPersistedCanonicalRef.current = canonical;
            if (workStatusRef.current !== 'conflict') updateWorkStatus(dirty ? 'dirty' : 'clean', '', Date.now());
            clearOwnRecoverySnapshot(`work r${outcome.revision} stored`);
            persistLog('work-saved', { trigger, revision: outcome.revision, contentHash: semanticHash(content), dirty });
            return true;
        }
        if (outcome.status === 'superseded') {
            persistLog('work-save-superseded', { trigger, revision: outcome.revision });
            return true;
        }
        if (outcome.status === 'conflict') {
            persistLog('work-save-conflict', { trigger, revision: outcome.revision, storedBy: outcome.stored?.sessionId, storedRevision: outcome.stored?.revision });
            if (lastRecoveryCanonicalRef.current !== canonical) writeRecoverySnapshot('work-conflict');
            updateWorkStatus('conflict', 'This graph’s working copy was changed in another tab or window. Your latest changes are kept separately in this browser - nothing was overwritten.');
            return false;
        }
        persistLog('work-save-failed', { trigger, revision: outcome.revision, error: outcome.error });
        if (lastRecoveryCanonicalRef.current !== canonical) writeRecoverySnapshot('work-save-failed');
        updateWorkStatus('error', `Could not store the working copy in this browser (${outcome.error}). Use Save Graph to keep your changes.`);
        return false;
    };

    // Structural edits (add / delete / move / wire / undo) are stored on the
    // next tick; other changes within PERSIST_INTERVAL_MS. A pending earlier
    // save is never pushed out by a later change, so continuous typing is
    // stored at least every 400 ms and a hard crash can lose at most that.
    const schedulePersist = (origin: 'user' | 'system', pace: 'soon' | 'debounced' = 'debounced') => {
        if (!persistenceEnabled || !persistenceReadyRef.current) return;
        // Immediate feedback; persistWorkNow reconciles it with the content.
        if (origin === 'user') setDirtyState(true);
        const delay = pace === 'soon' ? 0 : PERSIST_INTERVAL_MS;
        const due = Date.now() + delay;
        if (persistTimerRef.current) {
            if (persistDueRef.current <= due) return; // an earlier save covers this change
            clearTimeout(persistTimerRef.current);
        }
        persistDueRef.current = due;
        persistTimerRef.current = setTimeout(() => {
            persistTimerRef.current = null;
            persistWorkNow('autosave');
        }, delay);
    };
    schedulePersistRef.current = schedulePersist;

    // Load a graph into the editor as WORK content (no undo step, no "user
    // change": callers decide what the load means).
    const loadWorkingGraph = (content: GraphContent) => {
        const normalized = normalizeGraphContent(content);
        const nextConnections = normalized.connections as unknown as Connection[];
        const loadedElements = normalized.elements as unknown as CanvasElement[];
        const nextElements = updateElementValueTypes(
            loadedElements.length > 0 ? loadedElements : (shouldRenderMainBlock ? [createDefaultMainBlock()] : []),
            nextConnections
        );
        setConnectionsSystem(nextConnections);
        setElementsSystem(nextElements);
        setCustomNodeUiValue(normalized.customNodeUi ? normalizeCustomNodeUiState(normalized.customNodeUi) : null);
        const loadedGroups = Array.isArray(normalized.groups) ? normalized.groups : [];
        groupsRef.current = loadedGroups;
        setGroupsState(loadedGroups);
        setSelected((current) => (
            current && nextElements.some((element) => element.id === current)
                ? current
                : (shouldRenderMainBlock
                    ? 'main-block'
                    : (nextElements.find((element) => element.id !== 'main-block')?.id || null))
        ));
    };

    /**
     * Replace WORK with another graph (restore a version / backup / recovery,
     * import, template, discard). The user has already confirmed. MAIN is
     * never touched: it changes only through Save Graph.
     */
    const replaceWorkingGraph = (content: GraphContent, reason: ReplaceWorkReason, label: string) => {
        const before = currentWorkContent();
        // CHECKPOINT: the working copy being replaced survives as a local
        // backup (reload-proof) and as one undo step (this session).
        const backedUp = backupContent(before, `before-${reason}`, `Working copy before ${label}`);
        undoTxRef.current = null;
        pushUndoCheckpoint({ elements: elementsRef.current, connections: connectionsRef.current });
        loadWorkingGraph(content);
        userTouchedRef.current = true;
        persistenceReadyRef.current = true;
        const stored = persistWorkNow(`replace:${reason}`);
        persistLog('work-replaced', { reason, from: semanticHash(before), to: semanticHash(content), backedUp, stored });
        refreshBackups();
        return stored;
    };

    const createElementFromTreeItem = (item: TreeItem, x: number, y: number): CanvasElement => ({
        id: `node-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: item.name,
        type: item.type as CanvasElement['type'],
        x,
        y,
        data: (() => {
            const baseData = getDefaultNodeDataForTreeItem(item.type);
            if (!item.customNodeId) {
                return {
                    ...baseData,
                };
            }

            const customNodeRecord = getCustomNodeRecordById(item.customNodeId);
            const customNodeUi = normalizeCustomNodeUiState(customNodeRecord?.state?.customNodeUi || customNodeRecord?.customNodeUi || null);
            const customInputSchema = Array.isArray(customNodeRecord?.inputSchema)
                ? customNodeRecord.inputSchema
                    .map((entry: any, index: number) => normalizeArraySchemaItem(entry, index, String(entry?.label || entry?.id || `Input ${index + 1}`)))
                    .filter(Boolean)
                : [];
            const customTemplateFormula = String(customNodeRecord?.state?.mainFormula || customNodeRecord?.state?.formula || '').trim();
            const customOutputSchema = Array.isArray(customNodeRecord?.outputSchema) && customNodeRecord.outputSchema.length > 0
                ? customNodeRecord.outputSchema
                    .map((entry: any, index: number) => normalizeArraySchemaItem(entry, index, String(entry?.label || entry?.id || `Output ${index + 1}`)))
                    .filter(Boolean)
                : detectElementOutputsFromCustomUi(customNodeUi).map((entry, index) => ({
                    id: String(entry?.name || '').trim() || `output-${index + 1}`,
                    label: String(entry?.name || '').trim() || `Output ${index + 1}`,
                    type: entry?.type || 'string',
                    sourceNodeId: item.customNodeId,
                }));

            return {
                ...baseData,
                customNodeId: item.customNodeId,
                customNodeName: item.name,
                customInputSchema,
                customOutputSchema,
                customTemplateFormula,
                zipOutput: Boolean(customNodeRecord?.state?.zipOutput),
            };
        })(),
        connections: []
    });

    const finishSidebarDrag = (clientX: number, clientY: number) => {
        const drag = sidebarDragRef.current;
        const item = draggedItemRef.current;
        const canvasEl = canvasRef.current;

        if (!drag || !item || !canvasEl) {
            setIsDraggingFromSidebar(false);
            isDraggingFromSidebarRef.current = false;
            setDraggedItem(null);
            draggedItemRef.current = null;
            setDragPreview(null);
            sidebarDragRef.current = null;
            return;
        }

        const movedDistance = Math.hypot(clientX - drag.startX, clientY - drag.startY);
        const movedEnough = movedDistance >= 5;
        const rect = canvasEl.getBoundingClientRect();
        const insideCanvas =
            clientX >= rect.left &&
            clientX <= rect.right &&
            clientY >= rect.top &&
            clientY <= rect.bottom;

        if (movedEnough && insideCanvas) {
            const dropX = (clientX - rect.left - offsetXRef.current) / zoomRef.current;
            const dropY = (clientY - rect.top - offsetYRef.current) / zoomRef.current;
            const nextElement = createElementFromTreeItem(
                item,
                Math.round(dropX - 90),
                Math.round(dropY - 30)
            );
            setElements((prev) => updateElementValueTypes([...prev, nextElement], connectionsRef.current));
            setSelected(nextElement.id);
        }

        setIsDraggingFromSidebar(false);
        isDraggingFromSidebarRef.current = false;
        setDraggedItem(null);
        draggedItemRef.current = null;
        setDragPreview(null);
        sidebarDragRef.current = null;
    };

    const fetchJson = React.useCallback(async (path: string) => {
        const win = typeof window !== 'undefined'
            ? window as typeof window & {
                wp?: { apiFetch?: (args: { path: string; method?: string; data?: unknown }) => Promise<unknown> };
                wpApiSettings?: { nonce?: string };
            }
            : undefined;

        if (win?.wp?.apiFetch) {
            return win.wp.apiFetch({ path });
        }

        const response = await fetch(`/wp-json${path}`, {
            method: 'GET',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                ...(win?.wpApiSettings?.nonce ? { 'X-WP-Nonce': win.wpApiSettings.nonce } : {}),
            },
        });

        if (!response.ok) {
            throw new Error(`Request failed (${response.status})`);
        }

        return response.json();
    }, []);

    const refreshTemplates = React.useCallback(async () => {
        if (!templateToolsEnabled) {
            setTemplates([]);
            setSelectedTemplateId('');
            return;
        }

        try {
            const response = await fetchJson(`/calcgraph/v1/templates?_t=${Date.now()}`);
            const rawItems = Array.isArray(response)
                ? response
                : Array.isArray((response as { items?: unknown }).items)
                    ? (response as { items?: unknown[] }).items || []
                    : [];

            const nextTemplates = rawItems
                .map((item) => {
                    if (!item || typeof item !== 'object') {
                        return null;
                    }

                    const record = item as Record<string, unknown>;
                    const id = typeof record.id === 'string' ? record.id.trim() : '';
                    const name = typeof record.name === 'string' ? record.name.trim() : '';
                    const state = normalizeSnapshot(record.state);
                    const updatedAt = Number.isFinite(Number(record.updatedAt)) ? Number(record.updatedAt) : 0;

                    if (!id || !name) {
                        return null;
                    }

                    return {
                        id,
                        name,
                        state,
                        updatedAt,
                    };
                })
                .filter((item): item is GraphTemplateItem => Boolean(item));

            setTemplates(nextTemplates);
            setSelectedTemplateId((prev) => prev || nextTemplates[0]?.id || '');
            setTemplateInfo('');
        } catch {
            setTemplates([]);
            setTemplateInfo('Unable to load templates.');
        }
    }, [fetchJson, templateToolsEnabled]);

    // Templates replace the WORKING copy (confirmed, checkpointed, undoable);
    // they never write the page graph directly.
    const handleImportTemplate = () => {
        const template = templates.find((item) => item.id === selectedTemplateId);
        const state = normalizeSnapshot(template?.state);
        if (!template || !state) {
            setTemplateInfo('Select a valid template.');
            return;
        }
        const validation = validateGraphContent(state, { strict: true });
        if (!validation.ok || !validation.content) {
            persistLog('import-validation-failed', { source: 'template', errors: validation.errors });
            setTemplateInfo(`This template is damaged: ${validation.errors[0] || 'invalid graph'}`);
            return;
        }
        let content: GraphContent;
        try {
            content = normalizeGraphContent(validation.content);
        } catch (error) {
            setTemplateInfo(`This template could not be converted: ${(error as Error)?.message || String(error)}`);
            return;
        }
        setPersistenceDialog({
            kind: 'confirm-replace',
            title: `Use template “${template.name}”?`,
            reason: 'template',
            label: `template "${template.name}"`,
            content,
            notes: [
                ...validation.warnings,
                'The template becomes your working copy.',
                'The page keeps its current graph until you click Save Graph.',
            ],
            confirmLabel: 'Use template',
            onDone: () => setTemplateInfo('Template loaded into the working copy.'),
        });
    };

    // Template / custom-node editors: host-managed state, loaded as before
    // (no WORK / recovery / history).
    const initializeHostManagedState = () => {
        const normalizedInitial = normalizeSnapshotState(initialState);
        const savedFromStorage = readStoredSnapshot(SAVE_KEY);
        const autosaveFromStorage = readStoredSnapshot(AUTOSAVE_KEY);
        const activeSnapshot = forceInitialState
            ? (normalizedInitial || savedFromStorage || autosaveFromStorage)
            : (savedFromStorage || normalizedInitial || autosaveFromStorage);
        loadWorkingGraph(pickGraphContent(activeSnapshot));
        setFormula(typeof activeSnapshot?.formula === 'string' ? activeSnapshot.formula : '');
        setDirtyState(false);
    };

    /**
     * Startup: LOAD MAIN + WORK + RECOVERY -> VALIDATE -> NORMALIZE ->
     * COMPARE -> decide. Read-only until the user decides: nothing here
     * replaces WORK, touches MAIN or deletes a snapshot that may hold data.
     */
    const initializePersistentState = () => {
        // 1. MAIN (the host's graphState) + its history -- read-only.
        const mainState = normalizeSnapshotState(initialState);
        const mainContent = pickGraphContent(mainState);
        mainContentRef.current = mainContent;
        mainMetaRef.current = readMainMeta(initialState);
        mainHashRef.current = semanticHash(mainContent);
        const history = normalizeHistory(initialHistory);
        historyEntriesRef.current = history.entries;
        setHistoryEntries(history.entries);
        setMainInfo({ revision: mainMetaRef.current.revision, publishedAt: mainMetaRef.current.publishedAt });
        setFormula(typeof mainState?.formula === 'string' ? mainState.formula : '');
        if (history.dropped) persistLog('history-entries-ignored', { dropped: history.dropped });

        // 2. WORK (this browser). Anything unusable is moved aside verbatim,
        //    never overwritten and never loaded.
        let parsedWork = graphStorage.readWork();
        let workRecord: StoredGraphRecord | null = null;
        if (parsedWork.status === 'ok' && parsedWork.record) {
            try {
                workRecord = { ...parsedWork.record, graph: normalizeGraphContent(parsedWork.record.graph) };
            } catch (error) {
                parsedWork = { status: 'corrupt', reason: `migration failed: ${(error as Error)?.message || String(error)}`, record: null };
            }
        }
        if (parsedWork.status !== 'ok' && parsedWork.status !== 'missing') {
            const quarantine = graphStorage.quarantineWork(Date.now());
            persistLog('work-quarantined', { status: parsedWork.status, reason: parsedWork.reason, ok: quarantine.ok, key: quarantine.quarantineKey, error: quarantine.error });
            if (quarantine.ok) showInfoNotice('A damaged working copy was set aside (not deleted); the graph saved on the page was loaded.');
        }
        workCoordinatorRef.current = createWorkSaveCoordinator({
            adapter: graphStorage.adapter,
            sessionId: sessionIdRef.current,
            known: graphStorage.readWorkStamp(),
        });

        // 3. Which state opens? (graphStore.decideStartup)
        const decision = decideStartup({ main: mainContent, work: workRecord });
        persistLog('startup-decided', {
            source: decision.source,
            reason: decision.reason,
            mainHash: mainHashRef.current,
            mainRevision: mainMetaRef.current.revision,
            workRevision: workRecord?.revision,
            workSession: workRecord?.sessionId,
            workBase: workRecord?.baseMainHash,
            workHash: workRecord?.contentHash,
        });
        baselineCanonicalRef.current = canonicalGraphString(mainContent);
        if (decision.source === 'work' && workRecord) {
            loadWorkingGraph(workRecord.graph);
            lastPersistedCanonicalRef.current = canonicalGraphString(workRecord.graph);
            userTouchedRef.current = true;
            persistenceReadyRef.current = true;
            setDirtyState(true);
            updateWorkStatus('dirty', `Unpublished changes reopened from your working copy (stored ${formatTimestamp(workRecord.createdAt)}).`, workRecord.createdAt);
        } else {
            loadWorkingGraph(mainContent);
            lastPersistedCanonicalRef.current = workRecord ? canonicalGraphString(workRecord.graph) : null;
            userTouchedRef.current = false;
            persistenceReadyRef.current = decision.source !== 'conflict';
            setDirtyState(false);
            updateWorkStatus('clean');
            if (decision.source === 'conflict' && workRecord) {
                setStartupConflict({ decision, work: workRecord, diff: diffGraphs(mainContent, workRecord.graph) });
            }
        }

        // 4. RECOVERY: other sessions' snapshots + pre-v2 drafts, judged by
        //    content (graphStore.evaluateRecoveryCandidates), never by age.
        const keysBySnapshot = new Map<string, string[]>();
        const candidates = [
            ...graphStorage.listRecoveries().map((candidate) => {
                if (candidate.parsed.status !== 'ok' || !candidate.parsed.record) return candidate;
                try {
                    return { ...candidate, parsed: { ...candidate.parsed, record: { ...candidate.parsed.record, graph: normalizeGraphContent(candidate.parsed.record.graph) } } };
                } catch (error) {
                    return { ...candidate, parsed: { status: 'corrupt' as const, reason: `migration failed: ${(error as Error)?.message || String(error)}`, record: null } };
                }
            }),
            ...graphStorage.readLegacyDrafts().map(({ key, raw }) => legacyDraftCandidate(key, raw, editorId, normalizeGraphContent)),
        ].filter((candidate) => {
            const snapshotId = candidate.parsed.record?.snapshotId;
            if (!snapshotId) return true;
            const keys = keysBySnapshot.get(snapshotId);
            keysBySnapshot.set(snapshotId, keys ? [...keys, candidate.key] : [candidate.key]);
            return !keys; // identical legacy copies are judged once
        });
        recoveryKeysRef.current = keysBySnapshot;
        const evaluation = evaluateRecoveryCandidates({
            currentSessionId: sessionIdRef.current,
            main: mainContent,
            work: { content: workRecord ? workRecord.graph : mainContent, record: workRecord },
            candidates,
            dismissed: graphStorage.readDismissed(),
        });
        evaluation.decisions.forEach((item) => persistLog(item.decision === 'prompt' ? 'recovery-detected' : 'recovery-compared', {
            key: item.key,
            decision: item.decision,
            reason: item.reason,
            snapshotId: item.record?.snapshotId,
            createdAt: item.record?.createdAt,
            legacy: item.legacy,
            ...(item.diffVsWork ? { vsWork: summarizeDiff(item.diffVsWork) } : {}),
            ...(item.diffVsMain ? { vsMain: summarizeDiff(item.diffVsMain) } : {}),
        }));
        // Housekeeping AFTER the read-only evaluation, and only for snapshots
        // whose content is provably held elsewhere (the verified stored WORK)
        // or was dismissed earlier. Anything not identical to the stored WORK
        // is copied into the local backups before its key is removed.
        evaluation.decisions.forEach((item) => {
            if (!item.cleanup || !item.record) return;
            const heldByStoredWork = item.decision === 'equal-to-work' && workRecord !== null;
            if (!heldByStoredWork && !backupContent(item.record.graph, `snapshot-${item.decision}`, `Snapshot from ${formatTimestamp(item.record.createdAt)} (${item.reason})`)) return;
            removeSnapshotKeys(item, `cleanup:${item.decision}`);
        });
        setRecoveryQueue(evaluation.prompts);
        refreshBackups();
    };

    const removeSnapshotKeys = (item: RecoveryDecision, why: string) => {
        const keys = (item.record && recoveryKeysRef.current.get(item.record.snapshotId)) || [item.key];
        keys.forEach((key) => {
            const result = graphStorage.remove(key);
            persistLog(result.ok ? 'recovery-removed' : 'recovery-cleanup-failed', { key, why, error: result.error });
        });
    };

    useEffect(() => {
        if (hasInitializedRef.current) {
            return;
        }
        hasInitializedRef.current = true;
        if (persistenceEnabled) {
            initializePersistentState();
        } else {
            initializeHostManagedState();
        }
        setIsStateLoaded(true);
        isStateLoadedRef.current = true;
        // Runs once per mount: later prop changes (the host re-rendering with
        // the graph it just received from Save Graph) must not reload WORK.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Never lose the last edits: flush WORK when the editor closes, the tab is
    // hidden or the page unloads. Crash-safe order: emergency snapshot first,
    // then WORK; the snapshot is removed only once WORK verifiably holds the
    // same state (a kill between the two leaves a snapshot equal to WORK,
    // which is never offered back).
    const flushPersistenceRef = useRef<(trigger: string) => void>(() => {});
    flushPersistenceRef.current = (trigger: string) => {
        if (!persistenceEnabled || !persistenceReadyRef.current || !userTouchedRef.current) return;
        const canonical = canonicalGraphString(currentWorkContent());
        if (canonical === lastPersistedCanonicalRef.current) return;
        if (canonical !== lastRecoveryCanonicalRef.current) writeRecoverySnapshot(trigger);
        persistWorkNow(trigger);
    };
    useEffect(() => {
        if (!persistenceEnabled || typeof window === 'undefined') return undefined;
        const onPageHide = () => flushPersistenceRef.current('pagehide');
        const onBeforeUnload = () => flushPersistenceRef.current('beforeunload');
        const onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') flushPersistenceRef.current('hidden');
        };
        // While WORK cannot be stored (storage error / another tab owns it),
        // keep the emergency snapshot of the latest state fresh.
        const interval = window.setInterval(() => {
            if (workStatusRef.current !== 'error' && workStatusRef.current !== 'conflict') return;
            if (!userTouchedRef.current) return;
            const canonical = canonicalGraphString(currentWorkContent());
            if (canonical !== lastRecoveryCanonicalRef.current && canonical !== lastPersistedCanonicalRef.current) {
                writeRecoverySnapshot('periodic');
            }
        }, 15000);
        window.addEventListener('pagehide', onPageHide);
        window.addEventListener('beforeunload', onBeforeUnload);
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            window.removeEventListener('pagehide', onPageHide);
            window.removeEventListener('beforeunload', onBeforeUnload);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.clearInterval(interval);
            flushPersistenceRef.current('editor-closed');
            if (persistTimerRef.current) {
                clearTimeout(persistTimerRef.current);
                persistTimerRef.current = null;
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [persistenceEnabled]);

    useLayoutEffect(() => {
        const rafId = window.requestAnimationFrame(() => {
            const next: Record<string, CalcFlowSegment[]> = {};
            const calcNodes = elements.filter((el) => el.type === 'calculation');

            calcNodes.forEach((node) => {
                const connectedCalcInputs = getConnectedInputIndexesForElement(node.id, connections);
                const nodeInputCount = Math.max(0, getInputCount(node));
                const highestConnectedIndex = connectedCalcInputs.length > 0 ? connectedCalcInputs[connectedCalcInputs.length - 1] : -1;
                const hasGapError = Boolean(dynamicInputGapErrors[node.id]);

                if (connectedCalcInputs.length === 0 || (connectedCalcInputs.length < 2 && !hasGapError)) {
                    next[node.id] = [];
                    return;
                }

                const nodeEl = canvasRef.current?.querySelector(`.canvas-element[data-element-id="${node.id}"]`) as HTMLElement | null;
                if (!nodeEl) {
                    return;
                }

                const nodeRect = nodeEl.getBoundingClientRect();
                const safeWidth = Math.max(1, getNodeWidth(node));
                const safeHeight = Math.max(1, getNodeHeight(node));
                const scaleX = nodeRect.width > 0 ? (nodeRect.width / safeWidth) : 1;
                const scaleY = nodeRect.height > 0 ? (nodeRect.height / safeHeight) : 1;

                const getInputPinPoint = (inputIndex: number): { x: number; y: number } | null => {
                    const pinEl = nodeEl.querySelector(`.pin.input[data-pin-id="input-${inputIndex}"]`) as HTMLElement | null;
                    if (!pinEl) return null;
                    const pinRect = pinEl.getBoundingClientRect();
                    return {
                        x: (pinRect.right - nodeRect.left) / scaleX,
                        y: ((pinRect.top + (pinRect.height / 2)) - nodeRect.top) / scaleY,
                    };
                };

                const getOperatorPoints = (
                    operatorIndex: number
                ): {
                    left: { x: number; y: number };
                    right: { x: number; y: number };
                    top: { x: number; y: number };
                    bottom: { x: number; y: number };
                    centerX: number;
                } | null => {
                    const opEl = nodeEl.querySelector(`select.calc-op-control[data-calc-op-index="${operatorIndex}"]`) as HTMLElement | null;
                    if (!opEl) return null;
                    const opRect = opEl.getBoundingClientRect();
                    const centerY = ((opRect.top + (opRect.height / 2)) - nodeRect.top) / scaleY;
                    const centerX = ((opRect.left + (opRect.width / 2)) - nodeRect.left) / scaleX;
                    const topY = (opRect.top - nodeRect.top) / scaleY;
                    const bottomY = (opRect.bottom - nodeRect.top) / scaleY;
                    return {
                        left: { x: (opRect.left - nodeRect.left) / scaleX, y: centerY },
                        right: { x: (opRect.right - nodeRect.left) / scaleX, y: centerY },
                        top: { x: centerX, y: topY },
                        bottom: { x: centerX, y: bottomY },
                        centerX,
                    };
                };

                const segments: CalcFlowSegment[] = [];
                const operatorPoints = Array.from({ length: Math.max(0, nodeInputCount - 1) }, (_, operatorIndex) => getOperatorPoints(operatorIndex))
                    .filter((point): point is {
                        left: { x: number; y: number };
                        right: { x: number; y: number };
                        top: { x: number; y: number };
                        bottom: { x: number; y: number };
                        centerX: number;
                    } => Boolean(point));

                const fallbackOperatorX = safeWidth * 0.58;
                const fallbackTopY = safeHeight * 0.42;
                const fallbackBottomY = safeHeight * 0.58;

                for (let sourceInputIndex = 0; sourceInputIndex < nodeInputCount; sourceInputIndex += 1) {
                    const inputPoint = getInputPinPoint(sourceInputIndex);
                    if (!inputPoint) {
                        continue;
                    }

                    const isConnected = connectedCalcInputs.includes(sourceInputIndex);
                    if (!isConnected && !hasGapError) {
                        continue;
                    }
                    if (!isConnected && sourceInputIndex > highestConnectedIndex) {
                        continue;
                    }

                    const targetOperatorIndex = Math.min(operatorPoints.length - 1, Math.max(0, sourceInputIndex - 1));
                    const targetOperator = operatorPoints[targetOperatorIndex];
                    const badgeX = targetOperator?.left.x ?? fallbackOperatorX;
                    const badgeY = sourceInputIndex === 0
                        ? (targetOperator?.top.y ?? fallbackTopY)
                        : (targetOperator?.bottom.y ?? fallbackBottomY);
                    const leftToRight = inputPoint.x <= badgeX;
                    const lineEndX = badgeX + (leftToRight ? -8 : 8);
                    const lineEndY = badgeY;
                    const spanX = Math.max(14, Math.abs(lineEndX - inputPoint.x));
                    const spanY = lineEndY - inputPoint.y;
                    const wobble = sourceInputIndex % 2 === 0 ? -12 : 12;
                    const c1x = inputPoint.x + ((leftToRight ? 1 : -1) * Math.max(12, spanX * 0.4));
                    const c1y = inputPoint.y + (spanY * 0.2) + wobble;
                    const c2x = lineEndX - ((leftToRight ? 1 : -1) * Math.max(10, spanX * 0.2));
                    const c2y = lineEndY - (spanY * 0.15) - wobble;

                    segments.push({
                        key: `input-flow-${sourceInputIndex}`,
                        d: `M ${inputPoint.x} ${inputPoint.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${lineEndX} ${lineEndY}`,
                        step: sourceInputIndex + 1,
                        badgeX,
                        badgeY,
                        ghost: !isConnected,
                    });
                }

                next[node.id] = segments;
            });

            setCalcFlowByNode((prev) => {
                const prevJson = JSON.stringify(prev);
                const nextJson = JSON.stringify(next);
                return prevJson === nextJson ? prev : next;
            });
        });

        return () => window.cancelAnimationFrame(rafId);
    }, [elements, connections]);

    useEffect(() => {
        if (!templateToolsEnabled) {
            setTemplates([]);
            setSelectedTemplateId('');
            setTemplateInfo('');
            return;
        }

        refreshTemplates();
    }, [refreshTemplates, templateToolsEnabled]);

    // ── Element Property: apply a config change + prune now-invalid connections ─
    const applyNodeDataChange = (nodeId: string, dataPatch: Record<string, unknown>) => {
        const patchedElements = (elementsRef.current || []).map((element) =>
            element.id === nodeId
                ? { ...element, data: { ...element.data, ...dataPatch } }
                : element
        );
        const nextElements = updateElementValueTypes(patchedElements, connectionsRef.current);
        const nextConnections = pruneStaleDynamicOutputConnections(nextElements, connectionsRef.current);
        const connectionsChanged = nextConnections.length !== (connectionsRef.current || []).length;

        setElements(nextElements);

        if (connectionsChanged) {
            syncConnectionsAndTypes(nextConnections);
        }
    };

    // Resolve the manual / dropdown target id a connected element-ref points at.
    const resolveElementRefTargetId = (refNode: CanvasElement | null | undefined): string =>
        refNode
            ? String(
                refNode.data?.elementUseManualId
                    ? (refNode.data?.customElementId || '')
                    : (refNode.data?.selectedElement || '')
            ).trim()
            : '';

    const parsePinIndex = (pinName: string | undefined): number => {
        const n = Number.parseInt(String(pinName || '').replace(/^(?:output|input)/i, ''), 10);
        return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    const resolveNodeOutputPreviewString = (
        node: CanvasElement | null | undefined,
        depth = 0
    ): string => {
        if (!node || depth > 12) return '';
        if (node.type === 'constant-string') {
            return String(node.data?.valueText ?? node.data?.value ?? '');
        }
        if (node.type === 'element-id') {
            return String(node.data?.elementId || '');
        }
        if (node.type === 'string-trim' || node.type === 'string-upper' || node.type === 'string-lower') {
            const input = connectionsRef.current.find(
                (connection) => connection.toId === node.id && connection.toInput === 'input0'
            );
            const source = input ? elementsRef.current.find((element) => element.id === input.fromId) : null;
            const value = resolveNodeOutputPreviewString(source, depth + 1);
            if (node.type === 'string-upper') return value.toUpperCase();
            if (node.type === 'string-lower') return value.toLowerCase();
            return value.trim();
        }
        return String(node.data?.valueText ?? node.data?.value ?? '');
    };

    // Editor-side mirror of the runtime element-resolution chain: given a node
    // and one of its output pins, return the concrete live preview Element that
    // pin represents (or null). Per-node-type dispatch, exactly like
    // buildNodeExpression / getOutputPinType — extensible by adding a case, not a
    // special-case at the call site. Used so any element-producing node feeding
    // an `element` pin is inspected for its real properties, not just element-ref.
    const resolveNodeOutputPreviewElement = (
        node: CanvasElement | null | undefined,
        outputIndex: number,
        depth = 0
    ): Element | null => {
        if (!node || depth > 12) return null;

        const resolveInput0Element = (): Element | null => {
            const conn = connectionsRef.current.find(
                (candidate) => candidate.toId === node.id && candidate.toInput === 'input0'
            );
            if (!conn) return null;
            const source = elementsRef.current.find((element) => element.id === conn.fromId);
            return resolveNodeOutputPreviewElement(source, parsePinIndex(conn.fromOutput), depth + 1);
        };

        switch (node.type) {
            case 'element-ref': {
                const id = resolveElementRefTargetId(node);
                return id ? resolvePreviewElement(id, { unwrapControl: false }) : null;
            }
            case 'get-children': {
                const mode = readGetChildrenMode(node.data);
                // The "Children" array output is not a single element.
                if (mode !== 'single' && readGetChildrenReturnAs(node.data) === 'children') {
                    return null;
                }
                // Same detection-independent pin -> child-index mapping the
                // formula uses, so the editor preview and the frontend resolve
                // the identical child.
                const childIndex = getChildrenPinChildIndex(node.data, outputIndex);
                if (childIndex === null) return null;
                return getPreviewChildAt(resolveInput0Element(), childIndex);
            }
            case 'find-child': {
                if (outputIndex !== 0) return null;
                const parent = resolveInput0Element();
                const selectorConnection = connectionsRef.current.find(
                    (candidate) => candidate.toId === node.id && candidate.toInput === 'input1'
                );
                const selectorSource = selectorConnection
                    ? elementsRef.current.find((element) => element.id === selectorConnection.fromId)
                    : null;
                const selector = (selectorSource
                    ? resolveNodeOutputPreviewString(selectorSource)
                    : String(node.data?.childSelector || '')).trim();
                if (!parent || (!/^#[A-Za-z0-9_-]+$/.test(selector) && !/^\.[A-Za-z0-9_-]+$/.test(selector))) return null;
                try {
                    const matches = Array.from(parent.querySelectorAll(selector));
                    return matches.length === 1 ? matches[0] : null;
                } catch {
                    return null;
                }
            }
            case 'array-first-event': {
                // The collector returns the value from input1. Preserve the
                // concrete preview element when that value is Element-typed so
                // Get Children can inspect its children in the editor.
                if (outputIndex !== 0) return null;
                const valueConnection = connectionsRef.current.find(
                    (candidate) => candidate.toId === node.id && candidate.toInput === 'input1'
                );
                if (!valueConnection) return null;
                const valueSource = elementsRef.current.find((element) => element.id === valueConnection.fromId);
                return resolveNodeOutputPreviewElement(valueSource, parsePinIndex(valueConnection.fromOutput), depth + 1);
            }
            case 'array-for-each':
            case 'array-for-each-context':
            case 'array-for-each-multi': {
                // Editor-time representative for the loop item: the first element
                // of the source array (best effort — runtime iterates all).
                if (outputIndex !== 0) return null;
                const conn = connectionsRef.current.find(
                    (candidate) => candidate.toId === node.id && candidate.toInput === 'input0'
                );
                const source = conn ? elementsRef.current.find((element) => element.id === conn.fromId) : null;
                if (!source) return null;
                if (source.type === 'get-children') {
                    const first = getChildrenPinChildIndex(source.data, 0) ?? 0;
                    const parentConn = connectionsRef.current.find(
                        (candidate) => candidate.toId === source.id && candidate.toInput === 'input0'
                    );
                    const parentSource = parentConn ? elementsRef.current.find((element) => element.id === parentConn.fromId) : null;
                    return getPreviewChildAt(
                        resolveNodeOutputPreviewElement(parentSource, parsePinIndex(parentConn?.fromOutput), depth + 1),
                        first
                    );
                }
                if (source.type === 'elements-by-class') {
                    // First element in the preview carrying the class(es).
                    const tokens = String(source.data?.classNames || '').trim().split(/\s+/).filter((token) => /^[A-Za-z0-9_-]+$/.test(token));
                    if (!tokens.length) return null;
                    const selector = tokens.map((token) => `.${token}`).join('');
                    for (const doc of getPreviewDocuments()) {
                        try {
                            const found = doc.querySelector(selector);
                            if (found) return found;
                        } catch { /* invalid selector */ }
                    }
                    return null;
                }
                // Array Push chain: walk back to find first element value
                if (source.type === 'array-push') {
                    // Try input2 first (first pushed value)
                    let firstValueConn = connectionsRef.current.find(
                        (candidate) => candidate.toId === source.id && candidate.toInput === 'input2'
                    );
                    if (firstValueConn) {
                        const firstValueSource = elementsRef.current.find((element) => element.id === firstValueConn.fromId);
                        const preview = resolveNodeOutputPreviewElement(
                            firstValueSource,
                            parsePinIndex(firstValueConn.fromOutput),
                            depth + 1
                        );
                        if (preview) return preview;
                    }
                    // Fallback: check if input1 (Array) is connected to another push - walk chain
                    const arrayInputConn = connectionsRef.current.find(
                        (candidate) => candidate.toId === source.id && candidate.toInput === 'input1'
                    );
                    if (arrayInputConn) {
                        const chainSource = elementsRef.current.find((element) => element.id === arrayInputConn.fromId);
                        return resolveNodeOutputPreviewElement(chainSource, parsePinIndex(arrayInputConn.fromOutput), depth + 1);
                    }
                }
                return null;
            }
            case 'raw-html': {
                // The node's own HTML, parsed + sanitized exactly like the
                // runtime does (detached, inert, shared read-only preview).
                return analyzeRawHtmlCached(String(node.data?.rawHtml || '')).root;
            }
            case 'clone-element':
                // A copy looks like its source.
                return outputIndex === 0 ? resolveInput0Element() : null;
            case 'node': {
                // If: the value is carried by either branch input, never by
                // input0 (which is the boolean condition). Prefer the true
                // branch when it has a concrete preview and fall back to the
                // false branch for graphs whose condition is currently false.
                const branchInputs = [1, 2];
                for (const inputIndex of branchInputs) {
                    const connection = connectionsRef.current.find(
                        (candidate) => candidate.toId === node.id && candidate.toInput === `input${inputIndex}`
                    );
                    const source = connection ? elementsRef.current.find((element) => element.id === connection.fromId) : null;
                    const preview = source
                        ? resolveNodeOutputPreviewElement(source, parsePinIndex(connection?.fromOutput), depth + 1)
                        : null;
                    if (preview) return preview;
                }
                return null;
            }
            case 'node-branch': {
                // If Branch input0 is the condition; its value is input1 and
                // both output pins carry that same value conditionally.
                const valueConnection = connectionsRef.current.find(
                    (candidate) => candidate.toId === node.id && candidate.toInput === 'input1'
                );
                const valueSource = valueConnection
                    ? elementsRef.current.find((element) => element.id === valueConnection.fromId)
                    : null;
                return valueSource
                    ? resolveNodeOutputPreviewElement(valueSource, parsePinIndex(valueConnection?.fromOutput), depth + 1)
                    : null;
            }
            case 'set-parent':
            case 'fallback':
            case 'switch-branch': {
                // Pass-through nodes that carry an element value through input0.
                return resolveInput0Element();
            }
            default:
                return null;
        }
    };

    // Refresh detection when the editor preview DOM mutates (Gutenberg / Elementor).
    const hasElementPropertyNode = elements.some((element) => element.type === 'element-property');
    const hasGetChildrenNode = elements.some((element) => element.type === 'get-children' || element.type === 'find-child');
    const hasFormDataNode = elements.some((element) => element.type === 'form-data');
    const needsPreviewDetection = hasElementPropertyNode || hasGetChildrenNode || hasFormDataNode;
    useEffect(() => {
        if (!needsPreviewDetection) return undefined;
        const dispose = observePreviewDomChanges(
            () => setPreviewDomVersion((version) => version + 1),
            { debounceMs: 150 }
        );
        return dispose;
    }, [needsPreviewDetection]);

    // Recompute detected properties for every element-property node.
    useEffect(() => {
        const propertyNodes = elementsRef.current.filter((element) => element.type === 'element-property');
        const nextDetections: Record<string, DetectedElementProperty[]> = {};

        propertyNodes.forEach((node) => {
            const connection = connectionsRef.current.find(
                (candidate) => candidate.toId === node.id && candidate.toInput === 'input0'
            );
            const sourceNode = connection
                ? elementsRef.current.find((element) => element.id === connection.fromId)
                : null;

            // Resolve the concrete live element this node's Element input points
            // at, whatever produced it (element-ref by id, Get Children child,
            // a pass-through node, ...). Falls back to null when nothing is
            // connected or the source can't be resolved in the current preview.
            const liveElement = connection
                ? resolveNodeOutputPreviewElement(sourceNode, parsePinIndex(connection.fromOutput))
                : null;

            // Legacy static supplement: only when the source is an element-ref
            // whose id maps to a known NodeLogic block (DetectedElement).
            const staticId = sourceNode?.type === 'element-ref' ? resolveElementRefTargetId(sourceNode) : '';

            // The Element input is a *generic* element (no concrete preview node
            // to sniff) when the wired source pin is element-typed — e.g. an
            // Array<element> loop item from For Each. O(1): a pin-type lookup,
            // never any iteration over the runtime array. Drives only which
            // fallback property list the editor offers; runtime is untouched.
            const sourceHasConcreteFindChild = sourceNode?.type !== 'find-child'
                || (elementChildrenDetectionsRef.current[sourceNode.id] || []).length === 1;
            const sourceIsElementTyped = !!sourceNode
                && sourceHasConcreteFindChild
                && getOutputPinType(sourceNode, parsePinIndex(connection?.fromOutput ?? 'output0')) === 'element';

            if (!liveElement && !staticId) {
                nextDetections[node.id] = sourceIsElementTyped ? genericElementProperties() : [];
                return;
            }

            let live: DetectedElementProperty[] = [];
            if (liveElement) {
                try {
                    live = detectElementProperties('', { element: liveElement }).properties;
                } catch {
                    live = [];
                }
            }

            const detectedElement = staticId
                ? detectedElementsRef.current.find((entry) => entry.id === staticId)
                : null;
            const staticProps: DetectedElementProperty[] = detectedElement
                ? getElementTypeProps(detectedElement).map((property) => ({
                    key: property.key,
                    type: property.type,
                    source: 'dom-property' as const,
                }))
                : [];

            const seenKeys = new Set(live.map((property) => property.key.toLowerCase()));
            const merged = [...live];
            staticProps.forEach((property) => {
                if (!seenKeys.has(property.key.toLowerCase())) {
                    seenKeys.add(property.key.toLowerCase());
                    merged.push(property);
                }
            });

            nextDetections[node.id] = merged;
        });

        const signature = JSON.stringify(nextDetections);
        if (signature === elementPropertyDetectionSignatureRef.current) {
            return;
        }
        elementPropertyDetectionSignatureRef.current = signature;
        elementPropertyDetectionsRef.current = nextDetections;
        setElementPropertyDetections(nextDetections);

        const prunedConnections = pruneStaleDynamicOutputConnections(
            elementsRef.current,
            connectionsRef.current
        );
        if (prunedConnections.length !== connectionsRef.current.length) {
            syncConnectionsAndTypes(prunedConnections, 'system');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [elements, connections, detectedElements, previewDomVersion]);

    // Recompute detected fields for every Form Data node. Unlike Element
    // Property, the target is resolved from the node's OWN Element-ID control
    // FIRST-CLASS (form-data doesn't require an upstream element-ref just to
    // point at a <form>) -- a wired Element pin still wins when present, same
    // resolution order as buildElementSourceExpr uses at compile time.
    useEffect(() => {
        const formNodes = elementsRef.current.filter((element) => element.type === 'form-data');
        const nextDetections: Record<string, DetectedFormField[]> = {};

        formNodes.forEach((node) => {
            const connection = connectionsRef.current.find(
                (candidate) => candidate.toId === node.id && candidate.toInput === 'input0'
            );
            const sourceNode = connection
                ? elementsRef.current.find((element) => element.id === connection.fromId)
                : null;
            const liveFromConnection = connection
                ? resolveNodeOutputPreviewElement(sourceNode, parsePinIndex(connection.fromOutput))
                : null;
            const ownTargetId = resolveElementRefTargetId(node);
            const liveElement = liveFromConnection
                || (ownTargetId ? resolvePreviewElement(ownTargetId, { unwrapControl: false }) : null);

            if (!liveElement) {
                nextDetections[node.id] = [];
                return;
            }
            try {
                nextDetections[node.id] = detectFormFields(liveElement);
            } catch {
                nextDetections[node.id] = [];
            }
        });

        const signature = JSON.stringify(nextDetections);
        if (signature === formFieldDetectionSignatureRef.current) {
            return;
        }
        formFieldDetectionSignatureRef.current = signature;
        formFieldDetectionsRef.current = nextDetections;
        setFormFieldDetections(nextDetections);

        const prunedConnections = pruneStaleDynamicOutputConnections(
            elementsRef.current,
            connectionsRef.current
        );
        if (prunedConnections.length !== connectionsRef.current.length) {
            syncConnectionsAndTypes(prunedConnections, 'system');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [elements, connections, previewDomVersion]);

    // ---- PRO Database nodes: schema loading + administrator signing ----
    const hasDbNodes = elements.some((el) => DB_NODE_TYPES.has(el.type));

    useEffect(() => {
        if (!hasDbNodes || dbConnections !== null || !getDbApiConfig()?.canManage) return;
        let cancelled = false;
        const refresh = dbSchemaRefreshRef.current;
        dbSchemaRefreshRef.current = false;
        dbApiFetch<{ connections?: DbEditorConnection[] }>(refresh ? 'db/editor-schema?refresh=1' : 'db/editor-schema')
            .then((result) => {
                if (cancelled) return;
                setDbConnections(Array.isArray(result?.connections) ? result.connections : []);
                setDbConnectionsError('');
            })
            .catch((error) => {
                if (cancelled) return;
                setDbConnections([]);
                setDbConnectionsError(String(error?.message || error));
            });
        return () => { cancelled = true; };
    }, [hasDbNodes, dbConnections]);

    // Usable tables of every database chosen in a DB Connect node, and the
    // columns of every table used by a DB Table / DB Join node.
    useEffect(() => {
        if (!dbConnections || !getDbApiConfig()?.canManage) return;
        const wantedTables = new Set<string>();
        const wantedColumns = new Set<string>();
        elements.forEach((el) => {
            if (el.type === 'db-connect' && el.data?.dbDatabase) {
                wantedTables.add(dbTablesCacheKey(String(el.data.dbConnectionId || 'wp'), String(el.data.dbDatabase)));
            }
            if (el.type === 'db-table' || el.type === 'db-join') {
                const chain = resolveDbChain(el.id, elements, connections);
                if (!chain.database) return;
                wantedTables.add(dbTablesCacheKey(chain.connectionId, chain.database));
                const table = el.type === 'db-table' ? String(el.data?.dbTable || '') : String(el.data?.dbJoinTable || '');
                if (table) wantedColumns.add(dbColumnsCacheKey(chain.connectionId, chain.database, table));
            }
        });
        wantedTables.forEach((key) => {
            if (dbTables[key] !== undefined) return;
            const [connectionId, database] = key.split('|');
            setDbTables((prev) => ({ ...prev, [key]: 'loading' }));
            dbApiFetch<{ ok?: boolean; tables?: string[] }>(`db/tables?connectionId=${encodeURIComponent(connectionId)}&database=${encodeURIComponent(database)}`)
                .then((result) => setDbTables((prev) => ({ ...prev, [key]: result?.ok && Array.isArray(result.tables) ? result.tables : 'error' })))
                .catch(() => setDbTables((prev) => ({ ...prev, [key]: 'error' })));
        });
        wantedColumns.forEach((key) => {
            if (dbColumns[key] !== undefined) return;
            const [connectionId, database, table] = key.split('|');
            setDbColumns((prev) => ({ ...prev, [key]: 'loading' }));
            dbApiFetch<{ ok?: boolean; columns?: DbColumnInfo[] }>(`db/columns?connectionId=${encodeURIComponent(connectionId)}&database=${encodeURIComponent(database)}&table=${encodeURIComponent(table)}`)
                .then((result) => setDbColumns((prev) => ({ ...prev, [key]: result?.ok && Array.isArray(result.columns) ? result.columns : 'error' })))
                .catch(() => setDbColumns((prev) => ({ ...prev, [key]: 'error' })));
        });
    }, [elements, connections, dbConnections, dbColumns, dbTables]);

    // Every DB operation node must carry a server-issued signature over its
    // exact query shape (see the PRO plugin's db-spec.php). Re-request it
    // only when that shape (or the page it lives on) actually changes.
    useEffect(() => {
        if (!getDbApiConfig()?.canManage) return;
        const ops = elements.filter((el) => DB_OP_TYPES.has(el.type));
        if (!ops.length) return;
        const postId = resolveEditorPostId();
        ops.forEach((op) => {
            const fingerprint = computeDbSignFingerprint(op.id, elements, connections, postId, editorId);
            if (dbSignedFingerprintsRef.current[op.id] === fingerprint) return;
            dbSignedFingerprintsRef.current[op.id] = fingerprint;
            clearTimeout(dbSignTimersRef.current[op.id]);
            setDbSignPending(op.id, true);
            dbSignTimersRef.current[op.id] = setTimeout(() => {
                const graph = { elements: elementsRef.current, connections: connectionsRef.current };
                // Changed again during the debounce: the newer schedule owns it.
                if (computeDbSignFingerprint(op.id, graph.elements, graph.connections, postId, editorId) !== fingerprint) return;
                const apply = (patch: { dbSignature: string; dbSignatureError: string }) => {
                    dbCompletedFingerprintsRef.current[op.id] = fingerprint;
                    setDbSignPending(op.id, false);
                    // Server-issued signature: derived bookkeeping, not an edit.
                    setElementsSystem((prev) => {
                        let changed = false;
                        const next = prev.map((el) => {
                            if (el.id !== op.id) return el;
                            if ((el.data?.dbSignature || '') === patch.dbSignature && (el.data?.dbSignatureError || '') === patch.dbSignatureError) return el;
                            changed = true;
                            return { ...el, data: { ...el.data, ...patch } };
                        });
                        // Unchanged signature (e.g. re-verified on editor open) must
                        // not mark the page as modified.
                        return changed ? next : prev;
                    });
                };
                if (!postId) {
                    apply({ dbSignature: '', dbSignatureError: 'Save the page first - database nodes are authorized per page.' });
                    return;
                }
                dbApiFetch<{ ok?: boolean; signature?: string; error?: string }>('db/sign', 'POST', { postId, editorId, nodeId: op.id, graph })
                    .then((result) => apply(result?.ok && result.signature
                        ? { dbSignature: result.signature, dbSignatureError: '' }
                        : { dbSignature: '', dbSignatureError: String(result?.error || 'Authorization failed.') }))
                    .catch((error) => apply({ dbSignature: '', dbSignatureError: String(error?.message || error) }));
            }, 700);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [elements, connections, editorId]);

    // Column metadata arrives asynchronously: refresh DB Select row schemas
    // once it does (only when they actually change, so opening the editor
    // never marks the page as modified by itself).
    useEffect(() => {
        const selects = elementsRef.current.filter((el) => el.type === 'db-select');
        if (!selects.length) return;
        const stale = selects.some((el) => JSON.stringify(el.data?.arrayItemSchema || []) !== JSON.stringify(getDbSelectSchema(el.id, elementsRef.current, connectionsRef.current)));
        if (stale) {
            setElementsSystem((prev) => updateElementValueTypes(prev));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dbColumns]);

    // Keep each Unzip's schema snapshot in step with what is detected LIVE.
    // Only a real detection updates it -- a momentary "nothing detected"
    // never overwrites a good snapshot -- and only on an actual difference,
    // so opening the editor doesn't mark the page as modified by itself.
    // When the field list changes (DB Fields / Join, form fields...), every
    // wire leaving the Unzip follows ITS field to the field's new pin; a wire
    // whose field is gone is removed. Done together with the snapshot update,
    // so it happens exactly once per change.
    useEffect(() => {
        const patches: Record<string, NonNullable<NonNullable<CanvasElement['data']>['unzipSchemaSnapshot']>> = {};
        const remaps = new Map<string, Map<number, number>>();
        elementsRef.current.forEach((el) => {
            if (el.type !== 'unzip') return;
            const resolved = resolveInput0Source(el);
            if (!resolved || !isUnzipSnapshotSource(resolved.source.type, resolved.outputIndex)) return;
            const live = getUnzipSchemaForSource(resolved.source.type, resolved.source.id, resolved.outputIndex);
            if (!live) return;
            const next = {
                sourceId: resolved.source.id,
                sourceOutputIndex: resolved.outputIndex,
                fields: live.fields,
                ...(live.nestedUnder ? { nestedUnder: live.nestedUnder } : {}),
            };
            if (JSON.stringify(el.data?.unzipSchemaSnapshot || null) !== JSON.stringify(next)) {
                patches[el.id] = next;
                const previous = el.data?.unzipSchemaSnapshot;
                if (previous && previous.sourceId === next.sourceId && previous.sourceOutputIndex === next.sourceOutputIndex && Array.isArray(previous.fields)) {
                    const nextIds = next.fields.map((field) => field.id);
                    const pinMap = new Map<number, number>();
                    previous.fields.forEach((field, index) => pinMap.set(index, nextIds.indexOf(field.id)));
                    if (Array.from(pinMap.entries()).some(([from, to]) => from !== to)) remaps.set(el.id, pinMap);
                }
            }
        });
        if (Object.keys(patches).length === 0) return;
        if (remaps.size > 0) {
            const moved = connectionsRef.current
                .map((conn) => {
                    const pinMap = remaps.get(conn.fromId);
                    if (!pinMap) return conn;
                    const from = parsePinIndex(conn.fromOutput);
                    if (!pinMap.has(from)) return conn;
                    const to = pinMap.get(from) as number;
                    if (to < 0) return null;
                    return to === from ? conn : { ...conn, fromOutput: `output${to}` };
                })
                .filter((conn): conn is Connection => conn !== null);
            syncConnectionsAndTypes(moved, 'system');
        }
        setElementsSystem((prev) => prev.map((el) => (patches[el.id] ? { ...el, data: { ...el.data, unzipSchemaSnapshot: patches[el.id] } } : el)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [elements, connections, formFieldDetections, dbColumns]);

    // "table.column" options available at a node: base table + every table
    // joined upstream of it.
    const getDbColumnRefOptions = (nodeId: string): string[] => {
        const chain = resolveDbChain(nodeId, elements, connections);
        if (!chain.table) return [];
        const out: string[] = [];
        [chain.table, ...chain.joinTables].forEach((table) => {
            getDbColumnsFor(chain.connectionId, chain.database, table).forEach((column) => out.push(`${table}.${column.name}`));
        });
        return out;
    };

    // Insert/Update value pins are one per chosen column, followed by the
    // Trigger pin -- changing the column set shifts pin indexes, so existing
    // wires are remapped by column NAME (and Trigger stays Trigger) instead
    // of silently landing on a different pin.
    const updateDbWriteColumns = (el: CanvasElement, nextColumns: string[]) => {
        const previous = Array.isArray(el.data?.dbColumns) ? el.data.dbColumns : [];
        const remapped = connectionsRef.current
            .map((conn) => {
                if (conn.toId !== el.id) return conn;
                const index = getInputIndex(conn.toInput);
                if (index <= 0) return conn;
                if (index <= previous.length) {
                    const nextIndex = nextColumns.indexOf(previous[index - 1]);
                    return nextIndex >= 0 ? { ...conn, toInput: `input${nextIndex + 1}` } : null;
                }
                return index === previous.length + 1 ? { ...conn, toInput: `input${nextColumns.length + 1}` } : null;
            })
            .filter((conn): conn is Connection => conn !== null);
        setElements((prev) => prev.map((elem) => (elem.id === el.id ? { ...elem, data: { ...elem.data, dbColumns: nextColumns } } : elem)));
        syncConnectionsAndTypes(remapped);
    };

    // Raw HTML: HTML edits / slot checks change the pin list; wires follow
    // their slot by id (a slot that disappears drops its wire).
    const updateRawHtmlNode = (el: CanvasElement, nextHtml: string, nextSelected: string[]) => {
        const previousIds = selectedRawHtmlSlots(analyzeRawHtmlCached(String(el.data?.rawHtml || '')).slots, el.data?.rawHtmlSlots).map((slot) => slot.id);
        const nextIds = selectedRawHtmlSlots(analyzeRawHtmlCached(nextHtml).slots, nextSelected).map((slot) => slot.id);
        const remapped = connectionsRef.current
            .map((conn) => {
                if (conn.toId !== el.id) return conn;
                const nextIndex = nextIds.indexOf(previousIds[getInputIndex(conn.toInput)]);
                return nextIndex >= 0 ? { ...conn, toInput: `input${nextIndex}` } : null;
            })
            .filter((conn): conn is Connection => conn !== null);
        setElements((prev) => prev.map((elem) => (elem.id === el.id ? { ...elem, data: { ...elem.data, rawHtml: nextHtml, rawHtmlSlots: nextSelected } } : elem)));
        syncConnectionsAndTypes(remapped);
    };

    const renderDomNodeControls = (el: CanvasElement): React.ReactNode => {
        const update = (patch: Record<string, unknown>) => {
            setElements((prev) =>
                updateElementValueTypes(prev.map((elem) => (elem.id === el.id ? { ...elem, data: { ...elem.data, ...patch } } : elem)))
            );
        };
        const stop = (e: React.SyntheticEvent) => e.stopPropagation();
        const hint = (text: string, color = '#94a3b8') => (
            <div style={{ fontSize: '10px', color, lineHeight: 1.35 }}>{text}</div>
        );
        const dropdown = (value: string, options: Array<[string, string]>, onChange: (value: string) => void) => (
            <select className="input-control" value={value} onChange={(e) => onChange(e.target.value)} onClick={stop}>
                {options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
            </select>
        );
        const wrap = (children: React.ReactNode) => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={stop}>{children}</div>
        );
        switch (el.type) {
            case 'raw-html': {
                const html = String(el.data?.rawHtml || '');
                const selected = Array.isArray(el.data?.rawHtmlSlots) ? el.data.rawHtmlSlots.map(String) : [];
                const analysis = analyzeRawHtmlCached(html);
                const toggle = (slotId: string, on: boolean) => {
                    const next = on ? [...selected.filter((id) => id !== slotId), slotId] : selected.filter((id) => id !== slotId);
                    updateRawHtmlNode(el, html, next);
                };
                return wrap(<>
                    <button
                        type="button"
                        data-raw-html-open="1"
                        style={{ width: '100%', height: `${RAW_HTML_BUTTON_H}px`, padding: '4px 8px', fontSize: '11px', background: '#0f766e', color: '#fff', border: 'none', borderRadius: '3px', cursor: 'pointer' }}
                        onClick={(e) => { e.stopPropagation(); setRawHtmlEditor({ nodeId: el.id, draft: html }); }}
                    >
                        {html.trim() ? 'Edit HTML [saved]' : 'Edit HTML...'}
                    </button>
                    <ConfigFieldLabel>{`Inputs (${analysis.slots.length} found)`}</ConfigFieldLabel>
                    <div
                        className="nl-scroll-guard"
                        data-raw-html-slots="1"
                        style={{ maxHeight: `${DB_CHECKLIST_MAX_H}px`, overflowY: 'auto', border: '1px solid rgba(148,163,184,0.25)', borderRadius: '6px', padding: '4px 6px' }}
                        onClick={stop}
                    >
                        {analysis.slots.length === 0 && hint('Nothing to fill yet - write some HTML above.')}
                        {analysis.slots.map((slot) => (
                            <label key={slot.id} className="reverse-toggle" title={slot.original} style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', height: `${DB_CHECK_ROW_H}px`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                <input type="checkbox" data-slot-id={slot.id} checked={selected.includes(slot.id)} onChange={(e) => toggle(slot.id, e.target.checked)} onClick={stop} />
                                {slot.label}
                            </label>
                        ))}
                    </div>
                    {analysis.removed.length
                        ? hint(`Removed for safety: ${analysis.removed.join(', ')}`, '#fbbf24')
                        : hint('Checked items become input pins.')}
                </>);
            }
            case 'set-parent':
                return wrap(<>
                    <ConfigFieldLabel>Position in Parent</ConfigFieldLabel>
                    {dropdown(el.data?.setParentPosition === 'start' ? 'start' : 'end', [['end', 'Last child'], ['start', 'First child']], (value) => update({ setParentPosition: value }))}
                    {hint('Moves Element into Parent. No Trigger: keeps it there. With Trigger: moves it on each event.')}
                </>);
            case 'clone-element':
                return wrap(<>
                    <ConfigFieldLabel>Place the copy</ConfigFieldLabel>
                    {dropdown(el.data?.clonePlacement === 'detached' ? 'detached' : 'after', [['after', 'Right after the original'], ['detached', 'Nowhere (use Set Parent / Output)']], (value) => update({ clonePlacement: value }))}
                    {hint('No Trigger: one copy. With Trigger: a new copy per event. Copied ids get a unique suffix.')}
                </>);
            case 'debug-console-log':
            case 'debug-console-warn':
            case 'debug-message-log':
            case 'debug-message-warn':
                return wrap(<>
                    <ConfigFieldLabel>Label</ConfigFieldLabel>
                    <input
                        className="input-control"
                        value={String(el.data?.debugLabel || '')}
                        placeholder={el.name || 'Debug'}
                        onChange={(e) => update({ debugLabel: e.target.value })}
                        onClick={stop}
                        onKeyDown={stop}
                    />
                    <ConfigFieldLabel>Show to</ConfigFieldLabel>
                    {dropdown(el.data?.debugAudience === 'everyone' ? 'everyone' : 'editors', [['editors', 'Logged-in editors only'], ['everyone', 'Everyone (visitors too)']], (value) => update({ debugAudience: value }))}
                    {hint('No Trigger: shows the value whenever it changes. With Trigger: on each event. Value passes through unchanged.')}
                </>);
            case 'elements-by-class': {
                const classWired = connectionsRef.current.some((c) => c.toId === el.id && c.toInput === 'input0');
                return wrap(<>
                    {!classWired && <ConfigFieldLabel>Class</ConfigFieldLabel>}
                    {!classWired && (
                        <input
                            className="input-control"
                            value={String(el.data?.classNames || '')}
                            placeholder="e.g. card  or  card active"
                            onChange={(e) => update({ classNames: e.target.value })}
                            onClick={stop}
                            onKeyDown={stop}
                        />
                    )}
                    {hint('Every element with ALL these classes (inside Scope, if wired). Use For Each to go through them.')}
                </>);
            }
            case 'find-child': {
                const selectorWired = connectionsRef.current.some((c) => c.toId === el.id && c.toInput === 'input1');
                return wrap(<>
                    {!selectorWired && <ConfigFieldLabel>Selector</ConfigFieldLabel>}
                    {!selectorWired && (
                        <input
                            className="input-control"
                            value={String(el.data?.childSelector || '')}
                            placeholder="#id or .class"
                            onChange={(e) => update({ childSelector: e.target.value })}
                            onClick={stop}
                            onKeyDown={stop}
                        />
                    )}
                    {hint('Searches descendants. #id returns one element; .class returns an element or Array when multiple match.')}
                </>);
            }
            default:
                return null;
        }
    };

    const renderDbNodeControls = (el: CanvasElement): React.ReactNode => {
        const update = (patch: Record<string, unknown>) => {
            setElements((prev) =>
                updateElementValueTypes(prev.map((elem) => (elem.id === el.id ? { ...elem, data: { ...elem.data, ...patch } } : elem)))
            );
        };
        const stop = (e: React.SyntheticEvent) => e.stopPropagation();
        const hint = (text: string, color = '#94a3b8') => (
            <div style={{ fontSize: '10px', color, lineHeight: 1.35 }}>{text}</div>
        );
        const dropdown = (value: string, options: Array<[string, string]>, onChange: (value: string) => void, placeholder?: string) => (
            <select className="input-control" value={value} onChange={(e) => onChange(e.target.value)} onClick={stop}>
                {placeholder !== undefined && <option value="">{placeholder}</option>}
                {options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
            </select>
        );
        const checklist = (all: string[], selected: string[], onChange: (next: string[]) => void) => (
            <div
                className="nl-scroll-guard"
                style={{ maxHeight: `${DB_CHECKLIST_MAX_H}px`, overflowY: 'auto', border: '1px solid rgba(148,163,184,0.25)', borderRadius: '6px', padding: '4px 6px' }}
                onClick={stop}
            >
                {all.length === 0 && hint('No columns.')}
                {all.map((name) => (
                    <label key={name} className="reverse-toggle" style={{ display: 'flex', height: `${DB_CHECK_ROW_H}px` }}>
                        <input
                            type="checkbox"
                            checked={selected.includes(name)}
                            onChange={(e) => onChange(all.filter((candidate) => (candidate === name ? e.target.checked : selected.includes(candidate))))}
                        />
                        {name}
                    </label>
                ))}
            </div>
        );
        const policy = () => (
            <>
                <ConfigFieldLabel>Who can run this</ConfigFieldLabel>
                {dropdown(String(el.data?.dbExecutePolicy || 'editors'), [
                    ['editors', 'Editors of this page'],
                    ['logged-in', 'Any logged-in user'],
                    ['anyone', 'Anyone (incl. anonymous)'],
                ], (value) => update({ dbExecutePolicy: value }))}
                {el.data?.dbExecutePolicy === 'anyone' && hint('Anonymous visitors can run this and send any value for connected pins.', '#fbbf24')}
            </>
        );
        const signature = () => (el.data?.dbSignatureError
            ? hint(`Not authorized: ${el.data.dbSignatureError}`, '#fca5a5')
            : el.data?.dbSignature
                ? hint('Authorized for this page.', '#86efac')
                : hint('Authorizing...'));
        const maxRows = () => (
            <>
                <ConfigFieldLabel>Max rows it may change</ConfigFieldLabel>
                <input
                    type="number"
                    className="input-control"
                    min={1}
                    max={1000}
                    value={String(el.data?.dbMaxRows ?? 1)}
                    onChange={(e) => update({ dbMaxRows: Math.max(1, Math.min(1000, Number(e.target.value) || 1)) })}
                    onClick={stop}
                />
            </>
        );

        const api = getDbApiConfig();
        if (!api) return hint('Database nodes require NodeLogic Pro.', '#fca5a5');
        if (!api.canManage) return hint('Only administrators can configure database nodes.', '#fca5a5');
        if (dbConnectionsError) return hint(dbConnectionsError, '#fca5a5');
        if (dbConnections === null) return hint('Loading database schema...');

        const chain = resolveDbChain(el.id, elements, connections);
        const needsTable = hint('Connect a DB Table node (with a table selected) to the Query pin.', '#fbbf24');
        const wrap = (children: React.ReactNode) => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={stop}>{children}</div>
        );

        switch (el.type) {
            case 'db-connect': {
                // Picks WHICH database -- credentials never leave the server;
                // the graph stores only the connection id + database name.
                const connectionId = String(el.data?.dbConnectionId || 'wp');
                const connection = dbConnections.find((candidate) => candidate.id === connectionId);
                const databases = connection?.databases || [];
                const database = String(el.data?.dbDatabase || '');
                return wrap(<>
                    <ConfigFieldLabel>Connection</ConfigFieldLabel>
                    {dropdown(connectionId, dbConnections.map((candidate) => [candidate.id, candidate.status === 'ok' ? candidate.label : `${candidate.label} (unavailable)`]), (value) => {
                        const next = dbConnections.find((candidate) => candidate.id === value);
                        update({ dbConnectionId: value, dbDatabase: next?.defaultDatabase && next.databases.includes(next.defaultDatabase) ? next.defaultDatabase : '' });
                    })}
                    <ConfigFieldLabel>{`Database (${databases.length} visible)`}</ConfigFieldLabel>
                    {dropdown(database, databases.map((name) => [name, name === connection?.defaultDatabase ? `${name} (default)` : name]), (value) => update({ dbDatabase: value }), '-- database --')}
                    <div style={{ display: 'flex', gap: '4px' }}>
                        <button type="button" data-db-action="refresh" onClick={(e) => { e.stopPropagation(); refreshDbSchema(); }} title="Reload connections and databases from the server" style={dbSmallButtonStyle}>Refresh</button>
                        {api.adminUrl && (
                            <button type="button" data-db-action="add-connection" onClick={(e) => { e.stopPropagation(); window.open(api.adminUrl, '_blank', 'noopener'); }} title="Add a connection (user + password) for another database, e.g. one created in your hosting panel" style={dbSmallButtonStyle}>+ Add database...</button>
                        )}
                    </div>
                    {connection?.error ? hint(connection.error, '#fca5a5')
                        : connection && connection.status !== 'ok' ? hint('This connection is unavailable (NodeLogic > Database).', '#fca5a5')
                            : databases.length <= 1 ? hint('Missing a database? It usually has its own DB user: "+ Add database...", then Refresh.', '#94a3b8')
                                : hint('Credentials stay on the server.', '#94a3b8')}
                </>);
            }
            case 'db-table': {
                if (!chain.connectNode) return hint('Connect a DB Connect node to the Connection pin.', '#fbbf24');
                if (!chain.database) return hint('Choose a database in the connected DB Connect node.', '#fbbf24');
                const tables = getDbTablesFor(chain.connectionId, chain.database);
                return wrap(<>
                    <ConfigFieldLabel>{`Table in ${chain.database}`}</ConfigFieldLabel>
                    {dropdown(String(el.data?.dbTable || ''), (Array.isArray(tables) ? tables : []).map((table) => [table, table]), (value) => update({ dbTable: value }), tables === 'loading' ? 'Loading tables...' : '-- table --')}
                    {tables === 'error' && hint('Could not list tables of this database.', '#fca5a5')}
                    {Array.isArray(tables) && tables.length === 0 && hint('No usable tables in this database (see NodeLogic > Database > Table access).', '#fbbf24')}
                </>);
            }
            case 'db-fields': {
                if (!chain.table) return needsTable;
                const all = getDbColumnsFor(chain.connectionId, chain.database, chain.table).map((column) => column.name);
                const selected = Array.isArray(el.data?.dbFields) ? el.data.dbFields : [];
                return wrap(<>
                    <ConfigFieldLabel>{`Columns (${selected.length || 'all'})`}</ConfigFieldLabel>
                    {checklist(all, selected, (next) => update({ dbFields: next }))}
                    {hint('None checked = all columns.')}
                </>);
            }
            case 'db-join': {
                if (!chain.table) return needsTable;
                const joinableTables = getDbTablesFor(chain.connectionId, chain.database);
                const used = new Set([chain.table, ...chain.joinTables]);
                const joinTable = String(el.data?.dbJoinTable || '');
                const joinColumns = joinTable ? getDbColumnsFor(chain.connectionId, chain.database, joinTable).map((column) => column.name) : [];
                const joinFields = Array.isArray(el.data?.dbJoinFields) ? el.data.dbJoinFields : [];
                return wrap(<>
                    <ConfigFieldLabel>Join type</ConfigFieldLabel>
                    {dropdown(String(el.data?.dbJoinType || 'inner'), [['inner', 'INNER JOIN'], ['left', 'LEFT JOIN'], ['right', 'RIGHT JOIN']], (value) => update({ dbJoinType: value }))}
                    <ConfigFieldLabel>Table</ConfigFieldLabel>
                    {dropdown(joinTable, (Array.isArray(joinableTables) ? joinableTables : []).filter((table) => !used.has(table) || table === joinTable).map((table) => [table, table]), (value) => update({ dbJoinTable: value, dbJoinRightColumn: '', dbJoinFields: [] }), '-- table --')}
                    <ConfigFieldLabel>ON</ConfigFieldLabel>
                    {dropdown(String(el.data?.dbJoinLeftColumn || ''), getDbColumnRefOptions(el.id).map((ref) => [ref, ref]), (value) => update({ dbJoinLeftColumn: value }), '-- column --')}
                    <ConfigFieldLabel>=</ConfigFieldLabel>
                    {dropdown(String(el.data?.dbJoinRightColumn || ''), joinColumns.map((column) => [column, `${joinTable}.${column}`]), (value) => update({ dbJoinRightColumn: value }), '-- column --')}
                    <ConfigFieldLabel>Columns to add</ConfigFieldLabel>
                    {checklist(joinColumns, joinFields, (next) => update({ dbJoinFields: next }))}
                </>);
            }
            case 'db-filter': {
                if (!chain.table) return needsTable;
                const operator = String(el.data?.dbFilterOperator || 'eq');
                const valueWired = connections.some((conn) => conn.toId === el.id && conn.toInput === 'input1');
                const takesValue = operator !== 'empty' && operator !== 'notempty';
                return wrap(<>
                    <ConfigFieldLabel>Column</ConfigFieldLabel>
                    {dropdown(String(el.data?.dbFilterColumn || ''), getDbColumnRefOptions(el.id).map((ref) => [ref, ref]), (value) => update({ dbFilterColumn: value }), '-- column --')}
                    <ConfigFieldLabel>Operator</ConfigFieldLabel>
                    {dropdown(operator, DB_OPERATOR_OPTIONS, (value) => update({ dbFilterOperator: value }))}
                    {takesValue && (valueWired
                        ? hint('Value comes from the connected pin (visitors can send any value for it).', '#86efac')
                        : (
                            <input
                                type="text"
                                className="input-control"
                                value={String(el.data?.dbFilterValue ?? '')}
                                placeholder="Fixed value"
                                onChange={(e) => update({ dbFilterValue: e.target.value })}
                                onClick={stop}
                            />
                        ))}
                </>);
            }
            case 'db-sort': {
                if (!chain.table) return needsTable;
                return wrap(<>
                    <ConfigFieldLabel>Column</ConfigFieldLabel>
                    {dropdown(String(el.data?.dbSortColumn || ''), getDbColumnRefOptions(el.id).map((ref) => [ref, ref]), (value) => update({ dbSortColumn: value }), '-- column --')}
                    <ConfigFieldLabel>Direction</ConfigFieldLabel>
                    {dropdown(String(el.data?.dbSortDirection || 'asc'), [['asc', 'Ascending'], ['desc', 'Descending']], (value) => update({ dbSortDirection: value }))}
                </>);
            }
            case 'db-select': {
                const limitWired = connections.some((conn) => conn.toId === el.id && conn.toInput === 'input1');
                const offsetWired = connections.some((conn) => conn.toId === el.id && conn.toInput === 'input2');
                return wrap(<>
                    <ConfigFieldLabel>Limit (max 500)</ConfigFieldLabel>
                    {limitWired ? hint('From the connected pin.', '#86efac') : (
                        <input type="number" className="input-control" min={1} max={500} value={String(el.data?.dbLimit ?? 50)} onChange={(e) => update({ dbLimit: Math.max(1, Math.min(500, Number(e.target.value) || 1)) })} onClick={stop} />
                    )}
                    <ConfigFieldLabel>Offset</ConfigFieldLabel>
                    {offsetWired ? hint('From the connected pin.', '#86efac') : (
                        <input type="number" className="input-control" min={0} value={String(el.data?.dbOffset ?? 0)} onChange={(e) => update({ dbOffset: Math.max(0, Number(e.target.value) || 0) })} onClick={stop} />
                    )}
                    {policy()}
                    {signature()}
                </>);
            }
            case 'db-insert':
            case 'db-update': {
                if (!chain.table) return needsTable;
                const all = getDbColumnsFor(chain.connectionId, chain.database, chain.table).map((column) => column.name);
                const selected = Array.isArray(el.data?.dbColumns) ? el.data.dbColumns : [];
                return wrap(<>
                    <ConfigFieldLabel>{el.type === 'db-insert' ? 'Columns to fill' : 'Columns to change'}</ConfigFieldLabel>
                    {checklist(all, selected, (next) => updateDbWriteColumns(el, next))}
                    {el.type === 'db-update' && maxRows()}
                    {policy()}
                    {hint('Runs only when the Trigger event fires.')}
                    {signature()}
                </>);
            }
            case 'db-delete':
                return wrap(<>
                    {maxRows()}
                    {policy()}
                    {hint('Runs only when the Trigger event fires. A DB Filter is required.')}
                    {signature()}
                </>);
            default:
                return null;
        }
    };

    // Recompute detected direct children for every get-children node.
    useEffect(() => {
        const resolvePreviewArrayItems = (
            source: CanvasElement | null | undefined,
            depth = 0,
            seen = new Set<string>()
        ): Element[] => {
            if (!source || depth > 12 || seen.has(source.id)) return [];
            seen.add(source.id);
            if (source.type === 'get-children') {
                const parentConnection = connectionsRef.current.find(
                    (candidate) => candidate.toId === source.id && candidate.toInput === 'input0'
                );
                const parentSource = parentConnection
                    ? elementsRef.current.find((element) => element.id === parentConnection.fromId)
                    : null;
                const parent = parentSource
                    ? resolveNodeOutputPreviewElement(parentSource, parsePinIndex(parentConnection?.fromOutput), depth + 1)
                    : null;
                if (!parent) return [];
                const children = detectElementChildren('', { element: parent }).children;
                return children
                    .map((child) => getPreviewChildAt(parent, child.index))
                    .filter((child): child is Element => !!child);
            }
            if (source.type === 'elements-by-class') {
                const classNames = String(source.data?.classNames || '').trim();
                const tokens = classNames.split(/\s+/).filter((token) => /^[A-Za-z0-9_-]+$/.test(token));
                if (!tokens.length) return [];
                const selector = tokens.map((token) => `.${token}`).join('');
                const scopeConnection = connectionsRef.current.find(
                    (candidate) => candidate.toId === source.id && candidate.toInput === 'input1'
                );
                const scopeSource = scopeConnection
                    ? elementsRef.current.find((element) => element.id === scopeConnection.fromId)
                    : null;
                const scope = scopeSource
                    ? resolveNodeOutputPreviewElement(scopeSource, parsePinIndex(scopeConnection?.fromOutput), depth + 1)
                    : null;
                try {
                    const documents = scope ? [scope.ownerDocument] : getPreviewDocuments();
                    return documents.flatMap((doc) => Array.from((scope || doc).querySelectorAll(selector)));
                } catch {
                    return [];
                }
            }
            if (source.type === 'array-push') {
                return connectionsRef.current
                    .filter((candidate) => candidate.toId === source.id && getInputIndex(candidate.toInput) >= 2)
                    .sort((a, b) => getInputIndex(a.toInput) - getInputIndex(b.toInput))
                    .map((candidate) => {
                        const itemSource = elementsRef.current.find((element) => element.id === candidate.fromId);
                        return itemSource
                            ? resolveNodeOutputPreviewElement(itemSource, parsePinIndex(candidate.fromOutput), depth + 1)
                            : null;
                    })
                    .filter((item): item is Element => !!item);
            }
            if (source.type === 'node-branch') {
                // input0 is the condition; the element/array value is input1.
                const valueConnection = connectionsRef.current.find(
                    (candidate) => candidate.toId === source.id && candidate.toInput === 'input1'
                );
                const valueSource = valueConnection
                    ? elementsRef.current.find((element) => element.id === valueConnection.fromId)
                    : null;
                return valueSource ? resolvePreviewArrayItems(valueSource, depth + 1, seen) : [];
            }
            if (source.type === 'node') {
                // An If node can forward either branch. Merge both preview
                // structures so common/partial child detection sees the union
                // instead of inspecting the boolean condition input0.
                const branchSources = [1, 2].map((inputIndex) => {
                    const connection = connectionsRef.current.find(
                        (candidate) => candidate.toId === source.id && candidate.toInput === `input${inputIndex}`
                    );
                    return connection ? elementsRef.current.find((element) => element.id === connection.fromId) : null;
                }).filter((item): item is CanvasElement => !!item);
                const merged = branchSources.flatMap((branch) => resolvePreviewArrayItems(branch, depth + 1, new Set(seen)));
                return Array.from(new Set(merged));
            }
            if (source.type === 'switch-branch' || source.type === 'fallback') {
                const valueConnection = connectionsRef.current.find(
                    (candidate) => candidate.toId === source.id && candidate.toInput === 'input0'
                );
                const valueSource = valueConnection
                    ? elementsRef.current.find((element) => element.id === valueConnection.fromId)
                    : null;
                return valueSource ? resolvePreviewArrayItems(valueSource, depth + 1, seen) : [];
            }
            const arrayConnection = connectionsRef.current.find(
                (candidate) => candidate.toId === source.id && candidate.toInput === 'input0'
            );
            const upstream = arrayConnection
                ? elementsRef.current.find((element) => element.id === arrayConnection.fromId)
                : null;
            return upstream ? resolvePreviewArrayItems(upstream, depth + 1, seen) : [];
        };

        const childNodes = elementsRef.current.filter((element) => element.type === 'get-children' || element.type === 'find-child');
        const nextDetections: Record<string, DetectedChild[]> = {};

        childNodes.forEach((node) => {
            const connection = connectionsRef.current.find(
                (candidate) => candidate.toId === node.id && candidate.toInput === 'input0'
            );
            const refNode = connection
                ? elementsRef.current.find((element) => element.id === connection.fromId)
                : null;
            const targetId = resolveElementRefTargetId(refNode);
            if (node.type === 'find-child') {
                const selectorConnection = connectionsRef.current.find(
                    (candidate) => candidate.toId === node.id && candidate.toInput === 'input1'
                );
                const selectorSource = selectorConnection
                    ? elementsRef.current.find((element) => element.id === selectorConnection.fromId)
                    : null;
                const selector = (selectorSource
                    ? resolveNodeOutputPreviewString(selectorSource)
                    : String(node.data?.childSelector || '')).trim();
                const previewElement = targetId
                    ? resolvePreviewElement(targetId, { unwrapControl: false })
                    : (connection ? resolveNodeOutputPreviewElement(refNode, parsePinIndex(connection.fromOutput)) : null);
                const resolvedArrayParents = refNode ? resolvePreviewArrayItems(refNode) : [];
                const previewParents = resolvedArrayParents.length > 0
                    ? resolvedArrayParents
                    : (previewElement ? [previewElement] : []);
                let matches: Element[] = [];
                if (/^#[A-Za-z0-9_-]+$/.test(selector) || /^\.[A-Za-z0-9_-]+$/.test(selector)) {
                    previewParents.forEach((parent) => {
                        try {
                            const current = Array.from(parent.querySelectorAll(selector));
                            // Keep a representative result from the parent with
                            // the most matches. This handles common/partial
                            // For Each inputs without falsely turning one
                            // per-item element into Array<Element>.
                            if (current.length > matches.length) matches = current;
                        } catch { /* invalid selector */ }
                    });
                }
                nextDetections[node.id] = matches.filter((match) => match.nodeType === 1).map((child, index) => {
                    const tag = (child.tagName || '').toLowerCase();
                    const id = typeof child.id === 'string' ? child.id : '';
                    const className = typeof child.className === 'string'
                        ? child.className.trim().split(/\s+/).filter(Boolean).map((name) => `.${name}`).join('')
                        : '';
                    const classes = typeof child.className === 'string'
                        ? child.className.trim().split(/\s+/).filter(Boolean)
                        : [];
                    const lastClass = classes[classes.length - 1] || '';
                    return { index, tag, id, className, classes, label: `${index}: ${tag || 'element'}${id ? `#${id}` : ''}${lastClass ? `.${lastClass}` : ''}` };
                });
                return;
            }
            if (!targetId) {
                // Not an element-ref: resolve whatever element the wired pin
                // carries (Raw HTML's own structure, a clone's source, ...).
                const previewElement = connection ? resolveNodeOutputPreviewElement(refNode, parsePinIndex(connection.fromOutput)) : null;
                nextDetections[node.id] = previewElement ? detectElementChildren('', { element: previewElement }).children : [];
                return;
            }
            try {
                nextDetections[node.id] = detectElementChildren(targetId).children;
            } catch {
                nextDetections[node.id] = [];
            }
        });

        const signature = JSON.stringify(nextDetections);
        if (signature === elementChildrenDetectionSignatureRef.current) {
            return;
        }
        elementChildrenDetectionSignatureRef.current = signature;
        elementChildrenDetectionsRef.current = nextDetections;
        setElementChildrenDetections(nextDetections);

        const prunedConnections = pruneStaleDynamicOutputConnections(
            elementsRef.current,
            connectionsRef.current
        );
        if (prunedConnections.length !== connectionsRef.current.length) {
            syncConnectionsAndTypes(prunedConnections, 'system');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [elements, connections, detectedElements, previewDomVersion]);

    useEffect(() => {
        const handleWindowMouseUp = (event: MouseEvent) => {
            if (isDraggingFromSidebarRef.current && draggedItemRef.current) {
                finishSidebarDrag(event.clientX, event.clientY);
                return;
            }
            // Released outside the canvas (sidebar, modal chrome, outside the
            // window): the canvas's own onMouseUp never ran. When released over
            // the canvas, that handler already ended the interaction (its refs
            // are reset synchronously), so this is a no-op.
            if (isDraggingCanvasElementRef.current || isPanningRef.current || connectionInProgressRef.current) {
                canvasMouseUpRef.current(event as unknown as React.MouseEvent<HTMLElement>);
            }
        };

        window.addEventListener('mouseup', handleWindowMouseUp);
        return () => {
            window.removeEventListener('mouseup', handleWindowMouseUp);
            if (floatingNoticeTimeoutRef.current) {
                window.clearTimeout(floatingNoticeTimeoutRef.current);
                floatingNoticeTimeoutRef.current = null;
            }
        };
    }, []);

    // ── Keyboard shortcuts (Undo / Redo / Delete) ──────────────────────────
    useEffect(() => {
        // The graph editor is opened from a selected Elementor widget or
        // Gutenberg block. Clear the host selection and focus so Ctrl+D is
        // handled by this editor instead of duplicating the page element.
        try {
            const hostWindow = window as any;
            const selection = hostWindow.elementor?.selection;
            if (selection) {
                if (typeof selection.clear === 'function') selection.clear();
                else if (typeof selection.deselect === 'function') selection.deselect();
            }
            const blockDispatch = hostWindow.wp?.data?.dispatch?.('core/block-editor');
            if (typeof blockDispatch?.clearSelectedBlock === 'function') blockDispatch.clearSelectedBlock();
            else if (typeof blockDispatch?.selectBlock === 'function') blockDispatch.selectBlock(null);
            (document.activeElement as HTMLElement | null)?.blur?.();
            editorRootRef.current?.focus?.();
        } catch {
            // Host selection APIs differ between Elementor/Gutenberg versions.
        }
    }, []);

    const keyboardActionsRef = useRef({ undo: () => {}, redo: () => {}, remove: (_id: string) => {}, copy: () => {}, paste: () => {}, duplicate: () => {} });
    // Lambdas: handleDelete is declared further down (render-time TDZ).
    keyboardActionsRef.current = {
        undo: () => handleUndo(),
        redo: () => handleRedo(),
        remove: (id: string) => handleDelete(id),
        copy: () => { void copySelected(); },
        paste: () => { void navigator.clipboard?.readText().then((text) => {
            try {
                const parsed = JSON.parse(text);
                if (parsed?.kind === 'nodelogic-graph-selection') {
                    pasteSelection({ elements: parsed.elements || [], connections: parsed.connections || [] });
                    return;
                }
            } catch { /* use internal clipboard */ }
            pasteSelection();
        }).catch(() => pasteSelection()); },
        duplicate: () => duplicateSelected(),
    };
    const blockingDialogOpenRef = useRef(false);
    blockingDialogOpenRef.current = Boolean(startupConflict || recoveryQueue.length > 0 || persistenceDialog);
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Ignore when focus is inside an input / textarea / select / rich text
            const target = e.target as HTMLElement | null;
            const tag = target?.tagName?.toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
            // Only this editor (another one may be mounted on the page), and
            // never underneath a persistence dialog.
            const root = editorRootRef.current;
            if (!root || !root.isConnected || blockingDialogOpenRef.current) return;
            // Focus may sit on a container AROUND the editor (the Gutenberg
            // modal frame) or nowhere (body/document); only a target in an
            // unrelated subtree (another editor, the page behind) is ignored.
            const targetNode = target as unknown as Node | null;
            if (targetNode && typeof targetNode.nodeType === 'number' && !root.contains(targetNode) && !targetNode.contains(root)) return;

            const ctrl = e.ctrlKey || e.metaKey;

            if (ctrl && !e.shiftKey && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                e.stopPropagation();
                keyboardActionsRef.current.undo();
                return;
            }
            if (ctrl && (e.shiftKey && e.key.toLowerCase() === 'z') || (ctrl && e.key.toLowerCase() === 'y')) {
                e.preventDefault();
                e.stopPropagation();
                keyboardActionsRef.current.redo();
                return;
            }
            if (ctrl && e.key.toLowerCase() === 'c') {
                e.preventDefault();
                e.stopPropagation();
                keyboardActionsRef.current.copy();
                return;
            }
            if (ctrl && e.key.toLowerCase() === 'v') {
                e.preventDefault();
                e.stopPropagation();
                keyboardActionsRef.current.paste();
                return;
            }
            if (ctrl && e.key.toLowerCase() === 'd') {
                e.preventDefault();
                e.stopPropagation();
                keyboardActionsRef.current.duplicate();
                return;
            }
            if (ctrl && e.key.toLowerCase() === 'x') {
                e.preventDefault();
                if (selectedIdsRef.current.size > 0 && window.confirm('Delete the selected nodes?')) {
                    handleDeleteMany(selectedEditableIds());
                }
                return;
            }
            if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdsRef.current.size > 0) {
                e.preventDefault();
                e.stopPropagation();
                if (window.confirm('Delete the selected nodes?')) handleDeleteMany(selectedEditableIds());
            }
        };
        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, []);
    // ───────────────────────────────────────────────────────────────────────

    /**
     * Save Graph = PUBLISH WORK -> MAIN:
     * validate -> compile -> prepare MAIN + HISTORY -> checkpoint the replaced
     * MAIN locally -> host commits MAIN + HISTORY in one update -> adopt.
     * Any failure before the commit leaves MAIN, HISTORY and WORK untouched.
     */
    const handleCompile = async () => {
        if (!persistenceEnabled || !onCompileRef.current) return;
        if (startupConflict || hasDynamicInputGapErrors || dbPendingSignCount > 0 || hasUnsignedDbChanges()) {
            setCompileStatus('error');
            setTemplateInfo('Compile blocked: resolve the graph validation errors first.');
            return;
        }

        const content = currentWorkContent();
        const structure = validateGraphContent(content, { strict: true });
        if (!structure.ok) {
            setCompileStatus('error');
            setTemplateInfo(`Compile blocked: ${structure.errors[0] || 'invalid graph structure'}`);
            return;
        }

        let compiledFormula = '';
        try {
            compiledFormula = buildGraphFormulaFromState(elementsRef.current, connectionsRef.current) || '';
        } catch (error) {
            setCompileStatus('error');
            setTemplateInfo(`Compile failed: ${(error as Error)?.message || String(error)}`);
            return;
        }

        const now = Date.now();
        const state: SavedState = {
            elements: cloneCanvasElements(elementsRef.current),
            connections: cloneConnections(connectionsRef.current),
            formula: compiledFormula,
            customNodeUi: customNodeUiRef.current ? normalizeCustomNodeUiState(customNodeUiRef.current) : null,
            groups: groupsRef.current,
            updatedAt: now,
            formatVersion: GRAPH_FORMAT_VERSION,
        };
        try {
            const accepted = await onCompileRef.current({ state, history: historyEntriesRef.current, historyLimit });
            if (accepted === false) throw new Error('The server rejected the compiled graph.');
            setCompileStatus('compiled');
            setTemplateInfo('Graph compiled on the server.');
        } catch (error) {
            setCompileStatus('error');
            setTemplateInfo(`Compile failed: ${(error as Error)?.message || String(error)}`);
        }
    };

    const handlePublish = () => {
        if (!persistenceEnabled) return;
        if (startupConflict) {
            showInfoNotice('Choose which version to continue with first.');
            return;
        }
        if (hasDynamicInputGapErrors) {
            const firstError = Object.values(dynamicInputGapErrors)[0];
            setTemplateInfo(`Save blocked: ${firstError}`);
            return;
        }
        if (dbPendingSignCount > 0 || hasUnsignedDbChanges()) {
            setTemplateInfo('Save blocked: authorizing database nodes - try again in a moment.');
            return;
        }
        const content = currentWorkContent();
        const structure = validateGraphContent(content, { strict: true });
        if (!structure.ok) {
            persistLog('publish-failed', { stage: 'validate', errors: structure.errors });
            setPersistenceDialog({
                kind: 'message',
                tone: 'error',
                title: 'Nothing was saved',
                lines: ['The graph has structural problems, so it was not saved to the page:', ...structure.errors, 'Your working copy is unchanged.'],
            });
            return;
        }
        let nextFormula = '';
        try {
            // An empty result is a real result (nothing left to run) -- never
            // fall back to the previously saved formula, which would keep
            // deleted logic running on the page.
            nextFormula = buildGraphFormulaFromState(elementsRef.current, connectionsRef.current) || '';
        } catch (error) {
            const message = (error as Error)?.message || String(error);
            console.error('Formula generation error during save:', error);
            persistLog('publish-failed', { stage: 'compile', error: message });
            setPersistenceDialog({
                kind: 'message',
                tone: 'error',
                title: 'Nothing was saved',
                lines: [`The graph could not be compiled: ${message}`, 'The page keeps its current graph. Your working copy is unchanged and stored in this browser.'],
            });
            return;
        }

        const now = Date.now();
        const previousMain = mainContentRef.current;
        const plan = preparePublish({
            previousMain,
            previousMeta: mainMetaRef.current,
            history: historyEntriesRef.current,
            next: content,
            limit: historyLimit,
            now,
            makeId: makeLocalId,
        });
        const state: SavedState = {
            elements: cloneCanvasElements(elementsRef.current),
            connections: cloneConnections(connectionsRef.current),
            formula: nextFormula,
            customNodeUi: customNodeUiRef.current ? normalizeCustomNodeUiState(customNodeUiRef.current) : null,
            groups: groupsRef.current,
            updatedAt: now,
            formatVersion: GRAPH_FORMAT_VERSION,
            revision: plan.revision,
            publishedAt: now,
            contentHash: plan.contentHash,
        };
        // CHECKPOINT the MAIN being replaced, independent of the history limit
        // (limit 0 keeps no versions in the page, but this one survives here).
        if (!plan.unchanged && !isEffectivelyEmptyGraph(previousMain)) {
            const revisionLabel = mainMetaRef.current.revision > 0 ? `version ${mainMetaRef.current.revision}` : 'version';
            backupContent(previousMain, 'before-publish', `Published ${revisionLabel} (replaced ${formatTimestamp(now)})`);
        }
        persistLog('publish-started', {
            revision: plan.revision,
            contentHash: plan.contentHash,
            keptVersions: plan.history.length,
            prunedVersions: plan.pruned.length,
            limit: historyLimit,
            unchanged: plan.unchanged,
        });

        // COMMIT: the host applies MAIN + HISTORY in one update.
        let accepted = false;
        let commitError = '';
        try {
            if (onPublishRef.current) {
                accepted = onPublishRef.current({ state, history: plan.history, historyLimit }) !== false;
            } else if (onStateChangeRef.current) {
                onStateChangeRef.current(state);
                onFormulaChangeRef.current?.(nextFormula);
                accepted = true;
            } else {
                commitError = 'this editor is not connected to a block';
            }
        } catch (error) {
            commitError = (error as Error)?.message || String(error);
        }
        if (!accepted) {
            persistLog('publish-failed', { stage: 'commit', revision: plan.revision, error: commitError || 'rejected by the host' });
            setPersistenceDialog({
                kind: 'message',
                tone: 'error',
                title: 'Save Graph failed',
                lines: [
                    'The block did not accept the new graph, so the graph on the page and its version history are unchanged.',
                    commitError ? `Reason: ${commitError}` : '',
                    'Your working copy is kept in this browser.',
                ].filter(Boolean),
            });
            return;
        }

        // Adopt: MAIN is now this WORK; WORK is re-stored based on it.
        mainContentRef.current = pickGraphContent(state);
        mainMetaRef.current = { formatVersion: GRAPH_FORMAT_VERSION, revision: plan.revision, publishedAt: now };
        mainHashRef.current = plan.contentHash;
        historyEntriesRef.current = plan.history;
        setHistoryEntries(plan.history);
        setMainInfo({ revision: plan.revision, publishedAt: now });
        setFormula(nextFormula);
        baselineCanonicalRef.current = canonicalGraphString(content);
        lastPersistedCanonicalRef.current = null;
        userTouchedRef.current = true;
        persistenceReadyRef.current = true;
        persistWorkNow('publish');
        setDirtyState(false);
        persistLog('publish-completed', {
            revision: plan.revision,
            contentHash: plan.contentHash,
            prunedRevisions: plan.pruned.map((entry) => entry.revision),
        });
        refreshBackups();
        // Save Graph also compiles: the page runs only compiled graphs, and a
        // separate Compile step was easy to forget. (Saving the page compiles
        // its graphs on the server too - nodelogic_compile_post_graphs().)
        if (onCompileRef.current) {
            showInfoNotice(plan.unchanged
                ? 'Graph saved (no changes since the last save) - compiling...'
                : 'Graph saved to the block - compiling...');
            void handleCompile();
            return;
        }
        showInfoNotice(plan.unchanged
            ? 'Graph saved (no changes since the last save).'
            : 'Graph saved to the block. Update the page to make it live.');
    };

    const requestDiscardWork = () => {
        setPersistenceDialog({
            kind: 'confirm-replace',
            title: 'Discard unpublished changes?',
            reason: 'discard',
            label: 'discarding unpublished changes',
            content: mainContentRef.current,
            notes: ['Your working copy goes back to the graph saved on the page.'],
            confirmLabel: 'Discard changes',
        });
    };

    const resolveVersion = (ref: VersionRef): {
        content: GraphContent;
        title: string;
        subtitle: string;
        reason: ReplaceWorkReason;
        label: string;
        exportSource: ExportSourceKind;
        revision?: number;
    } | null => {
        if (ref.kind === 'main') {
            const meta = mainMetaRef.current;
            return {
                content: mainContentRef.current,
                title: 'Graph saved on the page',
                subtitle: meta.publishedAt ? `Saved ${formatTimestamp(meta.publishedAt)}${meta.revision ? ` (version ${meta.revision})` : ''}.` : 'The graph currently stored in the block.',
                reason: 'restore-version',
                label: 'restoring the graph saved on the page',
                exportSource: 'main',
                revision: meta.revision || undefined,
            };
        }
        if (ref.kind === 'history') {
            const entry = historyEntriesRef.current.find((item) => item.id === ref.id);
            if (!entry) return null;
            return {
                content: entry.graph,
                title: entry.revision > 0 ? `Previous version ${entry.revision}` : 'Previous version',
                subtitle: `${entry.publishedAt ? `Saved ${formatTimestamp(entry.publishedAt)}, ` : ''}replaced ${formatTimestamp(entry.replacedAt)}.`,
                reason: 'restore-version',
                label: `restoring version ${entry.revision || ''}`.trim(),
                exportSource: 'history',
                revision: entry.revision || undefined,
            };
        }
        const backup = graphStorage.readBackups().find((item) => item.id === ref.id);
        if (!backup) return null;
        return {
            content: backup.graph,
            title: 'Local backup',
            subtitle: `${backup.label || backup.reason} - ${formatTimestamp(backup.createdAt)} (stored in this browser).`,
            reason: 'restore-backup',
            label: 'restoring a local backup',
            exportSource: 'backup',
        };
    };

    // VIEW: read-only, never changes anything.
    const viewVersion = (ref: VersionRef) => {
        const version = resolveVersion(ref);
        if (!version) {
            showInfoNotice('That version is no longer available.');
            return;
        }
        setPersistenceDialog({
            kind: 'view',
            title: version.title,
            subtitle: version.subtitle,
            content: version.content,
            exportRef: ref,
            restorable: true,
        });
    };

    // RESTORE: potentially destructive for WORK -> explicit confirmation.
    const requestRestoreVersion = (ref: VersionRef) => {
        const version = resolveVersion(ref);
        if (!version) {
            showInfoNotice('That version is no longer available.');
            return;
        }
        setPersistenceDialog({
            kind: 'confirm-replace',
            title: `Restore: ${version.title}?`,
            reason: version.reason,
            label: version.label,
            content: version.content,
            notes: [version.subtitle, 'The restored version becomes your working copy.', 'The page keeps its current graph until you click Save Graph.'],
            confirmLabel: 'Restore into working copy',
        });
    };

    const confirmReplaceDialog = (dialog: Extract<PersistenceDialogState, { kind: 'confirm-replace' }>) => {
        setPersistenceDialog(null);
        const stored = replaceWorkingGraph(dialog.content, dialog.reason, dialog.label);
        persistLog(dialog.reason === 'import' ? 'work-imported' : dialog.reason === 'discard' ? 'work-discarded' : 'work-restored', { reason: dialog.reason, stored });
        dialog.onDone?.();
        showInfoNotice(dialog.reason === 'discard'
            ? 'Changes discarded. Undo (Ctrl+Z) brings them back.'
            : 'Working copy replaced. Undo (Ctrl+Z) brings the previous one back.');
    };

    const downloadTextFile = (text: string, fileName: string): boolean => {
        try {
            const blob = new Blob([text], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = fileName;
            link.rel = 'noopener';
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            return true;
        } catch (error) {
            const message = (error as Error)?.message || String(error);
            persistLog('export-failed', { error: message });
            setPersistenceDialog({ kind: 'message', tone: 'error', title: 'Export failed', lines: [`The file could not be created: ${message}`] });
            return false;
        }
    };

    // EXPORT: an explicit, versioned file of ONE chosen state (working copy,
    // the page graph, a previous version or a backup) -- authored content
    // only, no compiled formula and no recovery/session metadata.
    const exportGraph = (ref: VersionRef | { kind: 'work' }) => {
        const resolved = ref.kind === 'work'
            ? { content: currentWorkContent(), exportSource: 'work' as ExportSourceKind, revision: undefined as number | undefined, label: 'working copy' }
            : (() => {
                const version = resolveVersion(ref);
                return version ? { content: version.content, exportSource: version.exportSource, revision: version.revision, label: version.title } : null;
            })();
        if (!resolved) {
            showInfoNotice('That version is no longer available.');
            return;
        }
        const now = Date.now();
        const doc = buildExportDocument(resolved.content, {
            source: resolved.exportSource,
            revision: resolved.revision,
            label: resolved.label,
            appVersion: PERSISTENCE_APP_VERSION,
            now,
        });
        const stamp = new Date(now).toISOString().slice(0, 16).replace(/[-:T]/g, '');
        const safeId = String(editorId).replace(/[^a-z0-9_-]+/gi, '').slice(0, 12) || 'graph';
        const fileName = `nodelogic-graph-${safeId}-${resolved.exportSource}${resolved.revision ? `-v${resolved.revision}` : ''}-${stamp}.json`;
        if (downloadTextFile(serializeExportDocument(doc), fileName)) {
            persistLog('exported', { source: resolved.exportSource, revision: resolved.revision, contentHash: doc.contentHash });
        }
    };

    // IMPORT: READ -> PARSE -> VALIDATE -> MIGRATE -> VERIFY (graphStore.
    // parseImportText) -> confirmation -> CHECKPOINT -> COMMIT into WORK.
    // A bad file never touches the current graph.
    const processImportText = (text: string, fileName: string) => {
        const result = parseImportText(text, { migrate: normalizeGraphContent });
        if (!result.ok || !result.content) {
            persistLog('import-validation-failed', { stage: result.stage, errors: result.errors });
            setPersistenceDialog({
                kind: 'message',
                tone: 'error',
                title: 'Import failed - nothing was changed',
                lines: [`File: ${fileName}`, ...result.errors, ...result.warnings.map((warning) => `Note: ${warning}`)],
            });
            return;
        }
        persistLog('import-validated', { sourceFormat: result.sourceFormat, contentHash: semanticHash(result.content), warnings: result.warnings.length });
        setPersistenceDialog({
            kind: 'confirm-replace',
            title: 'Import graph from file?',
            reason: 'import',
            label: `importing ${fileName}`,
            content: result.content,
            notes: [
                `File: ${fileName}${result.exportedAt ? ` (exported ${formatTimestamp(Date.parse(result.exportedAt))})` : ''}`,
                ...result.warnings,
                'The imported graph becomes your working copy.',
                'The page keeps its current graph until you click Save Graph.',
            ],
            confirmLabel: 'Import into working copy',
        });
    };

    const handleImportFile = (file: File | null | undefined) => {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => processImportText(typeof reader.result === 'string' ? reader.result : '', file.name);
        reader.onerror = () => {
            persistLog('import-validation-failed', { stage: 'read', error: String(reader.error?.message || reader.error) });
            setPersistenceDialog({ kind: 'message', tone: 'error', title: 'Import failed - nothing was changed', lines: [`The file "${file.name}" could not be read.`] });
        };
        reader.readAsText(file);
    };

    const handleHistoryLimitChange = (value: number) => {
        const next = clampHistoryLimit(value);
        setHistoryLimitState(next);
        onHistoryLimitChangeRef.current?.(next);
        persistLog('history-limit-changed', { limit: next, appliesAt: 'next Save Graph' });
    };

    // Startup conflict: WORK was based on a different MAIN than the page has
    // now. Neither side silently wins; the one not chosen is preserved.
    const resolveStartupConflict = (choice: 'work' | 'main') => {
        const conflict = startupConflict;
        if (!conflict) return;
        if (choice === 'work') {
            loadWorkingGraph(conflict.work.graph);
            // Re-store WORK so it is based on the MAIN the page has now.
            lastPersistedCanonicalRef.current = null;
            userTouchedRef.current = true;
            persistenceReadyRef.current = true;
            persistWorkNow('conflict-kept-working-copy');
        } else {
            if (!backupContent(conflict.work.graph, 'conflict-replaced', `Working copy from ${formatTimestamp(conflict.work.createdAt)} (not continued)`)) {
                setPersistenceDialog({
                    kind: 'message',
                    tone: 'error',
                    title: 'The working copy could not be backed up',
                    lines: ['Browser storage is full, so the working copy cannot be set aside safely.', 'Continue with the working copy, or export it first (Versions, import & export) and then choose the page version.'],
                });
                return;
            }
            const removed = graphStorage.remove(graphStorage.keys.work);
            if (removed.ok) workCoordinatorRef.current?.adoptStored(null);
            persistenceReadyRef.current = true;
            userTouchedRef.current = false;
            lastPersistedCanonicalRef.current = null;
            baselineCanonicalRef.current = canonicalGraphString(currentWorkContent());
        }
        persistLog('startup-conflict-resolved', { choice, reason: conflict.decision.reason });
        setStartupConflict(null);
        refreshBackups();
    };

    // Another tab stored WORK meanwhile: the user may take it over explicitly
    // (the other tab's copy is kept as a local backup first).
    const takeOverWorkingCopy = () => {
        const stored = graphStorage.readWork();
        if (stored.record && !backupContent(stored.record.graph, 'other-tab-replaced', `Working copy from another tab (${formatTimestamp(stored.record.createdAt)})`)) {
            setPersistenceDialog({ kind: 'message', tone: 'error', title: 'Could not take over', lines: ['The other tab’s working copy could not be backed up (browser storage is full), so it was not replaced.'] });
            return;
        }
        workCoordinatorRef.current?.adoptStored(graphStorage.readWorkStamp());
        lastPersistedCanonicalRef.current = null;
        workStatusRef.current = 'dirty';
        persistWorkNow('take-over');
        refreshBackups();
    };

    const currentRecovery = recoveryQueue.length > 0 ? recoveryQueue[0] : null;

    const restoreRecovery = (item: RecoveryDecision) => {
        if (!item.record) return;
        const stored = replaceWorkingGraph(item.record.graph, 'recovery', `restoring changes from ${formatTimestamp(item.record.createdAt)}`);
        // The snapshot may go only once WORK verifiably holds it.
        if (stored && lastPersistedCanonicalRef.current === canonicalGraphString(currentWorkContent())) {
            removeSnapshotKeys(item, 'restored');
        }
        persistLog('recovery-restored', { snapshotId: item.record.snapshotId, stored });
        setRecoveryQueue((queue) => queue.filter((entry) => entry.key !== item.key));
        showInfoNotice('Changes restored into your working copy. Undo (Ctrl+Z) brings the previous one back.');
    };

    // Not a decision: the snapshot stays exactly as it is and is evaluated
    // again on the next open.
    const postponeRecovery = (item: RecoveryDecision) => {
        persistLog('recovery-postponed', { snapshotId: item.record?.snapshotId });
        setRecoveryQueue((queue) => queue.filter((entry) => entry.key !== item.key));
    };

    const dismissRecovery = (item: RecoveryDecision) => {
        if (!item.record) return;
        const remembered = graphStorage.addDismissed(item.record.snapshotId, Date.now());
        // Dismissed content stays available as a local backup.
        const backedUp = backupContent(item.record.graph, 'dismissed-recovery', `Dismissed unsaved changes from ${formatTimestamp(item.record.createdAt)}`);
        if (backedUp) removeSnapshotKeys(item, 'dismissed');
        persistLog('recovery-dismissed', { snapshotId: item.record.snapshotId, remembered: remembered.ok, backedUp });
        setRecoveryQueue((queue) => queue.filter((entry) => entry.key !== item.key));
        refreshBackups();
    };

    const getDefaultNodeDataForTreeItem = (type: TreeItem['type']): CanvasElement['data'] => {
        switch (type) {
            case 'output':
                // New Output nodes already have the leading Element pin, so they
                // must not be reindexed by the migration.
                return { outputTargetElementPin: true };
            case 'array':
                return { arrayItemType: 'number', arrayItemSchema: [] };
            case 'chart-data':
                return { chartDataLabel: 'label', chartDataValue: 0, chartDataValueText: '0', chartDataTypeCarrier: false };
            case 'array-push':
            case 'array-pop':
            case 'array-remove-index':
            case 'array-replace-index':
                return { arrayItemType: 'number', arrayItemSchema: [] };
            case 'array-sort':
                return { arrayItemType: 'number', sortMode: 'number-asc', arraySortField: '' };
            case 'image-from-link':
                return { imageUrl: '' };
            case 'image-from-element':
                return { elementSelector: '' };
            case 'api-request':
                return { apiUrl: '', apiMethod: 'GET', apiHeaders: '', apiTimeout: 15000 };
            case 'api-status':
                return { apiUrl: '', apiMethod: 'GET', apiHeaders: '', apiTimeout: 15000 };
            case 'api-field':
                return { apiFieldPath: '', apiFieldType: 'string', apiFieldFallback: '' };
            case 'api-list-mapper':
                return {
                    apiListPath: '',
                    apiListValueField: 'value',
                    apiListMatchMode: 'auto',
                    apiListItemType: 'string',
                    apiListCustomNodeId: '',
                    apiListFieldMappings: [],
                    arrayItemType: 'string',
                    arrayItemSchema: [
                        {
                            id: 'value',
                            label: 'value',
                            type: 'string',
                        },
                    ],
                };
            case 'action-event':
                return { actionEventType: 'change', actionTargetId: '', actionTargetManualId: '', actionUseManualId: false };
            case 'action-block':
                return {};
            case 'action-required':
                return { actionRequired: true };
            case 'action-min':
                return { actionMin: 0 };
            case 'action-max':
                return { actionMax: 100 };
            case 'action-length':
                return { actionMinLength: 0, actionMaxLength: 0 };
            case 'action-regex':
                return { actionRegexPattern: '' };
            case 'action-add-class':
            case 'action-remove-class':
            case 'action-toggle-class':
                return { actionClassName: '' };
            case 'element-ref':
                return { selectedElement: '', elementUseManualId: false, customElementId: '' };
            case 'element-property':
                return {
                    elementProperty: '', elementPropertyUseManual: false, elementPropertyType: 'number', elementPropertyMode: 'single' as const,
                    selectedElement: '', elementUseManualId: false, customElementId: '',
                };
            case 'get-children':
                return {
                    getChildrenMode: 'all' as const, getChildrenReturnAs: 'children' as const,
                    selectedElement: '', elementUseManualId: false, customElementId: '',
                };
            case 'element-id':
                return { elementId: '', customOutputType: 'string' as const };
            // New action nodes
            case 'action-set-text':
            case 'action-set-html':
            case 'action-set-value':
                return { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '' };
            case 'action-set-attr':
                return { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '', actionAttrName: '' };
            case 'action-set-style':
                return { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '', actionStyleProperty: '' };
            case 'action-set-visibility':
                return { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '', actionVisibility: 'toggle' as const };
            case 'action-enable':
            case 'action-disable':
            case 'action-focus':
            case 'action-scroll-to':
                return { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '' };
            case 'action-notify':
                return { actionNotifyMessage: '', actionNotifyDuration: 3000 };
            case 'action-redirect':
                return { actionTargetManualId: '', actionRedirectTarget: '_self' as const };
            case 'action-trigger-event':
                return { actionTargetId: '', actionTargetUseManual: false, actionTargetManualId: '', actionEventName: '' };
            case 'action-if':
                return { actionIfCondition: false, valueText: '' };
            // New event nodes
            case 'event-hover':
                return { selectedElement: '', elementUseManualId: false, customElementId: '', eventHoverMode: 'enter' as const };
            case 'event-scroll':
                return { selectedElement: '', elementUseManualId: false, customElementId: '' };
            case 'event-page-load':
                return {};
            case 'event-timer':
                return { eventTimerInterval: 1000, eventTimerMode: 'interval' as const };
            case 'event-custom':
                return { eventCustomName: '' };
            case 'event-and':
                return { eventAndWindowMs: 5000 };
            case 'event-processor':
                return { passOnlyOnEvent: true };
            case 'fallback-event':
                return { fallbackEventValue: '', fallbackEventDurationMs: 3000 };
            case 'wait':
                return {};
            case 'raw-html':
                return { rawHtml: '<div class="nl-card">\n  <h3>Title</h3>\n  <p style="color: #334155">Text</p>\n</div>', rawHtmlSlots: [] };
            case 'set-parent':
                return { setParentPosition: 'end' };
            case 'clone-element':
                return { clonePlacement: 'after' };
            case 'elements-by-class':
                return { classNames: '' };
            case 'find-child':
                return { childSelector: '' };
            case 'debug-console-log':
            case 'debug-console-warn':
            case 'debug-message-log':
            case 'debug-message-warn':
                return { debugLabel: '', debugAudience: 'editors' as const };
            // Database: every operation defaults to the most restrictive
            // execution policy (editors of the page only) and, for writes,
            // to changing at most one row.
            case 'db-connect':
                return { dbConnectionId: 'wp', dbDatabase: '' };
            case 'db-table':
                return { dbTable: '' };
            case 'db-fields':
                return { dbFields: [] };
            case 'db-join':
                return { dbJoinType: 'inner' as const, dbJoinTable: '', dbJoinLeftColumn: '', dbJoinRightColumn: '', dbJoinFields: [] };
            case 'db-filter':
                return { dbFilterColumn: '', dbFilterOperator: 'eq' as const, dbFilterValue: '' };
            case 'db-sort':
                return { dbSortColumn: '', dbSortDirection: 'asc' as const };
            case 'db-select':
                return { dbLimit: 50, dbOffset: 0, dbExecutePolicy: 'editors' as const };
            case 'db-insert':
                return { dbColumns: [], dbExecutePolicy: 'editors' as const };
            case 'db-update':
                return { dbColumns: [], dbMaxRows: 1, dbExecutePolicy: 'editors' as const };
            case 'db-delete':
                return { dbMaxRows: 1, dbExecutePolicy: 'editors' as const };
            case 'form-data':
                return { selectedElement: '', elementUseManualId: false, customElementId: '' };
            case 'send-email':
                return { sendEmailRecipient: '', sendEmailSubject: '', sendEmailMessage: '', sendEmailAllowAnonymous: false };
            // New array nodes
            case 'array-map':
            case 'array-filter':
            case 'array-for-each':
            case 'array-collect':
            case 'array-merge':
            case 'array-unique':
            case 'array-find':
            case 'array-contains':
            case 'array-length':
                return { arrayItemType: 'number', arrayItemSchema: [] };
            case 'array-for-each-context':
                return { arrayItemType: 'number', arrayItemSchema: [], arrayContextMode: 'current', arrayContextBoundaryMode: 'empty' };
            case 'array-for-each-multi':
                return { arrayItemType: 'number', arrayItemSchema: [], arrayMultiCount: 2 };
            case 'array-reduce':
                return { arrayItemType: 'number', arrayItemSchema: [], arrayReduceOperation: 'sum' as const, arrayReduceInitial: '0' };
            default:
                return {};
        }
    };

    const handleDeleteMany = (elementIds: string[]) => {
        const ids = new Set(elementIds.filter((id) => id && id !== 'main-block'));
        if (ids.size === 0) return;
        // One undo step: both mutations below run in the same tick.
        // Drop the node's wires first, then recompute downstream value types
        // against the post-delete connection set — matching every other mutation
        // path so a node that fed a now-deleted source doesn't keep a stale type.
        const nextConnections = (connectionsRef.current || []).filter(
            (connection) => !ids.has(connection.fromId) && !ids.has(connection.toId)
        );
        setConnections(nextConnections);
        setElements((prev) =>
            updateElementValueTypes(prev.filter((element) => !ids.has(element.id)), nextConnections)
        );
        updateGroups((prev) => prev
            .map((group) => ({ ...group, memberIds: group.memberIds.filter((id) => !ids.has(id)) }))
            .filter((group) => group.memberIds.length > 0));
        const remaining = (elementsRef.current || []).find((element) => !ids.has(element.id) && element.id !== 'main-block');
        setSelected(remaining ? remaining.id : null);
        setSelectedIds(new Set(remaining ? [remaining.id] : []));
    };

    const handleDelete = (elementId: string) => handleDeleteMany([elementId]);

    const setSelection = (ids: string[], primary = ids[ids.length - 1] || null) => {
        const next = new Set(ids.filter(Boolean));
        selectedIdsRef.current = next;
        setSelectedIds(next);
        setSelected(primary);
    };

    const selectedEditableIds = () => Array.from(selectedIdsRef.current).filter((id) => id !== 'main-block');

    const graphClipboardRef = useRef<{ elements: CanvasElement[]; connections: Connection[] } | null>(null);
    const copySelected = async () => {
        const ids = new Set(selectedEditableIds());
        if (!ids.size) return;
        const copiedElements = elementsRef.current.filter((element) => ids.has(element.id));
        const copiedConnections = connectionsRef.current.filter((connection) => ids.has(connection.fromId) && ids.has(connection.toId));
        graphClipboardRef.current = { elements: copiedElements, connections: copiedConnections };
        try {
            await navigator.clipboard?.writeText(JSON.stringify({
                kind: 'nodelogic-graph-selection',
                elements: copiedElements,
                connections: copiedConnections,
            }));
        } catch { /* internal clipboard remains available */ }
        showInfoNotice(`${copiedElements.length} node${copiedElements.length === 1 ? '' : 's'} copied.`);
    };

    const pasteSelection = (payload = graphClipboardRef.current) => {
        if (!payload || payload.elements.length === 0) return;
        const canvasRect = canvasRef.current?.getBoundingClientRect();
        const cursorWorld = canvasRect
            ? { x: (lastCanvasPointRef.current.x - canvasRect.left - offsetXRef.current) / zoomRef.current, y: (lastCanvasPointRef.current.y - canvasRect.top - offsetYRef.current) / zoomRef.current }
            : null;
        const minX = Math.min(...payload.elements.map((element) => element.x));
        const minY = Math.min(...payload.elements.map((element) => element.y));
        const pasteDx = cursorWorld ? cursorWorld.x - minX : 32;
        const pasteDy = cursorWorld ? cursorWorld.y - minY : 32;
        const idMap = new Map<string, string>();
        const pastedElements = payload.elements.map((element) => {
            const nextId = makeLocalId();
            idMap.set(element.id, nextId);
            return {
                ...element,
                id: nextId,
                name: element.name,
                x: element.x + pasteDx,
                y: element.y + pasteDy,
                data: element.data ? JSON.parse(JSON.stringify(element.data)) : {},
            };
        });
        const pastedConnections = payload.connections
            .map((connection) => {
                const fromId = idMap.get(connection.fromId);
                const toId = idMap.get(connection.toId);
                return fromId && toId ? { ...connection, id: makeLocalId(), fromId, toId } : null;
            })
            .filter(Boolean) as Connection[];
        const nextElements = updateElementValueTypes([...elementsRef.current, ...pastedElements], [...connectionsRef.current, ...pastedConnections]);
        setConnections([...connectionsRef.current, ...pastedConnections]);
        setElements(nextElements);
        setSelection(pastedElements.map((element) => element.id), pastedElements[pastedElements.length - 1]?.id || null);
        graphClipboardRef.current = { elements: pastedElements, connections: pastedConnections };
    };

    const duplicateSelected = () => pasteSelection((() => {
        const ids = new Set(selectedEditableIds());
        return {
            elements: elementsRef.current.filter((element) => ids.has(element.id)),
            connections: connectionsRef.current.filter((connection) => ids.has(connection.fromId) && ids.has(connection.toId)),
        };
    })());

    const createGroupFromSelection = () => {
        const memberIds = selectedEditableIds();
        if (!memberIds.length) {
            showInfoNotice('Select at least one node first.');
            return;
        }
        const name = window.prompt('Group name', `Group ${groupsRef.current.length + 1}`)?.trim();
        if (!name) return;
        const description = window.prompt('Group description (optional)', '') || '';
        updateGroups((prev) => [...prev, {
            id: `group-${makeLocalId()}`,
            name,
            description,
            color: '#38bdf8',
            visible: true,
            showTerrain: true,
            memberIds,
        }]);
    };

    const boundsForMemberIds = (memberIds: string[], delta: { deltaX: number; deltaY: number } | null = null) => {
        const members = elements.filter((element) => memberIds.includes(element.id));
        if (!members.length) return null;
        const activeDragIds = elementDragRef.current?.elementIds || [];
        const positions = members.map((element) => ({
            element,
            x: element.x + (delta && (selectedIds.has(element.id) || activeDragIds.includes(element.id)) ? delta.deltaX : 0),
            y: element.y + (delta && (selectedIds.has(element.id) || activeDragIds.includes(element.id)) ? delta.deltaY : 0),
        }));
        const left = Math.min(...positions.map(({ x }) => x)) - 28;
        const top = Math.min(...positions.map(({ y }) => y)) - 46;
        const right = Math.max(...positions.map(({ element, x }) => x + getNodeWidth(element))) + 28;
        const bottom = Math.max(...positions.map(({ element, y }) => y + getNodeHeight(element))) + 28;
        return { left, top, width: Math.max(80, right - left), height: Math.max(60, bottom - top) };
    };

    const groupBounds = (group: GraphGroupLike) => boundsForMemberIds(group.memberIds);

    const goToGroup = (group: GraphGroupLike) => {
        const bounds = groupBounds(group);
        const canvasRect = canvasRef.current?.getBoundingClientRect();
        if (!bounds || !canvasRect) return;

        setOffsetX((canvasRect.width / 2) - ((bounds.left + (bounds.width / 2)) * zoom));
        setOffsetY((canvasRect.height / 2) - ((bounds.top + (bounds.height / 2)) * zoom));
    };

    const finishSelectionGesture = (points: Array<{ x: number; y: number }>) => {
        const canvasRect = canvasRef.current?.getBoundingClientRect();
        if (!canvasRect || points.length < 2) return;
        const insidePolygon = (x: number, y: number) => {
            let inside = false;
            for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
                const a = points[i];
                const b = points[j];
                const crosses = (a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 1e-9) + a.x;
                if (crosses) inside = !inside;
            }
            return inside;
        };
        const minX = Math.min(...points.map((point) => point.x));
        const maxX = Math.max(...points.map((point) => point.x));
        const minY = Math.min(...points.map((point) => point.y));
        const maxY = Math.max(...points.map((point) => point.y));
        const ids = elements
            .filter((element) => element.id !== 'main-block')
            .filter((element) => {
                const centerX = canvasRect.left + offsetX + (element.x + (getNodeWidth(element) / 2)) * zoom;
                const centerY = canvasRect.top + offsetY + (element.y + (getNodeHeight(element) / 2)) * zoom;
                return selectionGesture?.type === 'lasso'
                    ? insidePolygon(centerX, centerY)
                    : centerX >= minX && centerX <= maxX && centerY >= minY && centerY <= maxY;
            })
            .map((element) => element.id);
        setSelection(ids, ids[ids.length - 1] || null);
    };

    // A text selection left over from a drag that started on text (sidebar,
    // labels, the page behind the editor) turns the next press on it into a
    // native drag-and-drop, which swallows the mouseup: the node then keeps
    // following the pointer. Starting a canvas interaction clears it.
    const clearStrayTextSelection = () => {
        if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return;
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0 && !selection.isCollapsed) selection.removeAllRanges();
    };

    const handleMouseDown = (event: React.MouseEvent<HTMLElement>) => {
        if (event.button !== 0) {
            return;
        }

        const target = event.target as HTMLElement | null;
        if (
            target?.closest('.pin')
            || target?.closest('.input-control')
            || target?.closest('.delete-btn')
            || target?.closest('.api-list-mapper-scroll')
            || target?.closest('.nl-scroll-guard')
        ) {
            return;
        }

        if (isDraggingFromSidebarRef.current && draggedItemRef.current) {
            return;
        }

        clearStrayTextSelection();
        // The drag's own starting point (a lost release finishes at the last
        // point seen during THIS interaction, never an older one).
        pendingCanvasMouseRef.current = { x: event.clientX, y: event.clientY };

        const currentTarget = event.currentTarget as HTMLElement;
        const elementId = currentTarget?.dataset?.elementId;
        if (elementId) {
            const element = elementsRef.current.find((item) => item.id === elementId);
            if (!element) {
                return;
            }

            const additive = event.ctrlKey || event.metaKey || event.shiftKey;
            const currentIds = selectedIdsRef.current;
            // A selected node is the handle for the whole temporary
            // selection. Clicking it without a modifier must not collapse
            // the selection to one node before the drag starts.
            const dragExistingSelection = !additive && currentIds.size > 1 && currentIds.has(elementId);
            const nextIds = dragExistingSelection
                ? new Set(currentIds)
                : additive
                ? (currentIds.has(elementId)
                    ? new Set(Array.from(currentIds).filter((id) => id !== elementId))
                    : new Set([...currentIds, elementId]))
                : new Set([elementId]);
            if (!nextIds.size) nextIds.add(elementId);
            setSelection(Array.from(nextIds), elementId);
            setIsClick(true);
            setIsDraggingCanvasElement(true);
            isDraggingCanvasElementRef.current = true;
            setDraggedElementId(elementId);
            elementDragRef.current = {
                elementId,
                elementIds: Array.from(nextIds),
                startX: event.clientX,
                startY: event.clientY,
                positions: Object.fromEntries(
                    elementsRef.current
                        .filter((item) => nextIds.has(item.id))
                        .map((item) => [item.id, { x: item.x, y: item.y }])
                )
            };
            const nextDragDelta = { elementId, deltaX: 0, deltaY: 0 };
            dragElementDeltaRef.current = nextDragDelta;
            setDragElementDelta(nextDragDelta);
            return;
        }

        if (selectionTool) {
            setSelectionGesture({ type: selectionTool, points: [{ x: event.clientX, y: event.clientY }] });
            setIsPanning(false);
            isPanningRef.current = false;
            setSelected(null);
            return;
        }

        setIsPanning(true);
        isPanningRef.current = true;
        setIsClick(true);
        setSelection([]);
        lastPanPointRef.current = { x: event.clientX, y: event.clientY };
    };

    const handleMouseMove = (event: React.MouseEvent<HTMLElement>) => {
        // No button is down any more, yet a node drag / pan / wire drag is
        // still active: the release happened where we never saw it (outside
        // the window, or a native drag swallowed it). Finish it at the last
        // point seen WHILE dragging -- not where the pointer has wandered
        // since -- instead of letting the node keep following the pointer.
        if (
            event.buttons === 0
            && (isDraggingCanvasElementRef.current || isPanningRef.current || connectionInProgressRef.current)
        ) {
            const lastDragPoint = pendingCanvasMouseRef.current || { x: event.clientX, y: event.clientY };
            handleMouseUp({ clientX: lastDragPoint.x, clientY: lastDragPoint.y } as unknown as React.MouseEvent<HTMLElement>);
            return;
        }

        const nextPoint = { x: event.clientX, y: event.clientY };
        lastCanvasPointRef.current = nextPoint;
        pendingCanvasMouseRef.current = nextPoint;

        if (selectionGesture) {
            setSelectionGesture((current) => current ? { ...current, points: [...current.points, nextPoint] } : current);
            return;
        }

        if (draggedItemRef.current && isDraggingFromSidebarRef.current) {
            const drag = sidebarDragRef.current;
            if (drag) {
                const movedDistance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
                if (movedDistance >= 5) {
                    setDragPreview({ x: event.clientX, y: event.clientY, name: draggedItemRef.current.name });
                }
            }
        }

        if (isPanningRef.current) {
            const dx = event.clientX - lastPanPointRef.current.x;
            const dy = event.clientY - lastPanPointRef.current.y;
            if (dx !== 0 || dy !== 0) {
                setOffsetX((prev) => prev + dx);
                setOffsetY((prev) => prev + dy);
                setIsClick(false);
            }
            lastPanPointRef.current = nextPoint;
        }

        if (isDraggingCanvasElementRef.current && elementDragRef.current) {
            const drag = elementDragRef.current;
            const dx = (event.clientX - drag.startX) / zoomRef.current;
            const dy = (event.clientY - drag.startY) / zoomRef.current;
            if (dx !== 0 || dy !== 0) {
                const nextDragDelta = { elementId: drag.elementId, deltaX: dx, deltaY: dy };
                dragElementDeltaRef.current = nextDragDelta;
                setDragElementDelta(nextDragDelta);
                setIsClick(false);
            }
        }

        if (connectionInProgressRef.current) {
            const canvasEl = canvasRef.current;
            if (canvasEl) {
                const rect = canvasEl.getBoundingClientRect();
                const canvasPoint = {
                    x: event.clientX - rect.left,
                    y: event.clientY - rect.top,
                };
                setConnectionInProgress((prev) => prev ? { ...prev, x: canvasPoint.x, y: canvasPoint.y } : prev);
            }
        }
    };

    const handleWheel = (event: WheelEvent | React.WheelEvent<HTMLElement>) => {
        const target = event.target as HTMLElement | null;
        if (
            apiListMapperScrollLockRef.current
            || target?.closest('.api-list-mapper-scroll')
            || target?.closest('.nl-scroll-guard')
        ) {
            // Wheel started inside a scrollable node sub-panel (property list,
            // child list, ...). Let the browser scroll that element natively —
            // do not preventDefault and do not zoom the canvas.
            return;
        }

        event.preventDefault();

        if (isDraggingCanvasElementRef.current || isDraggingFromSidebarRef.current || connectionInProgressRef.current) {
            return;
        }

        const canvasEl = canvasRef.current;
        if (!canvasEl) {
            return;
        }

        const rect = canvasEl.getBoundingClientRect();
        const cursorX = event.clientX - rect.left;
        const cursorY = event.clientY - rect.top;
        const zoomFactor = event.deltaY < 0 ? 1.08 : 0.92;
        const nextZoom = Math.min(2.5, Math.max(0.35, zoomRef.current * zoomFactor));

        const worldX = (cursorX - offsetXRef.current) / zoomRef.current;
        const worldY = (cursorY - offsetYRef.current) / zoomRef.current;

        const nextOffsetX = cursorX - (worldX * nextZoom);
        const nextOffsetY = cursorY - (worldY * nextZoom);

        setZoom(nextZoom);
        setOffsetX(nextOffsetX);
        setOffsetY(nextOffsetY);
    };

    const handleMouseUp = (event: React.MouseEvent<HTMLElement>) => {
        const nextPoint = { x: event.clientX, y: event.clientY };

        if (selectionGesture) {
            const finalPoints = [...selectionGesture.points, nextPoint];
            finishSelectionGesture(finalPoints);
            setSelectionGesture(null);
            // Selection tools are one-shot. Keeping lasso active made the
            // next press on a selected node start another gesture.
            setSelectionTool(null);
            pendingCanvasMouseRef.current = nextPoint;
            return;
        }

        if (isDraggingCanvasElementRef.current && elementDragRef.current) {
            const drag = elementDragRef.current;
            const dx = (event.clientX - drag.startX) / zoomRef.current;
            const dy = (event.clientY - drag.startY) / zoomRef.current;
            if (dx !== 0 || dy !== 0) {
                setElements((prev) => prev.map((element) => {
                    const start = drag.positions[element.id];
                    return start ? { ...element, x: start.x + dx, y: start.y + dy } : element;
                }));
            }
            setDragElementDelta(null);
            dragElementDeltaRef.current = null;
            setIsDraggingCanvasElement(false);
            isDraggingCanvasElementRef.current = false;
            setDraggedElementId(null);
            elementDragRef.current = null;
        }

        if (connectionInProgressRef.current) {
            const connectionState = connectionInProgressRef.current;
            const pointerTarget = canvasRef.current?.ownerDocument.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
            const targetPinEl = pointerTarget?.closest('.pin') as HTMLElement | null;
            const targetElementId = targetPinEl?.dataset?.elementId || '';
            const targetPinId = targetPinEl?.dataset?.pinId || '';
            const targetPinType = targetPinId.startsWith('input-')
                ? 'input'
                : targetPinId.startsWith('output-')
                    ? 'output'
                    : null;
            const targetPinIndex = targetPinType
                ? Number.parseInt(targetPinId.replace(/^(input|output)-/, ''), 10)
                : -1;

            let sourceElementId = connectionState.elementId;
            let sourcePinIndex = connectionState.pinIndex;
            let destinationElementId = '';
            let destinationPinIndex = -1;

            if (targetPinType === 'input' && connectionState.pinType === 'output') {
                destinationElementId = targetElementId;
                destinationPinIndex = targetPinIndex;
            } else if (targetPinType === 'output' && connectionState.pinType === 'input') {
                sourceElementId = targetElementId;
                sourcePinIndex = targetPinIndex;
                destinationElementId = connectionState.elementId;
                destinationPinIndex = connectionState.pinIndex;
            }

            const sourceElement = elementsRef.current.find((element) => element.id === sourceElementId) || null;
            const destinationElement = elementsRef.current.find((element) => element.id === destinationElementId) || null;

            const canCompleteConnection =
                Boolean(targetPinEl)
                && Boolean(targetPinType)
                && Boolean(sourceElement)
                && Boolean(destinationElement)
                && sourceElementId !== destinationElementId
                && sourcePinIndex >= 0
                && destinationPinIndex >= 0;

            if (canCompleteConnection && sourceElement && destinationElement) {
                const sourceValueType = getOutputPinType(sourceElement, sourcePinIndex);
                const targetAcceptedTypes = getAcceptedTypesForPin(destinationElement, destinationPinIndex);

                // Validate case-default connections to switch/switch-branch
                if (sourceElement.type === 'case-default' && (destinationElement.type === 'switch' || destinationElement.type === 'switch-branch')) {
                    // case-default can only connect to the last available case slot
                    const existingCaseConnections = connectionsRef.current
                        .filter(c => c.toId === destinationElementId && c.toInput.startsWith('input') && getInputIndex(c.toInput) >= (destinationElement.type === 'switch' ? 1 : 2))
                        .sort((a, b) => getInputIndex(a.toInput) - getInputIndex(b.toInput));
                    
                    const lastOccupiedIndex = existingCaseConnections.length > 0 
                        ? Math.max(...existingCaseConnections.map(c => getInputIndex(c.toInput)))
                        : (destinationElement.type === 'switch' ? 0 : 1);
                    
                    const expectedNextIndex = lastOccupiedIndex + 1;
                    
                    if (destinationPinIndex !== expectedNextIndex) {
                        showInfoNotice('Case Default can only connect to the last available case slot.');
                        clearConnectionDrag(false);
                        return;
                    }
                }

                if (arePinTypesCompatible(sourceValueType, targetAcceptedTypes)) {
                    const nextConnections = connectionsRef.current.filter((connection) => (
                        connection.toId !== destinationElementId || connection.toInput !== `input${destinationPinIndex}`
                    ));

                    nextConnections.push({
                        id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                        fromId: sourceElementId,
                        fromOutput: `output${sourcePinIndex}`,
                        toId: destinationElementId,
                        toInput: `input${destinationPinIndex}`,
                        valueType: sourceValueType || 'number',
                        connectionType: 'normal',
                    });

                    syncConnectionsAndTypes(nextConnections);
                    clearConnectionDrag(false);
                } else {
                    showInfoNotice(`Cannot connect ${sourceValueType || 'unknown'} output to this pin.`);
                    clearConnectionDrag(false);
                }
            } else {
                clearConnectionDrag(false);
            }
        }

        if (isPanningRef.current) {
            setIsPanning(false);
            isPanningRef.current = false;
        }

        finishSidebarDrag(event.clientX, event.clientY);
        pendingCanvasMouseRef.current = nextPoint;
    };
    // The window-level mouseup listener (registered once) ends canvas
    // interactions released outside the canvas through the latest handler.
    canvasMouseUpRef.current = handleMouseUp;

    // ── AI assistant bridge ──────────────────────────────────────────────────
    // A small, versioned API other plugins (NodeLogic PRO's AI assistant) use
    // to read the graph, the node catalog and the page elements, and to
    // replace the WORKING copy after the user confirmed a proposal. It only
    // ever goes through the same path as Import (strict validation, the
    // editor's normalizer, a backup + one undo step); MAIN changes only via
    // Save Graph. Page graph editors only (not the template/custom-node ones).
    const aiBridgeImplRef = useRef<any>(null);
    aiBridgeImplRef.current = {
        getGraph: () => JSON.parse(JSON.stringify(currentWorkContent())),
        getPageElements: () => (detectedElementsRef.current || []).map((item) => ({
            id: item.id,
            type: item.type,
            name: item.name,
            outputs: Array.isArray(item.outputs) ? item.outputs.map((output) => ({ name: output.name, type: output.type })) : [],
        })),
        describeElement: (element: CanvasElement) => {
            const safe = (fn: () => any, fallback: any) => {
                try { return fn(); } catch (error) { return fallback; }
            };
            const inputCount = Math.max(0, Number(safe(() => getInputCount(element), 0)) || 0);
            // These nodes grow a new input pin for every wired one (the listed pins are the minimum).
            const dynamicInputs = ['calculation', 'bool-count', 'switch', 'switch-branch', 'main'].includes(String(element.type));
            const outputCount = Math.max(0, Number(safe(() => getOutputCount(element), 0)) || 0);
            return {
                ...(dynamicInputs ? { dynamicInputs: true } : {}),
                inputs: Array.from({ length: Math.min(inputCount, 64) }, (_, index) => ({
                    pin: `input${index}`,
                    label: String(safe(() => getInputLabel(element, index), '') || ''),
                    accepts: safe(() => getAcceptedTypesForPin(element, index), []),
                })),
                outputs: Array.from({ length: Math.min(outputCount, 64) }, (_, index) => ({
                    pin: `output${index}`,
                    label: String(safe(() => getOutputLabel(element, index), '') || ''),
                    type: safe(() => getOutputPinType(element, index), undefined) || null,
                })),
            };
        },
        getNodeCatalog: () => {
            const nodes: any[] = [];
            const seenTypes = new Set<string>();
            const walk = (items: TreeItem[], path: string[]) => {
                (Array.isArray(items) ? items : []).forEach((item) => {
                    if (!item) return;
                    if (item.type === 'folder') {
                        walk((item.children || []) as TreeItem[], [...path, item.name]);
                        return;
                    }
                    const key = item.customNodeId ? `custom-node:${item.customNodeId}` : String(item.type);
                    if (seenTypes.has(key)) return;
                    seenTypes.add(key);
                    let sample: CanvasElement | null = null;
                    try { sample = createElementFromTreeItem(item, 0, 0); } catch (error) { sample = null; }
                    const pins = sample ? aiBridgeImplRef.current.describeElement(sample) : { inputs: [], outputs: [] };
                    nodes.push({
                        type: item.type,
                        name: item.name,
                        category: path.join(' / '),
                        ...(item.customNodeId ? { customNodeId: item.customNodeId } : {}),
                        locked: Boolean(isNodeLockedForCurrentPlan(item)),
                        defaultData: sample ? JSON.parse(JSON.stringify(sample.data || {})) : {},
                        ...(pins.dynamicInputs ? { dynamicInputs: true } : {}),
                        inputs: pins.inputs,
                        outputs: pins.outputs,
                    });
                });
            };
            walk(sidebarTreeData as TreeItem[], []);
            return nodes;
        },
        inspectGraph: (content: any) => {
            const result: Record<string, any> = {};
            const list = Array.isArray(content?.elements) ? content.elements : [];
            const proposalConnections = (Array.isArray(content?.connections) ? content.connections : [])
                .filter((c: any) => c && typeof c.fromId === 'string' && typeof c.toId === 'string') as Connection[];
            let typed = list.slice(0, 2000)
                .filter((raw: any) => raw && typeof raw.id === 'string' && typeof raw.type === 'string')
                .map((raw: any) => ({ x: 0, y: 0, name: '', ...raw, data: (raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)) ? raw.data : {} } as CanvasElement));
            // Output pin types come from valueType, which the editor computes only
            // for nodes on the canvas. Compute it for the proposal too (a few
            // passes so types flow along wires), or String Constant / Number To
            // String look like numbers and every "text + zł" wire is rejected.
            for (let pass = 0; pass < 3; pass += 1) {
                try { typed = updateElementValueTypes(typed, proposalConnections); } catch (error) { break; }
            }
            typed.forEach((element) => {
                result[element.id] = { type: element.type, ...aiBridgeImplRef.current.describeElement(element) };
            });
            return result;
        },
        applyGraph: (raw: any, options?: { label?: string }) => {
            const label = String(options?.label || 'AI assistant graph').slice(0, 120);
            // normalizeSnapshot() would drop groups, so only the JSON text is parsed here;
            // validateGraphContent + normalizeGraphContent do the rest (as Import does).
            let state: any = raw;
            if (typeof state === 'string') {
                try { state = JSON.parse(state); } catch (error) { state = null; }
            }
            if (!state || typeof state !== 'object' || Array.isArray(state)) {
                return { ok: false, errors: ['The proposed graph is not a valid graph.'], warnings: [] };
            }
            state = { elements: state.elements, connections: state.connections, customNodeUi: state.customNodeUi ?? null, groups: Array.isArray(state.groups) ? state.groups : [] };
            const validation = validateGraphContent(state, { strict: true });
            if (!validation.ok || !validation.content) {
                persistLog('import-validation-failed', { source: 'ai-assistant', errors: validation.errors });
                return { ok: false, errors: validation.errors, warnings: validation.warnings };
            }
            let content: GraphContent;
            try {
                content = normalizeGraphContent(validation.content);
            } catch (error) {
                return { ok: false, errors: [`The proposed graph could not be converted: ${(error as Error)?.message || String(error)}`], warnings: validation.warnings };
            }
            const stored = replaceWorkingGraph(content, 'import', label);
            showInfoNotice('AI proposal applied to the working copy. Undo restores the previous graph; Save Graph publishes it.');
            return { ok: true, stored: stored !== false, errors: [], warnings: validation.warnings };
        },
    };

    useEffect(() => {
        if (typeof window === 'undefined' || !persistenceEnabled) return undefined;
        const host = window as any;
        const bridge = host.nodelogicGraphEditorBridge && typeof host.nodelogicGraphEditorBridge === 'object'
            ? host.nodelogicGraphEditorBridge
            : (host.nodelogicGraphEditorBridge = { version: 1, editors: {} as Record<string, any>, activeEditorId: '' });
        if (!bridge.editors || typeof bridge.editors !== 'object') bridge.editors = {};
        const api = {
            editorId,
            host: isGutenbergHost ? 'gutenberg' : 'elementor',
            getGraph: () => aiBridgeImplRef.current.getGraph(),
            getPageElements: () => aiBridgeImplRef.current.getPageElements(),
            getNodeCatalog: () => aiBridgeImplRef.current.getNodeCatalog(),
            inspectGraph: (content: unknown) => aiBridgeImplRef.current.inspectGraph(content),
            applyGraph: (content: unknown, options?: { label?: string }) => aiBridgeImplRef.current.applyGraph(content, options),
        };
        bridge.editors[editorId] = api;
        bridge.activeEditorId = editorId;
        try { window.dispatchEvent(new CustomEvent('nodelogic:graph-editor-ready', { detail: { editorId } })); } catch (error) { /* old browsers */ }
        return () => {
            if (bridge.editors[editorId] === api) {
                delete bridge.editors[editorId];
                if (bridge.activeEditorId === editorId) {
                    bridge.activeEditorId = Object.keys(bridge.editors).pop() || '';
                }
                try { window.dispatchEvent(new CustomEvent('nodelogic:graph-editor-closed', { detail: { editorId } })); } catch (error) { /* old browsers */ }
            }
        };
    }, [editorId, persistenceEnabled]);

    return (

        <div
            className="graph-editor"
            ref={editorRootRef}
            tabIndex={-1}
            onDragStart={(event) => {
                const target = event.target as HTMLElement | null;
                if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
                event.preventDefault();
            }}
        >
            {persistenceEnabled && startupConflict && (
                <PersistenceDialogFrame
                    title="Your working copy differs from the graph saved on the page"
                    tone="warning"
                    actions={(
                        <>
                            <button type="button" style={dialogButtonStyle('secondary')} onClick={() => resolveStartupConflict('main')}>
                                Use the page version
                            </button>
                            <button type="button" data-autofocus="true" style={dialogButtonStyle('primary')} onClick={() => resolveStartupConflict('work')}>
                                Continue with my working copy
                            </button>
                        </>
                    )}
                >
                    <p style={{ marginTop: 0 }}>
                        {startupConflict.decision.reason === 'published-not-saved'
                            ? 'These changes were saved to the block with Save Graph, but the page itself was not updated afterwards - or the page graph was changed since.'
                            : 'The graph saved on the page changed after you started this working copy (for example: edited in another browser, restored from a page revision, or the page was not updated after Save Graph).'}
                    </p>
                    <p>
                        Working copy stored in this browser: <strong>{formatTimestamp(startupConflict.work.createdAt)}</strong>.
                        {' '}Page graph: <strong>{mainInfo.publishedAt ? formatTimestamp(mainInfo.publishedAt) : 'saved by an earlier editor version'}</strong>.
                    </p>
                    <div style={{ fontWeight: 600, margin: '8px 0 4px' }}>Your working copy compared with the page graph:</div>
                    <DiffSummaryList diff={startupConflict.diff} />
                    <div style={{ margin: '10px 0' }}>
                        <GraphVersionPreview content={startupConflict.work.graph} compareTo={mainContentRef.current} height={200} />
                    </div>
                    <p>
                        Nothing is lost either way: the page graph stays on the page until you click Save Graph, and a working copy you do not continue with is kept as a local backup (Versions, import &amp; export).
                    </p>
                </PersistenceDialogFrame>
            )}
            {persistenceEnabled && !startupConflict && currentRecovery && currentRecovery.record && (
                <PersistenceDialogFrame
                    title="Unsaved changes found"
                    tone="warning"
                    actions={(
                        <>
                            <button type="button" style={dialogButtonStyle('secondary')} onClick={() => postponeRecovery(currentRecovery)} title="Keep the snapshot and ask again next time the editor opens">
                                Decide later
                            </button>
                            <button type="button" style={dialogButtonStyle('secondary')} onClick={() => dismissRecovery(currentRecovery)}>
                                Dismiss
                            </button>
                            <button type="button" data-autofocus="true" style={dialogButtonStyle('primary')} onClick={() => restoreRecovery(currentRecovery)}>
                                Restore these changes
                            </button>
                        </>
                    )}
                >
                    <p style={{ marginTop: 0 }}>
                        {currentRecovery.legacy
                            ? 'An unsaved draft left by the previous version of the editor'
                            : 'A snapshot from an editing session that did not close normally'}
                        {' '}(<strong>{formatTimestamp(currentRecovery.record.createdAt)}</strong>) contains changes that are not in your working copy or in the graph saved on the page.
                    </p>
                    <p style={{ color: '#94a3b8' }}>Why this is shown: {currentRecovery.reason}.</p>
                    <div style={{ fontWeight: 600, margin: '8px 0 4px' }}>Compared with your working copy:</div>
                    {currentRecovery.diffVsWork && <DiffSummaryList diff={currentRecovery.diffVsWork} />}
                    <div style={{ fontWeight: 600, margin: '8px 0 4px' }}>Compared with the graph saved on the page:</div>
                    {currentRecovery.diffVsMain && <DiffSummaryList diff={currentRecovery.diffVsMain} />}
                    <div style={{ margin: '10px 0' }}>
                        <GraphVersionPreview content={currentRecovery.record.graph} compareTo={currentWorkContent()} height={200} />
                    </div>
                    <p>
                        <strong>Restore</strong> makes this snapshot your working copy; your current working copy is kept as a local backup and Undo brings it back. The page is not changed until you click Save Graph.
                        {' '}<strong>Dismiss</strong> keeps the snapshot as a local backup and stops asking about it. <strong>Decide later</strong> changes nothing and asks again next time.
                    </p>
                    {recoveryQueue.length > 1 && <p>{recoveryQueue.length - 1} more snapshot{recoveryQueue.length > 2 ? 's' : ''} after this one.</p>}
                </PersistenceDialogFrame>
            )}
            {persistenceDialog && persistenceDialog.kind === 'view' && (
                <PersistenceDialogFrame
                    title={persistenceDialog.title}
                    onClose={() => setPersistenceDialog(null)}
                    width={860}
                    actions={(
                        <>
                            <button type="button" style={dialogButtonStyle('secondary')} onClick={() => exportGraph(persistenceDialog.exportRef)}>
                                Export
                            </button>
                            {persistenceDialog.restorable && (
                                <button type="button" style={dialogButtonStyle('secondary')} onClick={() => requestRestoreVersion(persistenceDialog.exportRef)}>
                                    Restore…
                                </button>
                            )}
                            <button type="button" data-autofocus="true" style={dialogButtonStyle('primary')} onClick={() => setPersistenceDialog(null)}>
                                Close
                            </button>
                        </>
                    )}
                >
                    <p style={{ marginTop: 0 }}>{persistenceDialog.subtitle} Viewing never changes anything.</p>
                    <GraphVersionPreview content={persistenceDialog.content} compareTo={currentWorkContent()} height={320} />
                    <div style={{ fontWeight: 600, margin: '10px 0 4px' }}>This version compared with your working copy:</div>
                    <DiffSummaryList diff={diffGraphs(currentWorkContent(), persistenceDialog.content)} emptyText="Identical to your working copy." />
                </PersistenceDialogFrame>
            )}
            {persistenceDialog && persistenceDialog.kind === 'confirm-replace' && (
                <PersistenceDialogFrame
                    title={persistenceDialog.title}
                    tone="warning"
                    onClose={() => setPersistenceDialog(null)}
                    actions={(
                        <>
                            <button type="button" style={dialogButtonStyle('secondary')} onClick={() => setPersistenceDialog(null)}>
                                Cancel
                            </button>
                            <button type="button" data-autofocus="true" style={dialogButtonStyle('primary')} onClick={() => confirmReplaceDialog(persistenceDialog)}>
                                {persistenceDialog.confirmLabel}
                            </button>
                        </>
                    )}
                >
                    {persistenceDialog.notes.filter(Boolean).map((note, index) => (
                        <p key={index} style={{ margin: index === 0 ? '0 0 6px' : '0 0 6px' }}>{note}</p>
                    ))}
                    {unsavedChanges && persistenceDialog.reason !== 'discard' && (
                        <p style={{ color: '#fbbf24', fontWeight: 600 }}>
                            Your working copy has unpublished changes. They will be replaced (kept as a local backup; Undo brings them back).
                        </p>
                    )}
                    <div style={{ fontWeight: 600, margin: '8px 0 4px' }}>What changes in your working copy:</div>
                    <DiffSummaryList diff={diffGraphs(currentWorkContent(), persistenceDialog.content)} emptyText="Nothing - your working copy already matches." />
                    <div style={{ margin: '10px 0' }}>
                        <GraphVersionPreview content={persistenceDialog.content} compareTo={currentWorkContent()} height={200} />
                    </div>
                    <p style={{ color: '#94a3b8' }}>Your current working copy is saved as a local backup first, and Undo (Ctrl+Z) brings it back.</p>
                </PersistenceDialogFrame>
            )}
            {persistenceDialog && persistenceDialog.kind === 'message' && (
                <PersistenceDialogFrame
                    title={persistenceDialog.title}
                    tone={persistenceDialog.tone === 'error' ? 'error' : 'default'}
                    onClose={() => setPersistenceDialog(null)}
                    width={560}
                    actions={(
                        <button type="button" data-autofocus="true" style={dialogButtonStyle('primary')} onClick={() => setPersistenceDialog(null)}>
                            Close
                        </button>
                    )}
                >
                    {persistenceDialog.lines.map((line, index) => (
                        <p key={index} style={{ margin: '0 0 6px' }}>{line}</p>
                    ))}
                </PersistenceDialogFrame>
            )}
            {persistenceEnabled && (
                <input
                    ref={importFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    aria-hidden="true"
                    tabIndex={-1}
                    onChange={(event) => {
                        const file = event.target.files && event.target.files[0];
                        // Reset so choosing the same file again still fires.
                        event.target.value = '';
                        handleImportFile(file);
                    }}
                />
            )}
            {floatingNotice && (
                <div
                    style={{
                        position: 'fixed',
                        top: '12px',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        zIndex: 7000,
                        width: 'min(760px, calc(100vw - 32px))',
                        pointerEvents: 'none',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: '#1f2937',
                        color: '#fbbf24',
                        border: '1px solid #374151',
                        fontSize: '12px',
                        lineHeight: '1.4',
                        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.35)',
                    }}
                >
                    {floatingNotice}
                </div>
            )}
            <div className="nl-toolbox open">
                    <div className="nl-toolbox-panel">
                        <div className="nl-graph-title">Logic Graph Editor</div>
                        <button type="button" title="Copy selected nodes (Ctrl+C)" aria-label="Copy selected nodes" onClick={() => { void copySelected(); }}>⧉<kbd>Ctrl+C</kbd></button>
                        <button type="button" title="Paste nodes at cursor (Ctrl+V)" aria-label="Paste nodes" onClick={() => pasteSelection()}>▣<kbd>Ctrl+V</kbd></button>
                        <button type="button" title="Duplicate selected nodes (Ctrl+D)" aria-label="Duplicate selected nodes" onClick={duplicateSelected}>⧇<kbd>Ctrl+D</kbd></button>
                        <button type="button" onClick={() => {
                            if (selectedIdsRef.current.size && window.confirm('Delete the selected nodes?')) handleDeleteMany(selectedEditableIds());
                        }}>⌫<kbd>Ctrl+X</kbd></button>
                        <button type="button" title="Box select" aria-label="Box select" className={selectionTool === 'box' ? 'active' : ''} onClick={() => setSelectionTool((tool) => tool === 'box' ? null : 'box')}>□</button>
                        <button type="button" title="Lasso select" aria-label="Lasso select" className={selectionTool === 'lasso' ? 'active' : ''} onClick={() => setSelectionTool((tool) => tool === 'lasso' ? null : 'lasso')}>⌁</button>
                        <button type="button" title="Select and move a whole group" aria-label="Group select" className={selectionTool === 'group' ? 'active' : ''} onClick={() => setSelectionTool((tool) => tool === 'group' ? null : 'group')}>◉</button>
                        <button type="button" title="Create group from selected nodes" aria-label="Create group" onClick={createGroupFromSelection}>◎</button>
                        <button type="button" title="Groups" aria-label="Groups" className={groupPanelOpen ? 'active' : ''} onClick={() => setGroupPanelOpen((open) => !open)}>☷</button>
                        {onRequestClose && <button type="button" className="nl-toolbox-close" title="Close graph editor" aria-label="Close graph editor" onClick={onRequestClose}>×</button>}
                        {groupPanelOpen && !selectedGroupId && (
                            <div className="nl-group-list">
                                <div className="nl-group-list-title">Groups</div>
                                {groups.length === 0 && <div className="nl-group-empty">No groups yet</div>}
                                {groups.map((group) => (
                                    <button type="button" key={group.id} onClick={() => setSelectedGroupId(group.id)}>
                                        <span className="nl-group-dot" style={{ background: group.color || '#38bdf8' }} />{group.name}
                                    </button>
                                ))}
                            </div>
                        )}
                        {groupPanelOpen && selectedGroupId && (() => {
                            const group = groups.find((item) => item.id === selectedGroupId);
                            if (!group) return null;
                            return (
                                <div className="nl-group-settings">
                                    <div className="nl-group-settings-head"><span>Group settings</span><button type="button" onClick={() => setSelectedGroupId(null)}>×</button></div>
                                    <input value={group.name} onChange={(event) => updateGroups((prev) => prev.map((item) => item.id === group.id ? { ...item, name: event.target.value } : item))} />
                                    <textarea value={group.description || ''} placeholder="Description" onChange={(event) => updateGroups((prev) => prev.map((item) => item.id === group.id ? { ...item, description: event.target.value } : item))} />
                                    <label><input type="color" value={group.color || '#38bdf8'} onChange={(event) => updateGroups((prev) => prev.map((item) => item.id === group.id ? { ...item, color: event.target.value } : item))} /> Terrain color</label>
                                    <label><input type="checkbox" checked={group.visible !== false} onChange={(event) => updateGroups((prev) => prev.map((item) => item.id === group.id ? { ...item, visible: event.target.checked } : item))} /> Show group</label>
                                    <button type="button" className="nl-group-go-to" onClick={() => goToGroup(group)}>Go to</button>
                                    <button type="button" onClick={() => { updateGroups((prev) => prev.filter((item) => item.id !== group.id)); setSelectedGroupId(null); }}>Remove group</button>
                                </div>
                            );
                        })()}
                    </div>
            </div>
            <div className={`sidebar ${sidebarOpen ? 'open' : 'closed'}`}>
                <button className="toggle-btn" onClick={() => setSidebarOpen(!sidebarOpen)}>
                    {sidebarOpen ? '\u25C0' : '\u25B6'}
                </button>
                {sidebarOpen && (
                    <div className="tree-container">
                        {(() => {
                            // Node title: rename the single selected node. The
                            // title is only a label (canvas header, groups,
                            // element lists); it never changes what the node does.
                            const ids = Array.from(selectedIds).filter((id) => id !== 'main-block');
                            if (ids.length !== 1) return null;
                            const node = elements.find((item) => item.id === ids[0]);
                            if (!node) return null;
                            return (
                                <div className="nl-node-title-editor" style={{ padding: '10px 14px 12px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                                    <label htmlFor="nl-node-title-input" style={{ display: 'block', color: '#cfd8dc', fontSize: '12px', marginBottom: '6px' }}>
                                        Node title <span style={{ color: '#64748b' }}>({node.type})</span>
                                    </label>
                                    <input
                                        id="nl-node-title-input"
                                        type="text"
                                        className="input-control"
                                        value={String(node.name ?? '')}
                                        maxLength={120}
                                        onFocus={(event) => { event.currentTarget.dataset.previousTitle = String(node.name ?? ''); }}
                                        onChange={(event) => {
                                            const value = event.target.value;
                                            setElements((prev) => prev.map((item) => (item.id === node.id ? { ...item, name: value } : item)));
                                        }}
                                        onBlur={(event) => {
                                            // An empty title would leave a blank node header: keep the previous one.
                                            if (event.target.value.trim() === '') {
                                                const previous = event.currentTarget.dataset.previousTitle || node.type;
                                                setElements((prev) => prev.map((item) => (item.id === node.id ? { ...item, name: previous } : item)));
                                            }
                                        }}
                                        onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }}
                                        style={{ width: '100%', boxSizing: 'border-box' }}
                                    />
                                </div>
                            );
                        })()}
                        <div style={{ padding: '10px 14px 12px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                            <input
                                type="text"
                                className="input-control"
                                value={sidebarSearch}
                                onChange={(e) => setSidebarSearch(e.target.value)}
                                placeholder="Search nodes..."
                                style={{ width: '100%', boxSizing: 'border-box' }}
                            />
                        </div>
                        {visibleSidebarTreeData.map((item) => (
                            <TreeNode
                                key={item.id}
                                item={item}
                                expandedFolders={expandedFolders}
                                onToggleFolder={handleTreeToggleFolder}
                                onStartDrag={handleTreeStartDrag}
                                isLockedNode={isNodeLockedForCurrentPlan}
                                onLockedNodeClick={(lockedItem) => {
                                    showInfoNotice(`"${lockedItem.name}" is unavailable in this context.`);
                                }}
                            />
                        ))}
                        <div style={{ padding: '16px', borderTop: '1px solid #ddd', marginTop: '8px' }}>
                            <div style={{ color: '#cfd8dc', fontSize: '12px', marginBottom: '8px', lineHeight: '1.3' }}>
                                Features: <strong>unlocked</strong>
                            </div>

                            {!templateMode && !customNodeMode && (
                                <button
                                    onClick={handlePublish}
                                    disabled={Boolean(startupConflict)}
                                    style={{
                                        ...buttonStyle,
                                        backgroundColor: hasDynamicInputGapErrors ? '#9e9e9e' : '#4caf50',
                                        cursor: hasDynamicInputGapErrors ? 'not-allowed' : 'pointer',
                                        opacity: hasDynamicInputGapErrors ? 0.85 : 1
                                    }}
                                    title={hasDynamicInputGapErrors ? 'Fix dynamic input gaps before saving.' : 'Save the working copy to the block (publishes it to the page when the page is updated)'}
                                >
                                    Save Graph
                                </button>
                            )}
                            {!templateMode && !customNodeMode && onCompile && (
                                <button
                                    onClick={() => { void handleCompile(); }}
                                    disabled={Boolean(startupConflict || hasDynamicInputGapErrors)}
                                    style={{ ...buttonStyle, marginTop: '6px', backgroundColor: compileStatus === 'compiled' ? '#15803d' : compileStatus === 'error' ? '#b91c1c' : '#2563eb' }}
                                    title="Validate and compile this graph into the server-side runtime artifact"
                                >
                                    {compileStatus === 'compiled' ? '✓ Compiled' : compileStatus === 'new' ? 'Compile changes' : compileStatus === 'error' ? 'Compile failed' : 'Compile Graph'}
                                </button>
                            )}

                            {/* Undo / Redo (undoRedoVersion re-renders these when only the stacks change) */}
                            <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }} data-undo-version={undoRedoVersion}>
                                <button
                                    onClick={handleUndo}
                                    disabled={undoStackRef.current.length === 0}
                                    style={{ ...buttonStyle, marginTop: 0, flex: 1, backgroundColor: undoStackRef.current.length === 0 ? '#1e293b' : '#334155', color: undoStackRef.current.length === 0 ? '#64748b' : '#f8fafc', cursor: undoStackRef.current.length === 0 ? 'not-allowed' : 'pointer', opacity: undoStackRef.current.length === 0 ? 0.7 : 1 }}
                                    title="Undo (Ctrl+Z)"
                                >
                                    ↩ Undo
                                </button>
                                <button
                                    onClick={handleRedo}
                                    disabled={redoStackRef.current.length === 0}
                                    style={{ ...buttonStyle, marginTop: 0, flex: 1, backgroundColor: redoStackRef.current.length === 0 ? '#1e293b' : '#334155', color: redoStackRef.current.length === 0 ? '#64748b' : '#f8fafc', cursor: redoStackRef.current.length === 0 ? 'not-allowed' : 'pointer', opacity: redoStackRef.current.length === 0 ? 0.7 : 1 }}
                                    title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
                                >
                                    ↪ Redo
                                </button>
                            </div>

                            {hasDynamicInputGapErrors && !templateMode && !customNodeMode && (
                                <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '4px', lineHeight: '1.35' }}>
                                    {Object.values(dynamicInputGapErrors)[0]}
                                </div>
                            )}

                            {persistenceEnabled && (
                                <div
                                    className="nl-work-status"
                                    role="status"
                                    aria-live="polite"
                                    data-state={workStatus.state === 'error' || workStatus.state === 'conflict' ? workStatus.state : (unsavedChanges ? 'dirty' : 'clean')}
                                    style={{ fontSize: '11px', lineHeight: '1.4', marginTop: '6px', overflowWrap: 'anywhere' }}
                                >
                                    {workStatus.state === 'conflict' ? (
                                        <>
                                            <div style={{ color: '#fbbf24', fontWeight: 600 }}>Edited in another tab</div>
                                            <div style={{ color: '#cbd5e1' }}>{workStatus.message}</div>
                                            <button type="button" onClick={takeOverWorkingCopy} style={{ ...buttonStyle, backgroundColor: '#b45309' }}>
                                                Keep this tab&apos;s version
                                            </button>
                                        </>
                                    ) : workStatus.state === 'error' ? (
                                        <div style={{ color: '#f87171' }}>{workStatus.message}</div>
                                    ) : unsavedChanges ? (
                                        <>
                                            <div style={{ color: '#ff9800', fontWeight: 600 }}>Unpublished changes</div>
                                            <div style={{ color: '#94a3b8' }}>
                                                {workStatus.savedAt ? `Working copy kept in this browser (${formatTimestamp(workStatus.savedAt)}).` : 'Working copy kept in this browser.'}
                                                {' '}Save Graph puts it on the page.
                                            </div>
                                            <button type="button" onClick={requestDiscardWork} style={{ ...buttonStyle, backgroundColor: '#b45309' }}>
                                                Discard changes…
                                            </button>
                                        </>
                                    ) : (
                                        <div style={{ color: '#4ade80' }}>
                                            {'✓'} Same as the graph saved on the page{mainInfo.revision > 0 ? ` (version ${mainInfo.revision})` : ''}.
                                        </div>
                                    )}
                                </div>
                            )}

                            {persistenceEnabled && (
                                <VersionsPanel
                                    mainInfo={mainInfo}
                                    mainContent={mainContentRef.current}
                                    history={historyEntries}
                                    backups={backupEntries}
                                    historyLimit={historyLimit}
                                    canPersistHistory={Boolean(onPublish)}
                                    onHistoryLimitChange={handleHistoryLimitChange}
                                    onView={viewVersion}
                                    onRestore={requestRestoreVersion}
                                    onExport={exportGraph}
                                    onImport={() => importFileInputRef.current?.click()}
                                    onOpen={refreshBackups}
                                />
                            )}

                            {templateToolsEnabled && !templateMode && !customNodeMode && (
                                <div style={{ marginTop: '12px', borderTop: '1px solid #555', paddingTop: '12px' }}>
                                    <div style={{ color: '#ddd', fontSize: '12px', fontWeight: 'bold', marginBottom: '8px' }}>Graph Templates</div>
                                    <select
                                        className="input-control"
                                        value={selectedTemplateId}
                                        onChange={(e) => setSelectedTemplateId(e.target.value)}
                                        style={{ width: '100%', marginTop: '8px' }}
                                    >
                                        <option value="">Select template</option>
                                        {templates.map((template) => (
                                            <option key={template.id} value={template.id}>
                                                {template.name}
                                            </option>
                                        ))}
                                    </select>
                                    <button
                                        onClick={handleImportTemplate}
                                        disabled={isTemplateBusy || !selectedTemplateId}
                                        style={{
                                            ...buttonStyle,
                                            backgroundColor: '#8e24aa',
                                            opacity: isTemplateBusy || !selectedTemplateId ? 0.75 : 1,
                                            cursor: isTemplateBusy || !selectedTemplateId ? 'not-allowed' : 'pointer',
                                        }}
                                    >
                                        {isTemplateBusy ? 'Importing...' : 'Import Template'}
                                    </button>
                                    {templateInfo && (
                                        <div style={{ color: '#cfd8dc', fontSize: '11px', marginTop: '6px', lineHeight: '1.3' }}>
                                            {templateInfo}
                                        </div>
                                    )}
                                </div>
                            )}

                            {selected && (() => {
                                const selEl = elements.find(e => e.id === selected);
                                if (!selEl) return null;
                                const isConstantInput = customNodeMode && (
                                    selEl.type === 'number' || selEl.type === 'constant-boolean'
                                    || selEl.type === 'constant-string' || selEl.type === 'color'
                                );
                                const isConstantCarrier = customNodeMode && (
                                    selEl.type === 'number' || selEl.type === 'constant-boolean'
                                    || selEl.type === 'constant-string' || selEl.type === 'color'
                                ) && !!selEl.data?.constantTypeCarrier;
                                const isArrayCarrierConstant = (
                                    selEl.type === 'number'
                                    || selEl.type === 'constant-boolean'
                                    || selEl.type === 'constant-string'
                                    || selEl.type === 'color'
                                );
                                const isZipOutput = customNodeMode && selEl.type === 'main';
                                return (
                                    <div style={{ marginTop: '10px', borderTop: '1px solid #555', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>

                                        {isConstantInput && (
                                            <>
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#aaa', cursor: 'pointer', userSelect: 'none' }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={!!selEl.data?.constantTypeCarrier}
                                                        onChange={(e) => {
                                                            const constantTypeCarrier = e.target.checked;
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === selected
                                                                            ? { ...elem, data: { ...elem.data, constantTypeCarrier } }
                                                                            : elem
                                                                    ),
                                                                    connectionsRef.current
                                                                )
                                                            );
                                                        }}
                                                        style={{ cursor: 'pointer' }}
                                                    />
                                                    Constant type carrier
                                                </label>
                                                {!isConstantCarrier && (
                                                    <>
                                                        <div>
                                                            <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Input Label</div>
                                                            <input
                                                                type="text"
                                                                className="input-control"
                                                                value={selEl.name}
                                                                placeholder="Input label"
                                                                onChange={(e) => {
                                                                    const name = e.target.value;
                                                                    setElements(prev => prev.map(elem =>
                                                                        elem.id === selected ? { ...elem, name } : elem
                                                                    ));
                                                                }}
                                                                style={{ width: '100%' }}
                                                            />
                                                        </div>
                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#aaa', cursor: 'pointer', userSelect: 'none' }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={!!selEl.data?.hidden}
                                                                onChange={(e) => {
                                                                    const hidden = e.target.checked;
                                                                    setElements(prev => prev.map(elem =>
                                                                        elem.id === selected ? { ...elem, data: { ...elem.data, hidden } } : elem
                                                                    ));
                                                                }}
                                                                style={{ cursor: 'pointer' }}
                                                            />
                                                            Hidden (use default value)
                                                        </label>
                                                    </>
                                                )}
                                            </>
                                        )}

                                        {isZipOutput && (() => {
                                            const outputConns = connections
                                                .filter(c => c.toId === selEl.id && c.toInput.startsWith('input'))
                                                .sort((a, b) => {
                                                    const ai = parseInt(a.toInput.replace('input', ''), 10);
                                                    const bi = parseInt(b.toInput.replace('input', ''), 10);
                                                    return ai - bi;
                                                });
                                            if (outputConns.length === 0) return null;
                                            const zipLabels: string[] = Array.isArray(selEl.data?.zipOutputLabels)
                                                ? [...selEl.data.zipOutputLabels]
                                                : [];
                                            return (
                                                        <div>
                                                    <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '4px' }}>Output Labels</div>
                                                    {outputConns.map((conn, i) => {
                                                        const idx = parseInt(conn.toInput.replace('input', ''), 10);
                                                        return (
                                                            <div key={conn.id} style={{ marginBottom: '4px' }}>
                                                                <div style={{ color: '#888', fontSize: '10px', marginBottom: '2px' }}>Output {i + 1}</div>
                                                                <input
                                                                    type="text"
                                                                    className="input-control"
                                                                    value={zipLabels[idx] || ''}
                                                                    placeholder={`Output ${i + 1}`}
                                                                    onChange={(e) => {
                                                                        const val = e.target.value;
                                                                        setElements(prev => prev.map(elem => {
                                                                            if (elem.id !== selected) return elem;
                                                                            const labels = Array.isArray(elem.data?.zipOutputLabels)
                                                                                ? [...elem.data.zipOutputLabels]
                                                                                : [];
                                                                            labels[idx] = val;
                                                                            return { ...elem, data: { ...elem.data, zipOutputLabels: labels } };
                                                                        }));
                                                                    }}
                                                                    style={{ width: '100%' }}
                                                                />
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            );
                                        })()}

                                        {selEl.type === 'chart-data' && (
                                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#aaa', cursor: 'pointer', userSelect: 'none' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={!!selEl.data?.chartDataTypeCarrier}
                                                    onChange={(e) => {
                                                        const chartDataTypeCarrier = e.target.checked;
                                                        setElements(prev =>
                                                            updateElementValueTypes(
                                                                prev.map(elem =>
                                                                    elem.id === selected
                                                                        ? { ...elem, data: { ...elem.data, chartDataTypeCarrier } }
                                                                        : elem
                                                                ),
                                                                connectionsRef.current
                                                            )
                                                        );
                                                    }}
                                                    style={{ cursor: 'pointer' }}
                                                />
                                                Chart data type carrier
                                            </label>
                                        )}

                                        {selEl.type === 'custom-node' && (
                                            <>
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#aaa', cursor: 'pointer', userSelect: 'none' }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={!!selEl.data?.zipOutput}
                                                        onChange={(e) => {
                                                            const zipOutput = e.target.checked;
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === selected
                                                                            ? { ...elem, data: { ...elem.data, zipOutput }, valueType: zipOutput ? 'zip' : 'number' }
                                                                            : elem
                                                                    ),
                                                                    connectionsRef.current
                                                                )
                                                            );
                                                            // Remove output connections that no longer exist when switching modes
                                                            setConnections(prev => {
                                                                const next = prev.filter(c => c.fromId !== selected);
                                                                connectionsRef.current = next;
                                                                return next;
                                                            });
                                                        }}
                                                        style={{ cursor: 'pointer' }}
                                                    />
                                                    Zip Output
                                                </label>
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#aaa', cursor: 'pointer', userSelect: 'none' }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={!!selEl.data?.customNodeTypeCarrier}
                                                        onChange={(e) => {
                                                            const customNodeTypeCarrier = e.target.checked;
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === selected
                                                                            ? {
                                                                                ...elem,
                                                                                data: {
                                                                                    ...elem.data,
                                                                                    customNodeTypeCarrier,
                                                                                    zipOutput: customNodeTypeCarrier ? true : !!elem.data?.zipOutput,
                                                                                },
                                                                                valueType: customNodeTypeCarrier ? 'zip' : 'number',
                                                                            }
                                                                            : elem
                                                                    ),
                                                                    connectionsRef.current
                                                                )
                                                            );
                                                            setConnections(prev => {
                                                                const next = customNodeTypeCarrier
                                                                    ? prev.filter(c => c.fromId !== selected && c.toId !== selected)
                                                                    : prev;
                                                                connectionsRef.current = next;
                                                                return next;
                                                            });
                                                        }}
                                                        style={{ cursor: 'pointer' }}
                                                    />
                                                    Type carrier
                                                </label>
                                            </>
                                        )}

                                        {selEl.type === 'element-id' && (
                                            <div style={{ color: '#aaa', fontSize: '11px', lineHeight: '1.4' }}>
                                                Configure element ID and output type directly in the node body.
                                            </div>
                                        )}

                                        {selEl.type === 'event-element' && (
                                            <div style={{ color: '#aaa', fontSize: '11px', lineHeight: '1.4' }}>
                                                Configure target element and event type directly in the node body.
                                            </div>
                                        )}

                                        {selEl.type === 'event-id' && (
                                            <div style={{ color: '#aaa', fontSize: '11px', lineHeight: '1.4' }}>
                                                Configure element and event type directly in the node body.
                                            </div>
                                        )}

                                        {selEl.type === 'event-processor' && (
                                            <>
                                                <div>
                                                    <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '6px' }}>Event Processor Configuration</div>
                                                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#ddd', cursor: 'pointer', userSelect: 'none' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={selEl.data?.passOnlyOnEvent !== false}
                                                            onChange={(e) => {
                                                                const checked = e.target.checked;
                                                                setElements(prev =>
                                                                    updateElementValueTypes(
                                                                        prev.map(elem =>
                                                                            elem.id === selected
                                                                                ? { ...elem, data: { ...elem.data, passOnlyOnEvent: checked } }
                                                                                : elem
                                                                        )
                                                                    )
                                                                );
                                                            }}
                                                            style={{ cursor: 'pointer' }}
                                                        />
                                                        Pass value only when event occurs
                                                    </label>
                                                    <div style={{ color: '#888', fontSize: '10px', marginTop: '4px', marginLeft: '22px' }}>
                                                        When unchecked: always passes the payload value<br/>
                                                        When checked: passes value only after event is triggered
                                                    </div>
                                                </div>
                                            </>
                                        )}

                                        {(selEl.type === 'memory-read-number' || selEl.type === 'memory-read-string' || selEl.type === 'memory-read-boolean') && (
                                            <>
                                                <div>
                                                    <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Variable Key</div>
                                                    <input
                                                        type="text"
                                                        className="input-control"
                                                        value={selEl.data?.variableKey || ''}
                                                        onChange={(e) => {
                                                            const variableKey = e.target.value;
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === selected
                                                                            ? { ...elem, data: { ...elem.data, variableKey } }
                                                                            : elem
                                                                    )
                                                                )
                                                            );
                                                        }}
                                                        placeholder="Variable key"
                                                        style={{ width: '100%' }}
                                                    />
                                                </div>
                                                {selEl.type !== 'memory-read-boolean' && (
                                                <div>
                                                    <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Default Value</div>
                                                    <input
                                                        type={selEl.type === 'memory-read-number' ? 'number' : 'text'}
                                                        className="input-control"
                                                        value={selEl.data?.defaultValue ?? (selEl.type === 'memory-read-number' ? 0 : '')}
                                                        onChange={(e) => {
                                                            let defaultValue: number | string;
                                                            if (selEl.type === 'memory-read-number') {
                                                                defaultValue = parseFloat(e.target.value) || 0;
                                                            } else {
                                                                defaultValue = e.target.value;
                                                            }
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === selected
                                                                            ? { ...elem, data: { ...elem.data, defaultValue } }
                                                                            : elem
                                                                    )
                                                                )
                                                            );
                                                        }}
                                                        placeholder={selEl.type === 'memory-read-number' ? '0' : 'Default value'}
                                                        style={{ width: '100%' }}
                                                    />
                                                </div>
                                                )}
                                                {/* memory-read-boolean uses the "Boolean Value" select below as its
                                                    only default-value control — a separate free-text "Default Value"
                                                    input writing the same field was redundant and let users type
                                                    arbitrary text into a boolean-typed value. */}
                                                {selEl.type === 'memory-read-boolean' && (
                                                    <div>
                                                        <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Boolean Value</div>
                                                        <select
                                                            className="input-control"
                                                            value={String(selEl.data?.defaultValue ?? false)}
                                                            onChange={(e) => {
                                                                const defaultValue = e.target.value === 'true';
                                                                setElements(prev =>
                                                                    updateElementValueTypes(
                                                                        prev.map(elem =>
                                                                            elem.id === selected
                                                                                ? { ...elem, data: { ...elem.data, defaultValue } }
                                                                                : elem
                                                                        )
                                                                    )
                                                                );
                                                            }}
                                                            style={{ width: '100%' }}
                                                        >
                                                            <option value="false">False</option>
                                                            <option value="true">True</option>
                                                        </select>
                                                    </div>
                                                )}
                                                <div>
                                                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#aaa', cursor: 'pointer' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={selEl.data?.persistVariable || false}
                                                            onChange={(e) => {
                                                                const persistVariable = e.target.checked;
                                                                setElements(prev =>
                                                                    updateElementValueTypes(
                                                                        prev.map(elem =>
                                                                            elem.id === selected
                                                                                ? { ...elem, data: { ...elem.data, persistVariable } }
                                                                                : elem
                                                                        )
                                                                    )
                                                                );
                                                            }}
                                                        />
                                                        Persist across sessions
                                                    </label>
                                                </div>
                                            </>
                                        )}

                                        {(selEl.type === 'memory-write-number' || selEl.type === 'memory-write-string' || selEl.type === 'memory-write-boolean') && (
                                            <div>
                                                <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Variable Key</div>
                                                <input
                                                    type="text"
                                                    className="input-control"
                                                    value={selEl.data?.variableKey || ''}
                                                    onChange={(e) => {
                                                        const variableKey = e.target.value;
                                                        setElements(prev =>
                                                            updateElementValueTypes(
                                                                prev.map(elem =>
                                                                    elem.id === selected
                                                                        ? { ...elem, data: { ...elem.data, variableKey } }
                                                                        : elem
                                                                )
                                                            )
                                                        );
                                                    }}
                                                    placeholder="Variable key"
                                                    style={{ width: '100%' }}
                                                />
                                            </div>
                                        )}

                                        {(selEl.type === 'memory-has' || selEl.type === 'memory-delete') && (
                                            <div>
                                                <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Variable Key</div>
                                                <input
                                                    type="text"
                                                    className="input-control"
                                                    value={selEl.data?.variableKey || ''}
                                                    onChange={(e) => {
                                                        const variableKey = e.target.value;
                                                        setElements(prev =>
                                                            updateElementValueTypes(
                                                                prev.map(elem =>
                                                                    elem.id === selected
                                                                        ? { ...elem, data: { ...elem.data, variableKey } }
                                                                        : elem
                                                                )
                                                            )
                                                        );
                                                    }}
                                                    placeholder="Variable key"
                                                    style={{ width: '100%' }}
                                                />
                                                {selEl.type === 'memory-delete' && (
                                                    <div style={{ color: '#888', fontSize: '10px', marginTop: '4px' }}>
                                                        Deletes on every wired Trigger occurrence. Unwired: deletes every evaluation.
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {selEl.type === 'memory-increment' && (
                                            <>
                                                <div>
                                                    <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Variable Key</div>
                                                    <input
                                                        type="text"
                                                        className="input-control"
                                                        value={selEl.data?.variableKey || ''}
                                                        onChange={(e) => {
                                                            const variableKey = e.target.value;
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === selected
                                                                            ? { ...elem, data: { ...elem.data, variableKey } }
                                                                            : elem
                                                                    )
                                                                )
                                                            );
                                                        }}
                                                        placeholder="Variable key"
                                                        style={{ width: '100%' }}
                                                    />
                                                </div>
                                                <div>
                                                    <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Step</div>
                                                    <input
                                                        type="number"
                                                        className="input-control"
                                                        value={String(selEl.data?.incrementStep ?? 1)}
                                                        onChange={(e) => {
                                                            const incrementStep = parseFloat(e.target.value);
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === selected
                                                                            ? { ...elem, data: { ...elem.data, incrementStep: Number.isFinite(incrementStep) ? incrementStep : 1 } }
                                                                            : elem
                                                                    )
                                                                )
                                                            );
                                                        }}
                                                        placeholder="1"
                                                        style={{ width: '100%' }}
                                                    />
                                                    <div style={{ color: '#888', fontSize: '10px', marginTop: '4px' }}>
                                                        Negative to decrement. Applies on every wired Trigger occurrence; unwired: every evaluation.
                                                    </div>
                                                </div>
                                            </>
                                        )}

                                        {(selEl.type === 'memory-array-append' || selEl.type === 'memory-array-remove') && (
                                            <div>
                                                <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Variable Key</div>
                                                <input
                                                    type="text"
                                                    className="input-control"
                                                    value={selEl.data?.variableKey || ''}
                                                    onChange={(e) => {
                                                        const variableKey = e.target.value;
                                                        setElements(prev =>
                                                            updateElementValueTypes(
                                                                prev.map(elem =>
                                                                    elem.id === selected
                                                                        ? { ...elem, data: { ...elem.data, variableKey } }
                                                                        : elem
                                                                )
                                                            )
                                                        );
                                                    }}
                                                    placeholder="Variable key"
                                                    style={{ width: '100%' }}
                                                />
                                                <div style={{ color: '#888', fontSize: '10px', marginTop: '4px' }}>
                                                    Item pin (input0) sets the value. Applies on every wired Trigger occurrence; unwired: every evaluation.
                                                </div>
                                            </div>
                                        )}

                                        {selEl.type === 'memory-array-read' && (
                                            <>
                                                <div>
                                                    <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Variable Key</div>
                                                    <input
                                                        type="text"
                                                        className="input-control"
                                                        value={selEl.data?.variableKey || ''}
                                                        onChange={(e) => {
                                                            const variableKey = e.target.value;
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === selected
                                                                            ? { ...elem, data: { ...elem.data, variableKey } }
                                                                            : elem
                                                                    )
                                                                )
                                                            );
                                                        }}
                                                        placeholder="Variable key"
                                                        style={{ width: '100%' }}
                                                    />
                                                    <div style={{ color: '#888', fontSize: '10px', marginTop: '4px' }}>
                                                        Reads the current array, or [] if it doesn't exist yet. Never mutates it.
                                                    </div>
                                                </div>
                                                <div>
                                                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#aaa', cursor: 'pointer' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={selEl.data?.persistVariable || false}
                                                            onChange={(e) => {
                                                                const persistVariable = e.target.checked;
                                                                setElements(prev =>
                                                                    updateElementValueTypes(
                                                                        prev.map(elem =>
                                                                            elem.id === selected
                                                                                ? { ...elem, data: { ...elem.data, persistVariable } }
                                                                                : elem
                                                                        )
                                                                    )
                                                                );
                                                            }}
                                                        />
                                                        Persist across sessions
                                                    </label>
                                                </div>
                                            </>
                                        )}

                                        {selEl.type === 'json-body' && (() => {
                                            const rawText = String(selEl.data?.jsonBodyText ?? '');
                                            let parseError = '';
                                            if (rawText.trim()) {
                                                try {
                                                    JSON.parse(rawText);
                                                } catch (e) {
                                                    parseError = e instanceof Error ? e.message : 'Invalid JSON';
                                                }
                                            }
                                            return (
                                                <div>
                                                    <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>JSON Body</div>
                                                    <textarea
                                                        className="input-control nl-scroll-guard"
                                                        value={rawText}
                                                        onChange={(e) => {
                                                            const jsonBodyText = e.target.value;
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === selected
                                                                            ? { ...elem, data: { ...elem.data, jsonBodyText } }
                                                                            : elem
                                                                    )
                                                                )
                                                            );
                                                        }}
                                                        placeholder={'{\n  "title": "NodeLogic Test",\n  "body": "API POST is working",\n  "userId": 99\n}'}
                                                        spellCheck={false}
                                                        style={{
                                                            width: '100%',
                                                            height: 'auto',
                                                            minHeight: '160px',
                                                            resize: 'vertical',
                                                            fontFamily: 'monospace',
                                                            fontSize: '11px',
                                                            lineHeight: 1.4,
                                                            whiteSpace: 'pre',
                                                            overflowX: 'auto',
                                                        }}
                                                    />
                                                    {parseError ? (
                                                        <div style={{ color: '#ef4444', fontSize: '10px', marginTop: '4px' }}>
                                                            Invalid JSON: {parseError}. Sends an empty object ({'{}'}) until this is fixed.
                                                        </div>
                                                    ) : (
                                                        <div style={{ color: '#888', fontSize: '10px', marginTop: '4px' }}>
                                                            Parsed into a structured value (objects, arrays, strings, numbers, booleans, null) -- wire the output directly into API Request's Body pin.
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        {isMemoryNodeType(selEl.type) && (
                                            <div>
                                                <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px' }}>Scope</div>
                                                <select
                                                    className="input-control"
                                                    value={String(selEl.data?.memoryScope || 'widget')}
                                                    onChange={(e) => {
                                                        const memoryScope = e.target.value === 'page' ? 'page' : 'widget';
                                                        setElements(prev =>
                                                            updateElementValueTypes(
                                                                prev.map(elem =>
                                                                    elem.id === selected
                                                                        ? { ...elem, data: { ...elem.data, memoryScope } }
                                                                        : elem
                                                                )
                                                            )
                                                        );
                                                    }}
                                                    style={{ width: '100%' }}
                                                >
                                                    <option value="widget">This widget only (default, avoids collisions)</option>
                                                    <option value="page">Shared across widgets on this page</option>
                                                </select>
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}

                        </div>
                    </div>
                )}
            </div>

            <div className="main-content">
                <div
                ref={canvasRef}
                className="canvas"
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                style={{
                        width: '100%',
                        height: '100%',
                        position: 'relative',
                        backgroundColor: '#2a2a2a',
                        backgroundImage:
                            'linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)',
                        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
                        backgroundPosition: `${offsetX}px ${offsetY}px`,
                        cursor: isDraggingFromSidebar ? 'grabbing' : isPanning ? 'grabbing' : 'grab',
                        overflow: 'hidden'
                    }}
                >
                    {selectionGesture && canvasRef.current && (() => {
                        const rect = canvasRef.current.getBoundingClientRect();
                        const local = selectionGesture.points.map((point) => `${point.x - rect.left},${point.y - rect.top}`).join(' ');
                        const box = selectionGesture.type === 'box'
                            ? { x: Math.min(...selectionGesture.points.map((point) => point.x)) - rect.left, y: Math.min(...selectionGesture.points.map((point) => point.y)) - rect.top, width: Math.abs(selectionGesture.points[selectionGesture.points.length - 1].x - selectionGesture.points[0].x), height: Math.abs(selectionGesture.points[selectionGesture.points.length - 1].y - selectionGesture.points[0].y) }
                            : null;
                        return (
                            <svg className="nl-selection-overlay" width="100%" height="100%">
                                {box ? <rect x={box.x} y={box.y} width={box.width} height={box.height} /> : <polyline points={local} />}
                            </svg>
                        );
                    })()}
                    {selectedIds.size > 1 && (() => {
                        const memberIds = Array.from(selectedIds).filter((id) => id !== 'main-block');
                        const bounds = boundsForMemberIds(memberIds, dragElementDelta);
                        if (!bounds) return null;
                        return (
                            <div
                                className="nl-selection-terrain"
                                style={{
                                    left: `${bounds.left * zoom + offsetX}px`,
                                    top: `${bounds.top * zoom + offsetY}px`,
                                    width: `${bounds.width * zoom}px`,
                                    height: `${bounds.height * zoom}px`,
                                    pointerEvents: 'auto',
                                }}
                                aria-hidden="true"
                                onMouseDown={(event) => {
                                    const memberIds = Array.from(selectedIds).filter((id) => id !== 'main-block');
                                    if (event.button !== 0 || memberIds.length < 2) return;
                                    event.preventDefault();
                                    event.stopPropagation();
                                    const positions = Object.fromEntries(
                                        elementsRef.current
                                            .filter((element) => memberIds.includes(element.id))
                                            .map((element) => [element.id, { x: element.x, y: element.y }])
                                    );
                                    const primaryId = memberIds[memberIds.length - 1] || '';
                                    setSelection(memberIds, primaryId || null);
                                    setIsDraggingCanvasElement(true);
                                    isDraggingCanvasElementRef.current = true;
                                    setDraggedElementId(primaryId || null);
                                    elementDragRef.current = {
                                        elementId: primaryId,
                                        elementIds: memberIds,
                                        startX: event.clientX,
                                        startY: event.clientY,
                                        positions,
                                    };
                                    const nextDragDelta = { elementId: primaryId, deltaX: 0, deltaY: 0 };
                                    dragElementDeltaRef.current = nextDragDelta;
                                    setDragElementDelta(nextDragDelta);
                                }}
                            />
                        );
                    })()}
                    {groups.filter((group) => group.visible !== false).map((group) => {
                        const groupIsMoving = group.memberIds.some((id) => selectedIds.has(id));
                        const bounds = boundsForMemberIds(group.memberIds, groupIsMoving ? dragElementDelta : null);
                        if (!bounds) return null;
                        return (
                            <div
                                key={`terrain-${group.id}`}
                                className="nl-group-terrain"
                                style={{ left: `${bounds.left * zoom + offsetX}px`, top: `${bounds.top * zoom + offsetY}px`, width: `${bounds.width * zoom}px`, height: `${bounds.height * zoom}px`, borderColor: group.color || '#38bdf8', background: `${group.color || '#38bdf8'}18`, boxShadow: `0 0 0 2px ${group.color || '#38bdf8'}35, 0 0 26px ${group.color || '#38bdf8'}18`, pointerEvents: selectionTool === 'group' ? 'auto' : 'none' }}
                                title={group.description || group.name}
                                onMouseDown={(event) => {
                                    if (selectionTool !== 'group') return;
                                    event.preventDefault();
                                    event.stopPropagation();
                                    const memberIds = group.memberIds.filter((id) => elementsRef.current.some((element) => element.id === id));
                                    const positions = Object.fromEntries(elementsRef.current.filter((element) => memberIds.includes(element.id)).map((element) => [element.id, { x: element.x, y: element.y }]));
                                    setSelection(memberIds, memberIds[memberIds.length - 1] || null);
                                    setIsDraggingCanvasElement(true);
                                    isDraggingCanvasElementRef.current = true;
                                    setDraggedElementId(memberIds[memberIds.length - 1] || null);
                                    elementDragRef.current = { elementId: memberIds[memberIds.length - 1] || '', elementIds: memberIds, startX: event.clientX, startY: event.clientY, positions };
                                    dragElementDeltaRef.current = { elementId: memberIds[memberIds.length - 1] || '', deltaX: 0, deltaY: 0 };
                                    setDragElementDelta({ elementId: memberIds[memberIds.length - 1] || '', deltaX: 0, deltaY: 0 });
                                }}
                            >
                                <span style={{ color: group.color || '#38bdf8' }}>{group.name}</span>
                            </div>
                        );
                    })}
                    {/* Render connections */}
                    <svg style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                        {connections.map(conn => {
                            if (!visibleElementIds.has(conn.fromId) || !visibleElementIds.has(conn.toId)) return null;
                            const fromElement = elementsById.get(conn.fromId);
                            const toElement = elementsById.get(conn.toId);
                            
                            if (!fromElement || !toElement) return null;
                            
                            const fromPinIndex = parseInt(conn.fromOutput.replace('output', '')) || 0;
                            const toPinIndex = parseInt(conn.toInput.replace('input', '')) || 0;
                            
                            const fromPin = getPinPosition(fromElement, 'output', fromPinIndex);
                            const toPin = getPinPosition(toElement, 'input', toPinIndex);
                            
                            const isCaseConnection = conn.connectionType === 'case';
                            
                            return (
                                <g key={conn.id}>
                                    <path
                                        d={getBezierPath(fromPin, toPin)}
                                        stroke={isCaseConnection ? "#ff6b35" : "#0099ff"}
                                        strokeWidth="2"
                                        fill="none"
                                        className="connection-line"
                                    />
                                </g>
                            );
                        })}
                        
                        {/* Connection in progress */}
                        {connectionInProgress && (() => {
                            const element = elementsById.get(connectionInProgress.elementId);
                            if (!element) return null;
                            
                            const fromPin = getPinPosition(
                                element,
                                connectionInProgress.pinType,
                                connectionInProgress.pinIndex
                            );
                            
                            const toPin = { x: connectionInProgress.x, y: connectionInProgress.y };
                            
                            return (
                                <path
                                    d={getBezierPath(fromPin, toPin)}
                                    stroke="#0099ff"
                                    strokeWidth="2"
                                    fill="none"
                                    strokeDasharray="5,5"
                                    className="connection-in-progress"
                                />
                            );
                        })()}
                        
                        <defs>
                            <marker id="arrowhead" markerWidth="10" markerHeight="7" 
                                    refX="9" refY="3.5" orient="auto">
                                <polygon points="0 0, 10 3.5, 0 7" fill="#0099ff" />
                            </marker>
                        </defs>
                    </svg>
                    
                    {/* Drag preview from sidebar */}
                    {dragPreview && (
                        <div
                            style={{
                                position: 'fixed',
                                left: `${dragPreview.x}px`,
                                top: `${dragPreview.y}px`,
                                transform: 'translate(-50%, -50%)',
                                width: '100px',
                                height: '60px',
                                backgroundColor: '#444',
                                border: '2px dashed #0099ff',
                                borderRadius: '6px',
                                padding: '8px',
                                boxSizing: 'border-box',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '12px',
                                color: '#ddd',
                                pointerEvents: 'none',
                                zIndex: 1000,
                                opacity: 0.7
                            }}
                        >
                            {dragPreview.name}
                        </div>
                    )}
                    
                    {visibleElements.map((el) => {
                        if (el.id === 'main-block' && !shouldRenderMainBlock) {
                            return null;
                        }
                        const inputCount = getInputCount(el);
                        const outputCount = getOutputCount(el);
                        const nodeHeight = getNodeHeight(el);
                        const nodeWidth = getNodeWidth(el);
                        const noInputPins = inputCount === 0;
                        const noOutputPins = outputCount === 0;
                        const isChartDataCarrier = el.type === 'chart-data' && !!el.data?.chartDataTypeCarrier;
                        const nodePinClass = [
                            noInputPins ? 'no-input-pins' : '',
                            noOutputPins ? 'no-output-pins' : '',
                        ].filter(Boolean).join(' ');

                        //console.log(acceptedTypes);
                        
                        // Special layout for condition and calculation nodes
                        const isSpecialLayout =
                            el.type === 'condition'
                            || el.type === 'calculation'
                            || el.type === 'number'
                            || el.type === 'element'
                            || el.type === 'element-ref'
                            || el.type === 'element-property'
                            || el.type === 'get-children'
                            || el.type === 'find-child'
                            || el.type === 'output'
                            || el.type === 'constant-boolean'
                            || el.type === 'constant-string'
                            || el.type === 'color'
                            || el.type === 'css-color'
                            || el.type === 'math'
                            || el.type === 'event-element'
                            || el.type === 'event-id'
                            || el.type === 'event-hover'
                            || el.type === 'event-scroll'
                            || el.type === 'event-page-load'
                            || el.type === 'event-timer'
                            || el.type === 'event-custom'
                            || el.type === 'event-and'
                            || el.type === 'event-processor'
                            || el.type === 'action-event'
                            || el.type === 'string-split'
                            || el.type === 'string-replace'
                            || el.type === 'number-parse'
                            || el.type === 'number-to-base'
                            || el.type === 'multi-concat'
                            || el.type === 'object-build'
                            || el.type === 'json-body'
                            || el.type === 'css-unit'
                            || el.type === 'css-margin'
                            || el.type === 'css-padding'
                            || el.type === 'css-width'
                            || el.type === 'css-height'
                            || el.type === 'css-font-size'
                            || el.type === 'css-join'
                            || el.type === 'css-display'
                            || el.type === 'css-text'
                            || el.type === 'array'
                            || el.type === 'array-push'
                            || el.type === 'array-pop'
                            || el.type === 'array-remove-index'
                            || el.type === 'array-replace-index'
                            || el.type === 'image-from-link'
                            || el.type === 'image-from-element'
                            || el.type === 'api-request'
                            || el.type === 'api-status'
                            || el.type === 'api-field'
                            || el.type === 'api-list-mapper'
                            || el.type === 'form-data'
                            || el.type === 'send-email'
                            || DB_NODE_TYPES.has(el.type)
                            || PANEL_NODE_TYPES.has(el.type)
                            || isMemoryNodeType(el.type);
                        const calcSegments = el.type === 'calculation' ? (calcFlowByNode[el.id] || []) : [];
                        const calcMarkerId = `calc-flow-arrow-${el.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                        const activeDragMember = Boolean(
                            dragElementDelta
                            && elementDragRef.current?.elementIds.includes(el.id)
                        );
                        const isVisualSelection = selectedIds.has(el.id) || activeDragMember;
                        const activeDragDelta = activeDragMember ? dragElementDelta : null;
                        const visualX = el.x + (activeDragDelta?.deltaX || 0);
                        const visualY = el.y + (activeDragDelta?.deltaY || 0);


                        return (
                            <div
                                key={el.id}
                                    className={`canvas-element type-${el.type} ${nodePinClass} ${isChartDataCarrier ? 'chart-data-carrier' : ''} ${isVisualSelection ? 'selected' : ''} ${dynamicInputGapErrors[el.id] ? 'node-error' : ''}`}
                                data-element-id={el.id}
                                style={{ 
                                    left: `${Math.round(visualX * zoom + offsetX)}px`, 
                                    top: `${Math.round(visualY * zoom + offsetY)}px`,
                                    width: `${nodeWidth}px`,
                                    height: `${nodeHeight}px`,
                                    transform: `scale(${zoom})`,
                                    transformOrigin: '0 0',
                                    cursor: isDraggingCanvasElement && draggedElementId === el.id ? 'grabbing' : 'grab'
                                }}
                                title={dynamicInputGapErrors[el.id] || ''}
                                onMouseDown={(e) => {
                                    // Don't start a node drag from a pin, a form
                                    // control, or a scrollable config sub-panel
                                    // (its scrollbar included) — just consume it.
                                    const target = e.target as HTMLElement;
                                    if (
                                        target.classList.contains('pin')
                                        || target.classList.contains('input-control')
                                        || !!target.closest('button')
                                        || target.closest('.nl-scroll-guard')
                                    ) {
                                        e.stopPropagation();
                                        return;
                                    }

                                    // Delegate to handleMouseDown in canvas
                                    handleMouseDown(e as any);
                                    e.stopPropagation();
                                }}
                            >
                                <div
                                    className="node-header"
                                    title="Double-click to rename"
                                    onDoubleClick={(event) => {
                                        // Rename: select only this node and focus the
                                        // side panel's "Node title" field.
                                        event.stopPropagation();
                                        const ownerDocument = event.currentTarget.ownerDocument || document;
                                        setSelectedIds(new Set([el.id]));
                                        setSidebarOpen(true);
                                        window.setTimeout(() => {
                                            const field = ownerDocument.getElementById('nl-node-title-input') as HTMLInputElement | null;
                                            field?.focus();
                                            field?.select();
                                        }, 50);
                                    }}
                                >{el.name}</div>
                                {el.type === 'calculation' && calcSegments.length > 0 && (
                                    <svg
                                        className="calc-flow-overlay"
                                        viewBox={`0 0 ${nodeWidth} ${nodeHeight}`}
                                        preserveAspectRatio="none"
                                        aria-hidden="true"
                                    >
                                        <defs>
                                            <marker
                                                id={calcMarkerId}
                                                markerWidth="8"
                                                markerHeight="8"
                                                refX="6"
                                                refY="3"
                                                orient="auto"
                                                markerUnits="strokeWidth"
                                            >
                                                <path d="M 0 0 L 6 3 L 0 6 z" fill="#9db4d8" />
                                            </marker>
                                        </defs>
                                        {calcSegments.map((segment) => (
                                            <g key={segment.key}>
                                                <path
                                                    className={`calc-flow-path ${segment.ghost ? 'calc-flow-path--ghost' : ''}`}
                                                    d={segment.d}
                                                    markerEnd={`url(#${calcMarkerId})`}
                                                />
                                                <g transform={`translate(${segment.badgeX}, ${segment.badgeY})`} className={`calc-flow-badge ${segment.ghost ? 'calc-flow-badge--ghost' : ''}`}>
                                                    <circle r="7" />
                                                    <text textAnchor="middle" dominantBaseline="middle">
                                                        {segment.step}
                                                    </text>
                                                </g>
                                            </g>
                                        ))}
                                    </svg>
                                )}

                                {isSpecialLayout ? (
                                    // Special layout: labels column + inputs column (centered)
                                    <div className={`special-layout ${inputCount === 0 ? 'no-inputs' : ''} ${outputCount === 0 ? 'no-outputs' : ''}`}>
                                        {inputCount > 0 && (
                                            <div className="labels-column">
                                                {Array.from({ length: inputCount }).map((_, i) => {
                                                    const types = getAcceptedTypesForPin(el, i);
                                                    return (
                                                        <div key={`label-row-${i}`} className="label-row">
                                                            <div className="input-label">
                                                                {getInputLabel(el, i)}
                                                            </div>
                                                            <div
                                                                className={
                                                                    `pin input ` +
                                                                types
                                                                        .map(t => `type-${t}`)
                                                                        .join(' ')
                                                                }
                                                                style={getPinStyleByTypes(types) as PinStyle}
                                                                data-pin-id={`input-${i}`}
                                                                data-element-id={el.id}
                                                                onMouseDown={(e) => {
                                                                    e.stopPropagation();
                                                                    const pinPos = getPinPosition(el, 'input', i);

                                                                    const existingConnection = connectionsByTargetInput.get(getConnectionLookupKey(el.id, `input${i}`));

                                                                    if (existingConnection) {
                                                                        const fromElement = elementsById.get(existingConnection.fromId);
                                                                        if (fromElement) {
                                                                            const fromPinIndex = parseInt(existingConnection.fromOutput.replace('output', ''), 10) || 0;
                                                                            const fromPinPos = getPinPosition(fromElement, 'output', fromPinIndex);
                                                                            setConnectionInProgress({
                                                                                elementId: existingConnection.fromId,
                                                                                pinType: 'output',
                                                                                pinIndex: fromPinIndex,
                                                                                x: fromPinPos.x,
                                                                                y: fromPinPos.y,
                                                                                reconnectingConnection: existingConnection
                                                                            });
                                                                            const next = connectionsRef.current.filter((conn) => conn.id !== existingConnection.id);
                                                                            syncConnectionsAndTypes(next);
                                                                        }
                                                                    } else {
                                                                        setConnectionInProgress({
                                                                            elementId: el.id,
                                                                            pinType: 'input',
                                                                            pinIndex: i,
                                                                            x: pinPos.x,
                                                                            y: pinPos.y
                                                                        });
                                                                    }
                                                                }}
                                                                title={getInputLabel(el, i) || `Input ${i + 1}`}
                                                            />
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        <div className="inputs-column-special">
                                            {el.type === 'array' ? (
                                                <select
                                                    className="input-control"
                                                    value={String(el.data?.arrayItemType || 'number')}
                                                    onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, arrayItemType: e.target.value as ArrayItemType } } : elem)))}
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    <option value="number">Number</option>
                                                    <option value="string">String</option>
                                                    <option value="boolean">Boolean</option>
                                                    <option value="color">Color</option>
                                                    <option value="zip">Object</option>
                                                    <option value="element">Element</option>
                                                </select>
                                            ) : el.type === 'condition' ? (
                                                <div className="input-row-special">
                                                    <select
                                                        className="input-control"
                                                        value={el.data?.operation || '==='}
                                                        onChange={(e) => {
                                                            setElements(prev =>
                                                                updateElementValueTypes(
                                                                    prev.map(elem =>
                                                                        elem.id === el.id
                                                                            ? { ...elem, data: { ...elem.data, operation: e.target.value } }
                                                                            : elem
                                                                    )
                                                                )
                                                            );
                                                        }}
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <option value="===">===</option>
                                                        <option value="!==">!==</option>
                                                        <option value=">">{'>'}</option>
                                                        <option value="<">{'<'}</option>
                                                        <option value=">=">{'>='}</option>
                                                        <option value="<=">{'<='}</option>
                                                    </select>
                                                </div>
        ) : el.type === 'calculation' ? (
                                                (() => {
            const connectedCalcInputs = getConnectedInputIndexesForElement(el.id);
            const stableOperatorRowCount = Math.max(0, connectedCalcInputs.length - 1);
            if (!dynamicInputGapErrors[el.id]) {
                calculationOperatorCountRef.current[el.id] = stableOperatorRowCount;
            }
            const operatorRowCount = dynamicInputGapErrors[el.id]
                ? (calculationOperatorCountRef.current[el.id] ?? stableOperatorRowCount)
                : stableOperatorRowCount;
            return Array.from({ length: operatorRowCount }).map((_, i) => {
                const keyName = `input${i}`;
                                                        return (
                                                            <div key={`operator-row-${i}`} className="input-row-special calc-op-row">
                                                                <select
                                                                    className="input-control calc-op-control"
                                                                    data-calc-op-index={i}
                                                                    value={el.data?.inputOperations?.[keyName] || '+'}
                                                                    onChange={(e) => {
                                                                        const inputOperations = { ...el.data?.inputOperations };
                                                                        inputOperations[keyName] = e.target.value;
                                                                        setElements(prev =>
                                                                            updateElementValueTypes(
                                                                                prev.map(elem =>
                                                                                    elem.id === el.id
                                                                                        ? { ...elem, data: { ...elem.data, inputOperations } }
                                                                                        : elem
                                                                                )
                                                                            )
                                                                        );
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                >
                                                                    <option value="+">+</option>
                                                                    <option value="-">-</option>
                                                                    <option value="*">*</option>
                                                                    <option value="/">/</option>
                                                                    <option value="**">**</option>
                                                                    <option value="%">%</option>
                                                                </select>
                                                            </div>
                                                        );
                                                    });
                                                })()
                                            ) : el.type === 'math' ? (
                                                (() => {
                                                    const currentFn = String(el.data?.mathFunction || 'sin');
                                                    const options = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sqrt', 'abs', 'log', 'exp', 'floor', 'ceil', 'round'];
                                                    return (
                                                        <div className="input-row-special">
                                                            <select
                                                                className="input-control"
                                                                value={currentFn}
                                                                onChange={(e) => {
                                                                    const mathFunction = e.target.value;
                                                                    setElements(prev =>
                                                                        updateElementValueTypes(
                                                                            prev.map(elem =>
                                                                                elem.id === el.id
                                                                                    ? { ...elem, data: { ...elem.data, mathFunction } }
                                                                                    : elem
                                                                            )
                                                                        )
                                                                    );
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                            >
                                                                {options.map((name) => (
                                                                    <option key={name} value={name}>{name}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                    );
                                                })()
                                            ) : el.type === 'number' ? (
                                                (() => {
                                                    if (el.data?.constantTypeCarrier) {
                                                        return <div style={{ minHeight: '32px' }} />;
                                                    }
                                                    return (
                                                        <div>
                                                            <input
                                                                type="number"
                                                                className="input-control"
                                                                value={String(el.data?.valueText ?? el.data?.value ?? '')}
                                                                onChange={(e) => {
                                                                    const valueText = e.target.value;
                                                                    setElements(prev =>
                                                                        updateElementValueTypes(
                                                                            prev.map(elem =>
                                                                                elem.id === el.id
                                                                                    ? { ...elem, data: { ...elem.data, valueText } }
                                                                                    : elem
                                                                            )
                                                                        )
                                                                    );
                                                                }}
                                                                onBlur={(e) => {
                                                                    const raw = e.target.value.replace(',', '.');
                                                                    const parsed = Number(raw);
                                                                    setElements(prev =>
                                                                        updateElementValueTypes(
                                                                            prev.map(elem => {
                                                                                if (elem.id !== el.id) return elem;
                                                                                const previousValue = Number(elem.data?.value ?? 0);
                                                                                const nextValue = Number.isFinite(parsed) ? parsed : previousValue;
                                                                                return {
                                                                                    ...elem,
                                                                                    data: {
                                                                                        ...elem.data,
                                                                                        value: nextValue,
                                                                                        valueText: String(nextValue)
                                                                                    }
                                                                                };
                                                                            })
                                                                        )
                                                                    );
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                placeholder="Value"
                                                            />
                                                        </div>
                                                    );
                                                })()
                                            ) : el.type === 'constant-boolean' ? (
                                                (() => {
                                                    if (el.data?.constantTypeCarrier) {
                                                        return <div style={{ minHeight: '32px' }} />;
                                                    }
                                                    return (
                                                        <div>
                                                        <label className="reverse-toggle" onClick={(e) => e.stopPropagation()}>
                                                            <input
                                                                type="checkbox"
                                                                checked={Boolean(el.data?.value)}
                                                                onChange={(e) => {
                                                                    const value = e.target.checked;
                                                                    setElements(prev =>
                                                                        updateElementValueTypes(
                                                                            prev.map(elem =>
                                                                                elem.id === el.id
                                                                                    ? { ...elem, data: { ...elem.data, value } }
                                                                                    : elem
                                                                            )
                                                                        )
                                                                    );
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                            />
                                                            True / False
                                                        </label>
                                                        </div>
                                                    );
                                                })()
                                            ) : el.type === 'constant-string' ? (
                                                (() => {
                                                    if (el.data?.constantTypeCarrier) {
                                                        return <div style={{ minHeight: '32px' }} />;
                                                    }
                                                    return (
                                                        <div>
                                                            <input
                                                                type="text"
                                                                className="input-control"
                                                                value={String(el.data?.value ?? '')}
                                                                onChange={(e) => {
                                                                    const value = e.target.value;
                                                                    setElements(prev =>
                                                                        updateElementValueTypes(
                                                                            prev.map(elem =>
                                                                                elem.id === el.id
                                                                                    ? { ...elem, data: { ...elem.data, value } }
                                                                                    : elem
                                                                            )
                                                                        )
                                                                    );
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                placeholder="Text"
                                                            />
                                                        </div>
                                                    );
                                                })()
                                            ) : el.type === 'color' ? (
                                                (() => {
                                                    if (el.data?.constantTypeCarrier) {
                                                        return <div style={{ minHeight: '32px' }} />;
                                                    }
                                                    return (
                                                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                                            <input
                                                                type="color"
                                                                className="input-control"
                                                                value={String(el.data?.colorValue || '#2563eb')}
                                                                onChange={(e) => {
                                                                    const colorValue = e.target.value;
                                                                    setElements(prev =>
                                                                        updateElementValueTypes(
                                                                            prev.map(elem =>
                                                                                elem.id === el.id
                                                                                    ? { ...elem, data: { ...elem.data, colorValue } }
                                                                                    : elem
                                                                            )
                                                                        )
                                                                    );
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                style={{ width: '26px', minWidth: '26px', maxWidth: '26px', height: '26px', minHeight: '26px', maxHeight: '26px', padding: '1px' }}
                                                            />
                                                            <input
                                                                type="text"
                                                                className="input-control"
                                                                value={String(el.data?.colorValue || '#2563eb')}
                                                                onChange={(e) => {
                                                                    const colorValue = e.target.value;
                                                                    setElements(prev =>
                                                                        updateElementValueTypes(
                                                                            prev.map(elem =>
                                                                                elem.id === el.id
                                                                                    ? { ...elem, data: { ...elem.data, colorValue } }
                                                                                    : elem
                                                                            )
                                                                        )
                                                                    );
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                placeholder="#2563eb"
                                                            />
                                                        </div>
                                                    );
                                                })()
                                            ) : el.type === 'css-color' ? (
                                                // Mirrors the "Color Node" picker above: previously this node had NO
                                                // canvas control at all and relayed a wired input0 verbatim, defaulting
                                                // to "" when nothing was wired -- so "CSS Color -> Set Style" produced
                                                // an empty value with no error, despite the palette naming it a color
                                                // picker. A wired input still takes priority at compile time; this is
                                                // only the fallback used when nothing is wired.
                                                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>
                                                    <input
                                                        type="color"
                                                        className="input-control"
                                                        value={String(el.data?.colorValue || '#2563eb')}
                                                        onChange={(e) => {
                                                            const colorValue = e.target.value;
                                                            setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, colorValue } } : elem)));
                                                        }}
                                                        onClick={(e) => e.stopPropagation()}
                                                        style={{ width: '26px', minWidth: '26px', maxWidth: '26px', height: '26px', minHeight: '26px', maxHeight: '26px', padding: '1px' }}
                                                    />
                                                    <input
                                                        type="text"
                                                        className="input-control"
                                                        value={String(el.data?.colorValue || '#2563eb')}
                                                        onChange={(e) => {
                                                            const colorValue = e.target.value;
                                                            setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, colorValue } } : elem)));
                                                        }}
                                                        onClick={(e) => e.stopPropagation()}
                                                        placeholder="#2563eb"
                                                    />
                                                </div>
                                              ) : el.type === 'api-request' || el.type === 'api-status' || el.type === 'api-field' || el.type === 'api-list-mapper' ? (
                                                  renderApiNodeControls(el)
                                              ) : el.type === 'element-id' ? (
                                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                      <input
                                                          type="text"
                                                          className="input-control"
                                                          value={el.data?.elementId || ''}
                                                          placeholder="Element ID"
                                                          onChange={(e) => {
                                                              const elementId = e.target.value;
                                                              setElements(prev =>
                                                                  updateElementValueTypes(
                                                                      prev.map(elem =>
                                                                          elem.id === el.id
                                                                              ? { ...elem, data: { ...elem.data, elementId } }
                                                                              : elem
                                                                      )
                                                                  )
                                                              );
                                                          }}
                                                      />
                                                      <select
                                                          className="input-control"
                                                          value={el.data?.customOutputType || 'string'}
                                                          onChange={(e) => {
                                                              const customOutputType = e.target.value as 'number' | 'string' | 'boolean';
                                                              setElements(prev =>
                                                                  updateElementValueTypes(
                                                                      prev.map(elem =>
                                                                          elem.id === el.id
                                                                              ? { ...elem, data: { ...elem.data, customOutputType } }
                                                                              : elem
                                                                      )
                                                                  )
                                                              );
                                                          }}
                                                          onClick={(e) => e.stopPropagation()}
                                                      >
                                                          <option value="string">String</option>
                                                          <option value="number">Number</option>
                                                          <option value="boolean">Boolean</option>
                                                      </select>
                                                  </div>
                                            ) : el.type === 'element-ref' || el.type === 'form-data' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                    {(!isGutenbergHost || el.data?.elementUseManualId) ? (
                                                        <input
                                                            type="text"
                                                            className="input-control"
                                                            value={el.data?.customElementId || ''}
                                                            placeholder="Element ID"
                                                            onChange={(e) => {
                                                                const customElementId = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, customElementId } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                    ) : (
                                                        <select
                                                            className="input-control"
                                                            value={el.data?.selectedElement || ''}
                                                            onChange={(e) => {
                                                                const selectedElement = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, selectedElement } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            <option value="">-- Element --</option>
                                                            {detectedElements.map(d => (
                                                                <option key={d.id} value={d.id}>{d.id}</option>
                                                            ))}
                                                        </select>
                                                    )}
                                                    {isGutenbergHost && (
                                                    <div style={{ marginTop: '6px', paddingTop: '6px', paddingBottom: '4px', borderTop: '1px solid rgba(255,255,255,0.28)' }}>
                                                    <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#cbd5e1', cursor: 'pointer', userSelect: 'none' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={!!el.data?.elementUseManualId}
                                                            onChange={(e) => {
                                                                const elementUseManualId = e.target.checked;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, elementUseManualId } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                            style={{ cursor: 'pointer' }}
                                                        />
                                                        Manual ID
                                                    </label>
                                                    </div>
                                                    )}
                                                </div>
                                            ) : DB_NODE_TYPES.has(el.type) ? (
                                                renderDbNodeControls(el)
                                            ) : PANEL_NODE_TYPES.has(el.type) ? (
                                                renderDomNodeControls(el)
                                            ) : el.type === 'send-email' ? (
                                                renderSendEmailControls(el)
                                            ) : el.type === 'event-hover' || el.type === 'event-scroll' || el.type === 'event-page-load' || el.type === 'event-timer' || el.type === 'event-custom' || el.type === 'event-and' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                    {(el.type === 'event-hover' || el.type === 'event-scroll') && (
                                                        <>
                                                            {(!isGutenbergHost || el.data?.eventUseManualId) ? (
                                                                <input className="input-control" value={String(el.data?.eventId || '')} placeholder="Target ID" onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, eventId: e.target.value } } : elem)))} />
                                                            ) : (
                                                                <select className="input-control" value={String(el.data?.selectedElement || '')} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, selectedElement: e.target.value } } : elem)))}>
                                                                    <option value="">-- Target element --</option>
                                                                    {detectedElements.map(d => <option key={d.id} value={d.id}>{d.name || d.id} ({d.id})</option>)}
                                                                </select>
                                                            )}
                                                            {el.type === 'event-hover' && (
                                                                <select className="input-control" value={String(el.data?.eventHoverMode || 'enter')} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, eventHoverMode: e.target.value as 'enter' | 'leave' | 'both' } } : elem)))}>
                                                                    <option value="enter">Mouse enter</option><option value="leave">Mouse leave</option><option value="both">Both</option>
                                                                </select>
                                                            )}
                                                            {isGutenbergHost && (
                                                            <div style={{ marginTop: '6px', paddingTop: '6px', paddingBottom: '4px', borderTop: '1px solid rgba(255,255,255,0.28)' }}>
                                                                <label className="reverse-toggle">
                                                                    <input type="checkbox" checked={!!el.data?.eventUseManualId} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, eventUseManualId: e.target.checked } } : elem)))} />
                                                                    Manual target ID
                                                                </label>
                                                            </div>
                                                            )}
                                                        </>
                                                    )}
                                                    {el.type === 'event-timer' && (
                                                        <>
                                                            <input className="input-control" type="number" min="50" value={String(el.data?.eventTimerInterval || 1000)} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, eventTimerInterval: Number(e.target.value) || 1000 } } : elem)))} placeholder="Interval (ms)" />
                                                            <select className="input-control" value={String(el.data?.eventTimerMode || 'interval')} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, eventTimerMode: e.target.value as 'interval' | 'timeout' } } : elem)))}><option value="interval">Interval</option><option value="timeout">Timeout</option></select>
                                                        </>
                                                    )}
                                                    {el.type === 'event-custom' && <input className="input-control" type="text" value={String(el.data?.eventCustomName || '')} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, eventCustomName: e.target.value } } : elem)))} placeholder="Custom event name" />}
                                                    {el.type === 'event-page-load' && <div className="input-control" style={{ padding: '8px' }}>Runs on page load</div>}
                                                    {el.type === 'event-and' && (
                                                        <>
                                                            <div style={{ fontSize: '10px', color: '#94a3b8' }}>Window (ms): how long the first event waits for the other</div>
                                                            <input className="input-control" type="number" min="0" value={String(el.data?.eventAndWindowMs ?? 5000)} onChange={(e) => setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, eventAndWindowMs: Math.max(0, Number(e.target.value) || 0) } } : elem)))} placeholder="Window (ms)" />
                                                        </>
                                                    )}
                                                </div>
                                            ) : el.type === 'element-property' ? (
                                                (() => {
                                                    const nodeId = el.id;
                                                    const data = el.data || {};
                                                    const mode = getElementPropertyMode(el);
                                                    const detected = getAutoDetectedProperties(nodeId);
                                                    const elementInputConnection = connections.find((c) => c.toId === nodeId && c.toInput === 'input0');
                                                    const elementInputSource = elementInputConnection
                                                        ? elements.find((e) => e.id === elementInputConnection.fromId)
                                                        : null;
                                                    const selected = Array.isArray(data.elementPropertySelected)
                                                        ? data.elementPropertySelected
                                                        : [];
                                                    const selectedKeys = new Set(selected.map((entry) => entry.key));
                                                    const currentSingle = String(data.elementProperty || '');
                                                    const listExpanded = customPropertyListExpanded.has(nodeId);
                                                    const draft = customPropertyDraft[nodeId] || '';
                                                    const draftType: DetectedPropertyType = customPropertyDraftType[nodeId] || 'string';

                                                    // Single dropdown: detected props + the current key even when it
                                                    // is not (currently) detected, so a migrated legacy manual
                                                    // property is never silently dropped.
                                                    const singleOptions: Array<{ key: string; type: string }> = detected.map((p) => ({ key: p.key, type: p.type }));
                                                    if (currentSingle && !singleOptions.some((option) => option.key === currentSingle)) {
                                                        singleOptions.unshift({ key: currentSingle, type: getElementPropertyKeyType(el, currentSingle) });
                                                    }
                                                    const singleType = currentSingle ? getElementPropertyKeyType(el, currentSingle) : '';

                                                    // Custom-mode clickable list: every detected prop + any selected
                                                    // key not currently detected (kept so a temporarily missing DOM
                                                    // property does not destroy the saved selection).
                                                    const itemByKey = new Map<string, { key: string; type: string; origin: 'detected' | 'custom'; selected: boolean }>();
                                                    detected.forEach((p) => {
                                                        itemByKey.set(p.key, { key: p.key, type: p.type, origin: 'detected', selected: selectedKeys.has(p.key) });
                                                    });
                                                    selected.forEach((entry) => {
                                                        const existing = itemByKey.get(entry.key);
                                                        if (existing) {
                                                            existing.selected = true;
                                                            if (entry.origin === 'custom') existing.origin = 'custom';
                                                        } else {
                                                            itemByKey.set(entry.key, {
                                                                key: entry.key,
                                                                type: getElementPropertyKeyType(el, entry.key),
                                                                origin: entry.origin === 'custom' ? 'custom' : 'detected',
                                                                selected: true,
                                                            });
                                                        }
                                                    });
                                                    const customItems = Array.from(itemByKey.values());

                                                    const setMode = (nextMode: ElementPropertyMode) => {
                                                        if (nextMode === mode) return;
                                                        const patch: Record<string, unknown> = { elementPropertyMode: nextMode };
                                                        if (nextMode === 'custom' && !Array.isArray(data.elementPropertySelected)) {
                                                            patch.elementPropertySelected = currentSingle
                                                                ? [{ key: currentSingle, origin: detected.some((p) => p.key === currentSingle) ? 'detected' : 'custom', type: getElementPropertyKeyType(el, currentSingle) }]
                                                                : [];
                                                        }
                                                        applyNodeDataChange(nodeId, patch);
                                                    };
                                                    const setSingle = (key: string) => {
                                                        applyNodeDataChange(nodeId, {
                                                            elementProperty: key,
                                                            elementPropertyType: key ? getElementPropertyKeyType(el, key) : undefined,
                                                        });
                                                    };
                                                    const commitSelected = (nextSelected: ElementPropertySelectedEntry[]) => {
                                                        applyNodeDataChange(nodeId, { elementPropertySelected: nextSelected });
                                                    };
                                                    const toggleDetected = (key: string) => {
                                                        commitSelected(
                                                            selectedKeys.has(key)
                                                                ? selected.filter((entry) => entry.key !== key)
                                                                : [...selected, { key, origin: 'detected' as const, type: detected.find((property) => property.key === key)?.type }]
                                                        );
                                                    };
                                                    const removeCustom = (key: string) => {
                                                        commitSelected(selected.filter((entry) => entry.key !== key));
                                                    };
                                                    const addCustom = (raw: string) => {
                                                        const key = raw.trim();
                                                        if (!key || selected.some((entry) => entry.key === key)) {
                                                            setCustomPropertyDraft((prev) => ({ ...prev, [nodeId]: '' }));
                                                            return;
                                                        }
                                                        const origin: 'detected' | 'custom' = detected.some((p) => p.key === key) ? 'detected' : 'custom';
                                                        commitSelected([...selected, { key, origin, type: draftType }]);
                                                        setCustomPropertyDraft((prev) => ({ ...prev, [nodeId]: '' }));
                                                        setCustomPropertyDraftType((prev) => ({ ...prev, [nodeId]: 'string' }));
                                                    };
                                                    const toggleExpanded = () => {
                                                        setCustomPropertyListExpanded((prev) => {
                                                            const next = new Set(prev);
                                                            if (next.has(nodeId)) next.delete(nodeId);
                                                            else next.add(nodeId);
                                                            return next;
                                                        });
                                                    };

                                                    return (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }} onClick={(e) => e.stopPropagation()}>
                                                            <div style={{ fontSize: '10px', color: elementInputSource ? '#86efac' : '#94a3b8' }}>
                                                                {elementInputSource
                                                                    ? `Element: from ${elementInputSource.name || elementInputSource.type} pin`
                                                                    : 'Element: connect an element to the Element pin'}
                                                            </div>
                                                            {/* Structure-dependent controls (mode + whatever that mode
                                                                needs) only ever appear once a WIRED Element pin has
                                                                actually resolved to a live element and its properties
                                                                were detected -- typing an ID manually never triggers
                                                                detection (previewResolver.ts's structure sniffing only
                                                                runs against a connection's resolved live element; see
                                                                the detection effect above). Before that, this card is
                                                                deliberately just the ID control above: nothing to
                                                                misconfigure, nothing whose height depends on state that
                                                                doesn't exist yet. */}
                                                            {detected.length > 0 && (
                                                            <>
                                                            <select
                                                                className="input-control"
                                                                value={mode}
                                                                onChange={(e) => setMode(e.target.value as ElementPropertyMode)}
                                                                onClick={(e) => e.stopPropagation()}
                                                            >
                                                                <option value="single">Single</option>
                                                                <option value="all">All</option>
                                                                <option value="custom">Custom</option>
                                                            </select>

                                                            {mode === 'single' && (
                                                                <>
                                                                    <select
                                                                        className="input-control"
                                                                        value={currentSingle}
                                                                        onChange={(e) => setSingle(e.target.value)}
                                                                        onClick={(e) => e.stopPropagation()}
                                                                    >
                                                                        <option value="">-- Property --</option>
                                                                        {singleOptions.map((option) => (
                                                                            <option key={option.key} value={option.key}>
                                                                                {option.key}{option.type ? ` (${option.type})` : ''}
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                    {currentSingle && singleType && (
                                                                        <div style={{ fontSize: '10px', color: '#64748b' }}>Type: {singleType}</div>
                                                                    )}
                                                                </>
                                                            )}

                                                            {mode === 'all' && (
                                                                <div style={{ fontSize: '10px', color: '#94a3b8' }}>
                                                                    <div>{detected.length} propert{detected.length === 1 ? 'y' : 'ies'} &rarr; {detected.length} output{detected.length === 1 ? '' : 's'}</div>
                                                                    <div className="nl-scroll-guard" style={{ marginTop: '3px', maxHeight: '92px', overflowY: 'auto' }}>
                                                                        {detected.map((p) => (
                                                                            <div key={p.key}>&#9679; {p.key} <span style={{ opacity: 0.6 }}>({p.type})</span></div>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            )}

                                                            {mode === 'custom' && (
                                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                                    <button
                                                                        type="button"
                                                                        className="input-control"
                                                                        style={{ textAlign: 'left', cursor: 'pointer' }}
                                                                        onClick={(e) => { e.stopPropagation(); toggleExpanded(); }}
                                                                    >
                                                                        Properties {listExpanded ? '▾' : '▸'} ({selected.length} selected)
                                                                    </button>
                                                                    {listExpanded && (
                                                                        <div className="nl-scroll-guard" style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                                            {customItems.length === 0 && (
                                                                                <div style={{ fontSize: '10px', color: '#94a3b8', padding: '2px 4px' }}>
                                                                                    No detected properties. Add a custom property below.
                                                                                </div>
                                                                            )}
                                                                            {customItems.map((item) => (
                                                                                <div
                                                                                    key={item.key}
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        if (item.origin === 'custom') removeCustom(item.key);
                                                                                        else toggleDetected(item.key);
                                                                                    }}
                                                                                    title={item.origin === 'custom'
                                                                                        ? 'Custom property — click to remove'
                                                                                        : (item.selected ? 'Click to deselect' : 'Click to select')}
                                                                                    style={{
                                                                                        cursor: 'pointer',
                                                                                        userSelect: 'none',
                                                                                        fontSize: '11px',
                                                                                        padding: '3px 6px',
                                                                                        borderRadius: '3px',
                                                                                        display: 'flex',
                                                                                        justifyContent: 'space-between',
                                                                                        alignItems: 'center',
                                                                                        background: item.selected ? 'rgba(34,197,94,0.20)' : 'rgba(239,68,68,0.12)',
                                                                                        color: item.selected ? '#86efac' : '#fca5a5',
                                                                                    }}
                                                                                >
                                                                                    <span>{item.origin === 'custom' ? '★ ' : ''}{item.key}</span>
                                                                                    <span style={{ opacity: 0.6 }}>{item.type}</span>
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    )}
                                                                    <input
                                                                        type="text"
                                                                        className="input-control"
                                                                        placeholder="Add custom property, press Enter"
                                                                        value={draft}
                                                                        onChange={(e) => {
                                                                            const value = e.target.value;
                                                                            setCustomPropertyDraft((prev) => ({ ...prev, [nodeId]: value }));
                                                                        }}
                                                                        onKeyDown={(e) => {
                                                                            if (e.key === 'Enter') {
                                                                                e.preventDefault();
                                                                                addCustom(e.currentTarget.value);
                                                                            }
                                                                        }}
                                                                        onClick={(e) => e.stopPropagation()}
                                                                    />
                                                                    <select
                                                                        className="input-control"
                                                                        value={draftType}
                                                                        onChange={(e) => setCustomPropertyDraftType((prev) => ({ ...prev, [nodeId]: e.target.value as DetectedPropertyType }))}
                                                                        onClick={(e) => e.stopPropagation()}
                                                                        aria-label="Custom property type"
                                                                    >
                                                                        <option value="string">Type: string</option>
                                                                        <option value="number">Type: number</option>
                                                                        <option value="boolean">Type: boolean</option>
                                                                    </select>
                                                                </div>
                                                            )}
                                                            </>
                                                            )}
                                                        </div>
                                                    );
                                                })()
                                            ) : el.type === 'get-children' ? (
                                                (() => {
                                                    const nodeId = el.id;
                                                    const data = el.data || {};
                                                    const mode = readGetChildrenMode(data);
                                                    const returnAs = readGetChildrenReturnAs(data);
                                                    const detected = getGetChildrenDetectedChildren(nodeId);
                                                    const singleIndex = readGetChildrenSingleIndex(data);
                                                    const selected = readGetChildrenSelectedIndices(data);
                                                    const selectedSet = new Set(selected);
                                                    const listExpanded = customPropertyListExpanded.has(nodeId);

                                                    const setMode = (nextMode: GetChildrenMode) => {
                                                        if (nextMode !== mode) applyNodeDataChange(nodeId, { getChildrenMode: nextMode });
                                                    };
                                                    const setReturnAs = (nextReturnAs: GetChildrenReturnAs) => {
                                                        if (nextReturnAs !== returnAs) applyNodeDataChange(nodeId, { getChildrenReturnAs: nextReturnAs });
                                                    };
                                                    const setSingle = (index: number) => {
                                                        applyNodeDataChange(nodeId, { getChildrenSingleIndex: Math.max(0, Math.trunc(index) || 0) });
                                                    };
                                                    const toggleChild = (index: number) => {
                                                        applyNodeDataChange(nodeId, {
                                                            getChildrenSelected: selectedSet.has(index)
                                                                ? selected.filter((value) => value !== index)
                                                                : [...selected, index],
                                                        });
                                                    };
                                                    const toggleExpanded = () => {
                                                        setCustomPropertyListExpanded((prev) => {
                                                            const next = new Set(prev);
                                                            if (next.has(nodeId)) next.delete(nodeId);
                                                            else next.add(nodeId);
                                                            return next;
                                                        });
                                                    };

                                                    const singleOptions: Array<{ value: number; label: string }> =
                                                        detected.map((child) => ({ value: child.index, label: child.label }));
                                                    if (singleIndex >= detected.length) {
                                                        singleOptions.push({ value: singleIndex, label: `${singleIndex}: (not in preview)` });
                                                    }

                                                    const itemByIndex = new Map<number, { index: number; label: string; selected: boolean; missing: boolean }>();
                                                    detected.forEach((child) => {
                                                        itemByIndex.set(child.index, { index: child.index, label: child.label, selected: selectedSet.has(child.index), missing: false });
                                                    });
                                                    selected.forEach((index) => {
                                                        const existing = itemByIndex.get(index);
                                                        if (existing) existing.selected = true;
                                                        else itemByIndex.set(index, { index, label: `${index}: (not in preview)`, selected: true, missing: true });
                                                    });
                                                    const customItems = Array.from(itemByIndex.values()).sort((a, b) => a.index - b.index);
                                                    
                                                    const commonality = getGetChildrenCommonality(nodeId);
                                                    const commonItems = customItems.filter(item => commonality.get(item.index) === 'common');
                                                    const partialItems = customItems.filter(item => commonality.get(item.index) === 'partial' || !commonality.has(item.index));

                                                    const returnAsControl = (
                                                        <div style={{ display: 'flex', gap: '10px', fontSize: '11px', color: '#94a3b8', alignItems: 'center' }}>
                                                            <span>Return as:</span>
                                                            <label style={{ display: 'flex', alignItems: 'center', gap: '3px', cursor: 'pointer' }}>
                                                                <input type="radio" checked={returnAs === 'child'} onChange={() => setReturnAs('child')} onClick={(e) => e.stopPropagation()} /> Child
                                                            </label>
                                                            <label style={{ display: 'flex', alignItems: 'center', gap: '3px', cursor: 'pointer' }}>
                                                                <input type="radio" checked={returnAs === 'children'} onChange={() => setReturnAs('children')} onClick={(e) => e.stopPropagation()} /> Children
                                                            </label>
                                                        </div>
                                                    );

                                                    const elementInputConnection = connections.find((c) => c.toId === nodeId && c.toInput === 'input0');
                                                    const elementInputSource = elementInputConnection
                                                        ? elements.find((e) => e.id === elementInputConnection.fromId)
                                                        : null;

                                                    return (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }} onClick={(e) => e.stopPropagation()}>
                                                            <div style={{ fontSize: '10px', color: elementInputSource ? '#86efac' : '#94a3b8' }}>
                                                                {elementInputSource
                                                                    ? `Element: from ${elementInputSource.name || elementInputSource.type} pin`
                                                                    : 'Element: connect an element to the Element pin'}
                                                            </div>
                                                            {elementInputSource && detected.length === 0 && (
                                                                <div style={{ fontSize: '10px', color: '#94a3b8' }}>Options appear once this element's children are found in the preview.</div>
                                                            )}
                                                            {detected.length > 0 && (
                                                            <>
                                                            <select
                                                                className="input-control"
                                                                value={mode}
                                                                onChange={(e) => setMode(e.target.value as GetChildrenMode)}
                                                                onClick={(e) => e.stopPropagation()}
                                                            >
                                                                <option value="single">Single</option>
                                                                <option value="all">All</option>
                                                                <option value="custom">Custom</option>
                                                            </select>

                                                            {mode === 'single' && (
                                                                    <select
                                                                        className="input-control"
                                                                        value={String(singleIndex)}
                                                                        onChange={(e) => setSingle(Number(e.target.value))}
                                                                        onClick={(e) => e.stopPropagation()}
                                                                    >
                                                                        {singleOptions.map((option) => (
                                                                            <option key={option.value} value={String(option.value)}>{option.label}</option>
                                                                        ))}
                                                                    </select>
                                                            )}

                                                            {mode === 'all' && (
                                                                <>
                                                                    <div style={{ fontSize: '10px', color: '#94a3b8' }}>
                                                                        {`${detected.length} child${detected.length === 1 ? '' : 'ren'} detected`}
                                                                    </div>
                                                                    {returnAsControl}
                                                                </>
                                                            )}

                                                            {mode === 'custom' && (
                                                                <>
                                                                    {commonItems.length > 0 && (
                                                                        <>
                                                                            <button
                                                                                type="button"
                                                                                className="input-control"
                                                                                style={{ textAlign: 'left', cursor: 'pointer', background: 'rgba(34,197,94,0.1)' }}
                                                                                onClick={(e) => { e.stopPropagation(); toggleExpanded(); }}
                                                                            >
                                                                                Common ({commonItems.filter(i => i.selected).length}/{commonItems.length}) {listExpanded ? '▾' : '▸'}
                                                                            </button>
                                                                            {listExpanded && (
                                                                                <div className="nl-scroll-guard" style={{ maxHeight: '160px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                                                    {commonItems.map((item) => (
                                                                                        <div
                                                                                            key={item.index}
                                                                                            onClick={(e) => { e.stopPropagation(); toggleChild(item.index); }}
                                                                                            title={item.selected ? 'Click to deselect' : 'Click to select'}
                                                                                            style={{
                                                                                                cursor: 'pointer',
                                                                                                userSelect: 'none',
                                                                                                fontSize: '11px',
                                                                                                padding: '3px 6px',
                                                                                                borderRadius: '3px',
                                                                                                display: 'flex',
                                                                                                justifyContent: 'space-between',
                                                                                                alignItems: 'center',
                                                                                                background: item.selected ? 'rgba(34,197,94,0.20)' : 'rgba(239,68,68,0.12)',
                                                                                                color: item.selected ? '#86efac' : '#fca5a5',
                                                                                            }}
                                                                                        >
                                                                                            <span>{item.missing ? '⚠ ' : ''}{item.label}</span>
                                                                                        </div>
                                                                                    ))}
                                                                                </div>
                                                                            )}
                                                                        </>
                                                                    )}
                                                                    {partialItems.length > 0 && (
                                                                        <>
                                                                            <button
                                                                                type="button"
                                                                                className="input-control"
                                                                                style={{ textAlign: 'left', cursor: 'pointer', background: 'rgba(239,68,68,0.1)', marginTop: commonItems.length > 0 ? '4px' : '0' }}
                                                                                onClick={(e) => { e.stopPropagation(); toggleExpanded(); }}
                                                                            >
                                                                                Partial ({partialItems.filter(i => i.selected).length}/{partialItems.length}) {listExpanded ? '▾' : '▸'}
                                                                            </button>
                                                                            {listExpanded && (
                                                                                <div className="nl-scroll-guard" style={{ maxHeight: '160px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                                                    {partialItems.map((item) => (
                                                                                        <div
                                                                                            key={item.index}
                                                                                            onClick={(e) => { e.stopPropagation(); toggleChild(item.index); }}
                                                                                            title={item.selected ? 'Click to deselect' : 'Click to select'}
                                                                                            style={{
                                                                                                cursor: 'pointer',
                                                                                                userSelect: 'none',
                                                                                                fontSize: '11px',
                                                                                                padding: '3px 6px',
                                                                                                borderRadius: '3px',
                                                                                                display: 'flex',
                                                                                                justifyContent: 'space-between',
                                                                                                alignItems: 'center',
                                                                                                background: item.selected ? 'rgba(34,197,94,0.20)' : 'rgba(239,68,68,0.12)',
                                                                                                color: item.selected ? '#86efac' : '#fca5a5',
                                                                                            }}
                                                                                        >
                                                                                            <span>{item.missing ? '⚠ ' : ''}{item.label}</span>
                                                                                        </div>
                                                                                    ))}
                                                                                </div>
                                                                            )}
                                                                        </>
                                                                    )}
                                                                    {commonItems.length === 0 && partialItems.length === 0 && (
                                                                        <>
                                                                            <button
                                                                                type="button"
                                                                                className="input-control"
                                                                                style={{ textAlign: 'left', cursor: 'pointer' }}
                                                                                onClick={(e) => { e.stopPropagation(); toggleExpanded(); }}
                                                                            >
                                                                                Children {listExpanded ? '▾' : '▸'} ({selected.length} selected)
                                                                            </button>
                                                                            {listExpanded && (
                                                                                <div className="nl-scroll-guard" style={{ maxHeight: '160px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                                                    {customItems.length === 0 && (
                                                                                        <div style={{ fontSize: '10px', color: '#94a3b8', padding: '2px 4px' }}>No children detected.</div>
                                                                                    )}
                                                                                    {customItems.map((item) => (
                                                                                        <div
                                                                                            key={item.index}
                                                                                            onClick={(e) => { e.stopPropagation(); toggleChild(item.index); }}
                                                                                            title={item.selected ? 'Click to deselect' : 'Click to select'}
                                                                                            style={{
                                                                                                cursor: 'pointer',
                                                                                                userSelect: 'none',
                                                                                                fontSize: '11px',
                                                                                                padding: '3px 6px',
                                                                                                borderRadius: '3px',
                                                                                                display: 'flex',
                                                                                                justifyContent: 'space-between',
                                                                                                alignItems: 'center',
                                                                                                background: item.selected ? 'rgba(34,197,94,0.20)' : 'rgba(239,68,68,0.12)',
                                                                                                color: item.selected ? '#86efac' : '#fca5a5',
                                                                                            }}
                                                                                        >
                                                                                            <span>{item.missing ? '⚠ ' : ''}{item.label}</span>
                                                                                        </div>
                                                                                    ))}
                                                                                </div>
                                                                            )}
                                                                        </>
                                                                    )}
                                                                    {returnAsControl}
                                                                </>
                                                            )}
                                                            </>
                                                            )}
                                                        </div>
                                                    );
                                                })()
                                            ) : isMemoryNodeType(el.type) ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'center', justifyContent: 'center', minHeight: '40px', color: '#aaa', fontSize: '11px' }}>
                                                    Configure in sidebar
                                                </div>
                                            ) : el.type === 'event-element' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                    {connections.some((connection) => connection.toId === el.id && connection.toInput === 'input0') && <div style={{ fontSize: '10px', color: '#86efac' }}>Element: connected</div>}
                                                    {!connections.some((connection) => connection.toId === el.id && connection.toInput === 'input0') && (el.data?.eventUseManualId ? (
                                                        <input
                                                            type="text"
                                                            className="input-control"
                                                            value={el.data?.eventId || ''}
                                                            placeholder="Element ID"
                                                            onChange={(e) => {
                                                                const eventId = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, eventId } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                    ) : (
                                                        <select
                                                            className="input-control"
                                                            value={el.data?.eventElement || ''}
                                                            onChange={(e) => {
                                                                const eventElement = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, eventElement } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            <option value="">-- Target --</option>
                                                            {detectedElements.map(d => (
                                                                <option key={d.id} value={d.id}>{d.name || d.id} ({d.id})</option>
                                                            ))}
                                                        </select>
                                                    ))}
                                                    <select
                                                        className="input-control"
                                                        value={el.data?.eventType || 'click'}
                                                        onChange={(e) => {
                                                            const eventType = e.target.value;
                                                            setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                elem.id === el.id ? { ...elem, data: { ...elem.data, eventType } } : elem
                                                            )));
                                                        }}
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <option value="click">click</option>
                                                        <option value="change">change</option>
                                                        <option value="input">input</option>
                                                        <option value="focus">focus</option>
                                                        <option value="blur">blur</option>
                                                        <option value="keyup">keyup</option>
                                                        <option value="keydown">keydown</option>
                                                    </select>
                                                    {!connections.some((connection) => connection.toId === el.id && connection.toInput === 'input0') && <div style={{ marginTop: '8px', paddingTop: '8px', paddingBottom: '6px', borderTop: '1px solid rgba(255,255,255,0.28)', minHeight: '26px' }}>
                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#94a3b8', cursor: 'pointer', userSelect: 'none' }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={!!el.data?.eventUseManualId}
                                                                onChange={(e) => {
                                                                    const eventUseManualId = e.target.checked;
                                                                    setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                        elem.id === el.id ? { ...elem, data: { ...elem.data, eventUseManualId } } : elem
                                                                    )));
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                style={{ cursor: 'pointer' }}
                                                            />
                                                            Manual ID
                                                        </label>
                                                    </div>}
                                                </div>
                                            ) : el.type === 'event-id' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                    {el.data?.eventUseManualId ? (
                                                        <input
                                                            type="text"
                                                            className="input-control"
                                                            value={el.data?.eventId || ''}
                                                            placeholder="Element ID"
                                                            onChange={(e) => {
                                                                const eventId = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, eventId } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                    ) : (
                                                        <select
                                                            className="input-control"
                                                            value={el.data?.eventElement || ''}
                                                            onChange={(e) => {
                                                                const eventElement = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, eventElement } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            <option value="">-- Target --</option>
                                                            {detectedElements.map(d => (
                                                                <option key={d.id} value={d.id}>{d.name || d.id} ({d.id})</option>
                                                            ))}
                                                        </select>
                                                    )}
                                                    <select
                                                        className="input-control"
                                                        value={el.data?.eventType || 'click'}
                                                        onChange={(e) => {
                                                            const eventType = e.target.value;
                                                            setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                elem.id === el.id ? { ...elem, data: { ...elem.data, eventType } } : elem
                                                            )));
                                                        }}
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <option value="click">click</option>
                                                        <option value="change">change</option>
                                                        <option value="input">input</option>
                                                        <option value="focus">focus</option>
                                                        <option value="blur">blur</option>
                                                        <option value="keyup">keyup</option>
                                                        <option value="keydown">keydown</option>
                                                    </select>
                                                    <div style={{ marginTop: '8px', paddingTop: '8px', paddingBottom: '6px', borderTop: '1px solid rgba(255,255,255,0.28)', minHeight: '26px' }}>
                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#94a3b8', cursor: 'pointer', userSelect: 'none' }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={!!el.data?.eventUseManualId}
                                                                onChange={(e) => {
                                                                    const eventUseManualId = e.target.checked;
                                                                    setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                        elem.id === el.id ? { ...elem, data: { ...elem.data, eventUseManualId } } : elem
                                                                    )));
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                style={{ cursor: 'pointer' }}
                                                            />
                                                            Manual ID
                                                        </label>
                                                    </div>
                                                </div>
                                            ) : el.type === 'event-processor' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }} onClick={(e) => e.stopPropagation()}>
                                                    <label className="reverse-toggle">
                                                        <input
                                                            type="checkbox"
                                                            checked={el.data?.passOnlyOnEvent !== false}
                                                            onChange={(e) => {
                                                                const checked = e.target.checked;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem => elem.id === el.id ? { ...elem, data: { ...elem.data, passOnlyOnEvent: checked } } : elem)));
                                                            }}
                                                        />
                                                        Only when event fires
                                                    </label>
                                                    <div style={{ fontSize: '10px', color: '#94a3b8', lineHeight: 1.35 }}>
                                                        {el.data?.passOnlyOnEvent !== false ? 'Payload passes only when the event fires.' : 'Payload always passes (event ignored).'}
                                                    </div>
                                                </div>
                                            ) : el.type === 'element' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                    {(!isGutenbergHost || el.data?.elementUseManualId) ? (
                                                        <input
                                                            type="text"
                                                            className="input-control"
                                                            value={el.data?.customElementId || ''}
                                                            placeholder="Element ID"
                                                            onChange={(e) => {
                                                                const customElementId = e.target.value;
                                                                setElements(prev =>
                                                                    updateElementValueTypes(
                                                                        prev.map(elem =>
                                                                            elem.id === el.id
                                                                                ? { ...elem, data: { ...elem.data, customElementId, outputs: [] } }
                                                                                : elem
                                                                        )
                                                                    )
                                                                );
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                    ) : (
                                                        <select
                                                            className="input-control"
                                                            value={el.data?.selectedElement || ''}
                                                            onChange={(e) => {
                                                                const selectedElementId = e.target.value;
                                                                const selectedElement = detectedElements.find(d => d.id === selectedElementId);
                                                                setElements(prev =>
                                                                    updateElementValueTypes(
                                                                        prev.map(elem =>
                                                                            elem.id === el.id
                                                                                ? { ...elem, data: { ...elem.data, selectedElement: selectedElementId, outputs: selectedElement?.outputs || [] } }
                                                                                : elem
                                                                        )
                                                                    )
                                                                );
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            <option value="">-- Element --</option>
                                                            {detectedElements.map(d => (
                                                                <option key={d.id} value={d.id}>{d.id}</option>
                                                            ))}
                                                        </select>
                                                    )}
                                                    {!connections.some((connection) => connection.toId === el.id && connection.toInput === 'input0') && isGutenbergHost && (
                                                    <div style={{ marginTop: '6px', borderTop: '1px solid rgba(255,255,255,0.28)', paddingTop: '6px', paddingBottom: '4px' }}>
                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#94a3b8', cursor: 'pointer', userSelect: 'none' }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={!!el.data?.elementUseManualId}
                                                                onChange={(e) => {
                                                                    const elementUseManualId = e.target.checked;
                                                                    setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                        elem.id === el.id ? { ...elem, data: { ...elem.data, elementUseManualId } } : elem
                                                                    )));
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                style={{ cursor: 'pointer' }}
                                                            />
                                                            Manual ID
                                                        </label>
                                                    </div>
                                                    )}
                                                </div>
                                            ) : el.type === 'output' ? (
                                                (() => {
                                                const outputElementConnection = connections.find((c) => c.toId === el.id && c.toInput === 'input0');
                                                const outputElementSource = outputElementConnection
                                                    ? elements.find((e) => e.id === outputElementConnection.fromId)
                                                    : null;
                                                return (
                                                <div className="node-output-controls" style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                                    {!customNodeMode && (
                                                        <>
                                                            {outputElementSource ? (
                                                                <div style={{ fontSize: '10px', color: '#86efac' }}>
                                                                    Target: {outputElementSource.name || outputElementSource.type} pin (ID controls disabled)
                                                                </div>
                                                            ) : el.data?.useIdInput ? (
                                                                <input
                                                                    type="text"
                                                                    className="input-control output-target-control"
                                                                    value={el.data?.selectedElement || ''}
                                                                    onChange={(e) => {
                                                                        const selectedElementId = e.target.value;
                                                                        setElements(prev =>
                                                                            updateElementValueTypes(
                                                                                prev.map(elem =>
                                                                                    elem.id === el.id
                                                                                        ? { ...elem, data: { ...elem.data, selectedElement: selectedElementId, outputs: [] }, name: selectedElementId || 'Output' }
                                                                                        : elem
                                                                                )
                                                                            )
                                                                        );
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    placeholder="Element ID"
                                                                />
                                                            ) : (
                                                                <select
                                                                    className="input-control output-target-control"
                                                                    value={el.data?.selectedElement || ''}
                                                                    onChange={(e) => {
                                                                        const selectedElementId = e.target.value;
                                                                        const selectedElement = detectedElements.find(d => d.id === selectedElementId);
                                                                        setElements(prev =>
                                                                            updateElementValueTypes(
                                                                                prev.map(elem =>
                                                                                    elem.id === el.id
                                                                                        ? { ...elem, data: { ...elem.data, selectedElement: selectedElementId, outputs: selectedElement?.outputs || [] }, name: selectedElementId || 'Output' }
                                                                                        : elem
                                                                                )
                                                                            )
                                                                        );
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                >
                                                                    <option value="">-- Target --</option>
                                                                    {detectedElements.map(d => (
                                                                        <option key={d.id} value={d.id}>{d.id}</option>
                                                                    ))}
                                                                </select>
                                                            )}
                                                            <div style={{ marginTop: '4px', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '4px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                                            {!outputElementSource && (
                                                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#aaa', cursor: 'pointer', userSelect: 'none' }} onClick={(e) => e.stopPropagation()}>
                                                                <input
                                                                    type="checkbox"
                                                                    checked={el.data?.useIdInput || false}
                                                                    onChange={(e) => {
                                                                        const checked = e.target.checked;
                                                                        setElements(prev =>
                                                                            prev.map(elem =>
                                                                                elem.id === el.id
                                                                                    ? { ...elem, data: { ...elem.data, useIdInput: checked, selectedElement: checked ? '' : el.data?.selectedElement } }
                                                                                    : elem
                                                                            )
                                                                        );
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    style={{ cursor: 'pointer' }}
                                                                />
                                                                Use ID Input
                                                            </label>
                                                            )}
                                                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#aaa', cursor: 'pointer', userSelect: 'none' }} onClick={(e) => e.stopPropagation()}>
                                                                <input
                                                                    type="checkbox"
                                                                    checked={el.data?.executeOnLoad !== false}
                                                                    onChange={(e) => {
                                                                        const checked = e.target.checked;
                                                                        setElements(prev =>
                                                                            prev.map(elem =>
                                                                                elem.id === el.id
                                                                                    ? { ...elem, data: { ...elem.data, executeOnLoad: checked } }
                                                                                    : elem
                                                                            )
                                                                        );
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    style={{ cursor: 'pointer' }}
                                                                />
                                                                Execute on page load
                                                            </label>
                                                            </div>
                                                        </>
                                                    )}
                                                    {customNodeMode && (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }} onClick={(e) => e.stopPropagation()}>
                                                            {outputInputLabels.map((defaultLabel, i) => (
                                                                <input
                                                                    key={i}
                                                                    type="text"
                                                                    className="input-control"
                                                                    value={(el.data?.outputLabels?.[i] ?? defaultLabel)}
                                                                    placeholder={defaultLabel}
                                                                    onChange={(e) => {
                                                                        const val = e.target.value;
                                                                        setElements(prev => prev.map(elem => {
                                                                            if (elem.id !== el.id) return elem;
                                                                            const labels = [...(elem.data?.outputLabels || outputInputLabels)];
                                                                            labels[i] = val;
                                                                            return { ...elem, data: { ...elem.data, outputLabels: labels } };
                                                                        }));
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    style={{ fontSize: '10px' }}
                                                                />
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                                );
                                                })()
                                            ) : el.type === 'string-split' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }} onClick={(e) => e.stopPropagation()}>
                                                    <ConfigFieldLabel>Delimiter</ConfigFieldLabel>
                                                    <input type="text" className="input-control" value={el.data?.splitDelimiter ?? ','} placeholder="," onChange={(e) => { const v = e.target.value; setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, splitDelimiter: v } } : em)); }} onClick={(e) => e.stopPropagation()} />
                                                    <ConfigFieldLabel>Part Index</ConfigFieldLabel>
                                                    <input type="number" className="input-control" value={String(el.data?.splitIndex ?? 0)} placeholder="0" min={0} onChange={(e) => { const v = parseInt(e.target.value, 10); setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, splitIndex: Number.isFinite(v) ? v : 0 } } : em)); }} onClick={(e) => e.stopPropagation()} />
                                                </div>
                                            ) : el.type === 'string-replace' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }} onClick={(e) => e.stopPropagation()}>
                                                    <input type="text" className="input-control" value={el.data?.replaceFind ?? ''} placeholder="Find" onChange={(e) => { const v = e.target.value; setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, replaceFind: v } } : em)); }} onClick={(e) => e.stopPropagation()} />
                                                    <input type="text" className="input-control" value={el.data?.replaceWith ?? ''} placeholder="Replace with" onChange={(e) => { const v = e.target.value; setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, replaceWith: v } } : em)); }} onClick={(e) => e.stopPropagation()} />
                                                </div>
                                            ) : el.type === 'number-parse' ? (
                                                <div onClick={(e) => e.stopPropagation()}>
                                                    <ConfigFieldLabel>Base of the text</ConfigFieldLabel>
                                                    <select className="input-control" value={String(el.data?.parseRadix ?? 10)} onChange={(e) => { const v = parseInt(e.target.value, 10); setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, parseRadix: v } } : em)); }} onClick={(e) => e.stopPropagation()}>
                                                        <option value="10">Base 10</option>
                                                        <option value="16">Base 16 (hex)</option>
                                                        <option value="2">Base 2 (binary)</option>
                                                        <option value="8">Base 8 (octal)</option>
                                                    </select>
                                                </div>
                                            ) : el.type === 'number-to-base' ? (
                                                <div onClick={(e) => e.stopPropagation()}>
                                                    <ConfigFieldLabel>Base</ConfigFieldLabel>
                                                    <select className="input-control" value={String(el.data?.parseRadix ?? 16)} onChange={(e) => { const v = parseInt(e.target.value, 10); setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, parseRadix: v } } : em)); }} onClick={(e) => e.stopPropagation()}>
                                                        <option value="10">Base 10 (decimal)</option>
                                                        <option value="16">Base 16 (hex)</option>
                                                        <option value="2">Base 2 (binary)</option>
                                                        <option value="8">Base 8 (octal)</option>
                                                    </select>
                                                    <div style={{ marginTop: '4px' }}>
                                                        <ConfigFieldLabel>Minimum Digits (zero-padded)</ConfigFieldLabel>
                                                        <input type="number" className="input-control" min={0} max={16} value={String(el.data?.minLength ?? 0)} placeholder="0" onChange={(e) => { const v = parseInt(e.target.value, 10); setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, minLength: Number.isFinite(v) ? v : 0 } } : em)); }} onClick={(e) => e.stopPropagation()} />
                                                    </div>
                                                </div>
                                            ) : el.type === 'multi-concat' ? (
                                                <div onClick={(e) => e.stopPropagation()}>
                                                    <select className="input-control" value={String(el.data?.inputCount ?? 3)} onChange={(e) => { const v = parseInt(e.target.value, 10); setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, inputCount: v } } : em)); }} onClick={(e) => e.stopPropagation()}>
                                                        <option value="2">2 inputs</option>
                                                        <option value="3">3 inputs</option>
                                                        <option value="4">4 inputs</option>
                                                        <option value="5">5 inputs</option>
                                                        <option value="6">6 inputs</option>
                                                        <option value="7">7 inputs</option>
                                                        <option value="8">8 inputs</option>
                                                    </select>
                                                </div>
                                            ) : el.type === 'object-build' ? (
                                                (() => {
                                                    const keyCount = Math.max(1, Math.min(8, Number(el.data?.inputCount) || 3));
                                                    const keys = Array.isArray(el.data?.objectKeys) ? el.data.objectKeys : [];
                                                    return (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                            <ConfigFieldLabel>Number of Keys (1-8)</ConfigFieldLabel>
                                                            <select
                                                                className="input-control"
                                                                value={String(keyCount)}
                                                                onChange={(e) => {
                                                                    const v = parseInt(e.target.value, 10);
                                                                    setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, inputCount: v } } : em));
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                            >
                                                                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                                                                    <option key={n} value={n}>{n} key{n === 1 ? '' : 's'}</option>
                                                                ))}
                                                            </select>
                                                            {Array.from({ length: keyCount }, (_, i) => (
                                                                <input
                                                                    key={i}
                                                                    type="text"
                                                                    className="input-control"
                                                                    value={keys[i] ?? ''}
                                                                    placeholder={`key${i + 1}`}
                                                                    onChange={(e) => {
                                                                        const val = e.target.value;
                                                                        setElements(prev => prev.map(em => {
                                                                            if (em.id !== el.id) return em;
                                                                            const nextKeys = Array.isArray(em.data?.objectKeys) ? [...em.data.objectKeys] : [];
                                                                            nextKeys[i] = val;
                                                                            return { ...em, data: { ...em.data, objectKeys: nextKeys } };
                                                                        }));
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                />
                                                            ))}
                                                        </div>
                                                    );
                                                })()
                                            ) : el.type === 'json-body' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'center', justifyContent: 'center', minHeight: '40px', color: '#aaa', fontSize: '11px' }}>
                                                    Configure in sidebar
                                                </div>
                                            ) : el.type === 'css-join' ? (
                                                (() => {
                                                    const joinCount = Math.max(2, Math.min(8, Number(el.data?.inputCount) || 3));
                                                    const propertyNames = Array.isArray(el.data?.cssJoinPropertyNames) ? el.data.cssJoinPropertyNames : [];
                                                    return (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                            <div style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title="Number of inputs to join (2-8)">
                                                                Inputs to join (2-8)
                                                            </div>
                                                            <input
                                                                type="number"
                                                                className="input-control"
                                                                min={2}
                                                                max={8}
                                                                step={1}
                                                                value={String(el.data?.inputCount ?? 3)}
                                                                onChange={(e) => {
                                                                    const raw = parseInt(e.target.value, 10);
                                                                    const next = Number.isFinite(raw) ? Math.max(2, Math.min(8, raw)) : 3;
                                                                    setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, inputCount: next } } : em));
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                placeholder="2-8"
                                                            />
                                                            <div
                                                                style={{ color: '#aaa', fontSize: '11px', marginBottom: '3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                                                                title={'Optional CSS property name per input: fill it in to join bare values (e.g. from CSS Color or a Display value) into one declaration list, e.g. "color: red; display: block". Leave it empty when the input already contains "property: value".'}
                                                            >
                                                                CSS property per input (optional)
                                                            </div>
                                                            {Array.from({ length: joinCount }, (_, i) => (
                                                                <input
                                                                    key={i}
                                                                    type="text"
                                                                    className="input-control"
                                                                    value={propertyNames[i] ?? ''}
                                                                    placeholder={`Property ${i + 1} (e.g. color) -- optional`}
                                                                    onChange={(e) => {
                                                                        const val = e.target.value;
                                                                        setElements(prev => prev.map(em => {
                                                                            if (em.id !== el.id) return em;
                                                                            const nextNames = Array.isArray(em.data?.cssJoinPropertyNames) ? [...em.data.cssJoinPropertyNames] : [];
                                                                            nextNames[i] = val;
                                                                            return { ...em, data: { ...em.data, cssJoinPropertyNames: nextNames } };
                                                                        }));
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                />
                                                            ))}
                                                        </div>
                                                    );
                                                })()
                                            ) : el.type === 'css-unit' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                    <ConfigFieldLabel>Value</ConfigFieldLabel>
                                                    <input
                                                        type="number"
                                                        className="input-control"
                                                        value={String(el.data?.cssUnitValue ?? '0')}
                                                        onChange={(e) => {
                                                            const next = e.target.value;
                                                            setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, cssUnitValue: next } } : em));
                                                        }}
                                                        onClick={(e) => e.stopPropagation()}
                                                        placeholder="0"
                                                    />
                                                    <select className="input-control" value={el.data?.cssUnit ?? 'px'} onChange={(e) => { const v = e.target.value; setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, cssUnit: v } } : em)); }} onClick={(e) => e.stopPropagation()}>
                                                        <option value="px">px</option>
                                                        <option value="%">%</option>
                                                        <option value="em">em</option>
                                                        <option value="rem">rem</option>
                                                        <option value="vw">vw</option>
                                                        <option value="vh">vh</option>
                                                        <option value="pt">pt</option>
                                                        <option value="cm">cm</option>
                                                    </select>
                                                </div>
                                            ) : el.type === 'css-display' ? (
                                                <div onClick={(e) => e.stopPropagation()}>
                                                    <select className="input-control" value={el.data?.cssDisplay ?? 'block'} onChange={(e) => { const v = e.target.value; setElements(prev => prev.map(em => em.id === el.id ? { ...em, data: { ...em.data, cssDisplay: v } } : em)); }} onClick={(e) => e.stopPropagation()}>
                                                        <option value="block">block</option>
                                                        <option value="none">none</option>
                                                        <option value="flex">flex</option>
                                                        <option value="inline-flex">inline-flex</option>
                                                        <option value="grid">grid</option>
                                                        <option value="inline">inline</option>
                                                        <option value="inline-block">inline-block</option>
                                                        <option value="contents">contents</option>
                                                        <option value="hidden">hidden</option>
                                                    </select>
                                                </div>
                                            ) : el.type === 'css-text' ? (
                                                <div onClick={(e) => e.stopPropagation()}>
                                                    <button
                                                        style={{ width: '100%', padding: '4px 8px', fontSize: '11px', background: '#4a1d96', color: '#fff', border: 'none', borderRadius: '3px', cursor: 'pointer' }}
                                                        onClick={(e) => { e.stopPropagation(); setCssEditorNodeId(el.id); }}
                                                    >
                                                        {el.data?.cssText ? 'Edit CSS [saved]' : 'Edit CSS...'}
                                                    </button>
                                                </div>
                                            ) : (el.type === 'event-element' || el.type === 'event-id') ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                    {connections.some((connection) => connection.toId === el.id && connection.toInput === 'input0') && <div style={{ fontSize: '10px', color: '#86efac' }}>Element: connected</div>}
                                                    {!connections.some((connection) => connection.toId === el.id && connection.toInput === 'input0') && (el.data?.eventUseManualId ? (
                                                        <input
                                                            type="text"
                                                            className="input-control"
                                                            value={el.data?.eventId || ''}
                                                            placeholder="Element ID"
                                                            onChange={(e) => {
                                                                const eventId = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, eventId } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                    ) : (
                                                        <select
                                                            className="input-control"
                                                            value={el.data?.eventElement || ''}
                                                            onChange={(e) => {
                                                                const eventElement = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, eventElement } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            <option value="">-- Target --</option>
                                                            {detectedElements.map(d => (
                                                                <option key={d.id} value={d.id}>{d.name || d.id} ({d.id})</option>
                                                            ))}
                                                        </select>
                                                    ))}
                                                    <select
                                                        className="input-control"
                                                        value={el.data?.eventType || 'click'}
                                                        onChange={(e) => {
                                                            const eventType = e.target.value;
                                                            setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                elem.id === el.id ? { ...elem, data: { ...elem.data, eventType } } : elem
                                                            )));
                                                        }}
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <option value="click">click</option>
                                                        <option value="change">change</option>
                                                        <option value="input">input</option>
                                                        <option value="focus">focus</option>
                                                        <option value="blur">blur</option>
                                                        <option value="keyup">keyup</option>
                                                        <option value="keydown">keydown</option>
                                                    </select>
                                                    {!connections.some((connection) => connection.toId === el.id && connection.toInput === 'input0') && <div style={{ marginTop: '4px', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '4px' }}>
                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#94a3b8', cursor: 'pointer', userSelect: 'none' }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={!!el.data?.eventUseManualId}
                                                                onChange={(e) => {
                                                                    const eventUseManualId = e.target.checked;
                                                                    setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                        elem.id === el.id ? { ...elem, data: { ...elem.data, eventUseManualId } } : elem
                                                                    )));
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                style={{ cursor: 'pointer' }}
                                                            />
                                                            Manual ID
                                                        </label>
                                                    </div>}
                                                </div>
                                            ) : el.type === 'element-ref' || el.type === 'form-data' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                    {(!isGutenbergHost || el.data?.elementUseManualId) ? (
                                                        <input
                                                            type="text"
                                                            className="input-control"
                                                            value={el.data?.customElementId || ''}
                                                            placeholder="Element ID"
                                                            onChange={(e) => {
                                                                const customElementId = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, customElementId } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                    ) : (
                                                        <select
                                                            className="input-control"
                                                            value={el.data?.selectedElement || ''}
                                                            onChange={(e) => {
                                                                const selectedElement = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, selectedElement } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            <option value="">-- Element --</option>
                                                            {detectedElements.map(d => (
                                                                <option key={d.id} value={d.id}>{d.id}</option>
                                                            ))}
                                                        </select>
                                                    )}
                                                    {isGutenbergHost && (
                                                    <div style={{ marginTop: '4px', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '4px' }}>
                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#94a3b8', cursor: 'pointer', userSelect: 'none' }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={!!el.data?.elementUseManualId}
                                                                onChange={(e) => {
                                                                    const elementUseManualId = e.target.checked;
                                                                    setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                        elem.id === el.id ? { ...elem, data: { ...elem.data, elementUseManualId } } : elem
                                                                    )));
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                style={{ cursor: 'pointer' }}
                                                            />
                                                            Manual ID
                                                        </label>
                                                    </div>
                                                    )}
                                                </div>
                                            ) : DB_NODE_TYPES.has(el.type) ? (
                                                renderDbNodeControls(el)
                                            ) : PANEL_NODE_TYPES.has(el.type) ? (
                                                renderDomNodeControls(el)
                                            ) : el.type === 'send-email' ? (
                                                renderSendEmailControls(el)
                                            ) : el.type === 'element-property' ? (
                                                (() => {
                                                    const connId = connections.find(c => c.toId === el.id && c.toInput === 'input0')?.fromId;
                                                    const connRef = connId ? elements.find(e => e.id === connId) : null;
                                                    const refElId = connRef?.data?.elementUseManualId
                                                        ? String(connRef?.data?.customElementId || '')
                                                        : String(connRef?.data?.selectedElement || '');
                                                    const detEl = refElId ? detectedElements.find(d => d.id === refElId) : null;
                                                    const knownProps: Array<{ key: string; type: 'number' | 'string' | 'boolean' }> = getElementTypeProps(detEl);
                                                    const currentProp = el.data?.elementProperty || '';
                                                    const useManual = !!el.data?.elementPropertyUseManual;
                                                    const inferredType = knownProps.find(p => p.key === currentProp)?.type;
                                                    return (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                            {useManual ? (
                                                                <input
                                                                    type="text"
                                                                    className="input-control"
                                                                    value={currentProp}
                                                                    placeholder="e.g. value, max, data-x"
                                                                    onChange={(e) => {
                                                                        const elementProperty = e.target.value;
                                                                        setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                            elem.id === el.id ? { ...elem, data: { ...elem.data, elementProperty, elementPropertyType: undefined } } : elem
                                                                        )));
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                />
                                                            ) : knownProps.length > 0 ? (
                                                                <select
                                                                    className="input-control"
                                                                    value={currentProp}
                                                                    onChange={(e) => {
                                                                        const elementProperty = e.target.value;
                                                                        const propType = knownProps.find(p => p.key === elementProperty)?.type;
                                                                        setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                            elem.id === el.id ? { ...elem, data: { ...elem.data, elementProperty, elementPropertyType: propType } } : elem
                                                                        )));
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                >
                                                                    <option value="">-- Property --</option>
                                                                    {knownProps.map(p => (
                                                                        <option key={p.key} value={p.key}>{p.key} ({p.type})</option>
                                                                    ))}
                                                                </select>
                                                            ) : (
                                                                <input
                                                                    type="text"
                                                                    className="input-control"
                                                                    value={currentProp}
                                                                    placeholder="Connect element first"
                                                                    onChange={(e) => {
                                                                        const elementProperty = e.target.value;
                                                                        setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                            elem.id === el.id ? { ...elem, data: { ...elem.data, elementProperty } } : elem
                                                                        )));
                                                                    }}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                />
                                                            )}
                                                            {!useManual && inferredType && (
                                                                <div style={{ fontSize: '10px', color: '#64748b' }}>Type: {inferredType}</div>
                                                            )}
                                                            <div style={{ marginTop: '4px', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '4px' }}>
                                                                <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#94a3b8', cursor: 'pointer', userSelect: 'none' }}>
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={useManual}
                                                                        onChange={(e) => {
                                                                            const elementPropertyUseManual = e.target.checked;
                                                                            setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                                elem.id === el.id ? { ...elem, data: { ...elem.data, elementPropertyUseManual } } : elem
                                                                            )));
                                                                        }}
                                                                        onClick={(e) => e.stopPropagation()}
                                                                        style={{ cursor: 'pointer' }}
                                                                    />
                                                                    Manual property
                                                                </label>
                                                            </div>
                                                        </div>
                                                    );
                                                })()
                                            ) : el.type === 'action-event' ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                                                    {(!isGutenbergHost || el.data?.actionUseManualId) ? (
                                                        <input
                                                            type="text"
                                                            className="input-control"
                                                            value={String(el.data?.actionTargetManualId || '')}
                                                            placeholder="Element ID"
                                                            onChange={(e) => {
                                                                const actionTargetManualId = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, actionTargetManualId } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                    ) : (
                                                        <select
                                                            className="input-control"
                                                            value={String(el.data?.actionTargetId || '')}
                                                            onChange={(e) => {
                                                                const actionTargetId = e.target.value;
                                                                setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                    elem.id === el.id ? { ...elem, data: { ...elem.data, actionTargetId } } : elem
                                                                )));
                                                            }}
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            <option value="">-- Element ID --</option>
                                                            {detectedElements.map(d => (
                                                                <option key={d.id} value={d.id}>{d.name} ({d.id})</option>
                                                            ))}
                                                        </select>
                                                    )}
                                                    <select
                                                        className="input-control"
                                                        value={String(el.data?.actionEventType || 'change')}
                                                        onChange={(e) => {
                                                            const actionEventType = e.target.value;
                                                            setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                elem.id === el.id ? { ...elem, data: { ...elem.data, actionEventType } } : elem
                                                            )));
                                                        }}
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <option value="change">change</option>
                                                        <option value="input">input</option>
                                                        <option value="click">click</option>
                                                        <option value="focus">focus</option>
                                                        <option value="blur">blur</option>
                                                        <option value="keydown">keydown</option>
                                                        <option value="keyup">keyup</option>
                                                    </select>
                                                    {isGutenbergHost && (
                                                    <div style={{ marginTop: '4px', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '4px' }}>
                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#94a3b8', cursor: 'pointer', userSelect: 'none' }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={!!el.data?.actionUseManualId}
                                                                onChange={(e) => {
                                                                    const actionUseManualId = e.target.checked;
                                                                    setElements(prev => updateElementValueTypes(prev.map(elem =>
                                                                        elem.id === el.id ? { ...elem, data: { ...elem.data, actionUseManualId } } : elem
                                                                    )));
                                                                }}
                                                                onClick={(e) => e.stopPropagation()}
                                                                style={{ cursor: 'pointer' }}
                                                            />
                                                            Manual ID
                                                        </label>
                                                    </div>
                                                    )}
                                                </div>
                                            ) : null}
                                        </div>

                                        {outputCount > 0 && (
                                            <div className="outputs-column-special">
                                                {/* Output pins */}
                                                {Array.from({ length: outputCount }).map((_, i) => (
                                                    <div key={`output-row-${i}`} className="output-row-special">
                                                        <div className="output-control-container">
                                                            {renderOutputControl(el, i)}
                                                        </div>
                                                        <div
                                                            className={`pin output type-${getOutputPinType(el, i) || 'number'}`}
                                                            data-pin-id={`output-${i}`}
                                                            data-element-id={el.id}
                                                            onMouseDown={(e) => {
                                                                e.stopPropagation();
                                                                const pinPos = getPinPosition(el, 'output', i);
                                                                setConnectionInProgress({
                                                                    elementId: el.id,
                                                                    pinType: 'output',
                                                                    pinIndex: i,
                                                                    x: pinPos.x,
                                                                    y: pinPos.y
                                                                });
                                                            }}
                                                            title={el.type === 'output' ? 'Action' : `Output ${i + 1}`}
                                                        />
                                                        <div className={`output-label ${el.type === 'get-children' ? 'get-children-output-label' : ''}`}>
                                                            {renderOutputLabel(el, i)}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    // Standard layout
                                    <>
                                        {(inputCount > 0 || isChartDataCarrier) && (
                                            <div className="inputs-column">
                                                {/* Input pins and controls */}
                                                {inputCount > 0 ? (
                                                    Array.from({ length: inputCount }).map((_, i) => {
                                                        const types = getAcceptedTypesForPin(el, i);
                                                        // Check if this is case-default Out pin connected to switch-branch
                                                        const isCaseDefaultOutPin = el.type === 'case-default' && i === 0;
                                                        const connectedToSwitchBranch = isCaseDefaultOutPin && connections.some((c) => {
                                                            if (c.fromId !== el.id || c.fromOutput !== 'output0') return false;
                                                            const targetEl = elements.find(elem => elem.id === c.toId);
                                                            return targetEl?.type === 'switch-branch';
                                                        });
                                                        
                                                        return (
                                                        <div
                                                            key={`input-row-${i}`}
                                                            className="input-row"
                                                            style={
                                                                isChartDataCarrier
                                                                    ? { visibility: 'hidden', pointerEvents: 'none' }
                                                                    : connectedToSwitchBranch
                                                                    ? { visibility: 'hidden', pointerEvents: 'none' }
                                                                    : undefined
                                                            }
                                                        >
                                                            <div className="input-label">
                                                                {getInputLabel(el, i)}
                                                            </div>
                                                            <div className="input-control-container">
                                                                {renderInputControl(el, i)}
                                                            </div>
                                                            <div
                                                                className={
                                                                    `pin input ` +
                                                                    types
                                                                        .map(t => `type-${t}`)
                                                                        .join(' ')
                                                                }
                                                                style={getPinStyleByTypes(types) as PinStyle}
                                                                data-pin-id={`input-${i}`}
                                                                data-element-id={el.id}
                                                                onMouseDown={(e) => {
                                                                    e.stopPropagation();
                                                                    const pinPos = getPinPosition(el, 'input', i);

                                                                    const existingConnection = connectionsByTargetInput.get(getConnectionLookupKey(el.id, `input${i}`));

                                                                    if (existingConnection) {
                                                                        const fromElement = elementsById.get(existingConnection.fromId);
                                                                        if (fromElement) {
                                                                            const fromPinIndex = parseInt(existingConnection.fromOutput.replace('output', ''), 10) || 0;
                                                                            const fromPinPos = getPinPosition(fromElement, 'output', fromPinIndex);
                                                                            setConnectionInProgress({
                                                                                elementId: existingConnection.fromId,
                                                                                pinType: 'output',
                                                                                pinIndex: fromPinIndex,
                                                                                x: fromPinPos.x,
                                                                                y: fromPinPos.y,
                                                                                reconnectingConnection: existingConnection
                                                                            });
                                                                            const next = connectionsRef.current.filter((conn) => conn.id !== existingConnection.id);
                                                                            syncConnectionsAndTypes(next);
                                                                        }
                                                                    } else {
                                                                        setConnectionInProgress({
                                                                            elementId: el.id,
                                                                            pinType: 'input',
                                                                            pinIndex: i,
                                                                            x: pinPos.x,
                                                                            y: pinPos.y
                                                                        });
                                                                    }
                                                                }}
                                                                title={getInputLabel(el, i) || `Input ${i + 1}`}
                                                            />
                                                        </div>
                                                    );})
                                                ) : (
                                                    <div className="chart-data-carrier-spacer" aria-hidden="true" />
                                                )}
                                            </div>
                                        )}

                                        {outputCount > 0 && (
                                            <div className="outputs-column">
                                                {/* Output pins */}
                                                {Array.from({ length: outputCount }).map((_, i) => (
                                                    <div key={`output-row-${i}`} className="output-row">
                                                        <div className="output-control-container">
                                                            {renderOutputControl(el, i)}
                                                        </div>
                                                        <div
                                                            className={`pin output type-${getOutputPinType(el, i) || 'number'}`}
                                                            data-pin-id={`output-${i}`}
                                                            data-element-id={el.id}
                                                            onMouseDown={(e) => {
                                                                e.stopPropagation();
                                                                const pinPos = getPinPosition(el, 'output', i);
                                                                setConnectionInProgress({
                                                                    elementId: el.id,
                                                                    pinType: 'output',
                                                                    pinIndex: i,
                                                                    x: pinPos.x,
                                                                    y: pinPos.y
                                                                });
                                                            }}
                                                            title={el.type === 'output' ? 'Action' : `Output ${i + 1}`}
                                                        />
                                                        <div className={`output-label ${el.type === 'get-children' ? 'get-children-output-label' : ''}`}>
                                                            {renderOutputLabel(el, i)}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </>
                                )}
                                
                                {selected === el.id && el.id !== 'main-block' && (
                                    <button
                                        className="delete-btn"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleDelete(el.id);
                                        }}
                                    >
                                        Delete
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            {rawHtmlEditor && (() => {
                const rawNode = elements.find((e) => e.id === rawHtmlEditor.nodeId);
                if (!rawNode) return null;
                const preview = analyzeRawHtmlCached(rawHtmlEditor.draft);
                const commit = () => {
                    const selected = Array.isArray(rawNode.data?.rawHtmlSlots) ? rawNode.data.rawHtmlSlots.map(String) : [];
                    if (rawHtmlEditor.draft !== String(rawNode.data?.rawHtml || '')) updateRawHtmlNode(rawNode, rawHtmlEditor.draft, selected);
                    setRawHtmlEditor(null);
                };
                return (
                    <div
                        data-raw-html-modal="1"
                        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 6000 }}
                        onClick={commit}
                    >
                        <div
                            style={{ width: '560px', background: '#1e1e2e', border: '1px solid #0f766e', borderRadius: '10px', padding: '16px', color: '#e2e8f0' }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div style={{ fontSize: '14px', fontWeight: 700, marginBottom: '6px', color: '#5eead4' }}>HTML Editor</div>
                            <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '10px' }}>
                                Write the element's HTML (e.g. <code style={{ background: '#2d2d3f', padding: '1px 4px', borderRadius: '3px' }}>{'<div class="card"><h3>Title</h3><p style="color: red">Text</p></div>'}</code>).
                                Its texts, attributes and inline styles become optional input pins. Scripts and event handlers are removed for safety.
                            </div>
                            <textarea
                                data-raw-html-editor="1"
                                style={{ width: '100%', minHeight: '220px', background: '#0f0f1a', color: '#5eead4', border: '1px solid #0f766e', borderRadius: '6px', padding: '10px', fontFamily: 'monospace', fontSize: '12px', resize: 'vertical', boxSizing: 'border-box', whiteSpace: 'pre' }}
                                value={rawHtmlEditor.draft}
                                placeholder={'<div class="card">\n  <h3>Title</h3>\n  <p>Text</p>\n</div>'}
                                onChange={(e) => {
                                    const draft = e.target.value;
                                    setRawHtmlEditor((prev) => (prev ? { ...prev, draft } : prev));
                                }}
                                spellCheck={false}
                            />
                            <div style={{ fontSize: '11px', marginTop: '6px', color: preview.removed.length ? '#fbbf24' : '#94a3b8' }}>
                                {preview.removed.length
                                    ? `Removed for safety: ${preview.removed.join(', ')}`
                                    : `${preview.slots.length} value${preview.slots.length === 1 ? '' : 's'} found (tick them in the node to get input pins).`}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' }}>
                                <button
                                    style={{ padding: '6px 14px', background: '#374151', color: '#e2e8f0', border: 'none', borderRadius: '5px', cursor: 'pointer', fontSize: '12px' }}
                                    onClick={() => setRawHtmlEditor((prev) => (prev ? { ...prev, draft: '' } : prev))}
                                >Clear</button>
                                <button
                                    style={{ padding: '6px 14px', background: '#0f766e', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', fontSize: '12px' }}
                                    onClick={commit}
                                >Done</button>
                            </div>
                        </div>
                    </div>
                );
            })()}
            {cssEditorNodeId && (() => {
                const cssNode = elements.find(e => e.id === cssEditorNodeId);
                if (!cssNode) return null;
                return (
                    <div
                        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 6000 }}
                        onClick={() => setCssEditorNodeId(null)}
                    >
                        <div
                            style={{ width: '480px', background: '#1e1e2e', border: '1px solid #4a1d96', borderRadius: '10px', padding: '16px', color: '#e2e8f0' }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div style={{ fontSize: '14px', fontWeight: 700, marginBottom: '6px', color: '#c4b5fd' }}>CSS Editor</div>
                            <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '10px' }}>
                                Write CSS property declarations (e.g. <code style={{ background: '#2d2d3f', padding: '1px 4px', borderRadius: '3px' }}>border: 1px solid red; transform: rotate(5deg)</code>).
                                These will be applied to the target element at runtime.
                            </div>
                            <textarea
                                style={{ width: '100%', minHeight: '160px', background: '#0f0f1a', color: '#c4b5fd', border: '1px solid #4a1d96', borderRadius: '6px', padding: '10px', fontFamily: 'monospace', fontSize: '12px', resize: 'vertical', boxSizing: 'border-box' }}
                                value={cssNode.data?.cssText ?? ''}
                                placeholder={'border: 1px solid red;\ntransform: rotate(5deg);\nbox-shadow: 0 4px 12px rgba(0,0,0,0.3);'}
                                onChange={(e) => {
                                    const cssText = e.target.value;
                                    setElements(prev => prev.map(em =>
                                        em.id === cssEditorNodeId ? { ...em, data: { ...em.data, cssText } } : em
                                    ));
                                }}
                                spellCheck={false}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' }}>
                                <button
                                    style={{ padding: '6px 14px', background: '#374151', color: '#e2e8f0', border: 'none', borderRadius: '5px', cursor: 'pointer', fontSize: '12px' }}
                                    onClick={() => {
                                        setElements(prev => prev.map(em =>
                                            em.id === cssEditorNodeId ? { ...em, data: { ...em.data, cssText: '' } } : em
                                        ));
                                    }}
                                >Clear</button>
                                <button
                                    style={{ padding: '6px 14px', background: '#4a1d96', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', fontSize: '12px' }}
                                    onClick={() => setCssEditorNodeId(null)}
                                >Done</button>
                            </div>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
};

export default GraphEditor;
