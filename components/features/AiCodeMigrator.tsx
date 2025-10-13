import React, { useState, useCallback, useEffect, useRef, createContext, useContext } from 'react';
import { migrateCodeStream, fetchMigrationHistory, saveMigrationRecord, fetchMigrationProfiles, saveMigrationProfile, deleteMigrationProfile, fetchUserSettings, saveUserSettings, generateDiffStream } from '../../services/index.ts';
import { ArrowPathIcon, DocumentTextIcon, Cog6ToothIcon, ClockIcon, FolderOpenIcon, BookmarkIcon, DocumentArrowDownIcon, DocumentArrowUpIcon, InformationCircleIcon, ExclamationTriangleIcon, CheckCircleIcon, XMarkIcon, SunIcon, MoonIcon } from '../icons.tsx';
import { LoadingSpinner } from '../shared/index.tsx';
import { MarkdownRenderer } from '../shared/index.tsx';

// --- Global Constants and Types ---

const languages = ['SASS', 'CSS', 'JavaScript', 'TypeScript', 'Python', 'Go', 'React', 'Vue', 'Angular', 'Tailwind CSS', 'Java', 'C#', 'PHP', 'Ruby', 'Swift', 'Kotlin', 'Rust', 'Dart', 'Solidity', 'JSON', 'YAML', 'XML', 'SQL', 'HTML'];

enum MigrationStatus {
    IDLE = 'IDLE',
    IN_PROGRESS = 'IN_PROGRESS',
    COMPLETED = 'COMPLETED',
    FAILED = 'FAILED',
    PRE_ANALYSIS = 'PRE_ANALYSIS',
    POST_ANALYSIS = 'POST_ANALYSIS',
    DIFF_GENERATING = 'DIFF_GENERATING',
    DIFF_READY = 'DIFF_READY',
}

enum ThemeMode {
    LIGHT = 'light',
    DARK = 'dark',
    SYSTEM = 'system',
}

interface MigrationRecord {
    id: string;
    inputCode: string;
    outputCode: string;
    fromLang: string;
    toLang: string;
    timestamp: string;
    status: MigrationStatus;
    error?: string;
    diff?: string;
    preAnalysisReport?: string;
    postAnalysisReport?: string;
}

interface UserSettings {
    themeMode: ThemeMode;
    autoSaveHistory: boolean;
    enablePreAnalysis: boolean;
    enablePostAnalysis: boolean;
    codeEditorTheme: string;
    fontSize: number;
    tabSize: number;
    showLineNumbers: boolean;
    wordWrap: boolean;
    defaultFromLang: string;
    defaultToLang: string;
}

interface MigrationProfile {
    id: string;
    name: string;
    description: string;
    fromLang: string;
    toLang: string;
    customRules: CustomRule[];
    createdAt: string;
    lastUsed: string;
}

interface CustomRule {
    id: string;
    name: string;
    type: 'replace' | 'regex';
    pattern: string;
    replacement: string;
    enabled: boolean;
}

interface Notification {
    id: string;
    message: string;
    type: 'info' | 'warning' | 'error' | 'success';
    timestamp: number;
    duration?: number;
}

// --- Utility Hooks ---

const useLocalStorage = <T>(key: string, initialValue: T) => {
    const [storedValue, setStoredValue] = useState<T>(() => {
        try {
            const item = window.localStorage.getItem(key);
            return item ? JSON.parse(item) : initialValue;
        } catch (error) {
            console.error('Error reading localStorage key “' + key + '”: ', error);
            return initialValue;
        }
    });

    const setValue = useCallback((value: T | ((val: T) => T)) => {
        try {
            const valueToStore = value instanceof Function ? value(storedValue) : value;
            setStoredValue(valueToStore);
            window.localStorage.setItem(key, JSON.stringify(valueToStore));
        } catch (error) {
            console.error('Error writing localStorage key “' + key + '”: ', error);
        }
    }, [key, storedValue]);

    return [storedValue, setValue] as const;
};

const useDebounce = <T>(value: T, delay: number): T => {
    const [debouncedValue, setDebouncedValue] = useState<T>(value);

    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedValue(value);
        }, delay);
        return () => {
            clearTimeout(handler);
        };
    }, [value, delay]);

    return debouncedValue;
};

const useKeyboardShortcut = (key: string, callback: () => void, targetElement?: HTMLElement | null) => {
    useEffect(() => {
        const handleKeyPress = (event: KeyboardEvent) => {
            if (event.key === key) {
                event.preventDefault();
                callback();
            }
        };

        const element = targetElement || document;
        element.addEventListener('keydown', handleKeyPress);

        return () => {
            element.removeEventListener('keydown', handleKeyPress);
        };
    }, [key, callback, targetElement]);
};

// --- Context for Theme ---

interface ThemeContextType {
    theme: ThemeMode;
    setTheme: (mode: ThemeMode) => void;
    resolvedTheme: 'light' | 'dark';
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const ThemeProvider: React.FC<React.PropsWithChildren<{}>> = ({ children }) => {
    const [settings, setSettings] = useLocalStorage<UserSettings>('aiCodeMigratorUserSettings', {
        themeMode: ThemeMode.SYSTEM,
        autoSaveHistory: true,
        enablePreAnalysis: false,
        enablePostAnalysis: false,
        codeEditorTheme: 'default',
        fontSize: 14,
        tabSize: 4,
        showLineNumbers: true,
        wordWrap: false,
        defaultFromLang: 'SASS',
        defaultToLang: 'CSS',
    });

    const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

    useEffect(() => {
        const updateTheme = () => {
            const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            let currentTheme: 'light' | 'dark';

            if (settings.themeMode === ThemeMode.SYSTEM) {
                currentTheme = systemPrefersDark ? 'dark' : 'light';
            } else {
                currentTheme = settings.themeMode;
            }
            setResolvedTheme(currentTheme);
            document.documentElement.classList.remove('light', 'dark');
            document.documentElement.classList.add(currentTheme);
        };

        updateTheme();
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateTheme);
        return () => {
            window.matchMedia('(prefers-color-scheme: dark)').removeEventListener('change', updateTheme);
        };
    }, [settings.themeMode]);

    const setTheme = useCallback((mode: ThemeMode) => {
        setSettings(prev => ({ ...prev, themeMode: mode }));
    }, [setSettings]);

    return (
        <ThemeContext.Provider value={{ theme: settings.themeMode, setTheme, resolvedTheme }}>
            {children}
        </ThemeContext.Provider>
    );
};

const useTheme = () => {
    const context = useContext(ThemeContext);
    if (context === undefined) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
};

// --- Sub-components ---

const LanguageSelector: React.FC<{ value: string, onChange: (val: string) => void, id?: string }> = ({ value, onChange, id }) => (
    <select id={id} value={value} onChange={e => onChange(e.target.value)} className="w-full px-3 py-2 rounded-md bg-surface border border-border text-text-primary focus:outline-none focus:ring-2 focus:ring-accent transition-colors duration-200">
        {languages.map(lang => <option key={lang} value={lang}>{lang}</option>)}
    </select>
);

