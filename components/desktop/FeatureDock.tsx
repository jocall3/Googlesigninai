import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ALL_FEATURES } from '../features/index.ts';
import type { Feature } from '../../types.ts';

interface FeatureButtonProps {
    feature: Feature;
    onOpen: (id: string) => void;
    isFavorite: boolean;
    onToggleFavorite: (id: string, isFavorite: boolean) => void;
    onContextMenu: (event: React.MouseEvent, feature: Feature) => void;
    isDraggable: boolean;
    onDragStart: (e: React.DragEvent, feature: Feature) => void;
    onDragOver: (e: React.DragEvent, feature: Feature) => void;
    onDragLeave: (e: React.DragEvent, feature: Feature) => void;
    onDragEnd: (e: React.DragEvent) => void;
    dropIndicatorVisible: boolean;
    isDraggedOver: boolean;
}

interface DockPreferences {
    sortOrder: 'name' | 'category' | 'recent';
    displayMode: 'grid' | 'list';
    showRecent: boolean;
    showFavorites: boolean;
    categoryOrder: string[];
    columnCount: number;
    fontSize: string;
}

const DEFAULT_PREFERENCES: DockPreferences = {
    sortOrder: 'name',
    displayMode: 'grid',
    showRecent: true,
    showFavorites: true,
    categoryOrder: [],
    columnCount: 6,
    fontSize: 'text-xs',
};

type ContextMenuOption = 'open' | 'details' | 'toggleFavorite' | 'hide' | 'settings';

const useDebounce = <T,>(value: T, delay: number): T => {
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

const useLocalStorage = <T,>(key: string, initialValue: T): [T, React.Dispatch<React.SetStateAction<T>>] => {
    const [storedValue, setStoredValue] = useState<T>(() => {
        try {
            if (typeof window === 'undefined') {
                return initialValue;
            }
            const item = window.localStorage.getItem(key);
            return item ? JSON.parse(item) : initialValue;
        } catch (error) {
            console.error('Error reading from localStorage:', error);
            return initialValue;
        }
    });

    const setValue = useCallback((value: T | ((val: T) => T)) => {
        try {
            const valueToStore = value instanceof Function ? value(storedValue) : value;
            setStoredValue(valueToStore);
            if (typeof window !== 'undefined') {
                window.localStorage.setItem(key, JSON.stringify(valueToStore));
            }
        } catch (error) {
            console.error('Error writing to localStorage:', error);
        }
    }, [key, storedValue]);

    return [storedValue, setValue];
};

const useClickOutside = (ref: React.RefObject<HTMLElement>, handler: (event: MouseEvent) => void) => {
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
};

const FeatureButton: React.FC<FeatureButtonProps> = React.memo(({
    feature,
    onOpen,
    isFavorite,
    onToggleFavorite,
    onContextMenu,
    isDraggable,
    onDragStart,
    onDragOver,
    onDragLeave,
    onDragEnd,
    dropIndicatorVisible,
    isDraggedOver,
}) => {
    const handleOpen = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        onOpen(feature.id);
    }, [feature.id, onOpen]);

    const handleContextMenu = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        onContextMenu(e, feature);
    }, [feature, onContextMenu]);

    const handleToggleFavorite = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        onToggleFavorite(feature.id, !isFavorite);
    }, [feature.id, isFavorite, onToggleFavorite]);

    const handleDragStart = useCallback((e: React.DragEvent) => {
        if (isDraggable) onDragStart(e, feature);
    }, [isDraggable, onDragStart, feature]);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        if (isDraggable) onDragOver(e, feature);
    }, [isDraggable, onDragOver, feature]);

    const handleDragLeave = useCallback((e: React.DragEvent) => {
        if (isDraggable) onDragLeave(e, feature);
    }, [isDraggable, onDragLeave, feature]);

    const handleDragEnd = useCallback((e: React.DragEvent) => {
        if (isDraggable) onDragEnd(e);
    }, [isDraggable, onDragEnd]);

    const dropIndicatorClassName = dropIndicatorVisible
        ? 'absolute inset-0 border-2 border-dashed border-cyan-500 rounded-lg animate-pulse'
        : 'hidden';

    const draggedOverClassName = isDraggedOver ? 'scale-105 shadow-lg ring-2 ring-cyan-500' : '';

    return (
        <div
            className={`relative w-24 h-24 p-0.5 rounded-lg ${isDraggable ? 'cursor-grab' : ''}`}
            draggable={isDraggable}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDragEnd={handleDragEnd}
        >
            <button
                onClick={handleOpen}
                onContextMenu={handleContextMenu}
                className={`relative w-full h-full flex flex-col items-center justify-center p-2 rounded-lg bg-slate-800/50 hover:bg-slate-700/80 transition-all group focus:outline-none focus:ring-2 focus:ring-cyan-500 ${draggedOverClassName}`}
                title={feature.name}
            >
                <div className="absolute top-1 right-1 p-0.5 z-10">
                    <button
                        onClick={handleToggleFavorite}
                        className={`text-slate-400 hover:text-yellow-400 transition-colors ${isFavorite ? 'text-yellow-400' : ''}`}
                        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    >
                        {isFavorite ? '★' : '☆'}
                    </button>
                </div>
                <div className="text-cyan-400 group-hover:scale-110 transition-transform text-2xl mb-1">{feature.icon}</div>
                <span className="text-xs text-slate-300 mt-0.5 text-center w-full break-words line-clamp-2 leading-tight">{feature.name}</span>
                <div className={dropIndicatorClassName}></div>
            </button>
        </div>
    );
});

interface SearchBarProps {
    searchTerm: string;
    onSearchChange: (term: string) => void;
    onClearSearch: () => void;
}

