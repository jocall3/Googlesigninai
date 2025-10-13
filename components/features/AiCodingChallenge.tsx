import React, { useState, useCallback, useEffect, useRef, useMemo, createContext, useContext } from 'react';
import { generateCodingChallengeStream } from '../../services/index.ts';
import { BeakerIcon, HistoryIcon, CogIcon, CodeIcon, PlayIcon, RefreshIcon, CheckCircleIcon, XCircleIcon, InfoIcon, DocumentIcon, SaveIcon, TrashIcon, PlusIcon, StarIcon, LightBulbIcon, ClockIcon, UsersIcon, ChartBarIcon, SettingsIcon, SearchIcon, UploadIcon, DownloadIcon, AlertTriangleIcon, LayoutGridIcon, MenuIcon, ChevronDownIcon, ChevronUpIcon, UserIcon, Share2Icon, MessageSquareIcon, EyeIcon, BookmarkIcon, GitForkIcon, ZapIcon, DatabaseIcon, ShieldCheckIcon, SunIcon, MoonIcon, TerminalIcon, AlignLeftIcon, ColumnsIcon, BellIcon, KeyIcon } from '../icons.tsx'; // Expanded icon set
import { LoadingSpinner, Button, Modal, Tooltip, Dropdown, Tabs, TabPanel, Input, Textarea, Checkbox, RadioGroup, RadioOption, Select, Alert, ProgressBar, Pagination, SortableTable, ToggleSwitch } from '../shared/index.ts'; // Expanded shared components
import { MarkdownRenderer } from '../shared/index.ts';

