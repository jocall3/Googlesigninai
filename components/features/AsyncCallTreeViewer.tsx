import React, { useState, useMemo, useRef, useCallback, useEffect, createContext, useContext, useReducer } from 'react';
import { ChartBarIcon, MagnifyingGlassIcon, Bars3BottomLeftIcon, XMarkIcon, ChevronDownIcon, FunnelIcon, SortAscendingIcon, AdjustmentsHorizontalIcon, InformationCircleIcon, DocumentDuplicateIcon, ArrowPathIcon } from '../icons.tsx';

// --- Type Definitions ---
interface CallNode {
    id: string; // Unique identifier for each node
    name: string;
    duration: number;
    children?: CallNode[];
    start?: number; // Optional: precise start time for flame graph type views
    end?: number;   // Optional: precise end time for flame graph type views
    metadata?: Record<string, any>; // Generic metadata
    parent?: CallNode; // For easier traversal upwards (runtime-added)
    depth?: number; // For easier rendering (runtime-added)
    selfDuration?: number; // Calculated duration excluding children (runtime-added)
    totalChildrenDuration?: number; // Sum of immediate children durations (runtime-added)
}

interface NodeMetrics {
    totalDuration: number;
    selfDuration: number;
    maxChildDuration: number;
    minChildDuration: number;
    avgChildDuration: number;
    childCount: number;
    directChildrenDurationSum: number;
    durationPercentageOfParent: number;
    durationPercentageOfRoot: number;
    criticalPathIndicator: number; // e.g., 0-100 indicating how critical it is
    startTime: number | null;
    endTime: number | null;
}

interface ViewerState {
    treeData: CallNode | null;
    originalJson: string;
    error: string | null;
    maxOverallDuration: number;
    selectedNodeId: string | null;
    expandedNodes: Set<string>;
    searchTerm: string;
    filterMinDuration: number;
    filterMaxDuration: number;
    sortOrder: 'duration_desc' | 'duration_asc' | 'name_asc' | 'name_desc';
    displayMode: 'percentage_of_root' | 'percentage_of_parent' | 'absolute';
    highlightCriticalPath: boolean;
    showSelfDuration: boolean;
    viewType: 'tree' | 'flame' | 'icicle'; // Future expansion, currently only 'tree'
    lastParseTime: Date | null;
    isParsing: boolean;
    nodeColorScale: 'fixed' | 'dynamic'; // How colors for bars are determined
    autoExpandSearchMatches: boolean;
    enableKeyboardNavigation: boolean;
    showDetailedTimings: boolean; // For start/end times if available
    debounceTimeout: number; // For input fields
    nodeIdCounter: number; // For generating unique IDs
    exampleSelectorOpen: boolean;
}

interface ExampleData {
    id: string;
    name: string;
    json: string;
}

// --- Utility Functions ---

const generateUniqueNodeId = (prefix: string, counter: number) => `${prefix}_${counter++}`;

const calculateNodeMetrics = (node: CallNode, rootNode: CallNode, parentNode: CallNode | null): NodeMetrics => {
    const directChildrenDurationSum = node.children ? node.children.reduce((sum, child) => sum + child.duration, 0) : 0;
    const selfDuration = node.duration - directChildrenDurationSum;
    const childDurations = node.children?.map(c => c.duration) || [];
    const maxChildDuration = childDurations.length > 0 ? Math.max(...childDurations) : 0;
    const minChildDuration = childDurations.length > 0 ? Math.min(...childDurations) : 0;
    const avgChildDuration = childDurations.length > 0 ? directChildrenDurationSum / childDurations.length : 0;

    const durationPercentageOfRoot = rootNode.duration > 0 ? (node.duration / rootNode.duration) * 100 : 0;
    const durationPercentageOfParent = parentNode && parentNode.duration > 0 ? (node.duration / parentNode.duration) * 100 : 0;

    // Simple critical path indicator: high self-duration or high percentage of parent/root
    const criticalPathIndicator = Math.min(100, Math.max(0, selfDuration / node.duration * 50 + durationPercentageOfRoot / 2));

    return {
        totalDuration: node.duration,
        selfDuration: Math.max(0, selfDuration), // Ensure non-negative
        maxChildDuration,
        minChildDuration,
        avgChildDuration,
        childCount: node.children?.length || 0,
        directChildrenDurationSum,
        durationPercentageOfParent,
        durationPercentageOfRoot,
        criticalPathIndicator,
        startTime: node.start ?? null,
        endTime: node.end ?? null,
    };
};

const assignTreeProperties = (node: CallNode, parent: CallNode | null, depth: number, root: CallNode, counterRef: { current: number }): CallNode => {
    node.id = node.id || generateUniqueNodeId(node.name.replace(/\s/g, '_'), counterRef.current++);
    node.parent = parent;
    node.depth = depth;

    // Calculate self-duration here or lazy-load
    const directChildrenDurationSum = node.children ? node.children.reduce((sum, child) => sum + child.duration, 0) : 0;
    node.selfDuration = Math.max(0, node.duration - directChildrenDurationSum);

    if (node.children) {
        node.children = node.children.map(child => assignTreeProperties(child, node, depth + 1, root, counterRef));
    }
    return node;
};

const sortNodes = (nodes: CallNode[], sortOrder: ViewerState['sortOrder']): CallNode[] => {
    if (!nodes || nodes.length === 0) return [];
    return [...nodes].sort((a, b) => {
        if (sortOrder === 'duration_desc') return b.duration - a.duration;
        if (sortOrder === 'duration_asc') return a.duration - b.duration;
        if (sortOrder === 'name_asc') return a.name.localeCompare(b.name);
        if (sortOrder === 'name_desc') return b.name.localeCompare(a.name);
        return 0;
    });
};

