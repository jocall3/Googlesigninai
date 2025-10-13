import React, { useState, useCallback, useEffect, useMemo, useRef, createContext, useContext } from 'react';
import mermaid from 'mermaid';
import { explainCodeStructured, generateMermaidJs } from '../../services/index.ts';
import type { StructuredExplanation } from '../../types.ts';
import { useTheme } from '../../hooks/useTheme.ts';
import { CpuChipIcon, SaveIcon, HistoryIcon, CogIcon, ShareIcon, CodeIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, TrashIcon, XIcon, CheckCircleIcon, ExclamationCircleIcon, ClipboardCopyIcon, DocumentDuplicateIcon, AdjustmentsIcon, DownloadIcon, UploadIcon, CursorClickIcon, UserCircleIcon, BookmarkIcon, StarIcon, LightBulbIcon, ChatAlt2Icon, AcademicCapIcon } from '../icons.tsx';
import { MarkdownRenderer, LoadingSpinner } from '../shared/index.tsx';

const exampleCode = `const bubbleSort = (arr) => {
  for (let i = 0; i < arr.length; i++) {
    for (let j = 0; j < arr.length - i - 1; j++) {
      if (arr[j] > arr[j + 1]) {
        [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
      }
    }
  }
  return arr;
};`;

type ExplanationTab = 'summary' | 'lineByLine' | 'complexity' | 'suggestions' | 'flowchart' | 'diff' | 'versions';

interface SavedSnippet {
    id: string;
    name: string;
    code: string;
    timestamp: number;
    tags: string[];
    language: string;
}

interface ExplanationHistoryItem {
    id: string;
    code: string;
    explanation: StructuredExplanation | null;
    mermaidGraph: string;
    timestamp: number;
    title: string;
    activeTab: ExplanationTab;
}

interface UserSettings {
    autoSaveCode: boolean;
    historyLimit: number;
    defaultExplanationTab: ExplanationTab;
    enableMermaidAnimation: boolean;
    aiModelPreference: string;
    codeFontSize: number;
    enableLineNumbers: boolean;
    mermaidThemeOverride: 'dark' | 'neutral' | 'forest' | 'default' | 'base' | undefined;
    syntaxHighlightingTheme: string;
    autoFormatCode: boolean;
    shareAnonymously: boolean;
}

interface Notification {
    id: string;
    type: 'success' | 'error' | 'info' | 'warning';
    message: string;
    duration: number;
}

interface DiffResult {
    original: string[];
    modified: string[];
    changes: { type: 'added' | 'removed' | 'common'; value: string; lineNumber: number }[];
}

