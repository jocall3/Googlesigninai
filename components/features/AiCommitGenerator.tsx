```typescript
import React, { useState, useCallback, useEffect, useRef, useMemo, createContext, useContext, useReducer } from 'react';
import { generateCommitMessageStream, refineCommitMessageStream, fetchCommitTemplates, saveCommitTemplate, deleteCommitTemplate, fetchUserSettings, updateUserSettings, fetchCommitHistory, saveCommitHistoryEntry, clearCommitHistory, fetchAnalyticsData, recordAnalyticsEvent, generateCommitSummary, generateConventionalCommit } from '../../services/index.ts';
import { downloadFile } from '../../services/fileUtils.ts';
import { GitBranchIcon, ArrowDownTrayIcon, ShareIcon, HistoryIcon, Cog6ToothIcon, XMarkIcon, PlusIcon, TrashIcon, InformationCircleIcon, DocumentDuplicateIcon, PlayIcon, StopIcon, CodeBracketIcon, SparklesIcon, ChevronDownIcon, ChevronRightIcon, SunIcon, MoonIcon, ClipboardDocumentCheckIcon, ChatBubbleBottomCenterTextIcon, Squares2X2Icon, FunnelIcon, CalendarDaysIcon, ChartBarIcon, TagIcon, FaceSmileIcon, ArrowPathIcon, ChevronUpIcon } from '../icons.tsx';
import { LoadingSpinner } from '../shared/index.ts';

// --- Shared UI Components (simulated/expanded) ---
interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  className?: string;
}

const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, children, className }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black bg-opacity-70">
      <div className={`bg-surface rounded-lg shadow-xl max-w-lg w-full p-6 flex flex-col max-h-[90vh] ${className || ''}`}>
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-bold text-text-primary">{title}</h2>
          <button onClick={onClose} className="btn-icon">
            <XMarkIcon className="w-6 h-6 text-text-secondary hover:text-text-primary" />
          </button>
        </div>
        <div className="flex-grow overflow-y-auto custom-scrollbar">
          {children}
        </div>
      </div>
    </div>
  );
};

interface TooltipProps {
  content: string;
  children: React.ReactElement;
}

const Tooltip: React.FC<TooltipProps> = ({ content, children }) => {
  const [show, setShow] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const handleMouseEnter = useCallback(() => setShow(true), []);
  const handleMouseLeave = useCallback(() => setShow(false), []);

  return (
    <div className="relative inline-block" ref={triggerRef}>
      {React.cloneElement(children, {
        onMouseEnter: handleMouseEnter,
        onMouseLeave: handleMouseLeave,
        onFocus: handleMouseEnter,
        onBlur: handleMouseLeave,
      })}
      {show && (
        <div
          ref={tooltipRef}
          className="absolute z-50 px-3 py-1 text-sm bg-gray-800 text-white rounded-md whitespace-nowrap -translate-x-1/2 left-1/2 bottom-full mb-2 opacity-90"
        >
          {content}
        </div>
      )}
    </div>
  );
};

interface AlertDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
}

const AlertDialog: React.FC<AlertDialogProps> = ({ isOpen, onClose, onConfirm, title, message, confirmText = 'Confirm', cancelText = 'Cancel' }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black bg-opacity-70">
      <div className="bg-surface rounded-lg shadow-xl max-w-sm w-full p-6">
        <h3 className="text-lg font-bold text-text-primary mb-3">{title}</h3>
        <p className="text-text-secondary mb-6">{message}</p>
        <div className="flex justify-end gap-3">
          <button onClick={onClose} className="btn-secondary px-4 py-2">
            {cancelText}
          </button>
          <button onClick={onConfirm} className="btn-danger px-4 py-2">
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

interface TabsProps {
  activeTab: number;
  onTabChange: (index: number) => void;
  children: React.ReactElement<TabProps>[];
}

const Tabs: React.FC<TabsProps> = ({ activeTab, onTabChange, children }) => {
  return (
    <div className="flex border-b border-border mb-4">
      {React.Children.map(children, (child, index) =>
        React.cloneElement(child, {
          isActive: index === activeTab,
          onClick: () => onTabChange(index),
        })
      )}
    </div>
  );
};

interface TabProps {
  isActive?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}

const Tab: React.FC<TabProps> = ({ isActive, onClick, children }) => {
  return (
    <button
      className={`px-4 py-2 text-sm font-medium ${
        isActive
          ? 'border-b-2 border-primary text-primary'
          : 'text-text-secondary hover:text-text-primary'
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  );
};