const SearchBar: React.FC<SearchBarProps> = React.memo(({ searchTerm, onSearchChange, onClearSearch }) => {
    const inputRef = useRef<HTMLInputElement>(null);

    const handleSearchChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        onSearchChange(e.target.value);
    }, [onSearchChange]);

    const handleClearClick = useCallback(() => {
        onClearSearch();
        inputRef.current?.focus();
    }, [onClearSearch]);

    return (
        <div className="relative w-full mb-4">
            <input
                ref={inputRef}
                type="text"
                placeholder="Search features..."
                value={searchTerm}
                onChange={handleSearchChange}
                className="w-full pl-3 pr-10 py-2 rounded-lg bg-slate-700/80 text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500 border border-transparent focus:border-cyan-600 transition-all text-sm"
                aria-label="Search features"
            />
            {searchTerm && (
                <button
                    onClick={handleClearClick}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-200 transition-colors"
                    title="Clear search"
                    aria-label="Clear search"
                >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
            )}
        </div>
    );
});

interface CategoryTabsProps {
    categories: string[];
    activeCategory: string | null;
    onSelectCategory: (category: string | null) => void;
    categoryOrder: string[];
    onReorderCategories: (newOrder: string[]) => void;
}

const CategoryTabs: React.FC<CategoryTabsProps> = React.memo(({ categories, activeCategory, onSelectCategory, categoryOrder, onReorderCategories }) => {
    const handleCategoryClick = useCallback((category: string | null) => {
        onSelectCategory(category);
    }, [onSelectCategory]);

    const sortedCategories = useMemo(() => {
        const orderMap = new Map(categoryOrder.map((cat, i) => [cat, i]));
        return [...categories].sort((a, b) => {
            const indexA = orderMap.has(a) ? orderMap.get(a)! : categories.length;
            const indexB = orderMap.has(b) ? orderMap.get(b)! : categories.length;
            return indexA - indexB;
        });
    }, [categories, categoryOrder]);

    const dragItem = useRef<string | null>(null);
    const dragOverItem = useRef<string | null>(null);

    const handleDragStart = useCallback((e: React.DragEvent, category: string) => {
        dragItem.current = category;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', category);
        e.currentTarget.classList.add('opacity-50', 'border-cyan-500');
    }, []);

    const handleDragEnter = useCallback((e: React.DragEvent, category: string) => {
        e.preventDefault();
        dragOverItem.current = category;
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent) => {
        e.currentTarget.classList.remove('ring-2', 'ring-cyan-500');
    }, []);

    const handleDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        if (dragItem.current !== null && dragOverItem.current !== null) {
            const dragItemCategory = dragItem.current;
            const dragOverItemCategory = dragOverItem.current;

            let newOrder = [...sortedCategories];
            const dragIndex = newOrder.indexOf(dragItemCategory);
            const dropIndex = newOrder.indexOf(dragOverItemCategory);

            if (dragIndex !== -1 && dropIndex !== -1) {
                newOrder.splice(dragIndex, 1);
                newOrder.splice(dropIndex, 0, dragItemCategory);
                onReorderCategories(newOrder);
            }
        }
        dragItem.current = null;
        dragOverItem.current = null;
        e.currentTarget.classList.remove('opacity-50', 'border-cyan-500');
    }, [sortedCategories, onReorderCategories]);

    const handleDragEnd = useCallback((e: React.DragEvent) => {
        e.currentTarget.classList.remove('opacity-50', 'border-cyan-500');
        dragItem.current = null;
        dragOverItem.current = null;
    }, []);

    return (
        <div className="w-full overflow-x-auto flex flex-nowrap py-2 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-slate-800 mb-4">
            <button
                onClick={() => handleCategoryClick(null)}
                className={`flex-shrink-0 px-4 py-2 mr-2 rounded-full text-sm font-medium transition-colors duration-200 ${
                    activeCategory === null
                        ? 'bg-cyan-600 text-white shadow-md'
                        : 'bg-slate-700 hover:bg-slate-600 text-slate-300'
                } focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-cyan-500 focus:ring-offset-slate-900`}
                aria-pressed={activeCategory === null}
                role="tab"
                aria-selected={activeCategory === null}
            >
                All Features
            </button>
            {sortedCategories.map((category) => (
                <button
                    key={category}
                    onClick={() => handleCategoryClick(category)}
                    onDragStart={(e) => handleDragStart(e, category)}
                    onDragEnter={(e) => handleDragEnter(e, category)}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onDragEnd={handleDragEnd}
                    draggable
                    className={`flex-shrink-0 px-4 py-2 mr-2 rounded-full text-sm font-medium transition-colors duration-200 border-2 border-transparent ${
                        activeCategory === category
                            ? 'bg-cyan-600 text-white shadow-md'
                            : 'bg-slate-700 hover:bg-slate-600 text-slate-300'
                    } focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-cyan-500 focus:ring-offset-slate-900 cursor-grab`}
                    aria-pressed={activeCategory === category}
                    role="tab"
                    aria-selected={activeCategory === category}
                    title={`Category: ${category}`}
                >
                    {category}
                </button>
            ))}
        </div>
    );
});

interface FeatureDetailsModalProps {
    feature: Feature;
    onClose: () => void;
    onOpenFeature: (id: string) => void;
    isFavorite: boolean;
    onToggleFavorite: (id: string, isFavorite: boolean) => void;
}