const simpleSyntaxHighlight = (code: string) => {
    const escapedCode = code
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    return escapedCode
        .replace(/\b(const|let|var|function|return|if|for|=>|import|from|export|default|class|extends|new|this|super|static|async|await|try|catch|finally|throw|debugger|console|log|typeof|instanceof)\b/g, '<span class="text-indigo-400 font-semibold">$1</span>')
        .replace(/(\`|'|")(.*?)(\`|'|")/g, '<span class="text-emerald-400">$1$2$3</span>')
        .replace(/(\/\/.*)/g, '<span class="text-gray-400 italic">$1</span>')
        .replace(/(\/\*[\s\S]*?\*\/)/g, '<span class="text-gray-400 italic">$1</span>')
        .replace(/(\{|\}|\(|\)|\[|\])/g, '<span class="text-gray-400">$1</span>')
        .replace(/\b(true|false|null|undefined|NaN)\b/g, '<span class="text-purple-400 font-semibold">$1</span>')
        .replace(/\b([A-Z][a-zA-Z0-9]*)\b/g, '<span class="text-blue-400">$1</span>') // Class names, etc.
        .replace(/(\.)([a-zA-Z_][a-zA-Z0-9_]*)/g, '$1<span class="text-cyan-400">$2</span>') // Object properties
        .replace(/(?<=\s)\d+(\.\d+)?\b/g, '<span class="text-orange-400">$1</span>'); // Numbers
};

mermaid.initialize({ startOnLoad: false, securityLevel: 'loose' });

const generateUUID = () => crypto.randomUUID();

const debounce = (func: (...args: any[]) => void, delay: number) => {
    let timeout: NodeJS.Timeout;
    return (...args: any[]) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => func(...args), delay);
    };
};

const diffCode = (originalCode: string, modifiedCode: string): DiffResult => {
    const originalLines = originalCode.split('\n');
    const modifiedLines = modifiedCode.split('\n');

    const changes: { type: 'added' | 'removed' | 'common'; value: string; lineNumber: number }[] = [];
    let originalIdx = 0;
    let modifiedIdx = 0;
    let currentLineNum = 1;

    while (originalIdx < originalLines.length || modifiedIdx < modifiedLines.length) {
        if (originalIdx < originalLines.length && modifiedIdx < modifiedLines.length && originalLines[originalIdx] === modifiedLines[modifiedIdx]) {
            changes.push({ type: 'common', value: originalLines[originalIdx], lineNumber: currentLineNum });
            originalIdx++;
            modifiedIdx++;
        } else {
            let removedLines: string[] = [];
            let addedLines: string[] = [];
            let tempOriginalIdx = originalIdx;
            let tempModifiedIdx = modifiedIdx;

            while (tempOriginalIdx < originalLines.length && modifiedLines.indexOf(originalLines[tempOriginalIdx]) === -1) {
                removedLines.push(originalLines[tempOriginalIdx]);
                tempOriginalIdx++;
            }
            while (tempModifiedIdx < modifiedLines.length && originalLines.indexOf(modifiedLines[tempModifiedIdx]) === -1) {
                addedLines.push(modifiedLines[tempModifiedIdx]);
                tempModifiedIdx++;
            }

            if (removedLines.length > addedLines.length) {
                for (const line of removedLines) {
                    changes.push({ type: 'removed', value: line, lineNumber: currentLineNum });
                    currentLineNum++;
                }
                for (const line of addedLines) {
                    changes.push({ type: 'added', value: line, lineNumber: currentLineNum });
                    currentLineNum++;
                }
                originalIdx = tempOriginalIdx;
                modifiedIdx = tempModifiedIdx;
            } else {
                for (const line of addedLines) {
                    changes.push({ type: 'added', value: line, lineNumber: currentLineNum });
                    currentLineNum++;
                }
                for (const line of removedLines) {
                    changes.push({ type: 'removed', value: line, lineNumber: currentLineNum });
                    currentLineNum++;
                }
                originalIdx = tempOriginalIdx;
                modifiedIdx = tempModifiedIdx;
            }
        }
        if (changes.length > 0 && changes[changes.length - 1].type !== 'common') {
            currentLineNum++;
        } else if (changes.length > 0 && changes[changes.length - 1].type === 'common') {
            currentLineNum++;
        }
    }

    return { original: originalLines, modified: modifiedLines, changes };
};

export const AiCodeExplainer: React.FC<{ initialCode?: string }> = ({ initialCode }) => {
    const [code, setCode] = useState<string>(initialCode || exampleCode);
    const [explanation, setExplanation] = useState<StructuredExplanation | null>(null);
    const [mermaidCode, setMermaidCode] = useState<string>('');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string>('');
    const [activeTab, setActiveTab] = useState<ExplanationTab>('summary');
    const [themeState] = useTheme();
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const preRef = useRef<HTMLPreElement>(null);
    const mermaidContainerRef = useRef<HTMLDivElement>(null);
    const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
    const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
    const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
    const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState<boolean>(false);
    const [isComparisonMode, setIsComparisonMode] = useState<boolean>(false);
    const [comparisonCode, setComparisonCode] = useState<string>('');
    const [comparisonExplanation, setComparisonExplanation] = useState<StructuredExplanation | null>(null);
    const [comparisonMermaidCode, setComparisonMermaidCode] = useState<string>('');
    const [isComparisonLoading, setIsComparisonLoading] = useState<boolean>(false);
    const [diffResult, setDiffResult] = useState<DiffResult | null>(null);
    const [savedSnippets, setSavedSnippets] = useState<SavedSnippet[]>(() => {
        try {
            const stored = localStorage.getItem('aiCodeExplainer_savedSnippets');
            return stored ? JSON.parse(stored) : [];
        } catch (e) {
            console.error("Failed to parse saved snippets from localStorage:", e);
            return [];
        }
    });
    const [explanationHistory, setExplanationHistory] = useState<ExplanationHistoryItem[]>(() => {
        try {
            const stored = localStorage.getItem('aiCodeExplainer_explanationHistory');
            return stored ? JSON.parse(stored) : [];
        } catch (e) {
            console.error("Failed to parse explanation history from localStorage:", e);
            return [];
        }
    });
    const [userSettings, setUserSettings] = useState<UserSettings>(() => {
        try {
            const stored = localStorage.getItem('aiCodeExplainer_userSettings');
            return stored ? { ...JSON.parse(stored), defaultExplanationTab: JSON.parse(stored).defaultExplanationTab || 'summary' } : {
                autoSaveCode: true,
                historyLimit: 20,
                defaultExplanationTab: 'summary',
                enableMermaidAnimation: true,
                aiModelPreference: 'default',
                codeFontSize: 14,
                enableLineNumbers: true,
                mermaidThemeOverride: undefined,
                syntaxHighlightingTheme: 'default',
                autoFormatCode: false,
                shareAnonymously: true,
            };
        } catch (e) {
            console.error("Failed to parse user settings from localStorage:", e);
            return {
                autoSaveCode: true,
                historyLimit: 20,
                defaultExplanationTab: 'summary',
                enableMermaidAnimation: true,
                aiModelPreference: 'default',
                codeFontSize: 14,
                enableLineNumbers: true,
                mermaidThemeOverride: undefined,
                syntaxHighlightingTheme: 'default',
                autoFormatCode: false,
                shareAnonymously: true,
            };
        }
    });
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const notificationIdRef = useRef(0);
    const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
    const [activeSnippetId, setActiveSnippetId] = useState<string | null>(null);
    const [activeHistoryItemId, setActiveHistoryItemId] = useState<string | null>(null);
    const [currentCodeFileName, setCurrentCodeFileName] = useState<string>('untitled.js');
    const [sidebarTab, setSidebarTab] = useState<'snippets' | 'history'>('snippets');
    const [codeDragActive, setCodeDragActive] = useState<boolean>(false);
    const [shareUrl, setShareUrl] = useState<string>('');
    const [feedbackRating, setFeedbackRating] = useState<number>(0);
    const [feedbackComment, setFeedbackComment] = useState<string>('');
    const [searchTerm, setSearchTerm] = useState<string>('');
    const [searchResults, setSearchResults] = useState<SavedSnippet[] | ExplanationHistoryItem[]>([]);
    const searchDebounceRef = useRef<NodeJS.Timeout>();

    const showNotification = useCallback((type: Notification['type'], message: string, duration: number = 3000) => {
        const id = String(notificationIdRef.current++);
        const newNotification: Notification = { id, type, message, duration };
        setNotifications((prev) => [...prev, newNotification]);
        setTimeout(() => {
            setNotifications((prev) => prev.filter((n) => n.id !== id));
        }, duration);
    }, []);

    const handleExplain = useCallback(async (codeToExplain: string, isComparison: boolean = false) => {
        if (!codeToExplain.trim()) {
            const errorMessage = 'Please enter some code to explain.';
            setError(errorMessage);
            showNotification('error', errorMessage);
            return;
        }

        const setterFunc = isComparison ? setComparisonExplanation : setExplanation;
        const mermaidSetterFunc = isComparison ? setComparisonMermaidCode : setMermaidCode;
        const loadingSetterFunc = isComparison ? setIsComparisonLoading : setIsLoading;
        const errorSetterFunc = setError;

        loadingSetterFunc(true);
        errorSetterFunc('');
        setterFunc(null);
        mermaidSetterFunc('');
        if (!isComparison) setActiveTab(userSettings.defaultExplanationTab);

        try {
            const [explanationResult, mermaidResult] = await Promise.all([
                explainCodeStructured(codeToExplain),
                generateMermaidJs(codeToExplain)
            ]);

            setterFunc(explanationResult);
            mermaidSetterFunc(mermaidResult.replace(/```mermaid\n|```/g, ''));

            if (!isComparison) {
                const newHistoryItem: ExplanationHistoryItem = {
                    id: generateUUID(),
                    code: codeToExplain,
                    explanation: explanationResult,
                    mermaidGraph: mermaidResult.replace(/```mermaid\n|```/g, ''),
                    timestamp: Date.now(),
                    title: codeToExplain.substring(0, 50).split('\n')[0] + '...',
                    activeTab: userSettings.defaultExplanationTab
                };
                setExplanationHistory((prev) => {
                    const updatedHistory = [newHistoryItem, ...prev];
                    return updatedHistory.slice(0, userSettings.historyLimit);
                });
                setActiveHistoryItemId(newHistoryItem.id);
                showNotification('success', 'Code explained successfully!');
            } else {
                showNotification('info', 'Comparison code analyzed.');
            }
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred during explanation.';
            errorSetterFunc(`Failed to get explanation: ${errorMessage}`);
            showNotification('error', `Failed to explain code: ${errorMessage}`);
        } finally {
            loadingSetterFunc(false);
        }
    }, [showNotification, userSettings.defaultExplanationTab, userSettings.historyLimit]);
    
    useEffect(() => {
        if (initialCode) {
            setCode(initialCode);
            handleExplain(initialCode);
            setCurrentCodeFileName('initial_load.js');
        }
    }, [initialCode, handleExplain]);

    useEffect(() => {
        localStorage.setItem('aiCodeExplainer_savedSnippets', JSON.stringify(savedSnippets));
    }, [savedSnippets]);

    useEffect(() => {
        localStorage.setItem('aiCodeExplainer_explanationHistory', JSON.stringify(explanationHistory));
    }, [explanationHistory]);

    useEffect(() => {
        localStorage.setItem('aiCodeExplainer_userSettings', JSON.stringify(userSettings));
        mermaid.initialize({ 
            startOnLoad: false, 
            theme: userSettings.mermaidThemeOverride || (themeState.mode === 'dark' ? 'dark' : 'neutral'), 
            securityLevel: 'loose' 
        });
    }, [userSettings, themeState.mode]);

    useEffect(() => {
        const renderMermaid = async () => {
             if ((activeTab === 'flowchart' || activeTab === 'diff') && (mermaidCode || comparisonMermaidCode) && mermaidContainerRef.current) {
                try {
                    mermaid.initialize({ 
                        startOnLoad: false, 
                        theme: userSettings.mermaidThemeOverride || (themeState.mode === 'dark' ? 'dark' : 'neutral'), 
                        securityLevel: 'loose',
                        flowchart: {
                            diagramPadding: 20,
                            htmlLabels: userSettings.enableMermaidAnimation,
                            nodeSpacing: 50,
                            rankSpacing: 50,
                            curve: 'basis'
                        }
                    });
                    mermaidContainerRef.current.innerHTML = ''; 
                    const graphToRender = isComparisonMode && activeTab === 'diff' && comparisonMermaidCode ? comparisonMermaidCode : mermaidCode;
                    if (graphToRender) {
                        const { svg } = await mermaid.render(`mermaid-graph-${Date.now()}`, graphToRender);
                        mermaidContainerRef.current.innerHTML = svg;
                    } else {
                        mermaidContainerRef.current.innerHTML = `<p class="text-text-secondary">No flowchart available.</p>`;
                    }
                } catch (e) {
                    console.error("Mermaid rendering error:", e);
                    mermaidContainerRef.current.innerHTML = `<p class="text-red-500">Error rendering flowchart. Check Mermaid syntax.</p>`;
                    showNotification('error', 'Error rendering flowchart. Please check Mermaid syntax.');
                }
            }
        }
        renderMermaid();
    }, [activeTab, mermaidCode, comparisonMermaidCode, themeState.mode, userSettings.mermaidThemeOverride, userSettings.enableMermaidAnimation, isComparisonMode, showNotification]);

    useEffect(() => {
        if (isComparisonMode && explanation && comparisonExplanation) {
            setDiffResult(diffCode(explanation.fullCode, comparisonExplanation.fullCode));
            setActiveTab('diff');
        } else if (isComparisonMode && !explanation) {
            setActiveTab('summary');
        }
    }, [isComparisonMode, explanation, comparisonExplanation]);


    const handleScroll = () => {
        if (preRef.current && textareaRef.current) {
            preRef.current.scrollTop = textareaRef.current.scrollTop;
            preRef.current.scrollLeft = textareaRef.current.scrollLeft;
        }
    };

    const highlightedCode = useMemo(() => simpleSyntaxHighlight(code), [code]);
    const highlightedComparisonCode = useMemo(() => simpleSyntaxHighlight(comparisonCode), [comparisonCode]);

    const handleSaveSnippet = useCallback((name: string, codeToSave: string, tags: string[] = [], language: string = 'javascript') => {
        if (!name.trim() || !codeToSave.trim()) {
            showNotification('warning', 'Snippet name and code cannot be empty.');
            return;
        }
        const existingSnippet = savedSnippets.find(s => s.name === name);
        if (existingSnippet) {
            setSavedSnippets(prev => prev.map(s => s.id === existingSnippet.id ? { ...s, code: codeToSave, timestamp: Date.now(), tags, language } : s));
            showNotification('success', `Snippet "${name}" updated.`);
        } else {
            const newSnippet: SavedSnippet = { id: generateUUID(), name, code: codeToSave, timestamp: Date.now(), tags, language };
            setSavedSnippets(prev => [newSnippet, ...prev]);
            setActiveSnippetId(newSnippet.id);
            showNotification('success', `Snippet "${name}" saved.`);
        }
    }, [savedSnippets, showNotification]);

    const handleLoadSnippet = useCallback((snippet: SavedSnippet) => {
        setCode(snippet.code);
        setCurrentCodeFileName(snippet.name + '.js');
        setActiveSnippetId(snippet.id);
        handleExplain(snippet.code);
        showNotification('info', `Snippet "${snippet.name}" loaded.`);
        setIsSidebarOpen(false);
    }, [handleExplain, showNotification]);

    const handleDeleteSnippet = useCallback((id: string) => {
        setSavedSnippets(prev => prev.filter(s => s.id !== id));
        if (activeSnippetId === id) {
            setActiveSnippetId(null);
        }
        showNotification('info', 'Snippet deleted.');
    }, [activeSnippetId, showNotification]);

    const handleLoadHistoryItem = useCallback((item: ExplanationHistoryItem) => {
        setCode(item.code);
        setExplanation(item.explanation);
        setMermaidCode(item.mermaidGraph);
        setActiveTab(item.activeTab);
        setActiveHistoryItemId(item.id);
        setCurrentCodeFileName(`history_${new Date(item.timestamp).toLocaleString().replace(/[\s,\/:]/g, '_')}.js`);
        showNotification('info', `History item "${item.title}" loaded.`);
        setIsSidebarOpen(false);
    }, [showNotification]);

    const handleDeleteHistoryItem = useCallback((id: string) => {
        setExplanationHistory(prev => prev.filter(h => h.id !== id));
        if (activeHistoryItemId === id) {
            setActiveHistoryItemId(null);
        }
        showNotification('info', 'History item deleted.');
    }, [activeHistoryItemId, showNotification]);

    const handleUpdateSettings = useCallback((newSettings: Partial<UserSettings>) => {
        setUserSettings(prev => ({ ...prev, ...newSettings }));
        showNotification('success', 'Settings updated.');
    }, [showNotification]);

    const handleCopyCode = useCallback(async (content: string) => {
        try {
            await navigator.clipboard.writeText(content);
            setCopyStatus('copied');
            showNotification('success', 'Code copied to clipboard!');
            setTimeout(() => setCopyStatus('idle'), 2000);
        } catch (err) {
            setCopyStatus('failed');
            showNotification('error', 'Failed to copy code.');
            console.error("Failed to copy code:", err);
            setTimeout(() => setCopyStatus('idle'), 2000);
        }
    }, [showNotification]);

    const handleShare = useCallback(async () => {
        setIsShareModalOpen(true);
        try {
            const shareData = {
                code: code,
                explanation: explanation,
                mermaidCode: mermaidCode,
                settings: userSettings.shareAnonymously ? { autoSaveCode: false } : userSettings,
                timestamp: Date.now()
            };
            const response = await fetch('/api/share-code', { 
                method: 'POST', 
                headers: { 'Content-Type': 'application/json' }, 
                body: JSON.stringify(shareData) 
            });
            if (response.ok) {
                const { shareId } = await response.json();
                const fullShareUrl = `${window.location.origin}/shared/${shareId}`;
                setShareUrl(fullShareUrl);
                showNotification('success', 'Code link generated!');
            } else {
                throw new Error('Failed to generate share link.');
            }
        } catch (e) {
            const errorMessage = e instanceof Error ? e.message : 'Unknown share error.';
            setShareUrl(`Error: ${errorMessage}`);
            showNotification('error', `Failed to share: ${errorMessage}`);
        }
    }, [code, explanation, mermaidCode, userSettings.shareAnonymously, showNotification]);

    const handleExportCode = useCallback(() => {
        const blob = new Blob([code], { type: 'text/javascript' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = currentCodeFileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showNotification('success', 'Code exported successfully!');
    }, [code, currentCodeFileName, showNotification]);

    const handleImportCode = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (e) => {
                const fileContent = e.target?.result as string;
                setCode(fileContent);
                setCurrentCodeFileName(file.name);
                handleExplain(fileContent);
                showNotification('success', `File "${file.name}" imported.`);
            };
            reader.readAsText(file);
        }
    }, [handleExplain, showNotification]);

    const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setCodeDragActive(true);
    }, []);

    const handleDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setCodeDragActive(false);
    }, []);

    const handleDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setCodeDragActive(false);

        const files = Array.from(event.dataTransfer.files);
        if (files.length > 0) {
            const file = files[0];
            if (file.type === 'application/javascript' || file.type === 'text/plain' || file.name.endsWith('.js') || file.name.endsWith('.ts') || file.name.endsWith('.jsx') || file.name.endsWith('.tsx')) {
                const reader = new FileReader();
                reader.onload = (e) => {
                    const fileContent = e.target?.result as string;
                    setCode(fileContent);
                    setCurrentCodeFileName(file.name);
                    handleExplain(fileContent);
                    showNotification('success', `File "${file.name}" dropped and loaded.`);
                };
                reader.onerror = () => {
                    showNotification('error', `Failed to read file "${file.name}".`);
                };
                reader.readAsText(file);
            } else {
                showNotification('warning', 'Only JavaScript/TypeScript files (or plain text) are supported for drag and drop.');
            }
        }
    }, [handleExplain, showNotification]);

    const debouncedSetCode = useMemo(() => debounce((newCode: string) => {
        setCode(newCode);
        if (userSettings.autoSaveCode) {
            // Auto-save logic could go here, e.g., to a temporary local storage key
            // For now, it just updates the code state, which is implicitly saved to history on explain.
        }
    }, 500), [userSettings.autoSaveCode]);

    const handleCodeChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
        debouncedSetCode(e.target.value);
    }, [debouncedSetCode]);

    const handleSearch = useCallback((term: string) => {
        setSearchTerm(term);
        if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
        }
        searchDebounceRef.current = setTimeout(() => {
            const lowerTerm = term.toLowerCase();
            const filteredSnippets = savedSnippets.filter(s =>
                s.name.toLowerCase().includes(lowerTerm) ||
                s.code.toLowerCase().includes(lowerTerm) ||
                s.tags.some(tag => tag.toLowerCase().includes(lowerTerm))
            );
            const filteredHistory = explanationHistory.filter(h =>
                h.title.toLowerCase().includes(lowerTerm) ||
                h.code.toLowerCase().includes(lowerTerm) ||
                h.explanation?.summary.toLowerCase().includes(lowerTerm)
            );
            setSearchResults([...filteredSnippets, ...filteredHistory]);
        }, 300);
    }, [savedSnippets, explanationHistory]);


    const renderTabContent = () => {
        if (isComparisonMode && activeTab === 'diff' && diffResult) {
            return (
                <div className="flex flex-col h-full bg-background rounded-md overflow-hidden text-sm">
                    <div className="flex-shrink-0 flex items-center justify-between p-2 border-b border-border">
                        <span className="font-semibold text-text-primary">Code Diff</span>
                        <div className="flex items-center space-x-2">
                             <button
                                onClick={() => handleExplain(code)}
                                disabled={isLoading}
                                className="btn-secondary btn-sm"
                            >
                                <DocumentDuplicateIcon className="h-4 w-4 mr-1" /> Re-analyze Original
                            </button>
                            <button
                                onClick={() => handleExplain(comparisonCode, true)}
                                disabled={isComparisonLoading}
                                className="btn-secondary btn-sm"
                            >
                                <DocumentDuplicateIcon className="h-4 w-4 mr-1" /> Re-analyze Comparison
                            </button>
                        </div>
                    </div>
                    <div className="flex-grow overflow-auto font-mono p-2">
                        {diffResult.changes.length === 0 && <p className="text-text-secondary text-center py-4">No significant changes detected.</p>}
                        {diffResult.changes.map((change, index) => (
                            <div key={index} className={`flex ${change.type === 'added' ? 'bg-green-800 bg-opacity-20' : change.type === 'removed' ? 'bg-red-800 bg-opacity-20' : ''}`}>
                                {userSettings.enableLineNumbers && (
                                    <span className="flex-shrink-0 w-10 text-right pr-2 text-gray-500 select-none">
                                        {change.lineNumber}
                                    </span>
                                )}
                                <span className={`flex-grow block whitespace-pre-wrap ${change.type === 'added' ? 'text-green-300' : change.type === 'removed' ? 'text-red-300' : 'text-text-primary'}`}>
                                    {change.type === 'added' ? '+' : change.type === 'removed' ? '-' : ' '} {change.value}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            );
        }

        if (!explanation) return null;
        switch(activeTab) {
            case 'summary':
                return <MarkdownRenderer content={explanation.summary} />;
            case 'lineByLine':
                return (
                    <div className="space-y-3">
                        {explanation.lineByLine.map((item, index) => (
                            <div key={index} className="p-3 bg-background rounded-md border border-border">
                                <p className="font-mono text-xs text-primary mb-1">Lines: {item.lines}</p>
                                <p className="text-sm">{item.explanation}</p>
                            </div>
                        ))}
                    </div>
                );
            case 'complexity':
                return (
                    <div className="space-y-2">
                        <p><strong>Time Complexity:</strong> <span className="font-mono text-amber-600">{explanation.complexity.time}</span></p>
                        <p><strong>Space Complexity:</strong> <span className="font-mono text-amber-600">{explanation.complexity.space}</span></p>
                        {explanation.complexity.additionalNotes && (
                             <p className="text-sm text-text-secondary mt-2"><LightBulbIcon className="inline-block h-4 w-4 mr-1 text-yellow-500"/> {explanation.complexity.additionalNotes}</p>
                        )}
                    </div>
                );
            case 'suggestions':
                return (
                     <ul className="list-disc list-inside space-y-2">
                        {explanation.suggestions.map((item, index) => <li key={index} className="text-sm">{item}</li>)}
                    </ul>
                );
            case 'flowchart':
                return (
                    <div ref={mermaidContainerRef} className="w-full h-full flex items-center justify-center p-4">
                        {(isLoading || isComparisonLoading) ? <LoadingSpinner /> : (mermaidCode || comparisonMermaidCode) ? null : <p className="text-text-secondary">No flowchart generated for this code.</p>}
                    </div>
                );
            case 'versions':
                return (
                    <div className="space-y-3">
                        {explanationHistory.map((item, index) => (
                            <div key={item.id} className={`p-3 rounded-md border cursor-pointer ${activeHistoryItemId === item.id ? 'border-primary bg-primary-light' : 'border-border bg-background hover:bg-surface-hover'}`}
                                 onClick={() => handleLoadHistoryItem(item)}>
                                <div className="flex justify-between items-center mb-1">
                                    <p className="font-semibold text-text-primary">{item.title}</p>
                                    <span className="text-xs text-text-secondary">{new Date(item.timestamp).toLocaleString()}</span>
                                </div>
                                <p className="text-xs text-text-secondary line-clamp-2">{item.code}</p>
                                <button onClick={(e) => { e.stopPropagation(); handleDeleteHistoryItem(item.id); }} className="text-red-500 hover:text-red-700 text-xs mt-2 flex items-center">
                                    <TrashIcon className="h-3 w-3 mr-1" /> Delete
                                </button>
                            </div>
                        ))}
                         {explanationHistory.length === 0 && <div className="text-text-secondary text-center py-4">No history yet. Analyze some code to see versions here.</div>}
                    </div>
                );
            case 'diff':
                 return (
                    <div ref={mermaidContainerRef} className="w-full h-full flex items-center justify-center p-4">
                        {(isLoading || isComparisonLoading) ? <LoadingSpinner /> : (mermaidCode || comparisonMermaidCode) ? null : <p className="text-text-secondary">No flowchart generated for this code in comparison mode.</p>}
                    </div>
                );
        }
    }

    const NotificationToast: React.FC<{ notification: Notification }> = ({ notification }) => (
        <div
            className={`flex items-center p-4 rounded-md shadow-lg mb-3 last:mb-0 transition-all duration-300 ease-out transform
            ${notification.type === 'success' ? 'bg-green-600 text-white' :
              notification.type === 'error' ? 'bg-red-600 text-white' :
              notification.type === 'info' ? 'bg-blue-600 text-white' :
              'bg-yellow-600 text-white'}`}
        >
            {notification.type === 'success' && <CheckCircleIcon className="h-5 w-5 mr-2" />}
            {notification.type === 'error' && <ExclamationCircleIcon className="h-5 w-5 mr-2" />}
            {notification.type === 'info' && <CpuChipIcon className="h-5 w-5 mr-2" />}
            {notification.type === 'warning' && <ExclamationCircleIcon className="h-5 w-5 mr-2" />}
            <span>{notification.message}</span>
        </div>
    );

    const SettingsModal: React.FC = () => (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-background rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto transform scale-95 animate-fade-in-up transition-all">
                <div className="flex justify-between items-center p-4 border-b border-border">
                    <h2 className="text-xl font-semibold text-text-primary flex items-center"><CogIcon className="h-6 w-6 mr-2" /> Application Settings</h2>
                    <button onClick={() => setIsSettingsModalOpen(false)} className="text-text-secondary hover:text-primary">
                        <XIcon className="h-6 w-6" />
                    </button>
                </div>
                <div className="p-6 space-y-6">
                    <div>
                        <h3 className="text-lg font-medium text-text-primary mb-3">General</h3>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="autoSaveCode" className="text-text-secondary">Auto-save code to session</label>
                            <input
                                type="checkbox"
                                id="autoSaveCode"
                                checked={userSettings.autoSaveCode}
                                onChange={(e) => handleUpdateSettings({ autoSaveCode: e.target.checked })}
                                className="toggle toggle-primary"
                            />
                        </div>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="historyLimit" className="text-text-secondary">Explanation history limit</label>
                            <input
                                type="number"
                                id="historyLimit"
                                value={userSettings.historyLimit}
                                onChange={(e) => handleUpdateSettings({ historyLimit: parseInt(e.target.value) || 0 })}
                                min="0"
                                max="100"
                                className="input input-sm w-20 text-right bg-surface border-border"
                            />
                        </div>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="defaultTab" className="text-text-secondary">Default explanation tab</label>
                            <select
                                id="defaultTab"
                                value={userSettings.defaultExplanationTab}
                                onChange={(e) => handleUpdateSettings({ defaultExplanationTab: e.target.value as ExplanationTab })}
                                className="select select-sm bg-surface border-border"
                            >
                                <option value="summary">Summary</option>
                                <option value="lineByLine">Line-by-Line</option>
                                <option value="complexity">Complexity</option>
                                <option value="suggestions">Suggestions</option>
                                <option value="flowchart">Flowchart</option>
                            </select>
                        </div>
                    </div>

                    <div>
                        <h3 className="text-lg font-medium text-text-primary mb-3">Code Editor</h3>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="codeFontSize" className="text-text-secondary">Code Font Size (px)</label>
                            <input
                                type="number"
                                id="codeFontSize"
                                value={userSettings.codeFontSize}
                                onChange={(e) => handleUpdateSettings({ codeFontSize: parseInt(e.target.value) || 12 })}
                                min="10"
                                max="24"
                                className="input input-sm w-20 text-right bg-surface border-border"
                            />
                        </div>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="enableLineNumbers" className="text-text-secondary">Show line numbers</label>
                            <input
                                type="checkbox"
                                id="enableLineNumbers"
                                checked={userSettings.enableLineNumbers}
                                onChange={(e) => handleUpdateSettings({ enableLineNumbers: e.target.checked })}
                                className="toggle toggle-primary"
                            />
                        </div>
                         <div className="flex items-center justify-between py-2">
                            <label htmlFor="autoFormatCode" className="text-text-secondary">Auto format code on analyze (experimental)</label>
                            <input
                                type="checkbox"
                                id="autoFormatCode"
                                checked={userSettings.autoFormatCode}
                                onChange={(e) => handleUpdateSettings({ autoFormatCode: e.target.checked })}
                                className="toggle toggle-primary"
                            />
                        </div>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="syntaxHighlightingTheme" className="text-text-secondary">Syntax Highlighting Theme</label>
                            <select
                                id="syntaxHighlightingTheme"
                                value={userSettings.syntaxHighlightingTheme}
                                onChange={(e) => handleUpdateSettings({ syntaxHighlightingTheme: e.target.value })}
                                className="select select-sm bg-surface border-border"
                            >
                                <option value="default">Default</option>
                                <option value="solarized-dark">Solarized Dark</option>
                                <option value="monokai">Monokai</option>
                                <option value="github-light">Github Light</option>
                            </select>
                        </div>
                    </div>

                    <div>
                        <h3 className="text-lg font-medium text-text-primary mb-3">AI & Flowchart</h3>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="aiModelPreference" className="text-text-secondary">Preferred AI Model (Pro features)</label>
                            <select
                                id="aiModelPreference"
                                value={userSettings.aiModelPreference}
                                onChange={(e) => handleUpdateSettings({ aiModelPreference: e.target.value })}
                                className="select select-sm bg-surface border-border"
                            >
                                <option value="default">Default</option>
                                <option value="gpt-4">GPT-4 (Advanced)</option>
                                <option value="claude-3">Claude 3 (Advanced)</option>
                            </select>
                        </div>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="enableMermaidAnimation" className="text-text-secondary">Enable Mermaid flowchart animations</label>
                            <input
                                type="checkbox"
                                id="enableMermaidAnimation"
                                checked={userSettings.enableMermaidAnimation}
                                onChange={(e) => handleUpdateSettings({ enableMermaidAnimation: e.target.checked })}
                                className="toggle toggle-primary"
                            />
                        </div>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="mermaidThemeOverride" className="text-text-secondary">Mermaid Theme Override</label>
                            <select
                                id="mermaidThemeOverride"
                                value={userSettings.mermaidThemeOverride || ''}
                                onChange={(e) => handleUpdateSettings({ mermaidThemeOverride: e.target.value === '' ? undefined : e.target.value as UserSettings['mermaidThemeOverride'] })}
                                className="select select-sm bg-surface border-border"
                            >
                                <option value="">Auto (based on app theme)</option>
                                <option value="dark">Dark</option>
                                <option value="neutral">Neutral</option>
                                <option value="forest">Forest</option>
                                <option value="default">Default</option>
                                <option value="base">Base</option>
                            </select>
                        </div>
                    </div>

                     <div>
                        <h3 className="text-lg font-medium text-text-primary mb-3">Sharing</h3>
                        <div className="flex items-center justify-between py-2">
                            <label htmlFor="shareAnonymously" className="text-text-secondary">Share code anonymously by default</label>
                            <input
                                type="checkbox"
                                id="shareAnonymously"
                                checked={userSettings.shareAnonymously}
                                onChange={(e) => handleUpdateSettings({ shareAnonymously: e.target.checked })}
                                className="toggle toggle-primary"
                            />
                        </div>
                    </div>

                </div>
                <div className="p-4 border-t border-border flex justify-end">
                    <button onClick={() => setIsSettingsModalOpen(false)} className="btn btn-primary">Close</button>
                </div>
            </div>
        </div>
    );

    const ShareModal: React.FC = () => (
         <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-background rounded-lg shadow-xl w-full max-w-lg transform scale-95 animate-fade-in-up transition-all">
                <div className="flex justify-between items-center p-4 border-b border-border">
                    <h2 className="text-xl font-semibold text-text-primary flex items-center"><ShareIcon className="h-6 w-6 mr-2" /> Share Code</h2>
                    <button onClick={() => setIsShareModalOpen(false)} className="text-text-secondary hover:text-primary">
                        <XIcon className="h-6 w-6" />
                    </button>
                </div>
                <div className="p-6 space-y-4">
                    <p className="text-text-secondary">Share a direct link to your code and its explanation.</p>
                    <div className="flex">
                        <input
                            type="text"
                            readOnly
                            value={shareUrl || 'Generating link...'}
                            className="input input-bordered w-full bg-surface border-border focus:ring-primary focus:border-primary flex-grow text-text-primary"
                        />
                        <button
                            onClick={() => shareUrl && handleCopyCode(shareUrl)}
                            disabled={!shareUrl || copyStatus === 'copied'}
                            className="ml-2 btn btn-primary flex-shrink-0"
                        >
                            {copyStatus === 'copied' ? <CheckCircleIcon className="h-5 w-5" /> : <ClipboardCopyIcon className="h-5 w-5" />}
                        </button>
                    </div>
                    {shareUrl.startsWith('Error') && <p className="text-red-500 text-sm mt-2">{shareUrl}</p>}
                    <div className="flex items-center justify-between mt-4">
                        <label htmlFor="shareAnonymouslyToggle" className="text-text-secondary">Share anonymously (no user data attached)</label>
                        <input
                            type="checkbox"
                            id="shareAnonymouslyToggle"
                            checked={userSettings.shareAnonymously}
                            onChange={(e) => handleUpdateSettings({ shareAnonymously: e.target.checked })}
                            className="toggle toggle-primary"
                        />
                    </div>
                </div>
                <div className="p-4 border-t border-border flex justify-end">
                    <button onClick={() => setIsShareModalOpen(false)} className="btn btn-secondary">Close</button>
                </div>
            </div>
        </div>
    );

    const FeedbackModal: React.FC = () => (
         <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-background rounded-lg shadow-xl w-full max-w-md transform scale-95 animate-fade-in-up transition-all">
                <div className="flex justify-between items-center p-4 border-b border-border">
                    <h2 className="text-xl font-semibold text-text-primary flex items-center"><ChatAlt2Icon className="h-6 w-6 mr-2" /> Provide Feedback</h2>
                    <button onClick={() => setIsFeedbackModalOpen(false)} className="text-text-secondary hover:text-primary">
                        <XIcon className="h-6 w-6" />
                    </button>
                </div>
                <div className="p-6 space-y-4">
                    <p className="text-text-secondary">We'd love to hear your thoughts on the AI Code Explainer!</p>
                    <div>
                        <label className="block text-sm font-medium text-text-primary mb-1">Rating</label>
                        <div className="flex space-x-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                                <StarIcon
                                    key={star}
                                    className={`h-7 w-7 cursor-pointer transition-colors ${feedbackRating >= star ? 'text-yellow-400' : 'text-gray-400'}`}
                                    onClick={() => setFeedbackRating(star)}
                                />
                            ))}
                        </div>
                    </div>
                    <div>
                        <label htmlFor="feedbackComment" className="block text-sm font-medium text-text-primary mb-1">Your Comments</label>
                        <textarea
                            id="feedbackComment"
                            value={feedbackComment}
                            onChange={(e) => setFeedbackComment(e.target.value)}
                            rows={5}
                            className="textarea textarea-bordered w-full bg-surface border-border text-text-primary focus:ring-primary focus:border-primary"
                            placeholder="What do you like? What could be improved?"
                        />
                    </div>
                </div>
                <div className="p-4 border-t border-border flex justify-end space-x-2">
                    <button onClick={() => setIsFeedbackModalOpen(false)} className="btn btn-secondary">Cancel</button>
                    <button
                        onClick={() => {
                            // Simulate sending feedback
                            console.log('Feedback submitted:', { rating: feedbackRating, comment: feedbackComment });
                            showNotification('success', 'Thank you for your feedback!');
                            setIsFeedbackModalOpen(false);
                            setFeedbackRating(0);
                            setFeedbackComment('');
                        }}
                        disabled={feedbackRating === 0 && !feedbackComment.trim()}
                        className="btn btn-primary"
                    >
                        Submit Feedback
                    </button>
                </div>
            </div>
        </div>
    );

    const CodeEditor = useMemo(() => {
        return (
            <div className="relative flex-grow bg-surface border border-border rounded-md focus-within:ring-2 focus-within:ring-primary overflow-hidden">
                {userSettings.enableLineNumbers && (
                    <div className="absolute left-0 top-0 bottom-0 w-8 bg-background-light text-text-secondary text-right pr-1 pt-4 pb-4 overflow-hidden select-none z-0" style={{ fontSize: `${userSettings.codeFontSize}px`, lineHeight: `${userSettings.codeFontSize * 1.5}px` }}>
                        {code.split('\n').map((_, i) => (
                            <span key={i} className="block leading-snug">{i + 1}</span>
                        ))}
                    </div>
                )}
                <textarea
                    ref={textareaRef}
                    id="code-input"
                    value={code}
                    onChange={handleCodeChange}
                    onScroll={handleScroll}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    placeholder="Paste your code here..."
                    spellCheck="false"
                    style={{ fontSize: `${userSettings.codeFontSize}px`, lineHeight: `${userSettings.codeFontSize * 1.5}px`, paddingLeft: userSettings.enableLineNumbers ? '3.5rem' : '1rem' }}
                    className={`absolute inset-0 w-full h-full p-4 bg-transparent resize-none font-mono text-sm text-transparent caret-primary outline-none z-10 ${codeDragActive ? 'border-dashed border-2 border-primary' : ''}`}
                />
                <pre 
                    ref={preRef}
                    aria-hidden="true"
                    style={{ fontSize: `${userSettings.codeFontSize}px`, lineHeight: `${userSettings.codeFontSize * 1.5}px`, paddingLeft: userSettings.enableLineNumbers ? '3.5rem' : '1rem' }}
                    className="absolute inset-0 w-full h-full p-4 font-mono text-sm text-text-primary pointer-events-none z-0 whitespace-pre-wrap overflow-auto no-scrollbar"
                    dangerouslySetInnerHTML={{ __html: highlightedCode + '\n' }}
                />
                 {codeDragActive && (
                    <div className="absolute inset-0 bg-primary bg-opacity-20 backdrop-blur-sm flex items-center justify-center z-20 pointer-events-none">
                        <p className="text-white text-lg font-bold flex items-center"><UploadIcon className="h-6 w-6 mr-2"/> Drop code file here</p>
                    </div>
                )}
            </div>
        );
    }, [code, highlightedCode, handleCodeChange, handleScroll, userSettings.codeFontSize, userSettings.enableLineNumbers, codeDragActive, handleDragOver, handleDragLeave, handleDrop]);


    return (
        <div className="h-full flex flex-col p-4 sm:p-6 lg:p-8 text-text-primary relative transition-all duration-300">
            <div className="absolute bottom-6 right-6 z-50 flex flex-col items-end space-y-3">
                {notifications.map((n) => <NotificationToast key={n.id} notification={n} />)}
            </div>
            {isSettingsModalOpen && <SettingsModal />}
            {isShareModalOpen && <ShareModal />}
            {isFeedbackModalOpen && <FeedbackModal />}

            <header className="mb-6 flex-shrink-0 flex items-center justify-between">
                <div className="flex items-center">
                    <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="mr-3 p-2 rounded-md hover:bg-surface-hover transition-colors text-text-secondary">
                        {isSidebarOpen ? <ChevronLeftIcon className="h-6 w-6" /> : <ChevronRightIcon className="h-6 w-6" />}
                    </button>
                    <h1 className="text-3xl font-bold flex items-center">
                        <CpuChipIcon className="h-8 w-8 text-primary" />
                        <span className="ml-3">AI Code Explainer</span>
                        <span className="text-sm font-normal text-text-secondary ml-3 hidden sm:inline-block">/ {currentCodeFileName}</span>
                    </h1>
                </div>
                <div className="flex items-center space-x-3">
                    <button onClick={() => setIsFeedbackModalOpen(true)} className="btn btn-ghost btn-sm text-text-secondary hidden sm:flex items-center">
                        <ChatAlt2Icon className="h-5 w-5 mr-2" /> Feedback
                    </button>
                    <button onClick={() => setIsSettingsModalOpen(true)} className="btn btn-ghost btn-sm text-text-secondary">
                        <CogIcon className="h-5 w-5" /> <span className="hidden sm:inline ml-2">Settings</span>
                    </button>
                    <button onClick={handleShare} disabled={!explanation} className="btn btn-ghost btn-sm text-text-secondary">
                        <ShareIcon className="h-5 w-5" /> <span className="hidden sm:inline ml-2">Share</span>
                    </button>
                </div>
            </header>

            <div className="flex-grow grid grid-cols-1 md:grid-cols-2 gap-6 min-h-0 relative">
                
                {/* Left Column: Code Input */}
                <div className="flex flex-col min-h-0 md:col-span-1">
                    <label htmlFor="code-input" className="text-sm font-medium text-text-secondary mb-2">Your Code</label>
                    {CodeEditor}
                    <div className="mt-4 flex-shrink-0 flex items-center space-x-2">
                        <button
                            onClick={() => handleExplain(code)}
                            disabled={isLoading}
                            className="btn-primary flex-grow flex items-center justify-center px-6 py-3"
                        >
                            {isLoading ? <LoadingSpinner/> : <><AcademicCapIcon className="h-5 w-5 mr-2"/> Analyze Code</>}
                        </button>
                        <button onClick={() => handleSaveSnippet(prompt('Enter a name for this snippet:', currentCodeFileName.replace(/\.js$/, '')) || currentCodeFileName, code)} disabled={!code.trim()} className="btn btn-secondary px-3 py-2">
                            <SaveIcon className="h-5 w-5" />
                        </button>
                        <button onClick={handleExportCode} disabled={!code.trim()} className="btn btn-secondary px-3 py-2">
                             <DownloadIcon className="h-5 w-5" />
                        </button>
                        <label htmlFor="import-code-file" className="btn btn-secondary px-3 py-2 cursor-pointer">
                            <UploadIcon className="h-5 w-5" />
                            <input type="file" id="import-code-file" accept=".js,.ts,.jsx,.tsx,.txt" onChange={handleImportCode} className="hidden" />
                        </label>
                    </div>
                     <div className="mt-2 flex-shrink-0 flex items-center space-x-2">
                        <button
                            onClick={() => {
                                setIsComparisonMode(!isComparisonMode);
                                if (!isComparisonMode) { // Just enabled comparison mode
                                    setComparisonCode('');
                                    setComparisonExplanation(null);
                                    setComparisonMermaidCode('');
                                    setActiveTab('summary');
                                    showNotification('info', 'Comparison mode enabled. Paste code into the right panel to compare.');
                                } else { // Just disabled comparison mode
                                    setDiffResult(null);
                                    showNotification('info', 'Comparison mode disabled.');
                                }
                            }}
                            className={`btn-tertiary w-full flex items-center justify-center px-6 py-3 ${isComparisonMode ? 'bg-red-500 hover:bg-red-600 text-white' : ''}`}
                        >
                            <CodeIcon className="h-5 w-5 mr-2" /> {isComparisonMode ? 'Exit Comparison Mode' : 'Compare with another snippet'}
                        </button>
                    </div>
                </div>

                {/* Right Column: AI Analysis / Comparison Code Input */}
                {isComparisonMode ? (
                    <div className="flex flex-col min-h-0 md:col-span-1">
                        <label htmlFor="comparison-code-input" className="text-sm font-medium text-text-secondary mb-2">Comparison Code</label>
                        <div className="relative flex-grow bg-surface border border-border rounded-md focus-within:ring-2 focus-within:ring-primary overflow-hidden">
                            {userSettings.enableLineNumbers && (
                                <div className="absolute left-0 top-0 bottom-0 w-8 bg-background-light text-text-secondary text-right pr-1 pt-4 pb-4 overflow-hidden select-none z-0" style={{ fontSize: `${userSettings.codeFontSize}px`, lineHeight: `${userSettings.codeFontSize * 1.5}px` }}>
                                    {comparisonCode.split('\n').map((_, i) => (
                                        <span key={i} className="block leading-snug">{i + 1}</span>
                                    ))}
                                </div>
                            )}
                            <textarea
                                id="comparison-code-input"
                                value={comparisonCode}
                                onChange={(e) => setComparisonCode(e.target.value)}
                                placeholder="Paste code to compare here..."
                                spellCheck="false"
                                style={{ fontSize: `${userSettings.codeFontSize}px`, lineHeight: `${userSettings.codeFontSize * 1.5}px`, paddingLeft: userSettings.enableLineNumbers ? '3.5rem' : '1rem' }}
                                className="absolute inset-0 w-full h-full p-4 bg-transparent resize-none font-mono text-sm text-transparent caret-primary outline-none z-10"
                            />
                            <pre 
                                aria-hidden="true"
                                style={{ fontSize: `${userSettings.codeFontSize}px`, lineHeight: `${userSettings.codeFontSize * 1.5}px`, paddingLeft: userSettings.enableLineNumbers ? '3.5rem' : '1rem' }}
                                className="absolute inset-0 w-full h-full p-4 font-mono text-sm text-text-primary pointer-events-none z-0 whitespace-pre-wrap overflow-auto no-scrollbar"
                                dangerouslySetInnerHTML={{ __html: highlightedComparisonCode + '\n' }}
                            />
                        </div>
                         <div className="mt-4 flex-shrink-0">
                            <button
                                onClick={() => handleExplain(comparisonCode, true)}
                                disabled={isComparisonLoading}
                                className="btn-primary w-full flex items-center justify-center px-6 py-3"
                            >
                                {isComparisonLoading ? <LoadingSpinner/> : 'Analyze Comparison Code'}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-col min-h-0 md:col-span-1">
                        <label className="text-sm font-medium text-text-secondary mb-2">AI Analysis</label>
                        <div className="relative flex-grow flex flex-col bg-surface border border-border rounded-md overflow-hidden">
                            <div className="flex-shrink-0 flex border-b border-border">
                               {(['summary', 'lineByLine', 'complexity', 'suggestions', 'flowchart', 'versions'] as ExplanationTab[]).map(tab => (
                                   <button key={tab} onClick={() => setActiveTab(tab)} disabled={!explanation && tab !== 'versions'}
                                    className={`px-4 py-2 text-sm font-medium capitalize transition-colors ${activeTab === tab ? 'bg-background text-primary font-semibold' : 'text-text-secondary hover:bg-gray-100 dark:hover:bg-slate-700 disabled:text-gray-400 dark:disabled:text-slate-500'}`}>
                                       {tab.replace(/([A-Z])/g, ' $1')}
                                   </button>
                               ))}
                            </div>
                            <div className="p-4 flex-grow overflow-y-auto">
                                {isLoading && <div className="flex items-center justify-center h-full"><LoadingSpinner /></div>}
                                {error && <p className="text-red-500">{error}</p>}
                                {explanation && !isLoading && !error && renderTabContent()}
                                {!isLoading && !explanation && !error && activeTab !== 'versions' && <div className="text-text-secondary h-full flex items-center justify-center">The analysis will appear here.</div>}
                                {activeTab === 'versions' && !isLoading && !error && renderTabContent()}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Sidebar for Saved Snippets and History */}
            <div className={`fixed top-0 left-0 h-full w-80 bg-background-light shadow-xl z-40 transition-transform duration-300 ease-in-out border-r border-border
                ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
                <div className="flex flex-col h-full">
                    <div className="p-4 border-b border-border flex items-center justify-between">
                        <h2 className="text-xl font-semibold text-text-primary">Workspace</h2>
                        <button onClick={() => setIsSidebarOpen(false)} className="text-text-secondary hover:text-primary p-1">
                            <XIcon className="h-6 w-6" />
                        </button>
                    </div>
                    <div className="p-4 border-b border-border">
                        <input
                            type="text"
                            placeholder="Search snippets or history..."
                            className="input input-bordered w-full bg-surface border-border text-text-primary focus:ring-primary focus:border-primary"
                            value={searchTerm}
                            onChange={(e) => handleSearch(e.target.value)}
                        />
                    </div>
                    <div className="flex-shrink-0 flex border-b border-border">
                        <button onClick={() => setSidebarTab('snippets')}
                                className={`px-4 py-2 text-sm font-medium flex-grow transition-colors ${sidebarTab === 'snippets' ? 'bg-background text-primary font-semibold' : 'text-text-secondary hover:bg-gray-100 dark:hover:bg-slate-700'}`}>
                            <BookmarkIcon className="h-4 w-4 mr-2" /> Saved Snippets
                        </button>
                        <button onClick={() => setSidebarTab('history')}
                                className={`px-4 py-2 text-sm font-medium flex-grow transition-colors ${sidebarTab === 'history' ? 'bg-background text-primary font-semibold' : 'text-text-secondary hover:bg-gray-100 dark:hover:bg-slate-700'}`}>
                            <HistoryIcon className="h-4 w-4 mr-2" /> History
                        </button>
                    </div>
                    <div className="flex-grow overflow-y-auto p-4 space-y-3">
                        {searchTerm && searchResults.length > 0 ? (
                            searchResults.map((item: any) => (
                                <div key={item.id} className="p-3 bg-background rounded-md border border-border hover:bg-surface-hover cursor-pointer"
                                    onClick={() => 'code' in item ? handleLoadSnippet(item as SavedSnippet) : handleLoadHistoryItem(item as ExplanationHistoryItem)}>
                                    <p className="font-semibold text-text-primary">{item.name || item.title}</p>
                                    <p className="text-xs text-text-secondary line-clamp-2">{item.code}</p>
                                </div>
                            ))
                        ) : searchTerm && searchResults.length === 0 ? (
                            <div className="text-text-secondary text-center py-4">No results found for "{searchTerm}".</div>
                        ) : (
                            sidebarTab === 'snippets' ? (
                                savedSnippets.length > 0 ? (
                                    savedSnippets.map(snippet => (
                                        <div key={snippet.id} className={`p-3 rounded-md border cursor-pointer ${activeSnippetId === snippet.id ? 'border-primary bg-primary-light' : 'border-border bg-background hover:bg-surface-hover'}`}
                                             onClick={() => handleLoadSnippet(snippet)}>
                                            <div className="flex justify-between items-center mb-1">
                                                <p className="font-semibold text-text-primary">{snippet.name}</p>
                                                <span className="text-xs text-text-secondary">{new Date(snippet.timestamp).toLocaleDateString()}</span>
                                            </div>
                                            <p className="text-xs text-text-secondary line-clamp-2">{snippet.code}</p>
                                            <div className="flex flex-wrap gap-1 mt-2">
                                                {snippet.tags.map((tag, i) => <span key={i} className="badge badge-outline badge-sm">{tag}</span>)}
                                            </div>
                                            <button onClick={(e) => { e.stopPropagation(); handleDeleteSnippet(snippet.id); }} className="text-red-500 hover:text-red-700 text-xs mt-2 flex items-center">
                                                <TrashIcon className="h-3 w-3 mr-1" /> Delete
                                            </button>
                                        </div>
                                    ))
                                ) : (
                                    <div className="text-text-secondary text-center py-4">No saved snippets. Click the <SaveIcon className="h-4 w-4 inline-block mx-1" /> button to save.</div>
                                )
                            ) : (
                                explanationHistory.length > 0 ? (
                                    explanationHistory.map(item => (
                                        <div key={item.id} className={`p-3 rounded-md border cursor-pointer ${activeHistoryItemId === item.id ? 'border-primary bg-primary-light' : 'border-border bg-background hover:bg-surface-hover'}`}
                                             onClick={() => handleLoadHistoryItem(item)}>
                                            <div className="flex justify-between items-center mb-1">
                                                <p className="font-semibold text-text-primary">{item.title}</p>
                                                <span className="text-xs text-text-secondary">{new Date(item.timestamp).toLocaleString()}</span>
                                            </div>
                                            <p className="text-xs text-text-secondary line-clamp-2">{item.code}</p>
                                            <button onClick={(e) => { e.stopPropagation(); handleDeleteHistoryItem(item.id); }} className="text-red-500 hover:text-red-700 text-xs mt-2 flex items-center">
                                                <TrashIcon className="h-3 w-3 mr-1" /> Delete
                                            </button>
                                        </div>
                                    ))
                                ) : (
                                    <div className="text-text-secondary text-center py-4">No explanation history. Analyze some code to see history items here.</div>
                                )
                            )
                        )}
                    </div>
                     <div className="p-4 border-t border-border flex-shrink-0">
                        {sidebarTab === 'history' && (
                            <button onClick={() => { setExplanationHistory([]); showNotification('info', 'History cleared.'); }} className="btn btn-sm btn-outline btn-error w-full">Clear All History</button>
                        )}
                        {sidebarTab === 'snippets' && (
                            <button onClick={() => { setSavedSnippets([]); showNotification('info', 'All snippets deleted.'); }} className="btn btn-sm btn-outline btn-error w-full">Delete All Snippets</button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};