interface TabPanelProps {
  index: number;
  activeTab: number;
  children: React.ReactNode;
}

const TabPanel: React.FC<TabPanelProps> = ({ index, activeTab, children }) => {
  if (index !== activeTab) return null;
  return <div>{children}</div>;
};

interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label?: string;
  description?: string;
  actionButton?: {
    text: string;
    onClick: () => void;
    className?: string;
  };
}

const InputField: React.FC<InputFieldProps> = ({ id, label, description, actionButton, className, ...props }) => {
  return (
    <div className={`mb-3 ${className || ''}`}>
      {label && <label htmlFor={id} className="block text-sm font-medium text-text-secondary mb-1">{label}</label>}
      <div className="flex items-center">
        <input
          id={id}
          className="flex-grow p-2 bg-surface border border-border rounded-l-md text-text-primary focus:ring-2 focus:ring-primary focus:outline-none"
          {...props}
        />
        {actionButton && (
          <button
            onClick={actionButton.onClick}
            className={`p-2 bg-surface-hover border border-l-0 border-border rounded-r-md text-text-secondary ${actionButton.className || ''}`}
          >
            {actionButton.text}
          </button>
        )}
      </div>
      {description && <p className="text-xs text-text-tertiary mt-1">{description}</p>}
    </div>
  );
};

interface SelectFieldProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label?: string;
  options: { value: string; label: string }[];
  description?: string;
  hideLabel?: boolean;
}

