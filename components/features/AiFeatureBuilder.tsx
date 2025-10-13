import React, { useState, useCallback, useEffect, useRef } from 'react';
import type { GeneratedFile } from '../../types.ts';
import { generateFeature, generateFullStackFeature, generateUnitTestsStream, generateCommitMessageStream, generateDockerfile } from '../../services/aiService.ts';
import { saveFile, getAllFiles, clearAllFiles } from '../../services/dbService.ts';
import { useNotification } from '../../contexts/NotificationContext.tsx';
import { CpuChipIcon, DocumentTextIcon, BeakerIcon, GitBranchIcon, CloudIcon, SettingsIcon, HistoryIcon, FolderIcon, FileIcon, ChevronDownIcon, ChevronRightIcon, InfoIcon, XIcon } from '../icons.tsx';
import { LoadingSpinner, MarkdownRenderer } from '../shared/index.tsx';

type SupplementalTab = 'TESTS' | 'COMMIT' | 'DEPLOYMENT'; // CODE is handled by GeneratedFile itself
type OutputTab = GeneratedFile | SupplementalTab;

type BackendType = 'none' | 'nodejs-express' | 'python-flask' | 'go-gin' | 'firebase-functions' | 'aws-lambda' | 'azure-functions';
type DatabaseType = 'none' | 'firestore' | 'mongodb' | 'postgresql' | 'mysql' | 'dynamodb';
type AuthProviderType = 'none' | 'firebase-auth' | 'jwt' | 'oauth2-google' | 'oauth2-github' | 'custom-api-key';
type DeploymentTarget = 'none' | 'vercel' | 'netlify' | 'aws-amplify' | 'gcp-cloud-run' | 'docker-compose' | 'kubernetes';
type AiModel = 'gpt-4o' | 'gpt-4-turbo' | 'claude-3-opus' | 'claude-3-sonnet' | 'llama3-70b-8192' | 'gemini-1.5-pro' | 'mixtral-8x7b-32768';

interface CodeGenerationSettings {
    model: AiModel;
    temperature: number;
    maxTokens: number;
    customInstructions: string;
    includeContextFiles: boolean;
    backendType: BackendType;
    databaseType: DatabaseType;
    authProvider: AuthProviderType;
    deploymentTarget: DeploymentTarget;
    additionalBackendPackages: string;
    additionalFrontendPackages: string;
    frontendFramework: string;
    frontendStyling: string;
    customComponentNames: string;
    enableAdvancedTesting: boolean;
    enableSecurityScanning: boolean;
    enablePerformanceOptimization: boolean;
    useStrictTypeScript: boolean;
    generateApiDocumentation: boolean;
}

interface GenerationEntry {
    id: string;
    timestamp: Date;
    prompt: string;
    settings: CodeGenerationSettings;
    files: GeneratedFile[];
    unitTests: string;
    commitMessage: string;
    dockerfile: string;
    status: 'success' | 'failed' | 'generating' | 'cancelled';
    error?: string;
    durationMs?: number;
}

interface FileTreeNode {
    name: string;
    path: string;
    isDirectory: boolean;
    children?: FileTreeNode[];
    file?: GeneratedFile;
    isExpanded?: boolean;
}

const defaultAiSettings: CodeGenerationSettings = {
    model: 'gpt-4o',
    temperature: 0.7,
    maxTokens: 4096,
    customInstructions: '',
    includeContextFiles: false,
    backendType: 'none',
    databaseType: 'none',
    authProvider: 'none',
    deploymentTarget: 'docker-compose',
    additionalBackendPackages: '',
    additionalFrontendPackages: '',
    frontendFramework: 'React',
    frontendStyling: 'Tailwind CSS',
    customComponentNames: '',
    enableAdvancedTesting: false,
    enableSecurityScanning: false,
    enablePerformanceOptimization: false,
    useStrictTypeScript: true,
    generateApiDocumentation: false,
};

