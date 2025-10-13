import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { suggestA11yFix } from '../../services/index.ts';
import { runAxeAudit, AxeResult } from '../../services/auditing/accessibilityService.ts';
import { EyeIcon, SparklesIcon, HistoryIcon, SettingsIcon, DownloadIcon, FilterIcon, SortAscendingIcon, SortDescendingIcon, XIcon, ArrowRightIcon, PlusIcon, CodeIcon, ChevronRightIcon, ChevronDownIcon, RefreshIcon, MagnifyingGlassIcon } from '../icons.tsx';
import { LoadingSpinner, MarkdownRenderer } from '../shared/index.ts';

interface AuditHistoryEntry {
    id: string;
    url: string;
    timestamp: number;
    results: AxeResult;
    aiFixes: Record<string, string>;
    status: 'completed' | 'failed' | 'in-progress';
    title?: string;
}

interface AuditSettings {
    highlightOnHover: boolean;
    autoAuditOnLoad: boolean;
    maxHistoryItems: number;
    reportFormat: 'json' | 'csv' | 'html';
    aiFixDetailLevel: 'concise' | 'detailed' | 'code-only';
    auditRuleset: 'standard' | 'WCAG21A' | 'WCAG21AA' | 'WCAG21AAA' | 'custom';
    customAuditRules: string[];
}

const DEFAULT_SETTINGS: AuditSettings = {
    highlightOnHover: true,
    autoAuditOnLoad: false,
    maxHistoryItems: 20,
    reportFormat: 'html',
    aiFixDetailLevel: 'detailed',
    auditRuleset: 'WCAG21AA',
    customAuditRules: [],
};