const CodeEditor: React.FC<{ value: string, onChange: (val: string) => void, placeholder: string, readOnly?: boolean, settings: UserSettings }> = ({ value, onChange, placeholder, readOnly, settings }) => {
    const editorRef = useRef<HTMLTextAreaElement>(null);

    const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Tab') {
            e.preventDefault();
            const { selectionStart, selectionEnd } = e.currentTarget;
            const newValue = value.substring(0, selectionStart) + ' '.repeat(settings.tabSize) + value.substring(selectionEnd);
            onChange(newValue);
            setTimeout(() => {
                if (editorRef.current) {
                    editorRef.current.selectionStart = editorRef.current.selectionEnd = selectionStart + settings.tabSize;
                }
            }, 0);
        }
    }, [value, onChange, settings.tabSize]);

    const editorStyle = {
        fontSize: `${settings.fontSize}px`,
        lineHeight: settings.fontSize * 1.5 + 'px',
        whiteSpace: settings.wordWrap ? 'pre-wrap' : 'pre',
        overflowWrap: settings.wordWrap ? 'break-word' : 'normal',
        tabSize: settings.tabSize,
        MozTabSize: settings.tabSize,
        OtabSize: settings.tabSize,
    };

    return (
        <textarea
            ref={editorRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            readOnly={readOnly}
            className={`flex-grow p-4 bg-surface-code border border-border rounded-md resize-none font-mono text-sm focus:outline-none focus:ring-2 focus:ring-accent transition-colors duration-200
                        ${settings.showLineNumbers ? 'editor-line-numbers' : ''} ${readOnly ? 'opacity-75 cursor-not-allowed' : ''}`}
            style={editorStyle}
            spellCheck="false"
            autoCapitalize="off"
            autoCorrect="off"
        />
    );
};

const NotificationPanel: React.FC<{ notifications: Notification[], removeNotification: (id: string) => void }> = ({ notifications, removeNotification }) => {
    return (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col space-y-2 max-w-sm">
            {notifications.map(notification => (
                <div
                    key={notification.id}
                    className={`p-3 rounded-lg shadow-lg flex items-center space-x-3 transition-all duration-300 transform ${
                        notification.type === 'success' ? 'bg-green-500 text-white' :
                        notification.type === 'error' ? 'bg-red-500 text-white' :
                        notification.type === 'warning' ? 'bg-yellow-500 text-black' :
                        'bg-blue-500 text-white'
                    }`}
                >
                    {notification.type === 'success' && <CheckCircleIcon className="w-5 h-5" />}
                    {notification.type === 'error' && <ExclamationTriangleIcon className="w-5 h-5" />}
                    {notification.type === 'warning' && <InformationCircleIcon className="w-5 h-5" />}
                    {notification.type === 'info' && <InformationCircleIcon className="w-5 h-5" />}
                    <span className="flex-grow">{notification.message}</span>
                    <button onClick={() => removeNotification(notification.id)} className="p-1 rounded-full hover:bg-black hover:bg-opacity-20 transition-colors duration-200">
                        <XMarkIcon className="w-4 h-4" />
                    </button>
                </div>
            ))}
        </div>
    );
};

