import React, { useState, useCallback, useReducer, useEffect, useMemo, useRef } from 'react';
import { generateChangelogFromLogStream } from '../../services/aiService.ts';
import { GitBranchIcon, SettingsIcon, CodeIcon, ChevronDownIcon, PlayIcon, ClipboardCopyIcon, DownloadIcon, XIcon, PlusIcon, TrashIcon, AlertCircleIcon, SearchIcon, FilterIcon } from '../icons.tsx';
import { LoadingSpinner, MarkdownRenderer, Button, Input, Select, Checkbox, ToggleSwitch, Tooltip } from '../shared/index.tsx';

const exampleLog = `commit 3a4b5c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b
Author: Dev One <dev.one@example.com>
Date:   Mon Jul 15 11:30:00 2024 -0400

    feat(auth): add user login page with OAuth support

commit 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b
Author: Dev Two <dev.two@example.com>
Date:   Mon Jul 15 10:00:00 2024 -0400

    fix(header): correct typo in header and improve accessibility for #123

commit a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0
Author: Dev One <dev.one@example.com>
Date:   Sun Jul 14 16:45:00 2024 -0400

    chore(deps): update react-router-dom to v6.0.0

commit b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0
Author: Dev Three <dev.three@example.com>
Date:   Sat Jul 13 09:10:00 2024 -0400

    BREAKING CHANGE(api): Redesign user authentication API

    The /api/v1/auth/login endpoint now requires a 'client_id' header.
    Please consult the updated API documentation for migration details.

commit c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0
Author: Dev Two <dev.two@example.com>
Date:   Fri Jul 12 14:00:00 2024 -0400

    docs(readme): update installation instructions #456

commit d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0
Author: Dev One <dev.one@example.com>
Date:   Thu Jul 11 11:15:00 2024 -0400

    perf(dashboard): optimize data fetching for dashboard widgets

commit e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0
Author: Dev Three <dev.three@example.com>
Date:   Wed Jul 10 08:30:00 2024 -0400

    style(css): improve button styling across application

commit f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0
Author: Dev Two <dev.two@example.com>
Date:   Tue Jul 09 17:00:00 2024 -0400

    WIP: experimental feature not ready for release

commit 0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b
Author: Dev One <dev.one@example.com>
Date:   Mon Jul 08 09:00:00 2024 -0400

    fix(security): resolve XSS vulnerability in user profile display issue-789
`;

interface Commit {
    hash: string;
    author: string;
    date: string;
    message: string;
    type: string;
    scope: string;
    subject: string;
    body: string;
    issues: string[];
    isIncluded: boolean;
}

interface ChangelogConfig {
    changelogTitle: string;
    targetVersion: string;
    dateFormat: string;
    issueTrackerBaseUrl: string;
    issueTrackerRegex: string;
    defaultCommitType: string;
    excludeMergeCommits: boolean;
    excludeWIPCommits: boolean;
    includeBreakingChangesSection: boolean;
    groupByScope: boolean;
    groupByType: boolean;
    hideEmptySections: boolean;
}

interface CommitTypeMapping {
    type: string;
    sectionTitle: string;
    order: number;
    enabled: boolean;
}

interface ExclusionRule {
    id: string;
    field: 'author' | 'message' | 'type' | 'scope' | 'hash';
    operator: 'contains' | 'notContains' | 'startsWith' | 'endsWith' | 'matchesRegex';
    value: string;
    enabled: boolean;
}

interface AIModeConfig {
    model: string;
    temperature: number;
    maxTokens: number;
    systemPrompt: string;
    userPromptTemplate: string;
    responseFormat: 'markdown' | 'json';
}

interface ChangelogState {
    rawLogInput: string;
    parsedCommits: Commit[];
    filteredCommits: Commit[];
    selectedCommitIds: Set<string>;
    changelogOutput: string;
    isLoading: boolean;
    error: string;
    activeTab: 'generator' | 'settings' | 'history' | 'parsedLog';
    changelogConfig: ChangelogConfig;
    commitTypeMappings: CommitTypeMapping[];
    exclusionRules: ExclusionRule[];
    aiModelConfig: AIModeConfig;
    logParseErrors: string[];
    history: { id: string; timestamp: number; config: ChangelogConfig; rawLog: string; generatedChangelog: string }[];
    currentLogHistoryId: string | null;
    uiState: {
        showConfigValidationErrors: boolean;
        showParsedLogDetails: boolean;
        commitViewerPage: number;
        commitViewerPageSize: number;
        commitViewerSortBy: keyof Commit;
        commitViewerSortOrder: 'asc' | 'desc';
        commitViewerFilterType: string;
        commitViewerFilterAuthor: string;
        commitViewerFilterMessage: string;
    };
}

type Action =
    | { type: 'SET_RAW_LOG_INPUT'; payload: string }
    | { type: 'PARSE_LOG'; payload: { commits: Commit[]; errors: string[] } }
    | { type: 'SET_CHANGELOG_OUTPUT'; payload: string }
    | { type: 'SET_LOADING'; payload: boolean }
    | { type: 'SET_ERROR'; payload: string }
    | { type: 'SET_ACTIVE_TAB'; payload: ChangelogState['activeTab'] }
    | { type: 'UPDATE_CONFIG'; payload: Partial<ChangelogConfig> }
    | { type: 'ADD_COMMIT_TYPE_MAPPING'; payload: CommitTypeMapping }
    | { type: 'UPDATE_COMMIT_TYPE_MAPPING'; payload: { index: number; mapping: Partial<CommitTypeMapping> } }
    | { type: 'REMOVE_COMMIT_TYPE_MAPPING'; payload: number }
    | { type: 'ADD_EXCLUSION_RULE'; payload: ExclusionRule }
    | { type: 'UPDATE_EXCLUSION_RULE'; payload: { id: string; rule: Partial<ExclusionRule> } }
    | { type: 'REMOVE_EXCLUSION_RULE'; payload: string }
    | { type: 'UPDATE_AI_CONFIG'; payload: Partial<AIModeConfig> }
    | { type: 'TOGGLE_COMMIT_SELECTION'; payload: string }
    | { type: 'SELECT_ALL_COMMITS'; payload: boolean }
    | { type: 'SET_UI_STATE'; payload: Partial<ChangelogState['uiState']> }
    | { type: 'SAVE_TO_HISTORY'; payload: { id: string; timestamp: number; config: ChangelogConfig; rawLog: string; generatedChangelog: string } }
    | { type: 'LOAD_FROM_HISTORY'; payload: { id: string; config: ChangelogConfig; rawLog: string; generatedChangelog: string } }
    | { type: 'DELETE_HISTORY_ENTRY'; payload: string }
    | { type: 'INIT_STATE'; payload: ChangelogState };

const generateUniqueId = () => Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);

