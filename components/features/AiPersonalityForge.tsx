import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { SparklesIcon, PlusIcon, TrashIcon, ArrowDownTrayIcon, ArrowUpOnSquareIcon, DocumentDuplicateIcon, FunnelIcon, MagnifyingGlassIcon, BarsArrowDownIcon, PencilSquareIcon, ShareIcon, CodeBracketSquareIcon, XMarkIcon } from '../icons.tsx';
import { useAiPersonalities } from '../../hooks/useAiPersonalities.ts';
import { formatSystemPromptToString } from '../../utils/promptUtils.ts';
import { streamContent } from '../../services/index.ts';
import { downloadJson, uploadJson } from '../../services/fileUtils.ts';
import type { SystemPrompt as BaseSystemPrompt } from '../../types.ts'; // Renamed to avoid collision
import { LoadingSpinner, MarkdownRenderer } from '../shared/index.tsx';
import { useNotification } from '../../contexts/NotificationContext.tsx';

// --- Extended Types for richer functionality ---
type ExampleIO = { input: string; output: string };

type SystemPrompt = BaseSystemPrompt & {
    description: string;
    modelConfig: {
        modelName: string;
        temperature: number;
        topP: number;
        maxTokens: number;
        stopSequences: string[];
        frequencyPenalty: number;
        presencePenalty: number;
    };
    version: number;
    status: 'draft' | 'published' | 'archived';
    tags: string[];
    createdAt: number;
    lastModified: number;
    createdBy: string;
    private: boolean;
};

type PromptConfigOverrides = {
    modelName?: string;
    temperature?: number;
    topP?: number;
    maxTokens?: number;
    stopSequences?: string[];
    frequencyPenalty?: number;
    presencePenalty?: number;
};

const defaultNewPrompt: Omit<SystemPrompt, 'id'> = {
    name: 'Untitled Personality',
    description: 'A new AI personality template. Describe its purpose and role here.',
    persona: 'You are a helpful assistant.',
    rules: [
        'Be concise in your responses.',
        'Answer directly to the user\'s query without unnecessary pleasantries unless specified by persona.',
        'Ensure all responses adhere to the output format defined.'
    ],
    outputFormat: 'markdown',
    exampleIO: [],
    modelConfig: {
        modelName: 'gpt-4o',
        temperature: 0.7,
        topP: 1.0,
        maxTokens: 2048,
        stopSequences: [],
        frequencyPenalty: 0.0,
        presencePenalty: 0.0,
    },
    version: 1,
    status: 'draft',
    tags: ['new', 'untagged'],
    createdAt: Date.now(),
    lastModified: Date.now(),
    createdBy: 'local_user',
    private: true,
};

// --- Utility Functions ---
const estimateTokens = (text: string): number => {
    // A very basic token estimation. Real tokenizers are complex.
    if (!text) return 0;
    return Math.ceil(text.length / 4); // Rough estimate: 1 token ~ 4 characters
};

const validateSystemPrompt = (prompt: any): prompt is SystemPrompt => {
    return (
        typeof prompt.id === 'string' &&
        typeof prompt.name === 'string' &&
        typeof prompt.persona === 'string' &&
        Array.isArray(prompt.rules) &&
        typeof prompt.outputFormat === 'string' &&
        Array.isArray(prompt.exampleIO) &&
        typeof prompt.description === 'string' &&
        typeof prompt.modelConfig === 'object' &&
        typeof prompt.modelConfig.modelName === 'string' &&
        typeof prompt.modelConfig.temperature === 'number' &&
        typeof prompt.modelConfig.topP === 'number' &&
        typeof prompt.modelConfig.maxTokens === 'number' &&
        Array.isArray(prompt.modelConfig.stopSequences) &&
        typeof prompt.modelConfig.frequencyPenalty === 'number' &&
        typeof prompt.modelConfig.presencePenalty === 'number' &&
        typeof prompt.version === 'number' &&
        typeof prompt.status === 'string' &&
        Array.isArray(prompt.tags) &&
        typeof prompt.createdAt === 'number' &&
        typeof prompt.lastModified === 'number' &&
        typeof prompt.createdBy === 'string' &&
        typeof prompt.private === 'boolean'
    );
};

// --- Sub-components ---

interface PersonalitySidebarProps {
    personalities: SystemPrompt[];
    activeId: string | null;
    setActiveId: (id: string | null) => void;
    handleAddNew: () => void;
    handleDelete: (id: string) => void;
    handleDuplicate: (id: string) => void;
    handleExport: (id: string) => void;
    handleExportAll: () => void;
    handleImport: (e: React.ChangeEvent<HTMLInputElement>) => void;
    fileInputRef: React.RefObject<HTMLInputElement>;
}