const SelectField: React.FC<SelectFieldProps> = ({ id, label, options, description, className, hideLabel, ...props }) => {
  return (
    <div className={`mb-3 ${className || ''}`}>
      {label && !hideLabel && <label htmlFor={id} className="block text-sm font-medium text-text-secondary mb-1">{label}</label>}
      <select
        id={id}
        className="w-full p-2 bg-surface border border-border rounded-md text-text-primary focus:ring-2 focus:ring-primary focus:outline-none"
        {...props}
      >
        {options.map(option => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
      {description && <p className="text-xs text-text-tertiary mt-1">{description}</p>}
    </div>
  );
};

interface CheckboxFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  description?: string;
}

const CheckboxField: React.FC<CheckboxFieldProps> = ({ id, label, description, className, ...props }) => {
  return (
    <div className={`flex items-center mb-3 ${className || ''}`}>
      <input
        type="checkbox"
        id={id}
        className="mr-2 accent-primary"
        {...props}
      />
      <label htmlFor={id} className="text-sm font-medium text-text-secondary">{label}</label>
      {description && <p className="text-xs text-text-tertiary mt-1 ml-6">{description}</p>}
    </div>
  );
};


// --- Utility Types and Interfaces ---
type AppTheme = 'light' | 'dark' | 'system';

interface CommitHistoryEntry {
  id: string;
  diff: string;
  message: string;
  timestamp: number;
  tags?: string[];
  sentimentScore?: number;
  lineAddedCount?: number;
  lineRemovedCount?: number;
  diffSummary?: string;
  modelUsed?: string;
  templateIdUsed?: string;
}

interface CommitTemplate {
  id: string;
  name: string;
  template: string;
  isActive: boolean;
  type: 'custom' | 'conventional';
  description?: string;
  validationRegex?: string;
  exampleUsage?: string;
}

interface UserSettings {
  preferredModel: string;
  apiKey: string;
  autoSaveHistory: boolean;
  maxHistoryEntries: number;
  enableRefinement: boolean;
  defaultTemplateId: string | null;
  syntaxHighlightingTheme: string;
  diffViewMode: 'unified' | 'side-by-side';
  autoGenerateOnDiffChange: boolean;
  showDiffLineNumbers: boolean;
  appTheme: AppTheme;
  preferredLanguage: string;
  enableAnalytics: boolean;
  conventionalCommitType: string;
  conventionalCommitScope: string;
  maxSubjectLength: number;
  commitBodyWrap: 'none' | '72' | '80';
  temperature: number;
  maxTokens: number;
  customApiEndpoint: string;
}

interface DiffLine {
  type: 'added' | 'removed' | 'unchanged' | 'header' | 'blank';
  content: string;
  lineNumber?: number;
  originalLineNumber?: number;
}

interface DiffHunk {
  header: string;
  lines: DiffLine[];
  originalStart: number;
  originalLength: number;
  newStart: number;
  newLength: number;
}

interface DiffFile {
  originalPath: string;
  newPath: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  hunks: DiffHunk[];
  index?: string;
}

interface ParsedDiff {
  files: DiffFile[];
}

interface GenerationOptions {
  model: string;
  templateId: string | null;
  refinementPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  conventionalCommitType?: string;
  conventionalCommitScope?: string;
  maxSubjectLength?: number;
  commitBodyWrap?: 'none' | '72' | '80';
}

interface RefinementOptions {
  action: 'shorter' | 'longer' | 'fix_grammar' | 'custom_prompt' | 'to_conventional' | 'add_details' | 'summarize';
  customPrompt?: string;
}

interface ToastNotification {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  duration?: number;
}

type ToastAction =
  | { type: 'ADD_TOAST'; payload: ToastNotification }
  | { type: 'REMOVE_TOAST'; payload: string };

interface AnalyticsData {
  totalGenerations: number;
  totalRefinements: number;
  generationsByModel: Record<string, number>;
  refinementsByType: Record<string, number>;
  historyEntriesCount: number;
  lastActive: number;
}

// --- Constants ---
const DEFAULT_SETTINGS: UserSettings = {
  preferredModel: 'gemini-pro',
  apiKey: '',
  autoSaveHistory: true,
  maxHistoryEntries: 50,
  enableRefinement: true,
  defaultTemplateId: null,
  syntaxHighlightingTheme: 'default-dark',
  diffViewMode: 'unified',
  autoGenerateOnDiffChange: false,
  showDiffLineNumbers: true,
  appTheme: 'dark',
  preferredLanguage: 'en',
  enableAnalytics: true,
  conventionalCommitType: 'feat',
  conventionalCommitScope: '',
  maxSubjectLength: 72,
  commitBodyWrap: '72',
  temperature: 0.7,
  maxTokens: 500,
  customApiEndpoint: '',
};

const CONVENTIONAL_COMMIT_TYPES = [
  { value: 'feat', label: 'feat: A new feature' },
  { value: 'fix', label: 'fix: A bug fix' },
  { value: 'docs', label: 'docs: Documentation only changes' },
  { value: 'style', label: 'style: Changes that do not affect the meaning of the code (white-space, formatting, missing semi-colons, etc)' },
  { value: 'refactor', label: 'refactor: A code change that neither fixes a bug nor adds a feature' },
  { value: 'perf', label: 'perf: A code change that improves performance' },
  { value: 'test', label: 'test: Adding missing tests or correcting existing tests' },
  { value: 'build', label: 'build: Changes that affect the build system or external dependencies (example scopes: gulp, broccoli, npm)' },
  { value: 'ci', label: 'ci: Changes to our CI configuration files and scripts (example scopes: Travis, Circle, BrowserStack, SauceLabs)' },
  { value: 'chore', label: 'chore: Other changes that don\'t modify src or test files' },
  { value: 'revert', label: 'revert: Reverts a previous commit' },
  { value: 'merge', label: 'merge: Merge commit' },
];

const DEFAULT_TEMPLATES: CommitTemplate[] = [
  { id: 'conventional-commit', name: 'Conventional Commit', template: '{type}({scope}): {subject}\n\n{body}\n\n{footer}', isActive: true, type: 'conventional', description: 'Adheres to Conventional Commits specification.', exampleUsage: 'feat(auth): Add user authentication flow' },
  { id: 'simple-summary', name: 'Simple Summary', template: '{diff_summary}', isActive: true, type: 'custom', description: 'A short, concise summary of changes.', exampleUsage: 'Update button label to use `label` prop' },
  { id: 'jira-integration', name: 'Jira Integration', template: '[JIRA-{issue_id}] {diff_summary}\n\nRefs: JIRA-{issue_id}', isActive: true, type: 'custom', description: 'Includes Jira issue ID in the message.', exampleUsage: '[JIRA-123] Fix: Login button not clickable' },
  { id: 'gitmoji', name: 'Gitmoji Template', template: ':{emoji}: {type}: {subject}', isActive: true, type: 'custom', description: 'Combines Gitmoji with conventional commit subject.', exampleUsage: ':sparkles: feat: Implement dark mode toggle' },
];

const EXAMPLE_DIFF = `diff --git a/src/components/Button.tsx b/src/components/Button.tsx
index 1b2c3d4..5e6f7g8 100644
--- a/src/components/Button.tsx
+++ b/src/components/Button.tsx
@@ -1,7 +1,7 @@
 import React from 'react';
 
 interface ButtonProps {
-  text: string;
+  label: string;
   onClick: () => void;
 }
diff --git a/src/utils/math.ts b/src/utils/math.ts
new file mode 100644
index 0000000..f8e9a0c
--- /dev/null
+++ b/src/utils/math.ts
@@ -0,0 +1,5 @@
+export const add = (a: number, b: number): number => {
+  return a + b;
+};
+
+export const subtract = (a: number, b: number): number => a - b;
`;

const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
];