const filterNode = (node: CallNode, searchTerm: string, minDuration: number, maxDuration: number, showSelfDuration: boolean): boolean => {
    const matchesSearch = searchTerm ? node.name.toLowerCase().includes(searchTerm.toLowerCase()) : true;
    const matchesDuration = showSelfDuration ? (node.selfDuration || 0) >= minDuration && (node.selfDuration || 0) <= maxDuration : node.duration >= minDuration && node.duration <= maxDuration;
    return matchesSearch && matchesDuration;
};

const traverseAndFilterTree = (node: CallNode | null, searchTerm: string, minDuration: number, maxDuration: number, showSelfDuration: boolean, expandedNodes: Set<string>, autoExpandSearchMatches: boolean): CallNode | null => {
    if (!node) return null;

    let children = node.children;
    if (children) {
        children = children.map(child => traverseAndFilterTree(child, searchTerm, minDuration, maxDuration, showSelfDuration, expandedNodes, autoExpandSearchMatches)).filter(Boolean) as CallNode[];
    }

    const currentMatches = filterNode(node, searchTerm, minDuration, maxDuration, showSelfDuration);

    if (currentMatches && autoExpandSearchMatches && !expandedNodes.has(node.id)) {
        expandedNodes.add(node.id);
        let parent = node.parent;
        while (parent && !expandedNodes.has(parent.id)) {
            expandedNodes.add(parent.id);
            parent = parent.parent;
        }
    }

    if (currentMatches || (children && children.length > 0)) {
        return { ...node, children: children };
    }
    return null;
};

const debounce = <T extends (...args: any[]) => void>(func: T, delay: number): ((...args: Parameters<T>) => void) => {
    let timeout: ReturnType<typeof setTimeout>;
    return (...args: Parameters<T>) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => func(...args), delay);
    };
};

const formatDuration = (ms: number): string => {
    if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
    return `${ms.toFixed(0)}ms`;
};

const copyToClipboard = async (text: string) => {
    try {
        await navigator.clipboard.writeText(text);
        // Optionally, provide user feedback
    } catch (err) {
        console.error('Failed to copy text: ', err);
    }
};

const getPathToNode = (node: CallNode | null): CallNode[] => {
    const path: CallNode[] = [];
    let currentNode = node;
    while (currentNode) {
        path.unshift(currentNode);
        currentNode = currentNode.parent ?? null;
    }
    return path;
};

// --- Context and Reducer ---

type ViewerAction =
    | { type: 'SET_JSON_INPUT'; payload: string }
    | { type: 'PARSE_JSON_SUCCESS'; payload: { treeData: CallNode; maxDuration: number; originalJson: string } }
    | { type: 'PARSE_JSON_FAILURE'; payload: string }
    | { type: 'SELECT_NODE'; payload: string | null }
    | { type: 'TOGGLE_EXPAND_NODE'; payload: string }
    | { type: 'SET_SEARCH_TERM'; payload: string }
    | { type: 'SET_MIN_DURATION_FILTER'; payload: number }
    | { type: 'SET_MAX_DURATION_FILTER'; payload: number }
    | { type: 'SET_SORT_ORDER'; payload: ViewerState['sortOrder'] }
    | { type: 'SET_DISPLAY_MODE'; payload: ViewerState['displayMode'] }
    | { type: 'TOGGLE_HIGHLIGHT_CRITICAL_PATH' }
    | { type: 'TOGGLE_SHOW_SELF_DURATION' }
    | { type: 'SET_VIEW_TYPE'; payload: ViewerState['viewType'] }
    | { type: 'SET_IS_PARSING'; payload: boolean }
    | { type: 'RESET_VIEWER_STATE' }
    | { type: 'SET_AUTO_EXPAND_SEARCH_MATCHES'; payload: boolean }
    | { type: 'SET_NODE_COLOR_SCALE'; payload: ViewerState['nodeColorScale'] }
    | { type: 'SET_ENABLE_KEYBOARD_NAVIGATION'; payload: boolean }
    | { type: 'SET_SHOW_DETAILED_TIMINGS'; payload: boolean }
    | { type: 'LOAD_EXAMPLE'; payload: string }
    | { type: 'TOGGLE_EXAMPLE_SELECTOR_OPEN' }
    | { type: 'EXPAND_ALL_NODES' }
    | { type: 'COLLAPSE_ALL_NODES' };

const initialViewerState: ViewerState = {
    treeData: null,
    originalJson: exampleJson,
    error: null,
    maxOverallDuration: 0,
    selectedNodeId: null,
    expandedNodes: new Set<string>(),
    searchTerm: '',
    filterMinDuration: 0,
    filterMaxDuration: 1_000_000, // Effectively infinite
    sortOrder: 'duration_desc',
    displayMode: 'absolute',
    highlightCriticalPath: false,
    showSelfDuration: false,
    viewType: 'tree',
    lastParseTime: null,
    isParsing: false,
    nodeColorScale: 'fixed',
    autoExpandSearchMatches: true,
    enableKeyboardNavigation: true,
    showDetailedTimings: false,
    debounceTimeout: 300,
    nodeIdCounter: 0,
    exampleSelectorOpen: false,
};

