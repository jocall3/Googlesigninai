import React, { useState, useCallback, useRef, useEffect, createContext, useContext, useMemo } from 'react';
import { generateBugReproductionTestStream } from '../../services/aiService.ts';
import { BugAntIcon } from '../icons.tsx';
import { LoadingSpinner, MarkdownRenderer } from '../shared/index.tsx';

enum UserRole {
    Admin = 'admin',
    Editor = 'editor',
    Viewer = 'viewer',
    Developer = 'developer',
    Auditor = 'auditor',
}

enum ProjectStatus {
    Active = 'active',
    Archived = 'archived',
    Pending = 'pending',
    Completed = 'completed',
    OnHold = 'on-hold',
}

enum TaskPriority {
    Low = 'low',
    Medium = 'medium',
    High = 'high',
    Critical = 'critical',
}

enum NotificationType {
    Success = 'success',
    Error = 'error',
    Warning = 'warning',
    Info = 'info',
}

interface UserProfile {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    avatarUrl?: string;
    role: UserRole;
    lastLogin: Date;
    isActive: boolean;
    preferences: UserPreferences;
}

interface UserPreferences {
    theme: 'light' | 'dark' | 'system';
    language: string;
    notifications: {
        email: boolean;
        inApp: boolean;
        sms: boolean;
    };
    timezone: string;
}

interface Project {
    id: string;
    name: string;
    description: string;
    status: ProjectStatus;
    startDate: Date;
    endDate?: Date;
    ownerId: string;
    members: ProjectMember[];
    budget: number;
    tags: string[];
    createdAt: Date;
    updatedAt: Date;
}

interface ProjectMember {
    userId: string;
    role: UserRole;
    joinedDate: Date;
}

interface Task {
    id: string;
    projectId: string;
    title: string;
    description?: string;
    assigneeId?: string;
    reporterId: string;
    priority: TaskPriority;
    status: 'open' | 'in-progress' | 'review' | 'closed';
    dueDate?: Date;
    createdAt: Date;
    updatedAt: Date;
}

interface FeatureFlagConfig {
    [key: string]: boolean | string | number;
}

const APP_CONFIG = {
    API_BASE_URL: 'https://api.example.com/v1',
    MAX_FILE_SIZE_MB: 25,
    DEBOUNCE_TIME_MS: 300,
    THROTTLE_TIME_MS: 500,
    SESSION_TIMEOUT_MIN: 60,
    PAGINATION_LIMIT: 20,
    DEFAULT_LANGUAGE: 'en-US',
    FEATURE_FLAGS: {
        NEW_DASHBOARD_ENABLED: true,
        ADVANCED_SEARCH_ENABLED: false,
        PUBLIC_PROFILES_ENABLED: true,
        INTEGRATION_HUB_ENABLED: false,
        AI_ASSISTANT_ENABLED: true,
    } as FeatureFlagConfig,
    THEMES: ['light', 'dark', 'system'],
    SUPPORTED_LANGUAGES: [
        { code: 'en-US', name: 'English (US)' },
        { code: 'es-ES', name: 'Español (España)' },
        { code: 'fr-FR', name: 'Français (France)' },
        { code: 'de-DE', name: 'Deutsch (Deutschland)' },
    ],
    ERROR_MESSAGES: {
        GENERIC_ERROR: 'An unexpected error occurred. Please try again.',
        NETWORK_ERROR: 'Network error. Please check your internet connection.',
        UNAUTHORIZED: 'You are not authorized to perform this action.',
        NOT_FOUND: 'The requested resource was not found.',
        VALIDATION_FAILED: 'Validation failed. Please check your input.',
    },
};

const MOCK_USERS: UserProfile[] = [
    {
        id: 'user-1',
        firstName: 'Alice',
        lastName: 'Smith',
        email: 'alice.smith@example.com',
        avatarUrl: 'https://i.pravatar.cc/150?img=1',
        role: UserRole.Admin,
        lastLogin: new Date('2023-10-26T10:00:00Z'),
        isActive: true,
        preferences: { theme: 'dark', language: 'en-US', notifications: { email: true, inApp: true, sms: false }, timezone: 'America/New_York' },
    },
    {
        id: 'user-2',
        firstName: 'Bob',
        lastName: 'Johnson',
        email: 'bob.johnson@example.com',
        avatarUrl: 'https://i.pravatar.cc/150?img=2',
        role: UserRole.Editor,
        lastLogin: new Date('2023-10-25T14:30:00Z'),
        isActive: true,
        preferences: { theme: 'light', language: 'es-ES', notifications: { email: false, inApp: true, sms: false }, timezone: 'Europe/Madrid' },
    },
    {
        id: 'user-3',
        firstName: 'Charlie',
        lastName: 'Brown',
        email: 'charlie.brown@example.com',
        avatarUrl: 'https://i.pravatar.cc/150?img=3',
        role: UserRole.Viewer,
        lastLogin: new Date('2023-10-26T09:15:00Z'),
        isActive: false,
        preferences: { theme: 'system', language: 'en-US', notifications: { email: true, inApp: false, sms: false }, timezone: 'Asia/Tokyo' },
    },
];

const MOCK_PROJECTS: Project[] = [
    {
        id: 'proj-1',
        name: 'Project Alpha',
        description: 'Develop the next generation AI assistant.',
        status: ProjectStatus.Active,
        startDate: new Date('2023-01-01'),
        ownerId: 'user-1',
        members: [{ userId: 'user-1', role: UserRole.Admin, joinedDate: new Date('2023-01-01') }, { userId: 'user-2', role: UserRole.Editor, joinedDate: new Date('2023-01-15') }],
        budget: 150000,
        tags: ['AI', 'Development', 'Frontend'],
        createdAt: new Date('2022-12-01'),
        updatedAt: new Date('2023-10-26'),
    },
    {
        id: 'proj-2',
        name: 'Project Beta',
        description: 'Design and implement a new user onboarding flow.',
        status: ProjectStatus.Pending,
        startDate: new Date('2023-11-01'),
        ownerId: 'user-2',
        members: [{ userId: 'user-2', role: UserRole.Admin, joinedDate: new Date('2023-09-01') }],
        budget: 75000,
        tags: ['UX', 'Design', 'Onboarding'],
        createdAt: new Date('2023-08-01'),
        updatedAt: new Date('2023-10-20'),
    },
];

const MOCK_TASKS: Task[] = [
    {
        id: 'task-1',
        projectId: 'proj-1',
        title: 'Implement AI chat interface',
        description: 'Build the React component for the AI assistant chat.',
        assigneeId: 'user-2',
        reporterId: 'user-1',
        priority: TaskPriority.High,
        status: 'in-progress',
        dueDate: new Date('2023-11-15'),
        createdAt: new Date('2023-10-01'),
        updatedAt: new Date('2023-10-26'),
    },
    {
        id: 'task-2',
        projectId: 'proj-1',
        title: 'Refactor authentication module',
        reporterId: 'user-1',
        priority: TaskPriority.Medium,
        status: 'open',
        createdAt: new Date('2023-09-20'),
        updatedAt: new Date('2023-09-20'),
    },
    {
        id: 'task-3',
        projectId: 'proj-2',
        title: 'User research for onboarding',
        description: 'Conduct interviews with 10 new users to identify pain points.',
        assigneeId: 'user-1',
        reporterId: 'user-2',
        priority: TaskPriority.High,
        status: 'review',
        dueDate: new Date('2023-10-30'),
        createdAt: new Date('2023-10-05'),
        updatedAt: new Date('2023-10-25'),
    },
];

const generateId = (): string => Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const truncate = (text: string, maxLength: number): string => text.length > maxLength ? text.substring(0, maxLength) + '...' : text;

const formatAsSlug = (text: string): string => text.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '');

const isValidEmail = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const chunkArray = <T>(array: T[], size: number): T[][] => {
    const chunkedArr: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
        chunkedArr.push(array.slice(i, i + size));
    }
    return chunkedArr;
};

const shuffleArray = <T>(array: T[]): T[] => {
    let currentIndex = array.length, randomIndex;
    while (currentIndex !== 0) {
        randomIndex = Math.floor(Math.random() * currentIndex);
        currentIndex--;
        [array[currentIndex], array[randomIndex]] = [array[randomIndex], array[currentIndex]];
    }
    return array;
};

const removeDuplicates = <T>(array: T[]): T[] => Array.from(new Set(array));

const deepFlatten = <T>(arr: (T | T[])[]): T[] => {
    return arr.reduce((acc: T[], val: T | T[]) => Array.isArray(val) ? acc.concat(deepFlatten(val)) : acc.concat(val), []);
};

const deepMerge = <T extends Record<string, any>>(target: T, source: T): T => {
    const output = { ...target } as T;
    if (target && typeof target === 'object' && source && typeof source === 'object') {
        Object.keys(source).forEach(key => {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key]) && target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) {
                output[key] = deepMerge(target[key], source[key]);
            } else {
                output[key] = source[key];
            }
        });
    }
    return output;
};

const deepClone = <T>(obj: T): T => {
    if (obj === null || typeof obj !== 'object') {
        return obj;
    }
    if (obj instanceof Date) {
        return new Date(obj.getTime()) as T;
    }
    if (Array.isArray(obj)) {
        return obj.map(item => deepClone(item)) as T;
    }
    const clonedObj = {} as T;
    for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
            clonedObj[key] = deepClone(obj[key]);
        }
    }
    return clonedObj;
};

const pickProperties = <T extends Record<string, any>, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> => {
    return keys.reduce((acc, key) => {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
            acc[key] = obj[key];
        }
        return acc;
    }, {} as Pick<T, K>);
};

const omitProperties = <T extends Record<string, any>, K extends keyof T>(obj: T, keys: K[]): Omit<T, K> => {
    const newObj = { ...obj };
    keys.forEach(key => delete newObj[key]);
    return newObj;
};

const formatDate = (date: Date | string, locale: string = APP_CONFIG.DEFAULT_LANGUAGE): string => {
    const d = typeof date === 'string' ? new Date(date) : date;
    return d.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' });
};