// --- Contexts ---
const SettingsContext = createContext<[UserSettings, React.Dispatch<React.SetStateAction<UserSettings>>] | undefined>(undefined);
const CommitHistoryContext = createContext<[CommitHistoryEntry[], (history: CommitHistoryEntry[]) => Promise<void>] | undefined>(undefined);
const CommitTemplatesContext = createContext<[CommitTemplate[], (templates: CommitTemplate[]) => Promise<void>, (id: string) => Promise<void>] | undefined>(undefined);
const ThemeContext = createContext<[AppTheme, (theme: AppTheme) => void] | undefined>(undefined);
const ToastContext = createContext<((toast: Omit<ToastNotification, 'id'>) => void) | undefined>(undefined);
const AnalyticsContext = createContext<[AnalyticsData, (event: string, data?: Record<string, any>) => void] | undefined>(undefined);

const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used within a SettingsProvider');
  return context;
};

const useCommitHistory = () => {
  const context = useContext(CommitHistoryContext);
  if (!context) throw new Error('useCommitHistory must be used within a CommitHistoryProvider');
  return context;
};

const useCommitTemplates = () => {
  const context = useContext(CommitTemplatesContext);
  if (!context) throw new Error('useCommitTemplates must be used within a CommitTemplatesProvider');
  return context;
};

const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
};

const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within a ToastProvider');
  return context;
};

const useAnalytics = () => {
  const context = useContext(AnalyticsContext);
  if (!context) throw new Error('useAnalytics must be used within an AnalyticsProvider');
  return context;
};

// --- Toast Reducer ---
const toastReducer = (state: ToastNotification[], action: ToastAction): ToastNotification[] => {
  switch (action.type) {
    case 'ADD_TOAST':
      return [...state, action.payload];
    case 'REMOVE_TOAST':
      return state.filter(toast => toast.id !== action.payload);
    default:
      return state;
  }
};