const viewerReducer = (state: ViewerState, action: ViewerAction): ViewerState => {
    switch (action.type) {
        case 'SET_JSON_INPUT':
            return { ...state, originalJson: action.payload, error: null, isParsing: true };
        case 'PARSE_JSON_SUCCESS':
            return {
                ...state,
                treeData: action.payload.treeData,
                maxOverallDuration: action.payload.maxDuration,
                originalJson: action.payload.originalJson,
                error: null,
                lastParseTime: new Date(),
                isParsing: false,
                selectedNodeId: null,
                expandedNodes: new Set<string>(), // Reset expanded state on new parse
            };
        case 'PARSE_JSON_FAILURE':
            return { ...state, treeData: null, maxOverallDuration: 0, error: action.payload, isParsing: false, selectedNodeId: null };
        case 'SELECT_NODE':
            return { ...state, selectedNodeId: action.payload };
        case 'TOGGLE_EXPAND_NODE': {
            const newExpandedNodes = new Set(state.expandedNodes);
            if (newExpandedNodes.has(action.payload)) {
                newExpandedNodes.delete(action.payload);
            } else {
                newExpandedNodes.add(action.payload);
            }
            return { ...state, expandedNodes: newExpandedNodes };
        }
        case 'SET_SEARCH_TERM':
            return { ...state, searchTerm: action.payload };
        case 'SET_MIN_DURATION_FILTER':
            return { ...state, filterMinDuration: action.payload };
        case 'SET_MAX_DURATION_FILTER':
            return { ...state, filterMaxDuration: action.payload };
        case 'SET_SORT_ORDER':
            return { ...state, sortOrder: action.payload };
        case 'SET_DISPLAY_MODE':
            return { ...state, displayMode: action.payload };
        case 'TOGGLE_HIGHLIGHT_CRITICAL_PATH':
            return { ...state, highlightCriticalPath: !state.highlightCriticalPath };
        case 'TOGGLE_SHOW_SELF_DURATION':
            return { ...state, showSelfDuration: !state.showSelfDuration };
        case 'SET_VIEW_TYPE':
            return { ...state, viewType: action.payload };
        case 'SET_IS_PARSING':
            return { ...state, isParsing: action.payload };
        case 'RESET_VIEWER_STATE':
            return { ...initialViewerState, originalJson: '', error: null }; // Keep exampleJson for re-init
        case 'SET_AUTO_EXPAND_SEARCH_MATCHES':
            return { ...state, autoExpandSearchMatches: action.payload };
        case 'SET_NODE_COLOR_SCALE':
            return { ...state, nodeColorScale: action.payload };
        case 'SET_ENABLE_KEYBOARD_NAVIGATION':
            return { ...state, enableKeyboardNavigation: action.payload };
        case 'SET_SHOW_DETAILED_TIMINGS':
            return { ...state, showDetailedTimings: action.payload };
        case 'LOAD_EXAMPLE':
            const example = availableExamples.find(e => e.id === action.payload);
            if (example) {
                return { ...state, originalJson: example.json, error: null, isParsing: true, exampleSelectorOpen: false };
            }
            return state;
        case 'TOGGLE_EXAMPLE_SELECTOR_OPEN':
            return { ...state, exampleSelectorOpen: !state.exampleSelectorOpen };
        case 'EXPAND_ALL_NODES': {
            const allNodeIds = new Set<string>();
            const collectIds = (node: CallNode) => {
                allNodeIds.add(node.id);
                node.children?.forEach(collectIds);
            };
            if (state.treeData) {
                collectIds(state.treeData);
            }
            return { ...state, expandedNodes: allNodeIds };
        }
        case 'COLLAPSE_ALL_NODES':
            return { ...state, expandedNodes: new Set<string>() };
        default:
            return state;
    }
};

const ViewerContext = createContext<{ state: ViewerState; dispatch: React.Dispatch<ViewerAction> } | undefined>(undefined);

const useViewer = () => {
    const context = useContext(ViewerContext);
    if (!context) {
        throw new Error('useViewer must be used within a ViewerProvider');
    }
    return context;
};

// --- Components ---

const exampleJson = `{
    "name": "startApp",
    "duration": 5000,
    "start": 0,
    "end": 5000,
    "children": [
        {
            "name": "fetchUserData",
            "duration": 3000,
            "start": 100,
            "end": 3100,
            "children": [
                { "name": "authenticateService", "duration": 1000, "start": 150, "end": 1150, "metadata": { "api": "/auth", "method": "POST" } },
                { "name": "fetchProfileData", "duration": 1500, "start": 1200, "end": 2700, "children": [
                    { "name": "loadAvatar", "duration": 200, "start": 1250, "end": 1450 },
                    { "name": "getPreferences", "duration": 300, "start": 1500, "end": 1800, "metadata": { "cacheHit": true } }
                ] }
            ]
        },
        {
            "name": "loadInitialAssets",
            "duration": 4500,
            "start": 50,
            "end": 4550,
            "children": [
                { "name": "loadImage.png", "duration": 2000, "start": 60, "end": 2060, "metadata": { "sizeKB": 512 } },
                { "name": "loadScript.js", "duration": 2500, "start": 1000, "end": 3500, "metadata": { "compressed": true } },
                { "name": "initializeComponents", "duration": 1000, "start": 3600, "end": 4600, "children": [
                    { "name": "renderUI", "duration": 800, "start": 3650, "end": 4450 },
                    { "name": "setupEventHandlers", "duration": 150, "start": 4400, "end": 4550 }
                ]}
            ]
        },
        {
            "name": "analyticsTracking",
            "duration": 50,
            "start": 4900,
            "end": 4950,
            "metadata": { "priority": "low" }
        }
    ]
}`;

const exampleJsonLongChain = `{
    "name": "ProcessWorkflow",
    "duration": 10000,
    "children": [
        { "name": "Step1_ValidateInput", "duration": 500 },
        { "name": "Step2_ParseData", "duration": 1000, "children": [
            { "name": "Substep_Decode", "duration": 400 },
            { "name": "Substep_SchemaCheck", "duration": 600 }
        ]},
        { "name": "Step3_Transform", "duration": 2000, "children": [
            { "name": "Substep_MapFields", "duration": 1200 },
            { "name": "Substep_Aggregate", "duration": 800 }
        ]},
        { "name": "Step4_EnrichData", "duration": 3000, "children": [
            { "name": "Substep_CallExternalAPI_A", "duration": 1500 },
            { "name": "Substep_CallExternalAPI_B", "duration": 1000 },
            { "name": "Substep_MergeResults", "duration": 500 }
        ]},
        { "name": "Step5_Persist", "duration": 2500, "children": [
            { "name": "Substep_SaveToDB", "duration": 2000 },
            { "name": "Substep_UpdateCache", "duration": 500 }
        ]},
        { "name": "Step6_Notify", "duration": 500 }
    ]
}`;

