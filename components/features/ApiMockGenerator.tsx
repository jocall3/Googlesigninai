import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { generateMockData } from '../../services/aiService.ts';
import { startMockServer, stopMockServer, setMockRoutes, isMockServerRunning, getMockRequests, clearMockRequests } from '../../services/mocking/mockServer.ts';
import { saveMockCollection, getAllMockCollections, deleteMockCollection, updateMockCollection } from '../../services/mocking/db.ts';
import { ServerStackIcon, SparklesIcon, PlusIcon, TrashIcon, PlayIcon, StopIcon, CodeBracketIcon, ClipboardDocumentIcon, PencilIcon, DocumentDuplicateIcon } from '../icons.tsx';
import { LoadingSpinner } from '../shared/index.tsx';

interface HeaderPair {
    id: string;
    key: string;
    value: string;
}

interface MockRoute {
    id: string;
    path: string;
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'OPTIONS' | 'HEAD';
    collectionId: string;
    statusCode: number;
    delay: number;
    headers: HeaderPair[];
    dynamicResponseEnabled: boolean;
    dynamicResponseScript: string;
}

interface MockCollection {
    id: string;
    schemaDescription: string;
    data: any[];
    lastUpdated: number;
}

interface MockRequestLog {
    id: string;
    timestamp: number;
    method: string;
    path: string;
    requestHeaders: Record<string, string>;
    requestBody: any;
    responseStatus: number;
    responseHeaders: Record<string, string>;
    responseBody: any;
}

const exampleSchema = "a user with an id, name, email, and a nested address object containing a city and country";

const defaultDynamicScript = `(req, collections) => {
    // req: { method, path, headers, body, queryParams }
    // collections: Map<string, { id: string, schemaDescription: string, data: any[] }>
    const users = collections.get('users')?.data || [];
    if (req.method === 'GET' && req.path === '/api/users') {
        return { status: 200, body: users };
    }
    if (req.method === 'GET' && req.path.startsWith('/api/users/')) {
        const userId = req.path.split('/').pop();
        const user = users.find(u => String(u.id) === userId);
        if (user) {
            return { status: 200, body: user };
        }
        return { status: 404, body: { message: 'User not found' } };
    }
    return { status: 200, body: { message: 'Dynamic response' } };
};`;