const FeatureDetailsModal: React.FC<FeatureDetailsModalProps> = React.memo(({ feature, onClose, onOpenFeature, isFavorite, onToggleFavorite }) => {
    const modalRef = useRef<HTMLDivElement>(null);
    useClickOutside(modalRef, onClose);

    const handleOpenFeature = useCallback(() => {
        onOpenFeature(feature.id);
        onClose();
    }, [feature.id, onOpenFeature, onClose]);

    const handleToggleFavorite = useCallback(() => {
        onToggleFavorite(feature.id, !isFavorite);
    }, [feature.id, isFavorite, onToggleFavorite]);

    if (!feature) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-60 backdrop-blur-sm p-4">
            <div ref={modalRef} className="relative bg-slate-800 rounded-lg shadow-2xl w-full max-w-md p-6 border border-slate-700 animate-fade-in-up">
                <button
                    onClick={onClose}
                    className="absolute top-3 right-3 text-slate-400 hover:text-slate-200 transition-colors text-lg"
                    title="Close details"
                    aria-label="Close"
                >
                    &times;
                </button>
                <div className="flex items-center mb-4 pb-4 border-b border-slate-700">
                    <div className="text-cyan-400 text-4xl mr-4">{feature.icon}</div>
                    <h3 className="text-2xl font-bold text-slate-100 flex-grow">{feature.name}</h3>
                    <button
                        onClick={handleToggleFavorite}
                        className={`text-slate-400 hover:text-yellow-400 transition-colors text-2xl ${isFavorite ? 'text-yellow-400' : ''}`}
                        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    >
                        {isFavorite ? '★' : '☆'}
                    </button>
                </div>
                <div className="text-slate-300 text-sm mb-6 max-h-60 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-800 pr-2">
                    <p className="mb-3 leading-relaxed">
                        {feature.description || "No detailed description available for this feature. It's an essential part of the system."}
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-400 mt-4 pt-4 border-t border-slate-700">
                        <div><span className="font-semibold text-slate-300">ID:</span> {feature.id}</div>
                        <div><span className="font-semibold text-slate-300">Category:</span> {feature.category || 'Uncategorized'}</div>
                        <div><span className="font-semibold text-slate-300">Version:</span> 1.0.0</div>
                        <div><span className="font-semibold text-slate-300">Status:</span> Active</div>
                    </div>
                    <div className="mt-4 pt-4 border-t border-slate-700">
                        <h4 className="font-semibold text-slate-300 mb-2">Technical Details:</h4>
                        <ul className="list-disc list-inside text-slate-400">
                            <li><span className="font-medium">Module Path:</span> `components/desktop/{feature.id}`</li>
                            <li><span className="font-medium">Dependencies:</span> React, Zustand, Lodash</li>
                            <li><span className="font-medium">Last Updated:</span> {new Date().toLocaleDateString()}</li>
                            <li><span className="font-medium">Permissions:</span> User-level access</li>
                        </ul>
                    </div>
                </div>
                <div className="flex justify-end gap-3 pt-4 border-t border-slate-700">
                    <button
                        onClick={onClose}
                        className="px-5 py-2 rounded-lg bg-slate-700 text-slate-200 hover:bg-slate-600 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-500"
                    >
                        Close
                    </button>
                    <button
                        onClick={handleOpenFeature}
                        className="px-5 py-2 rounded-lg bg-cyan-600 text-white hover:bg-cyan-700 transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    >
                        Launch Feature
                    </button>
                </div>
            </div>
        </div>
    );
});

interface DockSettingsModalProps {
    preferences: DockPreferences;
    onUpdatePreferences: (newPrefs: Partial<DockPreferences>) => void;
    onClearAllData: () => void;
    onClose: () => void;
    categories: string[];
    onReorderCategories: (newOrder: string[]) => void;
}