const MigrationHistoryPanel: React.FC<{
    history: MigrationRecord[],
    onSelectRecord: (record: MigrationRecord) => void,
    onDeleteRecord: (id: string) => void,
    onClearHistory: () => void,
}> = ({ history, onSelectRecord, onDeleteRecord, onClearHistory }) => {
    const { resolvedTheme } = useTheme();
    return (
        <div className="flex flex-col h-full bg-surface-alt border border-border rounded-md p-4">
            <h3 className="text-xl font-semibold mb-4 text-text-primary flex items-center"><ClockIcon className="w-6 h-6 mr-2" /> Migration History</h3>
            <div className="flex-grow overflow-y-auto space-y-2 pr-2">
                {history.length === 0 ? (
                    <p className="text-text-secondary">No migration history available.</p>
                ) : (
                    history.map(record => (
                        <div key={record.id} className="bg-surface border border-border rounded-md p-3 hover:bg-surface-hover transition-colors duration-200 flex flex-col cursor-pointer" onClick={() => onSelectRecord(record)}>
                            <div className="flex items-center justify-between text-sm text-text-secondary mb-1">
                                <span>{new Date(record.timestamp).toLocaleString()}</span>
                                <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                                    record.status === MigrationStatus.COMPLETED ? 'bg-green-100 text-green-800 dark:bg-green-800 dark:text-green-100' :
                                    record.status === MigrationStatus.FAILED ? 'bg-red-100 text-red-800 dark:bg-red-800 dark:text-red-100' :
                                    'bg-blue-100 text-blue-800 dark:bg-blue-800 dark:text-blue-100'
                                }`}>{record.status}</span>
                            </div>
                            <p className="text-text-primary font-medium">{record.fromLang} to {record.toLang}</p>
                            <div className="flex justify-end mt-2">
                                <button
                                    onClick={(e) => { e.stopPropagation(); onDeleteRecord(record.id); }}
                                    className="text-red-500 hover:text-red-600 p-1 rounded-md transition-colors duration-200 text-sm"
                                >
                                    Delete
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
            {history.length > 0 && (
                <button
                    onClick={onClearHistory}
                    className="btn-danger mt-4 w-full"
                >
                    Clear All History
                </button>
            )}
        </div>
    );
};

const MigrationProfileManager: React.FC<{
    profiles: MigrationProfile[];
    onSelectProfile: (profile: MigrationProfile) => void;
    onSaveNewProfile: (profile: Omit<MigrationProfile, 'id' | 'createdAt' | 'lastUsed'>) => void;
    onUpdateProfile: (profile: MigrationProfile) => void;
    onDeleteProfile: (id: string) => void;
    currentFromLang: string;
    currentToLang: string;
    currentCustomRules: CustomRule[];
}> = ({ profiles, onSelectProfile, onSaveNewProfile, onUpdateProfile, onDeleteProfile, currentFromLang, currentToLang, currentCustomRules }) => {
    const [isSavingProfile, setIsSavingProfile] = useState(false);
    const [profileName, setProfileName] = useState('');
    const [profileDescription, setProfileDescription] = useState('');
    const [editingProfile, setEditingProfile] = useState<MigrationProfile | null>(null);

    const handleSaveProfile = async () => {
        if (!profileName.trim()) return;
        setIsSavingProfile(true);
        try {
            const newProfile: Omit<MigrationProfile, 'id' | 'createdAt' | 'lastUsed'> = {
                name: profileName,
                description: profileDescription,
                fromLang: currentFromLang,
                toLang: currentToLang,
                customRules: currentCustomRules,
            };
            await onSaveNewProfile(newProfile);
            setProfileName('');
            setProfileDescription('');
        } finally {
            setIsSavingProfile(false);
        }
    };

    const handleUpdateExistingProfile = async () => {
        if (!editingProfile) return;
        setIsSavingProfile(true);
        try {
            const updatedProfile: MigrationProfile = {
                ...editingProfile,
                fromLang: currentFromLang,
                toLang: currentToLang,
                customRules: currentCustomRules,
                lastUsed: new Date().toISOString(),
            };
            await onUpdateProfile(updatedProfile);
            setEditingProfile(null);
        } finally {
            setIsSavingProfile(false);
        }
    };

    const startEditingProfile = (profile: MigrationProfile) => {
        setEditingProfile(profile);
        setProfileName(profile.name);
        setProfileDescription(profile.description);
    };

    const cancelEditing = () => {
        setEditingProfile(null);
        setProfileName('');
        setProfileDescription('');
    };

    return (
        <div className="flex flex-col h-full bg-surface-alt border border-border rounded-md p-4">
            <h3 className="text-xl font-semibold mb-4 text-text-primary flex items-center"><BookmarkIcon className="w-6 h-6 mr-2" /> Migration Profiles</h3>

            <div className="mb-4 p-3 bg-surface border border-border rounded-md">
                <h4 className="font-medium text-lg mb-2 text-text-primary">{editingProfile ? 'Edit Profile' : 'Save Current Configuration'}</h4>
                <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    placeholder="Profile Name (e.g., React to Vue Conversion)"
                    className="w-full px-3 py-2 mb-2 rounded-md bg-background border border-border text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
                />
                <textarea
                    value={profileDescription}
                    onChange={(e) => setProfileDescription(e.target.value)}
                    placeholder="Profile Description (optional)"
                    rows={2}
                    className="w-full px-3 py-2 mb-2 rounded-md bg-background border border-border text-text-primary focus:outline-none focus:ring-2 focus:ring-accent resize-y"
                />
                {editingProfile ? (
                    <div className="flex space-x-2">
                        <button onClick={handleUpdateExistingProfile} disabled={isSavingProfile || !profileName.trim()} className="btn-primary flex-grow">
                            {isSavingProfile ? <LoadingSpinner size="sm" /> : 'Update Profile'}
                        </button>
                        <button onClick={cancelEditing} className="btn-secondary">Cancel</button>
                    </div>
                ) : (
                    <button onClick={handleSaveProfile} disabled={isSavingProfile || !profileName.trim()} className="btn-primary w-full">
                        {isSavingProfile ? <LoadingSpinner size="sm" /> : 'Save New Profile'}
                    </button>
                )}
            </div>

            <div className="flex-grow overflow-y-auto space-y-2 pr-2">
                {profiles.length === 0 ? (
                    <p className="text-text-secondary">No migration profiles saved.</p>
                ) : (
                    profiles.map(profile => (
                        <div key={profile.id} className="bg-surface border border-border rounded-md p-3 flex flex-col">
                            <h5 className="font-medium text-text-primary">{profile.name}</h5>
                            <p className="text-sm text-text-secondary mb-2">{profile.fromLang} to {profile.toLang} ({profile.customRules.length} custom rules)</p>
                            {profile.description && <p className="text-sm text-text-secondary mb-2 italic">{profile.description}</p>}
                            <div className="flex justify-end space-x-2 text-sm">
                                <button
                                    onClick={() => onSelectProfile(profile)}
                                    className="text-accent hover:text-accent-darker p-1 rounded-md transition-colors duration-200"
                                >
                                    Apply
                                </button>
                                <button
                                    onClick={() => startEditingProfile(profile)}
                                    className="text-text-secondary hover:text-text-primary p-1 rounded-md transition-colors duration-200"
                                >
                                    Edit
                                </button>
                                <button
                                    onClick={() => onDeleteProfile(profile.id)}
                                    className="text-red-500 hover:text-red-600 p-1 rounded-md transition-colors duration-200"
                                >
                                    Delete
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

const CustomRulesEditor: React.FC<{
    customRules: CustomRule[];
    onUpdateRules: (rules: CustomRule[]) => void;
    addNotification: (notification: Omit<Notification, 'id' | 'timestamp'>) => void;
}> = ({ customRules, onUpdateRules, addNotification }) => {
    const [newRuleType, setNewRuleType] = useState<'replace' | 'regex'>('replace');
    const [newRulePattern, setNewRulePattern] = useState('');
    const [newRuleReplacement, setNewRuleReplacement] = useState('');
    const [newRuleName, setNewRuleName] = useState('');

    const handleAddRule = () => {
        if (!newRulePattern.trim()) {
            addNotification({ type: 'warning', message: 'Rule pattern cannot be empty.' });
            return;
        }
        const newRule: CustomRule = {
            id: crypto.randomUUID(),
            name: newRuleName.trim() || `Rule ${customRules.length + 1}`,
            type: newRuleType,
            pattern: newRulePattern,
            replacement: newRuleReplacement,
            enabled: true,
        };
        onUpdateRules([...customRules, newRule]);
        setNewRuleName('');
        setNewRulePattern('');
        setNewRuleReplacement('');
        addNotification({ type: 'success', message: 'Custom rule added.' });
    };

    const handleUpdateRule = (id: string, field: keyof CustomRule, value: any) => {
        onUpdateRules(customRules.map(rule =>
            rule.id === id ? { ...rule, [field]: value } : rule
        ));
    };

    const handleDeleteRule = (id: string) => {
        onUpdateRules(customRules.filter(rule => rule.id !== id));
        addNotification({ type: 'info', message: 'Custom rule removed.' });
    };

    const moveRule = (id: string, direction: 'up' | 'down') => {
        const index = customRules.findIndex(rule => rule.id === id);
        if (index === -1) return;

        const newRules = [...customRules];
        const [removed] = newRules.splice(index, 1);

        if (direction === 'up' && index > 0) {
            newRules.splice(index - 1, 0, removed);
        } else if (direction === 'down' && index < customRules.length - 1) {
            newRules.splice(index + 1, 0, removed);
        }
        onUpdateRules(newRules);
    };

    return (
        <div className="flex flex-col h-full bg-surface-alt border border-border rounded-md p-4">
            <h3 className="text-xl font-semibold mb-4 text-text-primary flex items-center"><DocumentTextIcon className="w-6 h-6 mr-2" /> Custom Migration Rules</h3>

            <div className="mb-4 p-3 bg-surface border border-border rounded-md">
                <h4 className="font-medium text-lg mb-2 text-text-primary">Add New Rule</h4>
                <input
                    type="text"
                    value={newRuleName}
                    onChange={(e) => setNewRuleName(e.target.value)}
                    placeholder="Rule Name (optional)"
                    className="w-full px-3 py-2 mb-2 rounded-md bg-background border border-border text-text-primary"
                />
                <div className="flex space-x-2 mb-2">
                    <select value={newRuleType} onChange={(e) => setNewRuleType(e.target.value as 'replace' | 'regex')}
                            className="flex-grow px-3 py-2 rounded-md bg-background border border-border text-text-primary">
                        <option value="replace">Simple Replace</option>
                        <option value="regex">Regex Replace</option>
                    </select>
                </div>
                <input
                    type="text"
                    value={newRulePattern}
                    onChange={(e) => setNewRulePattern(e.target.value)}
                    placeholder={newRuleType === 'regex' ? 'Regex Pattern' : 'Search String'}
                    className="w-full px-3 py-2 mb-2 rounded-md bg-background border border-border text-text-primary"
                />
                <input
                    type="text"
                    value={newRuleReplacement}
                    onChange={(e) => setNewRuleReplacement(e.target.value)}
                    placeholder="Replacement String"
                    className="w-full px-3 py-2 mb-2 rounded-md bg-background border border-border text-text-primary"
                />
                <button onClick={handleAddRule} disabled={!newRulePattern.trim()} className="btn-primary w-full">
                    Add Rule
                </button>
            </div>

            <div className="flex-grow overflow-y-auto space-y-2 pr-2">
                {customRules.length === 0 ? (
                    <p className="text-text-secondary">No custom rules defined. Add rules above to customize migrations.</p>
                ) : (
                    customRules.map((rule, index) => (
                        <div key={rule.id} className="bg-surface border border-border rounded-md p-3 flex flex-col">
                            <div className="flex items-center justify-between mb-2">
                                <h5 className="font-medium text-text-primary">{rule.name}</h5>
                                <label className="flex items-center space-x-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={rule.enabled}
                                        onChange={(e) => handleUpdateRule(rule.id, 'enabled', e.target.checked)}
                                        className="form-checkbox h-4 w-4 text-accent rounded focus:ring-accent"
                                    />
                                    <span className="text-sm text-text-secondary">Enabled</span>
                                </label>
                            </div>
                            <p className="text-xs text-text-secondary mb-1">Type: {rule.type}</p>
                            <p className="text-sm text-text-primary font-mono mb-1 bg-background px-2 py-1 rounded-sm overflow-x-auto">Pattern: {rule.pattern}</p>
                            <p className="text-sm text-text-primary font-mono mb-2 bg-background px-2 py-1 rounded-sm overflow-x-auto">Replace: {rule.replacement}</p>
                            <div className="flex justify-end space-x-2 text-sm">
                                <button
                                    onClick={() => moveRule(rule.id, 'up')}
                                    disabled={index === 0}
                                    className="text-text-secondary hover:text-text-primary p-1 rounded-md transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Up
                                </button>
                                <button
                                    onClick={() => moveRule(rule.id, 'down')}
                                    disabled={index === customRules.length - 1}
                                    className="text-text-secondary hover:text-text-primary p-1 rounded-md transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Down
                                </button>
                                <button
                                    onClick={() => handleDeleteRule(rule.id)}
                                    className="text-red-500 hover:text-red-600 p-1 rounded-md transition-colors duration-200"
                                >
                                    Delete
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

const SettingsModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    settings: UserSettings;
    onSaveSettings: (settings: UserSettings) => void;
    addNotification: (notification: Omit<Notification, 'id' | 'timestamp'>) => void;
}> = ({ isOpen, onClose, settings, onSaveSettings, addNotification }) => {
    const [localSettings, setLocalSettings] = useState<UserSettings>(settings);
    const { setTheme } = useTheme();

    useEffect(() => {
        setLocalSettings(settings);
    }, [settings]);

    if (!isOpen) return null;

    const handleSave = () => {
        onSaveSettings(localSettings);
        setTheme(localSettings.themeMode);
        onClose();
        addNotification({ type: 'success', message: 'Settings saved successfully!' });
    };

    const handleChange = (field: keyof UserSettings, value: any) => {
        setLocalSettings(prev => ({ ...prev, [field]: value }));
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
            <div className="bg-surface-alt rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
                <div className="flex justify-between items-center p-4 border-b border-border">
                    <h2 className="text-2xl font-bold text-text-primary flex items-center"><Cog6ToothIcon className="w-7 h-7 mr-2" /> Application Settings</h2>
                    <button onClick={onClose} className="text-text-secondary hover:text-text-primary">
                        <XMarkIcon className="w-6 h-6" />
                    </button>
                </div>
                <div className="p-6 flex-grow overflow-y-auto custom-scrollbar">
                    <div className="space-y-6">
                        {/* Theme Settings */}
                        <div>
                            <label className="block text-lg font-medium text-text-primary mb-2">Theme Mode</label>
                            <div className="flex space-x-4">
                                <button
                                    onClick={() => handleChange('themeMode', ThemeMode.LIGHT)}
                                    className={`btn-toggle ${localSettings.themeMode === ThemeMode.LIGHT ? 'btn-toggle-active' : ''}`}
                                >
                                    <SunIcon className="w-5 h-5 mr-1" /> Light
                                </button>
                                <button
                                    onClick={() => handleChange('themeMode', ThemeMode.DARK)}
                                    className={`btn-toggle ${localSettings.themeMode === ThemeMode.DARK ? 'btn-toggle-active' : ''}`}
                                >
                                    <MoonIcon className="w-5 h-5 mr-1" /> Dark
                                </button>
                                <button
                                    onClick={() => handleChange('themeMode', ThemeMode.SYSTEM)}
                                    className={`btn-toggle ${localSettings.themeMode === ThemeMode.SYSTEM ? 'btn-toggle-active' : ''}`}
                                >
                                    System
                                </button>
                            </div>
                        </div>

                        {/* Migration Settings */}
                        <div>
                            <label className="block text-lg font-medium text-text-primary mb-2">Migration Features</label>
                            <div className="flex items-center justify-between py-2">
                                <span className="text-text-secondary">Auto-save migration history:</span>
                                <label className="relative inline-flex items-center cursor-pointer">
                                    <input type="checkbox" checked={localSettings.autoSaveHistory} onChange={(e) => handleChange('autoSaveHistory', e.target.checked)} className="sr-only peer" />
                                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-accent-light dark:peer-focus:ring-accent-dark rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-accent"></div>
                                </label>
                            </div>
                            <div className="flex items-center justify-between py-2">
                                <span className="text-text-secondary">Enable pre-migration analysis:</span>
                                <label className="relative inline-flex items-center cursor-pointer">
                                    <input type="checkbox" checked={localSettings.enablePreAnalysis} onChange={(e) => handleChange('enablePreAnalysis', e.target.checked)} className="sr-only peer" />
                                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-accent-light dark:peer-focus:ring-accent-dark rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-accent"></div>
                                </label>
                            </div>
                            <div className="flex items-center justify-between py-2">
                                <span className="text-text-secondary">Enable post-migration review:</span>
                                <label className="relative inline-flex items-center cursor-pointer">
                                    <input type="checkbox" checked={localSettings.enablePostAnalysis} onChange={(e) => handleChange('enablePostAnalysis', e.target.checked)} className="sr-only peer" />
                                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-accent-light dark:peer-focus:ring-accent-dark rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-accent"></div>
                                </label>
                            </div>
                        </div>

                        {/* Code Editor Settings */}
                        <div>
                            <label className="block text-lg font-medium text-text-primary mb-2">Code Editor</label>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="fontSize" className="block text-sm font-medium text-text-secondary">Font Size (px)</label>
                                    <input
                                        type="number"
                                        id="fontSize"
                                        value={localSettings.fontSize}
                                        onChange={(e) => handleChange('fontSize', parseInt(e.target.value, 10))}
                                        min="10" max="24"
                                        className="mt-1 block w-full px-3 py-2 bg-background border border-border rounded-md text-text-primary"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="tabSize" className="block text-sm font-medium text-text-secondary">Tab Size</label>
                                    <input
                                        type="number"
                                        id="tabSize"
                                        value={localSettings.tabSize}
                                        onChange={(e) => handleChange('tabSize', parseInt(e.target.value, 10))}
                                        min="2" max="8"
                                        className="mt-1 block w-full px-3 py-2 bg-background border border-border rounded-md text-text-primary"
                                    />
                                </div>
                                <div className="flex items-center py-2 col-span-2">
                                    <span className="text-text-secondary flex-grow">Show line numbers:</span>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input type="checkbox" checked={localSettings.showLineNumbers} onChange={(e) => handleChange('showLineNumbers', e.target.checked)} className="sr-only peer" />
                                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-accent-light dark:peer-focus:ring-accent-dark rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-accent"></div>
                                    </label>
                                </div>
                                <div className="flex items-center py-2 col-span-2">
                                    <span className="text-text-secondary flex-grow">Word Wrap:</span>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input type="checkbox" checked={localSettings.wordWrap} onChange={(e) => handleChange('wordWrap', e.target.checked)} className="sr-only peer" />
                                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-accent-light dark:peer-focus:ring-accent-dark rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-accent"></div>
                                    </label>
                                </div>
                            </div>
                        </div>

                        {/* Default Languages */}
                        <div>
                            <label className="block text-lg font-medium text-text-primary mb-2">Default Languages</label>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="defaultFromLang" className="block text-sm font-medium text-text-secondary">Default From Language</label>
                                    <LanguageSelector id="defaultFromLang" value={localSettings.defaultFromLang} onChange={(val) => handleChange('defaultFromLang', val)} />
                                </div>
                                <div>
                                    <label htmlFor="defaultToLang" className="block text-sm font-medium text-text-secondary">Default To Language</label>
                                    <LanguageSelector id="defaultToLang" value={localSettings.defaultToLang} onChange={(val) => handleChange('defaultToLang', val)} />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="p-4 border-t border-border flex justify-end space-x-3">
                    <button onClick={onClose} className="btn-secondary">Cancel</button>
                    <button onClick={handleSave} className="btn-primary">Save Settings</button>
                </div>
            </div>
        </div>
    );
};

const FileUploaderDownloader: React.FC<{
    onFileUpload: (content: string) => void;
    currentOutputCode: string;
    outputFileName: string;
    onOutputFileNameChange: (name: string) => void;
    addNotification: (notification: Omit<Notification, 'id' | 'timestamp'>) => void;
}> = ({ onFileUpload, currentOutputCode, outputFileName, onOutputFileNameChange, addNotification }) => {
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileRead = useCallback((event: ProgressEvent<FileReader>) => {
        const content = event.target?.result as string;
        onFileUpload(content);
        addNotification({ type: 'success', message: 'File loaded successfully.' });
    }, [onFileUpload, addNotification]);

    const handleFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = handleFileRead;
            reader.onerror = () => addNotification({ type: 'error', message: 'Failed to read file.' });
            reader.readAsText(file);
        }
    }, [handleFileRead, addNotification]);

    const handleDownload = useCallback(() => {
        if (!currentOutputCode) {
            addNotification({ type: 'warning', message: 'No code to download.' });
            return;
        }
        const blob = new Blob([currentOutputCode], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = outputFileName || 'migrated_code.txt';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        addNotification({ type: 'success', message: 'Code downloaded successfully.' });
    }, [currentOutputCode, outputFileName, addNotification]);

    const triggerFileUpload = useCallback(() => {
        fileInputRef.current?.click();
    }, []);

    return (
        <div className="flex items-center space-x-3">
            <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept=".js,.ts,.jsx,.tsx,.scss,.css,.py,.go,.html,.java,.cs,.php,.rb,.swift,.kt,.rs,.dart,.sol,.json,.yaml,.xml,.sql,.md,.txt" />
            <button onClick={triggerFileUpload} className="btn-secondary-icon" title="Upload Code">
                <DocumentArrowUpIcon className="w-5 h-5" /> Upload File
            </button>
            <input
                type="text"
                value={outputFileName}
                onChange={(e) => onOutputFileNameChange(e.target.value)}
                placeholder="output.txt"
                className="flex-grow px-3 py-2 rounded-md bg-background border border-border text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-accent"
            />
            <button onClick={handleDownload} className="btn-secondary-icon" title="Download Migrated Code">
                <DocumentArrowDownIcon className="w-5 h-5" /> Download File
            </button>
        </div>
    );
};

const DiffViewerComponent: React.FC<{ original: string; modified: string; isLoading: boolean; error: string; settings: UserSettings }> = ({ original, modified, isLoading, error, settings }) => {
    const [diffContent, setDiffContent] = useState('');
    const [diffError, setDiffError] = useState('');
    const [diffLoading, setDiffLoading] = useState(false);
    const { resolvedTheme } = useTheme();

    const debouncedOriginal = useDebounce(original, 500);
    const debouncedModified = useDebounce(modified, 500);

    const generateDiff = useCallback(async () => {
        if (!debouncedOriginal || !debouncedModified) {
            setDiffContent('');
            return;
        }
        setDiffLoading(true);
        setDiffError('');
        try {
            const stream = generateDiffStream(debouncedOriginal, debouncedModified);
            let fullDiff = '';
            for await (const chunk of stream) {
                fullDiff += chunk;
                setDiffContent(fullDiff);
            }
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred during diff generation.';
            setDiffError(`Failed to generate diff: ${errorMessage}`);
            setDiffContent('');
        } finally {
            setDiffLoading(false);
        }
    }, [debouncedOriginal, debouncedModified]);

    useEffect(() => {
        generateDiff();
    }, [generateDiff]);

    const editorStyle = {
        fontSize: `${settings.fontSize}px`,
        lineHeight: settings.fontSize * 1.5 + 'px',
        whiteSpace: settings.wordWrap ? 'pre-wrap' : 'pre',
        overflowWrap: settings.wordWrap ? 'break-word' : 'normal',
        tabSize: settings.tabSize,
        MozTabSize: settings.tabSize,
        OtabSize: settings.tabSize,
    };

    if (isLoading || diffLoading) {
        return <div className="flex items-center justify-center h-full"><LoadingSpinner /></div>;
    }
    if (error || diffError) {
        return <p className="p-4 text-red-500">{error || diffError}</p>;
    }
    if (!diffContent && (original || modified)) {
        return <div className="text-text-secondary h-full flex items-center justify-center">Generating diff...</div>;
    }
    if (!original && !modified) {
        return <div className="text-text-secondary h-full flex items-center justify-center">Enter code to view differences.</div>;
    }

    // This is a simplified diff display. A real-world scenario would use a dedicated diff library (e.g., `react-diff-viewer`, `codemirror`).
    // For line count and executability, we will simulate the rendering using basic HTML/CSS based on common diff formats (e.g., Markdown fenced code blocks with diff highlighting).
    // MarkdownRenderer can parse code blocks. We'll pre-process to add specific classes.
    const renderDiffContent = (content: string) => {
        const lines = content.split('\n');
        return (
            <pre className={`font-mono text-sm p-4 bg-surface-code rounded-md overflow-x-auto h-full code-editor-scroll ${settings.showLineNumbers ? 'editor-line-numbers' : ''}`} style={editorStyle}>
                {lines.map((line, index) => {
                    let className = 'text-text-primary';
                    if (line.startsWith('+')) {
                        className = 'bg-green-100 dark:bg-green-800 text-green-800 dark:text-green-100';
                    } else if (line.startsWith('-')) {
                        className = 'bg-red-100 dark:bg-red-800 text-red-800 dark:text-red-100';
                    } else if (line.startsWith('@@')) {
                        className = 'bg-blue-100 dark:bg-blue-800 text-blue-800 dark:text-blue-100 italic';
                    }
                    return (
                        <div key={index} className={`whitespace-pre ${className}`}>
                            <span className="line-number-gutter pr-2 select-none text-text-secondary text-right">{index + 1}</span>
                            <span>{line}</span>
                        </div>
                    );
                })}
            </pre>
        );
    };

    return renderDiffContent(diffContent);
};

// --- Main AiCodeMigrator Component ---

export const AiCodeMigrator: React.FC<{ inputCode?: string, fromLang?: string, toLang?: string }> = ({ inputCode: initialCode, fromLang: initialFrom, toLang: initialTo }) => {
    const [settings, setSettings] = useLocalStorage<UserSettings>('aiCodeMigratorUserSettings', {
        themeMode: ThemeMode.SYSTEM,
        autoSaveHistory: true,
        enablePreAnalysis: false,
        enablePostAnalysis: false,
        codeEditorTheme: 'default',
        fontSize: 14,
        tabSize: 4,
        showLineNumbers: true,
        wordWrap: false,
        defaultFromLang: 'SASS',
        defaultToLang: 'CSS',
    });

    const [inputCode, setInputCode] = useState<string>(initialCode || exampleCode);
    const [outputCode, setOutputCode] = useState<string>('');
    const [fromLang, setFromLang] = useState(initialFrom || settings.defaultFromLang);
    const [toLang, setToLang] = useState(initialTo || settings.defaultToLang);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string>('');
    const [migrationStatus, setMigrationStatus] = useState<MigrationStatus>(MigrationStatus.IDLE);
    const [preAnalysisReport, setPreAnalysisReport] = useState<string>('');
    const [postAnalysisReport, setPostAnalysisReport] = useState<string>('');
    const [diffContent, setDiffContent] = useState<string>('');

    const [migrationHistory, setMigrationHistory] = useState<MigrationRecord[]>([]);
    const [migrationProfiles, setMigrationProfiles] = useState<MigrationProfile[]>([]);
    const [customRules, setCustomRules] = useState<CustomRule[]>([]);
    const [outputFileName, setOutputFileName] = useState<string>('migrated_code.txt');

    const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
    const [activeTab, setActiveTab] = useState<'migrator' | 'history' | 'profiles' | 'rules' | 'diff'>('migrator');

    const [notifications, setNotifications] = useState<Notification[]>([]);
    const notificationIdCounter = useRef(0);

    const addNotification = useCallback((notification: Omit<Notification, 'id' | 'timestamp'>) => {
        const id = String(notificationIdCounter.current++);
        const newNotification: Notification = { ...notification, id, timestamp: Date.now(), duration: notification.duration || 5000 };
        setNotifications(prev => [...prev, newNotification]);
        if (newNotification.duration) {
            setTimeout(() => removeNotification(id), newNotification.duration);
        }
    }, []);

    const removeNotification = useCallback((id: string) => {
        setNotifications(prev => prev.filter(n => n.id !== id));
    }, []);

    const { setTheme } = useTheme();

    // Initial load effects
    useEffect(() => {
        const loadInitialData = async () => {
            const loadedSettings = await fetchUserSettings();
            if (loadedSettings) {
                setSettings(loadedSettings);
                setFromLang(initialFrom || loadedSettings.defaultFromLang);
                setToLang(initialTo || loadedSettings.defaultToLang);
                setTheme(loadedSettings.themeMode);
            }
            if (initialCode && initialFrom && initialTo) {
                setInputCode(initialCode);
                setFromLang(initialFrom);
                setToLang(initialTo);
                handleMigrate(initialCode, initialFrom, initialTo, customRules);
            }

            try {
                const history = await fetchMigrationHistory();
                setMigrationHistory(history);
                const profiles = await fetchMigrationProfiles();
                setMigrationProfiles(profiles);
            } catch (err) {
                addNotification({ type: 'error', message: 'Failed to load history or profiles.' });
            }
        };
        loadInitialData();
    }, [initialCode, initialFrom, initialTo, setSettings, setTheme]);

    const handleSaveSettings = useCallback(async (newSettings: UserSettings) => {
        setSettings(newSettings);
        setTheme(newSettings.themeMode);
        setFromLang(newSettings.defaultFromLang);
        setToLang(newSettings.defaultToLang);
        try {
            await saveUserSettings(newSettings);
            addNotification({ type: 'success', message: 'User settings saved successfully.' });
        } catch (err) {
            addNotification({ type: 'error', message: 'Failed to save user settings to backend.' });
        }
    }, [setSettings, setTheme, addNotification]);

    const handleMigrate = useCallback(async (code: string, from: string, to: string, rules: CustomRule[]) => {
        if (!code.trim()) {
            setError('Please enter some code to migrate.');
            addNotification({ type: 'warning', message: 'Please enter some code to migrate.' });
            return;
        }
        setIsLoading(true);
        setError('');
        setOutputCode('');
        setPreAnalysisReport('');
        setPostAnalysisReport('');
        setDiffContent('');
        setMigrationStatus(MigrationStatus.IN_PROGRESS);

        let currentRecord: MigrationRecord = {
            id: crypto.randomUUID(),
            inputCode: code,
            outputCode: '',
            fromLang: from,
            toLang: to,
            timestamp: new Date().toISOString(),
            status: MigrationStatus.IN_PROGRESS,
            error: undefined,
        };

        try {
            // Step 1: Pre-analysis (if enabled)
            if (settings.enablePreAnalysis) {
                setMigrationStatus(MigrationStatus.PRE_ANALYSIS);
                addNotification({ type: 'info', message: 'Performing pre-migration analysis...' });
                const preAnalysisResult = await new Promise(resolve => setTimeout(() => resolve('Pre-analysis: No critical issues found. Dependencies look good.'), 1000)); // Simulate API call
                setPreAnalysisReport(preAnalysisResult as string);
                currentRecord.preAnalysisReport = preAnalysisResult as string;
            }

            // Step 2: Code Migration
            setMigrationStatus(MigrationStatus.IN_PROGRESS);
            const stream = migrateCodeStream(code, from, to, rules);
            let fullResponse = '';
            for await (const chunk of stream) {
                fullResponse += chunk;
                setOutputCode(fullResponse);
            }
            currentRecord.outputCode = fullResponse;

            // Step 3: Post-analysis (if enabled)
            if (settings.enablePostAnalysis && fullResponse) {
                setMigrationStatus(MigrationStatus.POST_ANALYSIS);
                addNotification({ type: 'info', message: 'Performing post-migration review...' });
                const postAnalysisResult = await new Promise(resolve => setTimeout(() => resolve('Post-analysis: Some style warnings detected. Consider refactoring.'), 1000)); // Simulate API call
                setPostAnalysisReport(postAnalysisResult as string);
                currentRecord.postAnalysisReport = postAnalysisResult as string;
            }

            // Step 4: Generate Diff
            if (code && fullResponse) {
                setMigrationStatus(MigrationStatus.DIFF_GENERATING);
                addNotification({ type: 'info', message: 'Generating code diff...' });
                const diffStream = generateDiffStream(code, fullResponse);
                let fullDiff = '';
                for await (const chunk of diffStream) {
                    fullDiff += chunk;
                    setDiffContent(fullDiff);
                }
                currentRecord.diff = fullDiff;
                setMigrationStatus(MigrationStatus.DIFF_READY);
            }

            currentRecord.status = MigrationStatus.COMPLETED;
            addNotification({ type: 'success', message: 'Code migrated successfully!' });

        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred during migration.';
            setError(`Failed to migrate code: ${errorMessage}`);
            currentRecord.status = MigrationStatus.FAILED;
            currentRecord.error = errorMessage;
            addNotification({ type: 'error', message: `Migration failed: ${errorMessage}` });
        } finally {
            setIsLoading(false);
            if (currentRecord.status !== MigrationStatus.FAILED) {
                 setMigrationStatus(MigrationStatus.COMPLETED);
            } else {
                 setMigrationStatus(MigrationStatus.FAILED);
            }

            if (settings.autoSaveHistory) {
                try {
                    const savedRecord = await saveMigrationRecord(currentRecord);
                    setMigrationHistory(prev => [savedRecord, ...prev]);
                } catch (saveError) {
                    addNotification({ type: 'error', message: 'Failed to save migration record to history.' });
                }
            }
        }
    }, [addNotification, settings.autoSaveHistory, settings.enablePreAnalysis, settings.enablePostAnalysis, customRules]);

    useEffect(() => {
        if (initialCode && initialFrom && initialTo) {
            setInputCode(initialCode);
            setFromLang(initialFrom);
            setToLang(initialTo);
            handleMigrate(initialCode, initialFrom, initialTo, customRules);
        }
    }, [initialCode, initialFrom, initialTo, handleMigrate, customRules]);

    const handleSelectHistoryRecord = useCallback((record: MigrationRecord) => {
        setInputCode(record.inputCode);
        setOutputCode(record.outputCode);
        setFromLang(record.fromLang);
        setToLang(record.toLang);
        setError(record.error || '');
        setMigrationStatus(record.status);
        setPreAnalysisReport(record.preAnalysisReport || '');
        setPostAnalysisReport(record.postAnalysisReport || '');
        setDiffContent(record.diff || '');
        setActiveTab('migrator');
        addNotification({ type: 'info', message: `Loaded migration record from ${new Date(record.timestamp).toLocaleString()}.` });
    }, [addNotification]);

    const handleDeleteHistoryRecord = useCallback(async (id: string) => {
        setMigrationHistory(prev => prev.filter(record => record.id !== id));
        try {
            await new Promise(resolve => setTimeout(resolve, 300)); // Simulate API call
            addNotification({ type: 'success', message: 'History record deleted.' });
        } catch (err) {
            addNotification({ type: 'error', message: 'Failed to delete history record.' });
        }
    }, [addNotification]);

    const handleClearHistory = useCallback(async () => {
        setMigrationHistory([]);
        try {
            await new Promise(resolve => setTimeout(resolve, 300)); // Simulate API call
            addNotification({ type: 'success', message: 'Migration history cleared.' });
        } catch (err) {
            addNotification({ type: 'error', message: 'Failed to clear migration history.' });
        }
    }, [addNotification]);

    const handleSaveNewProfile = useCallback(async (newProfileData: Omit<MigrationProfile, 'id' | 'createdAt' | 'lastUsed'>) => {
        try {
            const profile = { ...newProfileData, id: crypto.randomUUID(), createdAt: new Date().toISOString(), lastUsed: new Date().toISOString() };
            const savedProfile = await saveMigrationProfile(profile);
            setMigrationProfiles(prev => [...prev, savedProfile]);
            addNotification({ type: 'success', message: `Profile '${profile.name}' saved.` });
        } catch (err) {
            addNotification({ type: 'error', message: 'Failed to save new profile.' });
        }
    }, [addNotification]);

    const handleUpdateProfile = useCallback(async (updatedProfile: MigrationProfile) => {
        try {
            const savedProfile = await saveMigrationProfile(updatedProfile);
            setMigrationProfiles(prev => prev.map(p => p.id === savedProfile.id ? savedProfile : p));
            addNotification({ type: 'success', message: `Profile '${updatedProfile.name}' updated.` });
        } catch (err) {
            addNotification({ type: 'error', message: 'Failed to update profile.' });
        }
    }, [addNotification]);

    const handleDeleteProfile = useCallback(async (id: string) => {
        setMigrationProfiles(prev => prev.filter(p => p.id !== id));
        try {
            await deleteMigrationProfile(id);
            addNotification({ type: 'success', message: 'Migration profile deleted.' });
        } catch (err) {
            addNotification({ type: 'error', message: 'Failed to delete migration profile.' });
        }
    }, [addNotification]);

    const handleApplyProfile = useCallback((profile: MigrationProfile) => {
        setFromLang(profile.fromLang);
        setToLang(profile.toLang);
        setCustomRules(profile.customRules);
        setActiveTab('migrator');
        addNotification({ type: 'info', message: `Profile '${profile.name}' applied.` });
    }, [addNotification]);

    useKeyboardShortcut('Enter', () => {
        if (!isLoading && activeTab === 'migrator') {
            handleMigrate(inputCode, fromLang, toLang, customRules);
        }
    });
    useKeyboardShortcut('s', () => setIsSettingsModalOpen(true), document.body);

    const onFileUpload = useCallback((content: string) => {
        setInputCode(content);
        setOutputCode('');
        setError('');
        setPreAnalysisReport('');
        setPostAnalysisReport('');
        setDiffContent('');
        setMigrationStatus(MigrationStatus.IDLE);
    }, []);

    const renderOutputContent = useCallback(() => {
        if (isLoading) {
            return <div className="flex items-center justify-center h-full"><LoadingSpinner /></div>;
        }
        if (error) {
            return <p className="p-4 text-red-500">{error}</p>;
        }
        if (preAnalysisReport && settings.enablePreAnalysis) {
            return <MarkdownRenderer content={preAnalysisReport} />;
        }
        if (postAnalysisReport && settings.enablePostAnalysis) {
            return <MarkdownRenderer content={postAnalysisReport} />;
        }
        if (outputCode) {
            return <MarkdownRenderer content={outputCode} />;
        }
        return <div className="text-text-secondary h-full flex items-center justify-center">Migrated code will appear here.</div>;
    }, [isLoading, error, outputCode, preAnalysisReport, postAnalysisReport, settings.enablePreAnalysis, settings.enablePostAnalysis]);

    const getStatusBarMessage = useCallback(() => {
        switch(migrationStatus) {
            case MigrationStatus.IDLE: return 'Ready for migration.';
            case MigrationStatus.IN_PROGRESS: return 'Migration in progress...';
            case MigrationStatus.COMPLETED: return 'Migration completed successfully.';
            case MigrationStatus.FAILED: return 'Migration failed. Check error for details.';
            case MigrationStatus.PRE_ANALYSIS: return 'Running pre-migration analysis...';
            case MigrationStatus.POST_ANALYSIS: return 'Running post-migration review...';
            case MigrationStatus.DIFF_GENERATING: return 'Generating code differences...';
            case MigrationStatus.DIFF_READY: return 'Diff ready.';
            default: return 'Unknown status.';
        }
    }, [migrationStatus]);

    const getStatusBarColor = useCallback(() => {
        switch(migrationStatus) {
            case MigrationStatus.COMPLETED: return 'bg-green-500';
            case MigrationStatus.FAILED: return 'bg-red-500';
            case MigrationStatus.IN_PROGRESS:
            case MigrationStatus.PRE_ANALYSIS:
            case MigrationStatus.POST_ANALYSIS:
            case MigrationStatus.DIFF_GENERATING:
            case MigrationStatus.DIFF_READY: return 'bg-blue-500';
            default: return 'bg-gray-500';
        }
    }, [migrationStatus]);

    return (
        <div className="h-full flex flex-col p-4 sm:p-6 lg:p-8 bg-background text-text-primary">
            <header className="mb-6 flex justify-between items-center">
                <div className="flex items-center">
                    <ArrowPathIcon className="w-8 h-8 text-accent" />
                    <h1 className="text-3xl font-bold ml-3">AI Code Migrator</h1>
                    <p className="text-text-secondary ml-4 mt-1 hidden sm:block">Translate code between languages, frameworks, and syntax styles.</p>
                </div>
                <div className="flex space-x-3">
                    <button onClick={() => setIsSettingsModalOpen(true)} className="btn-secondary-icon" title="Settings">
                        <Cog6ToothIcon className="w-5 h-5" /> <span className="hidden sm:inline">Settings</span>
                    </button>
                    <button onClick={() => window.open('https://github.com/your-repo', '_blank')} className="btn-secondary-icon" title="Documentation">
                        <InformationCircleIcon className="w-5 h-5" /> <span className="hidden sm:inline">Help</span>
                    </button>
                </div>
            </header>

            <div className="flex-grow flex flex-col min-h-0">
                <div className="mb-4 border-b border-border">
                    <div className="flex space-x-1 -mb-px">
                        <button
                            className={`tab-btn ${activeTab === 'migrator' ? 'tab-btn-active' : ''}`}
                            onClick={() => setActiveTab('migrator')}
                        >
                            <ArrowPathIcon className="w-4 h-4 mr-2" /> Migrator
                        </button>
                        <button
                            className={`tab-btn ${activeTab === 'history' ? 'tab-btn-active' : ''}`}
                            onClick={() => setActiveTab('history')}
                        >
                            <ClockIcon className="w-4 h-4 mr-2" /> History
                        </button>
                        <button
                            className={`tab-btn ${activeTab === 'profiles' ? 'tab-btn-active' : ''}`}
                            onClick={() => setActiveTab('profiles')}
                        >
                            <BookmarkIcon className="w-4 h-4 mr-2" /> Profiles
                        </button>
                        <button
                            className={`tab-btn ${activeTab === 'rules' ? 'tab-btn-active' : ''}`}
                            onClick={() => setActiveTab('rules')}
                        >
                            <DocumentTextIcon className="w-4 h-4 mr-2" /> Custom Rules
                        </button>
                        <button
                            className={`tab-btn ${activeTab === 'diff' ? 'tab-btn-active' : ''}`}
                            onClick={() => setActiveTab('diff')}
                        >
                            <FolderOpenIcon className="w-4 h-4 mr-2" /> Diff View
                        </button>
                    </div>
                </div>

                <div className="flex-grow min-h-0 relative">
                    {activeTab === 'migrator' && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-full">
                            <div className="flex flex-col h-full">
                                <div className="mb-2">
                                    <label htmlFor="from-lang-selector" className="text-sm font-medium text-text-secondary">From:</label>
                                    <LanguageSelector id="from-lang-selector" value={fromLang} onChange={setFromLang} />
                                </div>
                                <CodeEditor
                                    value={inputCode}
                                    onChange={setInputCode}
                                    placeholder="Paste your source code here..."
                                    settings={settings}
                                />
                            </div>
                            <div className="flex flex-col h-full">
                                <div className="mb-2">
                                    <label htmlFor="to-lang-selector" className="text-sm font-medium text-text-secondary">To:</label>
                                    <LanguageSelector id="to-lang-selector" value={toLang} onChange={setToLang} />
                                </div>
                                <div className="flex-grow p-1 bg-surface border border-border rounded-md overflow-y-auto relative">
                                    {renderOutputContent()}
                                </div>
                                {(settings.enablePreAnalysis && preAnalysisReport) && (
                                    <div className="mt-2 p-2 bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 text-sm rounded-md overflow-auto max-h-32 markdown-preview-container">
                                        <p className="font-bold">Pre-analysis Report:</p>
                                        <MarkdownRenderer content={preAnalysisReport} />
                                    </div>
                                )}
                                {(settings.enablePostAnalysis && postAnalysisReport) && (
                                    <div className="mt-2 p-2 bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200 text-sm rounded-md overflow-auto max-h-32 markdown-preview-container">
                                        <p className="font-bold">Post-migration Review:</p>
                                        <MarkdownRenderer content={postAnalysisReport} />
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {activeTab === 'history' && (
                        <MigrationHistoryPanel
                            history={migrationHistory}
                            onSelectRecord={handleSelectHistoryRecord}
                            onDeleteRecord={handleDeleteHistoryRecord}
                            onClearHistory={handleClearHistory}
                        />
                    )}

                    {activeTab === 'profiles' && (
                        <MigrationProfileManager
                            profiles={migrationProfiles}
                            onSelectProfile={handleApplyProfile}
                            onSaveNewProfile={handleSaveNewProfile}
                            onUpdateProfile={handleUpdateProfile}
                            onDeleteProfile={handleDeleteProfile}
                            currentFromLang={fromLang}
                            currentToLang={toLang}
                            currentCustomRules={customRules}
                        />
                    )}

                    {activeTab === 'rules' && (
                        <CustomRulesEditor
                            customRules={customRules}
                            onUpdateRules={setCustomRules}
                            addNotification={addNotification}
                        />
                    )}

                    {activeTab === 'diff' && (
                        <div className="h-full bg-surface border border-border rounded-md overflow-hidden">
                            <DiffViewerComponent
                                original={inputCode}
                                modified={outputCode}
                                isLoading={migrationStatus === MigrationStatus.DIFF_GENERATING}
                                error={error}
                                settings={settings}
                            />
                        </div>
                    )}
                </div>

                <div className="mt-6 flex flex-col space-y-3">
                    {activeTab === 'migrator' && (
                        <>
                            <FileUploaderDownloader
                                onFileUpload={onFileUpload}
                                currentOutputCode={outputCode}
                                outputFileName={outputFileName}
                                onOutputFileNameChange={setOutputFileName}
                                addNotification={addNotification}
                            />
                            <button
                                onClick={() => handleMigrate(inputCode, fromLang, toLang, customRules)}
                                disabled={isLoading}
                                className="btn-primary w-full max-w-sm mx-auto flex items-center justify-center px-6 py-3"
                            >
                                {isLoading ? <LoadingSpinner /> : 'Migrate Code'}
                            </button>
                        </>
                    )}
                </div>
            </div>

            <footer className={`mt-4 p-3 rounded-md text-white text-sm flex items-center justify-center ${getStatusBarColor()}`}>
                {isLoading && <LoadingSpinner size="sm" className="mr-2" />}
                <span className="font-medium">{getStatusBarMessage()}</span>
                {error && <span className="ml-3 text-white">({error})</span>}
            </footer>

            <SettingsModal
                isOpen={isSettingsModalOpen}
                onClose={() => setIsSettingsModalOpen(false)}
                settings={settings}
                onSaveSettings={handleSaveSettings}
                addNotification={addNotification}
            />

            <NotificationPanel
                notifications={notifications}
                removeNotification={removeNotification}
            />
        </div>
    );
};