const exampleJsonParallel = `{
    "name": "ParallelOperations",
    "duration": 2000,
    "children": [
        { "name": "Operation_A", "duration": 1500, "children": [
            { "name": "Task_A1", "duration": 800 },
            { "name": "Task_A2", "duration": 700 }
        ]},
        { "name": "Operation_B", "duration": 1200, "children": [
            { "name": "Task_B1", "duration": 500 },
            { "name": "Task_B2", "duration": 700 }
        ]},
        { "name": "Operation_C", "duration": 1800, "children": [
            { "name": "Task_C1", "duration": 1000 },
            { "name": "Task_C2", "duration": 800 }
        ]}
    ]
}`;

const availableExamples: ExampleData[] = [
    { id: 'app_startup', name: 'App Startup Workflow', json: exampleJson },
    { id: 'long_chain', name: 'Long Chain Workflow', json: exampleJsonLongChain },
    { id: 'parallel_ops', name: 'Parallel Operations', json: exampleJsonParallel },
];

const NodeDetailsSidebar: React.FC = () => {
    const { state, dispatch } = useViewer();
    const { treeData, selectedNodeId, showSelfDuration, showDetailedTimings } = state;

    const selectedNode = useMemo(() => {
        if (!treeData || !selectedNodeId) return null;
        let foundNode: CallNode | null = null;
        const findNode = (node: CallNode) => {
            if (node.id === selectedNodeId) {
                foundNode = node;
                return;
            }
            if (node.children) {
                for (const child of node.children) {
                    findNode(child);
                    if (foundNode) break;
                }
            }
        };
        findNode(treeData);
        return foundNode;
    }, [treeData, selectedNodeId]);

    const nodeMetrics = useMemo(() => {
        if (!selectedNode || !treeData) return null;
        return calculateNodeMetrics(selectedNode, treeData, selectedNode.parent ?? null);
    }, [selectedNode, treeData]);

    const pathElements = useMemo(() => getPathToNode(selectedNode), [selectedNode]);

    if (!selectedNode) {
        return (
            <div className="w-80 border-l border-border bg-surface-alt p-4 flex-shrink-0 text-text-secondary overflow-y-auto">
                <p className="text-center text-sm py-4">Select a node to view details.</p>
            </div>
        );
    }

    const valueToDisplay = showSelfDuration ? (selectedNode.selfDuration ?? 0) : selectedNode.duration;

    return (
        <div className="w-80 border-l border-border bg-surface-alt p-4 flex-shrink-0 overflow-y-auto custom-scrollbar">
            <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-semibold text-text-primary truncate">{selectedNode.name}</h3>
                <button
                    onClick={() => dispatch({ type: 'SELECT_NODE', payload: null })}
                    className="p-1 rounded-full hover:bg-surface text-text-secondary"
                    aria-label="Close details panel"
                >
                    <XMarkIcon className="w-4 h-4" />
                </button>
            </div>
            <div className="space-y-4 text-sm">
                <div>
                    <h4 className="font-medium text-text-secondary mb-1">Path:</h4>
                    <div className="text-xs text-text-tertiary break-all">
                        {pathElements.map((node, index) => (
                            <span key={node.id} className="inline-flex items-center">
                                <button
                                    onClick={() => dispatch({ type: 'SELECT_NODE', payload: node.id })}
                                    className="hover:text-primary underline cursor-pointer"
                                >
                                    {node.name}
                                </button>
                                {index < pathElements.length - 1 && <span className="mx-0.5">/</span>}
                            </span>
                        ))}
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                    <div className="col-span-2">
                        <span className="font-medium text-text-secondary">Duration:</span>{' '}
                        <span className="text-text-primary font-mono">{formatDuration(selectedNode.duration)}</span>
                        <button
                            onClick={() => copyToClipboard(selectedNode.duration.toString())}
                            className="ml-2 text-text-tertiary hover:text-primary focus:outline-none"
                            title="Copy duration"
                        >
                            <DocumentDuplicateIcon className="w-3 h-3 inline" />
                        </button>
                    </div>
                    {nodeMetrics?.selfDuration !== selectedNode.duration && (
                        <div>
                            <span className="font-medium text-text-secondary">Self Duration:</span>{' '}
                            <span className="text-text-primary font-mono">{formatDuration(nodeMetrics?.selfDuration ?? 0)}</span>
                            <button
                                onClick={() => copyToClipboard((nodeMetrics?.selfDuration ?? 0).toString())}
                                className="ml-2 text-text-tertiary hover:text-primary focus:outline-none"
                                title="Copy self duration"
                            >
                                <DocumentDuplicateIcon className="w-3 h-3 inline" />
                            </button>
                        </div>
                    )}
                    <div>
                        <span className="font-medium text-text-secondary">Children:</span>{' '}
                        <span className="text-text-primary">{selectedNode.children?.length ?? 0}</span>
                    </div>
                    {nodeMetrics && (
                        <>
                            <div>
                                <span className="font-medium text-text-secondary">% of Parent:</span>{' '}
                                <span className="text-text-primary">{nodeMetrics.durationPercentageOfParent.toFixed(2)}%</span>
                            </div>
                            <div>
                                <span className="font-medium text-text-secondary">% of Root:</span>{' '}
                                <span className="text-text-primary">{nodeMetrics.durationPercentageOfRoot.toFixed(2)}%</span>
                            </div>
                            {nodeMetrics.childCount > 0 && (
                                <>
                                    <div className="col-span-2 text-text-secondary font-medium mt-2">Child Metrics:</div>
                                    <div>
                                        <span className="font-medium text-text-secondary">Max Child:</span>{' '}
                                        <span className="text-text-primary">{formatDuration(nodeMetrics.maxChildDuration)}</span>
                                    </div>
                                    <div>
                                        <span className="font-medium text-text-secondary">Avg Child:</span>{' '}
                                        <span className="text-text-primary">{formatDuration(nodeMetrics.avgChildDuration)}</span>
                                    </div>
                                </>
                            )}
                            {showDetailedTimings && nodeMetrics.startTime !== null && nodeMetrics.endTime !== null && (
                                <>
                                    <div className="col-span-2 text-text-secondary font-medium mt-2">Timings:</div>
                                    <div>
                                        <span className="font-medium text-text-secondary">Start:</span>{' '}
                                        <span className="text-text-primary">{nodeMetrics.startTime.toFixed(2)}ms</span>
                                    </div>
                                    <div>
                                        <span className="font-medium text-text-secondary">End:</span>{' '}
                                        <span className="text-text-primary">{nodeMetrics.endTime.toFixed(2)}ms</span>
                                    </div>
                                </>
                            )}
                        </>
                    )}
                </div>

                {selectedNode.metadata && Object.keys(selectedNode.metadata).length > 0 && (
                    <div className="mt-4">
                        <h4 className="font-medium text-text-secondary mb-1">Metadata:</h4>
                        <ul className="list-disc list-inside text-xs bg-surface p-2 rounded-md font-mono">
                            {Object.entries(selectedNode.metadata).map(([key, value]) => (
                                <li key={key} className="flex justify-between items-center py-0.5">
                                    <span className="text-text-primary pr-2 break-all">{key}:</span>
                                    <span className="text-text-secondary flex-grow text-right break-all">{JSON.stringify(value)}</span>
                                    <button
                                        onClick={() => copyToClipboard(JSON.stringify(value))}
                                        className="ml-2 text-text-tertiary hover:text-primary focus:outline-none"
                                        title={`Copy value for ${key}`}
                                    >
                                        <DocumentDuplicateIcon className="w-3 h-3 inline" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>
            <div className="mt-6 flex flex-col gap-2">
                <button
                    onClick={() => {
                        dispatch({ type: 'TOGGLE_EXPAND_NODE', payload: selectedNode.id });
                        dispatch({ type: 'SELECT_NODE', payload: null }); // Deselect after action
                    }}
                    className="w-full text-center p-2 text-sm rounded-md bg-secondary text-secondary-foreground hover:bg-secondary-hover transition-colors"
                >
                    {state.expandedNodes.has(selectedNode.id) ? 'Collapse Node' : 'Expand Node'}
                </button>
                <button
                    onClick={() => {
                        copyToClipboard(JSON.stringify(selectedNode, null, 2));
                        dispatch({ type: 'SELECT_NODE', payload: null });
                    }}
                    className="w-full text-center p-2 text-sm rounded-md bg-surface border border-border text-text-primary hover:bg-surface-hover transition-colors"
                >
                    Copy Node JSON
                </button>
            </div>
        </div>
    );
};

const Dropdown: React.FC<{
    buttonContent: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}> = ({ buttonContent, children, className }) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div ref={dropdownRef} className={`relative inline-block text-left ${className}`}>
            <div>
                <button
                    type="button"
                    onClick={() => setIsOpen(!isOpen)}
                    className="inline-flex justify-center w-full rounded-md border border-border shadow-sm px-3 py-2 bg-surface text-sm font-medium text-text-secondary hover:bg-surface-hover focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
                    id="menu-button"
                    aria-expanded={isOpen}
                    aria-haspopup="true"
                >
                    {buttonContent}
                    <ChevronDownIcon className="-mr-1 ml-2 h-4 w-4" aria-hidden="true" />
                </button>
            </div>
            {isOpen && (
                <div
                    className="origin-top-right absolute right-0 mt-2 w-56 rounded-md shadow-lg bg-surface-alt ring-1 ring-black ring-opacity-5 focus:outline-none z-50"
                    role="menu"
                    aria-orientation="vertical"
                    aria-labelledby="menu-button"
                    tabIndex={-1}
                >
                    <div className="py-1" role="none">
                        {React.Children.map(children, child =>
                            React.isValidElement(child) ? React.cloneElement(child as React.ReactElement, {
                                onClick: () => {
                                    if (child.props.onClick) child.props.onClick();
                                    setIsOpen(false);
                                },
                                className: `block px-4 py-2 text-sm text-text-primary hover:bg-surface-hover ${child.props.className || ''}`
                            }) : child
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

const ControlsPanel: React.FC = () => {
    const { state, dispatch } = useViewer();
    const debouncedSetSearchTerm = useMemo(() => debounce((term: string) => dispatch({ type: 'SET_SEARCH_TERM', payload: term }), state.debounceTimeout), [dispatch, state.debounceTimeout]);
    const debouncedSetMinDuration = useMemo(() => debounce((val: string) => dispatch({ type: 'SET_MIN_DURATION_FILTER', payload: parseFloat(val) || 0 }), state.debounceTimeout), [dispatch, state.debounceTimeout]);
    const debouncedSetMaxDuration = useMemo(() => debounce((val: string) => dispatch({ type: 'SET_MAX_DURATION_FILTER', payload: parseFloat(val) || 1_000_000 }), state.debounceTimeout), [dispatch, state.debounceTimeout]);

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        debouncedSetSearchTerm(e.target.value);
    };

    const handleMinDurationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        debouncedSetMinDuration(e.target.value);
    };

    const handleMaxDurationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        debouncedSetMaxDuration(e.target.value);
    };

    const handleLoadExample = useCallback((exampleId: string) => {
        dispatch({ type: 'LOAD_EXAMPLE', payload: exampleId });
    }, [dispatch]);

    return (
        <div className="flex flex-wrap items-center gap-3 p-4 bg-surface-alt rounded-lg border border-border mb-4">
            <div className="relative flex-grow min-w-[180px] max-w-xs">
                <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
                <input
                    type="text"
                    placeholder="Search node name..."
                    className="w-full pl-9 pr-3 py-2 bg-surface border border-border rounded-md text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-primary"
                    onChange={handleSearchChange}
                    defaultValue={state.searchTerm}
                />
            </div>

            <Dropdown
                buttonContent={<><FunnelIcon className="h-4 w-4 inline mr-1" /> Filter</>}
                className="flex-shrink-0"
            >
                <div className="px-4 py-2 text-sm">
                    <label className="block text-text-secondary mb-1">Min Duration (ms):</label>
                    <input
                        type="number"
                        min="0"
                        defaultValue={state.filterMinDuration}
                        onChange={handleMinDurationChange}
                        className="w-full bg-surface border border-border rounded-md px-2 py-1 text-text-primary text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                </div>
                <div className="px-4 py-2 text-sm">
                    <label className="block text-text-secondary mb-1">Max Duration (ms):</label>
                    <input
                        type="number"
                        min="0"
                        defaultValue={state.filterMaxDuration === 1_000_000 ? '' : state.filterMaxDuration}
                        onChange={handleMaxDurationChange}
                        className="w-full bg-surface border border-border rounded-md px-2 py-1 text-text-primary text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                </div>
                <label className="flex items-center px-4 py-2 text-sm hover:bg-surface-hover cursor-pointer">
                    <input
                        type="checkbox"
                        checked={state.showSelfDuration}
                        onChange={() => dispatch({ type: 'TOGGLE_SHOW_SELF_DURATION' })}
                        className="mr-2 accent-primary"
                    />
                    Filter by Self Duration
                </label>
                <label className="flex items-center px-4 py-2 text-sm hover:bg-surface-hover cursor-pointer">
                    <input
                        type="checkbox"
                        checked={state.autoExpandSearchMatches}
                        onChange={() => dispatch({ type: 'SET_AUTO_EXPAND_SEARCH_MATCHES', payload: !state.autoExpandSearchMatches })}
                        className="mr-2 accent-primary"
                    />
                    Auto-expand search matches
                </label>
            </Dropdown>

            <Dropdown
                buttonContent={<><SortAscendingIcon className="h-4 w-4 inline mr-1" /> Sort</>}
                className="flex-shrink-0"
            >
                <button onClick={() => dispatch({ type: 'SET_SORT_ORDER', payload: 'duration_desc' })} className={`${state.sortOrder === 'duration_desc' ? 'bg-surface-hover' : ''}`}>Duration (Desc)</button>
                <button onClick={() => dispatch({ type: 'SET_SORT_ORDER', payload: 'duration_asc' })} className={`${state.sortOrder === 'duration_asc' ? 'bg-surface-hover' : ''}`}>Duration (Asc)</button>
                <button onClick={() => dispatch({ type: 'SET_SORT_ORDER', payload: 'name_asc' })} className={`${state.sortOrder === 'name_asc' ? 'bg-surface-hover' : ''}`}>Name (A-Z)</button>
                <button onClick={() => dispatch({ type: 'SET_SORT_ORDER', payload: 'name_desc' })} className={`${state.sortOrder === 'name_desc' ? 'bg-surface-hover' : ''}`}>Name (Z-A)</button>
            </Dropdown>

            <Dropdown
                buttonContent={<><AdjustmentsHorizontalIcon className="h-4 w-4 inline mr-1" /> Display</>}
                className="flex-shrink-0"
            >
                <button onClick={() => dispatch({ type: 'SET_DISPLAY_MODE', payload: 'absolute' })} className={`${state.displayMode === 'absolute' ? 'bg-surface-hover' : ''}`}>Absolute Duration Bars</button>
                <button onClick={() => dispatch({ type: 'SET_DISPLAY_MODE', payload: 'percentage_of_parent' })} className={`${state.displayMode === 'percentage_of_parent' ? 'bg-surface-hover' : ''}`}>% of Parent Duration Bars</button>
                <button onClick={() => dispatch({ type: 'SET_DISPLAY_MODE', payload: 'percentage_of_root' })} className={`${state.displayMode === 'percentage_of_root' ? 'bg-surface-hover' : ''}`}>% of Root Duration Bars</button>
                <div className="border-t border-border my-1 mx-2" role="separator" />
                <label className="flex items-center px-4 py-2 text-sm hover:bg-surface-hover cursor-pointer">
                    <input
                        type="checkbox"
                        checked={state.highlightCriticalPath}
                        onChange={() => dispatch({ type: 'TOGGLE_HIGHLIGHT_CRITICAL_PATH' })}
                        className="mr-2 accent-primary"
                    />
                    Highlight Critical Path
                </label>
                <label className="flex items-center px-4 py-2 text-sm hover:bg-surface-hover cursor-pointer">
                    <input
                        type="checkbox"
                        checked={state.showSelfDuration}
                        onChange={() => dispatch({ type: 'TOGGLE_SHOW_SELF_DURATION' })}
                        className="mr-2 accent-primary"
                    />
                    Show Self Duration
                </label>
                 <label className="flex items-center px-4 py-2 text-sm hover:bg-surface-hover cursor-pointer">
                    <input
                        type="checkbox"
                        checked={state.showDetailedTimings}
                        onChange={() => dispatch({ type: 'SET_SHOW_DETAILED_TIMINGS', payload: !state.showDetailedTimings })}
                        className="mr-2 accent-primary"
                    />
                    Show Start/End Timings
                </label>
                <div className="border-t border-border my-1 mx-2" role="separator" />
                <button onClick={() => dispatch({ type: 'EXPAND_ALL_NODES' })}>Expand All</button>
                <button onClick={() => dispatch({ type: 'COLLAPSE_ALL_NODES' })}>Collapse All</button>
            </Dropdown>

            <Dropdown
                buttonContent={<><Bars3BottomLeftIcon className="h-4 w-4 inline mr-1" /> Examples</>}
                className="flex-shrink-0"
                isOpen={state.exampleSelectorOpen}
            >
                {availableExamples.map(example => (
                    <button key={example.id} onClick={() => handleLoadExample(example.id)}>{example.name}</button>
                ))}
            </Dropdown>

            <button
                onClick={() => dispatch({ type: 'RESET_VIEWER_STATE' })}
                className="flex-shrink-0 inline-flex items-center justify-center rounded-md border border-border shadow-sm px-3 py-2 bg-surface text-sm font-medium text-text-secondary hover:bg-surface-hover focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
                title="Reset viewer state and input"
            >
                <ArrowPathIcon className="h-4 w-4" />
            </button>
        </div>
    );
};


const TreeNodeComponent: React.FC<{ node: CallNode, level: number }> = ({ node, level }) => {
    const { state, dispatch } = useViewer();
    const { selectedNodeId, expandedNodes, searchTerm, highlightCriticalPath, displayMode, showSelfDuration, maxOverallDuration } = state;

    const isOpen = expandedNodes.has(node.id);
    const hasChildren = node.children && node.children.length > 0;
    const isSelected = selectedNodeId === node.id;
    const isMatchingSearch = searchTerm ? node.name.toLowerCase().includes(searchTerm.toLowerCase()) : false;

    const actualDuration = showSelfDuration ? (node.selfDuration ?? 0) : node.duration;

    const maxDisplayDuration = useMemo(() => {
        if (displayMode === 'percentage_of_root') return maxOverallDuration;
        if (displayMode === 'percentage_of_parent') return node.parent ? node.parent.duration : node.duration; // Use parent duration
        return maxOverallDuration; // Absolute mode also uses overall max for consistent scaling
    }, [displayMode, maxOverallDuration, node.duration, node.parent]);


    const durationBarWidth = useMemo(() => {
        if (maxDisplayDuration === 0) return 0; // Avoid division by zero
        return (actualDuration / maxDisplayDuration) * 100;
    }, [actualDuration, maxDisplayDuration]);

    const handleNodeClick = useCallback(() => {
        dispatch({ type: 'SELECT_NODE', payload: node.id });
    }, [dispatch, node.id]);

    const handleToggleExpand = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        dispatch({ type: 'TOGGLE_EXPAND_NODE', payload: node.id });
    }, [dispatch, node.id]);

    const nodeClassName = `flex items-center p-2 rounded-md ${isSelected ? 'bg-primary-light border border-primary-dark shadow-inner' : 'hover:bg-gray-100'} ${isMatchingSearch ? 'bg-yellow-100 dark:bg-yellow-900 border border-yellow-500' : ''}`;
    const durationBarColor = highlightCriticalPath && (node.selfDuration ?? 0) / node.duration > 0.5 ? 'bg-red-500' : 'bg-primary';


    const sortedChildren = useMemo(() => {
        if (!node.children || node.children.length === 0) return [];
        return sortNodes(node.children, state.sortOrder);
    }, [node.children, state.sortOrder]);

    const filteredChildren = useMemo(() => {
        if (!node.children || node.children.length === 0) return [];
        // Filtering should happen higher up in the tree rendering logic,
        // so this component only receives already filtered children.
        // If it still needs to filter, it would indicate a bug in the global filter.
        // For local display, we ensure children are sorted.
        return sortedChildren.filter(child => filterNode(child, state.searchTerm, state.filterMinDuration, state.filterMaxDuration, state.showSelfDuration));
    }, [sortedChildren, state.searchTerm, state.filterMinDuration, state.filterMaxDuration, state.showSelfDuration]);

    return (
        <div className="my-1">
            <div
                className={nodeClassName}
                style={{ paddingLeft: `${level * 20 + 8}px` }}
                onClick={handleNodeClick}
                role="treeitem"
                aria-expanded={hasChildren ? isOpen : undefined}
                aria-selected={isSelected}
                tabIndex={state.enableKeyboardNavigation ? 0 : -1}
            >
                {hasChildren && (
                    <button
                        onClick={handleToggleExpand}
                        className={`mr-2 text-text-secondary w-4 h-4 flex-shrink-0 transform transition-transform ${isOpen ? 'rotate-90' : ''}`}
                        aria-label={isOpen ? `Collapse ${node.name}` : `Expand ${node.name}`}
                    >
                       â–¶
                    </button>
                )}
                 {!hasChildren && <div className="w-6 mr-2 flex-shrink-0" />}
                 <div className="flex-grow flex items-center justify-between gap-4">
                    <span className={`truncate ${isSelected ? 'font-semibold text-primary-dark' : 'text-text-primary'}`}>
                        {node.name}
                        {isMatchingSearch && <MagnifyingGlassIcon className="ml-2 inline w-4 h-4 text-yellow-600" />}
                    </span>
                    <div className="flex items-center gap-2 flex-shrink-0">
                         <div className="w-24 h-4 bg-gray-200 rounded-full overflow-hidden">
                            <div className={`h-full ${durationBarColor}`} style={{ width: `${durationBarWidth}%` }}/>
                         </div>
                        <span className="text-primary w-16 text-right font-mono">
                            {formatDuration(actualDuration)}
                        </span>
                    </div>
                </div>
            </div>
            {isOpen && hasChildren && (
                <div>
                    {filteredChildren.map((child) => (
                        <TreeNodeComponent key={child.id} node={child} level={level + 1} />
                    ))}
                </div>
            )}
        </div>
    );
};


export const AsyncCallTreeViewer: React.FC = () => {
    const [state, dispatch] = useReducer(viewerReducer, initialViewerState);
    const initialJsonLoadedRef = useRef(false);

    // Effect to parse JSON whenever originalJson changes
    useEffect(() => {
        if (!state.originalJson || state.isParsing) return;

        dispatch({ type: 'SET_IS_PARSING', payload: true });
        const parseTimeout = setTimeout(() => {
            try {
                const data: CallNode = JSON.parse(state.originalJson);
                let max = 0;
                const counter = { current: 0 };
                const processedData = assignTreeProperties(data, null, 0, data, counter);

                const findMax = (node: CallNode) => {
                    if (node.duration > max) max = node.duration;
                    if (node.children) node.children.forEach(findMax);
                };
                findMax(processedData);
                dispatch({ type: 'PARSE_JSON_SUCCESS', payload: { treeData: processedData, maxDuration: max, originalJson: state.originalJson } });

                // Save to local storage
                localStorage.setItem('AsyncCallTreeViewer_jsonInput', state.originalJson);

            } catch (e: any) {
                dispatch({ type: 'PARSE_JSON_FAILURE', payload: 'Invalid JSON format: ' + e.message });
            }
        }, state.debounceTimeout); // Debounce parsing

        return () => clearTimeout(parseTimeout);
    }, [state.originalJson, state.debounceTimeout, state.isParsing]);

    // Load initial JSON from local storage or exampleJson on mount
    useEffect(() => {
        if (!initialJsonLoadedRef.current) {
            const storedJson = localStorage.getItem('AsyncCallTreeViewer_jsonInput');
            if (storedJson) {
                dispatch({ type: 'SET_JSON_INPUT', payload: storedJson });
            } else {
                dispatch({ type: 'SET_JSON_INPUT', payload: exampleJson });
            }
            initialJsonLoadedRef.current = true;
        }
    }, []);

    const handleJsonInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
        dispatch({ type: 'SET_JSON_INPUT', payload: e.target.value });
    }, [dispatch]);

    const filteredAndSortedTree = useMemo(() => {
        if (!state.treeData) return null;

        const clonedExpandedNodes = new Set(state.expandedNodes); // Clone to allow modification during traversal

        const filteredTree = traverseAndFilterTree(
            state.treeData,
            state.searchTerm,
            state.filterMinDuration,
            state.filterMaxDuration,
            state.showSelfDuration,
            clonedExpandedNodes,
            state.autoExpandSearchMatches
        );
        
        // Re-assign the possibly updated expandedNodes
        dispatch({ type: 'SET_EXPANDED_NODES_AFTER_FILTER', payload: clonedExpandedNodes }); // A new action type might be needed if this is not a common pattern

        // If filtering results in an empty tree, or root is filtered out, return null
        if (!filteredTree) return null;

        // Apply sorting to the root and recursively to all children
        const sortRecursive = (node: CallNode): CallNode => {
            const newChildren = node.children ? sortNodes(node.children, state.sortOrder).map(sortRecursive) : undefined;
            return { ...node, children: newChildren };
        };
        return sortRecursive(filteredTree);
    }, [
        state.treeData,
        state.searchTerm,
        state.filterMinDuration,
        state.filterMaxDuration,
        state.sortOrder,
        state.showSelfDuration,
        state.expandedNodes,
        state.autoExpandSearchMatches,
        dispatch
    ]);


    return (
        <ViewerContext.Provider value={{ state, dispatch }}>
            <div className="h-full flex flex-col p-4 sm:p-6 lg:p-8 text-text-primary bg-background">
                <header className="mb-6">
                    <h1 className="text-3xl flex items-center text-text-primary">
                        <ChartBarIcon className="w-8 h-8" />
                        <span className="ml-3">Async Call Tree Viewer</span>
                    </h1>
                    <p className="text-text-secondary mt-1">
                        Visualize asynchronous function call trees from JSON performance data.
                    </p>
                    {state.lastParseTime && (
                        <p className="text-xs text-text-tertiary mt-1">
                            Last parsed: {state.lastParseTime.toLocaleString()}
                        </p>
                    )}
                </header>

                <div className="flex-grow flex flex-col gap-4 min-h-0">
                    <div className="flex flex-col h-2/5 min-h-[200px] max-h-[500px]">
                        <label htmlFor="json-input" className="text-sm font-medium text-text-secondary mb-2">JSON Input</label>
                        <textarea
                            id="json-input"
                            value={state.originalJson}
                            onChange={handleJsonInputChange}
                            className={`flex-grow p-4 bg-surface border ${state.error ? 'border-red-500' : 'border-border'} rounded-md resize-y font-mono text-sm shadow-sm custom-scrollbar`}
                            spellCheck="false"
                            aria-label="JSON input for call tree data"
                            aria-describedby={state.error ? 'json-input-error' : undefined}
                        />
                        {state.error && (
                            <p id="json-input-error" className="text-red-500 text-xs mt-1 flex items-center">
                                <InformationCircleIcon className="w-4 h-4 mr-1" />
                                {state.error}
                            </p>
                        )}
                        {state.isParsing && !state.error && (
                            <p className="text-yellow-600 text-xs mt-1 flex items-center">
                                <ArrowPathIcon className="w-4 h-4 mr-1 animate-spin" />
                                Parsing JSON...
                            </p>
                        )}
                    </div>

                    <div className="flex flex-col flex-grow min-h-0">
                        <label className="text-sm font-medium text-text-secondary mb-2 flex items-center">
                            <Bars3BottomLeftIcon className="w-4 h-4 mr-1" /> Visual Tree
                        </label>
                        <ControlsPanel />
                        <div className="flex-grow flex min-h-0 rounded-lg overflow-hidden border border-border shadow-md">
                            <div className="flex-grow bg-surface text-sm overflow-y-auto custom-scrollbar p-2">
                                {state.treeData ? (
                                    filteredAndSortedTree ? (
                                        <TreeNodeComponent node={filteredAndSortedTree} level={0} />
                                    ) : (
                                        <div className="text-text-secondary text-center p-4">
                                            No nodes match the current filter criteria.
                                        </div>
                                    )
                                ) : (
                                    <div className="text-text-secondary text-center p-4">
                                        {state.error || 'Enter valid JSON to see the tree visualization.'}
                                    </div>
                                )}
                            </div>
                            <NodeDetailsSidebar />
                        </div>
                    </div>
                </div>
            </div>
        </ViewerContext.Provider>
    );
};