const parseGitLog = (logInput: string): { commits: Commit[]; errors: string[] } => {
    const commitSeparator = /(^|\n)commit ([0-9a-f]{40})\n/g;
    const individualCommits = logInput.split(commitSeparator).filter(Boolean);

    const commits: Commit[] = [];
    const errors: string[] = [];

    for (let i = 0; i < individualCommits.length; i += 2) {
        if (i + 1 >= individualCommits.length) {
            if (individualCommits[i].trim().length > 0) {
                errors.push(`Malformed commit entry near: ${individualCommits[i].substring(0, 50)}...`);
            }
            continue;
        }

        const hash = individualCommits[i].trim();
        const details = individualCommits[i + 1];

        const authorMatch = details.match(/Author: (.+) <(.+)>/);
        const dateMatch = details.match(/Date:   (.+)/);
        const messageMatch = details.match(/(?:\n\n|\n\s{4})([\s\S]+)/);

        const author = authorMatch ? authorMatch[1].trim() : 'Unknown';
        const date = dateMatch ? dateMatch[1].trim() : new Date().toISOString();
        let fullMessage = messageMatch ? messageMatch[1].trim() : '';

        fullMessage = fullMessage.split('\n').map(line => line.trimLeft()).join('\n').trim();

        const firstLine = fullMessage.split('\n')[0];
        let type = 'chore';
        let scope = '';
        let subject = firstLine;
        let body = fullMessage.substring(firstLine.length).trim();
        let issues: string[] = [];

        const conventionalCommitMatch = firstLine.match(/^(\w+)(?:\(([^)]*)\))?(!?):\s*(.*)/);
        if (conventionalCommitMatch) {
            type = conventionalCommitMatch[1].toLowerCase();
            scope = conventionalCommitMatch[2] || '';
            subject = conventionalCommitMatch[4].trim();
            if (conventionalCommitMatch[3] === '!') {
                type = 'breaking';
            }
        } else {
            const colonIndex = firstLine.indexOf(':');
            if (colonIndex > -1) {
                const potentialType = firstLine.substring(0, colonIndex).toLowerCase();
                if (potentialType.length <= 10 && !/\s/.test(potentialType) && !potentialType.includes(' ')) {
                    type = potentialType;
                    subject = firstLine.substring(colonIndex + 1).trim();
                }
            }
        }

        const issueRegex = /(?:#|gh-)([0-9]+)|(?:[A-Z]+-[0-9]+)/g;
        let match;
        while ((match = issueRegex.exec(fullMessage)) !== null) {
            issues.push(match[0]);
        }

        commits.push({
            hash,
            author,
            date,
            message: fullMessage,
            type,
            scope,
            subject,
            body,
            issues,
            isIncluded: true,
        });
    }

    return { commits, errors };
};

const defaultAiSystemPrompt = `You are an AI assistant specialized in generating professional, concise, and accurate changelogs from raw git commit messages.
Your task is to transform a list of git commits into a well-structured markdown changelog.
Categorize commits based on their type (e.g., feat, fix, chore, docs).
Highlight breaking changes clearly.
Group related changes under appropriate sections.
Ensure the output is clean, easy to read, and suitable for release notes.
Do not include any introductory or concluding remarks, just the changelog content.
Use the provided configuration for formatting and filtering.
If no explicit version is provided, infer one or use "Unreleased".
If issue tracking links are configured, apply them to identified issue IDs.
Do not invent commits or details not present in the log.`;

const defaultAiUserPromptTemplate = `
Please generate a changelog based on the following git commit log, adhering to the provided configuration.

Configuration:
{{configJson}}

Commit Log:
{{commitLog}}

Generate the changelog in {{responseFormat}} format.
`;

const initialState: ChangelogState = {
    rawLogInput: exampleLog,
    parsedCommits: [],
    filteredCommits: [],
    selectedCommitIds: new Set<string>(),
    changelogOutput: '',
    isLoading: false,
    error: '',
    activeTab: 'generator',
    changelogConfig: {
        changelogTitle: 'Changelog',
        targetVersion: '1.0.0',
        dateFormat: 'YYYY-MM-DD',
        issueTrackerBaseUrl: 'https://github.com/your-org/your-repo/issues/',
        issueTrackerRegex: '#(\\d+)',
        defaultCommitType: 'chore',
        excludeMergeCommits: true,
        excludeWIPCommits: true,
        includeBreakingChangesSection: true,
        groupByScope: false,
        groupByType: true,
        hideEmptySections: true,
    },
    commitTypeMappings: [
        { type: 'feat', sectionTitle: '✨ Features', order: 10, enabled: true },
        { type: 'fix', sectionTitle: '🐛 Bug Fixes', order: 20, enabled: true },
        { type: 'breaking', sectionTitle: '💥 Breaking Changes', order: 5, enabled: true },
        { type: 'docs', sectionTitle: '📝 Documentation', order: 30, enabled: true },
        { type: 'style', sectionTitle: '🎨 Styles', order: 40, enabled: true },
        { type: 'refactor', sectionTitle: '♻️ Refactors', order: 50, enabled: true },
        { type: 'perf', sectionTitle: '🚀 Performance Improvements', order: 60, enabled: true },
        { type: 'test', sectionTitle: '✅ Tests', order: 70, enabled: true },
        { type: 'chore', sectionTitle: '⚙️ Chores', order: 80, enabled: true },
        { type: 'build', sectionTitle: '📦 Build System', order: 90, enabled: true },
        { type: 'ci', sectionTitle: '🚦 CI/CD', order: 100, enabled: true },
        { type: 'revert', sectionTitle: '⏪ Reverts', order: 110, enabled: true },
    ],
    exclusionRules: [
        { id: generateUniqueId(), field: 'message', operator: 'startsWith', value: 'WIP', enabled: true },
        { id: generateUniqueId(), field: 'message', operator: 'startsWith', value: 'Merge branch', enabled: true },
        { id: generateUniqueId(), field: 'type', operator: 'contains', value: 'test', enabled: false },
    ],
    aiModelConfig: {
        model: 'gpt-4o',
        temperature: 0.7,
        maxTokens: 2048,
        systemPrompt: defaultAiSystemPrompt,
        userPromptTemplate: defaultAiUserPromptTemplate,
        responseFormat: 'markdown',
    },
    logParseErrors: [],
    history: [],
    currentLogHistoryId: null,
    uiState: {
        showConfigValidationErrors: false,
        showParsedLogDetails: false,
        commitViewerPage: 1,
        commitViewerPageSize: 10,
        commitViewerSortBy: 'date',
        commitViewerSortOrder: 'desc',
        commitViewerFilterType: '',
        commitViewerFilterAuthor: '',
        commitViewerFilterMessage: '',
    },
};

