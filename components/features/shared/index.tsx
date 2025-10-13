```tsx
import React, { useState, useEffect, useRef, useCallback, useMemo, useReducer, createContext, useContext, useLayoutEffect, Fragment } from 'react';
import { marked } from 'marked';

export const LoadingSpinner: React.FC = () => (
    <div className="flex items-center justify-center space-x-1" aria-label="Loading">
        <div className="w-2 h-2 rounded-full bg-current animate-pulse" style={{ animationDelay: '0s' }}></div>
        <div className="w-2 h-2 rounded-full bg-current animate-pulse" style={{ animationDelay: '0.2s' }}></div>
        <div className="w-2 h-2 rounded-full bg-current animate-pulse" style={{ animationDelay: '0.4s' }}></div>
    </div>
);

interface MarkdownRendererProps {
    content: string;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
    const [sanitizedHtml, setSanitizedHtml] = useState<string | TrustedHTML>('');

    useEffect(() => {
        const parse = async () => {
            if (content) {
                const html = await marked.parse(content);
                setSanitizedHtml(html);
            } else {
                setSanitizedHtml('');
            }
        };
        parse();
    }, [content]);

    return (
        <div
            className="prose prose-sm max-w-none prose-headings:text-text-primary prose-p:text-text-primary prose-strong:text-text-primary prose-code:text-primary prose-code:before:content-none prose-code:after:content-none prose-pre:bg-gray-50 prose-pre:border prose-pre:border-border prose-pre:p-4 prose-pre:m-0"
            dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
        />
    );
};

type Timeout = ReturnType<typeof setTimeout>;

export function useDebounce<T>(value: T, delay: number): T {
    const [debouncedValue, setDebouncedValue] = useState<T>(value);

    useEffect(() => {
        const handler: Timeout = setTimeout(() => {
            setDebouncedValue(value);
        }, delay);

        return () => {
            clearTimeout(handler);
        };
    }, [value, delay]);

    return debouncedValue;
}

export function useClickOutside<T extends HTMLElement = HTMLElement>(handler: (event: MouseEvent) => void): React.RefObject<T> {
    const ref = useRef<T>(null);

    useEffect(() => {
        const listener = (event: MouseEvent) => {
            if (!ref.current || ref.current.contains(event.target as Node)) {
                return;
            }
            handler(event);
        };

        document.addEventListener('mousedown', listener);
        document.addEventListener('touchstart', listener);

        return () => {
            document.removeEventListener('mousedown', listener);
            document.removeEventListener('touchstart', listener);
        };
    }, [ref, handler]);

    return ref;
}

export function useLocalStorage<T>(key: string, initialValue: T): [T, (value: T | ((val: T) => T)) => void] {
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

    const setValue = (value: T | ((val: T) => T)) => {
        try {
            const valueToStore = value instanceof Function ? value(storedValue) : value;
            setStoredValue(valueToStore);
            if (typeof window !== 'undefined') {
                window.localStorage.setItem(key, JSON.stringify(valueToStore));
            }
        } catch (error) {
            console.error('Error writing to local storage:', error);
        }
    };

    return [storedValue, setValue];
}

export function useInterval(callback: () => void, delay: number | null): void {
    const savedCallback = useRef(callback);

    useEffect(() => {
        savedCallback.current = callback;
    }, [callback]);

    useEffect(() => {
        if (delay !== null) {
            const id = setInterval(() => savedCallback.current(), delay);
            return () => clearInterval(id);
        }
    }, [delay]);
}

export function usePrevious<T>(value: T): T | undefined {
    const ref = useRef<T>();
    useEffect(() => {
        ref.current = value;
    }, [value]);
    return ref.current;
}

interface ModalProps {
    isOpen: boolean;
    onClose: () => void;
    children: React.ReactNode;
    title?: string;
    className?: string;
    showCloseButton?: boolean;
    disableOutsideClick?: boolean;
    overlayClassName?: string;
    contentClassName?: string;
}

export const Modal: React.FC<ModalProps> = ({
    isOpen,
    onClose,
    children,
    title,
    className,
    showCloseButton = true,
    disableOutsideClick = false,
    overlayClassName,
    contentClassName,
}) => {
    const modalRef = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
            return () => {
                document.body.style.overflow = 'unset';
            };
        }
    }, [isOpen]);

    const handleOverlayClick = useCallback((event: React.MouseEvent) => {
        if (!disableOutsideClick && modalRef.current && !modalRef.current.contains(event.target as Node)) {
            onClose();
        }
    }, [onClose, disableOutsideClick]);

    const handleKeyDown = useCallback((event: KeyboardEvent) => {
        if (event.key === 'Escape' && isOpen) {
            onClose();
        }
    }, [isOpen, onClose]);

    useEffect(() => {
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [handleKeyDown]);

    if (!isOpen) return null;

    return (
        <div
            className={`fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4 ${overlayClassName}`}
            onClick={handleOverlayClick}
            aria-modal="true"
            role="dialog"
        >
            <div
                ref={modalRef}
                className={`bg-surface rounded-lg shadow-xl max-w-lg w-full transform transition-all sm:my-8 sm:align-middle ${className} ${contentClassName}`}
            >
                {(title || showCloseButton) && (
                    <div className="flex items-center justify-between p-4 border-b border-border">
                        {title && <h3 className="text-lg font-semibold text-text-primary">{title}</h3>}
                        {showCloseButton && (
                            <button
                                type="button"
                                className="text-text-secondary hover:text-text-primary transition-colors focus:outline-none"
                                onClick={onClose}
                                aria-label="Close"
                            >
                                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        )}
                    </div>
                )}
                <div className="p-6">
                    {children}
                </div>
            </div>
        </div>
    );
};

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'success' | 'warning' | 'info' | 'ghost' | 'link';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    loading?: boolean;
    loadingText?: string;
    iconLeft?: React.ReactNode;
    iconRight?: React.ReactNode;
    fullWidth?: boolean;
    className?: string;
}

export const Button: React.FC<ButtonProps> = ({
    children,
    variant = 'primary',
    size = 'md',
    loading = false,
    loadingText,
    iconLeft,
    iconRight,
    fullWidth = false,
    className,
    disabled,
    ...props
}) => {
    const baseClasses = "inline-flex items-center justify-center font-medium rounded-md transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500";

    const sizeClasses = useMemo(() => {
        switch (size) {
            case 'sm': return 'px-3 py-1.5 text-sm';
            case 'md': return 'px-4 py-2 text-sm';
            case 'lg': return 'px-5 py-2.5 text-base';
        }
    }, [size]);

    const variantClasses = useMemo(() => {
        switch (variant) {
            case 'primary': return 'bg-primary text-white hover:bg-primary-dark';
            case 'secondary': return 'bg-button-secondary border border-border text-text-primary hover:bg-gray-100 dark:hover:bg-gray-700';
            case 'danger': return 'bg-red-600 text-white hover:bg-red-700 focus:ring-red-500';
            case 'success': return 'bg-green-600 text-white hover:bg-green-700 focus:ring-green-500';
            case 'warning': return 'bg-yellow-500 text-gray-900 hover:bg-yellow-600 focus:ring-yellow-500';
            case 'info': return 'bg-blue-600 text-white hover:bg-blue-700 focus:ring-blue-500';
            case 'ghost': return 'bg-transparent text-text-primary hover:bg-gray-100 dark:hover:bg-gray-700 border border-transparent';
            case 'link': return 'bg-transparent text-primary hover:underline border border-transparent focus:ring-0 focus:ring-offset-0';
            default: return 'bg-primary text-white hover:bg-primary-dark';
        }
    }, [variant]);

    return (
        <button
            className={`${baseClasses} ${sizeClasses} ${variantClasses} ${fullWidth ? 'w-full' : ''} ${
                