const DockSettingsModal: React.FC<DockSettingsModalProps> = React.memo(({ preferences, onUpdatePreferences, onClearAllData, onClose, categories, onReorderCategories }) => {
    const modalRef = useRef<HTMLDivElement>(null);
    useClickOutside(modalRef, onClose);

    const handleSortOrderChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        onUpdatePreferences({ sortOrder: e.target.value as 'name' | 'category' | 'recent' });
    }, [onUpdatePreferences]);

    const handleDisplayModeChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        onUpdatePreferences({ displayMode: e.target.value as 'grid' | 'list' });
    }, [onUpdatePreferences]);

    const handleToggleShowRecent = useCallback(() => {
        onUpdatePreferences({ showRecent: !preferences.showRecent });
    }, [onUpdatePreferences, preferences.showRecent]);

    const handleToggleShowFavorites = useCallback(() => {
        onUpdatePreferences({ showFavorites: !preferences.showFavorites });
    }, [onUpdatePreferences, preferences.showFavorites]);

    const handleColumnCountChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const value = parseInt(e.target.value, 10);
        if (!isNaN(value) && value >= 1 && value <= 10) {
            onUpdatePreferences({ columnCount: value });
        }
    }, [onUpdatePreferences]);

    const handleFontSizeChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
        onUpdatePreferences({ fontSize: e.target.value });
    }, [onUpdatePreferences]);

    const handleClearData = useCallback(() => {
        if (window.confirm('Are you sure you want to clear all dock data (recent, favorites, settings)? This action cannot be undone.')) {
            onClearAllData();
            onClose();
        }
    }, [onClearAllData, onClose]);

    const dragItem = useRef<string | null>(null);
    const dragOverItem = useRef<string | null>(null);

    const handleDragStart = useCallback((e: React.DragEvent, category: string) => {
        dragItem.current = category;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', category);
        e.currentTarget.classList.add('opacity-50', 'border-cyan-500');
    }, []);

    const handleDragEnter = useCallback((e: React.DragEvent, category: string) => {
        e.preventDefault();
        dragOverItem.current = category;
        e.currentTarget.classList.add('ring-2', 'ring-cyan-500');
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent) => {
        e.currentTarget.classList.remove('ring-2', 'ring-cyan-500');
    }, []);

    const handleDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        if (dragItem.current !== null && dragOverItem.current !== null) {
            const dragItemCategory = dragItem.current;
            const dragOverItemCategory = dragOverItem.current;

            let newOrder = [...preferences.categoryOrder];
            const dragIndex = newOrder.indexOf(dragItemCategory);
            const dropIndex = newOrder.indexOf(dragOverItemCategory);

            if (dragIndex !== -1 && dropIndex !== -1) {
                newOrder.splice(dragIndex, 1);
                newOrder.splice(dropIndex, 0, dragItemCategory);
                onReorderCategories(newOrder);
                onUpdatePreferences({ categoryOrder: newOrder });
            }
        }
        dragItem.current = null;
        dragOverItem.current = null;
        e.currentTarget.classList.remove('ring-2', 'ring-cyan-500', 'opacity-50', 'border-cyan-500');
    }, [preferences.categoryOrder, onReorderCategories, onUpdatePreferences]);

    const handleDragEnd = useCallback((e: React.DragEvent) => {
        e.currentTarget.classList.remove('opacity-50', 'border-cyan-500', 'ring-2', 'ring-cyan-500');
        dragItem.current = null;
        dragOverItem.current = null;
    }, []);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-70 backdrop-blur-sm p-4 animate-fade-in">
            <div ref={modalRef} className="relative bg-slate-900 rounded-lg shadow-3xl w-full max-w-2xl h-[90vh] overflow-hidden flex flex-col border border-slate-700 animate-slide-in-down">
                <div className="flex justify-between items-center p-5 bg-slate-800 border-b border-slate-700">
                    <h3 className="text-2xl font-semibold text-slate-100">Dock Settings</h3>
                    <button
                        onClick={onClose}
                        className="text-slate-400 hover:text-slate-100 transition-colors text-xl"
                        title="Close settings"
                        aria-label="Close settings"
                    >
                        &times;
                    </button>
                </div>
                <div className="flex-grow p-6 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-900">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                        <div className="bg-slate-800 rounded-lg p-5 shadow-inner border border-slate-700">
                            <h4 className="text-xl font-medium text-slate-200 mb-4 pb-2 border-b border-slate-700">Display Options</h4>
                            <div className="mb-4">
                                <label htmlFor="sortOrder" className="block text-slate-300 text-sm font-medium mb-2">Sort Order:</label>
                                <select
                                    id="sortOrder"
                                    value={preferences.sortOrder}
                                    onChange={handleSortOrderChange}
                                    className="w-full p-2 rounded-md bg-slate-700 border border-slate-600 text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                >
                                    <option value="name">Name (A-Z)</option>
                                    <option value="category">Category</option>
                                    <option value="recent">Recently Used</option>
                                </select>
                            </div>
                            <div className="mb-4">
                                <label htmlFor="displayMode" className="block text-slate-300 text-sm font-medium mb-2">Display Mode:</label>
                                <select
                                    id="displayMode"
                                    value={preferences.displayMode}
                                    onChange={handleDisplayModeChange}
                                    className="w-full p-2 rounded-md bg-slate-700 border border-slate-600 text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                >
                                    <option value="grid">Grid View</option>
                                    <option value="list">List View (Not Yet Implemented)</option>
                                </select>
                            </div>
                            <div className="mb-4">
                                <label htmlFor="columnCount" className="block text-slate-300 text-sm font-medium mb-2">Grid Columns (1-10):</label>
                                <input
                                    type="number"
                                    id="columnCount"
                                    value={preferences.columnCount}
                                    onChange={handleColumnCountChange}
                                    min="1"
                                    max="10"
                                    className="w-full p-2 rounded-md bg-slate-700 border border-slate-600 text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                    aria-label="Number of columns in grid view"
                                />
                            </div>
                            <div className="mb-4">
                                <label htmlFor="fontSize" className="block text-slate-300 text-sm font-medium mb-2">Font Size:</label>
                                <select
                                    id="fontSize"
                                    value={preferences.fontSize}
                                    onChange={handleFontSizeChange}
                                    className="w-full p-2 rounded-md bg-slate-700 border border-slate-600 text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                                >
                                    <option value="text-xs">Extra Small</option>
                                    <option value="text-sm">Small</option>
                                    <option value="text-base">Medium</option>
                                    <option value="text-lg">Large</option>
                                </select>
                            </div>
                        </div>

                        <div className="bg-slate-800 rounded-lg p-5 shadow-inner border border-slate-700">
                            <h4 className="text-xl font-medium text-slate-200 mb-4 pb-2 border-b border-slate-700">Content Visibility</h4>
                            <div className="mb-4 flex items-center justify-between">
                                <label htmlFor="showRecent" className="text-slate-300 text-sm font-medium">Show Recently Used Features:</label>
                                <input
                                    type="checkbox"
                                    id="showRecent"
                                    checked={preferences.showRecent}
                                    onChange={handleToggleShowRecent}
                                    className="h-5 w-5 rounded form-checkbox text-cyan-500 bg-slate-700 border-slate-600 focus:ring-cyan-500"
                                />
                            </div>
                            <div className="mb-4 flex items-center justify-between">
                                <label htmlFor="showFavorites" className="text-slate-300 text-sm font-medium">Show Favorite Features Section:</label>
                                <input
                                    type="checkbox"
                                    id="showFavorites"
                                    checked={preferences.showFavorites}
                                    onChange={handleToggleShowFavorites}
                                    className="h-5 w-5 rounded form-checkbox text-cyan-500 bg-slate-700 border-slate-600 focus:ring-cyan-500"
                                />
                            </div>
                            <div className="mt-8 pt-4 border-t border-slate-700">
                                <h4 className="text-xl font-medium text-slate-200 mb-4">Category Order</h4>
                                <p className="text-slate-400 text-sm mb-3">Drag and drop categories to reorder them in the dock's tab navigation.</p>
                                <ul className="space-y-2">
                                    {categories.map((category) => (
                                        <li
                                            key={category}
                                            draggable
                                            onDragStart={(e) => handleDragStart(e, category)}
                                            onDragEnter={(e) => handleDragEnter(e, category)}
                                            onDragOver={handleDragOver}
                                            onDragLeave={handleDragLeave}
                                            onDrop={handleDrop}
                                            onDragEnd={handleDragEnd}
                                            className="bg-slate-700 hover:bg-slate-600 p-3 rounded-md text-slate-200 text-sm flex items-center justify-between cursor-grab border border-transparent transition-all duration-200 ease-in-out"
                                        >
                                            <span>{category}</span>
                                            <span className="text-slate-400 text-lg">☰</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </div>
                    <div className="mt-8 pt-6 border-t border-slate-700 bg-slate-800 rounded-lg p-5 shadow-inner">
                        <h4 className="text-xl font-medium text-slate-200 mb-4">Danger Zone</h4>
                        <p className="text-slate-400 text-sm mb-4">Permanently clear all stored dock preferences, recent features, and favorite features from your browser's local storage.</p>
                        <button
                            onClick={handleClearData}
                            className="w-full px-5 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500"
                        >
                            Clear All Dock Data
                        </button>
                    </div>
                </div>
                <div className="p-5 bg-slate-800 border-t border-slate-700 flex justify-end">
                    <button
                        onClick={onClose}
                        className="px-6 py-2 rounded-lg bg-cyan-600 text-white hover:bg-cyan-700 transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    >
                        Save & Close
                    </button>
                </div>
            </div>
        </div>
    );
});