const timeAgo = (date: Date | string, locale: string = APP_CONFIG.DEFAULT_LANGUAGE): string => {
    const d = typeof date === 'string' ? new Date(date) : date;
    const now = new Date();
    const seconds = Math.round((now.getTime() - d.getTime()) / 1000);
    const minutes = Math.round(seconds / 60);
    const hours = Math.round(minutes / 60);
    const days = Math.round(hours / 24);
    const months = Math.round(days / 30);
    const years = Math.round(days / 365);

    if (seconds < 45) return 'just now';
    if (minutes < 45) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
    if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
    return `${years} year${years === 1 ? '' : 's'} ago`;
};

const isSameDay = (date1: Date, date2: Date): boolean => {
    return date1.getDate() === date2.getDate() &&
           date1.getMonth() === date2.getMonth() &&
           date1.getFullYear() === date2.getFullYear();
};

const addDays = (date: Date, days: number): Date => {
    const newDate = new Date(date);
    newDate.setDate(date.getDate() + days);
    return newDate;
};

const formatCurrency = (amount: number, currency: string = 'USD', locale: string = APP_CONFIG.DEFAULT_LANGUAGE): string => {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
};

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, max));

const randomInt = (min: number, max: number): number => Math.floor(Math.random() * (max - min + 1)) + min;

const roundToDecimal = (value: number, decimals: number): number => parseFloat(value.toFixed(decimals));

const isValidUUID = (uuid: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid);

const isStrongPassword = (password: string): boolean => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]).{8,}$/.test(password);

const isValidURL = (url: string): boolean => {
    try {
        new URL(url);
        return true;
    } catch {
        return false;
    }
};

const debounce = <F extends (...args: any[]) => any>(func: F, delay: number): ((...args: Parameters<F>) => void) => {
    let timeout: NodeJS.Timeout;
    return (...args: Parameters<F>): void => {
        clearTimeout(timeout);
        timeout = setTimeout(() => func(...args), delay);
    };
};

const throttle = <F extends (...args: any[]) => any>(func: F, limit: number): ((...args: Parameters<F>) => void) => {
    let inThrottle: boolean;
    let lastResult: ReturnType<F>;
    return function(this: any, ...args: Parameters<F>): ReturnType<F> {
        if (!inThrottle) {
            inThrottle = true;
            setTimeout(() => (inThrottle = false), limit);
            lastResult = func.apply(this, args);
        }
        return lastResult;
    };
};

const memoize = <F extends (...args: any[]) => any>(func: F): F => {
    const cache = new Map<string, ReturnType<F>>();
    return ((...args: Parameters<F>): ReturnType<F> => {
        const key = JSON.stringify(args);
        if (cache.has(key)) {
            return cache.get(key)!;
        }
        const result = func(...args);
        cache.set(key, result);
        return result;
    }) as F;
};

function useLocalStorage<T>(key: string, initialValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
    const [storedValue, setStoredValue] = useState<T>(() => {
        try {
            if (typeof window === 'undefined') {
                return initialValue;
            }
            const item = window.localStorage.getItem(key);
            return item ? JSON.parse(item) : initialValue;
        } catch (error) {
            console.error('Error reading from local storage:', error);
            return initialValue;
        }
    });

    const setValue: React.Dispatch<React.SetStateAction<T>> = useCallback((value) => {
        try {
            const valueToStore = value instanceof Function ? value(storedValue) : value;
            setStoredValue(valueToStore);
            if (typeof window !== 'undefined') {
                window.localStorage.setItem(key, JSON.stringify(valueToStore));
            }
        } catch (error) {
            console.error('Error writing to local storage:', error);
        }
    }, [key, storedValue]);

    return [storedValue, setValue];
}

function useDebounce<T>(value: T, delay: number): T {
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
}

function useThrottle<T>(value: T, delay: number): T {
    const [throttledValue, setThrottledValue] = useState<T>(value);
    const lastRan = useRef(Date.now());

    useEffect(() => {
        const handler = setTimeout(() => {
            if (Date.now() - lastRan.current >= delay) {
                setThrottledValue(value);
                lastRan.current = Date.now();
            }
        }, delay - (Date.now() - lastRan.current));

        return () => {
            clearTimeout(handler);
        };
    }, [value, delay]);

    return throttledValue;
}

function usePrevious<T>(value: T): T | undefined {
    const ref = useRef<T>();
    useEffect(() => {
        ref.current = value;
    }, [value]);
    return ref.current;
}

function useToggle(initialValue: boolean = false): [boolean, () => void] {
    const [value, setValue] = useState(initialValue);
    const toggle = useCallback(() => {
        setValue(prev => !prev);
    }, []);
    return [value, toggle];
}

interface FormErrors {
    [key: string]: string;
}

interface UseFormProps<T> {
    initialValues: T;
    validationSchema?: (values: T) => FormErrors;
    onSubmit: (values: T) => void;
}

function useForm<T extends Record<string, any>>({ initialValues, validationSchema, onSubmit }: UseFormProps<T>) {
    const [values, setValues] = useState<T>(initialValues);
    const [errors, setErrors] = useState<FormErrors>({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isTouched, setIsTouched] = useState<{ [key: string]: boolean }>({});

    const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        const target = e.target as HTMLInputElement;
        const newValue = type === 'checkbox' ? target.checked : value;
        setValues(prevValues => ({
            ...prevValues,
            [name]: newValue,
        }));
        if (isTouched[name]) {
            setErrors(prevErrors => {
                const updatedValues = { ...values, [name]: newValue };
                const newErrors = validationSchema ? validationSchema(updatedValues) : {};
                return newErrors;
            });
        }
    }, [values, isTouched, validationSchema]);

    const handleBlur = useCallback((e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name } = e.target;
        setIsTouched(prev => ({ ...prev, [name]: true }));
        setErrors(prevErrors => {
            const newErrors = validationSchema ? validationSchema(values) : {};
            return newErrors;
        });
    }, [values, validationSchema]);

    const handleSubmit = useCallback(async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);
        const newErrors = validationSchema ? validationSchema(values) : {};
        setErrors(newErrors);
        setIsTouched(Object.keys(values).reduce((acc, key) => ({ ...acc, [key]: true }), {}));

        if (Object.keys(newErrors).length === 0) {
            await onSubmit(values);
        }
        setIsSubmitting(false);
    }, [values, validationSchema, onSubmit]);

    const resetForm = useCallback(() => {
        setValues(initialValues);
        setErrors({});
        setIsTouched({});
        setIsSubmitting(false);
    }, [initialValues]);

    return {
        values,
        errors,
        isSubmitting,
        handleChange,
        handleBlur,
        handleSubmit,
        resetForm,
        setValues,
        setErrors,
        isTouched,
    };
}

function useModal(initialOpen: boolean = false) {
    const [isOpen, setIsOpen] = useState(initialOpen);
    const openModal = useCallback(() => setIsOpen(true), []);
    const closeModal = useCallback(() => setIsOpen(false), []);
    const toggleModal = useCallback(() => setIsOpen(prev => !prev), []);
    return { isOpen, openModal, closeModal, toggleModal };
}

interface SnackbarMessage {
    id: string;
    message: string;
    type: NotificationType;
    duration?: number;
}

interface SnackbarContextType {
    addSnackbar: (message: string, type: NotificationType, duration?: number) => void;
    removeSnackbar: (id: string) => void;
}

const SnackbarContext = createContext<SnackbarContextType | undefined>(undefined);

const SnackbarProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [snackbars, setSnackbars] = useState<SnackbarMessage[]>([]);

    const addSnackbar = useCallback((message: string, type: NotificationType, duration: number = 3000) => {
        const id = generateId();
        setSnackbars(prev => [...prev, { id, message, type, duration }]);
    }, []);

    const removeSnackbar = useCallback((id: string) => {
        setSnackbars(prev => prev.filter(snackbar => snackbar.id !== id));
    }, []);

    useEffect(() => {
        if (snackbars.length > 0) {
            const timer = setTimeout(() => {
                const firstSnackbar = snackbars[0];
                if (firstSnackbar) {
                    removeSnackbar(firstSnackbar.id);
                }
            }, snackbars[0].duration);
            return () => clearTimeout(timer);
        }
    }, [snackbars, removeSnackbar]);

    return (
        <SnackbarContext.Provider value={{ addSnackbar, removeSnackbar }}>
            {children}
            <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
                {snackbars.map(snackbar => (
                    <div
                        key={snackbar.id}
                        className={`p-3 rounded-md shadow-lg flex items-center justify-between min-w-[250px]
                                    ${snackbar.type === NotificationType.Success ? 'bg-green-500 text-white' : ''}
                                    ${snackbar.type === NotificationType.Error ? 'bg-red-500 text-white' : ''}
                                    ${snackbar.type === NotificationType.Warning ? 'bg-yellow-500 text-black' : ''}
                                    ${snackbar.type === NotificationType.Info ? 'bg-blue-500 text-white' : ''}`}
                        role="alert"
                    >
                        <span>{snackbar.message}</span>
                        <button onClick={() => removeSnackbar(snackbar.id)} className="ml-4 text-white hover:text-gray-200">
                            &times;
                        </button>
                    </div>
                ))}
            </div>
        </SnackbarContext.Provider>
    );
};

const useSnackbar = (): SnackbarContextType => {
    const context = useContext(SnackbarContext);
    if (!context) {
        throw new Error('useSnackbar must be used within a SnackbarProvider');
    }
    return context;
};

interface SortConfig<T> {
    key: keyof T;
    direction: 'ascending' | 'descending';
}

function useTableSorting<T extends object>(data: T[], initialSortConfig?: SortConfig<T>) {
    const [sortConfig, setSortConfig] = useState<SortConfig<T> | undefined>(initialSortConfig);

    const sortedData = useMemo(() => {
        const sortableItems = [...data];
        if (sortConfig) {
            sortableItems.sort((a, b) => {
                const aValue = a[sortConfig.key];
                const bValue = b[sortConfig.key];

                if (typeof aValue === 'string' && typeof bValue === 'string') {
                    return sortConfig.direction === 'ascending'
                        ? aValue.localeCompare(bValue)
                        : bValue.localeCompare(aValue);
                }
                if (typeof aValue === 'number' && typeof bValue === 'number') {
                    return sortConfig.direction === 'ascending'
                        ? aValue - bValue
                        : bValue - aValue;
                }
                return 0;
            });
        }
        return sortableItems;
    }, [data, sortConfig]);

    const requestSort = useCallback((key: keyof T) => {
        let direction: 'ascending' | 'descending' = 'ascending';
        if (sortConfig && sortConfig.key === key && sortConfig.direction === 'ascending') {
            direction = 'descending';
        }
        setSortConfig({ key, direction });
    }, [sortConfig]);

    return { sortedData, sortConfig, requestSort };
}