export const ApiMockGenerator: React.FC = () => {
    const [schema, setSchema] = useState(exampleSchema);
    const [count, setCount] = useState(5);
    const [collectionName, setCollectionName] = useState('users');
    const [collections, setCollections] = useState<MockCollection[]>([]);
    const [generatedData, setGeneratedData] = useState<any[] | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isServerLoading, setIsServerLoading] = useState(false);
    const [error, setError] = useState('');
    const [isServerRunning, setIsServerRunning] = useState(isMockServerRunning());
    const [routes, setRoutes] = useState<MockRoute[]>([{
        id: 'route-1',
        path: '/api/users',
        method: 'GET',
        collectionId: 'users',
        statusCode: 200,
        delay: 0,
        headers: [],
        dynamicResponseEnabled: false,
        dynamicResponseScript: defaultDynamicScript
    }]);
    const [mockRequests, setMockRequests] = useState<MockRequestLog[]>([]);
    const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
    const [editingCollectionData, setEditingCollectionData] = useState<any[] | null>(null);
    const [editingCollectionSchema, setEditingCollectionSchema] = useState<string | null>(null);
    const [editingCollectionId, setEditingCollectionId] = useState<string | null>(null);
    const [showCollectionEditor, setShowCollectionEditor] = useState(false);
    const [generationFieldsOverride, setGenerationFieldsOverride] = useState('');

    useEffect(() => {
        const loadInitialData = async () => {
            setIsLoading(true);
            try {
                const storedCollections = await getAllMockCollections();
                setCollections(storedCollections);
                if (storedCollections.length > 0 && selectedCollectionId === null) {
                    setSelectedCollectionId(storedCollections[0].id);
                }
                const currentRequests = await getMockRequests();
                setMockRequests(currentRequests);
            } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load initial data.');
            } finally {
                setIsLoading(false);
            }
        };
        loadInitialData();

        const intervalId = setInterval(async () => {
            if (isServerRunning) {
                const currentRequests = await getMockRequests();
                setMockRequests(currentRequests);
            }
        }, 1000);

        return () => clearInterval(intervalId);
    }, [isServerRunning, selectedCollectionId]);

    const collectionsMap = useMemo(() => {
        return new Map(collections.map(c => [c.id, c]));
    }, [collections]);

    const handleGenerate = async () => {
        if (!schema.trim() || !collectionName.trim()) {
            setError('Schema description and collection name are required.');
            return;
        }
        setIsLoading(true);
        setError('');
        try {
            const data = await generateMockData(schema, count, generationFieldsOverride ? JSON.parse(generationFieldsOverride) : undefined);
            setGeneratedData(data);
            const collectionId = collectionName.toLowerCase().replace(/\s/g, '-');
            const existingCollection = collections.find(c => c.id === collectionId);
            const newCollection: MockCollection = { id: collectionId, schemaDescription: schema, data, lastUpdated: Date.now() };

            if (existingCollection) {
                await updateMockCollection(newCollection);
            } else {
                await saveMockCollection(newCollection);
            }
            setCollections(await getAllMockCollections());
            setSelectedCollectionId(collectionId);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to generate data.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleServerToggle = async () => {
        setIsServerLoading(true);
        setError('');
        try {
            if (isServerRunning) {
                await stopMockServer();
                setIsServerRunning(false);
                setMockRequests([]);
            } else {
                await startMockServer();
                setIsServerRunning(true);
                updateRoutesOnServer();
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not start/stop server.');
        } finally {
            setIsServerLoading(false);
        }
    };

    const updateRoutesOnServer = useCallback(() => {
        const mappedRoutes = routes.map(route => {
            const collection = collectionsMap.get(route.collectionId);
            const defaultBody = collection ? collection.data : { message: `No data for '${route.collectionId}'.` };

            return {
                id: route.id,
                path: route.path,
                method: route.method,
                statusCode: route.statusCode,
                delay: route.delay,
                headers: route.headers.reduce((acc, header) => ({ ...acc, [header.key]: header.value }), {}),
                dynamicResponseEnabled: route.dynamicResponseEnabled,
                dynamicResponseScript: route.dynamicResponseEnabled ? route.dynamicResponseScript : undefined,
                responseBody: !route.dynamicResponseEnabled ? defaultBody : undefined
            };
        });
        setMockRoutes(mappedRoutes as any);
    }, [routes, collectionsMap]);


    useEffect(() => {
        if (isServerRunning) {
            updateRoutesOnServer();
        }
    }, [routes, collectionsMap, isServerRunning, updateRoutesOnServer]);

    const handleRouteUpdate = useCallback((id: string, field: keyof MockRoute, value: any) => {
        setRoutes(prevRoutes => prevRoutes.map(r => r.id === id ? { ...r, [field]: value } : r));
    }, []);

    const handleRouteHeaderUpdate = useCallback((routeId: string, headerId: string, field: keyof HeaderPair, value: string) => {
        setRoutes(prevRoutes => prevRoutes.map(route => {
            if (route.id === routeId) {
                const updatedHeaders = route.headers.map(header =>
                    header.id === headerId ? { ...header, [field]: value } : header
                );
                return { ...route, headers: updatedHeaders };
            }
            return route;
        }));
    }, []);

    const handleAddRouteHeader = useCallback((routeId: string) => {
        setRoutes(prevRoutes => prevRoutes.map(route =>
            route.id === routeId
                ? { ...route, headers: [...route.headers, { id: String(Date.now()), key: '', value: '' }] }
                : route
        ));
    }, []);

    const handleRemoveRouteHeader = useCallback((routeId: string, headerId: string) => {
        setRoutes(prevRoutes => prevRoutes.map(route =>
            route.id === routeId
                ? { ...route, headers: route.headers.filter(h => h.id !== headerId) }
                : route
        ));
    }, []);

    const handleAddRoute = useCallback(() => {
        const newRoute: MockRoute = {
            id: `route-${Date.now()}`,
            path: '/api/new-route',
            method: 'GET',
            collectionId: collections.length > 0 ? collections[0].id : '',
            statusCode: 200,
            delay: 0,
            headers: [],
            dynamicResponseEnabled: false,
            dynamicResponseScript: defaultDynamicScript
        };
        setRoutes(prevRoutes => [...prevRoutes, newRoute]);
    }, [collections]);

    const handleRemoveRoute = useCallback((routeId: string) => {
        setRoutes(prevRoutes => prevRoutes.filter(r => r.id !== routeId));
    }, []);

    const handleDuplicateRoute = useCallback((routeToDuplicate: MockRoute) => {
        const newRoute: MockRoute = {
            ...routeToDuplicate,
            id: `route-${Date.now()}-dup`,
            path: `${routeToDuplicate.path}-copy`
        };
        setRoutes(prevRoutes => [...prevRoutes, newRoute]);
    }, []);

    const handleClearRequests = useCallback(async () => {
        await clearMockRequests();
        setMockRequests([]);
    }, []);

    const handleSelectCollectionForEdit = useCallback((collectionId: string) => {
        const collection = collectionsMap.get(collectionId);
        if (collection) {
            setEditingCollectionId(collectionId);
            setEditingCollectionData(collection.data);
            setEditingCollectionSchema(collection.schemaDescription);
            setShowCollectionEditor(true);
        }
    }, [collectionsMap]);

    const handleSaveCollectionChanges = async () => {
        if (!editingCollectionId || editingCollectionData === null || editingCollectionSchema === null) {
            setError('Collection data is incomplete for saving.');
            return;
        }
        setIsLoading(true);
        setError('');
        try {
            const updatedCollection: MockCollection = {
                id: editingCollectionId,
                schemaDescription: editingCollectionSchema,
                data: editingCollectionData,
                lastUpdated: Date.now()
            };
            await updateMockCollection(updatedCollection);
            setCollections(await getAllMockCollections());
            setShowCollectionEditor(false);
            setEditingCollectionId(null);
            setEditingCollectionData(null);
            setEditingCollectionSchema(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to save collection changes.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleDeleteCollection = async (collectionId: string) => {
        setIsLoading(true);
        setError('');
        try {
            await deleteMockCollection(collectionId);
            setCollections(await getAllMockCollections());
            if (selectedCollectionId === collectionId) {
                setSelectedCollectionId(null);
            }
            if (editingCollectionId === collectionId) {
                setShowCollectionEditor(false);
                setEditingCollectionId(null);
                setEditingCollectionData(null);
                setEditingCollectionSchema(null);
            }
            setRoutes(prevRoutes => prevRoutes.filter(r => r.collectionId !== collectionId));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to delete collection.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleRegenerateCollectionData = async (collection: MockCollection) => {
        setIsLoading(true);
        setError('');
        try {
            const regeneratedData = await generateMockData(collection.schemaDescription, collection.data.length);
            const updatedCollection: MockCollection = {
                ...collection,
                data: regeneratedData,
                lastUpdated: Date.now()
            };
            await updateMockCollection(updatedCollection);
            setCollections(await getAllMockCollections());
            if (editingCollectionId === collection.id) {
                setEditingCollectionData(regeneratedData);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to regenerate collection data.');
        } finally {
            setIsLoading(false);
        }
    };

    const getServerStatusText = () => {
        if (isServerLoading) return 'Loading...';
        return isServerRunning ? 'Server Running' : 'Server Stopped';
    };

    const CodeEditor = ({ value, onChange, placeholder, language = 'javascript' }: { value: string, onChange: (v: string) => void, placeholder?: string, language?: string }) => {
        const [internalValue, setInternalValue] = useState(value);
        useEffect(() => setInternalValue(value), [value]);

        const handleInternalChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
            const newValue = e.target.value;
            setInternalValue(newValue);
            onChange(newValue);
        };

        return (
            <textarea
                value={internalValue}
                onChange={handleInternalChange}
                placeholder={placeholder}
                className="font-mono text-xs w-full p-2 bg-background border border-border rounded min-h-[150px] resize-y"
                spellCheck="false"
                style={{ tabSize: 4 }}
            />
        );
    };

    const JsonViewer = ({ data }: { data: any }) => {
        const [jsonString, setJsonString] = useState('');
        const [copySuccess, setCopySuccess] = useState('');

        useEffect(() => {
            try {
                setJsonString(JSON.stringify(data, null, 2));
            } catch (e) {
                setJsonString('Error parsing JSON.');
            }
        }, [data]);

        const copyToClipboard = () => {
            navigator.clipboard.writeText(jsonString).then(() => {
                setCopySuccess('Copied!');
                setTimeout(() => setCopySuccess(''), 1500);
            }).catch(() => {
                setCopySuccess('Failed to copy.');
            });
        };

        return (
            <div className="relative">
                <pre className="text-xs p-2 bg-background rounded border border-border whitespace-pre-wrap max-h-60 overflow-y-auto">{jsonString}</pre>
                <button
                    onClick={copyToClipboard}
                    className="absolute top-1 right-1 p-1 bg-surface-darker text-text-secondary rounded-md hover:bg-surface-darkest text-xs flex items-center gap-1"
                >
                    <ClipboardDocumentIcon className="w-3 h-3"/> {copySuccess || 'Copy'}
                </button>
            </div>
        );
    };

    const CollectionEditorModal = () => {
        if (!showCollectionEditor || editingCollectionId === null || editingCollectionData === null || editingCollectionSchema === null) {
            return null;
        }

        const handleDataChange = (index: number, newData: any) => {
            try {
                const parsedData = JSON.parse(newData);
                setEditingCollectionData(prev => {
                    if (!prev) return null;
                    const updated = [...prev];
                    updated[index] = parsedData;
                    return updated;
                });
                setError('');
            } catch (e) {
                setError('Invalid JSON for data item.');
            }
        };

        const handleAddItem = () => {
            setEditingCollectionData(prev => prev ? [...prev, {}] : [{}]);
        };

        const handleRemoveItem = (index: number) => {
            setEditingCollectionData(prev => prev ? prev.filter((_, i) => i !== index) : null);
        };

        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 backdrop-blur-sm">
                <div className="bg-surface p-6 rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col">
                    <h3 className="text-xl font-bold mb-4">Edit Collection: {editingCollectionId}</h3>
                    {error && <p className="text-red-500 text-xs mb-2">{error}</p>}
                    <div className="flex-grow overflow-y-auto pr-2 -mr-2">
                        <div className="mb-4">
                            <label className="text-sm font-medium block mb-1">Schema Description</label>
                            <textarea
                                value={editingCollectionSchema}
                                onChange={(e) => setEditingCollectionSchema(e.target.value)}
                                className="w-full p-2 bg-background border border-border rounded text-sm"
                                rows={3}
                            />
                        </div>
                        <h4 className="font-semibold text-base mb-2">Collection Data Items ({editingCollectionData.length})</h4>
                        <div className="space-y-3">
                            {editingCollectionData.map((item, index) => (
                                <div key={index} className="flex flex-col gap-2 p-3 bg-background border border-border rounded">
                                    <div className="flex justify-between items-center text-sm font-mono text-text-secondary">
                                        <span>Item {index + 1}</span>
                                        <button
                                            onClick={() => handleRemoveItem(index)}
                                            className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100 transition-colors"
                                            title="Remove item"
                                        >
                                            <TrashIcon className="w-4 h-4" />
                                        </button>
                                    </div>
                                    <CodeEditor
                                        value={JSON.stringify(item, null, 2)}
                                        onChange={(v) => handleDataChange(index, v)}
                                        language="json"
                                    />
                                </div>
                            ))}
                        </div>
                        <button onClick={handleAddItem} className="btn-secondary mt-4 flex items-center gap-2">
                            <PlusIcon className="w-4 h-4" /> Add New Item
                        </button>
                    </div>
                    <div className="mt-6 flex justify-end gap-3">
                        <button onClick={() => { setShowCollectionEditor(false); setError(''); }} className="btn-secondary">Cancel</button>
                        <button onClick={handleSaveCollectionChanges} disabled={isLoading} className="btn-primary">
                            {isLoading ? <LoadingSpinner size="sm" /> : 'Save Changes'}
                        </button>
                    </div>
                </div>
            </div>
        );
    };

    const RouteMethods = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'];

    return (
        <div className="h-full flex flex-col p-4 sm:p-6 lg:p-8 text-text-primary bg-background-light">
            {showCollectionEditor && <CollectionEditorModal />}

            <header className="mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold flex items-center text-primary-darker">
                        <ServerStackIcon className="w-8 h-8"/>
                        <span className="ml-3">AI API Mock Server</span>
                    </h1>
                    <p className="text-text-secondary mt-1 text-sm">Generate and serve dynamic mock API data locally using a service worker.</p>
                </div>
                <button
                    onClick={handleServerToggle}
                    disabled={isServerLoading}
                    className={`px-4 py-2 rounded-md font-semibold flex items-center gap-2 transition-colors duration-200
                        ${isServerRunning ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}
                    `}
                >
                    <span className={`w-3 h-3 rounded-full ${isServerRunning ? 'bg-green-500' : 'bg-gray-400'} ${isServerLoading ? 'animate-pulse' : ''}`}></span>
                    {getServerStatusText()}
                </button>
            </header>

            <div className="flex-grow grid grid-cols-1 lg:grid-cols-3 gap-6 min-h-0">
                <div className="lg:col-span-1 flex flex-col gap-4 bg-surface p-4 border border-border rounded-lg shadow-sm">
                    <h3 className="text-lg font-bold flex items-center gap-2 text-primary-dark">
                        <SparklesIcon className="w-5 h-5"/> 1. AI Data Generation
                    </h3>
                    <div>
                        <label htmlFor="schema-description" className="text-sm font-medium block mb-1">Describe the data schema (e.g., "a user with id, name, email")</label>
                        <textarea
                            id="schema-description"
                            value={schema}
                            onChange={e => setSchema(e.target.value)}
                            className="w-full mt-1 p-2 bg-background border border-border rounded text-sm focus:ring-2 focus:ring-primary-light focus:border-transparent"
                            rows={4}
                            placeholder="Enter schema description"
                        />
                    </div>
                    <div className="flex gap-2">
                        <div className="flex-grow">
                            <label htmlFor="collection-name" className="text-sm font-medium block mb-1">Collection Name (e.g., "users", "products")</label>
                            <input
                                type="text"
                                id="collection-name"
                                value={collectionName}
                                onChange={e => setCollectionName(e.target.value)}
                                className="w-full mt-1 p-2 bg-background border border-border rounded text-sm focus:ring-2 focus:ring-primary-light focus:border-transparent"
                                placeholder="Enter collection name"
                            />
                        </div>
                        <div>
                            <label htmlFor="data-count" className="text-sm font-medium block mb-1">Count</label>
                            <input
                                type="number"
                                id="data-count"
                                value={count}
                                onChange={e => setCount(Number(e.target.value))}
                                className="w-20 mt-1 p-2 bg-background border border-border rounded text-sm focus:ring-2 focus:ring-primary-light focus:border-transparent"
                                min="1"
                            />
                        </div>
                    </div>
                    <div>
                        <label htmlFor="generation-fields-override" className="text-sm font-medium block mb-1">Advanced AI Generation Overrides (JSON)</label>
                        <textarea
                            id="generation-fields-override"
                            value={generationFieldsOverride}
                            onChange={e => setGenerationFieldsOverride(e.target.value)}
                            className="w-full mt-1 p-2 bg-background border border-border rounded text-sm font-mono focus:ring-2 focus:ring-primary-light focus:border-transparent"
                            rows={3}
                            placeholder='e.g., {"id": {"type": "uuid"}, "email": {"format": "email"}}'
                        />
                    </div>
                    <button
                        onClick={handleGenerate}
                        disabled={isLoading || !schema.trim() || !collectionName.trim()}
                        className="btn-primary py-2 flex items-center justify-center gap-2 group"
                    >
                        {isLoading ? <LoadingSpinner size="sm"/> : <><SparklesIcon className="w-5 h-5 group-hover:animate-spin-slow"/> Generate & Save</>}
                    </button>
                    {error && <p className="text-red-500 text-xs mt-2">{error}</p>}

                    {generatedData && (
                        <div className="mt-4">
                            <h4 className="font-semibold text-sm mb-1">Last Generated Data</h4>
                            <JsonViewer data={generatedData} />
                        </div>
                    )}
                </div>

                <div className="lg:col-span-2 flex flex-col gap-4 min-h-0">
                   <div className="bg-surface p-4 border border-border rounded-lg shadow-sm flex-grow flex flex-col min-h-0">
                        <h3 className="text-lg font-bold mb-2 flex items-center gap-2 text-primary-dark">
                            <CodeBracketIcon className="w-5 h-5"/> 2. Configure Mock Routes
                        </h3>
                        <div className="flex-grow grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-0">
                            <div className="flex flex-col overflow-y-auto pr-2 -mr-2">
                                <h4 className="font-semibold text-sm mb-2 text-text-secondary">Saved Collections</h4>
                                {collections.length === 0 && <p className="text-xs text-text-tertiary">No collections saved yet.</p>}
                                <div className="space-y-1 mb-4">
                                    {collections.map(c => (
                                        <div key={c.id} className="flex items-center justify-between p-2 bg-background rounded border border-border text-sm">
                                            <span className="font-mono text-primary-dark text-xs">{c.id}</span>
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs text-text-secondary">({c.data.length} items)</span>
                                                <button
                                                    onClick={() => handleSelectCollectionForEdit(c.id)}
                                                    className="p-1 rounded-md text-primary-light hover:bg-primary-lighter transition-colors"
                                                    title="Edit Collection Data"
                                                >
                                                    <PencilIcon className="w-4 h-4"/>
                                                </button>
                                                <button
                                                    onClick={() => handleRegenerateCollectionData(c)}
                                                    className="p-1 rounded-md text-green-600 hover:bg-green-100 transition-colors"
                                                    title="Re-generate Data (keeps schema and count)"
                                                >
                                                    <SparklesIcon className="w-4 h-4"/>
                                                </button>
                                                <button
                                                    onClick={() => handleDeleteCollection(c.id)}
                                                    className="p-1 rounded-md text-red-500 hover:bg-red-100 transition-colors"
                                                    title="Delete Collection"
                                                >
                                                    <TrashIcon className="w-4 h-4"/>
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <h4 className="font-semibold text-sm mb-2 text-text-secondary">Mock Routes ({routes.length})</h4>
                                <div className="space-y-3 flex-grow overflow-y-auto">
                                    {routes.length === 0 && <p className="text-xs text-text-tertiary">No routes configured yet. Add one!</p>}
                                    {routes.map((r) => (
                                        <div key={r.id} className="bg-background border border-border rounded-lg p-3 flex flex-col gap-2 shadow-sm">
                                            <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
                                                <select
                                                    value={r.method}
                                                    onChange={e => handleRouteUpdate(r.id, 'method', e.target.value as MockRoute['method'])}
                                                    className="p-2 text-xs bg-surface-darker border border-border rounded font-mono col-span-1"
                                                >
                                                    {RouteMethods.map(m => <option key={m} value={m}>{m}</option>)}
                                                </select>
                                                <input
                                                    type="text"
                                                    value={r.path}
                                                    onChange={e => handleRouteUpdate(r.id, 'path', e.target.value)}
                                                    className="p-2 text-xs bg-surface-darker border border-border rounded col-span-3 font-mono"
                                                    placeholder="/api/users/:id"
                                                />
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <div className="flex flex-col">
                                                    <label className="text-xs text-text-secondary mb-1">Collection</label>
                                                    <select
                                                        value={r.collectionId}
                                                        onChange={e => handleRouteUpdate(r.id, 'collectionId', e.target.value)}
                                                        className="p-2 text-xs bg-surface-darker border border-border rounded"
                                                        disabled={r.dynamicResponseEnabled}
                                                    >
                                                        <option value="">Select Collection</option>
                                                        {collections.map(c => <option key={c.id} value={c.id}>{c.id}</option>)}
                                                    </select>
                                                </div>
                                                <div className="flex flex-col">
                                                    <label className="text-xs text-text-secondary mb-1">Status Code</label>
                                                    <input
                                                        type="number"
                                                        value={r.statusCode}
                                                        onChange={e => handleRouteUpdate(r.id, 'statusCode', Number(e.target.value))}
                                                        className="p-2 text-xs bg-surface-darker border border-border rounded"
                                                        min="100" max="599"
                                                    />
                                                </div>
                                            </div>
                                            <div className="flex flex-col">
                                                <label className="text-xs text-text-secondary mb-1">Delay (ms)</label>
                                                <input
                                                    type="number"
                                                    value={r.delay}
                                                    onChange={e => handleRouteUpdate(r.id, 'delay', Number(e.target.value))}
                                                    className="p-2 text-xs bg-surface-darker border border-border rounded"
                                                    min="0"
                                                />
                                            </div>
                                            <div className="flex flex-col">
                                                <div className="flex items-center justify-between mb-1">
                                                    <label className="text-xs text-text-secondary">Headers</label>
                                                    <button
                                                        onClick={() => handleAddRouteHeader(r.id)}
                                                        className="p-1 text-xs bg-gray-100 rounded hover:bg-gray-200 flex items-center gap-1"
                                                    >
                                                        <PlusIcon className="w-3 h-3"/> Add Header
                                                    </button>
                                                </div>
                                                {r.headers.map(header => (
                                                    <div key={header.id} className="flex gap-1 mb-1">
                                                        <input
                                                            type="text"
                                                            value={header.key}
                                                            onChange={e => handleRouteHeaderUpdate(r.id, header.id, 'key', e.target.value)}
                                                            className="flex-grow p-1 text-xs bg-surface-darker border rounded"
                                                            placeholder="Header-Name"
                                                        />
                                                        <input
                                                            type="text"
                                                            value={header.value}
                                                            onChange={e => handleRouteHeaderUpdate(r.id, header.id, 'value', e.target.value)}
                                                            className="flex-grow p-1 text-xs bg-surface-darker border rounded"
                                                            placeholder="Header-Value"
                                                        />
                                                        <button
                                                            onClick={() => handleRemoveRouteHeader(r.id, header.id)}
                                                            className="p-1 text-red-500 hover:bg-red-100 rounded"
                                                        >
                                                            <TrashIcon className="w-3 h-3"/>
                                                        </button>
                                                    </div>
                                                ))}
                                                {r.headers.length === 0 && <p className="text-xs text-text-tertiary">No custom headers.</p>}
                                            </div>
                                            <div className="flex items-center justify-between border-t border-border pt-2 mt-2">
                                                <label className="text-xs font-medium flex items-center gap-2 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={r.dynamicResponseEnabled}
                                                        onChange={e => handleRouteUpdate(r.id, 'dynamicResponseEnabled', e.target.checked)}
                                                        className="form-checkbox h-4 w-4 text-primary-dark rounded border-gray-300 focus:ring-primary-light"
                                                    />
                                                    Dynamic Response Script
                                                </label>
                                                <div className="flex gap-2">
                                                    <button onClick={() => handleDuplicateRoute(r)} className="p-1 text-blue-500 hover:bg-blue-100 rounded" title="Duplicate Route">
                                                        <DocumentDuplicateIcon className="w-4 h-4"/>
                                                    </button>
                                                    <button onClick={() => handleRemoveRoute(r.id)} className="p-1 text-red-500 hover:bg-red-100 rounded" title="Delete Route">
                                                        <TrashIcon className="w-4 h-4"/>
                                                    </button>
                                                </div>
                                            </div>
                                            {r.dynamicResponseEnabled && (
                                                <div className="mt-2 flex flex-col">
                                                    <label className="text-xs text-text-secondary mb-1">JavaScript Function for Response</label>
                                                    <CodeEditor
                                                        value={r.dynamicResponseScript}
                                                        onChange={val => handleRouteUpdate(r.id, 'dynamicResponseScript', val)}
                                                        placeholder={defaultDynamicScript}
                                                    />
                                                    <p className="text-xs text-text-tertiary mt-1">
                                                        Function signature: `(req, collections) => &#123; return &#123; status: number, headers?: object, body: any &#125; &#125;`
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                                <button onClick={handleAddRoute} className="btn-secondary mt-4 flex items-center justify-center gap-2">
                                    <PlusIcon className="w-4 h-4"/> Add New Route
                                </button>
                            </div>

                            <div className="flex flex-col overflow-y-auto pr-2 -mr-2">
                                <h4 className="font-semibold text-sm mb-2 text-text-secondary flex items-center justify-between">
                                    <span>3. Request Log</span>
                                    <button
                                        onClick={handleClearRequests}
                                        className="p-1 text-red-500 hover:bg-red-100 rounded text-xs flex items-center gap-1"
                                        title="Clear All Requests"
                                    >
                                        <TrashIcon className="w-3 h-3"/> Clear Log
                                    </button>
                                </h4>
                                {mockRequests.length === 0 && <p className="text-xs text-text-tertiary">No requests logged yet. Start the server and make a call!</p>}
                                <div className="space-y-2 flex-grow overflow-y-auto">
                                    {mockRequests.slice().reverse().map((req) => (
                                        <div key={req.id} className="bg-background border border-border rounded-lg p-3 text-xs shadow-sm">
                                            <div className="flex items-center justify-between mb-1">
                                                <span className={`font-bold ${req.responseStatus >= 400 ? 'text-red-500' : 'text-green-600'}`}>
                                                    [{req.responseStatus}] {req.method} {req.path}
                                                </span>
                                                <span className="text-text-tertiary text-[10px]">{new Date(req.timestamp).toLocaleTimeString()}</span>
                                            </div>
                                            <div className="mb-1">
                                                <p className="font-semibold text-text-secondary">Request Headers:</p>
                                                <JsonViewer data={req.requestHeaders} />
                                            </div>
                                            {req.requestBody && (
                                                <div className="mb-1">
                                                    <p className="font-semibold text-text-secondary">Request Body:</p>
                                                    <JsonViewer data={req.requestBody} />
                                                </div>
                                            )}
                                            <div className="mb-1">
                                                <p className="font-semibold text-text-secondary">Response Headers:</p>
                                                <JsonViewer data={req.responseHeaders} />
                                            </div>
                                            <div>
                                                <p className="font-semibold text-text-secondary">Response Body:</p>
                                                <JsonViewer data={req.responseBody} />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                   </div>
                </div>
            </div>
        </div>
    );
};