// --- Providers ---
const AnalyticsProvider: React.FC<React.PropsWithChildren<{}>> = ({ children }) => {
  const [settings] = useSettings();
  const [analytics, setAnalytics] = useState<AnalyticsData>({
    totalGenerations: 0,
    totalRefinements: 0,
    generationsByModel: {},
    refinementsByType: {},
    historyEntriesCount: 0,
    lastActive: Date.now(),
  });

  useEffect(() => {
    const loadAnalytics = async () => {
      if (!settings.enableAnalytics) return;
      try {
        const storedAnalytics = await fetchAnalyticsData();
        setAnalytics(prev => ({ ...prev, ...storedAnalytics }));
      } catch (e) {
        console.error('Failed to load analytics', e);
      }
    };
    loadAnalytics();
  }, [settings.enableAnalytics]);

  const recordEvent = useCallback(async (event: string, data?: Record<string, any>) => {
    if (!settings.enableAnalytics) return;
    setAnalytics(prev => {
      const newAnalytics = { ...prev };
      newAnalytics.lastActive = Date.now();

      if (event === 'commit_generated') {
        newAnalytics.totalGenerations++;
        const model = data?.model || 'unknown';
        newAnalytics.generationsByModel[model] = (newAnalytics.generationsByModel[model] || 0) + 1;
      } else if (event === 'commit_refined') {
        newAnalytics.totalRefinements++;
        const action = data?.refinementAction || 'unknown';
        newAnalytics.refinementsByType[action] = (newAnalytics.refinementsByType[action] || 0) + 1;
      } else if (event === 'history_updated') {
        newAnalytics.historyEntriesCount = data?.count || prev.historyEntriesCount;
      }
      return newAnalytics;
    });

    try {
      await recordAnalyticsEvent(event, data);
    } catch (e) {
      console.error('Failed to record analytics event', e);
    }
  }, [settings.enableAnalytics]);

  const analyticsContextValue = useMemo(() => [analytics, recordEvent], [analytics, recordEvent]);

  return (
    <AnalyticsContext.Provider value={analyticsContextValue as [AnalyticsData, (event: string, data?: Record<string, any>) => void]}>
      {children}
    </AnalyticsContext.Provider>
  );
};

const ThemeProvider: React.FC<React.PropsWithChildren<{}>> = ({ children }) => {
  const [settings] = useSettings();
  const [theme, setThemeState] = useState<AppTheme>(settings.appTheme);

  useEffect(() => {
    setThemeState(settings.appTheme);
  }, [settings.appTheme]);

  useEffect(() => {
    let effectiveTheme = theme;
    if (theme === 'system') {
      effectiveTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', effectiveTheme);
  }, [theme]);

  const setTheme = useCallback((newTheme: AppTheme) => {
    setThemeState(newTheme);
  }, []);

  return (
    <ThemeContext.Provider value={[theme, setTheme]}>
      {children}
    </ThemeContext.Provider>
  );
};

const SettingsProvider: React.FC<React.PropsWithChildren<{}>> = ({ children }) => {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const storedSettings = await fetchUserSettings();
        setSettings(prev => ({ ...prev, ...storedSettings }));
      } catch (e) {
        console.error('Failed to load settings', e);
      }
    };
    loadSettings();
  }, []);

  useEffect(() => {
    const saveCurrentSettings = async () => {
      try {
        await updateUserSettings(settings);
      } catch (e) {
        console.error('Failed to save settings', e);
      }
    };
    saveCurrentSettings();
  }, [settings]);

  return (
    <SettingsContext.Provider value={[settings, setSettings]}>
      {children}
    </SettingsContext.Provider>
  );
};

const CommitHistoryProvider: React.FC<React.PropsWithChildren<{}>> = ({ children }) => {
  const [history, setHistory] = useState<CommitHistoryEntry[]>([]);
  const [settings] = useSettings();
  const [analytics, recordAnalyticsEvent] = useAnalytics();

  useEffect(() => {
    const loadHistory = async () => {
      if (!settings.autoSaveHistory) {
        setHistory([]);
        return;
      }
      try {
        const storedHistory = await fetchCommitHistory();
        setHistory(storedHistory.sort((a, b) => b.timestamp - a.timestamp));
      } catch (e) {
        console.error('Failed to load commit history', e);
      }
    };
    loadHistory();
  }, [settings.autoSaveHistory]);

  const updateHistory = useCallback(async (newHistory: CommitHistoryEntry[]) => {
    if (!settings.autoSaveHistory) return;
    const limitedHistory = newHistory.slice(0, settings.maxHistoryEntries);
    setHistory(limitedHistory);
    try {
      await saveCommitHistoryEntry(limitedHistory);
      recordAnalyticsEvent('history_updated', { count: limitedHistory.length });
    } catch (e) {
      console.error('Failed to save commit history', e);
    }
  }, [settings.autoSaveHistory, settings.maxHistoryEntries, recordAnalyticsEvent]);

  return (
    <CommitHistoryContext.Provider value={[history, updateHistory]}>
      {children}
    </CommitHistoryContext.Provider>
  );
};