const reducer = (state: ChangelogState, action: Action): ChangelogState => {
    switch (action.type) {
        case 'INIT_STATE':
            return { ...state, ...action.payload, selectedCommitIds: new Set(action.payload.selectedCommitIds || []) };
        case 'SET_RAW_LOG_INPUT':
            return { ...state, rawLogInput: action.payload, changelogOutput: '', currentLogHistoryId: null };
        case 'PARSE_LOG': {
            const newParsedCommits = action.payload.commits.map(commit => ({ ...commit, isIncluded: true }));
            return {
                ...state,
                parsedCommits: newParsedCommits,
                logParseErrors: action.payload.errors,
                selectedCommitIds: new Set(newParsedCommits.map(c => c.hash)),
            };
        }
        case 'SET_CHANGELOG_OUTPUT':
            return { ...state, changelogOutput: action.payload };
        case 'SET_LOADING':
            return { ...state, isLoading: action.payload };
        case 'SET_ERROR':
            return { ...state, error: action.payload };
        case 'SET_ACTIVE_TAB':
            return { ...state, activeTab: action.payload };
        case 'UPDATE_CONFIG':
            return { ...state, changelogConfig: { ...state.changelogConfig, ...action.payload } };
        case 'ADD_COMMIT_TYPE_MAPPING':
            return {
                ...state,
                commitTypeMappings: [...state.commitTypeMappings, { ...action.payload, id: generateUniqueId() }].sort((a, b) => a.order - b.order),
            };
        case 'UPDATE_COMMIT_TYPE_MAPPING':
            return {
                ...state,
                commitTypeMappings: state.commitTypeMappings.map((mapping, idx) =>
                    idx === action.payload.index ? { ...mapping, ...action.payload.mapping } : mapping
                ).sort((a, b) => a.order - b.order),
            };
        case 'REMOVE_COMMIT_TYPE_MAPPING':
            return {
                ...state,
                commitTypeMappings: state.commitTypeMappings.filter((_, idx) => idx !== action.payload),
            };
        case 'ADD_EXCLUSION_RULE':
            return {
                ...state,
                exclusionRules: [...state.exclusionRules, { ...action.payload, id: generateUniqueId() }],
            };
        case 'UPDATE_EXCLUSION_RULE':
            return {
                ...state,
                exclusionRules: state.exclusionRules.map(rule =>
                    rule.id === action.payload.id ? { ...rule, ...action.payload.rule } : rule
                ),
            };
        case 'REMOVE_EXCLUSION_RULE':
            return {
                ...state,
                exclusionRules: state.exclusionRules.filter(rule => rule.id !== action.payload),
            };
        case 'UPDATE_AI_CONFIG':
            return { ...state, aiModelConfig: { ...state.aiModelConfig, ...action.payload } };
        case 'TOGGLE_COMMIT_SELECTION': {
            const newSelectedCommitIds = new Set(state.selectedCommitIds);
            if (newSelectedCommitIds.has(action.payload)) {
                newSelectedCommitIds.delete(action.payload);
            } else {
                newSelectedCommitIds.add(action.payload);
            }
            return { ...state, selectedCommitIds: newSelectedCommitIds };
        }
        case 'SELECT_ALL_COMMITS': {
            const newSelectedCommitIds = action.payload
                ? new Set(state.parsedCommits.map(c => c.hash))
                : new Set<string>();
            return { ...state, selectedCommitIds: newSelectedCommitIds };
        }
        case 'SET_UI_STATE':
            return { ...state, uiState: { ...state.uiState, ...action.payload } };
        case 'SAVE_TO_HISTORY': {
            const newHistory = [...state.history.filter(h => h.id !== action.payload.id), action.payload];
            return {
                ...state,
                history: newHistory.sort((a, b) => b.timestamp - a.timestamp),
                currentLogHistoryId: action.payload.id,
            };
        }
        case 'LOAD_FROM_HISTORY':
            return {
                ...state,
                rawLogInput: action.payload.rawLog,
                changelogConfig: action.payload.config,
                changelogOutput: action.payload.generatedChangelog,
                currentLogHistoryId: action.payload.id,
                ...parseGitLog(action.payload.rawLog),
            };
        case 'DELETE_HISTORY_ENTRY':
            return {
                ...state,
                history: state.history.filter(h => h.id !== action.payload),
                currentLogHistoryId: state.currentLogHistoryId === action.payload ? null : state.currentLogHistoryId,
            };
        default:
            return state;
    }
};

const persistStateToLocalStorage = (state: ChangelogState) => {
    try {
        const serializedState = JSON.stringify({
            changelogConfig: state.changelogConfig,
            commitTypeMappings: state.commitTypeMappings,
            exclusionRules: state.exclusionRules,
            aiModelConfig: state.aiModelConfig,
            history: state.history,
            currentLogHistoryId: state.currentLogHistoryId,
            rawLogInput: state.rawLogInput,
            selectedCommitIds: Array.from(state.selectedCommitIds),
        });
        localStorage.setItem('changelogGeneratorState', serializedState);
    } catch (e) {
        console.error("Failed to save state to local storage", e);
    }
};

const loadStateFromLocalStorage = (): Partial<ChangelogState> => {
    try {
        const serializedState = localStorage.getItem('changelogGeneratorState');
        if (serializedState === null) {
            return {};
        }
        const loadedState = JSON.parse(serializedState);
        if (loadedState.selectedCommitIds) {
            loadedState.selectedCommitIds = new Set(loadedState.selectedCommitIds);
        }
        return loadedState;
    } catch (e) {
        console.error("Failed to load state from local storage", e);
        return {};
    }
};