interface ContextMenuProps {
    x: number;
    y: number;
    feature: Feature;
    isFavorite: boolean;
    onOptionSelect: (option: ContextMenuOption, feature: Feature) => void;
    onClose: () => void;
}

const ContextMenu: React.FC<ContextMenuProps> = React.memo(({ x, y, feature, isFavorite, onOptionSelect, onClose }) => {
    const menuRef = useRef<HTMLDivElement>(null);
    useClickOutside(menuRef, onClose);

    const handleOptionClick = useCallback((option: ContextMenuOption) => {
        onOptionSelect(option, feature);
        onClose();
    }, [feature, onOptionSelect, onClose]);

    return (
        <div
            ref={menuRef}
            className="absolute z-50 bg-slate-800 rounded-lg shadow-xl py-1 w-48 border border-slate-700 animate-scale-in-center"
            style={{ top: y, left: x }}
            role="menu"
            aria-orientation="vertical"
        >
            <ul className="divide-y divide-slate-700">
                <li>
                    <button
                        onClick={() => handleOptionClick('open')}
                        className="block w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-cyan-600 hover:text-white transition-colors"
                        role="menuitem"
                    >
                        Launch Feature
                    </button>
                </li>
                <li>
                    <button
                        onClick={() => handleOptionClick('details')}
                        className="block w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-cyan-600 hover:text-white transition-colors"
                        role="menuitem"
                    >
                        View Details
                    </button>
                </li>
                <li>
                    <button
                        onClick={() => handleOptionClick('toggleFavorite')}
                        className="block w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-cyan-600 hover:text-white transition-colors"
                        role="menuitem"
                    >
                        {isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                    </button>
                </li>
                <li>
                    <button
                        onClick={() => handleOptionClick('hide')}
                        className="block w-full text-left px-4 py-2 text-sm text-slate-400 hover:bg-slate-700 transition-colors"
                        role="menuitem"
                    >
                        Hide from Dock (Future)
                    </button>
                </li>
                <li>
                    <button
                        onClick={() => handleOptionClick('settings')}
                        className="block w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-cyan-600 hover:text-white transition-colors"
                        role="menuitem"
                    >
                        Dock Settings
                    </button>
                </li>
            </ul>
        </div>
    );
});

interface FeatureGridProps {
    features: Feature[];
    onOpen: (id: string) => void;
    favoriteFeatures: Set<string>;
    onToggleFavorite: (id: string, isFavorite: boolean) => void;
    onContextMenu: (event: React.MouseEvent, feature: Feature) => void;
    columnCount: number;
    fontSize: string;
    onReorderFeatures: (newOrder: Feature[]) => void;
    allFeatures: Feature[];
}

const FeatureGrid: React.FC<FeatureGridProps> = React.memo(({ features, onOpen, favoriteFeatures, onToggleFavorite, onContextMenu, columnCount, fontSize, onReorderFeatures, allFeatures }) => {
    const [draggedItem, setDraggedItem] = useState<Feature | null>(null);
    const [dragOverItem, setDragOverItem] = useState<Feature | null>(null);
    const [dropIndicatorFeatureId, setDropIndicatorFeatureId] = useState<string | null>(null);
    const dragItemRef = useRef<Feature | null>(null);

    const handleDragStart = useCallback((e: React.DragEvent, feature: Feature) => {
        setDraggedItem(feature);
        dragItemRef.current = feature;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', feature.id);
        const img = new Image(); // Empty image for drag ghost
        e.dataTransfer.setDragImage(img, 0, 0);
        e.currentTarget.classList.add('opacity-40');
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent, feature: Feature) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (draggedItem && draggedItem.id !== feature.id && dragItemRef.current?.id !== feature.id) {
            setDragOverItem(feature);
            setDropIndicatorFeatureId(feature.id);
        }
    }, [draggedItem]);

    const handleDragLeave = useCallback((e: React.DragEvent, feature: Feature) => {
        setDropIndicatorFeatureId(null);
    }, []);

    const handleDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        if (draggedItem && dragOverItem && draggedItem.id !== dragOverItem.id) {
            const currentFeatures = features.map(f => f.id);
            const draggedIndex = currentFeatures.indexOf(draggedItem.id);
            const dropIndex = currentFeatures.indexOf(dragOverItem.id);

            if (draggedIndex === -1 || dropIndex === -1) {
                console.error("Dragged or dropped item not found in current features list.", { draggedItem, dragOverItem, features });
                return;
            }

            const newOrderedFeatureIds = [...currentFeatures];
            newOrderedFeatureIds.splice(draggedIndex, 1);
            newOrderedFeatureIds.splice(dropIndex, 0, draggedItem.id);

            const newOrderedFeatures = newOrderedFeatureIds.map(id => allFeatures.find(f => f.id === id)!);
            onReorderFeatures(newOrderedFeatures.filter(Boolean) as Feature[]);
        }
        setDraggedItem(null);
        setDragOverItem(null);
        setDropIndicatorFeatureId(null);
    }, [draggedItem, dragOverItem, features, onReorderFeatures, allFeatures]);

    const handleDragEnd = useCallback(() => {
        setDraggedItem(null);
        setDragOverItem(null);
        setDropIndicatorFeatureId(null);
        document.querySelectorAll('.opacity-40').forEach(el => el.classList.remove('opacity-40'));
    }, []);

    const gridColsClass = useMemo(() => {
        return `grid-cols-${columnCount}`;
    }, [columnCount]);

    return (
        <div className={`grid ${gridColsClass} gap-3 w-full`} onDrop={handleDrop} onDragOver={handleDragOver}>
            {features.map((feature) => (
                <FeatureButton
                    key={feature.id}
                    feature={feature}
                    onOpen={onOpen}
                    isFavorite={favoriteFeatures.has(feature.id)}
                    onToggleFavorite={onToggleFavorite}
                    onContextMenu={onContextMenu}
                    isDraggable={true}
                    onDragStart={handleDragStart}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDragEnd={handleDragEnd}
                    dropIndicatorVisible={dropIndicatorFeatureId === feature.id && draggedItem?.id !== feature.id}
                    isDraggedOver={dragOverItem?.id === feature.id && draggedItem?.id !== feature.id}
                />
            ))}
        </div>
    );
});