function usePagination<T>(data: T[], itemsPerPage: number = APP_CONFIG.PAGINATION_LIMIT) {
    const [currentPage, setCurrentPage] = useState(1);

    const totalPages = Math.ceil(data.length / itemsPerPage);

    const currentData = useMemo(() => {
        const startIndex = (currentPage - 1) * itemsPerPage;
        const endIndex = startIndex + itemsPerPage;
        return data.slice(startIndex, endIndex);
    }, [data, currentPage, itemsPerPage]);

    const goToPage = useCallback((page: number) => {
        const pageNum = Math.max(1, Math.min(page, totalPages));
        setCurrentPage(pageNum);
    }, [totalPages]);

    const nextPage = useCallback(() => {
        setCurrentPage(prev => Math.min(prev + 1, totalPages));
    }, [totalPages]);

    const prevPage = useCallback(() => {
        setCurrentPage(prev => Math.max(prev - 1, 1));
    }, []);

    const resetPagination = useCallback(() => setCurrentPage(1), []);

    return {
        currentPage,
        totalPages,
        currentData,
        goToPage,
        nextPage,
        prevPage,
        resetPagination,
    };
}

interface FetchState<T> {
    data: T | null;
    isLoading: boolean;
    error: string | null;
}

function useFetch<T>(url: string, options?: RequestInit): FetchState<T> {
    const [state, setState] = useState<FetchState<T>>({
        data: null,
        isLoading: true,
        error: null,
    });

    useEffect(() => {
        const abortController = new AbortController();
        const signal = abortController.signal;

        const fetchData = async () => {
            setState({ data: null, isLoading: true, error: null });
            try {
                const response = await fetch(url, { ...options, signal });
                if (!response.ok) {
                    throw new Error(`${APP_CONFIG.ERROR_MESSAGES.NETWORK_ERROR} Status: ${response.status}`);
                }
                const json = await response.json();
                setState({ data: json, isLoading: false, error: null });
            } catch (error) {
                if ((error as Error).name === 'AbortError') {
                    console.log('Fetch aborted');
                } else {
                    setState({ data: null, isLoading: false, error: (error as Error).message || APP_CONFIG.ERROR_MESSAGES.GENERIC_ERROR });
                }
            }
        };

        fetchData();

        return () => {
            abortController.abort();
        };
    }, [url, JSON.stringify(options)]);

    return state;
}

interface AvatarProps {
    src?: string;
    alt: string;
    size?: 'sm' | 'md' | 'lg';
    className?: string;
}

const Avatar: React.FC<AvatarProps> = ({ src, alt, size = 'md', className = '' }) => {
    const sizeClasses = {
        sm: 'w-8 h-8 text-xs',
        md: 'w-10 h-10 text-sm',
        lg: 'w-12 h-12 text-base',
    };
    const combinedClassName = `rounded-full flex items-center justify-center bg-gray-200 text-gray-700 ${sizeClasses[size]} ${className}`;

    return (
        <div className={combinedClassName}>
            {src ? (
                <img src={src} alt={alt} className="rounded-full w-full h-full object-cover" />
            ) : (
                <span className="font-medium">{alt.charAt(0).toUpperCase()}</span>
            )}
        </div>
    );
};

interface AvatarGroupProps {
    users: Pick<UserProfile, 'id' | 'firstName' | 'lastName' | 'avatarUrl'>[];
    maxDisplay?: number;
    size?: 'sm' | 'md' | 'lg';
}

const AvatarGroup: React.FC<AvatarGroupProps> = ({ users, maxDisplay = 3, size = 'md' }) => {
    const displayedUsers = users.slice(0, maxDisplay);
    const overflowCount = users.length - maxDisplay;

    const sizeClasses = {
        sm: 'w-8 h-8 text-xs -ml-2 first:ml-0',
        md: 'w-10 h-10 text-sm -ml-3 first:ml-0',
        lg: 'w-12 h-12 text-base -ml-4 first:ml-0',
    };

    return (
        <div className="flex items-center">
            {displayedUsers.map((user, index) => (
                <Avatar
                    key={user.id}
                    src={user.avatarUrl}
                    alt={`${user.firstName} ${user.lastName}`}
                    size={size}
                    className={`border-2 border-surface ${sizeClasses[size]}`}
                    style={{ zIndex: users.length - index }}
                />
            ))}
            {overflowCount > 0 && (
                <div
                    className={`rounded-full flex items-center justify-center bg-gray-300 text-gray-800 border-2 border-surface
                                ${sizeClasses[size]} ${size === 'sm' ? 'text-xs' : size === 'md' ? 'text-sm' : 'text-base'}`}
                    style={{ zIndex: 0 }}
                >
                    +{overflowCount}
                </div>
            )}
        </div>
    );
};

interface ProgressBarProps {
    progress: number;
    color?: string;
    height?: string;
}

const ProgressBar: React.FC<ProgressBarProps> = ({ progress, color = 'bg-blue-500', height = 'h-2' }) => {
    const clampedProgress = clamp(progress, 0, 100);
    return (
        <div className={`w-full bg-gray-200 rounded-full ${height}`}>
            <div
                className={`${color} rounded-full ${height}`}
                style={{ width: `${clampedProgress}%`, transition: 'width 0.5s ease-in-out' }}
            ></div>
        </div>
    );
};

interface DropdownMenuItem {
    id: string;
    label: string;
    onClick: () => void;
    icon?: React.ReactNode;
    disabled?: boolean;
}

interface DropdownMenuProps {
    trigger: React.ReactNode;
    items: DropdownMenuItem[];
    position?: 'left' | 'right';
}