export const AccessibilityAuditor: React.FC = () => {
    const [url, setUrl] = useState('https://react.dev');
    const [auditUrl, setAuditUrl] = useState('');
    const [results, setResults] = useState<AxeResult | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isLoadingAi, setIsLoadingAi] = useState<string | null>(null);
    const [aiFixes, setAiFixes] = useState<Record<string, string>>({});
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const [auditHistory, setAuditHistory] = useState<AuditHistoryEntry[]>(() => {
        try {
            const storedHistory = localStorage.getItem('accessibilityAuditorHistory');
            return storedHistory ? JSON.parse(storedHistory) : [];
        } catch (e) {
            console.error('Failed to parse audit history from localStorage:', e);
            return [];
        }
    });
    const [selectedIssue, setSelectedIssue] = useState<AxeResult['violations'][0] | null>(null);
    const [highlightedNodes, setHighlightedNodes] = useState<string[]>([]);
    const [filterSeverity, setFilterSeverity] = useState<string | null>(null);
    const [filterTags, setFilterTags] = useState<string[]>([]);
    const [sortOrder, setSortOrder] = useState<{ field: 'impact' | 'help', direction: 'asc' | 'desc' }>({ field: 'impact', direction: 'desc' });
    const [settings, setSettings] = useState<AuditSettings>(() => {
        try {
            const storedSettings = localStorage.getItem('accessibilityAuditorSettings');
            return storedSettings ? { ...DEFAULT_SETTINGS, ...JSON.parse(storedSettings) } : DEFAULT_SETTINGS;
        } catch (e) {
            console.error('Failed to parse audit settings from localStorage:', e);
            return DEFAULT_SETTINGS;
        }
    });
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [activePanel, setActivePanel] = useState<'results' | 'history' | 'settings'>('results');
    const [reportData, setReportData] = useState<string | null>(null);
    const [isGeneratingReport, setIsGeneratingReport] = useState(false);
    const [reportGenerationError, setReportGenerationError] = useState<string | null>(null);
    const [issueSearchTerm, setIssueSearchTerm] = useState('');
    const [expandedIssues, setExpandedIssues] = useState<Record<string, boolean>>({});
    const [customRuleInput, setCustomRuleInput] = useState('');
    const [isAddingCustomRule, setIsAddingCustomRule] = useState(false);
    const [activeAuditId, setActiveAuditId] = useState<string | null>(null);
    const [aiInteractionHistory, setAiInteractionHistory] = useState<Record<string, { prompt: string, response: string }[]>>({});
    const [currentAiPrompt, setCurrentAiPrompt] = useState<string>('');
    const [isAiDialogVisible, setIsAiDialogVisible] = useState(false);
    const [aiIssueContext, setAiIssueContext] = useState<any | null>(null);
    const aiChatRef = useRef<HTMLDivElement>(null);

    const handleAudit = useCallback(async (targetUrl: string = url, saveToHistory: boolean = true) => {
        const fullUrl = targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`;
        setUrl(fullUrl);
        setAuditUrl(fullUrl);
        setIsLoading(true);
        setResults(null);
        setAiFixes({});
        setSelectedIssue(null);
        setHighlightedNodes([]);
        setReportData(null);
        setReportGenerationError(null);
        setExpandedIssues({});
        setActiveAuditId(null);
        setAiInteractionHistory({});
        setIsAiDialogVisible(false);

        const newAuditId = `audit-${Date.now()}`;
        if (saveToHistory) {
            setAuditHistory(prev => {
                const newEntry: AuditHistoryEntry = {
                    id: newAuditId,
                    url: fullUrl,
                    timestamp: Date.now(),
                    results: { violations: [], passes: [], incomplete: [], inapplicable: [] },
                    aiFixes: {},
                    status: 'in-progress',
                    title: `Audit of ${fullUrl.length > 50 ? fullUrl.substring(0, 47) + '...' : fullUrl}`,
                };
                const updatedHistory = [newEntry, ...prev].slice(0, settings.maxHistoryItems);
                localStorage.setItem('accessibilityAuditorHistory', JSON.stringify(updatedHistory));
                return updatedHistory;
            });
            setActiveAuditId(newAuditId);
        }
    }, [url, settings.maxHistoryItems]);

    const handleIframeLoad = useCallback(async () => {
        if (!isLoading || !iframeRef.current || !auditUrl) {
            if (settings.autoAuditOnLoad && auditUrl && !results) {
                handleAudit(auditUrl, true);
            }
            return;
        }

        try {
            const documentToAudit = iframeRef.current.contentWindow!.document;
            
            if (!documentToAudit.defaultView?.axe) {
                const script = documentToAudit.createElement('script');
                script.src = 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.9.1/axe.min.js';
                script.onload = async () => {
                    await performAxeAudit(documentToAudit);
                };
                script.onerror = (e) => {
                    console.error('Failed to load axe-core script:', e);
                    alert('Could not load axe-core for auditing. Check network or content security policies.');
                    setIsLoading(false);
                    updateAuditHistoryEntry(activeAuditId, { status: 'failed' });
                };
                documentToAudit.head.appendChild(script);
            } else {
                await performAxeAudit(documentToAudit);
            }

        } catch (error) {
            console.error(error);
            alert('Could not audit this page. This may be due to security restrictions (CORS) or iframe navigation issues.');
            setIsLoading(false);
            updateAuditHistoryEntry(activeAuditId, { status: 'failed' });
        }
    }, [isLoading, auditUrl, activeAuditId, settings.autoAuditOnLoad, results, handleAudit]);

    const performAxeAudit = useCallback(async (documentToAudit: Document) => {
        try {
            const auditOptions: any = {
                runOnly: {
                    type: 'tag',
                    values: [],
                },
            };

            if (settings.auditRuleset === 'standard') {
                auditOptions.runOnly.values = ['wcag2a', 'wcag2aa'];
            } else if (settings.auditRuleset === 'WCAG21A') {
                auditOptions.runOnly.values = ['wcag21a'];
            } else if (settings.auditRuleset === 'WCAG21AA') {
                auditOptions.runOnly.values = ['wcag21aa'];
            } else if (settings.auditRuleset === 'WCAG21AAA') {
                auditOptions.runOnly.values = ['wcag21aaa'];
            } else if (settings.auditRuleset === 'custom' && settings.customAuditRules.length > 0) {
                auditOptions.runOnly.values = settings.customAuditRules;
            } else {
                auditOptions.runOnly.values = ['wcag2a', 'wcag2aa'];
            }

            const auditResults = await runAxeAudit(documentToAudit, auditOptions);
            setResults(auditResults);
            updateAuditHistoryEntry(activeAuditId, { results: auditResults, status: 'completed' });
        } catch (auditError) {
            console.error('Error during axe audit:', auditError);
            alert('An error occurred during the accessibility audit. Please check the console for details.');
            updateAuditHistoryEntry(activeAuditId, { status: 'failed' });
        } finally {
            setIsLoading(false);
        }
    }, [activeAuditId, settings.auditRuleset, settings.customAuditRules]);

    const updateAuditHistoryEntry = useCallback((id: string | null, updates: Partial<AuditHistoryEntry>) => {
        if (!id) return;
        setAuditHistory(prev => {
            const index = prev.findIndex(entry => entry.id === id);
            if (index > -1) {
                const updatedEntry = { ...prev[index], ...updates };
                const newHistory = [...prev];
                newHistory[index] = updatedEntry;
                localStorage.setItem('accessibilityAuditorHistory', JSON.stringify(newHistory));
                return newHistory;
            }
            return prev;
        });
    }, []);

    const handleGetFix = useCallback(async (issue: any) => {
        const issueId = issue.id;
        setIsLoadingAi(issueId);
        setAiIssueContext(issue);
        setCurrentAiPrompt(`Suggest a fix for the accessibility issue: ${issue.help}. The relevant HTML is: ${issue.nodes[0]?.html || 'N/A'}`);
        setIsAiDialogVisible(true);
    }, []);

    const handleSendAiPrompt = useCallback(async (issue: any, prompt: string) => {
        if (!issue || !prompt.trim()) return;

        const issueId = issue.id;
        setIsLoadingAi(issueId);

        const currentAiHistory = aiInteractionHistory[issueId] || [];
        const updatedAiHistory = [...currentAiHistory, { prompt, response: '...' }];

        setAiInteractionHistory(prev => ({ ...prev, [issueId]: updatedAiHistory }));
        setCurrentAiPrompt('');

        try {
            const fix = await suggestA11yFix(issue, prompt, settings.aiFixDetailLevel, aiInteractionHistory[issueId]);
            setAiFixes(prev => ({ ...prev, [issueId]: fix }));

            setAiInteractionHistory(prev => {
                const lastEntryIndex = prev[issueId].length - 1;
                if (lastEntryIndex >= 0) {
                    const newAiHistory = [...prev[issueId]];
                    newAiHistory[lastEntryIndex] = { ...newAiHistory[lastEntryIndex], response: fix };
                    return { ...prev, [issueId]: newAiHistory };
                }
                return prev;
            });

            if (activeAuditId) {
                updateAuditHistoryEntry(activeAuditId, { aiFixes: { ...aiFixes, [issueId]: fix } });
            }
        } catch (e) {
            const errorMessage = 'Could not get suggestion.';
            setAiFixes(prev => ({ ...prev, [issueId]: errorMessage }));
            setAiInteractionHistory(prev => {
                const lastEntryIndex = prev[issueId].length - 1;
                if (lastEntryIndex >= 0) {
                    const newAiHistory = [...prev[issueId]];
                    newAiHistory[lastEntryIndex] = { ...newAiHistory[lastEntryIndex], response: errorMessage };
                    return { ...prev, [issueId]: newAiHistory };
                }
                return prev;
            });
        } finally {
            setIsLoadingAi(null);
            if (aiChatRef.current) {
                aiChatRef.current.scrollTop = aiChatRef.current.scrollHeight;
            }
        }
    }, [aiFixes, activeAuditId, updateAuditHistoryEntry, aiInteractionHistory, settings.aiFixDetailLevel]);

    const handleIssueSelect = useCallback((issue: AxeResult['violations'][0]) => {
        setSelectedIssue(prev => (prev?.id === issue.id ? null : issue));
        setHighlightedNodes(issue.nodes.map(node => node.target[0]));
        if (iframeRef.current && iframeRef.current.contentWindow) {
            iframeRef.current.contentWindow.postMessage({
                type: 'HIGHLIGHT_ELEMENTS',
                selectors: issue.nodes.map(node => node.target[0]),
                issueId: issue.id,
            }, '*');
        }
        setExpandedIssues(prev => ({ ...prev, [issue.id]: !prev[issue.id] }));
    }, []);

    const handleIssueHover = useCallback((issue: AxeResult['violations'][0] | null) => {
        if (!settings.highlightOnHover) return;
        if (iframeRef.current && iframeRef.current.contentWindow) {
            if (issue) {
                iframeRef.current.contentWindow.postMessage({
                    type: 'HIGHLIGHT_ELEMENTS_HOVER',
                    selectors: issue.nodes.map(node => node.target[0]),
                    issueId: issue.id,
                }, '*');
            } else {
                iframeRef.current.contentWindow.postMessage({ type: 'CLEAR_HIGHLIGHTS' }, '*');
            }
        }
    }, [settings.highlightOnHover]);

    const filteredAndSortedViolations = useMemo(() => {
        if (!results) return [];
        let filtered = results.violations.filter(v => {
            const matchesSeverity = filterSeverity ? v.impact === filterSeverity : true;
            const matchesTags = filterTags.length > 0 ? v.tags.some(tag => filterTags.includes(tag)) : true;
            const matchesSearch = issueSearchTerm.trim() === '' ||
                                  v.help.toLowerCase().includes(issueSearchTerm.toLowerCase()) ||
                                  v.description.toLowerCase().includes(issueSearchTerm.toLowerCase()) ||
                                  v.nodes.some(node => node.html.toLowerCase().includes(issueSearchTerm.toLowerCase()));
            return matchesSeverity && matchesTags && matchesSearch;
        });

        filtered.sort((a, b) => {
            const impactOrder: Record<string, number> = { 'critical': 4, 'serious': 3, 'moderate': 2, 'minor': 1 };
            if (sortOrder.field === 'impact') {
                const valA = impactOrder[a.impact] || 0;
                const valB = impactOrder[b.impact] || 0;
                return sortOrder.direction === 'asc' ? valA - valB : valB - valA;
            } else if (sortOrder.field === 'help') {
                const valA = a.help.toLowerCase();
                const valB = b.help.toLowerCase();
                return sortOrder.direction === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
            }
            return 0;
        });
        return filtered;
    }, [results, filterSeverity, filterTags, sortOrder, issueSearchTerm]);

    const severityColors: Record<string, string> = {
        critical: 'text-red-600',
        serious: 'text-orange-600',
        moderate: 'text-yellow-600',
        minor: 'text-blue-500',
    };

    const handleLoadHistoryEntry = useCallback(async (entry: AuditHistoryEntry) => {
        setUrl(entry.url);
        setAuditUrl(entry.url);
        setResults(entry.results);
        setAiFixes(entry.aiFixes);
        setSelectedIssue(null);
        setHighlightedNodes([]);
        setActiveAuditId(entry.id);
        setAiInteractionHistory({});
        setIsLoading(false);
        setActivePanel('results');
    }, []);

    const handleDeleteHistoryEntry = useCallback((id: string) => {
        setAuditHistory(prev => {
            const newHistory = prev.filter(entry => entry.id !== id);
            localStorage.setItem('accessibilityAuditorHistory', JSON.stringify(newHistory));
            return newHistory;
        });
        if (activeAuditId === id) {
            setActiveAuditId(null);
            setResults(null);
            setAiFixes({});
            setAuditUrl('');
        }
    }, [activeAuditId]);

    const handleToggleSetting = useCallback((key: keyof AuditSettings) => {
        setSettings(prev => ({ ...prev, [key]: !prev[key] }));
    }, []);

    const handleSettingChange = useCallback((key: keyof AuditSettings, value: any) => {
        setSettings(prev => ({ ...prev, [key]: value }));
    }, []);

    const handleAddCustomRule = useCallback(() => {
        if (customRuleInput.trim() && !settings.customAuditRules.includes(customRuleInput.trim())) {
            setSettings(prev => ({
                ...prev,
                customAuditRules: [...prev.customAuditRules, customRuleInput.trim()],
            }));
            setCustomRuleInput('');
            setIsAddingCustomRule(false);
        }
    }, [customRuleInput, settings.customAuditRules]);

    const handleRemoveCustomRule = useCallback((rule: string) => {
        setSettings(prev => ({
            ...prev,
            customAuditRules: prev.customAuditRules.filter(r => r !== rule),
        }));
    }, []);

    useEffect(() => {
        localStorage.setItem('accessibilityAuditorSettings', JSON.stringify(settings));
    }, [settings]);

    const generateReport = useCallback(async () => {
        if (!results) {
            setReportGenerationError('No audit results available to generate a report.');
            return;
        }
        setIsGeneratingReport(true);
        setReportGenerationError(null);
        let reportContent = '';
        try {
            if (settings.reportFormat === 'json') {
                reportContent = JSON.stringify({
                    url: auditUrl,
                    timestamp: new Date().toISOString(),
                    results: results,
                    aiFixes: aiFixes,
                    settingsUsed: settings,
                }, null, 2);
            } else if (settings.reportFormat === 'csv') {
                const header = 'Severity,Rule,Description,HTML,Fix Suggestion\n';
                const rows = results.violations.map(v => {
                    const fix = aiFixes[v.id] ? aiFixes[v.id].replace(/"/g, '""') : 'No AI fix suggested';
                    return `"${v.impact}","${v.help.replace(/"/g, '""')}","${v.description.replace(/"/g, '""')}","${v.nodes.map(n => n.html).join(' | ').replace(/"/g, '""')}","${fix}"`;
                }).join('\n');
                reportContent = header + rows;
            } else if (settings.reportFormat === 'html') {
                const violationList = results.violations.map(v => `
                    <div style="border: 1px solid #ddd; padding: 10px; margin-bottom: 10px; border-radius: 4px;">
                        <h4 style="color: ${severityColors[v.impact] || 'black'}; margin-top: 0; margin-bottom: 5px;">${v.help} (${v.impact})</h4>
                        <p style="font-size: 0.9em; margin-bottom: 5px;">${v.description}</p>
                        ${v.nodes.map(node => `<code style="background-color: #eee; padding: 2px 4px; border-radius: 3px; font-size: 0.8em; display: block; white-space: pre-wrap; margin-bottom: 5px;">${node.html}</code>`).join('')}
                        ${aiFixes[v.id] ? `<div style="border-top: 1px solid #eee; margin-top: 10px; padding-top: 10px;">
                            <h5 style="margin-top: 0; margin-bottom: 5px;">AI Fix Suggestion:</h5>
                            <pre style="background-color: #f8f8f8; padding: 8px; border-radius: 3px; overflow-x: auto; font-size: 0.8em;"><code>${aiFixes[v.id]}</code></pre>
                        </div>` : ''}
                        <p><a href="${v.helpUrl}" target="_blank" style="color: #007bff; text-decoration: none;">Learn more</a></p>
                    </div>
                `).join('');

                reportContent = `
                    <!DOCTYPE html>
                    <html lang="en">
                    <head>
                        <meta charset="UTF-8">
                        <meta name="viewport" content="width=device-width, initial-scale=1.0">
                        <title>Accessibility Audit Report - ${auditUrl}</title>
                        <style>
                            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; margin: 20px; background-color: #f4f4f4; }
                            .container { max-width: 900px; margin: auto; background: #fff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
                            h1, h2, h3 { color: #2c3e50; }
                            h1 { border-bottom: 2px solid #eee; padding-bottom: 10px; }
                            h2 { margin-top: 30px; border-bottom: 1px solid #eee; padding-bottom: 5px; }
                            .summary-item { margin-bottom: 5px; }
                            .summary-item strong { min-width: 120px; display: inline-block; }
                            pre { background-color: #f8f8f8; padding: 10px; border-radius: 4px; overflow-x: auto; }
                            code { font-family: 'Courier New', Courier, monospace; }
                            .severity-critical { color: #dc3545; font-weight: bold; }
                            .severity-serious { color: #fd7e14; font-weight: bold; }
                            .severity-moderate { color: #ffc107; font-weight: bold; }
                            .severity-minor { color: #007bff; font-weight: bold; }
                        </style>
                    </head>
                    <body>
                        <div class="container">
                            <h1>Accessibility Audit Report</h1>
                            <p><strong>URL Audited:</strong> <a href="${auditUrl}" target="_blank">${auditUrl}</a></p>
                            <p><strong>Audit Date:</strong> ${new Date().toLocaleString()}</p>
                            <h2>Summary</h2>
                            <div class="summary-item"><strong>Violations Found:</strong> ${results.violations.length}</div>
                            <div class="summary-item"><strong>Passed Checks:</strong> ${results.passes.length}</div>
                            <div class="summary-item"><strong>Incomplete Checks:</strong> ${results.incomplete.length}</div>
                            <div class="summary-item"><strong>Inapplicable Checks:</strong> ${results.inapplicable.length}</div>
                            <h2>Violations Details</h2>
                            ${violationList.length > 0 ? violationList : '<p>No violations found.</p>'}
                            <h2>Audit Settings Used</h2>
                            <pre>${JSON.stringify(settings, null, 2)}</pre>
                            <h2>Raw Audit Data (JSON)</h2>
                            <pre>${JSON.stringify(results, null, 2)}</pre>
                        </div>
                    </body>
                    </html>
                `;
            }
            setReportData(reportContent);
        } catch (error) {
            console.error('Error generating report:', error);
            setReportGenerationError('Failed to generate report. Please try again.');
        } finally {
            setIsGeneratingReport(false);
        }
    }, [results, auditUrl, aiFixes, settings, severityColors]);

    const downloadReport = useCallback(() => {
        if (!reportData) return;
        const blob = new Blob([reportData], { type: `text/${settings.reportFormat === 'html' ? 'html' : settings.reportFormat};charset=utf-8` });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `accessibility_report_${new Date().toISOString().split('T')[0]}.${settings.reportFormat}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }, [reportData, settings.reportFormat]);

    useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
            if (event.source !== iframeRef.current?.contentWindow) return;
            if (event.data.type === 'IFRAME_DOM_MUTATED' || event.data.type === 'IFRAME_NAVIGATION_START') {
                setHighlightedNodes([]);
                if (selectedIssue) {
                    setSelectedIssue(null);
                }
            }
        };

        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, [selectedIssue]);


    useEffect(() => {
        if (iframeRef.current && auditUrl) {
            const iframe = iframeRef.current;
            const contentWindow = iframe.contentWindow;

            if (!contentWindow) return;

            const injectScript = () => {
                if (contentWindow.document.querySelector('#axe-highlighter-script')) {
                    return;
                }

                const script = contentWindow.document.createElement('script');
                script.id = 'axe-highlighter-script';
                script.textContent = `
                    (function() {
                        let activeHighlights = [];
                        let hoverHighlights = [];

                        function clearHighlights(type = 'all') {
                            const highlightsToRemove = type === 'all' ? [...activeHighlights, ...hoverHighlights] :
                                                        type === 'active' ? activeHighlights : hoverHighlights;
                            highlightsToRemove.forEach(el => el.remove());
                            if (type === 'all' || type === 'active') activeHighlights = [];
                            if (type === 'all' || type === 'hover') hoverHighlights = [];
                        }

                        function createHighlightOverlay(element) {
                            const rect = element.getBoundingClientRect();
                            const overlay = document.createElement('div');
                            overlay.style.position = 'absolute';
                            overlay.style.left = (window.scrollX + rect.left) + 'px';
                            overlay.style.top = (window.scrollY + rect.top) + 'px';
                            overlay.style.width = rect.width + 'px';
                            overlay.style.height = rect.height + 'px';
                            overlay.style.pointerEvents = 'none';
                            overlay.style.zIndex = '99999';
                            overlay.style.transition = 'all 0.1s ease-out';
                            return overlay;
                        }

                        window.addEventListener('message', (event) => {
                            if (event.origin !== window.location.origin) {
                            }

                            if (event.data && event.data.type) {
                                if (event.data.type === 'HIGHLIGHT_ELEMENTS') {
                                    clearHighlights('active');
                                    event.data.selectors.forEach(selector => {
                                        try {
                                            const elements = event.source.document.querySelectorAll(selector);
                                            elements.forEach(element => {
                                                const overlay = createHighlightOverlay(element);
                                                overlay.style.border = '2px solid #ff4136';
                                                overlay.style.backgroundColor = 'rgba(255, 65, 54, 0.2)';
                                                event.source.document.body.appendChild(overlay);
                                                activeHighlights.push(overlay);
                                            });
                                        } catch (e) {
                                            console.warn('Invalid selector for highlighting:', selector, e);
                                        }
                                    });
                                } else if (event.data.type === 'HIGHLIGHT_ELEMENTS_HOVER') {
                                    clearHighlights('hover');
                                    event.data.selectors.forEach(selector => {
                                        try {
                                            const elements = event.source.document.querySelectorAll(selector);
                                            elements.forEach(element => {
                                                const overlay = createHighlightOverlay(element);
                                                overlay.style.border = '2px solid #0074d9';
                                                overlay.style.backgroundColor = 'rgba(0, 116, 217, 0.1)';
                                                event.source.document.body.appendChild(overlay);
                                                hoverHighlights.push(overlay);
                                            });
                                        } catch (e) {
                                            console.warn('Invalid selector for highlighting (hover):', selector, e);
                                        }
                                    });
                                } else if (event.data.type === 'CLEAR_HIGHLIGHTS') {
                                    clearHighlights();
                                }
                            }
                        });

                        const observer = new MutationObserver(mutations => {
                            if (mutations.length > 0) {
                                window.parent.postMessage({ type: 'IFRAME_DOM_MUTATED' }, '*');
                                clearHighlights();
                            }
                        });
                        observer.observe(document.body, { childList: true, subtree: true, attributes: true });

                        window.addEventListener('beforeunload', () => {
                             window.parent.postMessage({ type: 'IFRAME_NAVIGATION_START' }, '*');
                        });

                    })();
                `;
                contentWindow.document.body.appendChild(script);
            };

            iframe.onload = () => {
                handleIframeLoad();
                if (iframe.contentDocument) {
                    injectScript();
                }
            };
            if (iframe.contentDocument && iframe.contentDocument.readyState === 'complete') {
                 handleIframeLoad();
                 injectScript();
            }
        }
    }, [iframeRef, auditUrl, handleIframeLoad]);

    return (
        <div className="h-full flex flex-col p-4 sm:p-6 lg:p-8 text-text-primary bg-background-light">
            <header className="mb-6 flex justify-between items-center flex-wrap gap-4">
                <div className="flex items-center">
                    <EyeIcon className="w-8 h-8 text-primary" /><h1 className="text-3xl font-bold ml-3">Automated Accessibility Auditor</h1>
                    <p className="text-text-secondary mt-1 ml-4 hidden md:block">Audit a live URL for accessibility issues and get AI-powered fixes.</p>
                </div>
                <div className="flex gap-2">
                    <button onClick={() => setActivePanel('results')} className={`btn-secondary ${activePanel === 'results' ? 'bg-primary-light text-primary border-primary' : ''}`}>
                        <EyeIcon className="w-5 h-5 mr-1"/> Results
                    </button>
                    <button onClick={() => setActivePanel('history')} className={`btn-secondary ${activePanel === 'history' ? 'bg-primary-light text-primary border-primary' : ''}`}>
                        <HistoryIcon className="w-5 h-5 mr-1"/> History
                    </button>
                    <button onClick={() => setActivePanel('settings')} className={`btn-secondary ${activePanel === 'settings' ? 'bg-primary-light text-primary border-primary' : ''}`}>
                        <SettingsIcon className="w-5 h-5 mr-1"/> Settings
                    </button>
                </div>
            </header>

            <div className="flex gap-2 mb-4">
                <input
                    type="text"
                    value={url}
                    onChange={e => setUrl(e.target.value)}
                    onKeyPress={e => e.key === 'Enter' && handleAudit()}
                    placeholder="https://example.com"
                    className="flex-grow p-2 border border-border-light rounded-md bg-surface-light text-text-primary focus:ring-2 focus:ring-primary focus:border-transparent"
                    disabled={isLoading}
                />
                <button
                    onClick={() => handleAudit()}
                    disabled={isLoading}
                    className="btn-primary px-6 py-2 flex items-center justify-center min-w-[100px]"
                >
                    {isLoading ? <LoadingSpinner size="sm" /> : <RefreshIcon className="w-5 h-5 mr-1"/>}
                    {isLoading ? 'Auditing...' : 'Audit'}
                </button>
            </div>

            <div className="flex-grow grid grid-cols-1 lg:grid-cols-2 gap-6 min-h-0">
                <div className="bg-background border border-border rounded-lg overflow-hidden relative shadow-md">
                    {auditUrl ? (
                        <iframe
                            ref={iframeRef}
                            src={auditUrl}
                            title="Audit Target"
                            className="w-full h-full bg-white border-none"
                            sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals allow-pointer-lock allow-downloads"
                        />
                    ) : (
                        <div className="flex items-center justify-center h-full text-text-secondary">
                            Enter a URL and click 'Audit' to begin.
                        </div>
                    )}
                    {isLoading && (
                        <div className="absolute inset-0 bg-background-light bg-opacity-75 flex items-center justify-center">
                            <LoadingSpinner />
                        </div>
                    )}
                </div>

                <div className="bg-surface p-4 border border-border rounded-lg flex flex-col shadow-md">
                    {activePanel === 'results' && (
                        <>
                            <h3 className="text-lg font-bold mb-3 flex items-center">
                                <CodeIcon className="w-5 h-5 mr-2"/> Audit Results
                                {results && <span className="ml-2 text-sm text-text-secondary">({results.violations.length} violations)</span>}
                            </h3>
                            {results && results.violations.length > 0 && (
                                <div className="flex flex-wrap gap-2 mb-3 items-center">
                                    <MagnifyingGlassIcon className="w-4 h-4 text-text-secondary"/>
                                    <input
                                        type="text"
                                        placeholder="Search issues..."
                                        value={issueSearchTerm}
                                        onChange={e => setIssueSearchTerm(e.target.value)}
                                        className="p-1 border border-border-light rounded-md bg-surface-light text-text-primary text-sm max-w-[150px]"
                                    />
                                    <FilterIcon className="w-4 h-4 text-text-secondary ml-2"/>
                                    <select
                                        value={filterSeverity || ''}
                                        onChange={e => setFilterSeverity(e.target.value || null)}
                                        className="p-1 border border-border-light rounded-md bg-surface-light text-text-primary text-sm"
                                    >
                                        <option value="">All Severities</option>
                                        <option value="critical">Critical</option>
                                        <option value="serious">Serious</option>
                                        <option value="moderate">Moderate</option>
                                        <option value="minor">Minor</option>
                                    </select>
                                    <SortAscendingIcon className="w-4 h-4 text-text-secondary ml-2"/>
                                    <select
                                        value={`${sortOrder.field}-${sortOrder.direction}`}
                                        onChange={e => {
                                            const [field, direction] = e.target.value.split('-');
                                            setSortOrder({ field: field as any, direction: direction as any });
                                        }}
                                        className="p-1 border border-border-light rounded-md bg-surface-light text-text-primary text-sm"
                                    >
                                        <option value="impact-desc">Impact (High to Low)</option>
                                        <option value="impact-asc">Impact (Low to High)</option>
                                        <option value="help-asc">Name (A-Z)</option>
                                        <option value="help-desc">Name (Z-A)</option>
                                    </select>
                                    <button onClick={generateReport} disabled={isGeneratingReport || !results} className="btn-secondary ml-auto py-1 px-3 text-sm flex items-center">
                                        {isGeneratingReport ? <LoadingSpinner size="sm"/> : <DownloadIcon className="w-4 h-4 mr-1"/>}
                                        {isGeneratingReport ? 'Generating...' : 'Generate Report'}
                                    </button>
                                </div>
                            )}

                            <div className="flex-grow overflow-y-auto pr-2 custom-scrollbar">
                                {isLoading && <div className="flex justify-center items-center h-full"><LoadingSpinner/></div>}
                                {results && (!results.violations.length && !isLoading ? <p className="text-text-secondary">No violations found for this page!</p> :
                                    filteredAndSortedViolations.map((v, i) => (
                                        <div
                                            key={v.id + i}
                                            className={`p-3 mb-2 bg-background border rounded-md shadow-sm transition-all duration-200 ${selectedIssue?.id === v.id ? 'border-primary-dark ring-2 ring-primary-light' : 'border-border'}`}
                                            onMouseEnter={() => handleIssueHover(v)}
                                            onMouseLeave={() => handleIssueHover(null)}
                                        >
                                            <div className="flex justify-between items-center cursor-pointer" onClick={() => handleIssueSelect(v)}>
                                                <p className={`font-bold ${severityColors[v.impact]} flex items-center`}>
                                                    {expandedIssues[v.id] ? <ChevronDownIcon className="w-4 h-4 mr-2"/> : <ChevronRightIcon className="w-4 h-4 mr-2"/>}
                                                    {v.help}
                                                </p>
                                                <span className={`text-xs px-2 py-1 rounded-full capitalize ${v.impact === 'critical' ? 'bg-red-100 text-red-800' : v.impact === 'serious' ? 'bg-orange-100 text-orange-800' : v.impact === 'moderate' ? 'bg-yellow-100 text-yellow-800' : 'bg-blue-100 text-blue-800'}`}>
                                                    {v.impact}
                                                </span>
                                            </div>
                                            {expandedIssues[v.id] && (
                                                <div className="mt-2 text-sm border-t border-border-light pt-2">
                                                    <p className="my-1 text-text-secondary">{v.description}</p>
                                                    <div className="my-2">
                                                        <p className="font-semibold text-text-primary">Elements affected:</p>
                                                        <ul className="list-disc list-inside text-xs text-text-secondary max-h-[80px] overflow-y-auto custom-scrollbar bg-background-light p-2 rounded-md">
                                                            {v.nodes.map((node, nodeIdx) => (
                                                                <li key={nodeIdx} className="truncate" title={node.html}>
                                                                    <code>{node.target[0]}</code>: <code>{node.html}</code>
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    </div>
                                                    <div className="flex items-center justify-between mt-3">
                                                        <a href={v.helpUrl} target="_blank" rel="noopener noreferrer" className="text-primary text-xs flex items-center hover:underline">
                                                            Learn More <ArrowRightIcon className="w-3 h-3 ml-1"/>
                                                        </a>
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); handleGetFix(v); }}
                                                            disabled={!!isLoadingAi && isLoadingAi !== v.id}
                                                            className="text-xs flex items-center gap-1 text-primary font-semibold btn-secondary py-1 px-2 group"
                                                        >
                                                            <SparklesIcon className={`w-4 h-4 ${isLoadingAi === v.id ? 'animate-pulse' : ''}`}/>
                                                            {isLoadingAi === v.id ? 'Getting fix...' : 'Ask AI for a fix'}
                                                        </button>
                                                    </div>
                                                    {aiFixes[v.id] && (
                                                        <div className="mt-4 text-xs border-t border-border-light pt-3">
                                                            <h4 className="font-semibold mb-2">AI Suggestion:</h4>
                                                            <MarkdownRenderer content={aiFixes[v.id]} className="bg-background-light p-2 rounded-md overflow-x-auto"/>
                                                            {aiInteractionHistory[v.id] && aiInteractionHistory[v.id].length > 0 && (
                                                                <div className="mt-2 text-right">
                                                                    <button onClick={() => { setAiIssueContext(v); setIsAiDialogVisible(true); }} className="text-xs text-primary hover:underline">
                                                                        Continue conversation
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}
                                {reportData && (
                                    <div className="mt-4 p-3 bg-blue-50 border border-blue-200 text-blue-800 rounded-md">
                                        <p className="font-semibold mb-2 flex items-center">
                                            <DownloadIcon className="w-4 h-4 mr-2"/>Report Generated:
                                        </p>
                                        <p className="text-sm mb-2">Click below to download your accessibility audit report in {settings.reportFormat.toUpperCase()} format.</p>
                                        <button onClick={downloadReport} className="btn-primary py-1 px-3 text-sm flex items-center">
                                            Download {settings.reportFormat.toUpperCase()}
                                        </button>
                                    </div>
                                )}
                                {reportGenerationError && (
                                    <div className="mt-4 p-3 bg-red-50 border border-red-200 text-red-800 rounded-md">
                                        <p className="font-semibold flex items-center">
                                            <XIcon className="w-4 h-4 mr-2"/>Report Error:
                                        </p>
                                        <p className="text-sm">{reportGenerationError}</p>
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {activePanel === 'history' && (
                        <>
                            <h3 className="text-lg font-bold mb-3 flex items-center">
                                <HistoryIcon className="w-5 h-5 mr-2"/> Audit History
                                <span className="ml-2 text-sm text-text-secondary">({auditHistory.length} entries)</span>
                            </h3>
                            <div className="flex-grow overflow-y-auto pr-2 custom-scrollbar">
                                {auditHistory.length === 0 ? (
                                    <p className="text-text-secondary">No audit history yet. Run an audit to save it here.</p>
                                ) : (
                                    auditHistory.map(entry => (
                                        <div key={entry.id} className="p-3 mb-2 bg-background border border-border rounded-md flex justify-between items-center shadow-sm">
                                            <div>
                                                <p className="font-bold text-text-primary">{entry.title}</p>
                                                <p className="text-sm text-text-secondary">
                                                    {new Date(entry.timestamp).toLocaleString()} -
                                                    <span className={`ml-1 capitalize ${entry.status === 'completed' ? 'text-green-600' : entry.status === 'failed' ? 'text-red-600' : 'text-yellow-600'}`}>
                                                        {entry.status}
                                                    </span>
                                                    {entry.status === 'completed' && ` (${entry.results.violations.length} violations)`}
                                                </p>
                                            </div>
                                            <div className="flex gap-2">
                                                <button onClick={() => handleLoadHistoryEntry(entry)} className="btn-secondary py-1 px-3 text-sm">
                                                    Load
                                                </button>
                                                <button onClick={() => handleDeleteHistoryEntry(entry.id)} className="btn-tertiary text-red-600 py-1 px-3 text-sm">
                                                    Delete
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </>
                    )}

                    {activePanel === 'settings' && (
                        <>
                            <h3 className="text-lg font-bold mb-3 flex items-center">
                                <SettingsIcon className="w-5 h-5 mr-2"/> Settings
                            </h3>
                            <div className="flex-grow overflow-y-auto pr-2 custom-scrollbar space-y-4">
                                <div className="p-3 bg-background border border-border rounded-md shadow-sm">
                                    <h4 className="font-semibold mb-2">General</h4>
                                    <label className="flex items-center mb-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={settings.highlightOnHover}
                                            onChange={() => handleToggleSetting('highlightOnHover')}
                                            className="form-checkbox h-4 w-4 text-primary rounded"
                                        />
                                        <span className="ml-2 text-sm text-text-primary">Highlight elements on hover</span>
                                    </label>
                                    <label className="flex items-center mb-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={settings.autoAuditOnLoad}
                                            onChange={() => handleToggleSetting('autoAuditOnLoad')}
                                            className="form-checkbox h-4 w-4 text-primary rounded"
                                        />
                                        <span className="ml-2 text-sm text-text-primary">Automatically audit after page load</span>
                                    </label>
                                    <div>
                                        <label htmlFor="maxHistoryItems" className="block text-sm font-medium text-text-secondary mb-1">Max History Items:</label>
                                        <input
                                            id="maxHistoryItems"
                                            type="number"
                                            value={settings.maxHistoryItems}
                                            onChange={e => handleSettingChange('maxHistoryItems', Math.max(1, parseInt(e.target.value) || 1))}
                                            min="1"
                                            className="p-2 border border-border-light rounded-md bg-surface-light text-text-primary w-24 text-sm"
                                        />
                                    </div>
                                </div>

                                <div className="p-3 bg-background border border-border rounded-md shadow-sm">
                                    <h4 className="font-semibold mb-2">AI Fixes</h4>
                                    <div>
                                        <label htmlFor="aiFixDetailLevel" className="block text-sm font-medium text-text-secondary mb-1">AI Fix Detail Level:</label>
                                        <select
                                            id="aiFixDetailLevel"
                                            value={settings.aiFixDetailLevel}
                                            onChange={e => handleSettingChange('aiFixDetailLevel', e.target.value)}
                                            className="p-2 border border-border-light rounded-md bg-surface-light text-text-primary w-full text-sm"
                                        >
                                            <option value="concise">Concise (brief fix description)</option>
                                            <option value="detailed">Detailed (description + code example)</option>
                                            <option value="code-only">Code Only (just the code snippet)</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="p-3 bg-background border border-border rounded-md shadow-sm">
                                    <h4 className="font-semibold mb-2">Reporting</h4>
                                    <div>
                                        <label htmlFor="reportFormat" className="block text-sm font-medium text-text-secondary mb-1">Report Format:</label>
                                        <select
                                            id="reportFormat"
                                            value={settings.reportFormat}
                                            onChange={e => handleSettingChange('reportFormat', e.target.value)}
                                            className="p-2 border border-border-light rounded-md bg-surface-light text-text-primary w-full text-sm"
                                        >
                                            <option value="html">HTML (Formatted Document)</option>
                                            <option value="json">JSON (Raw Data)</option>
                                            <option value="csv">CSV (Spreadsheet Compatible)</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="p-3 bg-background border border-border rounded-md shadow-sm">
                                    <h4 className="font-semibold mb-2">Audit Ruleset</h4>
                                    <div>
                                        <label htmlFor="auditRuleset" className="block text-sm font-medium text-text-secondary mb-1">Audit Standard:</label>
                                        <select
                                            id="auditRuleset"
                                            value={settings.auditRuleset}
                                            onChange={e => handleSettingChange('auditRuleset', e.target.value)}
                                            className="p-2 border border-border-light rounded-md bg-surface-light text-text-primary w-full text-sm"
                                        >
                                            <option value="standard">Standard (WCAG 2.0 A & AA)</option>
                                            <option value="WCAG21A">WCAG 2.1 Level A</option>
                                            <option value="WCAG21AA">WCAG 2.1 Level AA</option>
                                            <option value="WCAG21AAA">WCAG 2.1 Level AAA</option>
                                            <option value="custom">Custom Rules</option>
                                        </select>
                                    </div>
                                    {settings.auditRuleset === 'custom' && (
                                        <div className="mt-4 border-t border-border-light pt-4">
                                            <h5 className="font-semibold mb-2 text-text-primary flex justify-between items-center">
                                                Custom Axe Rules
                                                <button onClick={() => setIsAddingCustomRule(prev => !prev)} className="btn-secondary py-1 px-2 text-xs flex items-center">
                                                    {isAddingCustomRule ? <XIcon className="w-3 h-3 mr-1"/> : <PlusIcon className="w-3 h-3 mr-1"/>}
                                                    {isAddingCustomRule ? 'Cancel' : 'Add Rule'}
                                                </button>
                                            </h5>
                                            {isAddingCustomRule && (
                                                <div className="flex gap-2 mb-3">
                                                    <input
                                                        type="text"
                                                        value={customRuleInput}
                                                        onChange={e => setCustomRuleInput(e.target.value)}
                                                        placeholder="Enter axe-core rule ID (e.g., color-contrast)"
                                                        className="flex-grow p-2 border border-border-light rounded-md bg-surface-light text-text-primary text-sm"
                                                        onKeyPress={e => e.key === 'Enter' && handleAddCustomRule()}
                                                    />
                                                    <button onClick={handleAddCustomRule} className="btn-primary py-2 px-3 text-sm">Add</button>
                                                </div>
                                            )}
                                            {settings.customAuditRules.length === 0 ? (
                                                <p className="text-sm text-text-secondary italic">No custom rules added. Add axe-core rule IDs above.</p>
                                            ) : (
                                                <ul className="space-y-1">
                                                    {settings.customAuditRules.map(rule => (
                                                        <li key={rule} className="flex items-center justify-between bg-background-light p-2 rounded-md text-sm">
                                                            <span>{rule}</span>
                                                            <button onClick={() => handleRemoveCustomRule(rule)} className="text-red-500 hover:text-red-700">
                                                                <XIcon className="w-4 h-4"/>
                                                            </button>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {isAiDialogVisible && aiIssueContext && (
                <div className="fixed inset-0 bg-background-dark bg-opacity-75 flex items-center justify-center p-4 z-50">
                    <div className="bg-surface rounded-lg shadow-xl w-full max-w-2xl flex flex-col max-h-[90vh]">
                        <div className="flex justify-between items-center p-4 border-b border-border-light">
                            <h3 className="text-xl font-bold">AI Assistant for Issue: {aiIssueContext.help}</h3>
                            <button onClick={() => { setIsAiDialogVisible(false); setAiIssueContext(null); setAiInteractionHistory({}); }} className="text-text-secondary hover:text-text-primary">
                                <XIcon className="w-6 h-6"/>
                            </button>
                        </div>
                        <div ref={aiChatRef} className="flex-grow p-4 overflow-y-auto custom-scrollbar space-y-4">
                            {aiInteractionHistory[aiIssueContext.id]?.map((interaction, index) => (
                                <div key={index}>
                                    <div className="flex justify-end mb-2">
                                        <div className="bg-primary-light text-primary p-3 rounded-lg max-w-[80%] break-words">
                                            <p className="font-semibold">You:</p>
                                            <MarkdownRenderer content={interaction.prompt} className="text-sm"/>
                                        </div>
                                    </div>
                                    <div className="flex justify-start mb-2">
                                        <div className="bg-background-light p-3 rounded-lg max-w-[80%] break-words">
                                            <p className="font-semibold text-text-primary">AI Assistant:</p>
                                            {interaction.response === '...' ? (
                                                <div className="flex items-center text-text-secondary"><LoadingSpinner size="xs" /> <span className="ml-2">Thinking...</span></div>
                                            ) : (
                                                <MarkdownRenderer content={interaction.response} className="text-sm"/>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ))}
                            {!aiInteractionHistory[aiIssueContext.id] && (
                                <div className="text-center text-text-secondary italic">
                                    Start a conversation with the AI about this issue.
                                </div>
                            )}
                            {isLoadingAi === aiIssueContext.id && aiInteractionHistory[aiIssueContext.id] && aiInteractionHistory[aiIssueContext.id][aiInteractionHistory[aiIssueContext.id].length -1]?.response === '...' && (
                                <div className="flex justify-start">
                                    <div className="bg-background-light p-3 rounded-lg max-w-[80%] flex items-center text-text-secondary">
                                        <LoadingSpinner size="xs" /> <span className="ml-2">AI is typing...</span>
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="p-4 border-t border-border-light flex gap-2">
                            <input
                                type="text"
                                value={currentAiPrompt}
                                onChange={e => setCurrentAiPrompt(e.target.value)}
                                onKeyPress={e => e.key === 'Enter' && handleSendAiPrompt(aiIssueContext, currentAiPrompt)}
                                placeholder="Ask for more details, alternative fixes, or code examples..."
                                className="flex-grow p-2 border border-border-light rounded-md bg-surface-light text-text-primary"
                                disabled={!!isLoadingAi}
                            />
                            <button
                                onClick={() => handleSendAiPrompt(aiIssueContext, currentAiPrompt)}
                                disabled={!!isLoadingAi || !currentAiPrompt.trim()}
                                className="btn-primary py-2 px-4"
                            >
                                Send
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};