interface FeatureDockProps {
    onOpen: (id: string) => void;
}

export const FeatureDock: React.FC<FeatureDockProps> = ({ onOpen }) => {
    const [searchTerm, setSearchTerm] = useState<string>('');
    const debouncedSearchTerm = useDebounce(searchTerm, 300);
    const [activeCategory, setActiveCategory] = useState<string | null>(null);

    const [recentFeatureIds, setRecentFeatureIds] = useLocalStorage<string[]>('featureDock:recent', []);
    const [favoriteFeatureIds, setFavoriteFeatureIds] = useLocalStorage<string[]>('featureDock:favorites', []);
    const [dockPreferences, setDockPreferences] = useLocalStorage<DockPreferences>('featureDock:preferences', DEFAULT_PREFERENCES);
    const [orderedDockFeatures, setOrderedDockFeatures] = useLocalStorage<Feature[]>('featureDock:orderedFeatures', []);

    const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
    const [isFeatureDetailsOpen, setIsFeatureDetailsOpen] = useState<boolean>(false);
    const [selectedFeatureDetails, setSelectedFeatureDetails] = useState<Feature | null>(null);

    const [isContextMenuOpen, setIsContextMenuOpen] = useState<boolean>(false);
    const [contextMenuPosition, setContextMenuPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [contextMenuFeature, setContextMenuFeature] = useState<Feature | null>(null);

    const dockRef = useRef<HTMLDivElement>(null);

    const allFeaturesWithCategory = useMemo(() => {
        return ALL_FEATURES.map(f => ({
            ...f,
            category: f.category || 'Utilities', // Default category for features without one
            description: f.description || `This is a versatile feature component with ID ${f.id} designed to integrate seamlessly into modern desktop environments.`,
            lastUsed: 0, // Will be updated on use
        }));
    }, []);

    useEffect(() => {
        if (orderedDockFeatures.length === 0 && allFeaturesWithCategory.length > 0) {
            setOrderedDockFeatures(allFeaturesWithCategory);
        }
    }, [orderedDockFeatures, allFeaturesWithCategory, setOrderedDockFeatures]);

    const getFeatureById = useCallback((id: string) => {
        return allFeaturesWithCategory.find(f => f.id === id);
    }, [allFeaturesWithCategory]);

    const uniqueCategories = useMemo(() => {
        const categories = Array.from(new Set(allFeaturesWithCategory.map(f => f.category))).filter(Boolean) as string[];
        const customOrder = dockPreferences.categoryOrder;
        const ordered = [...customOrder, ...categories.filter(c => !customOrder.includes(c))];
        return ordered;
    }, [allFeaturesWithCategory, dockPreferences.categoryOrder]);

    const handleClearSearch = useCallback(() => {
        setSearchTerm('');
    }, []);

    const handleFeatureOpen = useCallback((id: string) => {
        onOpen(id);
        setRecentFeatureIds(prev => {
            const newRecent = [id, ...prev.filter(recentId => recentId !== id)];
            return newRecent.slice(0, 10); // Keep only the 10 most recent
        });
    }, [onOpen, setRecentFeatureIds]);

    const handleToggleFavorite = useCallback((id: string, isFavorite: boolean) => {
        setFavoriteFeatureIds(prev => {
            if (isFavorite) {
                return [...new Set([...prev, id])]; // Add if not present
            } else {
                return prev.filter(favId => favId !== id); // Remove
            }
        });
    }, [setFavoriteFeatureIds]);

    const handleUpdatePreferences = useCallback((newPrefs: Partial<DockPreferences>) => {
        setDockPreferences(prev => ({ ...prev, ...newPrefs }));
    }, [setDockPreferences]);

    const handleClearAllData = useCallback(() => {
        setRecentFeatureIds([]);
        setFavoriteFeatureIds([]);
        setDockPreferences(DEFAULT_PREFERENCES);
        setOrderedDockFeatures([]); // Reset ordered features to default ALL_FEATURES order
        setSearchTerm('');
        setActiveCategory(null);
    }, [setRecentFeatureIds, setFavoriteFeatureIds, setDockPreferences, setOrderedDockFeatures]);

    const handleContextMenu = useCallback((event: React.MouseEvent, feature: Feature) => {
        event.preventDefault();
        setContextMenuFeature(feature);
        setContextMenuPosition({ x: event.clientX, y: event.clientY });
        setIsContextMenuOpen(true);
    }, []);

    const handleContextMenuOptionSelect = useCallback((option: ContextMenuOption, feature: Feature) => {
        switch (option) {
            case 'open':
                handleFeatureOpen(feature.id);
                break;
            case 'details':
                setSelectedFeatureDetails(feature);
                setIsFeatureDetailsOpen(true);
                break;
            case 'toggleFavorite':
                handleToggleFavorite(feature.id, !favoriteFeatureIds.includes(feature.id));
                break;
            case 'hide':
                // Future functionality: remove feature from visible dock
                alert(`Feature "${feature.name}" would be hidden (future functionality).`);
                break;
            case 'settings':
                setIsSettingsOpen(true);
                break;
            default:
                break;
        }
    }, [handleFeatureOpen, handleToggleFavorite, favoriteFeatureIds]);

    const handleReorderFeatures = useCallback((newOrder: Feature[]) => {
        setOrderedDockFeatures(newOrder);
    }, [setOrderedDockFeatures]);

    const handleReorderCategories = useCallback((newOrder: string[]) => {
        handleUpdatePreferences({ categoryOrder: newOrder });
    }, [handleUpdatePreferences]);

    const allFeaturesWithLastUsed = useMemo(() => {
        return orderedDockFeatures.map(f => ({
            ...f,
            lastUsed: recentFeatureIds.indexOf(f.id) !== -1
                ? (recentFeatureIds.length - recentFeatureIds.indexOf(f.id)) * 1000 // Assign a score for recency
                : 0,
        }));
    }, [orderedDockFeatures, recentFeatureIds]);

    const filteredAndSortedFeatures = useMemo(() => {
        let features = allFeaturesWithLastUsed;

        if (activeCategory) {
            features = features.filter(f => f.category === activeCategory);
        }

        if (debouncedSearchTerm) {
            const lowerCaseSearchTerm = debouncedSearchTerm.toLowerCase();
            features = features.filter(f =>
                f.name.toLowerCase().includes(lowerCaseSearchTerm) ||
                f.description?.toLowerCase().includes(lowerCaseSearchTerm) ||
                f.category.toLowerCase().includes(lowerCaseSearchTerm) ||
                f.id.toLowerCase().includes(lowerCaseSearchTerm)
            );
        }

        switch (dockPreferences.sortOrder) {
            case 'name':
                features.sort((a, b) => a.name.localeCompare(b.name));
                break;
            case 'category':
                features.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
                break;
            case 'recent':
                features.sort((a, b) => b.lastUsed - a.lastUsed); // Sort descending by lastUsed score
                break;
            default:
                break;
        }

        return features;
    }, [allFeaturesWithLastUsed, activeCategory, debouncedSearchTerm, dockPreferences.sortOrder]);

    const recentFeaturesDisplay = useMemo(() => {
        if (!dockPreferences.showRecent) return [];
        return recentFeatureIds
            .map(id => getFeatureById(id))
            .filter(Boolean) as Feature[];
    }, [recentFeatureIds, getFeatureById, dockPreferences.showRecent]);

    const favoriteFeaturesDisplay = useMemo(() => {
        if (!dockPreferences.showFavorites) return [];
        return Array.from(favoriteFeatureIds)
            .map(id => getFeatureById(id))
            .filter(Boolean) as Feature[];
    }, [favoriteFeatureIds, getFeatureById, dockPreferences.showFavorites]);

    const handleFeatureDetailsClose = useCallback(() => {
        setIsFeatureDetailsOpen(false);
        setSelectedFeatureDetails(null);
    }, []);

    return (
        <div ref={dockRef} className="relative h-full flex-shrink-0 bg-slate-900/50 backdrop-blur-sm border-b border-slate-800 p-3 overflow-hidden flex flex-col">
            <style jsx global>{`
                .animate-fade-in {
                    animation: fadeIn 0.3s ease-out forwards;
                }
                .animate-fade-in-up {
                    animation: fadeInUp 0.3s ease-out forwards;
                }
                .animate-scale-in-center {
                    animation: scaleInCenter 0.2s ease-out forwards;
                }
                .animate-slide-in-down {
                    animation: slideInDown 0.3s ease-out forwards;
                }

                @keyframes fadeIn {
                    from { opacity: 0; }
                    to { opacity: 1; }
                }
                @keyframes fadeInUp {
                    from { opacity: 0; transform: translateY(20px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                @keyframes scaleInCenter {
                    from { opacity: 0; transform: scale(0.95); }
                    to { opacity: 1; transform: scale(1); }
                }
                @keyframes slideInDown {
                    from { opacity: 0; transform: translateY(-20px); }
                    to { opacity: 1; transform: translateY(0); }
                }

                .grid-cols-1 { grid-template-columns: repeat(1, minmax(0, 1fr)); }
                .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
                .grid-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
                .grid-cols-5 { grid-template-columns: repeat(5, minmax(0, 1fr)); }
                .grid-cols-6 { grid-template-columns: repeat(6, minmax(0, 1fr)); }
                .grid-cols-7 { grid-template-columns: repeat(7, minmax(0, 1fr)); }
                .grid-cols-8 { grid-template-columns: repeat(8, minmax(0, 1fr)); }
                .grid-cols-9 { grid-template-columns: repeat(9, minmax(0, 1fr)); }
                .grid-cols-10 { grid-template-columns: repeat(10, minmax(0, 1fr)); }

                /* Custom scrollbar styles */
                .scrollbar-thin {
                    scrollbar-width: thin;
                    scrollbar-color: #4a5568 #2d3748;
                }

                .scrollbar-thin::-webkit-scrollbar {
                    width: 8px;
                    height: 8px;
                }

                .scrollbar-thin::-webkit-scrollbar-track {
                    background: #2d3748;
                    border-radius: 10px;
                }

                .scrollbar-thin::-webkit-scrollbar-thumb {
                    background-color: #4a5568;
                    border-radius: 10px;
                    border: 2px solid #2d3748;
                }
            `}</style>

            <div className="flex-shrink-0 mb-4 flex items-center justify-between">
                <h2 className="text-xl font-bold text-slate-100 mr-4 flex-shrink-0">Feature Hub</h2>
                <div className="flex-grow flex justify-end gap-2">
                    <button
                        onClick={() => setIsSettingsOpen(true)}
                        className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 hover:text-cyan-400 transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        title="Dock Settings"
                        aria-label="Dock Settings"
                    >
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.298.408 2.572-1.065z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                    </button>
                    <button
                        onClick={() => {
                            setSelectedFeatureDetails(ALL_FEATURES[Math.floor(Math.random() * ALL_FEATURES.length)]);
                            setIsFeatureDetailsOpen(true);
                        }}
                        className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 hover:text-green-400 transition-colors focus:outline-none focus:ring-2 focus:ring-green-500"
                        title="Random Feature Details"
                        aria-label="Show Random Feature Details"
                    >
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                        </svg>
                    </button>
                </div>
            </div>

            <SearchBar searchTerm={searchTerm} onSearchChange={setSearchTerm} onClearSearch={handleClearSearch} />

            <CategoryTabs
                categories={uniqueCategories}
                activeCategory={activeCategory}
                onSelectCategory={setActiveCategory}
                categoryOrder={dockPreferences.categoryOrder}
                onReorderCategories={handleReorderCategories}
            />

            <div className="flex-grow overflow-y-auto scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-slate-900 pr-2">
                {dockPreferences.showFavorites && favoriteFeaturesDisplay.length > 0 && (
                    <div className="mb-6 pb-4 border-b border-slate-700">
                        <h3 className="text-lg font-semibold text-slate-200 mb-3 flex items-center">
                            <span className="text-yellow-400 mr-2 text-xl">★</span> Favorite Features
                        </h3>
                        <FeatureGrid
                            features={favoriteFeaturesDisplay}
                            onOpen={handleFeatureOpen}
                            favoriteFeatures={new Set(favoriteFeatureIds)}
                            onToggleFavorite={handleToggleFavorite}
                            onContextMenu={handleContextMenu}
                            columnCount={dockPreferences.columnCount}
                            fontSize={dockPreferences.fontSize}
                            onReorderFeatures={handleReorderFeatures} // Favorites can also be reordered
                            allFeatures={allFeaturesWithCategory}
                        />
                    </div>
                )}

                {dockPreferences.showRecent && recentFeaturesDisplay.length > 0 && (
                    <div className="mb-6 pb-4 border-b border-slate-700">
                        <h3 className="text-lg font-semibold text-slate-200 mb-3 flex items-center">
                            <span className="text-blue-400 mr-2 text-xl">🕒</span> Recently Used
                        </h3>
                        <FeatureGrid
                            features={recentFeaturesDisplay}
                            onOpen={handleFeatureOpen}
                            favoriteFeatures={new Set(favoriteFeatureIds)}
                            onToggleFavorite={handleToggleFavorite}
                            onContextMenu={handleContextMenu}
                            columnCount={dockPreferences.columnCount}
                            fontSize={dockPreferences.fontSize}
                            onReorderFeatures={handleReorderFeatures} // Recents could also be reordered
                            allFeatures={allFeaturesWithCategory}
                        />
                    </div>
                )}

                {filteredAndSortedFeatures.length === 0 && (
                    <div className="text-center text-slate-400 py-10">
                        <p className="text-lg mb-2">No features found.</p>
                        <p className="text-sm">Try adjusting your search term or category filters.</p>
                    </div>
                )}

                {(dockPreferences.showFavorites && favoriteFeaturesDisplay.length > 0 || dockPreferences.showRecent && recentFeaturesDisplay.length > 0) && filteredAndSortedFeatures.length > 0 && (
                     <div className="mb-6 pb-4 border-b border-slate-700">
                        <h3 className="text-lg font-semibold text-slate-200 mb-3 flex items-center">
                            <span className="text-white mr-2 text-xl">📚</span> All Features
                        </h3>
                     </div>
                )}

                {filteredAndSortedFeatures.length > 0 && (
                    <FeatureGrid
                        features={filteredAndSortedFeatures}
                        onOpen={handleFeatureOpen}
                        favoriteFeatures={new Set(favoriteFeatureIds)}
                        onToggleFavorite={handleToggleFavorite}
                        onContextMenu={handleContextMenu}
                        columnCount={dockPreferences.columnCount}
                        fontSize={dockPreferences.fontSize}
                        onReorderFeatures={handleReorderFeatures}
                        allFeatures={allFeaturesWithCategory}
                    />
                )}
            </div>

            {isFeatureDetailsOpen && selectedFeatureDetails && (
                <FeatureDetailsModal
                    feature={selectedFeatureDetails}
                    onClose={handleFeatureDetailsClose}
                    onOpenFeature={handleFeatureOpen}
                    isFavorite={favoriteFeatureIds.includes(selectedFeatureDetails.id)}
                    onToggleFavorite={handleToggleFavorite}
                />
            )}

            {isSettingsOpen && (
                <DockSettingsModal
                    preferences={dockPreferences}
                    onUpdatePreferences={handleUpdatePreferences}
                    onClearAllData={handleClearAllData}
                    onClose={() => setIsSettingsOpen(false)}
                    categories={uniqueCategories}
                    onReorderCategories={handleReorderCategories}
                />
            )}

            {isContextMenuOpen && contextMenuFeature && (
                <ContextMenu
                    x={contextMenuPosition.x}
                    y={contextMenuPosition.y}
                    feature={contextMenuFeature}
                    isFavorite={favoriteFeatureIds.includes(contextMenuFeature.id)}
                    onOptionSelect={handleContextMenuOptionSelect}
                    onClose={() => setIsContextMenuOpen(false)}
                />
            )}
        </div>
    );
};