const DropdownMenu: React.FC<DropdownMenuProps> = ({ trigger, items, position = 'right' }) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const handleToggle = useCallback(() => setIsOpen(prev => !prev), []);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const menuPositionClass = position === 'left' ? 'right-0' : 'left-0';

    return (
        <div className="relative inline-block text-left" ref={dropdownRef}>
            <div>
                <button
                    type="button"
                    className="inline-flex justify-center w-full rounded-md border border-transparent shadow-sm px-4 py-2 bg-primary text-sm font-medium text-white hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
                    id="menu-button"
                    aria-expanded={isOpen}
                    aria-haspopup="true"
                    onClick={handleToggle}
                >
                    {trigger}
                </button>
            </div>
            {isOpen && (
                <div
                    className={`origin-top-right absolute ${menuPositionClass} mt-2 w-56 rounded-md shadow-lg bg-surface ring-1 ring-black ring-opacity-5 focus:outline-none`}
                    role="menu"
                    aria-orientation="vertical"
                    aria-labelledby="menu-button"
                    tabIndex={-1}
                >
                    <div className="py-1" role="none">
                        {items.map(item => (
                            <button
                                key={item.id}
                                onClick={() => {
                                    item.onClick();
                                    setIsOpen(false);
                                }}
                                disabled={item.disabled}
                                className={`flex items-center w-full px-4 py-2 text-sm text-text-primary hover:bg-background-hover hover:text-text-primary
                                            ${item.disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                                role="menuitem"
                                tabIndex={-1}
                            >
                                {item.icon && <span className="mr-2">{item.icon}</span>}
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

interface ToggleButtonProps {
    isOn: boolean;
    onToggle: (isOn: boolean) => void;
    label?: string;
    disabled?: boolean;
}

const ToggleButton: React.FC<ToggleButtonProps> = ({ isOn, onToggle, label, disabled = false }) => {
    return (
        <div className="flex items-center">
            {label && <span className="mr-3 text-sm text-text-secondary">{label}</span>}
            <button
                type="button"
                className={`relative inline-flex flex-shrink-0 h-6 w-11 border-2 border-transparent rounded-full cursor-pointer transition-colors ease-in-out duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500
                            ${isOn ? 'bg-indigo-600' : 'bg-gray-200'}
                            ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                role="switch"
                aria-checked={isOn}
                onClick={() => !disabled && onToggle(!isOn)}
                disabled={disabled}
            >
                <span className="sr-only">Use setting</span>
                <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform ring-0 transition ease-in-out duration-200
                                ${isOn ? 'translate-x-5' : 'translate-x-0'}`}
                ></span>
            </button>
        </div>
    );
};

interface BadgeProps {
    children: React.ReactNode;
    type?: 'primary' | 'success' | 'warning' | 'error' | 'info' | 'default';
    className?: string;
}

const Badge: React.FC<BadgeProps> = ({ children, type = 'default', className = '' }) => {
    const baseClasses = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium';
    const typeClasses = {
        primary: 'bg-indigo-100 text-indigo-800',
        success: 'bg-green-100 text-green-800',
        warning: 'bg-yellow-100 text-yellow-800',
        error: 'bg-red-100 text-red-800',
        info: 'bg-blue-100 text-blue-800',
        default: 'bg-gray-100 text-gray-800',
    };
    return (
        <span className={`${baseClasses} ${typeClasses[type]} ${className}`}>
            {children}
        </span>
    );
};

interface TagInputProps {
    tags: string[];
    onAddTag: (tag: string) => void;
    onRemoveTag: (tag: string) => void;
    placeholder?: string;
    className?: string;
}

const TagInput: React.FC<TagInputProps> = ({ tags, onAddTag, onRemoveTag, placeholder = 'Add tags...', className = '' }) => {
    const [inputValue, setInputValue] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setInputValue(e.target.value);
    }, []);

    const handleInputKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && inputValue.trim()) {
            e.preventDefault();
            if (!tags.includes(inputValue.trim())) {
                onAddTag(inputValue.trim());
            }
            setInputValue('');
        }
        if (e.key === 'Backspace' && !inputValue && tags.length > 0) {
            e.preventDefault();
            onRemoveTag(tags[tags.length - 1]);
        }
    }, [inputValue, tags, onAddTag, onRemoveTag]);

    const handleRemoveTag = useCallback((tagToRemove: string) => {
        onRemoveTag(tagToRemove);
        inputRef.current?.focus();
    }, [onRemoveTag]);

    return (
        <div className={`border rounded p-2 flex flex-wrap items-center gap-2 bg-surface focus-within:ring-2 focus-within:ring-indigo-500 ${className}`}>
            {tags.map((tag) => (
                <span key={tag} className="flex items-center bg-indigo-100 text-indigo-800 text-xs px-2 py-1 rounded-full">
                    {tag}
                    <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="ml-1 text-indigo-600 hover:text-indigo-800 focus:outline-none"
                    >
                        &times;
                    </button>
                </span>
            ))}
            <input
                ref={inputRef}
                type="text"
                className="flex-grow min-w-[100px] bg-transparent outline-none text-text-primary text-sm"
                placeholder={tags.length === 0 && !inputValue ? placeholder : ''}
                value={inputValue}
                onChange={handleInputChange}
                onKeyDown={handleInputKeyDown}
            />
        </div>
    );
};

interface StepperProps {
    steps: { label: string; description?: string }[];
    currentStep: number;
}

const Stepper: React.FC<StepperProps> = ({ steps, currentStep }) => {
    return (
        <nav aria-label="Progress">
            <ol role="list" className="space-y-4 md:flex md:space-y-0 md:space-x-8">
                {steps.map((step, index) => (
                    <li key={index} className="md:flex-1">
                        {index < currentStep ? (
                            <div className="group flex flex-col border-l-4 border-indigo-600 py-2 pl-4 hover:border-indigo-800 md:border-l-0 md:border-t-4 md:pb-0 md:pl-0 md:pt-4">
                                <span className="text-sm font-medium text-indigo-600 group-hover:text-indigo-800">Step {index + 1}</span>
                                <span className="text-sm font-medium">{step.label}</span>
                                {step.description && <span className="text-xs text-text-secondary">{step.description}</span>}
                            </div>
                        ) : index === currentStep ? (
                            <div className="flex flex-col border-l-4 border-indigo-600 py-2 pl-4 md:border-l-0 md:border-t-4 md:pb-0 md:pl-0 md:pt-4" aria-current="step">
                                <span className="text-sm font-medium text-indigo-600">Step {index + 1}</span>
                                <span className="text-sm font-medium">{step.label}</span>
                                {step.description && <span className="text-xs text-text-secondary">{step.description}</span>}
                            </div>
                        ) : (
                            <div className="group flex flex-col border-l-4 border-gray-200 py-2 pl-4 hover:border-gray-300 md:border-l-0 md:border-t-4 md:pb-0 md:pl-0 md:pt-4">
                                <span className="text-sm font-medium text-gray-500 group-hover:text-gray-700">Step {index + 1}</span>
                                <span className="text-sm font-medium">{step.label}</span>
                                {step.description && <span className="text-xs text-text-secondary">{step.description}</span>}
                            </div>
                        )}
                    </li>
                ))}
            </ol>
        </nav>
    );
};

interface TooltipProps {
    children: React.ReactNode;
    content: React.ReactNode;
    position?: 'top' | 'bottom' | 'left' | 'right';
    className?: string;
}

const Tooltip: React.FC<TooltipProps> = ({ children, content, position = 'top', className = '' }) => {
    const [isVisible, setIsVisible] = useState(false);
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);

    const showTooltip = useCallback(() => {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        timeoutRef.current = setTimeout(() => setIsVisible(true), 300);
    }, []);

    const hideTooltip = useCallback(() => {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        setIsVisible(false);
    }, []);

    const positionClasses = {
        top: 'bottom-full mb-2 left-1/2 -translate-x-1/2',
        bottom: 'top-full mt-2 left-1/2 -translate-x-1/2',
        left: 'right-full mr-2 top-1/2 -translate-y-1/2',
        right: 'left-full ml-2 top-1/2 -translate-y-1/2',
    };

    return (
        <div className={`relative inline-block ${className}`} onMouseEnter={showTooltip} onMouseLeave={hideTooltip}>
            {children}
            {isVisible && (
                <div className={`absolute z-50 p-2 text-xs text-white bg-gray-700 rounded shadow-lg whitespace-nowrap ${positionClasses[position]}`}>
                    {content}
                </div>
            )}
        </div>
    );
};

interface ErrorBoundaryProps {
    children: React.ReactNode;
    fallback?: React.ReactNode;
}

interface ErrorBoundaryState {
    hasError: boolean;
    error: Error | null;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
    constructor(props: ErrorBoundaryProps) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error: Error): ErrorBoundaryState {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
        console.error("ErrorBoundary caught an error:", error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return this.props.fallback || (
                <div className="p-4 bg-red-100 border border-red-400 text-red-700 rounded-md">
                    <h2 className="font-bold text-lg">Oops! Something went wrong.</h2>
                    <p className="mt-2 text-sm">Please refresh the page or contact support.</p>
                    {this.state.error && (
                        <details className="mt-2 text-xs">
                            <summary>Error details</summary>
                            <pre className="whitespace-pre-wrap mt-1 p-2 bg-red-50 rounded">{this.state.error.message}</pre>
                        </details>
                    )}
                </div>
            );
        }
        return this.props.children;
    }
}

interface CardProps {
    children: React.ReactNode;
    className?: string;
    onClick?: () => void;
}

const Card: React.FC<CardProps> = ({ children, className = '', onClick }) => {
    return (
        <div
            className={`bg-surface rounded-lg shadow-md p-4 ${onClick ? 'cursor-pointer hover:shadow-lg transition-shadow' : ''} ${className}`}
            onClick={onClick}
        >
            {children}
        </div>
    );
};

interface AlertProps {
    message: string;
    type: 'success' | 'error' | 'warning' | 'info';
    onClose?: () => void;
    className?: string;
}

const Alert: React.FC<AlertProps> = ({ message, type, onClose, className = '' }) => {
    const typeClasses = {
        success: 'bg-green-100 border-green-400 text-green-700',
        error: 'bg-red-100 border-red-400 text-red-700',
        warning: 'bg-yellow-100 border-yellow-400 text-yellow-700',
        info: 'bg-blue-100 border-blue-400 text-blue-700',
    };

    return (
        <div className={`p-4 rounded-md border ${typeClasses[type]} ${className}`} role="alert">
            <div className="flex items-center">
                <div className="flex-shrink-0">
                    {type === 'success' && <svg className="h-5 w-5 text-green-400" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>}
                    {type === 'error' && <svg className="h-5 w-5 text-red-400" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd"/></svg>}
                    {type === 'warning' && <svg className="h-5 w-5 text-yellow-400" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.325 2.512-1.325 3.277 0L19.456 16.203a1.5 1.5 0 01-1.365 2.296H2.809a1.5 1.5 0 01-1.365-2.296l7.99-13.104zM10 11a1 1 0 100-2 1 1 0 000 2zm-1 4a1 1 0 102 0 1 1 0 00-2 0z" clipRule="evenodd"/></svg>}
                    {type === 'info' && <svg className="h-5 w-5 text-blue-400" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd"/></svg>}
                </div>
                <div className="ml-3 flex-1 text-sm font-medium">
                    {message}
                </div>
                {onClose && (
                    <button onClick={onClose} className={`ml-auto -mx-1.5 -my-1.5 rounded-md p-1.5 inline-flex focus:ring-2 focus:ring-offset-2
                                                            ${type === 'success' ? 'bg-green-100 text-green-500 hover:bg-green-200 focus:ring-green-600' : ''}
                                                            ${type === 'error' ? 'bg-red-100 text-red-500 hover:bg-red-200 focus:ring-red-600' : ''}
                                                            ${type === 'warning' ? 'bg-yellow-100 text-yellow-500 hover:bg-yellow-200 focus:ring-yellow-600' : ''}
                                                            ${type === 'info' ? 'bg-blue-100 text-blue-500 hover:bg-blue-200 focus:ring-blue-600' : ''}`}
                    >
                        <span className="sr-only">Dismiss</span>
                        <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd"/></svg>
                    </button>
                )}
            </div>
        </div>
    );
};

interface DialogProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    children: React.ReactNode;
    footer?: React.ReactNode;
    size?: 'sm' | 'md' | 'lg' | 'xl';
}

const Dialog: React.FC<DialogProps> = ({ isOpen, onClose, title, children, footer, size = 'md' }) => {
    if (!isOpen) return null;

    const sizeClasses = {
        sm: 'max-w-md',
        md: 'max-w-lg',
        lg: 'max-w-2xl',
        xl: 'max-w-4xl',
    };

    return (
        <div className="fixed inset-0 z-50 overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
            <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
                <div className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity" aria-hidden="true" onClick={onClose}></div>
                <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>
                <div className={`inline-block align-bottom bg-surface rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle w-full ${sizeClasses[size]}`}>
                    <div className="bg-surface px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                        <div className="flex items-start">
                            <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left w-full">
                                <h3 className="text-lg leading-6 font-medium text-text-primary" id="modal-title">
                                    {title}
                                </h3>
                                <div className="mt-2">
                                    {children}
                                </div>
                            </div>
                            <div className="ml-auto">
                                <button type="button" className="text-gray-400 hover:text-gray-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500" onClick={onClose}>
                                    <span className="sr-only">Close</span>
                                    <svg className="h-6 w-6" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            </div>
                        </div>
                    </div>
                    {footer && (
                        <div className="bg-background-secondary px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse">
                            {footer}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

interface Tab {
    id: string;
    label: string;
    content: React.ReactNode;
}

interface TabsProps {
    tabs: Tab[];
    initialTabId?: string;
    className?: string;
}

const Tabs: React.FC<TabsProps> = ({ tabs, initialTabId, className = '' }) => {
    const [activeTabId, setActiveTabId] = useState(initialTabId || tabs[0]?.id);

    const activeTab = useMemo(() => tabs.find(tab => tab.id === activeTabId), [tabs, activeTabId]);

    return (
        <div className={className}>
            <div className="border-b border-border">
                <nav className="-mb-px flex space-x-8" aria-label="Tabs">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTabId(tab.id)}
                            className={`whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm
                                        ${tab.id === activeTabId
                                            ? 'border-indigo-500 text-indigo-600'
                                            : 'border-transparent text-text-secondary hover:text-text-primary hover:border-gray-300'}`}
                            aria-current={tab.id === activeTabId ? 'page' : undefined}
                        >
                            {tab.label}
                        </button>
                    ))}
                </nav>
            </div>
            <div className="mt-4">
                {activeTab ? activeTab.content : null}
            </div>
        </div>
    );
};

interface TableColumn<T> {
    key: keyof T | 'actions';
    header: string;
    render?: (item: T) => React.ReactNode;
    sortable?: boolean;
    className?: string;
}

interface TableProps<T extends object> {
    data: T[];
    columns: TableColumn<T>[];
    keyField: keyof T;
    onSort?: (key: keyof T) => void;
    sortConfig?: SortConfig<T>;
    emptyMessage?: string;
    className?: string;
}

const Table = <T extends object>({ data, columns, keyField, onSort, sortConfig, emptyMessage = 'No data available', className = '' }: TableProps<T>): React.ReactElement => {
    return (
        <div className={`overflow-x-auto shadow-sm rounded-lg ${className}`}>
            <table className="min-w-full divide-y divide-border">
                <thead className="bg-background-secondary">
                    <tr>
                        {columns.map((column) => (
                            <th
                                key={String(column.key)}
                                scope="col"
                                className={`px-6 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider
                                            ${column.sortable ? 'cursor-pointer select-none hover:bg-gray-100' : ''} ${column.className || ''}`}
                                onClick={column.sortable && onSort ? () => onSort(column.key as keyof T) : undefined}
                            >
                                <div className="flex items-center">
                                    {column.header}
                                    {column.sortable && sortConfig?.key === column.key && (
                                        <span className="ml-2">
                                            {sortConfig.direction === 'ascending' ? '▲' : '▼'}
                                        </span>
                                    )}
                                </div>
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody className="bg-surface divide-y divide-border">
                    {data.length === 0 ? (
                        <tr>
                            <td colSpan={columns.length} className="px-6 py-4 whitespace-nowrap text-sm text-text-secondary text-center">
                                {emptyMessage}
                            </td>
                        </tr>
                    ) : (
                        data.map((item) => (
                            <tr key={String(item[keyField])} className="hover:bg-background-hover">
                                {columns.map((column) => (
                                    <td key={String(column.key)} className={`px-6 py-4 whitespace-nowrap text-sm text-text-primary ${column.className || ''}`}>
                                        {column.render ? column.render(item) : item[column.key as keyof T]}
                                    </td>
                                ))}
                            </tr>
                        ))
                    )}
                </tbody>
            </table>
        </div>
    );
};

interface PaginationControlsProps {
    currentPage: number;
    totalPages: number;
    goToPage: (page: number) => void;
    nextPage: () => void;
    prevPage: () => void;
    className?: string;
}

const PaginationControls: React.FC<PaginationControlsProps> = ({ currentPage, totalPages, goToPage, nextPage, prevPage, className = '' }) => {
    const pageNumbers = useMemo(() => {
        const pages: (number | '...')[] = [];
        if (totalPages <= 7) {
            for (let i = 1; i <= totalPages; i++) {
                pages.push(i);
            }
        } else {
            pages.push(1);
            if (currentPage > 4) pages.push('...');
            for (let i = Math.max(2, currentPage - 2); i <= Math.min(totalPages - 1, currentPage + 2); i++) {
                pages.push(i);
            }
            if (currentPage < totalPages - 3) pages.push('...');
            pages.push(totalPages);
        }
        return removeDuplicates(pages);
    }, [currentPage, totalPages]);

    return (
        <nav className={`flex items-center justify-between border-t border-border px-4 py-3 sm:px-6 ${className}`} aria-label="Pagination">
            <div className="flex-1 flex justify-between sm:hidden">
                <button onClick={prevPage} disabled={currentPage === 1} className="relative inline-flex items-center px-4 py-2 border border-border text-sm font-medium rounded-md text-text-primary bg-surface hover:bg-background-hover disabled:opacity-50 disabled:cursor-not-allowed">Previous</button>
                <button onClick={nextPage} disabled={currentPage === totalPages} className="ml-3 relative inline-flex items-center px-4 py-2 border border-border text-sm font-medium rounded-md text-text-primary bg-surface hover:bg-background-hover disabled:opacity-50 disabled:cursor-not-allowed">Next</button>
            </div>
            <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
                <div>
                    <p className="text-sm text-text-secondary">
                        Showing <span className="font-medium">{Math.min((currentPage - 1) * APP_CONFIG.PAGINATION_LIMIT + 1, totalPages > 0 ? data.length : 0)}</span> to <span className="font-medium">{Math.min(currentPage * APP_CONFIG.PAGINATION_LIMIT, data.length)}</span> of <span className="font-medium">{data.length}</span> results
                    </p>
                </div>
                <div>
                    <nav className="relative z-0 inline-flex rounded-md shadow-sm -space-x-px" aria-label="Pagination">
                        <button onClick={prevPage} disabled={currentPage === 1} className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-border bg-surface text-sm font-medium text-text-secondary hover:bg-background-hover disabled:opacity-50 disabled:cursor-not-allowed">
                            <span className="sr-only">Previous</span>
                            <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clipRule="evenodd"/></svg>
                        </button>
                        {pageNumbers.map((page, index) =>
                            page === '...' ? (
                                <span key={index} className="relative inline-flex items-center px-4 py-2 border border-border bg-surface text-sm font-medium text-text-primary">...</span>
                            ) : (
                                <button
                                    key={page}
                                    onClick={() => goToPage(page as number)}
                                    aria-current={currentPage === page ? 'page' : undefined}
                                    className={`relative inline-flex items-center px-4 py-2 border border-border text-sm font-medium
                                                ${currentPage === page ? 'z-10 bg-indigo-50 border-indigo-500 text-indigo-600' : 'bg-surface text-text-primary hover:bg-background-hover'}`}
                                >
                                    {page}
                                </button>
                            )
                        )}
                        <button onClick={nextPage} disabled={currentPage === totalPages} className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-border bg-surface text-sm font-medium text-text-secondary hover:bg-background-hover disabled:opacity-50 disabled:cursor-not-allowed">
                            <span className="sr-only">Next</span>
                            <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd"/></svg>
                        </button>
                    </nav>
                </div>
            </div>
        </nav>
    );
};

interface FileUploadInputProps {
    onFileSelect: (files: File[]) => void;
    multiple?: boolean;
    accept?: string;
    label?: string;
    className?: string;
}

const FileUploadInput: React.FC<FileUploadInputProps> = ({ onFileSelect, multiple = false, accept, label = 'Drag & drop files here, or click to browse', className = '' }) => {
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
    }, []);

    const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            const filesArray = Array.from(e.dataTransfer.files);
            onFileSelect(filesArray);
            e.dataTransfer.clearData();
        }
    }, [onFileSelect]);

    const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            const filesArray = Array.from(e.target.files);
            onFileSelect(filesArray);
            e.target.value = '';
        }
    }, [onFileSelect]);

    const handleClick = useCallback(() => {
        fileInputRef.current?.click();
    }, []);

    return (
        <div
            className={`flex justify-center items-center w-full h-48 border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors
                        ${isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-gray-300 bg-background-secondary hover:border-gray-400'}
                        ${className}`}
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onClick={handleClick}
        >
            <input
                ref={fileInputRef}
                type="file"
                multiple={multiple}
                accept={accept}
                onChange={handleFileChange}
                className="hidden"
            />
            <p className={`text-text-secondary ${isDragging ? 'text-indigo-700' : ''}`}>
                {label}
            </p>
        </div>
    );
};

interface RichTextEditorProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    className?: string;
}

const RichTextEditor: React.FC<RichTextEditorProps> = ({ value, onChange, placeholder = 'Write your content here...', className = '' }) => {
    const [editorValue, setEditorValue] = useState(value);

    useEffect(() => {
        if (editorValue !== value) {
            setEditorValue(value);
        }
    }, [value]);

    const handleChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setEditorValue(e.target.value);
        onChange(e.target.value);
    }, [onChange]);

    const handleFormat = useCallback((format: string) => {
        const textarea = document.getElementById('rich-text-editor') as HTMLTextAreaElement;
        if (!textarea) return;

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const selectedText = editorValue.substring(start, end);
        let newText = editorValue;

        switch (format) {
            case 'bold':
                newText = editorValue.substring(0, start) + `**${selectedText}**` + editorValue.substring(end);
                break;
            case 'italic':
                newText = editorValue.substring(0, start) + `*${selectedText}*` + editorValue.substring(end);
                break;
            case 'link':
                const url = prompt('Enter URL:');
                if (url) {
                    newText = editorValue.substring(0, start) + `[${selectedText || 'link'}](${url})` + editorValue.substring(end);
                }
                break;
            case 'list':
                const lines = selectedText.split('\n').map(line => `- ${line}`).join('\n');
                newText = editorValue.substring(0, start) + lines + editorValue.substring(end);
                break;
            case 'heading':
                newText = editorValue.substring(0, start) + `# ${selectedText}` + editorValue.substring(end);
                break;
            case 'code':
                newText = editorValue.substring(0, start) + '```\n' + selectedText + '\n```' + editorValue.substring(end);
                break;
            default:
                break;
        }

        setEditorValue(newText);
        onChange(newText);
        setTimeout(() => {
            const newCursorPos = start + (newText.length - editorValue.length);
            textarea.setSelectionRange(newCursorPos, newCursorPos);
        }, 0);
    }, [editorValue, onChange]);

    return (
        <div className={`border rounded-md bg-surface ${className}`}>
            <div className="flex flex-wrap gap-2 p-2 border-b border-border">
                <button type="button" onClick={() => handleFormat('bold')} className="px-2 py-1 text-sm rounded bg-gray-100 hover:bg-gray-200 text-text-primary font-bold">B</button>
                <button type="button" onClick={() => handleFormat('italic')} className="px-2 py-1 text-sm rounded bg-gray-100 hover:bg-gray-200 text-text-primary italic">I</button>
                <button type="button" onClick={() => handleFormat('link')} className="px-2 py-1 text-sm rounded bg-gray-100 hover:bg-gray-200 text-text-primary">Link</button>
                <button type="button" onClick={() => handleFormat('list')} className="px-2 py-1 text-sm rounded bg-gray-100 hover:bg-gray-200 text-text-primary">List</button>
                <button type="button" onClick={() => handleFormat('heading')} className="px-2 py-1 text-sm rounded bg-gray-100 hover:bg-gray-200 text-text-primary">H1</button>
                <button type="button" onClick={() => handleFormat('code')} className="px-2 py-1 text-sm rounded bg-gray-100 hover:bg-gray-200 text-text-primary font-mono">Code</button>
            </div>
            <textarea
                id="rich-text-editor"
                className="w-full min-h-[200px] p-2 bg-transparent outline-none text-text-primary text-sm font-mono"
                placeholder={placeholder}
                value={editorValue}
                onChange={handleChange}
            ></textarea>
        </div>
    );
};

interface SearchInputProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    debounceTime?: number;
    className?: string;
}

const SearchInput: React.FC<SearchInputProps> = ({ value, onChange, placeholder = 'Search...', debounceTime = APP_CONFIG.DEBOUNCE_TIME_MS, className = '' }) => {
    const [inputValue, setInputValue] = useState(value);
    const debouncedInputValue = useDebounce(inputValue, debounceTime);

    useEffect(() => {
        if (debouncedInputValue !== value) {
            onChange(debouncedInputValue);
        }
    }, [debouncedInputValue, onChange, value]);

    useEffect(() => {
        if (value !== inputValue) {
            setInputValue(value);
        }
    }, [value]);

    const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setInputValue(e.target.value);
    }, []);

    return (
        <div className={`relative ${className}`}>
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <svg className="h-5 w-5 text-text-secondary" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd"/></svg>
            </div>
            <input
                type="text"
                className="block w-full pl-10 pr-3 py-2 border border-border rounded-md leading-5 bg-surface text-text-primary placeholder-text-secondary focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
                placeholder={placeholder}
                value={inputValue}
                onChange={handleInputChange}
            />
        </div>
    );
};

interface ActivityLogItem {
    id: string;
    timestamp: Date;
    actor: string;
    action: string;
    details?: string;
}

interface ActivityLogProps {
    activities: ActivityLogItem[];
    className?: string;
}

const ActivityLog: React.FC<ActivityLogProps> = ({ activities, className = '' }) => {
    return (
        <div className={`flow-root ${className}`}>
            <ul role="list" className="-mb-8">
                {activities.map((activity, activityIdx) => (
                    <li key={activity.id}>
                        <div className="relative pb-8">
                            {activityIdx !== activities.length - 1 ? (
                                <span className="absolute top-4 left-4 -ml-px h-full w-0.5 bg-gray-200" aria-hidden="true"></span>
                            ) : null}
                            <div className="relative flex space-x-3">
                                <div>
                                    <span className="h-8 w-8 rounded-full bg-gray-400 flex items-center justify-center ring-8 ring-surface">
                                        <svg className="h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-11a1 1 0 10-2 0v3a1 1 0 001 1h2a1 1 0 100-2h-1V7z" clipRule="evenodd"/></svg>
                                    </span>
                                </div>
                                <div className="min-w-0 flex-1 pt-1.5 flex justify-between space-x-4">
                                    <div>
                                        <p className="text-sm text-text-secondary">
                                            <span className="font-medium text-text-primary">{activity.actor}</span> {activity.action}{' '}
                                            {activity.details && <span className="text-text-secondary">({activity.details})</span>}
                                        </p>
                                    </div>
                                    <div className="text-right text-sm whitespace-nowrap text-text-secondary">
                                        <time dateTime={activity.timestamp.toISOString()}>{timeAgo(activity.timestamp)}</time>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
};

interface RatingStarsProps {
    rating: number;
    maxRating?: number;
    onRatingChange?: (rating: number) => void;
    className?: string;
}

const RatingStars: React.FC<RatingStarsProps> = ({ rating, maxRating = 5, onRatingChange, className = '' }) => {
    const [hoverRating, setHoverRating] = useState(0);

    const handleMouseEnter = useCallback((index: number) => {
        setHoverRating(index);
    }, []);

    const handleMouseLeave = useCallback(() => {
        setHoverRating(0);
    }, []);

    const handleClick = useCallback((index: number) => {
        if (onRatingChange) {
            onRatingChange(index);
        }
    }, [onRatingChange]);

    const displayRating = hoverRating || rating;

    return (
        <div className={`flex ${className}`}>
            {[...Array(maxRating)].map((_, index) => {
                const starValue = index + 1;
                return (
                    <span
                        key={index}
                        className={`cursor-pointer ${onRatingChange ? 'pointer-events-auto' : 'pointer-events-none'}`}
                        onMouseEnter={() => handleMouseEnter(starValue)}
                        onMouseLeave={handleMouseLeave}
                        onClick={() => handleClick(starValue)}
                    >
                        <svg
                            className={`h-5 w-5 transition-colors duration-200
                                        ${displayRating >= starValue ? 'text-yellow-400' : 'text-gray-300'}`}
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 20 20"
                            fill="currentColor"
                        >
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.538 1.118l-2.8-2.034a1 1 0 00-1.176 0l-2.8 2.034c-.783.57-1.838-.197-1.538-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.381-1.81.588-1.81h3.462a1 1 0 00.95-.69l1.07-3.292z" />
                        </svg>
                    </span>
                );
            })}
        </div>
    );
};

interface CodeEditorProps {
    value: string;
    onChange: (value: string) => void;
    language?: 'typescript' | 'javascript' | 'jsx' | 'tsx' | 'css' | 'html' | 'json';
    readOnly?: boolean;
    className?: string;
}

const CodeEditor: React.FC<CodeEditorProps> = ({ value, onChange, language = 'typescript', readOnly = false, className = '' }) => {
    const keywords = useMemo(() => {
        const common = ['function', 'const', 'let', 'var', 'if', 'else', 'for', 'while', 'return', 'import', 'export', 'default', 'class', 'extends', 'super', 'this', 'new', 'try', 'catch', 'finally', 'async', 'await', 'enum', 'interface', 'type', 'true', 'false', 'null', 'undefined', 'yield', 'typeof', 'instanceof', 'void'];
        const ts = ['public', 'private', 'protected', 'static', 'readonly', 'abstract', 'declare', 'module', 'namespace', 'as', 'is', 'satisfies'];
        const react = ['useState', 'useEffect', 'useCallback', 'useMemo', 'useRef', 'useContext', 'createContext', 'forwardRef', 'memo', 'React', 'Component', 'PureComponent'];
        switch (language) {
            case 'typescript':
            case 'tsx':
                return [...common, ...ts, ...react];
            case 'javascript':
            case 'jsx':
                return [...common, ...react];
            case 'json':
                return [];
            case 'css':
                return ['selector', 'property', 'value', 'pseudo-class', 'pseudo-element', 'media', 'keyframes'];
            case 'html':
                return ['<!DOCTYPE html>', 'html', 'head', 'body', 'div', 'span', 'p', 'h1', 'h2', 'h3', 'a', 'img', 'input', 'button', 'form', 'label', 'ul', 'li', 'table', 'tr', 'td', 'th', 'header', 'footer', 'nav', 'section', 'article', 'aside', 'main'];
            default:
                return common;
        }
    }, [language]);

    const highlightCode = useCallback((code: string): React.ReactNode[] => {
        const tokens: React.ReactNode[] = [];
        let lastIndex = 0;
        const regex = /(["'])(?:(?=(\\?))\2.)*?\1|\b(\d+\.?\d*|\.\d+)\b|\b(?:const|let|var|function|if|else|return|import|export|class|extends|super|this|new|try|catch|finally|async|await|enum|interface|type|public|private|protected|static|readonly|abstract|declare|module|namespace|as|is|satisfies|true|false|null|undefined|yield|typeof|instanceof|void|useState|useEffect|useCallback|useMemo|useRef|useContext|createContext|forwardRef|memo|React|Component|PureComponent|div|span|p|h1|a|img|input|button|form|label|ul|li|table|tr|td|th|header|footer|nav|section|article|aside|main|html|head|body|code|pre|script|style|link|meta|title|head|doctype|select|option|option|textarea|svg|path|g|circle)\b|\/\/.*|\/\*[\s\S]*?\*\/|([{}()[\].,:;=+\-*/%&|^<>!~?])|\b[A-Z][a-zA-Z0-9]*\b/g;

        code.replace(regex, (match, p1, p2, p3, p4, offset) => {
            if (offset > lastIndex) {
                tokens.push(code.substring(lastIndex, offset));
            }

            if (p1) {
                tokens.push(<span key={offset} className="text-green-500">{match}</span>);
            } else if (p3) {
                tokens.push(<span key={offset} className="text-purple-500">{match}</span>);
            } else if (p4) {
                tokens.push(<span key={offset} className="text-yellow-600">{match}</span>);
            } else if (match.startsWith('//') || match.startsWith('/*')) {
                tokens.push(<span key={offset} className="text-gray-500">{match}</span>);
            } else if (keywords.includes(match)) {
                tokens.push(<span key={offset} className="text-blue-500 font-bold">{match}</span>);
            } else if (language === 'tsx' || language === 'jsx') {
                 if (/^[A-Z]/.test(match)) {
                     tokens.push(<span key={offset} className="text-cyan-500">{match}</span>);
                 } else {
                     tokens.push(match);
                 }
            } else if (language === 'html' && /<(\w+)/.test(match)) {
                 tokens.push(<span key={offset} className="text-purple-500">{match}</span>);
            } else {
                tokens.push(match);
            }
            lastIndex = offset + match.length;
            return match;
        });

        if (lastIndex < code.length) {
            tokens.push(code.substring(lastIndex));
        }
        return tokens;
    }, [language, keywords]);

    const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
        const target = e.target as HTMLDivElement;
        const textarea = target.nextElementSibling as HTMLTextAreaElement;
        if (textarea) {
            textarea.scrollTop = target.scrollTop;
            textarea.scrollLeft = target.scrollLeft;
        }
    }, []);

    const handleTextareaScroll = useCallback((e: React.UIEvent<HTMLTextAreaElement>) => {
        const target = e.target as HTMLTextAreaElement;
        const pre = target.previousElementSibling as HTMLDivElement;
        if (pre) {
            pre.scrollTop = target.scrollTop;
            pre.scrollLeft = target.scrollLeft;
        }
    }, []);

    return (
        <div className={`relative font-mono text-sm border rounded-md overflow-hidden bg-background-secondary ${className}`}>
            <pre
                className="absolute inset-0 p-4 leading-relaxed whitespace-pre-wrap pointer-events-none z-10 overflow-auto"
                aria-hidden="true"
                onScroll={handleScroll}
            >
                {highlightCode(value)}
            </pre>
            <textarea
                className="relative inset-0 w-full h-full p-4 leading-relaxed whitespace-pre-wrap break-all bg-transparent text-text-primary caret-text-primary outline-none resize-none z-20 overflow-auto"
                value={value}
                onChange={onChange}
                readOnly={readOnly}
                spellCheck="false"
                autoCapitalize="off"
                autoCorrect="off"
                onScroll={handleTextareaScroll}
            />
        </div>
    );
};

interface FeatureFlagContextType {
    isFeatureEnabled: (flagName: string) => boolean | string | number | undefined;
}

const FeatureFlagContext = createContext<FeatureFlagContextType | undefined>(undefined);

const FeatureFlagProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const flags = APP_CONFIG.FEATURE_FLAGS;

    const isFeatureEnabled = useCallback((flagName: string) => {
        return flags[flagName];
    }, [flags]);

    const contextValue = useMemo(() => ({ isFeatureEnabled }), [isFeatureEnabled]);

    return (
        <FeatureFlagContext.Provider value={contextValue}>
            {children}
        </FeatureFlagContext.Provider>
    );
};

const useFeatureFlag = (): FeatureFlagContextType => {
    const context = useContext(FeatureFlagContext);
    if (!context) {
        throw new Error('useFeatureFlag must be used within a FeatureFlagProvider');
    }
    return context;
};

const exampleStackTrace = `TypeError: Cannot read properties of undefined (reading 'name')
    at UserProfile (UserProfile.jsx:5:21)
    at renderWithHooks (react-dom.development.js:14985:18)
    at mountIndeterminateComponent (react-dom.development.js:17811:13)
    at beginWork (react-dom.development.js:19049:16)`;

export const BugReproducer: React.FC = () => {
    const [stackTrace, setStackTrace] = useState(exampleStackTrace);
    const [context, setContext] = useState('// The UserProfile component code:\nconst UserProfile = ({ user }) => <div>{user.name}</div>;');
    const [generatedTest, setGeneratedTest] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const { addSnackbar } = useSnackbar();
    const { isFeatureEnabled } = useFeatureFlag();

    const handleGenerate = useCallback(async () => {
        if (!stackTrace.trim()) {
            setError('Please provide a stack trace.');
            addSnackbar('Stack trace cannot be empty!', NotificationType.Error);
            return;
        }
        setIsLoading(true);
        setError('');
        setGeneratedTest('');
        try {
            const stream = generateBugReproductionTestStream(stackTrace, context);
            let fullResponse = '';
            for await (const chunk of stream) {
                fullResponse += chunk;
                setGeneratedTest(fullResponse);
            }
            addSnackbar('Test generated successfully!', NotificationType.Success);
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
            setError(errorMessage);
            addSnackbar(errorMessage, NotificationType.Error);
        } finally {
            setIsLoading(false);
        }
    }, [stackTrace, context, addSnackbar]);

    const [modalOpen, openModal, closeModal] = useToggle(false);
    const [formValues, setFormValues] = useState({
        projectName: '',
        projectDescription: '',
        projectTags: [] as string[],
    });

    const handleAddTag = useCallback((tag: string) => {
        setFormValues(prev => ({ ...prev, projectTags: [...prev.projectTags, tag] }));
    }, []);

    const handleRemoveTag = useCallback((tagToRemove: string) => {
        setFormValues(prev => ({ ...prev, projectTags: prev.projectTags.filter(tag => tag !== tagToRemove) }));
    }, []);

    const formValidationSchema = useCallback((values: typeof formValues): FormErrors => {
        const errors: FormErrors = {};
        if (!values.projectName) {
            errors.projectName = 'Project name is required.';
        }
        if (values.projectDescription.length < 10) {
            errors.projectDescription = 'Description must be at least 10 characters.';
        }
        if (values.projectTags.length === 0) {
            errors.projectTags = 'At least one tag is required.';
        }
        return errors;
    }, []);

    const {
        values: projectFormValues,
        errors: projectFormErrors,
        isSubmitting: isProjectFormSubmitting,
        handleChange: handleProjectFormChange,
        handleSubmit: handleProjectFormSubmit,
        resetForm: resetProjectForm,
        setValues: setProjectFormValues,
        isTouched: isProjectFormTouched,
    } = useForm({
        initialValues: {
            projectName: '',
            projectDescription: '',
            projectTags: [] as string[],
            projectStatus: ProjectStatus.Pending,
        },
        validationSchema: formValidationSchema,
        onSubmit: async (data) => {
            await new Promise(resolve => setTimeout(resolve, 1000));
            console.log('Project form submitted:', data);
            addSnackbar('Project created successfully!', NotificationType.Success);
            closeModal();
            resetProjectForm();
        },
    });

    const projectTagHandler = useMemo(() => ({
        onAddTag: (tag: string) => {
            setProjectFormValues(prev => ({
                ...prev,
                projectTags: [...prev.projectTags, tag],
            }));
        },
        onRemoveTag: (tag: string) => {
            setProjectFormValues(prev => ({
                ...prev,
                projectTags: prev.projectTags.filter(t => t !== tag),
            }));
        },
    }), [setProjectFormValues]);

    const [tableData, setTableData] = useState<UserProfile[]>(MOCK_USERS);
    const { sortedData, sortConfig, requestSort } = useTableSorting(tableData);
    const { currentPage, totalPages, currentData, goToPage, nextPage, prevPage } = usePagination(sortedData, 2);

    const userTableColumns: TableColumn<UserProfile>[] = [
        {
            key: 'firstName',
            header: 'First Name',
            sortable: true,
            render: (user) => <div className="font-medium text-text-primary">{user.firstName}</div>,
        },
        {
            key: 'lastName',
            header: 'Last Name',
            sortable: true,
        },
        {
            key: 'email',
            header: 'Email',
            render: (user) => <a href={`mailto:${user.email}`} className="text-indigo-600 hover:text-indigo-900">{user.email}</a>,
        },
        {
            key: 'role',
            header: 'Role',
            render: (user) => <Badge type={user.role === UserRole.Admin ? 'primary' : 'default'}>{capitalize(user.role)}</Badge>,
        },
        {
            key: 'isActive',
            header: 'Status',
            render: (user) => <Badge type={user.isActive ? 'success' : 'error'}>{user.isActive ? 'Active' : 'Inactive'}</Badge>,
        },
        {
            key: 'lastLogin',
            header: 'Last Login',
            sortable: true,
            render: (user) => (
                <Tooltip content={formatDate(user.lastLogin)}>
                    <span>{timeAgo(user.lastLogin)}</span>
                </Tooltip>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            render: (user) => (
                <DropdownMenu
                    trigger={<span className="text-gray-600 hover:text-gray-900">...</span>}
                    items={[
                        { id: 'view', label: 'View', onClick: () => addSnackbar(`Viewing ${user.firstName}`, NotificationType.Info) },
                        { id: 'edit', label: 'Edit', onClick: () => addSnackbar(`Editing ${user.firstName}`, NotificationType.Info) },
                        { id: 'delete', label: 'Delete', onClick: () => addSnackbar(`Deleting ${user.firstName}`, NotificationType.Warning), disabled: user.role === UserRole.Admin },
                    ]}
                />
            ),
        },
    ];

    const tabContent = useMemo(() => [
        {
            id: 'generated-test',
            label: 'Generated Test',
            content: (
                <div className="flex-grow p-1 bg-background border rounded overflow-auto h-[calc(100vh-450px)]">
                    {isLoading && !generatedTest && <div className="flex justify-center items-center h-full"><LoadingSpinner /></div>}
                    {error && <p className="text-red-500 p-4">{error}</p>}
                    {generatedTest && <MarkdownRenderer content={generatedTest} />}
                </div>
            ),
        },
        {
            id: 'mock-data-display',
            label: 'Mock Data Display',
            content: (
                <div className="space-y-4">
                    <Card>
                        <h3 className="text-lg font-medium mb-2">Users Table</h3>
                        <Table
                            data={currentData}
                            columns={userTableColumns}
                            keyField="id"
                            onSort={requestSort}
                            sortConfig={sortConfig}
                            emptyMessage="No users found."
                        />
                        <PaginationControls
                            currentPage={currentPage}
                            totalPages={totalPages}
                            goToPage={goToPage}
                            nextPage={nextPage}
                            prevPage={prevPage}
                            className="mt-4"
                        />
                    </Card>
                    <Card>
                        <h3 className="text-lg font-medium mb-2">Projects Overview</h3>
                        <ActivityLog activities={MOCK_TASKS.map(task => ({
                            id: task.id,
                            timestamp: task.createdAt,
                            actor: MOCK_USERS.find(u => u.id === task.reporterId)?.firstName || 'Unknown',
                            action: `created task "${truncate(task.title, 30)}"`,
                            details: `Status: ${task.status}`,
                        }))} />
                    </Card>
                </div>
            ),
        },
        {
            id: 'feature-showcase',
            label: 'Feature Showcase',
            content: (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <Card>
                        <h3 className="text-lg font-medium mb-2">Complex Form Example</h3>
                        <form onSubmit={handleProjectFormSubmit} className="space-y-4">
                            <div>
                                <label htmlFor="projectName" className="block text-sm font-medium text-text-primary">Project Name</label>
                                <input
                                    type="text"
                                    name="projectName"
                                    id="projectName"
                                    value={projectFormValues.projectName}
                                    onChange={handleProjectFormChange}
                                    onBlur={handleProjectFormChange}
                                    className={`mt-1 block w-full border rounded-md shadow-sm p-2 bg-surface text-text-primary ${projectFormErrors.projectName && isProjectFormTouched.projectName ? 'border-red-500' : 'border-border'}`}
                                />
                                {projectFormErrors.projectName && isProjectFormTouched.projectName && <p className="mt-1 text-sm text-red-600">{projectFormErrors.projectName}</p>}
                            </div>
                            <div>
                                <label htmlFor="projectDescription" className="block text-sm font-medium text-text-primary">Description</label>
                                <textarea
                                    name="projectDescription"
                                    id="projectDescription"
                                    value={projectFormValues.projectDescription}
                                    onChange={handleProjectFormChange}
                                    onBlur={handleProjectFormChange}
                                    rows={3}
                                    className={`mt-1 block w-full border rounded-md shadow-sm p-2 bg-surface text-text-primary ${projectFormErrors.projectDescription && isProjectFormTouched.projectDescription ? 'border-red-500' : 'border-border'}`}
                                />
                                {projectFormErrors.projectDescription && isProjectFormTouched.projectDescription && <p className="mt-1 text-sm text-red-600">{projectFormErrors.projectDescription}</p>}
                            </div>
                            <div>
                                <label htmlFor="projectTags" className="block text-sm font-medium text-text-primary mb-1">Tags</label>
                                <TagInput
                                    tags={projectFormValues.projectTags}
                                    onAddTag={projectTagHandler.onAddTag}
                                    onRemoveTag={projectTagHandler.onRemoveTag}
                                />
                                {projectFormErrors.projectTags && isProjectFormTouched.projectTags && <p className="mt-1 text-sm text-red-600">{projectFormErrors.projectTags}</p>}
                            </div>
                            <button
                                type="submit"
                                className="btn-primary w-full py-2"
                                disabled={isProjectFormSubmitting}
                            >
                                {isProjectFormSubmitting ? <LoadingSpinner /> : 'Create Project'}
                            </button>
                            <button
                                type="button"
                                onClick={resetProjectForm}
                                className="btn-secondary w-full py-2 mt-2"
                            >
                                Reset Form
                            </button>
                        </form>
                    </Card>
                    <Card>
                        <h3 className="text-lg font-medium mb-2">UI Component Demos</h3>
                        <div className="space-y-4">
                            <div>
                                <h4 className="font-medium">Avatar Group:</h4>
                                <AvatarGroup users={MOCK_USERS} maxDisplay={2} />
                            </div>
                            <div>
                                <h4 className="font-medium">Progress Bar:</h4>
                                <ProgressBar progress={75} />
                            </div>
                            <div>
                                <h4 className="font-medium">Toggle Button:</h4>
                                <ToggleButton isOn={isFeatureEnabled('NEW_DASHBOARD_ENABLED') as boolean} onToggle={() => addSnackbar('Feature toggle clicked', NotificationType.Info)} label="New Dashboard" />
                            </div>
                            <div>
                                <h4 className="font-medium">Rating Stars:</h4>
                                <RatingStars rating={3.5} onRatingChange={(newRating) => addSnackbar(`New rating: ${newRating}`, NotificationType.Info)} />
                            </div>
                            <div>
                                <h4 className="font-medium">Search Input:</h4>
                                <SearchInput value="" onChange={(val) => console.log('Searching for:', val)} placeholder="Search something..." />
                            </div>
                            <div>
                                <h4 className="font-medium">Rich Text Editor (Mock):</h4>
                                <RichTextEditor value="**Hello**, this is a *mock* editor with some `code`." onChange={(val) => console.log('Editor value:', val)} />
                            </div>
                        </div>
                    </Card>
                </div>
            ),
        },
    ], [isLoading, generatedTest, error, userTableColumns, currentData, requestSort, sortConfig, currentPage, totalPages, goToPage, nextPage, prevPage, MOCK_TASKS, projectFormValues, projectFormErrors, isProjectFormSubmitting, handleProjectFormChange, handleProjectFormSubmit, resetProjectForm, setProjectFormValues, isProjectFormTouched, projectTagHandler.onAddTag, projectTagHandler.onRemoveTag, addSnackbar, isFeatureEnabled]);

    return (
        <FeatureFlagProvider>
        <SnackbarProvider>
        <ErrorBoundary fallback={<Alert type="error" message="An unrecoverable error occurred in the UI." />}>
            <div className="h-full flex flex-col p-4 sm:p-6 lg:p-8 text-text-primary bg-background">
                <header className="mb-6">
                    <h1 className="text-3xl font-bold flex items-center">
                        <BugAntIcon className="h-8 w-8 text-indigo-500" />
                        <span className="ml-3">Automated Bug Reproducer</span>
                    </h1>
                    <p className="text-text-secondary mt-1">Paste a stack trace to automatically generate a failing unit test.</p>
                </header>
                <div className="flex-grow grid grid-cols-1 lg:grid-cols-2 gap-6 min-h-0">
                    <div className="flex flex-col gap-4">
                        <div className="flex flex-col flex-1 min-h-0">
                            <label htmlFor="stack-trace" className="text-sm font-medium mb-2">Stack Trace</label>
                            <CodeEditor
                                value={stackTrace}
                                onChange={e => setStackTrace(e.target.value)}
                                language="typescript"
                                className="flex-grow"
                            />
                        </div>
                         <div className="flex flex-col flex-1 min-h-0">
                            <label htmlFor="context" className="text-sm font-medium mb-2">Relevant Code / Context (Optional)</label>
                            <CodeEditor
                                value={context}
                                onChange={e => setContext(e.target.value)}
                                language="tsx"
                                className="flex-grow"
                            />
                        </div>
                        <button onClick={handleGenerate} disabled={isLoading} className="btn-primary w-full py-3">{isLoading ? <LoadingSpinner/> : 'Generate Test'}</button>
                        <button onClick={openModal} className="btn-secondary w-full py-3">Open Project Form Dialog</button>
                    </div>
                    <div className="flex flex-col min-h-0">
                        <Tabs tabs={tabContent} initialTabId="generated-test" className="flex-grow" />
                    </div>
                </div>
            </div>

            <Dialog isOpen={modalOpen} onClose={closeModal} title="Create New Project" size="lg"
                    footer={
                        <>
                            <button type="button" className="btn-secondary mr-3" onClick={closeModal}>Cancel</button>
                            <button type="submit" className="btn-primary" onClick={handleProjectFormSubmit} disabled={isProjectFormSubmitting}>
                                {isProjectFormSubmitting ? <LoadingSpinner /> : 'Save Project'}
                            </button>
                        </>
                    }>
                <form onSubmit={handleProjectFormSubmit} className="space-y-4 mt-4">
                    <div>
                        <label htmlFor="dialogProjectName" className="block text-sm font-medium text-text-primary">Project Name</label>
                        <input
                            type="text"
                            name="projectName"
                            id="dialogProjectName"
                            value={projectFormValues.projectName}
                            onChange={handleProjectFormChange}
                            onBlur={handleProjectFormChange}
                            className={`mt-1 block w-full border rounded-md shadow-sm p-2 bg-surface text-text-primary ${projectFormErrors.projectName && isProjectFormTouched.projectName ? 'border-red-500' : 'border-border'}`}
                        />
                        {projectFormErrors.projectName && isProjectFormTouched.projectName && <p className="mt-1 text-sm text-red-600">{projectFormErrors.projectName}</p>}
                    </div>
                    <div>
                        <label htmlFor="dialogProjectDescription" className="block text-sm font-medium text-text-primary">Description</label>
                        <textarea
                            name="projectDescription"
                            id="dialogProjectDescription"
                            value={projectFormValues.projectDescription}
                            onChange={handleProjectFormChange}
                            onBlur={handleProjectFormChange}
                            rows={4}
                            className={`mt-1 block w-full border rounded-md shadow-sm p-2 bg-surface text-text-primary ${projectFormErrors.projectDescription && isProjectFormTouched.projectDescription ? 'border-red-500' : 'border-border'}`}
                        />
                        {projectFormErrors.projectDescription && isProjectFormTouched.projectDescription && <p className="mt-1 text-sm text-red-600">{projectFormErrors.projectDescription}</p>}
                    </div>
                    <div>
                        <label htmlFor="dialogProjectTags" className="block text-sm font-medium text-text-primary mb-1">Tags</label>
                        <TagInput
                            tags={projectFormValues.projectTags}
                            onAddTag={projectTagHandler.onAddTag}
                            onRemoveTag={projectTagHandler.onRemoveTag}
                            className={`${projectFormErrors.projectTags && isProjectFormTouched.projectTags ? 'border-red-500' : 'border-border'}`}
                        />
                         {projectFormErrors.projectTags && isProjectFormTouched.projectTags && <p className="mt-1 text-sm text-red-600">{projectFormErrors.projectTags}</p>}
                    </div>
                    <div>
                        <label htmlFor="projectStatus" className="block text-sm font-medium text-text-primary">Status</label>
                        <select
                            name="projectStatus"
                            id="projectStatus"
                            value={projectFormValues.projectStatus}
                            onChange={handleProjectFormChange}
                            className="mt-1 block w-full pl-3 pr-10 py-2 text-base border-border focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm rounded-md bg-surface text-text-primary"
                        >
                            {Object.values(ProjectStatus).map(status => (
                                <option key={status} value={status}>{capitalize(status)}</option>
                            ))}
                        </select>
                    </div>
                    <div className="flex items-center gap-4 py-2">
                        <ToggleButton
                            isOn={isFeatureEnabled('INTEGRATION_HUB_ENABLED') as boolean}
                            onToggle={() => addSnackbar('Feature toggle toggled via dialog', NotificationType.Info)}
                            label="Enable Integration Hub"
                        />
                        <ProgressBar progress={Math.floor(Math.random() * 100)} color="bg-green-500" height="h-3" />
                    </div>
                </form>
            </Dialog>
        </ErrorBoundary>
        </SnackbarProvider>
        </FeatureFlagProvider>
    );
};