export const AiFeatureBuilder: React.FC = () => {
    const [prompt, setPrompt] = useState<string>('A simple "Hello World" React component with a button that shows an alert.');
    const [generatedFiles, setGeneratedFiles] = useState<GeneratedFile[]>([]);
    const [unitTests, setUnitTests] = useState<string>('');
    const [commitMessage, setCommitMessage] = useState<string>('');
    const [dockerfile, setDockerfile] = useState<string>('');

    const [activeTab, setActiveTab] = useState<OutputTab>('CODE');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string>('');
    const notification = useNotification();
    const abortControllerRef = useRef<AbortController | null>(null);

    // New AI Generation Settings
    const [aiSettings, setAiSettings] = useState<CodeGenerationSettings>(() => {
        try {
            const storedSettings = localStorage.getItem('aiFeatureBuilderSettings');
            return storedSettings ? JSON.parse(storedSettings) : defaultAiSettings;
        } catch (e) {
            console.error("Failed to load settings from localStorage", e);
            return defaultAiSettings;
        }
    });

    // History
    const [generationHistory, setGenerationHistory] = useState<GenerationEntry[]>(() => {
        try {
            const storedHistory = localStorage.getItem('aiFeatureBuilderHistory');
            return storedHistory ? JSON.parse(storedHistory).map((entry: GenerationEntry) => ({
                ...entry,
                timestamp: new Date(entry.timestamp)
            })) : [];
        } catch (e) {
            console.error("Failed to load history from localStorage", e);
            return [];
        }
    });
    const [activeHistoryEntryId, setActiveHistoryEntryId] = useState<string | null>(null);
    const activeHistoryEntry = generationHistory.find(entry => entry.id === activeHistoryEntryId);

    // UI State
    const [showSettingsPanel, setShowSettingsPanel] = useState<boolean>(true);
    const [activeSettingsTab, setActiveSettingsTab] = useState<'ai' | 'backend' | 'frontend' | 'deployment' | 'advanced'>('ai');
    const [showLeftPanel, setShowLeftPanel] = useState<boolean>(true);
    const [activeLeftPanelTab, setActiveLeftPanelTab] = useState<'files' | 'history'>('files');
    const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());

    const handleSettingChange = useCallback((key: keyof CodeGenerationSettings, value: any) => {
        setAiSettings(prevSettings => ({ ...prevSettings, [key]: value }));
    }, []);

    useEffect(() => {
        localStorage.setItem('aiFeatureBuilderSettings', JSON.stringify(aiSettings));
    }, [aiSettings]);

    useEffect(() => {
        localStorage.setItem('aiFeatureBuilderHistory', JSON.stringify(generationHistory));
    }, [generationHistory]);

    useEffect(() => {
        const loadFiles = async () => {
            const files = await getAllFiles();
            setGeneratedFiles(files);
            if (files.length > 0) setActiveTab(files[0]);
        };
        loadFiles();
    }, []);

    const toggleFolder = useCallback((folderPath: string) => {
        setExpandedFolders(prev => {
            const newSet = new Set(prev);
            if (newSet.has(folderPath)) {
                newSet.delete(folderPath);
            } else {
                newSet.add(folderPath);
            }
            return newSet;
        });
    }, []);

    const buildFileTree = useCallback((files: GeneratedFile[]): FileTreeNode[] => {
        const root: FileTreeNode = { name: '/', path: '/', isDirectory: true, children: [], isExpanded: true };

        files.forEach(file => {
            const parts = file.filePath.split('/').filter(p => p !== '');
            let currentLevel = root;
            let currentPath = '/';

            parts.forEach((part, index) => {
                const isFile = index === parts.length - 1;
                const nodePath = currentPath + part + (isFile ? '' : '/');
                let existingNode = currentLevel.children?.find(child => child.name === part);

                if (!existingNode) {
                    existingNode = {
                        name: part,
                        path: nodePath,
                        isDirectory: !isFile,
                        children: isFile ? undefined : [],
                        isExpanded: expandedFolders.has(nodePath)
                    };
                    currentLevel.children?.push(existingNode);
                    currentLevel.children?.sort((a, b) => {
                        if (a.isDirectory === b.isDirectory) return a.name.localeCompare(b.name);
                        return a.isDirectory ? -1 : 1;
                    });
                }
                if (!isFile) {
                    currentLevel = existingNode;
                    currentPath = nodePath;
                } else {
                    existingNode.file = file;
                }
            });
        });
        return root.children || [];
    }, [expandedFolders]);

    const handleGenerate = useCallback(async () => {
        if (!prompt.trim()) {
            setError('Please enter a feature description.');
            notification.error('Prompt is empty.');
            return;
        }
        setIsLoading(true);
        setError('');
        notification.info('Generating feature...');
        await clearAllFiles();
        setGeneratedFiles([]);
        setUnitTests('');
        setCommitMessage('');
        setDockerfile('');
        setActiveTab('CODE');
        setActiveHistoryEntryId(null);

        const newEntry: GenerationEntry = {
            id: crypto.randomUUID(),
            timestamp: new Date(),
            prompt,
            settings: aiSettings,
            files: [],
            unitTests: '',
            commitMessage: '',
            dockerfile: '',
            status: 'generating',
        };
        setGenerationHistory(prev => [newEntry, ...prev]);
        setActiveHistoryEntryId(newEntry.id);
        const startTime = performance.now();

        abortControllerRef.current = new AbortController();
        const signal = abortControllerRef.current.signal;

        try {
            const useBackend = aiSettings.backendType !== 'none';
            const serviceArgs = [prompt, aiSettings.frontendFramework, aiSettings.frontendStyling, signal];
            const resultFiles = useBackend
                ? await generateFullStackFeature(...serviceArgs as [string, string, string, AbortSignal])
                : await generateFeature(...serviceArgs as [string, string, string, AbortSignal]);
            
            if (signal.aborted) {
                notification.warn('Generation cancelled.');
                setGenerationHistory(prev => prev.map(e => e.id === newEntry.id ? { ...e, status: 'cancelled' } : e));
                return;
            }

            for (const file of resultFiles) { await saveFile(file); }
            setGeneratedFiles(resultFiles);

            if (resultFiles.length > 0) {
                const componentFile = resultFiles.find(f => f.filePath.endsWith('.tsx') || f.filePath.endsWith('.jsx'));
                setActiveTab(componentFile || resultFiles[0]);

                notification.info('Generating unit tests...');
                const testStream = generateUnitTestsStream(componentFile?.content || resultFiles[0].content, signal);
                const diffContext = resultFiles.map(f => `File: ${f.filePath}\n\n${f.content}`).join('\n---\n');
                notification.info('Generating commit message...');
                const commitStream = generateCommitMessageStream(diffContext, signal);
                
                let tests = '';
                for await (const chunk of testStream) {
                    if (signal.aborted) throw new Error('Generation cancelled');
                    tests += chunk;
                    setUnitTests(tests);
                }

                let commit = '';
                for await (const chunk of commitStream) {
                    if (signal.aborted) throw new Error('Generation cancelled');
                    commit += chunk;
                    setCommitMessage(commit);
                }
                
                let docker = '';
                if (!useBackend && aiSettings.deploymentTarget === 'docker-compose') {
                    notification.info('Generating Dockerfile...');
                    const dockerfileStream = generateDockerfile(aiSettings.frontendFramework, signal);
                    for await (const chunk of dockerfileStream) {
                        if (signal.aborted) throw new Error('Generation cancelled');
                        docker += chunk;
                        setDockerfile(docker);
                    }
                }
                notification.success('Feature generation complete!');
                setGenerationHistory(prev => prev.map(e => e.id === newEntry.id ? {
                    ...e,
                    files: resultFiles,
                    unitTests: tests,
                    commitMessage: commit,
                    dockerfile: docker,
                    status: 'success',
                    durationMs: performance.now() - startTime
                } : e));
            } else {
                notification.warn('No files generated.');
                setGenerationHistory(prev => prev.map(e => e.id === newEntry.id ? { ...e, status: 'failed', error: 'No files generated.' } : e));
            }
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to generate feature.';
            setError(message);
            notification.error(message);
            setGenerationHistory(prev => prev.map(e => e.id === newEntry.id ? { ...e, status: 'failed', error: message, durationMs: performance.now() - startTime } : e));
        } finally {
            setIsLoading(false);
            abortControllerRef.current = null;
        }
    }, [prompt, aiSettings, notification, expandedFolders]);

    const handleCancelGeneration = useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            setIsLoading(false);
            notification.warn('Generation process is being cancelled.');
            setError('Generation cancelled by user.');
            setGenerationHistory(prev => prev.map(e => e.id === activeHistoryEntryId ? { ...e, status: 'cancelled' } : e));
        }
    }, [activeHistoryEntryId, notification]);

    const loadHistoryEntry = useCallback((entry: GenerationEntry) => {
        setActiveHistoryEntryId(entry.id);
        setGeneratedFiles(entry.files);
        setUnitTests(entry.unitTests);
        setCommitMessage(entry.commitMessage);
        setDockerfile(entry.dockerfile);
        setPrompt(entry.prompt);
        setAiSettings(entry.settings);
        if (entry.files.length > 0) setActiveTab(entry.files[0]);
        else setActiveTab('CODE');
        setShowLeftPanel(true);
        setActiveLeftPanelTab('files');
        notification.info(`Loaded generation history for prompt: "${entry.prompt.substring(0, 50)}..."`);
    }, [notification]);

    const renderFileTree = useCallback((nodes: FileTreeNode[]) => (
        <ul className="pl-4">
            {nodes.map(node => (
                <li key={node.path} className="py-0.5">
                    {node.isDirectory ? (
                        <div className="flex items-center cursor-pointer text-text-secondary hover:text-text-primary" onClick={() => toggleFolder(node.path)}>
                            {expandedFolders.has(node.path) ? <ChevronDownIcon className="w-4 h-4 mr-1" /> : <ChevronRightIcon className="w-4 h-4 mr-1" />}
                            <FolderIcon className="w-4 h-4 mr-1 text-accent" />
                            <span className="text-sm">{node.name}</span>
                        </div>
                    ) : (
                        <button onClick={() => setActiveTab(node.file!)} className={`flex items-center w-full text-left gap-2 px-2 py-1 rounded-md text-sm ${activeTab === node.file ? 'bg-primary text-primary-foreground' : 'text-text-secondary hover:bg-gray-700 hover:text-text-primary'}`}>
                            <FileIcon className="w-4 h-4" />
                            <span className="flex-grow truncate">{node.name}</span>
                        </button>
                    )}
                    {node.isDirectory && expandedFolders.has(node.path) && node.children && renderFileTree(node.children)}
                </li>
            ))}
        </ul>
    ), [activeTab, expandedFolders, toggleFolder]);

    const renderContent = () => {
        if (typeof activeTab === 'string') {
            switch (activeTab) {
                case 'TESTS': return <MarkdownRenderer content={unitTests || 'No unit tests generated yet.'} />;
                case 'COMMIT': return <pre className="w-full h-full p-4 whitespace-pre-wrap font-sans text-sm">{commitMessage || 'No commit message generated yet.'}</pre>;
                case 'DEPLOYMENT': return <MarkdownRenderer content={dockerfile || 'No Dockerfile generated yet.'} />;
                default: return <div className="p-4 text-text-secondary">Select a file or a supplemental output tab to view its content.</div>;
            }
        }
        return <MarkdownRenderer content={'```' + (activeTab.filePath.split('.').pop() || 'txt') + '\n' + activeTab.content + '\n```'} />;
    }

    const renderAiSettingsTab = () => (
        <div className="space-y-4">
            <div>
                <label className="block text-sm font-medium mb-1">AI Model</label>
                <select value={aiSettings.model} onChange={e => handleSettingChange('model', e.target.value as AiModel)} className="w-full p-2 bg-background border border-border rounded-md text-sm">
                    {['gpt-4o', 'gpt-4-turbo', 'claude-3-opus', 'claude-3-sonnet', 'llama3-70b-8192', 'gemini-1.5-pro', 'mixtral-8x7b-32768'].map(m => (
                        <option key={m} value={m}>{m}</option>
                    ))}
                </select>
            </div>
            <div>
                <label className="block text-sm font-medium mb-1">Temperature ({aiSettings.temperature.toFixed(1)})</label>
                <input type="range" min="0" max="1" step="0.1" value={aiSettings.temperature} onChange={e => handleSettingChange('temperature', parseFloat(e.target.value))} className="w-full h-2 bg-gray-600 rounded-lg appearance-none cursor-pointer" />
                <p className="text-xs text-text-secondary mt-1">Controls creativity. Higher values mean more random output.</p>
            </div>
            <div>
                <label className="block text-sm font-medium mb-1">Max Tokens ({aiSettings.maxTokens})</label>
                <input type="range" min="512" max="8192" step="512" value={aiSettings.maxTokens} onChange={e => handleSettingChange('maxTokens', parseInt(e.target.value))} className="w-full h-2 bg-gray-600 rounded-lg appearance-none cursor-pointer" />
                <p className="text-xs text-text-secondary mt-1">Maximum length of the generated response.</p>
            </div>
            <div>
                <label className="block text-sm font-medium mb-1">Custom Instructions (System Prompt)</label>
                <textarea value={aiSettings.customInstructions} onChange={e => handleSettingChange('customInstructions', e.target.value)} placeholder="e.g., You are an expert React developer specializing in clean code and TDD." className="w-full p-2 bg-background border border-border rounded-md resize-none text-sm h-24"></textarea>
                <p className="text-xs text-text-secondary mt-1">Inject specific instructions for the AI model.</p>
            </div>
            <div className="flex items-center gap-2">
                <input type="checkbox" checked={aiSettings.includeContextFiles} onChange={e => handleSettingChange('includeContextFiles', e.target.checked)} id="includeContextFiles" className="form-checkbox h-4 w-4 text-primary rounded" />
                <label htmlFor="includeContextFiles" className="text-sm">Include existing files as context (coming soon)</label>
                <InfoIcon className="w-4 h-4 text-text-secondary cursor-help" title="This feature will allow uploading current project files for the AI to understand the existing codebase." />
            </div>
        </div>
    );

    const renderBackendSettingsTab = () => (
        <div className="space-y-4">
            <div>
                <label className="block text-sm font-medium mb-1">Backend Type</label>
                <select value={aiSettings.backendType} onChange={e => handleSettingChange('backendType', e.target.value as BackendType)} className="w-full p-2 bg-background border border-border rounded-md text-sm">
                    <option value="none">No Backend</option>
                    <option value="nodejs-express">Node.js (Express)</option>
                    <option value="python-flask">Python (Flask)</option>
                    <option value="go-gin">Go (Gin)</option>
                    <option value="firebase-functions">Firebase Cloud Functions</option>
                    <option value="aws-lambda">AWS Lambda</option>
                    <option value="azure-functions">Azure Functions</option>
                </select>
                <p className="text-xs text-text-secondary mt-1">Select a backend framework if your feature requires server-side logic.</p>
            </div>
            {aiSettings.backendType !== 'none' && (
                <>
                    <div>
                        <label className="block text-sm font-medium mb-1">Database Type</label>
                        <select value={aiSettings.databaseType} onChange={e => handleSettingChange('databaseType', e.target.value as DatabaseType)} className="w-full p-2 bg-background border border-border rounded-md text-sm">
                            <option value="none">No Database</option>
                            <option value="firestore">Firestore (NoSQL)</option>
                            <option value="mongodb">MongoDB (NoSQL)</option>
                            <option value="postgresql">PostgreSQL (SQL)</option>
                            <option value="mysql">MySQL (SQL)</option>
                            <option value="dynamodb">DynamoDB (NoSQL)</option>
                        </select>
                        <p className="text-xs text-text-secondary mt-1">Choose a database for your backend.</p>
                    </div>
                    <div>
                        <label className="block text-sm font-medium mb-1">Authentication Provider</label>
                        <select value={aiSettings.authProvider} onChange={e => handleSettingChange('authProvider', e.target.value as AuthProviderType)} className="w-full p-2 bg-background border border-border rounded-md text-sm">
                            <option value="none">No Auth</option>
                            <option value="firebase-auth">Firebase Authentication</option>
                            <option value="jwt">JWT (Token-based)</option>
                            <option value="oauth2-google">OAuth2 (Google)</option>
                            <option value="oauth2-github">OAuth2 (GitHub)</option>
                            <option value="custom-api-key">Custom API Key</option>
                        </select>
                        <p className="text-xs text-text-secondary mt-1">Implement user authentication.</p>
                    </div>
                    <div>
                        <label className="block text-sm font-medium mb-1">Additional Backend Packages</label>
                        <input type="text" value={aiSettings.additionalBackendPackages} onChange={e => handleSettingChange('additionalBackendPackages', e.target.value)} placeholder="e.g., 'bcrypt, nodemailer'" className="w-full p-2 bg-background border border-border rounded-md text-sm" />
                        <p className="text-xs text-text-secondary mt-1">Comma-separated list of npm/pip/go modules to include.</p>
                    </div>
                </>
            )}
        </div>
    );

    const renderFrontendSettingsTab = () => (
        <div className="space-y-4">
            <div>
                <label className="block text-sm font-medium mb-1">Frontend Framework</label>
                <select value={aiSettings.frontendFramework} onChange={e => handleSettingChange('frontendFramework', e.target.value)} className="w-full p-2 bg-background border border-border rounded-md text-sm">
                    <option value="React">React</option>
                    <option value="Vue">Vue</option>
                    <option value="Angular">Angular</option>
                    <option value="Svelte">Svelte</option>
                    <option value="Next.js">Next.js</option>
                </select>
                <p className="text-xs text-text-secondary mt-1">Select the main frontend framework.</p>
            </div>
            <div>
                <label className="block text-sm font-medium mb-1">Frontend Styling</label>
                <select value={aiSettings.frontendStyling} onChange={e => handleSettingChange('frontendStyling', e.target.value)} className="w-full p-2 bg-background border border-border rounded-md text-sm">
                    <option value="Tailwind CSS">Tailwind CSS</option>
                    <option value="Styled Components">Styled Components</option>
                    <option value="CSS Modules">CSS Modules</option>
                    <option value="Emotion">Emotion</option>
                    <option value="Material-UI">Material-UI</option>
                    <option value="Bootstrap">Bootstrap</option>
                </select>
                <p className="text-xs text-text-secondary mt-1">Choose your preferred styling approach.</p>
            </div>
            <div>
                <label className="block text-sm font-medium mb-1">Custom Component Names</label>
                <input type="text" value={aiSettings.customComponentNames} onChange={e => handleSettingChange('customComponentNames', e.target.value)} placeholder="e.g., 'MyButton, UserCardComponent'" className="w-full p-2 bg-background border border-border rounded-md text-sm" />
                <p className="text-xs text-text-secondary mt-1">Provide specific names for key components (comma-separated).</p>
            </div>
            <div>
                <label className="block text-sm font-medium mb-1">Additional Frontend Packages</label>
                <input type="text" value={aiSettings.additionalFrontendPackages} onChange={e => handleSettingChange('additionalFrontendPackages', e.target.value)} placeholder="e.g., 'react-router-dom, axios'" className="w-full p-2 bg-background border border-border rounded-md text-sm" />
                <p className="text-xs text-text-secondary mt-1">Comma-separated list of npm packages to include.</p>
            </div>
        </div>
    );

    const renderDeploymentSettingsTab = () => (
        <div className="space-y-4">
            <div>
                <label className="block text-sm font-medium mb-1">Deployment Target</label>
                <select value={aiSettings.deploymentTarget} onChange={e => handleSettingChange('deploymentTarget', e.target.value as DeploymentTarget)} className="w-full p-2 bg-background border border-border rounded-md text-sm">
                    <option value="none">No Specific Target</option>
                    <option value="docker-compose">Docker Compose</option>
                    <option value="kubernetes">Kubernetes (YAML)</option>
                    <option value="vercel">Vercel (Frontend only)</option>
                    <option value="netlify">Netlify (Frontend only)</option>
                    <option value="aws-amplify">AWS Amplify</option>
                    <option value="gcp-cloud-run">GCP Cloud Run</option>
                </select>
                <p className="text-xs text-text-secondary mt-1">Choose a target for deployment configurations.</p>
            </div>
        </div>
    );

    const renderAdvancedSettingsTab = () => (
        <div className="space-y-4">
            <div className="flex items-center gap-2">
                <input type="checkbox" checked={aiSettings.enableAdvancedTesting} onChange={e => handleSettingChange('enableAdvancedTesting', e.target.checked)} id="enableAdvancedTesting" className="form-checkbox h-4 w-4 text-primary rounded" />
                <label htmlFor="enableAdvancedTesting" className="text-sm">Generate Advanced Unit/Integration Tests</label>
                <InfoIcon className="w-4 h-4 text-text-secondary cursor-help" title="Generate more comprehensive test suites including integration and end-to-end test suggestions." />
            </div>
            <div className="flex items-center gap-2">
                <input type="checkbox" checked={aiSettings.enableSecurityScanning} onChange={e => handleSettingChange('enableSecurityScanning', e.target.checked)} id="enableSecurityScanning" className="form-checkbox h-4 w-4 text-primary rounded" />
                <label htmlFor="enableSecurityScanning" className="text-sm">Include Security Best Practices</label>
                <InfoIcon className="w-4 h-4 text-text-secondary cursor-help" title="Ensure generated code follows common security best practices (e.g., input validation, secure headers)." />
            </div>
            <div className="flex items-center gap-2">
                <input type="checkbox" checked={aiSettings.enablePerformanceOptimization} onChange={e => handleSettingChange('enablePerformanceOptimization', e.target.checked)} id="enablePerformanceOptimization" className="form-checkbox h-4 w-4 text-primary rounded" />
                <label htmlFor="enablePerformanceOptimization" className="text-sm">Optimize for Performance</label>
                <InfoIcon className="w-4 h-4 text-text-secondary cursor-help" title="Prioritize performance optimization in generated code (e.g., lazy loading, memoization)." />
            </div>
            <div className="flex items-center gap-2">
                <input type="checkbox" checked={aiSettings.useStrictTypeScript} onChange={e => handleSettingChange('useStrictTypeScript', e.target.checked)} id="useStrictTypeScript" className="form-checkbox h-4 w-4 text-primary rounded" />
                <label htmlFor="useStrictTypeScript" className="text-sm">Use Strict TypeScript</label>
                <InfoIcon className="w-4 h-4 text-text-secondary cursor-help" title="Enforce stricter TypeScript types and patterns." />
            </div>
            <div className="flex items-center gap-2">
                <input type="checkbox" checked={aiSettings.generateApiDocumentation} onChange={e => handleSettingChange('generateApiDocumentation', e.target.checked)} id="generateApiDocumentation" className="form-checkbox h-4 w-4 text-primary rounded" />
                <label htmlFor="generateApiDocumentation" className="text-sm">Generate API Documentation</label>
                <InfoIcon className="w-4 h-4 text-text-secondary cursor-help" title="If backend is selected, generate OpenAPI/Swagger documentation for the API endpoints." />
            </div>
        </div>
    );

    const getStatusClass = (status: GenerationEntry['status']) => {
        switch (status) {
            case 'success': return 'text-green-500';
            case 'failed': return 'text-red-500';
            case 'generating': return 'text-blue-500';
            case 'cancelled': return 'text-yellow-500';
            default: return 'text-text-secondary';
        }
    };

    const getStatusIcon = (status: GenerationEntry['status']) => {
        switch (status) {
            case 'success': return '✓';
            case 'failed': return '✕';
            case 'generating': return <LoadingSpinner size="sm" />;
            case 'cancelled': return '!';
            default: return '?';
        }
    };

    const treeData = buildFileTree(generatedFiles);

    return (
        <div className="h-full flex flex-col text-text-primary bg-surface overflow-hidden">
            <header className="p-4 border-b border-border flex-shrink-0 flex items-center justify-between">
                <h1 className="text-xl font-bold flex items-center">
                    <CpuChipIcon /><span className="ml-3">AI Feature Builder</span>
                </h1>
                <button onClick={() => setShowLeftPanel(!showLeftPanel)} className="p-2 rounded-md hover:bg-gray-700 text-text-secondary">
                    {showLeftPanel ? <XIcon className="w-5 h-5" /> : <HistoryIcon className="w-5 h-5" />}
                </button>
            </header>

            <div className="flex-grow flex min-h-0 overflow-hidden">
                {showLeftPanel && (
                    <aside className="w-64 flex-shrink-0 border-r border-border bg-background flex flex-col">
                        <div className="flex border-b border-border">
                            <button onClick={() => setActiveLeftPanelTab('files')} className={`flex-1 p-3 text-sm flex items-center justify-center gap-2 ${activeLeftPanelTab === 'files' ? 'bg-surface text-text-primary border-b-2 border-primary' : 'text-text-secondary hover:bg-gray-700'}`}>
                                <DocumentTextIcon /> Files
                            </button>
                            <button onClick={() => setActiveLeftPanelTab('history')} className={`flex-1 p-3 text-sm flex items-center justify-center gap-2 ${activeLeftPanelTab === 'history' ? 'bg-surface text-text-primary border-b-2 border-primary' : 'text-text-secondary hover:bg-gray-700'}`}>
                                <HistoryIcon /> History
                            </button>
                        </div>
                        <div className="flex-grow p-4 overflow-auto">
                            {activeLeftPanelTab === 'files' ? (
                                <div className="space-y-2">
                                    <h3 className="text-xs font-semibold uppercase text-text-secondary tracking-wider mb-2">Generated Files</h3>
                                    {generatedFiles.length === 0 ? (
                                        <p className="text-sm text-text-secondary">No files generated yet.</p>
                                    ) : (
                                        renderFileTree(treeData)
                                    )}
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <h3 className="text-xs font-semibold uppercase text-text-secondary tracking-wider mb-2">Generation History</h3>
                                    {generationHistory.length === 0 ? (
                                        <p className="text-sm text-text-secondary">No history available.</p>
                                    ) : (
                                        <ul className="space-y-1">
                                            {generationHistory.map(entry => (
                                                <li key={entry.id}>
                                                    <button onClick={() => loadHistoryEntry(entry)} className={`w-full text-left p-2 rounded-md transition-colors duration-200 ${entry.id === activeHistoryEntryId ? 'bg-primary text-primary-foreground' : 'bg-surface-light hover:bg-gray-700 text-text-primary'}`}>
                                                        <div className="flex items-center text-sm font-medium">
                                                            <span className={`mr-2 ${getStatusClass(entry.status)}`}>{getStatusIcon(entry.status)}</span>
                                                            <span className="flex-grow truncate">{entry.prompt.split('\n')[0].substring(0, 60)}</span>
                                                        </div>
                                                        <p className="text-xs text-text-secondary mt-1 ml-6">{new Date(entry.timestamp).toLocaleString()}</p>
                                                        {entry.error && <p className="text-xs text-red-400 mt-1 ml-6 truncate">Error: {entry.error}</p>}
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            )}
                        </div>
                    </aside>
                )}

                <main className="flex-grow flex flex-col min-w-0">
                    <div className="flex-grow flex flex-col bg-background">
                        <div className="border-b border-border flex items-center bg-surface overflow-x-auto">
                            {generatedFiles.map(file => (
                                <button key={file.filePath} onClick={() => setActiveTab(file)} className={`flex-shrink-0 flex items-center gap-2 px-4 py-2 text-sm ${activeTab === file ? 'bg-background border-b-2 border-primary text-text-primary' : 'text-text-secondary hover:bg-gray-50'}`}>
                                    <DocumentTextIcon /> {file.filePath.split('/').pop()}
                                </button>
                            ))}
                            {unitTests && <button onClick={() => setActiveTab('TESTS')} className={`flex-shrink-0 flex items-center gap-2 px-4 py-2 text-sm ${activeTab === 'TESTS' ? 'bg-background border-b-2 border-primary text-text-primary' : 'text-text-secondary hover:bg-gray-50'}`}>
                                <BeakerIcon /> Tests
                            </button>}
                            {commitMessage && <button onClick={() => setActiveTab('COMMIT')} className={`flex-shrink-0 flex items-center gap-2 px-4 py-2 text-sm ${activeTab === 'COMMIT' ? 'bg-background border-b-2 border-primary text-text-primary' : 'text-text-secondary hover:bg-gray-50'}`}>
                                <GitBranchIcon /> Commit
                            </button>}
                            {dockerfile && aiSettings.deploymentTarget === 'docker-compose' && <button onClick={() => setActiveTab('DEPLOYMENT')} className={`flex-shrink-0 flex items-center gap-2 px-4 py-2 text-sm ${activeTab === 'DEPLOYMENT' ? 'bg-background border-b-2 border-primary text-text-primary' : 'text-text-secondary hover:bg-gray-50'}`}>
                                <CloudIcon /> Dockerfile
                            </button>}
                        </div>
                        <div className="flex-grow p-2 overflow-auto relative">
                            {isLoading && !generatedFiles.length && activeHistoryEntry?.status === 'generating' ? (
                                <div className="absolute inset-0 bg-background bg-opacity-80 flex justify-center items-center flex-col z-10">
                                    <LoadingSpinner />
                                    <p className="mt-4 text-lg text-text-primary">Generating your feature...</p>
                                    <p className="text-sm text-text-secondary">This might take a moment.</p>
                                    <button onClick={handleCancelGeneration} className="mt-4 btn-secondary flex items-center gap-2">
                                        <XIcon className="w-4 h-4" /> Cancel Generation
                                    </button>
                                </div>
                            ) : null}
                            {renderContent()}
                        </div>
                    </div>
                </main>

                {showSettingsPanel && (
                    <aside className="w-80 flex-shrink-0 border-l border-border bg-surface flex flex-col">
                        <div className="flex items-center justify-between p-4 border-b border-border">
                            <h2 className="text-lg font-semibold flex items-center"><SettingsIcon className="mr-2" /> Advanced Settings</h2>
                            <button onClick={() => setShowSettingsPanel(false)} className="text-text-secondary hover:text-text-primary">
                                <XIcon className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="flex border-b border-border bg-background">
                            <button onClick={() => setActiveSettingsTab('ai')} className={`flex-1 p-3 text-xs uppercase ${activeSettingsTab === 'ai' ? 'bg-surface text-text-primary border-b-2 border-primary' : 'text-text-secondary hover:bg-gray-700'}`}>AI Model</button>
                            <button onClick={() => setActiveSettingsTab('backend')} className={`flex-1 p-3 text-xs uppercase ${activeSettingsTab === 'backend' ? 'bg-surface text-text-primary border-b-2 border-primary' : 'text-text-secondary hover:bg-gray-700'}`}>Backend</button>
                            <button onClick={() => setActiveSettingsTab('frontend')} className={`flex-1 p-3 text-xs uppercase ${activeSettingsTab === 'frontend' ? 'bg-surface text-text-primary border-b-2 border-primary' : 'text-text-secondary hover:bg-gray-700'}`}>Frontend</button>
                            <button onClick={() => setActiveSettingsTab('deployment')} className={`flex-1 p-3 text-xs uppercase ${activeSettingsTab === 'deployment' ? 'bg-surface text-text-primary border-b-2 border-primary' : 'text-text-secondary hover:bg-gray-700'}`}>Deployment</button>
                            <button onClick={() => setActiveSettingsTab('advanced')} className={`flex-1 p-3 text-xs uppercase ${activeSettingsTab === 'advanced' ? 'bg-surface text-text-primary border-b-2 border-primary' : 'text-text-secondary hover:bg-gray-700'}`}>Advanced</button>
                        </div>
                        <div className="flex-grow p-4 overflow-auto bg-background">
                            {activeSettingsTab === 'ai' && renderAiSettingsTab()}
                            {activeSettingsTab === 'backend' && renderBackendSettingsTab()}
                            {activeSettingsTab === 'frontend' && renderFrontendSettingsTab()}
                            {activeSettingsTab === 'deployment' && renderDeploymentSettingsTab()}
                            {activeSettingsTab === 'advanced' && renderAdvancedSettingsTab()}
                        </div>
                    </aside>
                )}
            </div>

            <div className="flex-shrink-0 p-4 border-t border-border bg-surface">
                <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-medium">Feature Description</label>
                    <button onClick={() => setShowSettingsPanel(!showSettingsPanel)} className="btn-secondary flex items-center gap-2">
                        <SettingsIcon className="w-4 h-4" /> {showSettingsPanel ? 'Hide' : 'Show'} Settings
                    </button>
                </div>
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g., A user profile card with an avatar, name, and bio." className="w-full p-2 bg-background border border-border rounded-md resize-none text-sm h-20" disabled={isLoading} />
                <div className="flex gap-2 mt-2">
                    <button onClick={handleGenerate} disabled={isLoading} className="btn-primary flex-grow flex items-center justify-center gap-2 px-4 py-2">
                        {isLoading ? <><LoadingSpinner /> Generating...</> : 'Generate Feature'}
                    </button>
                </div>
                {error && <p className="text-red-600 text-xs mt-2 text-center">{error}</p>}
                {isLoading && activeHistoryEntry?.status === 'generating' && (
                    <div className="mt-2 text-center text-sm text-text-secondary">
                        <p>{activeHistoryEntry.durationMs ? `Generating for ${Math.floor(activeHistoryEntry.durationMs / 1000)}s...` : 'Starting generation...'}</p>
                    </div>
                )}
            </div>
        </div>
    );
};