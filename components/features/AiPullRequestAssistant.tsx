import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import * as Diff from 'diff';
import { generatePrSummaryStructured, generateTechnicalSpecFromDiff, downloadFile } from '../../services/index.ts';
import { createDocument, insertText } from '../../services/workspaceService.ts';
import type { StructuredPrSummary } from '../../types.ts';
import { AiPullRequestAssistantIcon, DocumentIcon } from '../icons.tsx';
import { LoadingSpinner } from '../shared/index.tsx';
import { useNotification } from '../../contexts/NotificationContext.tsx';
import { useGlobalState } from '../../contexts/GlobalStateContext.tsx';
import { FaBug, FaLightbulb, FaCog, FaCodeBranch, FaFileCode, FaSearch, FaChevronLeft, FaChevronRight, FaRegClipboard, FaCheckCircle, FaExclamationTriangle, FaInfoCircle, FaTimesCircle, FaBolt, FaMagic, FaCogs, FaHistory, FaFilter, FaSort, FaDownload, FaEdit, FaTrashAlt, FaPlus, FaSave, FaSyncAlt } from 'react-icons/fa';
import { LuListTree } from 'react-icons/lu';

const exampleBefore = `function Greeter(props) {
  return <h1>Hello, {props.name}!</h1>;
}

const add = (a, b) => a + b;

class Calculator {
  constructor() {
    this.value = 0;
  }
  add(num) {
    this.value += num;
    return this;
  }
  subtract(num) {
    this.value -= num;
    return this;
  }
  getValue() {
    return this.value;
  }
}

function processData(data) {
  let result = [];
  for (let i = 0; i < data.length; i++) {
    if (data[i] > 0) {
      result.push(data[i] * 2);
    }
  }
  return result;
}

const logMessage = (msg) => {
  console.log(msg);
};`;
const exampleAfter = `function Greeter({ name, enthusiasmLevel = 1 }) {
  const punctuation = '!'.repeat(enthusiasmLevel);
  return <h1>Hello, {name}{punctuation}</h1>;
}

const add = (a: number, b: number): number => a + b; // Added type annotations

class EnhancedCalculator { // Renamed class
  #history: number[]; // Private field for history
  constructor() {
    this.value = 0;
    this.#history = [];
  }
  add(num: number) { // Added type annotations
    this.value += num;
    this.#history.push(this.value);
    return this;
  }
  subtract(num: number) { // Added type annotations
    this.value -= num;
    this.#history.push(this.value);
    return this;
  }
  multiply(num: number) { // New method
    this.value *= num;
    this.#history.push(this.value);
    return this;
  }
  getHistory(): number[] {
    return [...this.#history];
  }
  getValue(): number {
    return this.value;
  }
}

function processAndFilterData(data: number[], threshold: number = 0): number[] { // Renamed function, added threshold
  let result: number[] = [];
  for (const item of data) { // Changed to for...of
    if (item > threshold) { // Used threshold
      result.push(item * 2);
    }
  }
  return result.filter(item => item % 2 === 0); // Added filter
}

const logAndTraceMessage = (msg: string, level: 'info' | 'warn' | 'error' = 'info') => { // Added level
  if (level === 'error') {
    console.error(msg);
  } else if (level === 'warn') {
    console.warn(msg);
  } else {
    console.info(msg);
  }
  // Simulate tracing call
  // traceService.log(msg, level);
};

const newFeatureToggle = true; // A new feature toggle

interface UserProfile {
  id: string;
  name: string;
  email: string;
}

const fetchUserProfile = async (userId: string): Promise<UserProfile> => {
  // Simulate API call
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({ id: userId, name: `User ${userId}`, email: `${userId}@example.com` });
    }, 500);
  });
};`;

interface CodeAnalysisResult {
    id: string;
    type: 'security' | 'performance' | 'style' | 'complexity' | 'documentation';
    severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
    message: string;
    filePath: string;
    lineNumber: number;
    columnNumber: number;
    suggestion?: string;
}

interface RefactoringSuggestion {
    id: string;
    type: 'refactor' | 'optimize' | 'test' | 'doc';
    title: string;
    description: string;
    codeSnippet?: string;
    diffSnippet?: string;
    status: 'pending' | 'applied' | 'dismissed';
}

interface ActivityLogEntry {
    timestamp: number;
    action: string;
    details?: string;
    type: 'info' | 'success' | 'warning' | 'error';
}