const PersonalitySidebar: React.FC<PersonalitySidebarProps> = ({
    personalities, activeId, setActiveId, handleAddNew, handleDelete, handleDuplicate,
    handleExport, handleExportAll, handleImport, fileInputRef
}) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [sortOrder, setSortOrder] = useState<'name-asc' | 'name-desc' | 'date-newest' | 'date-oldest'>('date-newest');
    const [filterStatus, setFilterStatus] = useState<'all' | 'draft' | 'published' | 'archived'>('all');
    const [showFilters, setShowFilters] = useState(false);

    const filteredAndSortedPersonalities = useMemo(() => {
        let filtered = personalities.filter(p =>
            p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            p.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
            p.tags.some(tag => tag.toLowerCase().includes(searchTerm.toLowerCase()))
        );

        if (filterStatus !== 'all') {
            filtered = filtered.filter(p => p.status === filterStatus);
        }

        return filtered.sort((a, b) => {
            if (sortOrder === 'name-asc') return a.name.localeCompare(b.name);
            if (sortOrder === 'name-desc') return b.name.localeCompare(a.name);
            if (sortOrder === 'date-newest') return b.createdAt - a.createdAt;
            if (sortOrder === 'date-oldest') return a.createdAt - b.createdAt;
            return 0;
        });
    }, [personalities, searchTerm, sortOrder, filterStatus]);

    return (
        <aside className="w-80 bg-surface border-r border-border flex flex-col shadow-md">
            <div className="p-4 border-b border-border bg-gradient-to-r from-surface to-background sticky top-0 z-10">
                <h2 className="text-xl font-extrabold text-primary flex items-center gap-2">
                    <SparklesIcon className="w-6 h-6" /> AI Personalities
                </h2>
                <div className="mt-4 relative">
                    <input
                        type="text"
                        placeholder="Search personalities..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="w-full p-2 pl-8 bg-background border border-border rounded-md text-sm focus:ring-primary focus:border-primary"
                    />
                    <MagnifyingGlassIcon className="absolute left-2 top-1/2 -translate-y-1/2 text-text-secondary w-4 h-4" />
                </div>
                <div className="mt-2 flex justify-between items-center text-sm">
                    <button
                        onClick={() => setShowFilters(!showFilters)}
                        className="flex items-center gap-1 text-text-secondary hover:text-primary focus:outline-none"
                    >
                        <FunnelIcon className="w-4 h-4" /> Filters {showFilters ? <XMarkIcon className="w-3 h-3"/> : <BarsArrowDownIcon className="w-3 h-3"/>}
                    </button>
                    <span className="text-text-tertiary">{filteredAndSortedPersonalities.length} / {personalities.length} shown</span>
                </div>
                {showFilters && (
                    <div className="mt-2 p-3 bg-background border border-border rounded-md shadow-inner space-y-2 text-sm">
                        <div>
                            <label className="block text-text-secondary mb-1">Sort by:</label>
                            <select
                                value={sortOrder}
                                onChange={e => setSortOrder(e.target.value as typeof sortOrder)}
                                className="w-full p-1.5 bg-surface border border-border rounded-md"
                            >
                                <option value="date-newest">Newest First</option>
                                <option value="date-oldest">Oldest First</option>
                                <option value="name-asc">Name (A-Z)</option>
                                <option value="name-desc">Name (Z-A)</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-text-secondary mb-1">Status:</label>
                            <select
                                value={filterStatus}
                                onChange={e => setFilterStatus(e.target.value as typeof filterStatus)}
                                className="w-full p-1.5 bg-surface border border-border rounded-md"
                            >
                                <option value="all">All</option>
                                <option value="draft">Draft</option>
                                <option value="published">Published</option>
                                <option value="archived">Archived</option>
                            </select>
                        </div>
                    </div>
                )}
            </div>
            <div className="flex-grow overflow-y-auto custom-scrollbar">
                {filteredAndSortedPersonalities.length === 0 && (
                    <p className="p-4 text-center text-text-secondary text-sm italic">No personalities found matching your criteria.</p>
                )}
                {filteredAndSortedPersonalities.map(p => (
                    <div
                        key={p.id}
                        onClick={() => setActiveId(p.id)}
                        className={`group flex flex-col justify-between p-3 text-sm cursor-pointer border-b border-border-light last:border-b-0
                                    ${activeId === p.id ? 'bg-primary/15 text-primary font-semibold' : 'hover:bg-gray-100 dark:hover:bg-slate-700'}`}
                    >
                        <div className="flex justify-between items-center">
                            <span className="truncate flex-1">{p.name}</span>
                            <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                                <span className={`text-xs px-2 py-0.5 rounded-full ${
                                    p.status === 'published' ? 'bg-green-100 text-green-700' :
                                    p.status === 'draft' ? 'bg-blue-100 text-blue-700' :
                                    'bg-gray-100 text-gray-700'
                                } dark:${
                                    p.status === 'published' ? 'bg-green-900 text-green-200' :
                                    p.status === 'draft' ? 'bg-blue-900 text-blue-200' :
                                    'bg-gray-700 text-gray-200'
                                }`}
                                >{p.status}</span>
                                <button onClick={(e) => { e.stopPropagation(); handleDuplicate(p.id); }} className="p-1 rounded-md hover:bg-gray-200 dark:hover:bg-slate-600 text-text-secondary hover:text-primary"><DocumentDuplicateIcon className="w-4 h-4" /></button>
                                <button onClick={(e) => { e.stopPropagation(); handleExport(p.id); }} className="p-1 rounded-md hover:bg-gray-200 dark:hover:bg-slate-600 text-text-secondary hover:text-primary"><ArrowDownTrayIcon className="w-4 h-4" /></button>
                                <button onClick={(e) => { e.stopPropagation(); handleDelete(p.id); }} className="p-1 rounded-md hover:bg-red-100 dark:hover:bg-red-800 text-text-secondary hover:text-red-500"><TrashIcon className="w-4 h-4" /></button>
                            </div>
                        </div>
                        <p className="text-xs text-text-secondary mt-1 line-clamp-1">{p.description || 'No description.'}</p>
                    </div>
                ))}
            </div>
            <div className="p-4 border-t border-border space-y-2 bg-gradient-to-t from-surface to-background sticky bottom-0 z-10">
                <button onClick={handleAddNew} className="btn-primary w-full py-2 text-sm flex items-center justify-center gap-2 rounded-md shadow-md hover:shadow-lg transition-shadow"><PlusIcon className="w-4 h-4" /> Create New</button>
                <div className="flex gap-2 text-sm">
                    <button onClick={() => fileInputRef.current?.click()} className="flex-1 py-2 bg-gray-100 dark:bg-slate-700 rounded-md flex items-center justify-center gap-2 hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors"><ArrowUpOnSquareIcon className="w-4 h-4" /> Import</button>
                    <button onClick={handleExportAll} className="flex-1 py-2 bg-gray-100 dark:bg-slate-700 rounded-md flex items-center justify-center gap-2 hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors"><ArrowDownTrayIcon className="w-4 h-4" /> Export All</button>
                    <input type="file" ref={fileInputRef} onChange={handleImport} accept=".json" className="hidden" multiple/>
                </div>
            </div>
        </aside>
    );
};