const CommitTemplatesProvider: React.FC<React.PropsWithChildren<{}>> = ({ children }) => {
  const [templates, setTemplates] = useState<CommitTemplate[]>(DEFAULT_TEMPLATES);

  useEffect(() => {
    const loadTemplates = async () => {
      try {
        const storedTemplates = await fetchCommitTemplates();
        setTemplates(prev => {
          const loadedMap = new Map(storedTemplates.map(t => [t.id, t]));
          const defaultMap = new Map(DEFAULT_TEMPLATES.map(t => [t.id, t]));
          const mergedTemplates = Array.from(new Set([...defaultMap.keys(), ...loadedMap.keys()])).map(id => {
            return loadedMap.get(id) || defaultMap.get(id)!;
          });
          return mergedTemplates;
        });
      } catch (e) {
        console.error('Failed to load commit templates', e);
      }
    };
    loadTemplates();
  }, []);

  const updateAndSaveTemplates = useCallback(async (newTemplates: CommitTemplate[]) => {
    setTemplates(newTemplates);
    try {
      await Promise.all(newTemplates.map(template => saveCommitTemplate(template)));
    } catch (e) {
      console.error('Failed to save commit templates', e);
    }
  }, []);

  const deleteAndRemoveTemplate = useCallback(async (templateId: string) => {
    setTemplates(prev => prev.filter(t => t.id !== templateId));
    try {
      await deleteCommitTemplate(templateId);
    } catch (e) {
      console.error('Failed to delete commit template', e);
    }
  }, []);

  const templateContextValue = useMemo(() => [templates, updateAndSaveTemplates, deleteAndRemoveTemplate], [templates, updateAndSaveTemplates, deleteAndRemoveTemplate]);

  return (
    <CommitTemplatesContext.Provider value={templateContextValue as [CommitTemplate[], (templates: CommitTemplate[]) => Promise<void>, (id: string) => Promise<void>]}>
      {children}
    </CommitTemplatesContext.Provider>
  );
};

const ToastProvider: React.FC<React.PropsWithChildren<{}>> = ({ children }) => {
  const [toasts, dispatch] = useReducer(toastReducer, []);

  const addToast = useCallback((toast: Omit<ToastNotification, 'id'>) => {
    const id = generateUniqueId();
    dispatch({ type: 'ADD_TOAST', payload: { ...toast, id } });
    if (toast.duration !== 0) {
      setTimeout(() => {
        dispatch({ type: 'REMOVE_TOAST', payload: id });
      }, toast.duration || 3000);
    }
  }, []);

  const removeToast = useCallback((id: string) => {
    dispatch({ type: 'REMOVE_TOAST', payload: id });
  }, []);

  return (
    <ToastContext.Provider value={addToast}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className={`p-3 rounded-md shadow-lg text-sm flex items-center gap-2 pointer-events-auto transition-all duration-300 ease-out transform translate-y-0 opacity-100 ${
              toast.type === 'success' ? 'bg-green-600 text-white' :
              toast.type === 'error' ? 'bg-red-600 text-white' :
              toast.type === 'warning' ? 'bg-yellow-500 text-black' :
              'bg-gray-800 text-white'
            }`}
            role="alert"
          >
            {toast.type === 'success' && <ClipboardDocumentCheckIcon className="w-5 h-5" />}
            {toast.type === 'error' && <InformationCircleIcon className="w-5 h-5" />}
            {toast.type === 'warning' && <InformationCircleIcon className="w-5 h-5" />}
            {toast.type === 'info' && <ChatBubbleBottomCenterTextIcon className="w-5 h-5" />}
            {toast.message}
            <button onClick={() => removeToast(toast.id)} className="ml-auto