// --- Global Context for User Preferences (to demonstrate more complex state management) ---
interface AppContextType {
    userSettings: UserSettings;
    updateUserSettings: (newSettings: Partial<UserSettings>) => void;
    availableLanguages: string[];
    availableTopics: string[];
    logActivity: (message: string, type?: 'info' | 'warn' | 'error' | 'success') => void;
    currentTheme: 'light' | 'dark' | 'synthwave84';
    toggleTheme: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const useAppContext = () => {
    const context = useContext(AppContext);
    if (context === undefined) {
        throw new Error('useAppContext must be used within an AppProvider');
    }
    return context;
};

// --- Helper Types for Expanded Features ---
interface ChallengeDetail {
    id: string;
    title: string;
    description: string;
    difficulty: 'easy' | 'medium' | 'hard' | 'expert';
    topic: string;
    estimatedTimeMinutes: number;
    tags: string[];
    exampleTests: { id: string; input: string; output: string; description?: string }[];
    hiddenTests: { id: string; input: string; output: string; description?: string }[]; // New: Hidden tests for evaluation
    constraints: string[];
    problemStatementMarkdown: string; // The full markdown, including description, examples, constraints
    generatedAt: string;
    lastModifiedAt: string;
    version: number;
    authorId?: string; // For admin-created or shared challenges
    reviewStatus?: 'pending' | 'approved' | 'rejected'; // For admin/community challenges
    solutionTemplate: { language: string; code: string }[];
    metadata: {
        sourceAIModel: string;
        generationSeed?: string;
        complexityMetrics?: {
            cognitiveComplexity: number;
            cyclomaticComplexity: number;
            linesOfCode: number;
            testCaseCoverage?: number;
        };
        modelConfig?: {
            temperature: number;
            topP: number;
            maxTokens: number;
        };
        promptHash?: string;
    };
}

interface UserProfile {
    userId: string;
    username: string;
    email: string;
    memberSince: string;
    totalChallengesCompleted: number;
    preferredDifficulty: ChallengeDetail['difficulty'][];
    preferredTopics: string[];
    totalCodeSubmissions: number;
    averagePassRate: number;
    lastActive: string;
    bio: string;
    achievements: string[];
}

interface ChallengeHistoryItem extends ChallengeDetail {
    completed: boolean;
    submissionAttempts: number;
    lastAttemptDate?: string;
    userCodeSubmissions: {
        id: string;
        code: string;
        language: string;
        evaluationResult: CodeEvaluationResult;
        timestamp: string;
        durationSeconds: number;
        isBestSubmission: boolean;
    }[];
    currentDraftCode: { language: string; code: string; lastSaved: string }[];
    notes: string;
    rating?: number; // User rating 1-5 stars
    favorited: boolean;
    timeSpentSeconds: number; // Cumulative time spent on this challenge
}

interface UserSettings {
    preferredLanguages: string[];
    defaultDifficulty: 'easy' | 'medium' | 'hard';
    autoSaveChallenges: boolean;
    streamDelayMs: number;
    codeEditorTheme: 'light' | 'dark' | 'synthwave84';
    fontSizePx: number;
    enableSmartHints: boolean;
    autoFormatCode: boolean;
    showLineNumbers: boolean;
    tabSize: number;
    enableAutocomplete: boolean;
    challengeGenerationTimeoutSec: number;
    autoSwitchToEditorAfterGeneration: boolean;
    historyPageSize: number;
    enableActivityLog: boolean;
    defaultChallengeGenerationMode: 'strict' | 'flexible' | 'creative';
    notificationLevel: 'all' | 'critical' | 'none';
    aiModelPreference: 'gpt-4o' | 'claude-3-opus' | 'gemini-1.5-pro';
    apiKeys: {
        aiService?: string;
        github?: string;
    };
    enableKeyboardShortcuts: boolean;
    uiScaleFactor: 'small' | 'medium' | 'large';
    enableCodeSharing: boolean;
    debugMode: boolean;
    challengeTemplateVersion: string;
}

interface CodeEvaluationResult {
    passed: boolean;
    testCases: Array<{
        id: string; // New: Test case ID
        type: 'example' | 'hidden'; // New: Test case type
        input: string;
        expectedOutput: string;
        actualOutput: string;
        passed: boolean;
        message?: string;
        runtimeMs?: number;
        memoryBytes?: number;
    }>;
    executionTimeMs: number;
    memoryUsageKb: number;
    language: string;
    timestamp: string;
    compilerOutput?: string;
    errorDetails?: string;
    hintsProvided?: string[]; // If smart hints are enabled
    staticAnalysisResult?: {
        issuesFound: number;
        severityLevel: 'low' | 'medium' | 'high';
        reportLink: string;
    };
}

interface ActivityLogItem {
    id: string;
    timestamp: string;
    message: string;
    type: 'info' | 'warn' | 'error' | 'success';
    details?: any; // For structured logging
}

interface GenerationMetrics {
    totalGenerations: number;
    avgGenerationTimeMs: number;
    failedGenerations: number;
    topicsGenerated: { [topic: string]: number };
    difficultiesGenerated: { [difficulty: string]: number };
    languagesGenerated: { [lang: string]: number };
    aiModelUsage: { [model: string]: number };
    averagePromptTokens: number;
    averageCompletionTokens: number;
}

interface AdminChallengeDefinition {
    id: string;
    title: string;
    difficulty: 'easy' | 'medium' | 'hard' | 'expert';
    topic: string;
    tags: string[];
    problemStatement: string; // Full markdown
    solutionTemplates: { language: string; code: string }[];
    createdAt: string;
    createdBy: string;
    lastUpdatedAt: string;
    approved: boolean;
    reviewComments: string;
    version: number;
}

interface UserManagementEntry {
    userId: string;
    username: string;
    email: string;
    role: 'user' | 'admin' | 'moderator';
    status: 'active' | 'suspended' | 'pending';
    lastLogin: string;
    challengesCreated: number;
    totalSubmissions: number;
}

// --- Simulated Data for Demonstration ---
const generateUniqueId = (): string => `id-${Math.random().toString(36).substring(2, 15)}-${Math.random().toString(36).substring(2, 15)}`;

const defaultChallengeDetail: ChallengeDetail = {
    id: 'initial-challenge-001',
    title: 'Implement a Basic Event Emitter',
    description: 'Create an `EventEmitter` class that supports `on`, `emit`, and `off` methods. It should be able to register multiple listeners for an event and invoke them when the event is emitted.',
    difficulty: 'medium',
    topic: 'Design Patterns',
    estimatedTimeMinutes: 45,
    tags: ['javascript', 'typescript', 'design-patterns', 'events', 'oop'],
    exampleTests: [
        { id: generateUniqueId(), input: 'emitter.on("test", () => console.log("listener 1")); emitter.emit("test");', output: 'listener 1', description: 'Basic event emission' },
        { id: generateUniqueId(), input: 'let count = 0; const listener = () => count++; emitter.on("count", listener); emitter.emit("count"); emitter.off("count", listener); emitter.emit("count"); console.log(count);', output: '1', description: 'Listener removal' }
    ],
    hiddenTests: [
        { id: generateUniqueId(), input: 'const e = new EventEmitter(); let c=0; e.on("a",()=>c++); e.emit("a"); e.emit("a"); console.log(c);', output: '2', description: 'Multiple emissions' },
        { id: generateUniqueId(), input: 'const e = new EventEmitter(); let c=0; e.on("b",()=>c++); e.off("b",()=>{}); e.emit("b"); console.log(c);', output: '0', description: 'Remove non-existent listener' }
    ],
    constraints: ['Your solution must be a single class.', 'No external libraries allowed.', 'Must handle multiple arguments for emit.'],
    problemStatementMarkdown: `# Implement a Basic Event Emitter\n\n**Difficulty:** Medium | **Topic:** Design Patterns | **Estimated Time:** 45 minutes | **Tags:** javascript, typescript, design-patterns, events, oop\n\n## Description\nCreate an \`EventEmitter\` class that supports \`on\`, \`emit\`, and \`off\` methods. It should be able to register multiple listeners for an event and invoke them when the event is emitted.\n\n### Methods:\n- \`on(eventName, listener)\`: Registers a \`listener\` function for the given \`eventName\`.\n- \`emit(eventName, ...args)\`: Invokes all listeners registered for \`eventName\`, passing \`...args\` to them.\n- \`off(eventName, listener)\`: Removes the specific \`listener\` for the given \`eventName\`.\n\n## Constraints\n- Your solution must be a single class.\n- No external libraries allowed.\n- Must handle multiple arguments for emit.\n\n## Example Tests\n- Input: \`emitter.on("test", () => console.log("listener 1")); emitter.emit("test");\` - Output: \`listener 1\` - Description: Basic event emission\n- Input: \`let count = 0; const listener = () => count++; emitter.on("count", listener); emitter.emit("count"); emitter.off("count", listener); emitter.emit("count"); console.log(count);\` - Output: \`1\` - Description: Listener removal\n\n## Hidden Tests (for evaluation only)\n- Input: \`const e = new EventEmitter(); let c=0; e.on("a",()=>c++); e.emit("a"); e.emit("a"); console.log(c);\` - Output: \`2\` - Description: Multiple emissions\n- Input: \`const e = new EventEmitter(); let c=0; e.on("b",()=>c++); e.off("b",()=>{}); e.emit("b"); console.log(c);\` - Output: \`0\` - Description: Remove non-existent listener\n\n## Solution Template\n\`\`\`javascript\nclass EventEmitter {\n  constructor() {\n    this.events = {};\n  }\n\n  on(eventName, listener) {\n    if (!this.events[eventName]) {\n      this.events[eventName] = [];\n    }\n    this.events[eventName].push(listener);\n  }\n\n  emit(eventName, ...args) {\n    if (this.events[eventName]) {\n      this.events[eventName].forEach(listener => {\n        listener(...args);\n      });\n    }\n  }\n\n  off(eventName, listener) {\n    if (this.events[eventName]) {\n      this.events[eventName] = this.events[eventName].filter(l => l !== listener);\n    }\n  }\n}\n\`\`\`\n\`\`\`python\nclass EventEmitter:\n    def __init__(self):\n        self.events = {}\n\n    def on(self, event_name, listener):\n        if event_name not in self.events:\n            self.events[event_name] = []\n        self.events[event_name].append(listener)\n\n    def emit(self, event_name, *args):\n        if event_name in self.events:\n            for listener in self.events[event_name]:\n                listener(*args)\n\n    def off(self, event_name, listener):\n        if event_name in self.events and listener in self.events[event_name]:\n            self.events[event_name].remove(listener)\n\`\`\`\n`,
    generatedAt: new Date().toISOString(),
    lastModifiedAt: new Date().toISOString(),
    version: 1,
    reviewStatus: 'approved',
    authorId: 'system',
    solutionTemplate: [
        { language: 'javascript', code: 'class EventEmitter {\n  constructor() {\n    this.events = {};\n  }\n\n  on(eventName, listener) {\n    if (!this.events[eventName]) {\n      this.events[eventName] = [];\n    }\n    this.events[eventName].push(listener);\n  }\n\n  emit(eventName, ...args) {\n    if (this.events[eventName]) {\n      this.events[eventName].forEach(listener => {\n        listener(...args);\n      });\n    }\n  }\n\n  off(eventName, listener) {\n    if (this.events[eventName]) {\n      this.events[eventName] = this.events[eventName].filter(l => l !== listener);\n    }\n  }\n}\n' },
        { language: 'python', code: 'class EventEmitter:\n    def __init__(self):\n        self.events = {}\n\n    def on(self, event_name, listener):\n        if event_name not in self.events:\n            self.events[event_name] = []\n        self.events[event_name].append(listener)\n\n    def emit(self, event_name, *args):\n        if event_name in self.events:\n            for listener in self.events[event_name]:\n                listener(*args)\n\n    def off(self, event_name, listener):\n        if event_name in self.events and listener in self.events[event_name]:\n            self.events[event_name].remove(listener)\n' }
    ],
    metadata: {
        sourceAIModel: 'GPT-4o',
        generationSeed: 'emitter-prototype-v1.2',
        complexityMetrics: {
            cognitiveComplexity: 12,
            cyclomaticComplexity: 6,
            linesOfCode: 35,
            testCaseCoverage: 0.8
        },
        modelConfig: { temperature: 0.7, topP: 0.9, maxTokens: 1024 },
        promptHash: 'abc123def456',
    }
};

const allAvailableLanguages = ['javascript', 'python', 'java', 'c++', 'go', 'rust', 'typescript', 'php', 'ruby', 'c#', 'kotlin', 'swift', 'haskell', 'scala'];
const allAvailableTopics = [
    'any', 'arrays', 'strings', 'linked lists', 'trees', 'graphs', 'dynamic programming',
    'backtracking', 'greedy algorithms', 'sorting', 'searching', 'stacks', 'queues',
    'hash tables', 'math', 'geometry', 'bitwise operations', 'concurrency', 'system design',
    'design patterns', 'object-oriented programming', 'functional programming', 'recursion',
    'bit manipulation', 'matrix', 'two pointers', 'sliding window', 'binary search',
    'memoization', 'data structures', 'algorithms', 'web development', 'game development',
    'machine learning', 'devops', 'security', 'database', 'networking'
];

const defaultUserSettings: UserSettings = {
    preferredLanguages: ['javascript', 'python'],
    defaultDifficulty: 'medium',
    autoSaveChallenges: true,
    streamDelayMs: 50,
    codeEditorTheme: 'dark',
    fontSizePx: 14,
    enableSmartHints: true,
    autoFormatCode: true,
    showLineNumbers: true,
    tabSize: 2,
    enableAutocomplete: true,
    challengeGenerationTimeoutSec: 60,
    autoSwitchToEditorAfterGeneration: true,
    historyPageSize: 10,
    enableActivityLog: true,
    defaultChallengeGenerationMode: 'flexible',
    notificationLevel: 'all',
    aiModelPreference: 'gpt-4o',
    apiKeys: {},
    enableKeyboardShortcuts: true,
    uiScaleFactor: 'medium',
    enableCodeSharing: false,
    debugMode: false,
    challengeTemplateVersion: 'v2.0',
};

const defaultUserProfile: UserProfile = {
    userId: 'user-001',
    username: 'GuestUser',
    email: 'guest@example.com',
    memberSince: new Date().toISOString(),
    totalChallengesCompleted: 0,
    preferredDifficulty: [],
    preferredTopics: [],
    totalCodeSubmissions: 0,
    averagePassRate: 0,
    lastActive: new Date().toISOString(),
    bio: 'A curious coder exploring AI-generated challenges.',
    achievements: ['First Challenge Generated'],
};

// --- Utility Functions ---

const parseChallengeMarkdown = (markdown: string): ChallengeDetail => {
    // This is a comprehensive parser trying to extract ALL fields from the markdown.
    // It assumes a specific markdown structure.
    const getId = () => generateUniqueId();
    const getTitle = (md: string) => md.match(/#+\s*(.*?)\n/)?.[1].trim() || 'Unnamed Challenge';
    const getDifficulty = (md: string) => (md.match(/Difficulty:\s*(\w+)/i)?.[1].toLowerCase() as ChallengeDetail['difficulty']) || 'medium';
    const getTopic = (md: string) => md.match(/Topic:\s*(.*?)(?:\s*\||$)/i)?.[1].trim() || 'General';
    const getEstimatedTime = (md: string) => parseInt(md.match(/Estimated Time:\s*(\d+)\s*minutes?/i)?.[1] || '60', 10);
    const getTags = (md: string) => (md.match(/Tags:\s*(.*?)(?:\s*\||$)/i)?.[1]?.split(',').map(tag => tag.trim()).filter(Boolean) || []);
    const getConstraints = (md: string) => (md.match(/## Constraints\n([\s\S]*?)(## Example Tests|## Hidden Tests|## Solution Template|$)/)?.[1] || '').split('\n').map(line => line.trim()).filter(Boolean);

    const extractTests = (section: string | undefined, type: 'example' | 'hidden'): { id: string; input: string; output: string; description?: string }[] => {
        if (!section) return [];
        const tests: { id: string; input: string; output: string; description?: string }[] = [];
        const lines = section.split('\n').filter(line => line.trim().startsWith('-'));
        lines.forEach(line => {
            const inputMatch = line.match(/- Input:\s*`(.*?)`/);
            const outputMatch = line.match(/- Output:\s*`(.*?)`/);
            const descMatch = line.match(/- Description:\s*(.*)/);
            if (inputMatch && outputMatch) {
                tests.push({
                    id: generateUniqueId(),
                    input: inputMatch[1],
                    output: outputMatch[1],
                    description: descMatch ? descMatch[1].trim() : undefined
                });
            }
        });
        return tests;
    };

    const descriptionSection = markdown.match(/## Description\n([\s\S]*?)(\n## Constraints|\n## Example Tests|\n## Hidden Tests|\n## Solution Template|$)/);
    const exampleTestsSection = markdown.match(/## Example Tests\n([\s\S]*?)(\n## Hidden Tests|\n## Solution Template|$)/);
    const hiddenTestsSection = markdown.match(/## Hidden Tests\n([\s\S]*?)(\n## Solution Template|$)/);
    const solutionTemplateSection = markdown.match(/## Solution Template\n([\s\S]*)/);

    const solutionTemplate: { language: string; code: string }[] = [];
    if (solutionTemplateSection) {
        const blocks = solutionTemplateSection[1].split('```').filter(Boolean);
        for (let i = 0; i < blocks.length; i += 2) {
            const langLine = blocks[i].trim();
            const codeBlock = blocks[i + 1] ? blocks[i + 1].trim() : '';
            const languageMatch = langLine.match(/(\w+)/);
            if (languageMatch) {
                solutionTemplate.push({ language: languageMatch[1], code: codeBlock });
            }
        }
    }

    const problemStatement = markdown;

    return {
        id: getId(),
        title: getTitle(markdown),
        description: descriptionSection ? descriptionSection[1].trim() : 'No description provided.',
        difficulty: getDifficulty(markdown),
        topic: getTopic(markdown),
        estimatedTimeMinutes: getEstimatedTime(markdown),
        tags: getTags(markdown),
        exampleTests: extractTests(exampleTestsSection?.[1], 'example'),
        hiddenTests: extractTests(hiddenTestsSection?.[1], 'hidden'),
        constraints: getConstraints(markdown),
        problemStatementMarkdown: problemStatement,
        generatedAt: new Date().toISOString(),
        lastModifiedAt: new Date().toISOString(),
        version: 1,
        authorId: 'AI',
        reviewStatus: 'approved',
        solutionTemplate: solutionTemplate.length > 0 ? solutionTemplate : defaultChallengeDetail.solutionTemplate,
        metadata: {
            sourceAIModel: 'GPT-4o',
            complexityMetrics: { cognitiveComplexity: Math.floor(Math.random() * 20) + 5, cyclomaticComplexity: Math.floor(Math.random() * 10) + 3, linesOfCode: Math.floor(Math.random() * 100) + 20, testCaseCoverage: Math.random() * 0.5 + 0.5 },
            modelConfig: { temperature: 0.7, topP: 0.9, maxTokens: 1024 },
            promptHash: generateUniqueId()
        }
    };
};

// --- App Provider for Global State and Theme ---
const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [userSettings, setUserSettings] = useState<UserSettings>(() => {
        try {
            const storedSettings = localStorage.getItem('userSettings');
            const parsedSettings = storedSettings ? JSON.parse(storedSettings) : {};
            return { ...defaultUserSettings, ...parsedSettings, apiKeys: { ...defaultUserSettings.apiKeys, ...parsedSettings.apiKeys } };
        } catch (e) {
            console.error('Failed to parse user settings from localStorage', e);
            return defaultUserSettings;
        }
    });
    const [activityLog, setActivityLog] = useState<ActivityLogItem[]>(() => {
        try {
            const storedLog = localStorage.getItem('activityLog');
            return storedLog ? JSON.parse(storedLog) : [];
        } catch (e) {
            console.error('Failed to parse activity log from localStorage', e);
            return [];
        }
    });
    const [currentTheme, setCurrentTheme] = useState<'light' | 'dark' | 'synthwave84'>(userSettings.codeEditorTheme);

    useEffect(() => {
        try {
            localStorage.setItem('userSettings', JSON.stringify(userSettings));
        } catch (e) {
            console.error('Failed to save user settings to localStorage', e);
        }
        setCurrentTheme(userSettings.codeEditorTheme);
    }, [userSettings]);

    useEffect(() => {
        if (userSettings.enableActivityLog) {
            try {
                localStorage.setItem('activityLog', JSON.stringify(activityLog));
            } catch (e) {
                console.error('Failed to save activity log to localStorage', e);
            }
        }
    }, [activityLog, userSettings.enableActivityLog]);

    const updateUserSettings = useCallback((newSettings: Partial<UserSettings>) => {
        setUserSettings(prevSettings => ({ ...prevSettings, ...newSettings }));
        logActivity('User settings updated.', 'info', { changes: newSettings });
    }, [setUserSettings]);

    const logActivity = useCallback((message: string, type: 'info' | 'warn' | 'error' | 'success' = 'info', details?: any) => {
        if (!userSettings.enableActivityLog) return;
        setActivityLog(prevLog => [
            { id: generateUniqueId(), timestamp: new Date().toISOString(), message, type, details },
            ...prevLog.slice(0, 499) // Keep last 500 logs
        ]);
        if (type === 'error' && userSettings.notificationLevel !== 'none') {
            console.error(`ACTIVITY LOG ERROR: ${message}`);
        } else if (type === 'warn' && userSettings.notificationLevel === 'all') {
            console.warn(`ACTIVITY LOG WARNING: ${message}`);
        } else if (type === 'success' && userSettings.notificationLevel === 'all') {
            console.log(`ACTIVITY LOG SUCCESS: ${message}`);
        }
    }, [userSettings.enableActivityLog, userSettings.notificationLevel]);

    const toggleTheme = useCallback(() => {
        setCurrentTheme(prevTheme => {
            const newTheme = prevTheme === 'dark' ? 'light' : 'dark';
            updateUserSettings({ codeEditorTheme: newTheme });
            return newTheme;
        });
    }, [updateUserSettings]);

    const contextValue = useMemo(() => ({
        userSettings,
        updateUserSettings,
        availableLanguages: allAvailableLanguages,
        availableTopics: allAvailableTopics,
        logActivity,
        currentTheme,
        toggleTheme,
    }), [userSettings, updateUserSettings, logActivity, currentTheme, toggleTheme]);

    return (
        <AppContext.Provider value={contextValue}>
            <div className={`app-theme-${currentTheme}`}>
                {children}
            </div>
        </AppContext.Provider>
    );
};

// --- Main Component ---
export const AiCodingChallenge: React.FC = () => {
    return (
        <AppProvider>
            <AiCodingChallengeContent />
        </AppProvider>
    );
};

const AiCodingChallengeContent: React.FC = () => {
    const { userSettings, updateUserSettings, availableLanguages, availableTopics, logActivity, currentTheme, toggleTheme } = useAppContext();

    const [challengeRawMarkdown, setChallengeRawMarkdown] = useState<string>('');
    const [currentChallengeDetail, setCurrentChallengeDetail] = useState<ChallengeDetail | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string>('');
    const [activeTab, setActiveTab] = useState<string>('challenge'); // 'challenge', 'history', 'editor', 'settings', 'admin', 'metrics', 'activity', 'profile'
    const [challengeHistory, setChallengeHistory] = useState<ChallengeHistoryItem[]>(() => {
        try {
            const storedHistory = localStorage.getItem('challengeHistory');
            return storedHistory ? JSON.parse(storedHistory) : [];
        } catch (e) {
            console.error('Failed to parse challenge history from localStorage', e);
            logActivity('Failed to load challenge history from local storage.', 'error', { error: e.message });
            return [];
        }
    });
    const [userProfile, setUserProfile] = useState<UserProfile>(() => {
        try {
            const storedProfile = localStorage.getItem('userProfile');
            return storedProfile ? { ...defaultUserProfile, ...JSON.parse(storedProfile) } : defaultUserProfile;
        } catch (e) {
            console.error('Failed to parse user profile from localStorage', e);
            logActivity('Failed to load user profile from local storage.', 'error', { error: e.message });
            return defaultUserProfile;
        }
    });
    const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
    const [isChallengeEditorModalOpen, setIsChallengeEditorModalOpen] = useState<boolean>(false);
    const [currentEditorChallenge, setCurrentEditorChallenge] = useState<ChallengeDetail | null>(null);
    const [editingUserCode, setEditingUserCode] = useState<string>('');
    const [selectedCodeLanguage, setSelectedCodeLanguage] = useState<string>(userSettings.preferredLanguages[0] || 'javascript');
    const [evaluationResult, setEvaluationResult] = useState<CodeEvaluationResult | null>(null);
    const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
    const [challengeGenerationParams, setChallengeGenerationParams] = useState<{ difficulty: string; topic: string; languages: string[]; mode: 'strict' | 'flexible' | 'creative'; model: string }>({
        difficulty: userSettings.defaultDifficulty,
        topic: 'any',
        languages: userSettings.preferredLanguages.length > 0 ? [userSettings.preferredLanguages[0]] : ['javascript'],
        mode: userSettings.defaultChallengeGenerationMode,
        model: userSettings.aiModelPreference,
    });
    const [isChallengeSavedNotificationVisible, setIsChallengeSavedNotificationVisible] = useState<boolean>(false);
    const [isChallengeDeletedNotificationVisible, setIsChallengeDeletedNotificationVisible] = useState<boolean>(false);
    const [isEvaluationSuccessNotificationVisible, setIsEvaluationSuccessNotificationVisible] = useState<boolean>(false);
    const [isEvaluationFailureNotificationVisible, setIsEvaluationFailureNotificationVisible] = useState<boolean>(false);
    const [isCustomChallengeSavedNotificationVisible, setIsCustomChallengeSavedNotificationVisible] = useState<boolean>(false);
    const streamControllerRef = useRef<AbortController | null>(null);
    const [generationMetrics, setGenerationMetrics] = useState<GenerationMetrics>(() => {
        try {
            const storedMetrics = localStorage.getItem('generationMetrics');
            return storedMetrics ? JSON.parse(storedMetrics) : {
                totalGenerations: 0, avgGenerationTimeMs: 0, failedGenerations: 0, topicsGenerated: {}, difficultiesGenerated: {},
                languagesGenerated: {}, aiModelUsage: {}, averagePromptTokens: 0, averageCompletionTokens: 0,
            };
        } catch (e) {
            console.error('Failed to parse generation metrics from localStorage', e);
            logActivity('Failed to load generation metrics from local storage.', 'error', { error: e.message });
            return {
                totalGenerations: 0, avgGenerationTimeMs: 0, failedGenerations: 0, topicsGenerated: {}, difficultiesGenerated: {},
                languagesGenerated: {}, aiModelUsage: {}, averagePromptTokens: 0, averageCompletionTokens: 0,
            };
        }
    });

    // Save history to localStorage whenever it changes
    useEffect(() => {
        if (userSettings.autoSaveChallenges) {
            try {
                localStorage.setItem('challengeHistory', JSON.stringify(challengeHistory));
                logActivity('Challenge history updated in local storage.', 'info');
            } catch (e) {
                console.error('Failed to save challenge history to localStorage', e);
                logActivity('Failed to save challenge history to local storage.', 'error', { error: e.message });
            }
        }
    }, [challengeHistory, userSettings.autoSaveChallenges, logActivity]);

    // Save generation metrics to localStorage whenever they change
    useEffect(() => {
        try {
            localStorage.setItem('generationMetrics', JSON.stringify(generationMetrics));
        } catch (e) {
            console.error('Failed to save generation metrics to localStorage', e);
            logActivity('Failed to save generation metrics to local storage.', 'error', { error: e.message });
        }
    }, [generationMetrics, logActivity]);

    // Save user profile to localStorage whenever it changes
    useEffect(() => {
        try {
            localStorage.setItem('userProfile', JSON.stringify(userProfile));
        } catch (e) {
            console.error('Failed to save user profile to localStorage', e);
            logActivity('Failed to save user profile to local storage.', 'error', { error: e.message });
        }
    }, [userProfile, logActivity]);

    // Update code editor language/params based on preferred languages/settings
    useEffect(() => {
        if (userSettings.preferredLanguages.length > 0 && !userSettings.preferredLanguages.includes(selectedCodeLanguage)) {
            setSelectedCodeLanguage(userSettings.preferredLanguages[0]);
        } else if (userSettings.preferredLanguages.length === 0 && selectedCodeLanguage !== 'javascript') {
            setSelectedCodeLanguage('javascript');
        }
        setChallengeGenerationParams(prev => ({
            ...prev,
            difficulty: userSettings.defaultDifficulty,
            languages: userSettings.preferredLanguages.length > 0 ? [userSettings.preferredLanguages[0]] : ['javascript'],
            mode: userSettings.defaultChallengeGenerationMode,
            model: userSettings.aiModelPreference,
        }));
    }, [userSettings.preferredLanguages, userSettings.defaultDifficulty, userSettings.defaultChallengeGenerationMode, userSettings.aiModelPreference, selectedCodeLanguage]);

    const saveChallengeToHistory = useCallback((challengeToSave: ChallengeDetail, userCodeSubmission?: { code: string; language: string; evaluationResult: CodeEvaluationResult; durationSeconds: number; timestamp: string }, notes?: string, timeSpent?: number) => {
        setChallengeHistory(prevHistory => {
            const existingIndex = prevHistory.findIndex(item => item.id === challengeToSave.id);
            let updatedSubmissions = userCodeSubmission
                ? [...(existingIndex !== -1 ? prevHistory[existingIndex].userCodeSubmissions : []), userCodeSubmission]
                : (existingIndex !== -1 ? prevHistory[existingIndex].userCodeSubmissions : []);

            if (userCodeSubmission && userCodeSubmission.evaluationResult.passed) {
                // Mark current submission as best if it's passing, or if it's better than previous best
                updatedSubmissions = updatedSubmissions.map(sub => ({ ...sub, isBestSubmission: false })); // Clear previous best
                const lastPassingSubmissionIndex = updatedSubmissions.length - 1; // Last one added is the current
                if (updatedSubmissions[lastPassingSubmissionIndex].evaluationResult.passed) {
                    updatedSubmissions[lastPassingSubmissionIndex].isBestSubmission = true;
                }
            }

            const currentDrafts = (existingIndex !== -1 ? prevHistory[existingIndex].currentDraftCode : []);
            const newDrafts = userCodeSubmission
                ? currentDrafts.map(draft =>
                    draft.language === selectedCodeLanguage ? { ...draft, code: editingUserCode, lastSaved: new Date().toISOString() } : draft
                )
                : currentDrafts;
            if (userCodeSubmission && !newDrafts.some(d => d.language === selectedCodeLanguage)) {
                newDrafts.push({ language: selectedCodeLanguage, code: editingUserCode, lastSaved: new Date().toISOString() });
            }

            const newItem: ChallengeHistoryItem = {
                ...challengeToSave,
                completed: userCodeSubmission?.evaluationResult.passed || (existingIndex !== -1 ? prevHistory[existingIndex].completed : false),
                submissionAttempts: updatedSubmissions.length,
                lastAttemptDate: userCodeSubmission ? new Date().toISOString() : (existingIndex !== -1 ? prevHistory[existingIndex].lastAttemptDate : undefined),
                userCodeSubmissions: updatedSubmissions,
                currentDraftCode: newDrafts,
                notes: notes || (existingIndex !== -1 ? prevHistory[existingIndex].notes : ''),
                favorited: (existingIndex !== -1 ? prevHistory[existingIndex].favorited : false),
                lastModifiedAt: new Date().toISOString(),
                version: challengeToSave.version,
                timeSpentSeconds: (existingIndex !== -1 ? prevHistory[existingIndex].timeSpentSeconds : 0) + (timeSpent || 0),
            };

            if (existingIndex !== -1) {
                const updatedHistory = [...prevHistory];
                updatedHistory[existingIndex] = newItem;
                logActivity(`Challenge "${challengeToSave.title}" history updated.`, 'info', { challengeId: challengeToSave.id, submissions: updatedSubmissions.length });
                return updatedHistory;
            } else {
                logActivity(`Challenge "${challengeToSave.title}" added to history.`, 'info', { challengeId: challengeToSave.id });
                return [newItem, ...prevHistory];
            }
        });

        // Update user profile metrics
        setUserProfile(prevProfile => {
            const newTotalSubmissions = prevProfile.totalCodeSubmissions + (userCodeSubmission ? 1 : 0);
            const newTotalCompleted = prevProfile.totalChallengesCompleted + (userCodeSubmission?.evaluationResult.passed && !challengeHistory.find(c => c.id === challengeToSave.id)?.completed ? 1 : 0);
            const allSubmissions = challengeHistory.flatMap(c => c.userCodeSubmissions);
            const totalPassing = allSubmissions.filter(s => s.evaluationResult?.passed).length;
            const newAveragePassRate = newTotalSubmissions > 0 ? (totalPassing / newTotalSubmissions) * 100 : 0;

            const updatedTopics = new Set([...prevProfile.preferredTopics, challengeToSave.topic]);
            const updatedDifficulties = new Set([...prevProfile.preferredDifficulty, challengeToSave.difficulty]);

            return {
                ...prevProfile,
                totalChallengesCompleted: newTotalCompleted,
                totalCodeSubmissions: newTotalSubmissions,
                averagePassRate: newAveragePassRate,
                lastActive: new Date().toISOString(),
                preferredTopics: Array.from(updatedTopics),
                preferredDifficulty: Array.from(updatedDifficulties),
            };
        });

        setIsChallengeSavedNotificationVisible(true);
        setTimeout(() => setIsChallengeSavedNotificationVisible(false), 3000);
    }, [editingUserCode, selectedCodeLanguage, challengeHistory, logActivity]);

    const handleGenerate = useCallback(async (params?: { difficulty?: string; topic?: string; languages?: string[]; mode?: 'strict' | 'flexible' | 'creative'; model?: string }) => {
        if (streamControllerRef.current) {
            streamControllerRef.current.abort();
            logActivity('Previous generation request aborted.', 'warn');
        }
        streamControllerRef.current = new AbortController();
        const signal = streamControllerRef.current.signal;
        const generationStartTime = Date.now();

        setIsLoading(true);
        setError('');
        setChallengeRawMarkdown('');
        setCurrentChallengeDetail(null);
        setEditingUserCode('');
        setEvaluationResult(null);

        const actualParams = params || challengeGenerationParams;
        const generationRequest = {
            difficulty: actualParams.difficulty,
            topic: actualParams.topic,
            languages: actualParams.languages,
            mode: actualParams.mode,
            model: actualParams.model,
            streamDelayMs: userSettings.streamDelayMs,
            timeout: userSettings.challengeGenerationTimeoutSec * 1000,
            templateVersion: userSettings.challengeTemplateVersion,
        };

        let generationTimeout: NodeJS.Timeout;
        if (userSettings.challengeGenerationTimeoutSec > 0) {
            generationTimeout = setTimeout(() => {
                if (streamControllerRef.current) {
                    streamControllerRef.current.abort();
                    setError('Challenge generation timed out.');
                    logActivity('Challenge generation timed out.', 'error', { params: actualParams });
                }
            }, userSettings.challengeGenerationTimeoutSec * 1000);
        }

        logActivity(`Starting new challenge generation for topic: "${actualParams.topic}", difficulty: "${actualParams.difficulty}", model: "${actualParams.model}".`, 'info', { params: actualParams });

        try {
            const stream = generateCodingChallengeStream(generationRequest, signal);
            let fullResponse = '';
            let promptTokens = 0; // Simulated
            let completionTokens = 0; // Simulated
            for await (const chunk of stream) {
                if (signal.aborted) {
                    logActivity('Challenge generation stream aborted.', 'warn');
                    break;
                }
                fullResponse += chunk;
                setChallengeRawMarkdown(fullResponse);
                completionTokens += 5; // Simulate token increment
            }
            clearTimeout(generationTimeout!);

            if (!signal.aborted && fullResponse) {
                const parsedChallenge = parseChallengeMarkdown(fullResponse);
                setCurrentChallengeDetail(parsedChallenge);
                if (userSettings.autoSaveChallenges) {
                    saveChallengeToHistory(parsedChallenge);
                }
                const initialCode = parsedChallenge.solutionTemplate.find(tpl => tpl.language === selectedCodeLanguage)?.code ||
                                   parsedChallenge.solutionTemplate[0]?.code ||
                                   '// Write your code here';
                setEditingUserCode(initialCode);
                if (userSettings.autoSwitchToEditorAfterGeneration) {
                    setActiveTab('editor');
                } else {
                    setActiveTab('challenge');
                }
                const generationEndTime = Date.now();
                const duration = generationEndTime - generationStartTime;
                setGenerationMetrics(prev => ({
                    ...prev,
                    totalGenerations: prev.totalGenerations + 1,
                    avgGenerationTimeMs: (prev.avgGenerationTimeMs * prev.totalGenerations + duration) / (prev.totalGenerations + 1),
                    topicsGenerated: { ...prev.topicsGenerated, [parsedChallenge.topic]: (prev.topicsGenerated[parsedChallenge.topic] || 0) + 1 },
                    difficultiesGenerated: { ...prev.difficultiesGenerated, [parsedChallenge.difficulty]: (prev.difficultiesGenerated[parsedChallenge.difficulty] || 0) + 1 },
                    languagesGenerated: { ...prev.languagesGenerated, [selectedCodeLanguage]: (prev.languagesGenerated[selectedCodeLanguage] || 0) + 1 },
                    aiModelUsage: { ...prev.aiModelUsage, [actualParams.model]: (prev.aiModelUsage[actualParams.model] || 0) + 1 },
                    averagePromptTokens: (prev.averagePromptTokens * prev.totalGenerations + (parsedChallenge.metadata.modelConfig?.maxTokens ? parsedChallenge.metadata.modelConfig.maxTokens / 2 : 100)) / (prev.totalGenerations + 1), // Simulating prompt tokens
                    averageCompletionTokens: (prev.averageCompletionTokens * prev.totalGenerations + completionTokens) / (prev.totalGenerations + 1),
                }));
                logActivity(`Challenge "${parsedChallenge.title}" generated successfully in ${duration}ms.`, 'success', { challengeId: parsedChallenge.id, duration });
            } else if (!signal.aborted && !fullResponse) {
                 setError('No challenge content received from AI.');
                 logActivity('No challenge content received from AI.', 'error', { params: actualParams });
                 setGenerationMetrics(prev => ({ ...prev, failedGenerations: prev.failedGenerations + 1 }));
            }
        } catch (err) {
            clearTimeout(generationTimeout!);
            if (signal.aborted) {
                logActivity('Generation stopped by user or timeout.', 'info');
                return;
            }
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
            setError(`Failed to generate challenge: ${errorMessage}`);
            setChallengeRawMarkdown('');
            setGenerationMetrics(prev => ({ ...prev, failedGenerations: prev.failedGenerations + 1 }));
            logActivity(`Challenge generation failed: ${errorMessage}`, 'error', { error: errorMessage, params: actualParams });
        } finally {
            setIsLoading(false);
            streamControllerRef.current = null;
        }
    }, [challengeGenerationParams, saveChallengeToHistory, userSettings.autoSaveChallenges, userSettings.streamDelayMs, userSettings.challengeGenerationTimeoutSec, userSettings.autoSwitchToEditorAfterGeneration, userSettings.challengeTemplateVersion, selectedCodeLanguage, logActivity]);

    const handleStopGeneration = useCallback(() => {
        if (streamControllerRef.current) {
            streamControllerRef.current.abort();
            setIsLoading(false);
            setError('Challenge generation stopped.');
            logActivity('Challenge generation stopped by user.', 'warn');
        }
    }, [logActivity]);

    const handleSelectChallengeFromHistory = useCallback((challengeId: string) => {
        const selected = challengeHistory.find(c => c.id === challengeId);
        if (selected) {
            setCurrentChallengeDetail(selected);
            setChallengeRawMarkdown(selected.problemStatementMarkdown);
            const draftCode = selected.currentDraftCode.find(draft => draft.language === selectedCodeLanguage);
            setEditingUserCode(draftCode?.code || selected.solutionTemplate.find(tpl => tpl.language === selectedCodeLanguage)?.code || '// Write your code here');
            setEvaluationResult(selected.userCodeSubmissions.slice().sort((a,b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0]?.evaluationResult || null); // Load latest evaluation
            setActiveTab('challenge');
            logActivity(`Loaded challenge "${selected.title}" from history.`, 'info', { challengeId: selected.id });
        }
    }, [challengeHistory, selectedCodeLanguage, logActivity]);

    const handleDeleteChallengeFromHistory = useCallback((challengeId: string) => {
        setChallengeHistory(prevHistory => {
            const deletedChallenge = prevHistory.find(c => c.id === challengeId);
            if (deletedChallenge) {
                logActivity(`Challenge "${deletedChallenge.title}" deleted from history.`, 'warn', { challengeId: deletedChallenge.id });
            }
            return prevHistory.filter(c => c.id !== challengeId);
        });
        if (currentChallengeDetail?.id === challengeId) {
            setCurrentChallengeDetail(null);
            setChallengeRawMarkdown('');
            setEditingUserCode('');
            setEvaluationResult(null);
        }
        setIsChallengeDeletedNotificationVisible(true);
        setTimeout(() => setIsChallengeDeletedNotificationVisible(false), 3000);
    }, [currentChallengeDetail?.id, logActivity]);

    const handleClearHistory = useCallback(() => {
        if (window.confirm('Are you sure you want to clear all challenge history? This action cannot be undone.')) {
            setChallengeHistory([]);
            if (currentChallengeDetail && !challengeHistory.find(c => c.id === currentChallengeDetail.id)) {
                setCurrentChallengeDetail(null);
                setChallengeRawMarkdown('');
                setEditingUserCode('');
                setEvaluationResult(null);
            }
            logActivity('All challenge history cleared.', 'warn');
        }
    }, [challengeHistory, currentChallengeDetail, logActivity]);

    const handleUpdateUserSetting = useCallback((newSettings: Partial<UserSettings>) => {
        updateUserSettings(newSettings);
        // setIsSettingsModalOpen(false); // Can keep open for multiple changes
    }, [updateUserSettings]);

    const handleSaveChallengeEditorChanges = useCallback(() => {
        if (currentEditorChallenge) {
            const parsedChallengeFromMarkdown = parseChallengeMarkdown(currentEditorChallenge.problemStatementMarkdown);
            const challengeToSave: ChallengeDetail = {
                ...currentEditorChallenge,
                ...parsedChallengeFromMarkdown, // Ensure fields like exampleTests, hiddenTests, constraints are re-parsed from the markdown
                id: currentEditorChallenge.id, // Preserve original ID for existing challenges
                title: parsedChallengeFromMarkdown.title, // Take title from markdown as source of truth
                description: parsedChallengeFromMarkdown.description, // Take description from markdown
                lastModifiedAt: new Date().toISOString(),
                version: currentEditorChallenge.version + 1,
            };

            setChallengeHistory(prevHistory => {
                const existingIndex = prevHistory.findIndex(item => item.id === challengeToSave.id);
                if (existingIndex !== -1) {
                    const updatedHistory = [...prevHistory];
                    updatedHistory[existingIndex] = { ...updatedHistory[existingIndex], ...challengeToSave };
                    if (currentChallengeDetail?.id === updatedHistory[existingIndex].id) {
                        setCurrentChallengeDetail(updatedHistory[existingIndex]);
                        setChallengeRawMarkdown(updatedHistory[existingIndex].problemStatementMarkdown);
                    }
                    logActivity(`Challenge "${challengeToSave.title}" updated via editor.`, 'info', { challengeId: challengeToSave.id });
                    return updatedHistory;
                } else {
                    const newChallengeItem: ChallengeHistoryItem = {
                        ...challengeToSave,
                        completed: false,
                        submissionAttempts: 0,
                        userCodeSubmissions: [],
                        currentDraftCode: [],
                        notes: 'Created via Admin Panel',
                        favorited: false,
                        timeSpentSeconds: 0,
                    };
                    logActivity(`New challenge "${newChallengeItem.title}" created via editor.`, 'info', { challengeId: newChallengeItem.id });
                    return [newChallengeItem, ...prevHistory];
                }
            });
            setIsChallengeEditorModalOpen(false);
            setCurrentEditorChallenge(null);
            setIsCustomChallengeSavedNotificationVisible(true);
            setTimeout(() => setIsCustomChallengeSavedNotificationVisible(false), 3000);
        }
    }, [currentEditorChallenge, currentChallengeDetail?.id, logActivity]);

    const handleCreateNewChallenge = useCallback(() => {
        const newChallengeId = `custom-${generateUniqueId()}`;
        setCurrentEditorChallenge({
            ...defaultChallengeDetail,
            id: newChallengeId,
            title: `New Custom Challenge ${new Date().toLocaleTimeString()}`,
            description: 'Write a detailed description for your custom challenge, including what needs to be implemented and any specific requirements.',
            problemStatementMarkdown: `# New Custom Challenge ${new Date().toLocaleTimeString()}\n\n**Difficulty:** Medium | **Topic:** Custom | **Estimated Time:** 60 minutes | **Tags:** custom, manual\n\n## Description\nWrite a detailed description for your custom challenge, including what needs to be implemented and any specific requirements.\n\n## Constraints\n- Add any constraints here.\n\n## Example Tests\n- Input: \`input_1\` - Output: \`expected_output_1\` - Description: Basic test case\n\n## Hidden Tests\n- Input: \`input_secret\` - Output: \`expected_secret\` - Description: Hidden test case\n\n## Solution Template\n\`\`\`javascript\nfunction solve(input) {\n  // Your code here\n  return input;\n}\n\`\`\`\n`,
            exampleTests: [{ id: generateUniqueId(), input: 'input_1', output: 'expected_output_1', description: 'Basic test case' }],
            hiddenTests: [{ id: generateUniqueId(), input: 'input_secret', output: 'expected_secret', description: 'Hidden test case' }],
            solutionTemplate: [{ language: 'javascript', code: 'function solve(input) {\n  // Your code here\n  return input;\n}' }],
            generatedAt: new Date().toISOString(),
            lastModifiedAt: new Date().toISOString(),
            tags: ['custom', 'manual'],
            authorId: userProfile.userId,
            reviewStatus: 'pending',
            metadata: {
                sourceAIModel: 'User Defined',
                complexityMetrics: {cognitiveComplexity: 0, cyclomaticComplexity: 0, linesOfCode: 0, testCaseCoverage: 0}
            }
        });
        setIsChallengeEditorModalOpen(true);
        logActivity('Opened editor for new custom challenge.', 'info');
    }, [logActivity, userProfile.userId]);

    const handleEvaluateCode = useCallback(async () => {
        if (!currentChallengeDetail || !editingUserCode) {
            setError('No challenge or code to evaluate.');
            logActivity('Attempted to evaluate code without challenge or code.', 'warn');
            return;
        }

        setIsEvaluating(true);
        setError('');
        setEvaluationResult(null);
        setIsEvaluationSuccessNotificationVisible(false);
        setIsEvaluationFailureNotificationVisible(false);

        const evaluationStartTime = Date.now();

        const simulateEvaluation = (): Promise<CodeEvaluationResult> => {
            return new Promise(resolve => {
                setTimeout(() => {
                    const allTests = [
                        ...currentChallengeDetail.exampleTests.map(t => ({...t, type: 'example' as 'example'})),
                        ...currentChallengeDetail.hiddenTests.map(t => ({...t, type: 'hidden' as 'hidden'}))
                    ];
                    let allPassed = true;
                    const testCasesResults = allTests.map((test, index) => {
                        const isSuccess = Math.random() > 0.3; // Simulate some failures
                        if (!isSuccess) allPassed = false;
                        return {
                            id: test.id || `test-${index}`,
                            type: test.type,
                            input: test.input,
                            expectedOutput: test.output,
                            actualOutput: isSuccess ? test.output : `Simulated incorrect output for ${test.input} (Actual: ${test.output + Math.random().toFixed(2)})`,
                            passed: isSuccess,
                            message: isSuccess ? 'Test passed.' : 'Test failed: Output mismatch.',
                            runtimeMs: Math.floor(Math.random() * 100) + 10,
                            memoryBytes: Math.floor(Math.random() * 1000) + 100,
                        };
                    });

                    const totalExecutionTime = testCasesResults.reduce((sum, t) => sum + (t.runtimeMs || 0), 0);
                    const maxMemoryUsage = Math.max(...testCasesResults.map(t => t.memoryBytes || 0));

                    const hintsProvided = (!allPassed && userSettings.enableSmartHints) ? [
                        'Consider edge cases for array boundaries.',
                        'Check for off-by-one errors in your loop conditions.',
                        'The time complexity might be too high for larger inputs.'
                    ] : undefined;

                    resolve({
                        passed: allPassed,
                        testCases: testCasesResults,
                        executionTimeMs: totalExecutionTime,
                        memoryUsageKb: Math.round(maxMemoryUsage / 1024),
                        language: selectedCodeLanguage,
                        timestamp: new Date().toISOString(),
                        compilerOutput: allPassed ? '' : 'Simulated compilation warnings or runtime errors.',
                        errorDetails: allPassed ? '' : 'Detailed error stack trace simulation if available.',
                        hintsProvided: hintsProvided,
                        staticAnalysisResult: allPassed ? undefined : {
                            issuesFound: Math.floor(Math.random() * 5) + 1,
                            severityLevel: Math.random() > 0.5 ? 'medium' : 'low',
                            reportLink: 'https://simulated.analysis.report/id123'
                        }
                    });
                }, 2000); // Simulate network delay + execution time
            });
        };

        try {
            const result = await simulateEvaluation();
            setEvaluationResult(result);
            const evaluationEndTime = Date.now();
            const durationSeconds = (evaluationEndTime - evaluationStartTime) / 1000;
            const submission = { id: generateUniqueId(), code: editingUserCode, language: selectedCodeLanguage, evaluationResult: result, durationSeconds: durationSeconds, timestamp: new Date().toISOString(), isBestSubmission: false };
            saveChallengeToHistory(currentChallengeDetail, submission, undefined, durationSeconds); // Pass duration to accumulate timeSpent

            if (result.passed) {
                setIsEvaluationSuccessNotificationVisible(true);
                logActivity(`Code evaluation passed for challenge "${currentChallengeDetail.title}".`, 'success', { challengeId: currentChallengeDetail.id, duration: durationSeconds });
                setTimeout(() => setIsEvaluationSuccessNotificationVisible(false), 3000);
            } else {
                setIsEvaluationFailureNotificationVisible(true);
                logActivity(`Code evaluation failed for challenge "${currentChallengeDetail.title}".`, 'error', { challengeId: currentChallengeDetail.id, duration: durationSeconds, errors: result.errorDetails });
                setTimeout(() => setIsEvaluationFailureNotificationVisible(false), 3000);
            }
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
            setError(`Failed to evaluate code: ${errorMessage}`);
            logActivity(`Failed to evaluate code for challenge "${currentChallengeDetail.title}": ${errorMessage}`, 'error', { error: errorMessage, challengeId: currentChallengeDetail.id });
        } finally {
            setIsEvaluating(false);
        }
    }, [currentChallengeDetail, editingUserCode, saveChallengeToHistory, selectedCodeLanguage, userSettings.enableSmartHints, logActivity]);

    const handleCopyToClipboard = useCallback((text: string, message: string = 'Copied to clipboard!') => {
        navigator.clipboard.writeText(text).then(() => {
            alert(message);
            logActivity(message, 'info');
        }).catch(err => {
            console.error('Failed to copy: ', err);
            alert('Failed to copy to clipboard.');
            logActivity('Failed to copy to clipboard.', 'error', { error: err.message });
        });
    }, [logActivity]);

    const handleToggleFavorite = useCallback((challengeId: string) => {
        setChallengeHistory(prevHistory => prevHistory.map(c =>
            c.id === challengeId ? { ...c, favorited: !c.favorited, lastModifiedAt: new Date().toISOString() } : c
        ));
        logActivity(`Challenge ${challengeId} favorited/unfavorited.`, 'info');
    }, [logActivity]);

    useEffect(() => {
        if (!currentChallengeDetail && challengeHistory.length === 0 && !isLoading) {
            handleGenerate();
        }
    }, [currentChallengeDetail, challengeHistory.length, isLoading, handleGenerate]);

    // --- Memoized Sub-Components (to add lines and improve structure, conceptually) ---

    // Component for rendering a single history item
    const HistoryCard: React.FC<{ item: ChallengeHistoryItem }> = useMemo(() => ({ item }) => {
        const { logActivity } = useAppContext();

        return (
            <div key={item.id} className="bg-surface-light p-4 mb-3 border border-border rounded-md flex justify-between items-center hover:shadow-lg transition-shadow duration-200">
                <div className="flex-grow">
                    <div className="flex items-center mb-1">
                        <h3 className="text-lg font-semibold text-primary">{item.title}</h3>
                        <span className={`ml-3 px-2 py-0.5 rounded-full text-xs font-semibold ${
                            item.difficulty === 'easy' ? 'bg-green-200 text-green-800' :
                            item.difficulty === 'medium' ? 'bg-yellow-200 text-yellow-800' :
                            item.difficulty === 'hard' ? 'bg-red-200 text-red-800' : 'bg-purple-200 text-purple-800'
                        }`}>
                            {item.difficulty.charAt(0).toUpperCase() + item.difficulty.slice(1)}
                        </span>
                        {item.favorited && <StarIcon className="ml-2 text-yellow-500 w-4 h-4" />}
                    </div>
                    <p className="text-sm text-text-secondary">
                        Topic: {item.topic} | Tags: {item.tags.join(', ') || 'N/A'}
                    </p>
                    <p className="text-xs text-text-tertiary mt-1">
                        Generated: {new Date(item.generatedAt).toLocaleDateString()}
                        {item.lastAttemptDate && ` | Last Attempt: ${new Date(item.lastAttemptDate).toLocaleString()}`}
                        {item.submissionAttempts > 0 && ` | Attempts: ${item.submissionAttempts}`}
                        {item.timeSpentSeconds > 0 && ` | Time Spent: ${Math.floor(item.timeSpentSeconds / 60)}m ${item.timeSpentSeconds % 60}s`}
                    </p>
                    {item.userCodeSubmissions.length > 0 && (
                        <p className={`text-xs font-semibold mt-1 flex items-center ${
                            item.completed ? 'text-green-500' : (item.userCodeSubmissions.some(s => s.evaluationResult?.passed) ? 'text-yellow-500' : 'text-red-500')
                        }`}>
                            {item.completed ? <CheckCircleIcon className="mr-1" /> : <XCircleIcon className="mr-1" />}
                            Status: {item.completed ? 'Completed' : (item.userCodeSubmissions.some(s => s.evaluationResult?.passed) ? 'Partial Pass' : 'Failed')}
                        </p>
                    )}
                </div>
                <div className="flex flex-col space-y-2 ml-4">
                    <Button onClick={() => handleSelectChallengeFromHistory(item.id)} variant="primary" size="sm">
                        View
                    </Button>
                    <Button onClick={() => handleToggleFavorite(item.id)} variant="secondary" size="sm">
                        {item.favorited ? 'Unfavorite' : 'Favorite'}
                    </Button>
                    <Button onClick={() => handleDeleteChallengeFromHistory(item.id)} variant="danger" size="sm">
                        Delete
                    </Button>
                </div>
            </div>
        );
    }, [handleSelectChallengeFromHistory, handleDeleteChallengeFromHistory, handleToggleFavorite, logActivity]);

    // Component for displaying evaluation results in detail
    const EvaluationResultsDisplay: React.FC<{ result: CodeEvaluationResult; currentChallenge: ChallengeDetail; onCopy: (text: string) => void }> = useMemo(() => ({ result, currentChallenge, onCopy }) => {
        const [showHiddenTests, setShowHiddenTests] = useState(false);
        const { logActivity } = useAppContext();

        const allTests = [...result.testCases.filter(t => t.type === 'example'), ...(showHiddenTests ? result.testCases.filter(t => t.type === 'hidden') : [])];

        useEffect(() => {
            logActivity('Evaluation results displayed.', 'info', { challengeId: currentChallenge.id, passed: result.passed });
        }, [logActivity, currentChallenge.id, result.passed]);

        return (
            <div className="mt-4 p-4 bg-surface-light border border-border rounded-md shadow-inner">
                <h4 className="text-xl font-bold flex items-center mb-3">
                    {result.passed ? <CheckCircleIcon className="text-green-500 mr-2 w-6 h-6" /> : <XCircleIcon className="text-red-500 mr-2 w-6 h-6" />}
                    Evaluation Result: <span className={`ml-2 ${result.passed ? 'text-green-500' : 'text-red-500'}`}>{result.passed ? 'Passed All Tests' : 'Failed Some Tests'}</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm text-text-secondary mb-4">
                    <span>Execution Time: <span className="font-semibold">{result.executionTimeMs} ms</span></span>
                    <span>Memory Usage: <span className="font-semibold">{result.memoryUsageKb} KB</span></span>
                    <span>Language: <span className="font-semibold">{result.language.toUpperCase()}</span></span>
                    <span>Timestamp: <span className="font-semibold">{new Date(result.timestamp).toLocaleTimeString()}</span></span>
                    <span>Total Tests: <span className="font-semibold">{result.testCases.length}</span></span>
                    <span>Passed Tests: <span className="font-semibold text-green-500">{result.testCases.filter(t => t.passed).length}</span></span>
                </div>

                {result.compilerOutput && (
                    <div className="mb-4 bg-background-dark p-3 rounded-md text-red-300 text-xs font-mono overflow-auto max-h-32">
                        <p className="font-semibold text-red-400 mb-1">Compiler Output / Runtime Error:</p>
                        <pre className="whitespace-pre-wrap">{result.compilerOutput}</pre>
                    </div>
                )}
                {result.errorDetails && (
                    <div className="mb-4 bg-background-dark p-3 rounded-md text-red-300 text-xs font-mono overflow-auto max-h-32">
                        <p className="font-semibold text-red-400 mb-1">Detailed Error:</p>
                        <pre className="whitespace-pre-wrap">{result.errorDetails}</pre>
                    </div>
                )}
                {result.staticAnalysisResult && (
                     <div className="mb-4 bg-background-dark p-3 rounded-md text-yellow-300 text-xs font-mono overflow-auto max-h-32">
                        <p className="font-semibold text-yellow-400 mb-1 flex items-center"><ShieldCheckIcon className="w-4 h-4 mr-1"/>Static Analysis Report:</p>
                        <p>Issues Found: {result.staticAnalysisResult.issuesFound} ({result.staticAnalysisResult.severityLevel} severity)</p>
                        <a href={result.staticAnalysisResult.reportLink} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">View Full Report</a>
                     </div>
                )}

                <h5 className="font-bold text-lg mb-2 flex items-center">
                    <TerminalIcon className="mr-2" />Test Cases Details
                    {currentChallenge.hiddenTests.length > 0 && (
                        <Button
                            onClick={() => setShowHiddenTests(!showHiddenTests)}
                            variant="tertiary"
                            size="sm"
                            className="ml-4 flex items-center text-xs"
                        >
                            {showHiddenTests ? <ChevronUpIcon className="mr-1" /> : <ChevronDownIcon className="mr-1" />}
                            {showHiddenTests ? 'Hide Hidden Tests' : `Show Hidden Tests (${currentChallenge.hiddenTests.length})`}
                        </Button>
                    )}
                </h5>
                <div className="max-h-96 overflow-y-auto border border-border rounded-md p-2 bg-background-dark">
                    {allTests.length === 0 && <p className="text-text-secondary text-center py-4">No test cases evaluated.</p>}
                    {allTests.map((test, index) => (
                        <div key={test.id || `test-${index}`} className={`mb-3 p-3 rounded-md border ${test.passed ? 'border-green-700 bg-green-900 bg-opacity-20' : 'border-red-700 bg-red-900 bg-opacity-20'}`}>
                            <p className="font-semibold flex items-center text-sm mb-1">
                                {test.passed ? <CheckCircleIcon className="text-green-400 mr-1" /> : <XCircleIcon className="text-red-400 mr-1" />}
                                Test {index + 1} ({test.type === 'example' ? 'Example' : 'Hidden'}) - {test.passed ? 'Passed' : 'Failed'}
                                {test.description && <span className="ml-2 text-xs text-text-tertiary">({test.description})</span>}
                            </p>
                            <div className="grid grid-cols-2 gap-2 text-xs text-text-secondary mb-2">
                                <div><span className="font-medium">Runtime:</span> {test.runtimeMs || 'N/A'}ms</div>
                                <div><span className="font-medium">Memory:</span> {test.memoryBytes ? `${(test.memoryBytes / 1024).toFixed(2)}KB` : 'N/A'}</div>
                            </div>
                            <div className="space-y-1">
                                <p className="text-xs">Input: <code className="bg-background-dark px-1 py-0.5 rounded text-primary-light whitespace-pre-wrap break-all">{test.input}</code>
                                    <Button size="xs" variant="ghost" className="ml-2 px-1 py-0.5" onClick={() => onCopy(test.input)} tooltip="Copy Input">Copy</Button>
                                </p>
                                <p className="text-xs">Expected: <code className="bg-background-dark px-1 py-0.5 rounded text-green-300 whitespace-pre-wrap break-all">{test.expectedOutput}</code>
                                    <Button size="xs" variant="ghost" className="ml-2 px-1 py-0.5" onClick={() => onCopy(test.expectedOutput)} tooltip="Copy Expected Output">Copy</Button>
                                </p>
                                <p className="text-xs">Actual: <code className={`bg-background-dark px-1 py-0.5 rounded ${test.passed ? 'text-green-300' : 'text-red-300'} whitespace-pre-wrap break-all`}>{test.actualOutput}</code>
                                    <Button size="xs" variant="ghost" className="ml-2 px-1 py-0.5" onClick={() => onCopy(test.actualOutput)} tooltip="Copy Actual Output">Copy</Button>
                                </p>
                            </div>
                            {test.message && <p className="text-xs italic mt-2 text-text-tertiary">{test.message}</p>}
                        </div>
                    ))}
                </div>
                {result.hintsProvided && result.hintsProvided.length > 0 && (
                    <div className="mt-4 p-4 bg-blue-900 bg-opacity-20 border border-blue-700 rounded-md">
                        <h5 className="font-bold text-lg mb-2 flex items-center text-blue-400">
                            <LightBulbIcon className="mr-2" />Smart Hints (AI Assisted)
                        </h5>
                        <ul className="list-disc pl-5 text-sm text-blue-200 space-y-1">
                            {result.hintsProvided.map((hint, index) => (
                                <li key={index}>{hint}</li>
                            ))}
                        </ul>
                        <p className="text-xs text-blue-300 mt-2 italic">These hints are generated based on your failed test cases and general programming best practices.</p>
                    </div>
                )}
            </div>
        );
    }, []);

    const ActivityLogViewer: React.FC = useMemo(() => {
        return () => {
            const { userSettings } = useAppContext();
            const [localActivityLog, setLocalActivityLog] = useState<ActivityLogItem[]>(() => {
                try {
                    const storedLog = localStorage.getItem('activityLog');
                    return storedLog ? JSON.parse(storedLog) : [];
                } catch (e) {
                    return [];
                }
            });
            const [filterType, setFilterType] = useState<'all' | 'info' | 'warn' | 'error' | 'success'>('all');
            const [searchTerm, setSearchTerm] = useState('');
            const [logPage, setLogPage] = useState(1);
            const logPageSize = 20;

            useEffect(() => {
                const handleStorageChange = (e: StorageEvent) => {
                    if (e.key === 'activityLog' && userSettings.enableActivityLog) {
                        setLocalActivityLog(e.newValue ? JSON.parse(e.newValue) : []);
                    } else if (e.key === 'userSettings' && !JSON.parse(e.newValue || '{}').enableActivityLog) {
                        setLocalActivityLog([]);
                    }
                };
                window.addEventListener('storage', handleStorageChange);
                if (userSettings.enableActivityLog) {
                    const storedLog = localStorage.getItem('activityLog');
                    setLocalActivityLog(storedLog ? JSON.parse(storedLog) : []);
                }
                return () => window.removeEventListener('storage', handleStorageChange);
            }, [userSettings.enableActivityLog]);


            const filteredLog = localActivityLog
                .filter(item => filterType === 'all' || item.type === filterType)
                .filter(item => item.message.toLowerCase().includes(searchTerm.toLowerCase()) || JSON.stringify(item.details || {}).toLowerCase().includes(searchTerm.toLowerCase()));

            const totalLogPages = Math.ceil(filteredLog.length / logPageSize);
            const paginatedLog = filteredLog.slice(
                (logPage - 1) * logPageSize,
                logPage * logPageSize
            );

            const getIconForType = (type: ActivityLogItem['type']) => {
                switch (type) {
                    case 'info': return <InfoIcon className="text-blue-500 w-4 h-4" />;
                    case 'warn': return <AlertTriangleIcon className="text-yellow-500 w-4 h-4" />;
                    case 'error': return <XCircleIcon className="text-red-500 w-4 h-4" />;
                    case 'success': return <CheckCircleIcon className="text-green-500 w-4 h-4" />;
                    default: return <MenuIcon className="text-text-secondary w-4 h-4" />;
                }
            };

            const getColorForType = (type: ActivityLogItem['type']) => {
                switch (type) {
                    case 'info': return 'text-blue-200';
                    case 'warn': return 'text-yellow-200';
                    case 'error': return 'text-red-200';
                    case 'success': return 'text-green-200';
                    default: return 'text-text-secondary';
                }
            };

            return (
                <div className="flex flex-col h-full bg-surface-light p-6 rounded-md shadow-md">
                    <h2 className="text-2xl font-bold mb-4 flex items-center">
                        <DocumentIcon className="mr-3" />Activity Log
                        {!userSettings.enableActivityLog && <span className="ml-4 px-2 py-1 bg-red-500 text-white text-xs rounded-full">Disabled in Settings</span>}
                    </h2>
                    {userSettings.enableActivityLog ? (
                        <>
                            <div className="flex flex-wrap items-center mb-4 gap-3">
                                <Input
                                    type="text"
                                    placeholder="Search log messages or details..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="flex-grow sm:flex-grow-0 sm:w-64"
                                />
                                <Dropdown
                                    options={[
                                        { value: 'all', label: 'All Types' },
                                        { value: 'info', label: 'Info' },
                                        { value: 'warn', label: 'Warning' },
                                        { value: 'error', label: 'Error' },
                                        { value: 'success', label: 'Success' },
                                    ]}
                                    selectedValue={filterType}
                                    onSelect={(value) => {setFilterType(value as typeof filterType); setLogPage(1);}}
                                    label="Filter by Type"
                                />
                                <Button onClick={() => {
                                    if(window.confirm('Are you sure you want to clear the activity log?')) {
                                        localStorage.removeItem('activityLog');
                                        setLocalActivityLog([]);
                                        logActivity('Activity log cleared by user.', 'warn');
                                    }
                                }} variant="danger" className="ml-auto flex items-center">
                                    <TrashIcon className="mr-2" />Clear Log
                                </Button>
                            </div>
                            <div className="flex-grow overflow-y-auto border border-border rounded-md bg-background-dark p-3 text-xs font-mono">
                                {paginatedLog.length === 0 ? (
                                    <div className="text-text-secondary text-center py-8">
                                        No activity recorded or matches your filter.
                                    </div>
                                ) : (
                                    <ul className="space-y-2">
                                        {paginatedLog.map((entry) => (
                                            <li key={entry.id} className={`flex items-start p-2 rounded-md ${entry.type === 'error' ? 'bg-red-900 bg-opacity-10' : ''} ${entry.type === 'warn' ? 'bg-yellow-900 bg-opacity-10' : ''}`}>
                                                <span className="mr-2 mt-0.5">{getIconForType(entry.type)}</span>
                                                <div className="flex-grow">
                                                    <span className={`font-bold ${getColorForType(entry.type)}`}>[{entry.type.toUpperCase()}]</span>
                                                    <span className="ml-2 text-text-tertiary">{new Date(entry.timestamp).toLocaleTimeString()} - </span>
                                                    <span className="text-text-primary break-words">{entry.message}</span>
                                                    {userSettings.debugMode && entry.details && (
                                                        <pre className="mt-1 p-1 bg-background-darker rounded text-text-tertiary overflow-auto max-h-20 whitespace-pre-wrap">{JSON.stringify(entry.details, null, 2)}</pre>
                                                    )}
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            <Pagination
                                currentPage={logPage}
                                totalPages={totalLogPages}
                                onPageChange={setLogPage}
                                className="mt-4 flex justify-center"
                            />
                        </>
                    ) : (
                        <div className="text-text-secondary text-center h-full flex flex-col items-center justify-center text-lg">
                            <AlertTriangleIcon className="w-16 h-16 mb-4 text-yellow-500" />
                            Activity logging is currently disabled in <Button variant="link" onClick={() => setActiveTab('settings')}>Settings</Button>.
                            Enable it to see system events and user actions here.
                        </div>
                    )}
                </div>
            );
        };
    }, [userSettings, logActivity]);

    const GenerationMetricsDashboard: React.FC = useMemo(() => {
        return () => {
            const { logActivity } = useAppContext();

            const getPercentage = (value: number, total: number) => total === 0 ? 0 : (value / total * 100).toFixed(2);

            useEffect(() => {
                logActivity('Generation metrics dashboard viewed.', 'info');
            }, [logActivity]);

            const sortedTopics = Object.entries(generationMetrics.topicsGenerated).sort(([, a], [, b]) => b - a);
            const sortedDifficulties = Object.entries(generationMetrics.difficultiesGenerated).sort(([, a], [, b]) => b - a);
            const sortedLanguages = Object.entries(generationMetrics.languagesGenerated).sort(([, a], [, b]) => b - a);
            const sortedAiModelUsage = Object.entries(generationMetrics.aiModelUsage).sort(([, a], [, b]) => b - a);


            return (
                <div className="flex flex-col h-full bg-surface-light p-6 rounded-md shadow-md">
                    <h2 className="text-2xl font-bold mb-4 flex items-center">
                        <ChartBarIcon className="mr-3" />Generation Metrics
                    </h2>
                    <p className="text-text-secondary mb-6">Overview of AI challenge generation performance and usage statistics.</p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
                        <div className="bg-background-dark p-4 rounded-md shadow-inner text-center">
                            <p className="text-sm text-text-secondary">Total Challenges Generated</p>
                            <p className="text-3xl font-bold text-primary mt-2">{generationMetrics.totalGenerations}</p>
                        </div>
                        <div className="bg-background-dark p-4 rounded-md shadow-inner text-center">
                            <p className="text-sm text-text-secondary">Average Generation Time</p>
                            <p className="text-3xl font-bold text-primary mt-2">{generationMetrics.avgGenerationTimeMs.toFixed(0)} ms</p>
                        </div>
                        <div className="bg-background-dark p-4 rounded-md shadow-inner text-center">
                            <p className="text-sm text-text-secondary">Failed Generations</p>
                            <p className="text-3xl font-bold text-red-500 mt-2">{generationMetrics.failedGenerations}</p>
                            {generationMetrics.totalGenerations > 0 && (
                                <p className="text-xs text-text-tertiary">
                                    ({getPercentage(generationMetrics.failedGenerations, generationMetrics.totalGenerations)}% failure rate)
                                </p>
                            )}
                        </div>
                        <div className="bg-background-dark p-4 rounded-md shadow-inner text-center">
                            <p className="text-sm text-text-secondary">Successful Generations</p>
                            <p className="text-3xl font-bold text-green-500 mt-2">{generationMetrics.totalGenerations - generationMetrics.failedGenerations}</p>
                            {generationMetrics.totalGenerations > 0 && (
                                <p className="text-xs text-text-tertiary">
                                    ({getPercentage(generationMetrics.totalGenerations - generationMetrics.failedGenerations, generationMetrics.totalGenerations)}% success rate)
                                </p>
                            )}
                        </div>
                        <div className="bg-background-dark p-4 rounded-md shadow-inner text-center">
                            <p className="text-sm text-text-secondary">Avg. Prompt Tokens</p>
                            <p className="text-3xl font-bold text-indigo-500 mt-2">{generationMetrics.averagePromptTokens.toFixed(0)}</p>
                        </div>
                        <div className="bg-background-dark p-4 rounded-md shadow-inner text-center">
                            <p className="text-sm text-text-secondary">Avg. Completion Tokens</p>
                            <p className="text-3xl font-bold text-indigo-500 mt-2">{generationMetrics.averageCompletionTokens.toFixed(0)}</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-background-dark p-4 rounded-md shadow-inner">
                            <h3 className="text-lg font-semibold mb-3 border-b border-border pb-2">Challenges by Topic</h3>
                            {sortedTopics.length === 0 ? (
                                <p className="text-text-secondary">No topic data yet.</p>
                            ) : (
                                <ul className="space-y-2">
                                    {sortedTopics.map(([topic, count]) => (
                                        <li key={topic} className="flex items-center text-sm">
                                            <span className="w-32 truncate text-text-secondary">{topic}:</span>
                                            <ProgressBar value={count} max={sortedTopics[0][1]}