export const ChangelogGenerator: React.FC = () => {
    const [state, dispatch] = useReducer(reducer, initialState);
    const {
        rawLogInput,
        parsedCommits,
        selectedCommitIds,
        changelogOutput,
        isLoading,
        error,
        activeTab,
        changelogConfig,
        commitTypeMappings,
        exclusionRules,
        aiModelConfig,
        logParseErrors,
        history,
        currentLogHistoryId,
        uiState,
    } = state;

    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const copyTimerRef = useRef<number | null>(null);
    const [copySuccess, setCopySuccess] = useState(false);
    const [configCopySuccess, setConfigCopySuccess] = useState(false);

    useEffect(() => {
        const loadedState = loadStateFromLocalStorage();
        if (Object.keys(loadedState).length > 0) {
            dispatch({ type: 'INIT_STATE', payload: { ...initialState, ...loadedState } as ChangelogState });
            if (loadedState.rawLogInput) {
                const { commits, errors } = parseGitLog(loadedState.rawLogInput);
                dispatch({ type: 'PARSE_LOG', payload: { commits, errors } });
            }
        } else {
            const { commits, errors } = parseGitLog(exampleLog);
            dispatch({ type: 'PARSE_LOG', payload: { commits, errors } });
        }
    }, []);

    useEffect(() => {
        if (state !== initialState) {
            persistStateToLocalStorage(state);
        }
    }, [
        state.changelogConfig, state.commitTypeMappings, state.exclusionRules, state.aiModelConfig,
        state.history, state.currentLogHistoryId, state.rawLogInput, state.selectedCommitIds
    ]);

    const handleLogInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
        dispatch({ type: 'SET_RAW_LOG_INPUT', payload: e.target.value });
        const { commits, errors } = parseGitLog(e.target.value);
        dispatch({ type: 'PARSE_LOG', payload: { commits, errors } });
    }, []);

    const filterAndSortCommits = useCallback((commits: Commit[]) => {
        let filtered = commits.filter(commit => selectedCommitIds.has(commit.hash));

        if (changelogConfig.excludeMergeCommits) {
            filtered = filtered.filter(commit => !commit.message.startsWith('Merge '));
        }
        if (changelogConfig.excludeWIPCommits) {
            filtered = filtered.filter(commit => !commit.message.startsWith('WIP '));
        }

        filtered = filtered.filter(commit => {
            for (const rule of exclusionRules) {
                if (!rule.enabled) continue;
                const valueToCheck = commit[rule.field];
                if (valueToCheck === undefined || valueToCheck === null) continue;

                let matches = false;
                if (rule.operator === 'contains') {
                    matches = String(valueToCheck).toLowerCase().includes(rule.value.toLowerCase());
                } else if (rule.operator === 'notContains') {
                    matches = !String(valueToCheck).toLowerCase().includes(rule.value.toLowerCase());
                } else if (rule.operator === 'startsWith') {
                    matches = String(valueToCheck).toLowerCase().startsWith(rule.value.toLowerCase());
                } else if (rule.operator === 'endsWith') {
                    matches = String(valueToCheck).toLowerCase().endsWith(rule.value.toLowerCase());
                } else if (rule.operator === 'matchesRegex') {
                    try {
                        const regex = new RegExp(rule.value, 'i');
                        matches = regex.test(String(valueToCheck));
                    } catch (e) {
                        console.warn('Invalid regex in exclusion rule:', rule.value, e);
                    }
                }
                if (matches) return false;
            }
            return true;
        });

        if (uiState.commitViewerFilterType) {
            filtered = filtered.filter(c => c.type.toLowerCase().includes(uiState.commitViewerFilterType.toLowerCase()));
        }
        if (uiState.commitViewerFilterAuthor) {
            filtered = filtered.filter(c => c.author.toLowerCase().includes(uiState.commitViewerFilterAuthor.toLowerCase()));
        }
        if (uiState.commitViewerFilterMessage) {
            filtered = filtered.filter(c => c.message.toLowerCase().includes(uiState.commitViewerFilterMessage.toLowerCase()));
        }

        filtered.sort((a, b) => {
            const aVal = a[uiState.commitViewerSortBy];
            const bVal = b[uiState.commitViewerSortBy];

            if (uiState.commitViewerSortBy === 'date') {
                const dateA = new Date(a.date).getTime();
                const dateB = new Date(b.date).getTime();
                return uiState.commitViewerSortOrder === 'asc' ? dateA - dateB : dateB - dateA;
            }

            if (typeof aVal === 'string' && typeof bVal === 'string') {
                return uiState.commitViewerSortOrder === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
            }
            if (typeof aVal === 'number' && typeof bVal === 'number') {
                return uiState.commitViewerSortOrder === 'asc' ? aVal - bVal : bVal - aVal;
            }
            return 0;
        });

        return filtered;
    }, [selectedCommitIds, changelogConfig, exclusionRules, uiState]);

    const displayableCommits = useMemo(() => {
        return filterAndSortCommits(parsedCommits);
    }, [parsedCommits, filterAndSortCommits]);

    const paginatedCommits = useMemo(() => {
        const start = (uiState.commitViewerPage - 1) * uiState.commitViewerPageSize;
        const end = start + uiState.commitViewerPageSize;
        return displayableCommits.slice(start, end);
    }, [displayableCommits, uiState.commitViewerPage, uiState.commitViewerPageSize]);

    const totalCommitPages = useMemo(() => Math.ceil(displayableCommits.length / uiState.commitViewerPageSize), [displayableCommits.length, uiState.commitViewerPageSize]);

    const handleGenerate = useCallback(async () => {
        if (!rawLogInput.trim()) {
            dispatch({ type: 'SET_ERROR', payload: 'Please paste your git log output.' });
            return;
        }
        dispatch({ type: 'SET_LOADING', payload: true });
        dispatch({ type: 'SET_ERROR', payload: '' });
        dispatch({ type: 'SET_CHANGELOG_OUTPUT', payload: '' });

        const relevantCommits = parsedCommits.filter(c => selectedCommitIds.has(c.hash));

        const formattedCommitsForAI = relevantCommits.map(c => {
            const typeMapping = commitTypeMappings.find(m => m.type === c.type);
            const sectionTitle = typeMapping?.enabled ? typeMapping.sectionTitle : c.type;
            return {
                hash: c.hash.substring(0, 7),
                author: c.author,
                date: c.date,
                message: c.message,
                type: c.type,
                scope: c.scope,
                subject: c.subject,
                body: c.body,
                issues: c.issues,
                mappedSection: sectionTitle,
            };
        });

        const configForAI = {
            changelogConfig,
            commitTypeMappings: commitTypeMappings.filter(m => m.enabled),
            exclusionRules: exclusionRules.filter(r => r.enabled),
        };

        const configJson = JSON.stringify(configForAI, null, 2);
        const commitLogJson = JSON.stringify(formattedCommitsForAI, null, 2);

        let userPrompt = aiModelConfig.userPromptTemplate;
        userPrompt = userPrompt.replace('{{configJson}}', configJson);
        userPrompt = userPrompt.replace('{{commitLog}}', commitLogJson);
        userPrompt = userPrompt.replace('{{responseFormat}}', aiModelConfig.responseFormat);

        try {
            const stream = generateChangelogFromLogStream(
                rawLogInput,
                configForAI,
                aiModelConfig,
                formattedCommitsForAI,
            );
            let fullResponse = '';
            for await (const chunk of stream) {
                fullResponse += chunk;
                dispatch({ type: 'SET_CHANGELOG_OUTPUT', payload: fullResponse });
            }
            const historyId = currentLogHistoryId || generateUniqueId();
            dispatch({
                type: 'SAVE_TO_HISTORY',
                payload: {
                    id: historyId,
                    timestamp: Date.now(),
                    config: changelogConfig,
                    rawLog: rawLogInput,
                    generatedChangelog: fullResponse,
                },
            });
        } catch (err) {
            dispatch({ type: 'SET_ERROR', payload: err instanceof Error ? err.message : 'An unknown error occurred.' });
        } finally {
            dispatch({ type: 'SET_LOADING', payload: false });
        }
    }, [rawLogInput, parsedCommits, selectedCommitIds, changelogConfig, commitTypeMappings, exclusionRules, aiModelConfig, currentLogHistoryId]);

    const handleCopyChangelog = useCallback(() => {
        navigator.clipboard.writeText(changelogOutput);
        setCopySuccess(true);
        if (copyTimerRef.current) {
            clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => setCopySuccess(false), 2000);
    }, [changelogOutput]);

    const handleDownloadChangelog = useCallback(() => {
        const element = document.createElement('a');
        const file = new Blob([changelogOutput], { type: 'text/markdown' });
        element.href = URL.createObjectURL(file);
        element.download = `changelog-v${changelogConfig.targetVersion || 'unreleased'}-${new Date().toISOString().slice(0, 10)}.md`;
        document.body.appendChild(element);
        element.click();
        document.body.removeChild(element);
    }, [changelogOutput, changelogConfig.targetVersion]);

    const handleCopyConfig = useCallback(() => {
        navigator.clipboard.writeText(JSON.stringify({
            changelogConfig,
            commitTypeMappings,
            exclusionRules,
            aiModelConfig,
        }, null, 2));
        setConfigCopySuccess(true);
        if (copyTimerRef.current) {
            clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => setConfigCopySuccess(false), 2000);
    }, [changelogConfig, commitTypeMappings, exclusionRules, aiModelConfig]);

    const handleLoadConfig = useCallback((configString: string) => {
        try {
            const loadedConfig = JSON.parse(configString);
            if (loadedConfig.changelogConfig) {
                dispatch({ type: 'UPDATE_CONFIG', payload: loadedConfig.changelogConfig });
            }
            if (loadedConfig.commitTypeMappings && Array.isArray(loadedConfig.commitTypeMappings)) {
                dispatch({ type: 'REMOVE_COMMIT_TYPE_MAPPING', payload: -1 }); // Dummy to clear all
                loadedConfig.commitTypeMappings.forEach((mapping: CommitTypeMapping) => {
                    dispatch({ type: 'ADD_COMMIT_TYPE_MAPPING', payload: mapping });
                });
            }
            if (loadedConfig.exclusionRules && Array.isArray(loadedConfig.exclusionRules)) {
                dispatch({ type: 'REMOVE_EXCLUSION_RULE', payload: '' }); // Dummy to clear all
                loadedConfig.exclusionRules.forEach((rule: ExclusionRule) => {
                    dispatch({ type: 'ADD_EXCLUSION_RULE', payload: rule });
                });
            }
            if (loadedConfig.aiModelConfig) {
                dispatch({ type: 'UPDATE_AI_CONFIG', payload: loadedConfig.aiModelConfig });
            }
            dispatch({ type: 'SET_ERROR', payload: 'Configuration loaded successfully.' });
            setTimeout(() => dispatch({ type: 'SET_ERROR', payload: '' }), 3000);
        } catch (e) {
            dispatch({ type: 'SET_ERROR', payload: 'Failed to load configuration. Invalid JSON.' });
        }
    }, []);

    const renderExclusionRuleInput = useCallback((rule: ExclusionRule, index: number) => {
        const updateRule = (field: keyof ExclusionRule, value: any) => {
            dispatch({ type: 'UPDATE_EXCLUSION_RULE', payload: { id: rule.id, rule: { [field]: value } } });
        };
        return (
            <div key={rule.id} className="flex items-center gap-2 p-2 bg-surface-alt rounded-md text-sm">
                <Select value={rule.field} onChange={(e) => updateRule('field', e.target.value as ExclusionRule['field'])} className="min-w-[100px]">
                    <option value="author">Author</option>
                    <option value="message">Message</option>
                    <option value="type">Type</option>
                    <option value="scope">Scope</option>
                    <option value="hash">Hash</option>
                </Select>
                <Select value={rule.operator} onChange={(e) => updateRule('operator', e.target.value as ExclusionRule['operator'])} className="min-w-[120px]">
                    <option value="contains">contains</option>
                    <option value="notContains">not contains</option>
                    <option value="startsWith">starts with</option>
                    <option value="endsWith">ends with</option>
                    <option value="matchesRegex">matches regex</option>
                </Select>
                <Input
                    type="text"
                    value={rule.value}
                    onChange={(e) => updateRule('value', e.target.value)}
                    placeholder="Value to match"
                    className="flex-grow"
                />
                <ToggleSwitch checked={rule.enabled} onChange={(val) => updateRule('enabled', val)} />
                <Button variant="danger" size="sm" onClick={() => dispatch({ type: 'REMOVE_EXCLUSION_RULE', payload: rule.id })}>
                    <TrashIcon className="w-4 h-4" />
                </Button>
            </div>
        );
    }, []);

    const renderCommitTypeMappingInput = useCallback((mapping: CommitTypeMapping, index: number) => {
        const updateMapping = (field: keyof CommitTypeMapping, value: any) => {
            dispatch({ type: 'UPDATE_COMMIT_TYPE_MAPPING', payload: { index, mapping: { [field]: value } } });
        };
        return (
            <div key={index} className="flex items-center gap-2 p-2 bg-surface-alt rounded-md text-sm">
                <Input type="text" value={mapping.type} onChange={(e) => updateMapping('type', e.target.value)} placeholder="Type (e.g., feat)" className="w-1/5" />
                <Input type="text" value={mapping.sectionTitle} onChange={(e) => updateMapping('sectionTitle', e.target.value)} placeholder="Section Title (e.g., ✨ Features)" className="flex-grow" />
                <Input type="number" value={mapping.order} onChange={(e) => updateMapping('order', parseInt(e.target.value, 10) || 0)} placeholder="Order" className="w-[60px] text-center" />
                <ToggleSwitch checked={mapping.enabled} onChange={(val) => updateMapping('enabled', val)} />
                <Button variant="danger" size="sm" onClick={() => dispatch({ type: 'REMOVE_COMMIT_TYPE_MAPPING', payload: index })}>
                    <TrashIcon className="w-4 h-4" />
                </Button>
            </div>
        );
    }, []);

    const renderHistoryEntry = useCallback((entry: ChangelogState['history'][0]) => (
        <div key={entry.id} className={`flex items-center justify-between p-3 bg-surface-alt rounded-md border ${entry.id === currentLogHistoryId ? 'border-primary-focus ring-1 ring-primary-focus' : 'border-border'}`}>
            <div>
                <p className="font-medium text-sm text-text-primary">{entry.config.changelogTitle} v{entry.config.targetVersion}</p>
                <p className="text-xs text-text-secondary">{new Date(entry.timestamp).toLocaleString()}</p>
            </div>
            <div className="flex gap-2">
                <Button size="sm" onClick={() => dispatch({ type: 'LOAD_FROM_HISTORY', payload: entry })} disabled={entry.id === currentLogHistoryId}>Load</Button>
                <Button variant="danger" size="sm" onClick={() => dispatch({ type: 'DELETE_HISTORY_ENTRY', payload: entry.id })}>
                    <TrashIcon className="w-4 h-4" />
                </Button>
            </div>
        </div>
    ), [currentLogHistoryId]);

    const renderCommitViewerTableRow = useCallback((commit: Commit) => {
        const typeMapping = commitTypeMappings.find(m => m.type === commit.type);
        const sectionTitle = typeMapping?.enabled ? typeMapping.sectionTitle : commit.type;
        const commitIncludedInOverallGeneration = selectedCommitIds.has(commit.hash);
        return (
            <tr key={commit.hash} className={`hover:bg-surface-hover ${!commitIncludedInOverallGeneration ? 'opacity-50 text-text-secondary' : ''}`}>
                <td className="p-2 border-b border-border text-xs">
                    <Checkbox
                        checked={selectedCommitIds.has(commit.hash)}
                        onChange={() => dispatch({ type: 'TOGGLE_COMMIT_SELECTION', payload: commit.hash })}
                    />
                </td>
                <td className="p-2 border-b border-border text-xs font-mono text-text-primary">{commit.hash.substring(0, 7)}</td>
                <td className="p-2 border-b border-border text-xs text-text-secondary">{commit.author}</td>
                <td className="p-2 border-b border-border text-xs text-text-secondary">{new Date(commit.date).toLocaleDateString()}</td>
                <td className="p-2 border-b border-border text-xs font-medium text-text-primary">{sectionTitle}</td>
                <td className="p-2 border-b border-border text-xs text-text-primary">{commit.subject}</td>
                <td className="p-2 border-b border-border text-xs">
                    {commit.issues.length > 0 ? (
                        <Tooltip content={commit.issues.join(', ')}>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">
                                {commit.issues.length} Issues
                            </span>
                        </Tooltip>
                    ) : <span className="text-text-tertiary">-</span>}
                </td>
            </tr>
        );
    }, [selectedCommitIds, commitTypeMappings]);

    const handleSortChange = useCallback((key: keyof Commit) => {
        dispatch({
            type: 'SET_UI_STATE',
            payload: {
                commitViewerSortBy: key,
                commitViewerSortOrder: uiState.commitViewerSortBy === key && uiState.commitViewerSortOrder === 'asc' ? 'desc' : 'asc'
            }
        });
    }, [uiState.commitViewerSortBy, uiState.commitViewerSortOrder]);

    const sortIndicator = useCallback((key: keyof Commit) => {
        if (uiState.commitViewerSortBy === key) {
            return uiState.commitViewerSortOrder === 'asc' ? ' ▲' : ' ▼';
        }
        return '';
    }, [uiState.commitViewerSortBy, uiState.commitViewerSortOrder]);

    const settingsConfigJSON = useMemo(() => {
        return JSON.stringify({
            changelogConfig,
            commitTypeMappings,
            exclusionRules,
            aiModelConfig,
        }, null, 2);
    }, [changelogConfig, commitTypeMappings, exclusionRules, aiModelConfig]);

    const validationErrors = useMemo(() => {
        const errors: string[] = [];
        if (!changelogConfig.changelogTitle.trim()) errors.push('Changelog Title cannot be empty.');
        if (!changelogConfig.targetVersion.trim()) errors.push('Target Version cannot be empty.');
        if (aiModelConfig.temperature < 0 || aiModelConfig.temperature > 1) errors.push('AI Temperature must be between 0 and 1.');
        if (aiModelConfig.maxTokens < 10 || aiModelConfig.maxTokens > 8192) errors.push('AI Max Tokens must be between 10 and 8192.');
        if (!aiModelConfig.systemPrompt.trim()) errors.push('AI System Prompt cannot be empty.');
        if (!aiModelConfig.userPromptTemplate.trim()) errors.push('AI User Prompt Template cannot be empty.');
        commitTypeMappings.forEach((mapping, index) => {
            if (!mapping.type.trim()) errors.push(`Commit Type Mapping ${index + 1}: Type cannot be empty.`);
            if (!mapping.sectionTitle.trim()) errors.push(`Commit Type Mapping ${index + 1}: Section Title cannot be empty.`);
            if (mapping.order < 0) errors.push(`Commit Type Mapping ${index + 1}: Order cannot be negative.`);
        });
        exclusionRules.forEach((rule, index) => {
            if (rule.enabled && !rule.value.trim() && rule.operator !== 'matchesRegex') errors.push(`Exclusion Rule ${index + 1}: Value cannot be empty when enabled.`);
            if (rule.enabled && rule.operator === 'matchesRegex' && rule.value.trim()) {
                try {
                    new RegExp(rule.value);
                } catch {
                    errors.push(`Exclusion Rule ${index + 1}: Invalid regex pattern "${rule.value}".`);
                }
            }
        });
        return errors;
    }, [changelogConfig, aiModelConfig, commitTypeMappings, exclusionRules]);

    const showConfigWarnings = uiState.showConfigValidationErrors && validationErrors.length > 0;

    return (
        <div className="h-full flex flex-col p-4 sm:p-6 lg:p-8 text-text-primary bg-background-alt">
            <header className="mb-6 border-b border-border pb-4 flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center">
                    <GitBranchIcon className="w-8 h-8 text-primary" />
                    <span className="ml-3 text-3xl font-bold">AI Changelog Generator</span>
                </div>
                <nav className="flex items-center gap-4 flex-wrap">
                    <Button
                        variant={activeTab === 'generator' ? 'primary' : 'ghost'}
                        onClick={() => dispatch({ type: 'SET_ACTIVE_TAB', payload: 'generator' })}
                        className="flex items-center"
                    >
                        <PlayIcon className="w-5 h-5 mr-2" /> Generator
                    </Button>
                    <Button
                        variant={activeTab === 'parsedLog' ? 'primary' : 'ghost'}
                        onClick={() => dispatch({ type: 'SET_ACTIVE_TAB', payload: 'parsedLog' })}
                        className="flex items-center"
                    >
                        <CodeIcon className="w-5 h-5 mr-2" /> Parsed Log ({displayableCommits.length})
                    </Button>
                    <Button
                        variant={activeTab === 'settings' ? 'primary' : 'ghost'}
                        onClick={() => {
                            dispatch({ type: 'SET_ACTIVE_TAB', payload: 'settings' });
                            dispatch({ type: 'SET_UI_STATE', payload: { showConfigValidationErrors: true } });
                        }}
                        className={`flex items-center relative ${showConfigWarnings ? 'text-red-500' : ''}`}
                    >
                        {showConfigWarnings && (
                            <span className="absolute -top-1 -right-1 flex h-3 w-3">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                            </span>
                        )}
                        <SettingsIcon className="w-5 h-5 mr-2" /> Settings
                    </Button>
                    <Button
                        variant={activeTab === 'history' ? 'primary' : 'ghost'}
                        onClick={() => dispatch({ type: 'SET_ACTIVE_TAB', payload: 'history' })}
                        className="flex items-center"
                    >
                        <AlertCircleIcon className="w-5 h-5 mr-2" /> History
                    </Button>
                </nav>
            </header>

            <div className="flex-grow flex flex-col gap-4 min-h-0">
                {activeTab === 'generator' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-grow min-h-0">
                        <div className="flex flex-col min-h-0">
                            <label htmlFor="commit-input" className="text-sm font-medium text-text-secondary mb-2 flex items-center justify-between">
                                Raw Git Log
                                <Tooltip content="Paste your `git log` output here.">
                                    <InfoIcon className="w-4 h-4 text-text-tertiary ml-1" />
                                </Tooltip>
                            </label>
                            <textarea
                                id="commit-input"
                                value={rawLogInput}
                                onChange={handleLogInputChange}
                                className="flex-grow p-4 bg-surface border border-border rounded-md resize-none font-mono text-sm text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-primary-focus"
                                placeholder="Paste your git log output here..."
                                ref={textareaRef}
                            />
                            {logParseErrors.length > 0 && (
                                <div className="mt-2 p-3 bg-red-100 dark:bg-red-900 border border-red-300 dark:border-red-700 rounded-md text-red-700 dark:text-red-300 text-sm">
                                    <p className="font-semibold">Parsing Warnings:</p>
                                    <ul className="list-disc list-inside">
                                        {logParseErrors.map((err, idx) => <li key={idx}>{err}</li>)}
                                    </ul>
                                </div>
                            )}
                        </div>
                        <div className="flex flex-col min-h-0">
                            <label className="text-sm font-medium text-text-secondary mb-2">Generated Changelog.md</label>
                            <div className="relative flex-grow p-4 bg-background border border-border rounded-md overflow-y-auto shadow-inner">
                                {isLoading && !changelogOutput && <div className="flex items-center justify-center h-full"><LoadingSpinner /></div>}
                                {error && <p className="text-red-500">{error}</p>}
                                {changelogOutput ? <MarkdownRenderer content={changelogOutput} /> : <p className="text-text-tertiary">Your generated changelog will appear here.</p>}
                                {!isLoading && changelogOutput && (
                                    <div className="absolute top-2 right-2 flex gap-1">
                                        <Button size="sm" onClick={handleCopyChangelog} className="flex items-center">
                                            {copySuccess ? 'Copied!' : <ClipboardCopyIcon className="w-4 h-4 mr-1" />}
                                            {copySuccess ? '' : 'Copy'}
                                        </Button>
                                        <Button size="sm" onClick={handleDownloadChangelog} className="flex items-center">
                                            <DownloadIcon className="w-4 h-4 mr-1" /> Download
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'settings' && (
                    <div className="flex-grow overflow-y-auto pr-2 custom-scrollbar">
                        {showConfigWarnings && (
                            <div className="mb-4 p-4 bg-red-100 dark:bg-red-900 border border-red-300 dark:border-red-700 rounded-md text-red-700 dark:text-red-300 text-sm flex items-start gap-2">
                                <AlertCircleIcon className="w-5 h-5 flex-shrink-0 mt-0.5" />
                                <div>
                                    <p className="font-semibold mb-1">Configuration Validation Warnings:</p>
                                    <ul className="list-disc list-inside">
                                        {validationErrors.map((err, idx) => <li key={idx}>{err}</li>)}
                                    </ul>
                                </div>
                            </div>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            <div className="bg-surface p-6 rounded-lg shadow-md border border-border">
                                <h2 className="text-xl font-semibold mb-4 text-text-primary">General Settings</h2>
                                <div className="space-y-4">
                                    <div>
                                        <label htmlFor="changelogTitle" className="block text-sm font-medium text-text-secondary mb-1">Changelog Title</label>
                                        <Input
                                            id="changelogTitle"
                                            value={changelogConfig.changelogTitle}
                                            onChange={(e) => dispatch({ type: 'UPDATE_CONFIG', payload: { changelogTitle: e.target.value } })}
                                            placeholder="My Project Changelog"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="targetVersion" className="block text-sm font-medium text-text-secondary mb-1">Target Version</label>
                                        <Input
                                            id="targetVersion"
                                            value={changelogConfig.targetVersion}
                                            onChange={(e) => dispatch({ type: 'UPDATE_CONFIG', payload: { targetVersion: e.target.value } })}
                                            placeholder="1.0.0"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="dateFormat" className="block text-sm font-medium text-text-secondary mb-1">Date Format (e.g., YYYY-MM-DD)</label>
                                        <Input
                                            id="dateFormat"
                                            value={changelogConfig.dateFormat}
                                            onChange={(e) => dispatch({ type: 'UPDATE_CONFIG', payload: { dateFormat: e.target.value } })}
                                            placeholder="YYYY-MM-DD"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="issueTrackerBaseUrl" className="block text-sm font-medium text-text-secondary mb-1">Issue Tracker Base URL</label>
                                        <Input
                                            id="issueTrackerBaseUrl"
                                            value={changelogConfig.issueTrackerBaseUrl}
                                            onChange={(e) => dispatch({ type: 'UPDATE_CONFIG', payload: { issueTrackerBaseUrl: e.target.value } })}
                                            placeholder="https://github.com/org/repo/issues/"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="issueTrackerRegex" className="block text-sm font-medium text-text-secondary mb-1">Issue Tracker Regex</label>
                                        <Input
                                            id="issueTrackerRegex"
                                            value={changelogConfig.issueTrackerRegex}
                                            onChange={(e) => dispatch({ type: 'UPDATE_CONFIG', payload: { issueTrackerRegex: e.target.value } })}
                                            placeholder="#(\\d+)|([A-Z]+-\\d+)"
                                        />
                                    </div>
                                    <Checkbox
                                        label="Exclude Merge Commits"
                                        checked={changelogConfig.excludeMergeCommits}
                                        onChange={(val) => dispatch({ type: 'UPDATE_CONFIG', payload: { excludeMergeCommits: val } })}
                                    />
                                    <Checkbox
                                        label="Exclude WIP Commits"
                                        checked={changelogConfig.excludeWIPCommits}
                                        onChange={(val) => dispatch({ type: 'UPDATE_CONFIG', payload: { excludeWIPCommits: val } })}
                                    />
                                    <Checkbox
                                        label="Include Breaking Changes Section"
                                        checked={changelogConfig.includeBreakingChangesSection}
                                        onChange={(val) => dispatch({ type: 'UPDATE_CONFIG', payload: { includeBreakingChangesSection: val } })}
                                    />
                                    <Checkbox
                                        label="Group by Scope"
                                        checked={changelogConfig.groupByScope}
                                        onChange={(val) => dispatch({ type: 'UPDATE_CONFIG', payload: { groupByScope: val } })}
                                    />
                                    <Checkbox
                                        label="Group by Type"
                                        checked={changelogConfig.groupByType}
                                        onChange={(val) => dispatch({ type: 'UPDATE_CONFIG', payload: { groupByType: val } })}
                                    />
                                    <Checkbox
                                        label="Hide Empty Sections"
                                        checked={changelogConfig.hideEmptySections}
                                        onChange={(val) => dispatch({ type: 'UPDATE_CONFIG', payload: { hideEmptySections: val } })}
                                    />
                                </div>
                            </div>

                            <div className="bg-surface p-6 rounded-lg shadow-md border border-border col-span-1 md:col-span-2">
                                <h2 className="text-xl font-semibold mb-4 text-text-primary">Commit Type Mappings</h2>
                                <p className="text-sm text-text-secondary mb-4">Define how commit types (e.g., 'feat', 'fix') map to changelog sections and their order.</p>
                                <div className="space-y-3 mb-4 max-h-[400px] overflow-y-auto custom-scrollbar pr-2">
                                    {commitTypeMappings.map(renderCommitTypeMappingInput)}
                                </div>
                                <Button
                                    variant="secondary"
                                    onClick={() => dispatch({ type: 'ADD_COMMIT_TYPE_MAPPING', payload: { type: 'new', sectionTitle: 'New Section', order: commitTypeMappings.length > 0 ? Math.max(...commitTypeMappings.map(m => m.order)) + 10 : 10, enabled: true } })}
                                    className="w-full"
                                >
                                    <PlusIcon className="w-5 h-5 mr-2" /> Add New Mapping
                                </Button>
                            </div>

                            <div className="bg-surface p-6 rounded-lg shadow-md border border-border col-span-1 md:col-span-2">
                                <h2 className="text-xl font-semibold mb-4 text-text-primary">Exclusion Rules</h2>
                                <p className="text-sm text-text-secondary mb-4">Define rules to exclude specific commits from the changelog.</p>
                                <div className="space-y-3 mb-4 max-h-[400px] overflow-y-auto custom-scrollbar pr-2">
                                    {exclusionRules.map(renderExclusionRuleInput)}
                                </div>
                                <Button
                                    variant="secondary"
                                    onClick={() => dispatch({ type: 'ADD_EXCLUSION_RULE', payload: { id: generateUniqueId(), field: 'message', operator: 'contains', value: '', enabled: true } })}
                                    className="w-full"
                                >
                                    <PlusIcon className="w-5 h-5 mr-2" /> Add New Rule
                                </Button>
                            </div>

                            <div className="bg-surface p-6 rounded-lg shadow-md border border-border">
                                <h2 className="text-xl font-semibold mb-4 text-text-primary">AI Model Configuration</h2>
                                <div className="space-y-4">
                                    <div>
                                        <label htmlFor="aiModel" className="block text-sm font-medium text-text-secondary mb-1">AI Model</label>
                                        <Input
                                            id="aiModel"
                                            value={aiModelConfig.model}
                                            onChange={(e) => dispatch({ type: 'UPDATE_AI_CONFIG', payload: { model: e.target.value } })}
                                            placeholder="gpt-4o"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="temperature" className="block text-sm font-medium text-text-secondary mb-1">Temperature (0.0 - 1.0)</label>
                                        <Input
                                            id="temperature"
                                            type="number"
                                            step="0.1"
                                            min="0"
                                            max="1"
                                            value={aiModelConfig.temperature}
                                            onChange={(e) => dispatch({ type: 'UPDATE_AI_CONFIG', payload: { temperature: parseFloat(e.target.value) } })}
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="maxTokens" className="block text-sm font-medium text-text-secondary mb-1">Max Tokens</label>
                                        <Input
                                            id="maxTokens"
                                            type="number"
                                            step="100"
                                            min="10"
                                            max="8192"
                                            value={aiModelConfig.maxTokens}
                                            onChange={(e) => dispatch({ type: 'UPDATE_AI_CONFIG', payload: { maxTokens: parseInt(e.target.value, 10) } })}
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="responseFormat" className="block text-sm font-medium text-text-secondary mb-1">Response Format</label>
                                        <Select
                                            id="responseFormat"
                                            value={aiModelConfig.responseFormat}
                                            onChange={(e) => dispatch({ type: 'UPDATE_AI_CONFIG', payload: { responseFormat: e.target.value as AIModeConfig['responseFormat'] } })}
                                        >
                                            <option value="markdown">Markdown</option>
                                            <option value="json">JSON</option>
                                        </Select>
                                    </div>
                                    <div>
                                        <label htmlFor="systemPrompt" className="block text-sm font-medium text-text-secondary mb-1">System Prompt</label>
                                        <textarea
                                            id="systemPrompt"
                                            value={aiModelConfig.systemPrompt}
                                            onChange={(e) => dispatch({ type: 'UPDATE_AI_CONFIG', payload: { systemPrompt: e.target.value } })}
                                            className="w-full p-2 bg-surface-alt border border-border rounded-md resize-y font-mono text-sm h-40"
                                            placeholder="System instructions for the AI..."
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="userPromptTemplate" className="block text-sm font-medium text-text-secondary mb-1">User Prompt Template</label>
                                        <textarea
                                            id="userPromptTemplate"
                                            value={aiModelConfig.userPromptTemplate}
                                            onChange={(e) => dispatch({ type: 'UPDATE_AI_CONFIG', payload: { userPromptTemplate: e.target.value } })}
                                            className="w-full p-2 bg-surface-alt border border-border rounded-md resize-y font-mono text-sm h-40"
                                            placeholder="Template for user input to the AI..."
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="bg-surface p-6 rounded-lg shadow-md border border-border">
                                <h2 className="text-xl font-semibold mb-4 text-text-primary">Configuration Management</h2>
                                <div className="space-y-4">
                                    <div>
                                        <label htmlFor="currentConfig" className="block text-sm font-medium text-text-secondary mb-1">Current Configuration (JSON)</label>
                                        <textarea
                                            id="currentConfig"
                                            value={settingsConfigJSON}
                                            readOnly
                                            className="w-full p-2 bg-surface-alt border border-border rounded-md resize-y font-mono text-xs h-60"
                                        />
                                    </div>
                                    <Button onClick={handleCopyConfig} className="w-full flex items-center justify-center">
                                        {configCopySuccess ? 'Copied!' : <ClipboardCopyIcon className="w-4 h-4 mr-1" />}
                                        {configCopySuccess ? '' : 'Copy Configuration JSON'}
                                    </Button>
                                    <div>
                                        <label htmlFor="loadConfigInput" className="block text-sm font-medium text-text-secondary mb-1">Load Configuration from JSON</label>
                                        <textarea
                                            id="loadConfigInput"
                                            onBlur={(e) => handleLoadConfig(e.target.value)}
                                            className="w-full p-2 bg-surface-alt border border-border rounded-md resize-y font-mono text-xs h-40"
                                            placeholder="Paste configuration JSON here to load..."
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'history' && (
                    <div className="flex-grow overflow-y-auto pr-2 custom-scrollbar space-y-4">
                        <h2 className="text-2xl font-bold text-text-primary mb-4">Generation History</h2>
                        {history.length === 0 ? (
                            <p className="text-text-secondary text-center py-8">No history entries yet. Generate a changelog to save it here!</p>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {history.map(renderHistoryEntry)}
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'parsedLog' && (
                    <div className="flex-grow flex flex-col min-h-0 overflow-hidden bg-surface p-4 rounded-lg shadow-md border border-border">
                        <h2 className="text-xl font-semibold mb-4 text-text-primary">Parsed Git Commits</h2>
                        <div className="flex flex-wrap items-center gap-4 mb-4">
                            <Input
                                type="text"
                                placeholder="Filter by type"
                                value={uiState.commitViewerFilterType}
                                onChange={(e) => dispatch({ type: 'SET_UI_STATE', payload: { commitViewerFilterType: e.target.value, commitViewerPage: 1 } })}
                                className="w-full sm:w-auto"
                                prefix={<FilterIcon className="w-4 h-4 text-text-tertiary" />}
                            />
                            <Input
                                type="text"
                                placeholder="Filter by author"
                                value={uiState.commitViewerFilterAuthor}
                                onChange={(e) => dispatch({ type: 'SET_UI_STATE', payload: { commitViewerFilterAuthor: e.target.value, commitViewerPage: 1 } })}
                                className="w-full sm:w-auto"
                                prefix={<SearchIcon className="w-4 h-4 text-text-tertiary" />}
                            />
                            <Input
                                type="text"
                                placeholder="Filter by message"
                                value={uiState.commitViewerFilterMessage}
                                onChange={(e) => dispatch({ type: 'SET_UI_STATE', payload: { commitViewerFilterMessage: e.target.value, commitViewerPage: 1 } })}
                                className="w-full sm:w-auto flex-grow"
                                prefix={<SearchIcon className="w-4 h-4 text-text-tertiary" />}
                            />
                            <Button onClick={() => dispatch({ type: 'SELECT_ALL_COMMITS', payload: true })} size="sm" variant="secondary">Select All</Button>
                            <Button onClick={() => dispatch({ type: 'SELECT_ALL_COMMITS', payload: false })} size="sm" variant="secondary">Deselect All</Button>
                        </div>
                        <div className="overflow-x-auto flex-grow custom-scrollbar">
                            {parsedCommits.length === 0 ? (
                                <p className="text-text-secondary text-center py-8">No commits parsed yet. Paste your git log into the generator tab.</p>
                            ) : (
                                <table className="min-w-full divide-y divide-border table-auto">
                                    <thead>
                                        <tr>
                                            <th className="px-2 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider w-8">
                                                <Checkbox
                                                    checked={selectedCommitIds.size === parsedCommits.length && parsedCommits.length > 0}
                                                    onChange={(val) => dispatch({ type: 'SELECT_ALL_COMMITS', payload: val })}
                                                />
                                            </th>
                                            <th onClick={() => handleSortChange('hash')} className="cursor-pointer px-2 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                                Hash{sortIndicator('hash')}
                                            </th>
                                            <th onClick={() => handleSortChange('author')} className="cursor-pointer px-2 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                                Author{sortIndicator('author')}
                                            </th>
                                            <th onClick={() => handleSortChange('date')} className="cursor-pointer px-2 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                                Date{sortIndicator('date')}
                                            </th>
                                            <th onClick={() => handleSortChange('type')} className="cursor-pointer px-2 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                                Type{sortIndicator('type')}
                                            </th>
                                            <th onClick={() => handleSortChange('subject')} className="cursor-pointer px-2 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                                Subject{sortIndicator('subject')}
                                            </th>
                                            <th className="px-2 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                                Issues
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="bg-surface-alt divide-y divide-border">
                                        {paginatedCommits.length > 0 ? (
                                            paginatedCommits.map(renderCommitViewerTableRow)
                                        ) : (
                                            <tr>
                                                <td colSpan={7} className="p-4 text-center text-text-secondary">No commits match current filters.</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            )}
                        </div>
                        <div className="flex justify-between items-center mt-4">
                            <div className="flex items-center gap-2 text-sm text-text-secondary">
                                Rows per page:
                                <Select
                                    value={uiState.commitViewerPageSize}
                                    onChange={(e) => dispatch({ type: 'SET_UI_STATE', payload: { commitViewerPageSize: parseInt(e.target.value, 10), commitViewerPage: 1 } })}
                                    className="w-16"
                                >
                                    <option value={10}>10</option>
                                    <option value={25}>25</option>
                                    <option value={50}>50</option>
                                    <option value={100}>100</option>
                                </Select>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    onClick={() => dispatch({ type: 'SET_UI_STATE', payload: { commitViewerPage: Math.max(1, uiState.commitViewerPage - 1) } })}
                                    disabled={uiState.commitViewerPage === 1}
                                    variant="secondary"
                                    size="sm"
                                >
                                    Previous
                                </Button>
                                <span className="text-sm text-text-primary">
                                    Page {uiState.commitViewerPage} of {totalCommitPages === 0 ? 1 : totalCommitPages}
                                </span>
                                <Button
                                    onClick={() => dispatch({ type: 'SET_UI_STATE', payload: { commitViewerPage: Math.min(totalCommitPages, uiState.commitViewerPage + 1) } })}
                                    disabled={uiState.commitViewerPage === totalCommitPages || totalCommitPages === 0}
                                    variant="secondary"
                                    size="sm"
                                >
                                    Next
                                </Button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <div className="flex-shrink-0 mt-6 pt-4 border-t border-border flex justify-center">
                {activeTab === 'generator' && (
                    <Button
                        onClick={handleGenerate}
                        disabled={isLoading || validationErrors.length > 0}
                        className={`w-full max-w-md mx-auto flex items-center justify-center px-6 py-3 transition-all duration-200 ${validationErrors.length > 0 ? 'bg-red-600 hover:bg-red-700 disabled:bg-red-400' : ''}`}
                    >
                        {isLoading ? <LoadingSpinner /> : 'Generate Changelog'}
                        {validationErrors.length > 0 && (
                            <Tooltip content="Please fix configuration errors before generating.">
                                <AlertCircleIcon className="w-5 h-5 ml-2" />
                            </Tooltip>
                        )}
                    </Button>
                )}
            </div>
        </div>
    );
};

const InfoIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="12" y1="16" x2="12" y2="12"></line>
        <line x1="12" y1="8" x2="12.01" y2="8"></line>
    </svg>
);