export const AiPullRequestAssistant: React.FC = () => {
    const [beforeCode, setBeforeCode] = useState<string>(exampleBefore);
    const [afterCode, setAfterCode] = useState<string>(exampleAfter);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isExporting, setIsExporting] = useState<boolean>(false);
    const [error, setError] = useState<string>('');
    const [summary, setSummary] = useState<StructuredPrSummary | null>(null);

    const [activeTab, setActiveTab] = useState<'summary' | 'diff' | 'analysis' | 'refactor' | 'settings' | 'activity'>('summary');

    const [diffMode, setDiffMode] = useState<'unified' | 'split' | 'word'>('split');
    const [showLineNumbers, setShowLineNumbers] = useState<boolean>(true);
    const [contextLines, setContextLines] = useState<number>(3);
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [currentSearchResultIndex, setCurrentSearchResultIndex] = useState<number>(0);
    const diffContainerRef = useRef<HTMLDivElement>(null);

    const [analysisResults, setAnalysisResults] = useState<CodeAnalysisResult[]>([]);
    const [analysisLoading, setAnalysisLoading] = useState<boolean>(false);
    const [analysisFilters, setAnalysisFilters] = useState({
        severity: ['critical', 'high', 'medium', 'low', 'info'],
        type: ['security', 'performance', 'style', 'complexity', 'documentation']
    });
    const [analysisSortBy, setAnalysisSortBy] = useState<'severity' | 'line' | 'type'>('severity');
    const [analysisSortOrder, setAnalysisSortOrder] = useState<'asc' | 'desc'>('desc');

    const [refactoringSuggestions, setRefactoringSuggestions] = useState<RefactoringSuggestion[]>([]);
    const [refactoringLoading, setRefactoringLoading] = useState<boolean>(false);
    const [refactoringFilters, setRefactoringFilters] = useState({
        type: ['refactor', 'optimize', 'test', 'doc'],
        status: ['pending', 'applied', 'dismissed']
    });

    const [settings, setSettings] = useState({
        aiModel: 'GPT-4o',
        temperature: 0.7,
        maxTokens: 2048,
        analysisDepth: 'full',
        autoGenerateOnDiffChange: false,
        theme: 'dark'
    });

    const [activityLog, setActivityLog] = useState<ActivityLogEntry[]>([]);
    const activityLogRef = useRef<HTMLDivElement>(null);

    const { addNotification } = useNotification();
    const { state } = useGlobalState();
    const { user } = state;

    const currentDiff = useMemo(() => Diff.createPatch('component.tsx', beforeCode, afterCode, 'Before Code', 'After Code'), [beforeCode, afterCode]);
    const diffLines = useMemo(() => {
        const lines = currentDiff.split('\n');
        const headerLines = lines.filter(line => line.startsWith('---') || line.startsWith('+++') || line.startsWith('index') || line.startsWith('diff'));
        return lines.slice(headerLines.length);
    }, [currentDiff]);

    const addLogEntry = useCallback((action: string, details?: string, type: 'info' | 'success' | 'warning' | 'error' = 'info') => {
        setActivityLog(prev => [...prev, { timestamp: Date.now(), action, details, type }]);
    }, []);

    useEffect(() => {
        if (activityLogRef.current) {
            activityLogRef.current.scrollTop = activityLogRef.current.scrollHeight;
        }
    }, [activityLog]);

    const handleGenerateSummary = useCallback(async () => {
        if (!beforeCode.trim() && !afterCode.trim()) {
            setError('Please provide code to generate a summary.');
            addLogEntry('Attempted to generate summary', 'No code provided', 'warning');
            return;
        }
        setIsLoading(true);
        setError('');
        setSummary(null);
        addLogEntry('Generating PR summary', 'AI model is processing diff', 'info');
        try {
            const result: StructuredPrSummary = await generatePrSummaryStructured(currentDiff);
            setSummary(result);
            addLogEntry('PR summary generated', 'Successfully obtained summary from AI', 'success');
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
            setError(`Failed to generate summary: ${errorMessage}`);
            addLogEntry('Failed to generate summary', errorMessage, 'error');
        } finally {
            setIsLoading(false);
        }
    }, [currentDiff, beforeCode, afterCode, addLogEntry]);

    const handleExportToDocs = async () => {
        if (!summary || !user) {
            addNotification('Please generate a summary first and ensure you are signed in.', 'error');
            addLogEntry('Attempted to export to Docs', 'Summary not available or user not signed in', 'warning');
            return;
        }
        setIsExporting(true);
        addLogEntry('Exporting to Google Docs', `Creating document: Tech Spec: ${summary.title}`, 'info');
        try {
            const specContent = await generateTechnicalSpecFromDiff(currentDiff, summary);
            const doc = await createDocument(`Tech Spec: ${summary.title}`);
            await insertText(doc.documentId, specContent);
            addNotification('Successfully exported to Google Docs!', 'success');
            window.open(doc.webViewLink, '_blank');
            addLogEntry('Exported to Google Docs', `Document created: ${doc.webViewLink}`, 'success');
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
            addNotification(`Failed to export: ${errorMessage}`, 'error');
            addLogEntry('Failed to export to Google Docs', errorMessage, 'error');
        } finally {
            setIsExporting(false);
        }
    };

    const generateMockAnalysisResults = useCallback((diff: string): CodeAnalysisResult[] => {
        const results: CodeAnalysisResult[] = [];
        let line = 1;
        const addedLines = diff.split('\n').filter(l => l.startsWith('+')).map(l => l.substring(1));
        const removedLines = diff.split('\n').filter(l => l.startsWith('-')).map(l => l.substring(1));

        if (addedLines.some(l => l.includes('console.log'))) {
            results.push({ id: `sec-${Date.now()}-1`, type: 'security', severity: 'low', message: 'Potential sensitive data logged to console.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Remove or use a secure logger.' });
        }
        if (addedLines.some(l => l.includes('setTimeout') && l.includes('0'))) {
            results.push({ id: `perf-${Date.now()}-1`, type: 'performance', severity: 'info', message: 'setTimeout with 0ms can cause unexpected behavior in React.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Consider using requestAnimationFrame or React\'s own lifecycle methods.' });
        }
        if (addedLines.some(l => l.includes('any'))) {
            results.push({ id: `style-${Date.now()}-1`, type: 'style', severity: 'medium', message: 'Use of `any` type detected. Prefer specific types.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Replace `any` with a more specific type.' });
        }
        if (addedLines.some(l => l.includes('for (let i = 0; i <'))) {
            results.push({ id: `complexity-${Date.now()}-1`, type: 'complexity', severity: 'low', message: 'Traditional for loop detected. Consider `forEach` or `map` for readability.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Refactor to use array methods.' });
        }
        if (addedLines.some(l => l.includes('function Greeter') && !l.includes('/**'))) {
            results.push({ id: `documentation-${Date.now()}-1`, type: 'documentation', severity: 'low', message: 'Function `Greeter` is missing JSDoc comments.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Add comprehensive JSDoc for better understanding.' });
        }
        if (removedLines.some(l => l.includes('Greeter'))) {
             results.push({ id: `refactor-${Date.now()}-1`, type: 'complexity', severity: 'info', message: 'Removed Greeter component, potential unused code warning if not completely removed.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Ensure no residual references to Greeter exist.' });
        }
         results.push({ id: `perf-${Date.now()}-2`, type: 'performance', severity: 'info', message: 'Consider memoizing expensive computations in functional components.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Use React.useMemo for performance optimization.' });
         results.push({ id: `sec-${Date.now()}-2`, type: 'security', severity: 'high', message: 'Avoid directly setting innerHTML from untrusted sources.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Sanitize input or use a safer alternative.' });
         results.push({ id: `style-${Date.now()}-2`, type: 'style', severity: 'medium', message: 'Mixed quotes detected. Use consistent single or double quotes.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Configure ESLint to enforce consistent quotes.' });
         results.push({ id: `complexity-${Date.now()}-2`, type: 'complexity', severity: 'medium', message: 'Function `processAndFilterData` has moderate cyclomatic complexity.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Break down into smaller, more focused functions.' });
         results.push({ id: `documentation-${Date.now()}-2`, type: 'documentation', severity: 'info', message: 'Interface `UserProfile` could benefit from more detailed descriptions.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Add comments explaining purpose and properties.' });
         results.push({ id: `sec-${Date.now()}-3`, type: 'security', severity: 'critical', message: 'Direct use of environment variables without proper sanitization/validation.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Validate and sanitize all environment variables.' });
         results.push({ id: `perf-${Date.now()}-3`, type: 'performance', severity: 'high', message: 'Large array manipulations without chunking can lead to UI freezes.', filePath: 'component.tsx', lineNumber: line++, columnNumber: 0, suggestion: 'Implement array chunking or web workers for large datasets.' });

        return results;
    }, []);

    const handleRunCodeAnalysis = useCallback(async () => {
        setAnalysisLoading(true);
        setAnalysisResults([]);
        setError('');
        addLogEntry('Running code analysis', `Depth: ${settings.analysisDepth}`, 'info');
        try {
            await new Promise(resolve => setTimeout(resolve, 1500));
            const results = generateMockAnalysisResults(currentDiff);
            setAnalysisResults(results);
            addLogEntry('Code analysis complete', `${results.length} issues found.`, 'success');
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Failed to run analysis.';
            setError(errorMessage);
            addLogEntry('Code analysis failed', errorMessage, 'error');
        } finally {
            setAnalysisLoading(false);
        }
    }, [currentDiff, settings.analysisDepth, generateMockAnalysisResults, addLogEntry]);

    const filteredAndSortedAnalysisResults = useMemo(() => {
        let filtered = analysisResults.filter(result =>
            analysisFilters.severity.includes(result.severity) &&
            analysisFilters.type.includes(result.type)
        );

        if (analysisSortBy === 'severity') {
            const severityOrder = ['critical', 'high', 'medium', 'low', 'info'];
            filtered.sort((a, b) => {
                const aSeverity = severityOrder.indexOf(a.severity);
                const bSeverity = severityOrder.indexOf(b.severity);
                return analysisSortOrder === 'asc' ? aSeverity - bSeverity : bSeverity - aSeverity;
            });
        } else if (analysisSortBy === 'line') {
            filtered.sort((a, b) => analysisSortOrder === 'asc' ? a.lineNumber - b.lineNumber : b.lineNumber - a.lineNumber);
        } else if (analysisSortBy === 'type') {
            filtered.sort((a, b) => analysisSortOrder === 'asc' ? a.type.localeCompare(b.type) : b.type.localeCompare(a.type));
        }

        return filtered;
    }, [analysisResults, analysisFilters, analysisSortBy, analysisSortOrder]);

    const generateMockRefactoringSuggestions = useCallback((diff: string): RefactoringSuggestion[] => {
        const suggestions: RefactoringSuggestion[] = [];
        const lines = diff.split('\n');
        const hasAddedTypescript = lines.some(line => line.includes(': number') || line.includes(': string') || line.includes('interface '));
        const hasArrowFunction = lines.some(line => line.includes('=>'));
        const hasClass = lines.some(line => line.includes('class '));

        if (hasAddedTypescript) {
            suggestions.push({
                id: `ref-${Date.now()}-1`,
                type: 'refactor',
                title: 'Adopt Consistent TypeScript Practices',
                description: 'Ensure type annotations are consistent across the codebase and leverage advanced TypeScript features like utility types.',
                codeSnippet: `type Optional<T> = { [P in keyof T]?: T[P] };`,
                diffSnippet: `+ interface UserProfile { id: string; name: string; email: string; }\n- // old profile structure`,
                status: 'pending'
            });
        }
        if (hasArrowFunction) {
            suggestions.push({
                id: `opt-${Date.now()}-1`,
                type: 'optimize',
                title: 'Memoize Pure Functional Components',
                description: 'Wrap pure functional components with React.memo to prevent unnecessary re-renders when props are unchanged.',
                codeSnippet: `const MyComponent = React.memo(({ prop1, prop2 }) => { /* ... */ });`,
                diffSnippet: `+ export const MyComponent = React.memo(({ data }) => {\n- export const MyComponent = ({ data }) => {`,
                status: 'pending'
            });
        }
        if (hasClass) {
            suggestions.push({
                id: `doc-${Date.now()}-1`,
                type: 'doc',
                title: 'Generate JSDoc for Class Methods',
                description: 'Provide detailed JSDoc comments for all public methods in classes to improve code discoverability and maintainability.',
                codeSnippet: `/**\n * Adds a number to the current value.\n * @param num The number to add.\n * @returns The Calculator instance for chaining.\n */`,
                diffSnippet: `+ /** Adds a number */\n  add(num: number) {`,
                status: 'pending'
            });
            suggestions.push({
                id: `test-${Date.now()}-1`,
                type: 'test',
                title: 'Add Unit Tests for new Class Methods',
                description: 'New methods like `multiply` in `EnhancedCalculator` should have corresponding unit tests to ensure correctness and prevent regressions.',
                codeSnippet: `test('EnhancedCalculator multiply method', () => {\n  const calc = new EnhancedCalculator();\n  expect(calc.add(2).multiply(3).getValue()).toBe(6);\n});`,
                diffSnippet: `+ expect(calc.multiply(3).getValue()).toBe(6);`,
                status: 'pending'
            });
        }
        suggestions.push({
            id: `ref-${Date.now()}-2`,
            type: 'refactor',
            title: 'Extract constants to improve readability',
            description: 'Magic numbers or repeated string literals should be extracted into named constants.',
            codeSnippet: `const DEFAULT_LEVEL = 'info';\nconst ERROR_LEVEL = 'error';`,
            diffSnippet: `+ const DEFAULT_LEVEL = 'info';\n- 'info'`,
            status: 'pending'
        });
        suggestions.push({
            id: `opt-${Date.now()}-2`,
            type: 'optimize',
            title: 'Use optional chaining for safer property access',
            description: 'Refactor conditional property access using optional chaining (`?.`) to reduce boilerplate and improve safety.',
            codeSnippet: `user?.profile?.address;`,
            diffSnippet: `+ user?.profile?.address;\n- user && user.profile && user.profile.address;`,
            status: 'pending'
        });
        suggestions.push({
            id: `test-${Date.now()}-2`,
            type: 'test',
            title: 'Cover all branches in `logAndTraceMessage`',
            description: 'Ensure tests cover all `level` branches (`info`, `warn`, `error`) in `logAndTraceMessage`.',
            codeSnippet: `test('logAndTraceMessage handles warn level', () => { /* ... */ });`,
            diffSnippet: `+ console.warn(msg);`,
            status: 'pending'
        });
        return suggestions;
    }, []);

    const handleGenerateRefactoringSuggestions = useCallback(async () => {
        setRefactoringLoading(true);
        setRefactoringSuggestions([]);
        setError('');
        addLogEntry('Generating refactoring suggestions', 'AI model is analyzing code patterns', 'info');
        try {
            await new Promise(resolve => setTimeout(resolve, 2000));
            const results = generateMockRefactoringSuggestions(currentDiff);
            setRefactoringSuggestions(results);
            addLogEntry('Refactoring suggestions generated', `${results.length} suggestions found.`, 'success');
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Failed to generate refactoring suggestions.';
            setError(errorMessage);
            addLogEntry('Refactoring suggestions failed', errorMessage, 'error');
        } finally {
            setRefactoringLoading(false);
        }
    }, [currentDiff, generateMockRefactoringSuggestions, addLogEntry]);

    const handleApplySuggestion = useCallback((id: string) => {
        setRefactoringSuggestions(prev => prev.map(s => s.id === id ? { ...s, status: 'applied' } : s));
        addNotification('Suggestion applied (mock)!', 'success');
        addLogEntry('Suggestion applied', `Suggestion ID: ${id}`, 'info');
    }, [addNotification, addLogEntry]);

    const handleDismissSuggestion = useCallback((id: string) => {
        setRefactoringSuggestions(prev => prev.map(s => s.id === id ? { ...s, status: 'dismissed' } : s));
        addLogEntry('Suggestion dismissed', `Suggestion ID: ${id}`, 'info');
    }, [addLogEntry]);

    const handleSettingsChange = useCallback((key: string, value: any) => {
        setSettings(prev => ({ ...prev, [key]: value }));
        addLogEntry('Settings updated', `${key}: ${value}`, 'info');
    }, [addLogEntry]);

    const handleSearchDiff = useCallback(() => {
        if (!searchQuery.trim()) {
            setSearchResults([]);
            setCurrentSearchResultIndex(0);
            return;
        }

        const queryLower = searchQuery.toLowerCase();
        const results = [];
        diffLines.forEach((line, index) => {
            if (line.toLowerCase().includes(queryLower)) {
                results.push({ lineIndex: index, text: line });
            }
        });
        setSearchResults(results);
        setCurrentSearchResultIndex(results.length > 0 ? 0 : -1);
        if (results.length === 0) {
            addNotification('No matches found.', 'info');
            addLogEntry('Diff search', `No matches found for "${searchQuery}"`, 'info');
        } else {
            addNotification(`${results.length} matches found.`, 'info');
            addLogEntry('Diff search', `${results.length} matches found for "${searchQuery}"`, 'info');
        }
    }, [diffLines, searchQuery, addNotification, addLogEntry]);

    useEffect(() => {
        if (searchResults.length > 0 && currentSearchResultIndex !== -1 && diffContainerRef.current) {
            const result = searchResults[currentSearchResultIndex];
            const targetLineElement = diffContainerRef.current.querySelector(`[data-line-index="${result.lineIndex}"]`);
            targetLineElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [searchResults, currentSearchResultIndex]);

    const navigateSearchResults = useCallback((direction: 'next' | 'prev') => {
        if (searchResults.length === 0) return;

        let newIndex = currentSearchResultIndex;
        if (direction === 'next') {
            newIndex = (currentSearchResultIndex + 1) % searchResults.length;
        } else {
            newIndex = (currentSearchResultIndex - 1 + searchResults.length) % searchResults.length;
        }
        setCurrentSearchResultIndex(newIndex);
    }, [searchResults, currentSearchResultIndex]);

    const renderDiffLine = useCallback((line: string, index: number, isSearchResult: boolean) => {
        let type = '';
        let content = line;
        let originalLineNum = '';
        let newLineNum = '';

        if (line.startsWith('--- a/')) return null;
        if (line.startsWith('+++ b/')) return null;
        if (line.startsWith('index ')) return null;
        if (line.startsWith('diff --git')) return null;

        if (line.startsWith('+')) {
            type = 'added';
            content = line.substring(1);
        } else if (line.startsWith('-')) {
            type = 'removed';
            content = line.substring(1);
        } else if (line.startsWith('@@')) {
            type = 'hunk-header';
            content = line;
        } else {
            type = 'unchanged';
            content = line;
        }

        const highlightSearch = (text: string) => {
            if (!searchQuery.trim()) return text;
            const parts = text.split(new RegExp(`(${searchQuery})`, 'gi'));
            return (
                <span>
                    {parts.map((part, i) =>
                        part.toLowerCase() === searchQuery.toLowerCase() ? (
                            <span key={i} className="bg-yellow-500 text-black rounded px-0.5">{part}</span>
                        ) : (
                            part
                        )
                    )}
                </span>
            );
        };

        const getLineNumberClass = (isBefore: boolean, currentLineContent: string) => {
            if (showLineNumbers) {
                if (isBefore && currentLineContent.startsWith('-')) return 'w-10 pr-2 text-right text-red-400';
                if (!isBefore && currentLineContent.startsWith('+')) return 'w-10 pr-2 text-right text-green-400';
                return 'w-10 pr-2 text-right text-text-tertiary';
            }
            return 'hidden';
        };

        if (diffMode === 'split') {
            if (type === 'hunk-header') {
                return (
                    <div key={index} data-line-index={index} className="flex bg-surface-darkest text-text-secondary font-mono text-xs py-1">
                        <div className="w-1/2 px-2 border-r border-border-dark flex-shrink-0">{highlightSearch(content)}</div>
                        <div className="w-1/2 px-2 flex-shrink-0">{highlightSearch(content)}</div>
                    </div>
                );
            }

            const isCurrentMatch = isSearchResult && searchResults[currentSearchResultIndex]?.lineIndex === index;
            const lineClass = `flex font-mono text-sm py-0.5 ${type === 'added' ? 'bg-green-900/20' : type === 'removed' ? 'bg-red-900/20' : 'bg-surface'} ${isCurrentMatch ? 'border-l-4 border-yellow-500' : ''}`;

            const renderLinePart = (displayContent: string, isBeforeCol: boolean, isAddedOrRemoved: boolean) => (
                <div className={`flex items-center w-1/2 min-w-0 ${isBeforeCol ? 'border-r border-border-dark' : ''}`}>
                    <div className={getLineNumberClass(isBeforeCol, line)}>
                        {showLineNumbers ? (isAddedOrRemoved ? '' : '123') : ''}
                    </div>
                    <pre className={`flex-grow px-2 whitespace-pre-wrap overflow-x-auto ${type === 'removed' && isBeforeCol ? 'text-red-300' : type === 'added' && !isBeforeCol ? 'text-green-300' : 'text-text-primary'}`}>
                        {highlightSearch(displayContent)}
                    </pre>
                </div>
            );

            return (
                <div key={index} data-line-index={index} className={lineClass}>
                    {renderLinePart(content, true, type === 'added')}
                    {renderLinePart(content, false, type === 'removed')}
                </div>
            );

        } else if (diffMode === 'unified' || diffMode === 'word') {
            const isCurrentMatch = isSearchResult && searchResults[currentSearchResultIndex]?.lineIndex === index;
            let lineClass = `flex font-mono text-sm py-0.5 ${isCurrentMatch ? 'border-l-4 border-yellow-500' : ''}`;
            let symbol = '';
            let textColor = 'text-text-primary';

            if (type === 'added') {
                lineClass += ' bg-green-900/20';
                symbol = '+';
                textColor = 'text-green-300';
            } else if (type === 'removed') {
                lineClass += ' bg-red-900/20';
                symbol = '-';
                textColor = 'text-red-300';
            } else if (type === 'hunk-header') {
                lineClass += ' bg-surface-darkest text-text-secondary';
                symbol = '';
                textColor = 'text-text-secondary';
            } else {
                lineClass += ' bg-surface';
                symbol = ' ';
            }

            return (
                <div key={index} data-line-index={index} className={lineClass}>
                    <div className="w-4 pr-2 text-right text-text-tertiary flex-shrink-0">{symbol}</div>
                    {showLineNumbers && <div className="w-10 pr-2 text-right text-text-tertiary flex-shrink-0">123</div>}
                    <pre className={`flex-grow px-2 whitespace-pre-wrap overflow-x-auto ${textColor}`}>
                        {highlightSearch(content)}
                    </pre>
                </div>
            );
        }
        return null;
    }, [diffMode, showLineNumbers, searchQuery, searchResults, currentSearchResultIndex]);

    const getSeverityIcon = useCallback((severity: CodeAnalysisResult['severity']) => {
        switch (severity) {
            case 'critical': return <FaTimesCircle className="text-red-600" />;
            case 'high': return <FaExclamationTriangle className="text-orange-500" />;
            case 'medium': return <FaExclamationTriangle className="text-yellow-500" />;
            case 'low': return <FaInfoCircle className="text-blue-400" />;
            case 'info': return <FaInfoCircle className="text-gray-400" />;
            default: return null;
        }
    }, []);

    const getRefactoringTypeIcon = useCallback((type: RefactoringSuggestion['type']) => {
        switch (type) {
            case 'refactor': return <FaMagic className="text-purple-400" />;
            case 'optimize': return <FaBolt className="text-yellow-400" />;
            case 'test': return <FaCheckCircle className="text-green-400" />;
            case 'doc': return <FaRegClipboard className="text-blue-400" />;
            default: return null;
        }
    }, []);

    return (
        <div className="h-full flex flex-col p-4 sm:p-6 lg:p-8 text-text-primary bg-background-dark">
            <header className="mb-6 border-b border-border-dark pb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex items-center">
                    <AiPullRequestAssistantIcon className="w-8 h-8 text-indigo-500" />
                    <h1 className="text-3xl font-bold ml-3">AI Pull Request Assistant</h1>
                </div>
                <p className="text-text-secondary mt-1 sm:mt-0 text-sm">Generate PR summaries, analyze code, and get AI refactoring suggestions.</p>
            </header>

            <div className="mb-6 border-b border-border-dark">
                <nav className="-mb-px flex space-x-8" aria-label="Tabs">
                    <button
                        onClick={() => setActiveTab('summary')}
                        className={`whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm focus:outline-none ${
                            activeTab === 'summary'
                                ? 'border-indigo-500 text-indigo-400'
                                : 'border-transparent text-text-secondary hover:text-text-primary hover:border-border'
                        }`}
                    >
                        Summary & Export
                    </button>
                    <button
                        onClick={() => setActiveTab('diff')}
                        className={`whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm focus:outline-none ${
                            activeTab === 'diff'
                                ? 'border-indigo-500 text-indigo-400'
                                : 'border-transparent text-text-secondary hover:text-text-primary hover:border-border'
                        }`}
                    >
                        Advanced Diff Viewer
                    </button>
                    <button
                        onClick={() => setActiveTab('analysis')}
                        className={`whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm focus:outline-none ${
                            activeTab === 'analysis'
                                ? 'border-indigo-500 text-indigo-400'
                                : 'border-transparent text-text-secondary hover:text-text-primary hover:border-border'
                        }`}
                    >
                        Code Quality Analysis
                    </button>
                    <button
                        onClick={() => setActiveTab('refactor')}
                        className={`whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm focus:outline-none ${
                            activeTab === 'refactor'
                                ? 'border-indigo-500 text-indigo-400'
                                : 'border-transparent text-text-secondary hover:text-text-primary hover:border-border'
                        }`}
                    >
                        AI Refactoring
                    </button>
                    <button
                        onClick={() => setActiveTab('settings')}
                        className={`whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm focus:outline-none ${
                            activeTab === 'settings'
                                ? 'border-indigo-500 text-indigo-400'
                                : 'border-transparent text-text-secondary hover:text-text-primary hover:border-border'
                        }`}
                    >
                        Settings
                    </button>
                    <button
                        onClick={() => setActiveTab('activity')}
                        className={`whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm focus:outline-none ${
                            activeTab === 'activity'
                                ? 'border-indigo-500 text-indigo-400'
                                : 'border-transparent text-text-secondary hover:text-text-primary hover:border-border'
                        }`}
                    >
                        Activity Log
                    </button>
                </nav>
            </div>

            <div className="flex-grow grid grid-cols-1 lg:grid-cols-2 gap-6 min-h-0">
                {/* Left side: Code Inputs (always visible regardless of tab for easy access) */}
                <div className="flex flex-col gap-4 min-h-0">
                    <div className="flex flex-col flex-1 min-h-0">
                        <label htmlFor="before-code" className="text-sm font-medium text-text-secondary mb-2 flex items-center gap-2">
                            <FaFileCode className="text-blue-400" />Before Code
                        </label>
                        <textarea id="before-code" value={beforeCode} onChange={e => setBeforeCode(e.target.value)} className="flex-grow p-4 bg-surface border border-border rounded-md resize-none font-mono text-sm text-text-primary focus:ring-indigo-500 focus:border-indigo-500" spellCheck="false" />
                    </div>
                    <div className="flex flex-col flex-1 min-h-0">
                        <label htmlFor="after-code" className="text-sm font-medium text-text-secondary mb-2 flex items-center gap-2">
                            <FaCodeBranch className="text-green-400" />After Code
                        </label>
                        <textarea id="after-code" value={afterCode} onChange={e => setAfterCode(e.target.value)} className="flex-grow p-4 bg-surface border border-border rounded-md resize-none font-mono text-sm text-text-primary focus:ring-indigo-500 focus:border-indigo-500" spellCheck="false" />
                    </div>
                </div>

                {/* Right side: Tab-specific Content */}
                <div className="flex flex-col gap-4 min-h-0">
                    {activeTab === 'summary' && (
                        <div className="flex flex-col bg-surface border border-border p-4 rounded-lg flex-grow min-h-0 shadow-lg">
                            <h3 className="text-xl font-bold mb-4 text-text-primary flex items-center gap-2"><AiPullRequestAssistantIcon className="text-indigo-500" /> Generated Summary</h3>
                            <button onClick={handleGenerateSummary} disabled={isLoading} className="btn-primary w-full flex items-center justify-center px-6 py-3 mb-4 transition duration-200 ease-in-out">
                                {isLoading ? <LoadingSpinner /> : 'Generate Summary'}
                            </button>
                            {error && <p className="text-red-500 text-xs text-center mb-4">{error}</p>}
                            <div className="flex-grow overflow-y-auto pr-2 space-y-4">
                                {summary ? (
                                    <>
                                        <div className="flex flex-col">
                                            <label className="text-xs font-semibold text-text-secondary mb-1">Title</label>
                                            <input type="text" readOnly value={summary.title} className="w-full font-bold p-3 bg-background border border-border rounded text-lg text-text-primary focus:outline-none" />
                                        </div>
                                        <div className="flex flex-col">
                                            <label className="text-xs font-semibold text-text-secondary mb-1">Summary</label>
                                            <textarea readOnly value={summary.summary} className="w-full h-32 p-3 bg-background border border-border rounded resize-none text-text-primary focus:outline-none"/>
                                        </div>
                                        <div>
                                            <h4 className="font-semibold text-lg mb-2 flex items-center gap-2 text-text-primary"><LuListTree />Key Changes:</h4>
                                            <ul className="list-disc list-inside text-sm bg-background p-3 rounded border border-border space-y-1">
                                                {summary.changes.map((c, i) => <li key={i} className="text-text-primary">{c}</li>)}
                                            </ul>
                                        </div>
                                        {summary.impact && (
                                            <div>
                                                <h4 className="font-semibold text-lg mb-2 flex items-center gap-2 text-text-primary"><FaBolt />Potential Impact:</h4>
                                                <p className="text-sm bg-background p-3 rounded border border-border text-text-primary">{summary.impact}</p>
                                            </div>
                                        )}
                                        {summary.reviewFocus && (
                                            <div>
                                                <h4 className="font-semibold text-lg mb-2 flex items-center gap-2 text-text-primary"><FaSearch />Review Focus Areas:</h4>
                                                <ul className="list-disc list-inside text-sm bg-background p-3 rounded border border-border space-y-1">
                                                    {summary.reviewFocus.map((rf, i) => <li key={i} className="text-text-primary">{rf}</li>)}
                                                </ul>
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <div className="text-text-secondary h-full flex items-center justify-center p-4">
                                        {isLoading ? <LoadingSpinner /> : 'PR summary will appear here after generation.'}
                                    </div>
                                )}
                            </div>
                             {summary && user && (
                                <div className="mt-4 pt-4 border-t border-border-dark">
                                    <button onClick={handleExportToDocs} disabled={isExporting} className="w-full btn-primary bg-blue-600 hover:bg-blue-700 flex items-center justify-center gap-2 py-3 transition duration-200 ease-in-out">
                                        {isExporting ? <LoadingSpinner /> : <><DocumentIcon /> Export to Google Docs</>}
                                    </button>
                                </div>
                             )}
                        </div>
                    )}

                    {activeTab === 'diff' && (
                        <div className="flex flex-col bg-surface border border-border p-4 rounded-lg flex-grow min-h-0 shadow-lg">
                            <h3 className="text-xl font-bold mb-4 text-text-primary flex items-center gap-2"><FaCodeBranch className="text-blue-400" /> Advanced Diff Viewer</h3>
                            <div className="flex flex-wrap gap-2 mb-4 items-center">
                                <label className="text-sm text-text-secondary mr-2">View Mode:</label>
                                <select value={diffMode} onChange={e => setDiffMode(e.target.value as any)} className="select-primary">
                                    <option value="split">Split</option>
                                    <option value="unified">Unified</option>
                                    <option value="word">Word-level (Unified)</option>
                                </select>
                                <label className="flex items-center text-sm text-text-secondary gap-1 ml-4">
                                    <input type="checkbox" checked={showLineNumbers} onChange={e => setShowLineNumbers(e.target.checked)} className="checkbox-primary" />
                                    Show Line Numbers
                                </label>
                                <div className="ml-auto flex items-center gap-2">
                                    <input
                                        type="text"
                                        placeholder="Search diff..."
                                        value={searchQuery}
                                        onChange={e => setSearchQuery(e.target.value)}
                                        onKeyPress={e => e.key === 'Enter' && handleSearchDiff()}
                                        className="input-text text-sm w-40"
                                    />
                                    <button onClick={handleSearchDiff} className="btn-secondary px-3 py-2 flex items-center gap-1">
                                        <FaSearch /> Search
                                    </button>
                                    {searchResults.length > 0 && (
                                        <div className="flex items-center text-text-secondary text-sm">
                                            <span>{currentSearchResultIndex + 1} / {searchResults.length}</span>
                                            <button onClick={() => navigateSearchResults('prev')} className="ml-2 btn-icon p-1"><FaChevronLeft /></button>
                                            <button onClick={() => navigateSearchResults('next')} className="btn-icon p-1"><FaChevronRight /></button>
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div ref={diffContainerRef} className="flex-grow overflow-auto bg-background border border-border rounded-md text-text-primary text-sm shadow-inner">
                                {diffLines.length === 0 ? (
                                    <div className="text-text-secondary h-full flex items-center justify-center p-4">
                                        No diff to display. Provide code in the 'Before' and 'After' inputs.
                                    </div>
                                ) : (
                                    diffLines.map((line, index) => renderDiffLine(line, index, searchResults.some(r => r.lineIndex === index)))
                                )}
                            </div>
                        </div>
                    )}

                    {activeTab === 'analysis' && (
                        <div className="flex flex-col bg-surface border border-border p-4 rounded-lg flex-grow min-h-0 shadow-lg">
                            <h3 className="text-xl font-bold mb-4 text-text-primary flex items-center gap-2"><FaBug className="text-red-400" /> Code Quality Analysis</h3>
                            <button onClick={handleRunCodeAnalysis} disabled={analysisLoading} className="btn-primary w-full flex items-center justify-center px-6 py-3 mb-4 transition duration-200 ease-in-out">
                                {analysisLoading ? <LoadingSpinner /> : 'Run Code Analysis'}
                            </button>
                            {error && <p className="text-red-500 text-xs text-center mb-4">{error}</p>}

                            <div className="flex flex-wrap gap-4 mb-4 text-sm">
                                <div className="flex flex-col">
                                    <label className="text-text-secondary mb-1">Severity:</label>
                                    <div className="flex gap-2">
                                        {['critical', 'high', 'medium', 'low', 'info'].map(sev => (
                                            <label key={sev} className="flex items-center gap-1 text-text-primary">
                                                <input
                                                    type="checkbox"
                                                    checked={analysisFilters.severity.includes(sev as any)}
                                                    onChange={() => {
                                                        setAnalysisFilters(prev => ({
                                                            ...prev,
                                                            severity: prev.severity.includes(sev as any)
                                                                ? prev.severity.filter(s => s !== sev)
                                                                : [...prev.severity, sev as any]
                                                        }));
                                                    }}
                                                    className="checkbox-primary"
                                                />
                                                {sev.charAt(0).toUpperCase() + sev.slice(1)}
                                            </label>
                                        ))}
                                    </div>
                                </div>
                                <div className="flex flex-col ml-auto">
                                    <label className="text-text-secondary mb-1">Sort By:</label>
                                    <select
                                        value={analysisSortBy}
                                        onChange={e => setAnalysisSortBy(e.target.value as any)}
                                        className="select-primary"
                                    >
                                        <option value="severity">Severity</option>
                                        <option value="line">Line Number</option>
                                        <option value="type">Type</option>
                                    </select>
                                </div>
                                <div className="flex flex-col">
                                    <label className="text-text-secondary mb-1">Order:</label>
                                    <select
                                        value={analysisSortOrder}
                                        onChange={e => setAnalysisSortOrder(e.target.value as any)}
                                        className="select-primary"
                                    >
                                        <option value="desc">Descending</option>
                                        <option value="asc">Ascending</option>
                                    </select>
                                </div>
                            </div>

                            <div className="flex-grow overflow-y-auto pr-2 space-y-3 bg-background border border-border rounded-md p-3 shadow-inner">
                                {analysisLoading ? (
                                    <div className="h-full flex items-center justify-center p-4">
                                        <LoadingSpinner />
                                    </div>
                                ) : filteredAndSortedAnalysisResults.length > 0 ? (
                                    filteredAndSortedAnalysisResults.map(result => (
                                        <div key={result.id} className="bg-surface-dark p-3 rounded-md border border-border-dark flex items-start gap-3 hover:bg-surface-darkest transition duration-150 ease-in-out">
                                            <div className="flex-shrink-0 mt-0.5">
                                                {getSeverityIcon(result.severity)}
                                            </div>
                                            <div className="flex-grow">
                                                <div className="flex items-center justify-between mb-1">
                                                    <span className={`font-semibold text-sm ${result.severity === 'critical' ? 'text-red-500' : result.severity === 'high' ? 'text-orange-400' : result.severity === 'medium' ? 'text-yellow-400' : 'text-text-primary'}`}>{result.message}</span>
                                                    <span className="text-xs text-text-tertiary">
                                                        {result.filePath}:{result.lineNumber}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-text-secondary mb-1">Type: <span className="font-mono bg-background-darker px-1 rounded">{result.type}</span></p>
                                                {result.suggestion && (
                                                    <p className="text-xs text-text-secondary mt-1">Suggestion: <span className="italic">{result.suggestion}</span></p>
                                                )}
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="text-text-secondary h-full flex items-center justify-center p-4">
                                        No analysis results or all results filtered out.
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {activeTab === 'refactor' && (
                        <div className="flex flex-col bg-surface border border-border p-4 rounded-lg flex-grow min-h-0 shadow-lg">
                            <h3 className="text-xl font-bold mb-4 text-text-primary flex items-center gap-2"><FaLightbulb className="text-yellow-400" /> AI Refactoring & Optimization</h3>
                            <button onClick={handleGenerateRefactoringSuggestions} disabled={refactoringLoading} className="btn-primary w-full flex items-center justify-center px-6 py-3 mb-4 transition duration-200 ease-in-out">
                                {refactoringLoading ? <LoadingSpinner /> : 'Generate Refactoring Suggestions'}
                            </button>
                            {error && <p className="text-red-500 text-xs text-center mb-4">{error}</p>}

                            <div className="flex flex-wrap gap-4 mb-4 text-sm">
                                <div className="flex flex-col">
                                    <label className="text-text-secondary mb-1">Type:</label>
                                    <div className="flex gap-2">
                                        {['refactor', 'optimize', 'test', 'doc'].map(type => (
                                            <label key={type} className="flex items-center gap-1 text-text-primary">
                                                <input
                                                    type="checkbox"
                                                    checked={refactoringFilters.type.includes(type as any)}
                                                    onChange={() => {
                                                        setRefactoringFilters(prev => ({
                                                            ...prev,
                                                            type: prev.type.includes(type as any)
                                                                ? prev.type.filter(s => s !== type)
                                                                : [...prev.type, type as any]
                                                        }));
                                                    }}
                                                    className="checkbox-primary"
                                                />
                                                {type.charAt(0).toUpperCase() + type.slice(1)}
                                            </label>
                                        ))}
                                    </div>
                                </div>
                                <div className="flex flex-col ml-auto">
                                    <label className="text-text-secondary mb-1">Status:</label>
                                    <div className="flex gap-2">
                                        {['pending', 'applied', 'dismissed'].map(status => (
                                            <label key={status} className="flex items-center gap-1 text-text-primary">
                                                <input
                                                    type="checkbox"
                                                    checked={refactoringFilters.status.includes(status as any)}
                                                    onChange={() => {
                                                        setRefactoringFilters(prev => ({
                                                            ...prev,
                                                            status: prev.status.includes(status as any)
                                                                ? prev.status.filter(s => s !== status)
                                                                : [...prev.status, status as any]
                                                        }));
                                                    }}
                                                    className="checkbox-primary"
                                                />
                                                {status.charAt(0).toUpperCase() + status.slice(1)}
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="flex-grow overflow-y-auto pr-2 space-y-3 bg-background border border-border rounded-md p-3 shadow-inner">
                                {refactoringLoading ? (
                                    <div className="h-full flex items-center justify-center p-4">
                                        <LoadingSpinner />
                                    </div>
                                ) : refactoringSuggestions.length > 0 ? (
                                    refactoringSuggestions
                                        .filter(s =>
                                            refactoringFilters.type.includes(s.type) &&
                                            refactoringFilters.status.includes(s.status)
                                        )
                                        .map(suggestion => (
                                            <div key={suggestion.id} className={`bg-surface-dark p-3 rounded-md border ${suggestion.status === 'applied' ? 'border-green-500/50' : suggestion.status === 'dismissed' ? 'border-red-500/50' : 'border-border-dark'} flex flex-col gap-2 hover:bg-surface-darkest transition duration-150 ease-in-out`}>
                                                <div className="flex items-center justify-between">
                                                    <span className="font-semibold text-lg text-text-primary flex items-center gap-2">
                                                        {getRefactoringTypeIcon(suggestion.type)} {suggestion.title}
                                                    </span>
                                                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                                                        suggestion.status === 'applied' ? 'bg-green-600/20 text-green-400' :
                                                        suggestion.status === 'dismissed' ? 'bg-red-600/20 text-red-400' :
                                                        'bg-blue-600/20 text-blue-400'
                                                    }`}>
                                                        {suggestion.status.charAt(0).toUpperCase() + suggestion.status.slice(1)}
                                                    </span>
                                                </div>
                                                <p className="text-sm text-text-secondary">{suggestion.description}</p>
                                                {suggestion.codeSnippet && (
                                                    <div className="bg-background-darker p-2 rounded-md border border-border-dark mt-1">
                                                        <h5 className="text-xs text-text-tertiary mb-1">Example Code:</h5>
                                                        <pre className="text-xs font-mono text-text-primary overflow-x-auto">{suggestion.codeSnippet}</pre>
                                                    </div>
                                                )}
                                                {suggestion.diffSnippet && (
                                                    <div className="bg-background-darker p-2 rounded-md border border-border-dark mt-1">
                                                        <h5 className="text-xs text-text-tertiary mb-1">Proposed Diff:</h5>
                                                        <pre className="text-xs font-mono text-text-primary overflow-x-auto">{suggestion.diffSnippet}</pre>
                                                    </div>
                                                )}
                                                <div className="flex gap-2 mt-2 justify-end">
                                                    {suggestion.status === 'pending' && (
                                                        <>
                                                            <button onClick={() => handleApplySuggestion(suggestion.id)} className="btn-secondary flex items-center gap-1 px-3 py-1 text-xs">
                                                                <FaCheckCircle /> Apply (Mock)
                                                            </button>
                                                            <button onClick={() => handleDismissSuggestion(suggestion.id)} className="btn-danger flex items-center gap-1 px-3 py-1 text-xs">
                                                                <FaTimesCircle /> Dismiss
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        ))
                                ) : (
                                    <div className="text-text-secondary h-full flex items-center justify-center p-4">
                                        No refactoring suggestions available or all suggestions filtered out.
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {activeTab === 'settings' && (
                        <div className="flex flex-col bg-surface border border-border p-4 rounded-lg flex-grow min-h-0 shadow-lg">
                            <h3 className="text-xl font-bold mb-4 text-text-primary flex items-center gap-2"><FaCog className="text-gray-400" /> Application Settings</h3>
                            <div className="flex-grow overflow-y-auto pr-2 space-y-4 bg-background border border-border rounded-md p-4 shadow-inner">
                                <div className="flex flex-col">
                                    <label htmlFor="aiModel" className="text-sm font-medium text-text-secondary mb-1">AI Model:</label>
                                    <select
                                        id="aiModel"
                                        value={settings.aiModel}
                                        onChange={e => handleSettingsChange('aiModel', e.target.value)}
                                        className="select-primary"
                                    >
                                        <option value="GPT-4o">GPT-4o (Recommended)</option>
                                        <option value="Claude-3-Opus">Claude 3 Opus</option>
                                        <option value="Gemini-1.5-Pro">Gemini 1.5 Pro</option>
                                    </select>
                                    <p className="text-xs text-text-tertiary mt-1">Choose the AI model for summary generation and suggestions.</p>
                                </div>
                                <div className="flex flex-col">
                                    <label htmlFor="temperature" className="text-sm font-medium text-text-secondary mb-1">AI Temperature ({settings.temperature.toFixed(1)}):</label>
                                    <input
                                        type="range"
                                        id="temperature"
                                        min="0"
                                        max="1"
                                        step="0.1"
                                        value={settings.temperature}
                                        onChange={e => handleSettingsChange('temperature', parseFloat(e.target.value))}
                                        className="range-primary"
                                    />
                                    <p className="text-xs text-text-tertiary mt-1">Controls randomness of AI output. Lower is more focused, higher is more creative.</p>
                                </div>
                                <div className="flex flex-col">
                                    <label htmlFor="maxTokens" className="text-sm font-medium text-text-secondary mb-1">Max Output Tokens ({settings.maxTokens}):</label>
                                    <input
                                        type="number"
                                        id="maxTokens"
                                        min="512"
                                        max="4096"
                                        step="256"
                                        value={settings.maxTokens}
                                        onChange={e => handleSettingsChange('maxTokens', parseInt(e.target.value, 10))}
                                        className="input-text"
                                    />
                                    <p className="text-xs text-text-tertiary mt-1">Maximum length of AI generated responses.</p>
                                </div>
                                <div className="flex flex-col">
                                    <label htmlFor="analysisDepth" className="text-sm font-medium text-text-secondary mb-1">Code Analysis Depth:</label>
                                    <select
                                        id="analysisDepth"
                                        value={settings.analysisDepth}
                                        onChange={e => handleSettingsChange('analysisDepth', e.target.value)}
                                        className="select-primary"
                                    >
                                        <option value="full">Full (Detailed)</option>
                                        <option value="medium">Medium (Balanced)</option>
                                        <option value="light">Light (Fast)</option>
                                    </select>
                                    <p className="text-xs text-text-tertiary mt-1">How thoroughly the AI analyzes code for issues and suggestions.</p>
                                </div>
                                <div className="flex items-center justify-between">
                                    <label htmlFor="autoGenerateOnDiffChange" className="text-sm font-medium text-text-secondary">Auto-generate on diff change:</label>
                                    <input
                                        type="checkbox"
                                        id="autoGenerateOnDiffChange"
                                        checked={settings.autoGenerateOnDiffChange}
                                        onChange={e => handleSettingsChange('autoGenerateOnDiffChange', e.target.checked)}
                                        className="checkbox-primary"
                                    />
                                </div>
                                <p className="text-xs text-text-tertiary">Automatically trigger summary and suggestions when code inputs are changed.</p>
                                <div className="flex flex-col">
                                    <label htmlFor="theme" className="text-sm font-medium text-text-secondary mb-1">Application Theme:</label>
                                    <select
                                        id="theme"
                                        value={settings.theme}
                                        onChange={e => handleSettingsChange('theme', e.target.value)}
                                        className="select-primary"
                                    >
                                        <option value="dark">Dark</option>
                                        <option value="light">Light (Not fully implemented yet)</option>
                                        <option value="system">System Default</option>
                                    </select>
                                    <p className="text-xs text-text-tertiary mt-1">Choose the visual theme for the application.</p>
                                </div>
                                <div className="mt-6 pt-4 border-t border-border-dark flex justify-end gap-3">
                                    <button className="btn-secondary flex items-center gap-1 px-4 py-2 text-sm">
                                        <FaSyncAlt /> Reset to Defaults
                                    </button>
                                    <button className="btn-primary flex items-center gap-1 px-4 py-2 text-sm">
                                        <FaSave /> Save Settings
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'activity' && (
                        <div className="flex flex-col bg-surface border border-border p-4 rounded-lg flex-grow min-h-0 shadow-lg">
                            <h3 className="text-xl font-bold mb-4 text-text-primary flex items-center gap-2"><FaHistory className="text-purple-400" /> Activity Log</h3>
                            <div className="flex-grow overflow-y-auto pr-2 space-y-3 bg-background border border-border rounded-md p-3 shadow-inner" ref={activityLogRef}>
                                {activityLog.length === 0 ? (
                                    <div className="text-text-secondary h-full flex items-center justify-center p-4">
                                        No recent activity.
                                    </div>
                                ) : (
                                    activityLog.map((entry, index) => (
                                        <div key={index} className="bg-surface-dark p-2 rounded-md border border-border-dark flex items-start gap-2 text-sm">
                                            <span className={`flex-shrink-0 mt-0.5 ${
                                                entry.type === 'info' ? 'text-blue-400' :
                                                entry.type === 'success' ? 'text-green-400' :
                                                entry.type === 'warning' ? 'text-yellow-400' :
                                                'text-red-400'
                                            }`}>
                                                {entry.type === 'info' && <FaInfoCircle />}
                                                {entry.type === 'success' && <FaCheckCircle />}
                                                {entry.type === 'warning' && <FaExclamationTriangle />}
                                                {entry.type === 'error' && <FaTimesCircle />}
                                            </span>
                                            <div className="flex-grow">
                                                <div className="flex items-center justify-between">
                                                    <span className="font-medium text-text-primary">{entry.action}</span>
                                                    <span className="text-xs text-text-tertiary">{new Date(entry.timestamp).toLocaleTimeString()}</span>
                                                </div>
                                                {entry.details && <p className="text-xs text-text-secondary mt-0.5">{entry.details}</p>}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                            <div className="mt-4 pt-4 border-t border-border-dark flex justify-end">
                                <button onClick={() => setActivityLog([])} className="btn-secondary flex items-center gap-1 px-4 py-2 text-sm">
                                    <FaTrashAlt /> Clear Log
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};