interface PersonalityEditorProps {
    activePersonality: SystemPrompt;
    handleUpdate: (field: string, value: any, nestedField?: string) => void;
    addNotification: (message: string, type: 'success' | 'error' | 'info') => void;
}

const PersonalityEditor: React.FC<PersonalityEditorProps> = ({ activePersonality, handleUpdate, addNotification }) => {
    const [promptPreview, setPromptPreview] = useState('');
    const [showPromptPreview, setShowPromptPreview] = useState(false);
    const [newTagInput, setNewTagInput] = useState('');

    useEffect(() => {
        // Debounce prompt preview update for better performance
        const timer = setTimeout(() => {
            if (activePersonality) {
                setPromptPreview(formatSystemPromptToString(activePersonality));
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [activePersonality]);

    const handleModelConfigUpdate = useCallback((field: string, value: any) => {
        handleUpdate('modelConfig', value, field);
    }, [handleUpdate]);

    const handleAddTag = () => {
        if (newTagInput.trim() && !activePersonality.tags.includes(newTagInput.trim())) {
            handleUpdate('tags', [...activePersonality.tags, newTagInput.trim()]);
            setNewTagInput('');
        }
    };

    const handleRemoveTag = (tagToRemove: string) => {
        handleUpdate('tags', activePersonality.tags.filter(tag => tag !== tagToRemove));
    };

    const isRuleValid = (rule: string) => rule.trim().length > 0;

    return (
        <div className="bg-background p-6 flex flex-col gap-5 overflow-y-auto custom-scrollbar">
            <h2 className="text-xl font-bold text-primary flex items-center gap-2">
                <PencilSquareIcon className="w-5 h-5" /> Editor
            </h2>

            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="input-label">Name</label>
                    <input type="text" value={activePersonality.name} onChange={e => handleUpdate('name', e.target.value)} className="input-field" placeholder="e.g., Creative Storyteller, Technical Assistant"/>
                </div>
                <div>
                    <label className="input-label">Description</label>
                    <input type="text" value={activePersonality.description} onChange={e => handleUpdate('description', e.target.value)} className="input-field" placeholder="Short description of this personality"/>
                </div>
            </div>

            <div>
                <label className="input-label">Persona <span className="text-xs text-text-tertiary">(How the AI should act)</span></label>
                <textarea value={activePersonality.persona} onChange={e => handleUpdate('persona', e.target.value)} className="textarea-field h-28" placeholder="e.g., You are a helpful assistant specialized in writing engaging stories."/>
            </div>

            <div>
                <label className="input-label flex justify-between items-center">
                    Rules <span className="text-xs text-text-tertiary">(One rule per line, specific instructions)</span>
                    <button onClick={() => handleUpdate('rules', [...activePersonality.rules, ''])} className="btn-secondary px-2 py-1 text-xs">+ Add Rule</button>
                </label>
                <div className="space-y-2 mt-1">
                    {activePersonality.rules.map((rule, i) => (
                        <div key={i} className="flex items-center gap-2">
                            <textarea
                                value={rule}
                                onChange={e => handleUpdate('rules', activePersonality.rules.map((r, idx) => idx === i ? e.target.value : r))}
                                className={`flex-grow textarea-field ${!isRuleValid(rule) ? 'border-red-500 focus:border-red-500' : ''}`}
                                placeholder={`Rule ${i + 1}`}
                                rows={2}
                            />
                            <button onClick={() => handleUpdate('rules', activePersonality.rules.filter((_, idx) => idx !== i))} className="text-red-500 hover:text-red-700 p-1"><TrashIcon className="w-5 h-5"/></button>
                        </div>
                    ))}
                    {activePersonality.rules.length === 0 && (
                        <p className="text-sm text-text-secondary italic">No rules defined. Consider adding some for clarity.</p>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="input-label">Output Format</label>
                    <select value={activePersonality.outputFormat} onChange={e => handleUpdate('outputFormat', e.target.value)} className="input-field">
                        <option value="markdown">Markdown</option>
                        <option value="json">JSON</option>
                        <option value="text">Plain Text</option>
                        <option value="xml">XML</option>
                        <option value="yaml">YAML</option>
                    </select>
                </div>
                <div>
                    <label className="input-label">Status</label>
                    <select value={activePersonality.status} onChange={e => handleUpdate('status', e.target.value)} className="input-field">
                        <option value="draft">Draft</option>
                        <option value="published">Published</option>
                        <option value="archived">Archived</option>
                    </select>
                </div>
            </div>

            <div>
                <label className="input-label">Tags</label>
                <div className="flex flex-wrap gap-2 mt-1">
                    {activePersonality.tags.map((tag, i) => (
                        <span key={i} className="flex items-center bg-primary/20 text-primary px-3 py-1 rounded-full text-xs font-medium">
                            {tag}
                            <button onClick={() => handleRemoveTag(tag)} className="ml-1 text-primary/70 hover:text-primary"><XMarkIcon className="w-3 h-3"/></button>
                        </span>
                    ))}
                    <input
                        type="text"
                        value={newTagInput}
                        onChange={e => setNewTagInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddTag(); } }}
                        className="input-field w-auto min-w-[100px] max-w-[150px] py-1 px-2 text-sm"
                        placeholder="Add tag..."
                    />
                    <button onClick={handleAddTag} className="btn-secondary text-sm px-2 py-1"><PlusIcon className="w-4 h-4"/></button>
                </div>
            </div>

            <div className="border-t border-border pt-4 mt-4">
                <h3 className="font-bold text-lg text-text-primary mb-3 flex items-center gap-2">
                    <CodeBracketSquareIcon className="w-5 h-5" /> Model Configuration
                </h3>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="input-label">Model Name</label>
                        <select value={activePersonality.modelConfig.modelName} onChange={e => handleModelConfigUpdate('modelName', e.target.value)} className="input-field">
                            <option value="gpt-4o">GPT-4o</option>
                            <option value="gpt-3.5-turbo">GPT-3.5 Turbo</option>
                            <option value="claude-3-opus">Claude 3 Opus</option>
                            <option value="claude-3-sonnet">Claude 3 Sonnet</option>
                            <option value="llama-3-8b-chat">Llama 3 8B Chat</option>
                            <option value="llama-3-70b-chat">Llama 3 70B Chat</option>
                        </select>
                    </div>
                    <div>
                        <label className="input-label">Temperature <span className="text-xs text-text-tertiary">(0.0-2.0, creativity)</span></label>
                        <input type="number" step="0.1" min="0" max="2" value={activePersonality.modelConfig.temperature} onChange={e => handleModelConfigUpdate('temperature', parseFloat(e.target.value))} className="input-field"/>
                    </div>
                    <div>
                        <label className="input-label">Top P <span className="text-xs text-text-tertiary">(0.0-1.0, diversity)</span></label>
                        <input type="number" step="0.05" min="0" max="1" value={activePersonality.modelConfig.topP} onChange={e => handleModelConfigUpdate('topP', parseFloat(e.target.value))} className="input-field"/>
                    </div>
                    <div>
                        <label className="input-label">Max Tokens <span className="text-xs text-text-tertiary">(Max output length)</span></label>
                        <input type="number" step="1" min="1" value={activePersonality.modelConfig.maxTokens} onChange={e => handleModelConfigUpdate('maxTokens', parseInt(e.target.value))} className="input-field"/>
                    </div>
                    <div>
                        <label className="input-label">Frequency Penalty <span className="text-xs text-text-tertiary">(-2.0-2.0)</span></label>
                        <input type="number" step="0.1" min="-2" max="2" value={activePersonality.modelConfig.frequencyPenalty} onChange={e => handleModelConfigUpdate('frequencyPenalty', parseFloat(e.target.value))} className="input-field"/>
                    </div>
                    <div>
                        <label className="input-label">Presence Penalty <span className="text-xs text-text-tertiary">(-2.0-2.0)</span></label>
                        <input type="number" step="0.1" min="-2" max="2" value={activePersonality.modelConfig.presencePenalty} onChange={e => handleModelConfigUpdate('presencePenalty', parseFloat(e.target.value))} className="input-field"/>
                    </div>
                </div>
                <div className="mt-4">
                    <label className="input-label">Stop Sequences <span className="text-xs text-text-tertiary">(Comma-separated words/phrases to stop generation)</span></label>
                    <input
                        type="text"
                        value={activePersonality.modelConfig.stopSequences.join(', ')}
                        onChange={e => handleModelConfigUpdate('stopSequences', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                        className="input-field"
                        placeholder="e.g., ###, <END>, STOP"
                    />
                </div>
            </div>

            <div className="border-t border-border pt-4 mt-4">
                <h3 className="font-bold text-lg text-text-primary mb-3 flex items-center justify-between">
                    Examples (Input/Output Pairs)
                    <button onClick={() => handleUpdate('exampleIO', [...activePersonality.exampleIO, {input: '', output: ''}])} className="btn-secondary px-2 py-1 text-sm">+ Add Example</button>
                </h3>
                {activePersonality.exampleIO.length === 0 && (
                    <p className="text-sm text-text-secondary italic mb-4">No examples defined. Add some to guide the AI's behavior.</p>
                )}
                <div className="space-y-4">
                    {activePersonality.exampleIO.map((ex, i) => (
                        <div key={i} className="p-3 border border-border rounded-md bg-surface shadow-sm">
                            <div className="flex justify-between items-center mb-2">
                                <span className="font-medium text-text-primary">Example {i + 1}</span>
                                <button onClick={() => handleUpdate('exampleIO', activePersonality.exampleIO.filter((_, idx) => idx !== i))} className="text-red-500 hover:text-red-700 p-1"><TrashIcon className="w-5 h-5"/></button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                    <label className="input-label text-xs">User Input</label>
                                    <textarea
                                        placeholder="User message for this example"
                                        value={ex.input}
                                        onChange={e => handleUpdate('exampleIO', activePersonality.exampleIO.map((item, idx) => idx === i ? {...item, input: e.target.value} : item))}
                                        className="textarea-field h-24"
                                    />
                                </div>
                                <div>
                                    <label className="input-label text-xs">Model Output</label>
                                    <textarea
                                        placeholder="Expected model response"
                                        value={ex.output}
                                        onChange={e => handleUpdate('exampleIO', activePersonality.exampleIO.map((item, idx) => idx === i ? {...item, output: e.target.value} : item))}
                                        className="textarea-field h-24"
                                    />
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="border-t border-border pt-4 mt-4 sticky bottom-0 bg-background pb-2">
                <h3 className="font-bold text-lg text-text-primary mb-3 flex items-center justify-between">
                    <ShareIcon className="w-5 h-5" /> Publishing & Versioning
                </h3>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="input-label">Version</label>
                        <input type="number" value={activePersonality.version} disabled className="input-field cursor-not-allowed bg-gray-100 dark:bg-slate-800"/>
                        <p className="text-xs text-text-tertiary mt-1">Automatically increments on significant changes (not yet implemented).</p>
                    </div>
                    <div>
                        <label className="input-label">Created By</label>
                        <input type="text" value={activePersonality.createdBy} disabled className="input-field cursor-not-allowed bg-gray-100 dark:bg-slate-800"/>
                        <p className="text-xs text-text-tertiary mt-1">User who created this personality.</p>
                    </div>
                    <div>
                        <label className="input-label">Created At</label>
                        <input type="text" value={new Date(activePersonality.createdAt).toLocaleString()} disabled className="input-field cursor-not-allowed bg-gray-100 dark:bg-slate-800"/>
                    </div>
                    <div>
                        <label className="input-label">Last Modified</label>
                        <input type="text" value={new Date(activePersonality.lastModified).toLocaleString()} disabled className="input-field cursor-not-allowed bg-gray-100 dark:bg-slate-800"/>
                    </div>
                </div>
                <div className="mt-4 flex items-center gap-2">
                    <input
                        type="checkbox"
                        id="privateToggle"
                        checked={activePersonality.private}
                        onChange={e => handleUpdate('private', e.target.checked)}
                        className="form-checkbox h-4 w-4 text-primary rounded focus:ring-primary border-gray-300 dark:border-gray-600"
                    />
                    <label htmlFor="privateToggle" className="input-label mb-0">Private Personality</label>
                    <span className="text-xs text-text-tertiary">(Only visible to you)</span>
                </div>
                <button
                    onClick={() => setShowPromptPreview(!showPromptPreview)}
                    className="btn-tertiary mt-4 w-full py-2 flex items-center justify-center gap-2"
                >
                    <CodeBracketSquareIcon className="w-4 h-4" /> {showPromptPreview ? 'Hide' : 'Show'} System Prompt Preview
                </button>
                {showPromptPreview && (
                    <div className="mt-4 p-3 bg-surface border border-border rounded-md text-sm whitespace-pre-wrap font-mono text-text-secondary">
                        {promptPreview}
                        <div className="text-right text-xs text-text-tertiary mt-2">
                            Estimated tokens: {estimateTokens(promptPreview)}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

interface PersonalityTestbedProps {
    activePersonality: SystemPrompt;
    addNotification: (message: string, type: 'success' | 'error' | 'info') => void;
}

const PersonalityTestbed: React.FC<PersonalityTestbedProps> = ({ activePersonality, addNotification }) => {
    const [testbedInput, setTestbedInput] = useState('');
    const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'model'; content: string; timestamp: number }[]>([]);
    const [isStreaming, setIsStreaming] = useState(false);
    const [overrideConfig, setOverrideConfig] = useState<PromptConfigOverrides>({});
    const chatContainerRef = useRef<HTMLDivElement>(null);

    const fullPromptString = useMemo(() => formatSystemPromptToString(activePersonality), [activePersonality]);
    const systemPromptTokens = useMemo(() => estimateTokens(fullPromptString), [fullPromptString]);

    const effectiveModelConfig = useMemo(() => ({
        ...activePersonality.modelConfig,
        ...overrideConfig,
    }), [activePersonality.modelConfig, overrideConfig]);

    useEffect(() => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    }, [chatHistory]);

    const handleTestbedSend = async () => {
        if (!testbedInput.trim() || isStreaming) return;

        const newUserMessage = { role: 'user' as const, content: testbedInput, timestamp: Date.now() };
        const newHistory = [...chatHistory, newUserMessage];
        setChatHistory(newHistory);
        setTestbedInput('');
        setIsStreaming(true);

        try {
            const stream = streamContent(testbedInput, fullPromptString, effectiveModelConfig.temperature, effectiveModelConfig.modelName);
            let fullResponse = '';
            setChatHistory(prev => [...prev, { role: 'model', content: '', timestamp: Date.now() }]);
            for await (const chunk of stream) {
                fullResponse += chunk;
                setChatHistory(prev => {
                    const last = prev[prev.length - 1];
                    if (last && last.role === 'model') {
                        return [...prev.slice(0, -1), { role: 'model', content: fullResponse, timestamp: last.timestamp }];
                    }
                    return prev; // Should not happen if initial model entry is added
                });
            }
        } catch (e) {
            const errorMsg = e instanceof Error ? e.message : 'An unknown error occurred during streaming.';
            setChatHistory(prev => [...prev, { role: 'model', content: `**Error:** ${errorMsg}`, timestamp: Date.now() }]);
            addNotification(`Testbed Error: ${errorMsg}`, 'error');
        } finally {
            setIsStreaming(false);
        }
    };

    const handleClearChat = () => {
        if (window.confirm('Are you sure you want to clear the chat history for this testbed?')) {
            setChatHistory([]);
            addNotification('Chat history cleared!', 'info');
        }
    };

    const handleSaveConversation = () => {
        if (chatHistory.length === 0) {
            addNotification('No conversation to save.', 'info');
            return;
        }
        const conversationData = {
            personalityName: activePersonality.name,
            personalityId: activePersonality.id,
            timestamp: Date.now(),
            modelConfigUsed: effectiveModelConfig,
            chatHistory: chatHistory.map(msg => ({
                ...msg,
                timestamp: new Date(msg.timestamp).toISOString(),
            }))
        };
        downloadJson(conversationData, `${activePersonality.name.replace(/\s+/g, '_')}_test_conversation_${Date.now()}.json`);
        addNotification('Conversation saved!', 'success');
    };

    return (
        <div className="bg-background p-6 flex flex-col shadow-md">
            <h2 className="text-xl font-bold text-primary mb-4 border-b border-border pb-3 flex items-center gap-2">
                <SparklesIcon className="w-5 h-5" /> Live Testbed: {activePersonality.name}
            </h2>

            <div className="mb-4 p-3 bg-surface border border-border rounded-md text-sm">
                <h3 className="font-semibold text-text-primary mb-2">Testbed Configuration Overrides</h3>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className="input-label text-xs">Model Name</label>
                        <select
                            value={overrideConfig.modelName || activePersonality.modelConfig.modelName}
                            onChange={e => setOverrideConfig(prev => ({ ...prev, modelName: e.target.value }))}
                            className="input-field text-sm p-1.5"
                        >
                            <option value="gpt-4o">GPT-4o</option>
                            <option value="gpt-3.5-turbo">GPT-3.5 Turbo</option>
                            <option value="claude-3-opus">Claude 3 Opus</option>
                            <option value="claude-3-sonnet">Claude 3 Sonnet</option>
                            <option value="llama-3-8b-chat">Llama 3 8B Chat</option>
                            <option value="llama-3-70b-chat">Llama 3 70B Chat</option>
                        </select>
                    </div>
                    <div>
                        <label className="input-label text-xs">Temperature</label>
                        <input
                            type="number" step="0.1" min="0" max="2"
                            value={overrideConfig.temperature ?? activePersonality.modelConfig.temperature}
                            onChange={e => setOverrideConfig(prev => ({ ...prev, temperature: parseFloat(e.target.value) }))}
                            className="input-field text-sm p-1.5"
                        />
                    </div>
                    <div>
                        <label className="input-label text-xs">Top P</label>
                        <input
                            type="number" step="0.05" min="0" max="1"
                            value={overrideConfig.topP ?? activePersonality.modelConfig.topP}
                            onChange={e => setOverrideConfig(prev => ({ ...prev, topP: parseFloat(e.target.value) }))}
                            className="input-field text-sm p-1.5"
                        />
                    </div>
                    <div>
                        <label className="input-label text-xs">Max Tokens</label>
                        <input
                            type="number" step="1" min="1"
                            value={overrideConfig.maxTokens ?? activePersonality.modelConfig.maxTokens}
                            onChange={e => setOverrideConfig(prev => ({ ...prev, maxTokens: parseInt(e.target.value) }))}
                            className="input-field text-sm p-1.5"
                        />
                    </div>
                </div>
                {Object.keys(overrideConfig).length > 0 && (
                    <button
                        onClick={() => setOverrideConfig({})}
                        className="btn-tertiary text-xs mt-3 px-2 py-1 flex items-center gap-1"
                    >
                        <XMarkIcon className="w-3 h-3"/> Clear Overrides
                    </button>
                )}
                <div className="mt-3 pt-2 border-t border-border-light text-text-tertiary text-xs flex justify-between">
                    <span>System Prompt Tokens: {systemPromptTokens}</span>
                    <span>Input Tokens: {estimateTokens(testbedInput)}</span>
                </div>
            </div>

            <div ref={chatContainerRef} className="flex-grow overflow-y-auto custom-scrollbar space-y-4 pr-3 pb-2 bg-gray-50 dark:bg-slate-800 rounded-md p-3 border border-border">
               {chatHistory.length === 0 && (
                   <div className="text-center text-text-secondary italic pt-4">Start a conversation to test your AI.</div>
               )}
               {chatHistory.map((msg, i) => (
                   <div key={i} className={`p-3 rounded-lg shadow-sm ${msg.role === 'user' ? 'bg-primary/10 self-end ml-auto max-w-[80%] text-right' : 'bg-surface self-start mr-auto max-w-[80%]'}`}>
                        <strong className={`capitalize ${msg.role === 'user' ? 'text-primary' : 'text-text-primary'}`}>
                            {msg.role} <span className="text-xs text-text-tertiary ml-2">{new Date(msg.timestamp).toLocaleTimeString()}</span>
                        </strong>
                        <MarkdownRenderer content={msg.content} className="text-sm mt-1" />
                   </div>
               ))}
               {isStreaming && <div className="flex justify-center p-4"><LoadingSpinner/></div>}
            </div>

            <div className="flex flex-col gap-2 mt-4 pt-3 border-t border-border sticky bottom-0 bg-background z-10">
                <textarea
                    value={testbedInput}
                    onChange={e => setTestbedInput(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleTestbedSend();
                        }
                    }}
                    className="textarea-field h-20 resize-none"
                    placeholder="Type your message here to test the AI..."
                    disabled={isStreaming}
                />
                <div className="flex gap-2">
                    <button onClick={handleTestbedSend} disabled={isStreaming || !testbedInput.trim()} className="btn-primary flex-grow px-4 py-2 text-md shadow-md">
                        {isStreaming ? 'Streaming...' : 'Send Message'}
                    </button>
                    <button onClick={handleClearChat} disabled={chatHistory.length === 0 || isStreaming} className="btn-tertiary px-4 py-2 text-sm">
                        Clear Chat
                    </button>
                    <button onClick={handleSaveConversation} disabled={chatHistory.length === 0} className="btn-secondary px-4 py-2 text-sm">
                        Save Chat
                    </button>
                </div>
            </div>
        </div>
    );
};


// --- Main AiPersonalityForge Component ---
export const AiPersonalityForge: React.FC = () => {
    const [personalities, setPersonalities] = useAiPersonalities<SystemPrompt[]>([]);
    const [activeId, setActiveId] = useState<string | null>(null);
    const { addNotification } = useNotification();
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!activeId && personalities.length > 0) {
            setActiveId(personalities[0].id);
        }
    }, [personalities, activeId]);

    const findPersonalityById = useCallback((id: string) => {
        return personalities.find(p => p.id === id);
    }, [personalities]);

    const handleUpdate = useCallback((field: string, value: any, nestedField?: string) => {
        if (!activeId) {
            addNotification('No active personality selected.', 'error');
            return;
        }
        setPersonalities(prevPersonalities => prevPersonalities.map(p => {
            if (p.id === activeId) {
                const updatedPersonality = { ...p, lastModified: Date.now() };
                if (nestedField) {
                    // Handle nested updates like modelConfig
                    if (typeof updatedPersonality[field] === 'object' && updatedPersonality[field] !== null) {
                        return {
                            ...updatedPersonality,
                            [field]: {
                                ...updatedPersonality[field],
                                [nestedField]: value,
                            },
                        };
                    } else {
                        console.warn(`Attempted nested update on non-object field: ${field}`);
                        return updatedPersonality;
                    }
                } else {
                    return { ...updatedPersonality, [field]: value };
                }
            }
            return p;
        }));
    }, [activeId, setPersonalities, addNotification]);

    const handleAddNew = () => {
        const newId = `pers-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const newPersonality: SystemPrompt = {
            ...defaultNewPrompt,
            id: newId,
            createdAt: Date.now(),
            lastModified: Date.now(),
        };
        setPersonalities(prev => [...prev, newPersonality]);
        setActiveId(newId);
        addNotification('New personality created!', 'success');
    };

    const handleDelete = (id: string) => {
        const personalityToDelete = findPersonalityById(id);
        if (!personalityToDelete) return;

        if (window.confirm(`Are you sure you want to delete "${personalityToDelete.name}"? This action cannot be undone.`)) {
            setPersonalities(prev => prev.filter(p => p.id !== id));
            if (activeId === id) {
                const remaining = personalities.filter(p => p.id !== id);
                setActiveId(remaining.length > 0 ? remaining[0].id : null);
            }
            addNotification(`Personality "${personalityToDelete.name}" deleted.`, 'info');
        }
    };

    const handleDuplicate = (id: string) => {
        const personalityToDuplicate = findPersonalityById(id);
        if (!personalityToDuplicate) {
            addNotification('Personality not found for duplication.', 'error');
            return;
        }
        const newId = `pers-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const duplicatedPersonality: SystemPrompt = {
            ...personalityToDuplicate,
            id: newId,
            name: `${personalityToDuplicate.name} (Copy)`,
            version: 1,
            status: 'draft',
            createdAt: Date.now(),
            lastModified: Date.now(),
        };
        setPersonalities(prev => [...prev, duplicatedPersonality]);
        setActiveId(newId);
        addNotification(`Personality "${personalityToDuplicate.name}" duplicated.`, 'success');
    };

    const handleExport = (id: string) => {
        const personalityToExport = findPersonalityById(id);
        if (!personalityToExport) {
            addNotification('Personality not found for export.', 'error');
            return;
        }
        downloadJson(personalityToExport, `${personalityToExport.name.replace(/\s+/g, '_')}_${personalityToExport.id.substring(5,10)}.json`);
        addNotification(`Personality "${personalityToExport.name}" exported!`, 'success');
    };

    const handleExportAll = () => {
        if (personalities.length === 0) {
            addNotification('No personalities to export.', 'info');
            return;
        }
        downloadJson(personalities, `all_ai_personalities_${Date.now()}.json`);
        addNotification('All personalities exported!', 'success');
    };

    const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        let importedCount = 0;
        let errorCount = 0;

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            try {
                const data = await uploadJson(file);
                let imported: SystemPrompt | SystemPrompt[];

                if (Array.isArray(data)) {
                    // Handle batch import
                    imported = data as SystemPrompt[];
                } else {
                    // Handle single import
                    imported = [data as SystemPrompt];
                }

                imported.forEach(p => {
                    // Ensure it has an ID, and if not, generate one
                    const validatedPrompt = { ...p };
                    if (!validatedPrompt.id) {
                        validatedPrompt.id = `pers-imported-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
                    }
                    if (!validatedPrompt.createdAt) validatedPrompt.createdAt = Date.now();
                    if (!validatedPrompt.lastModified) validatedPrompt.lastModified = Date.now();
                    if (!validatedPrompt.createdBy) validatedPrompt.createdBy = 'imported_user';
                    if (typeof validatedPrompt.private === 'undefined') validatedPrompt.private = true; // Default for imported

                    // Fill in missing default fields for older formats
                    const mergedPrompt: SystemPrompt = { ...defaultNewPrompt, ...validatedPrompt, id: validatedPrompt.id, createdAt: validatedPrompt.createdAt, lastModified: validatedPrompt.lastModified };
                    
                    if (validateSystemPrompt(mergedPrompt)) {
                        setPersonalities(prev => {
                            // Replace if ID exists, otherwise add
                            const existingIndex = prev.findIndex(ep => ep.id === mergedPrompt.id);
                            if (existingIndex > -1) {
                                // Potentially merge or just replace, replacing for now
                                return prev.map((ep, idx) => idx === existingIndex ? mergedPrompt : ep);
                            } else {
                                return [...prev, mergedPrompt];
                            }
                        });
                        setActiveId(mergedPrompt.id); // Set active to the last imported one in batch
                        importedCount++;
                    } else {
                        console.error('Invalid personality format:', mergedPrompt);
                        addNotification(`Failed to validate imported personality from ${file.name}.`, 'error');
                        errorCount++;
                    }
                });

            } catch (error) {
                console.error('Error importing file:', file.name, error);
                addNotification(`Failed to process ${file.name}: ${error instanceof Error ? error.message : String(error)}`, 'error');
                errorCount++;
            }
        }
        if (importedCount > 0) {
            addNotification(`${importedCount} personality(ies) imported successfully!`, 'success');
        }
        if (errorCount > 0) {
            addNotification(`${errorCount} file(s) had errors during import.`, 'error');
        }
        if (fileInputRef.current) {
            fileInputRef.current.value = ''; // Clear file input
        }
    };


    const activePersonality = useMemo(() => findPersonalityById(activeId), [activeId, findPersonalityById]);

    return (
        <div className="h-full flex text-text-primary bg-background-alt">
            <PersonalitySidebar
                personalities={personalities}
                activeId={activeId}
                setActiveId={setActiveId}
                handleAddNew={handleAddNew}
                handleDelete={handleDelete}
                handleDuplicate={handleDuplicate}
                handleExport={handleExport}
                handleExportAll={handleExportAll}
                handleImport={handleImport}
                fileInputRef={fileInputRef}
            />

            {activePersonality ? (
                <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-px bg-border overflow-hidden">
                    <PersonalityEditor
                        activePersonality={activePersonality}
                        handleUpdate={handleUpdate}
                        addNotification={addNotification}
                    />
                    <PersonalityTestbed
                        activePersonality={activePersonality}
                        addNotification={addNotification}
                    />
                </div>
            ) : (
                <div className="flex-1 flex items-center justify-center text-text-secondary text-lg bg-background">
                    <div className="flex flex-col items-center gap-4 p-8 bg-surface rounded-lg shadow-xl border border-border">
                        <SparklesIcon className="w-16 h-16 text-primary" />
                        <p className="text-xl font-semibold">Welcome to the AI Personality Forge</p>
                        <p className="text-md text-center max-w-md">
                            Select an existing personality from the sidebar or click "Create New" to craft a custom AI persona.
                        </p>
                        <button onClick={handleAddNew} className="btn-primary py-3 px-6 text-md flex items-center gap-2 mt-4">
                            <PlusIcon className="w-5 h-5" /> Start Crafting
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};