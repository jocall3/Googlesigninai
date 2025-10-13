import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { FeatureDock } from './FeatureDock.tsx';
import { Window } from './Window.tsx';
import { Taskbar } from '././Taskbar.tsx';
import { ALL_FEATURES } from '../features/index.ts';
import type { Feature, ViewType } from '../../types.ts';
import { ActionManager } from '../ActionManager.tsx';

interface WindowState {
  id: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  zIndex: number;
  isMinimized: boolean;
  isMaximized: boolean;
  snapRegion?: 'left' | 'right' | 'top' | 'bottom' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'none';
  prevSize?: { width: number; height: number };
  prevPosition?: { x: number; y: number };
  workspaceId: string;
  lastActivity: number;
  titleOverride?: string;
  iconOverride?: string;
  isResizable: boolean;
  isMovable: boolean;
  canClose: boolean;
  canMinimize: boolean;
  canMaximize: boolean;
}

interface Workspace {
  id: string;
  name: string;
  background: string;
  theme: 'light' | 'dark' | 'custom';
  accentColor: string;
  wallpaperPath?: string;
}

interface ContextMenuItem {
  id: string;
  label: string;
  action: (data?: any) => void;
  icon?: string;
  shortcut?: string;
  isVisible?: (data?: any) => boolean;
  isDisabled?: (data?: any) => boolean;
  subItems?: ContextMenuItem[];
}

interface SystemMetrics {
  cpuUsage: number;
  memoryUsage: number;
  networkActivity: number;
  diskIO: number;
  uptime: number;
  batteryLevel: number;
  temperature: number;
  fanSpeed: number;
  processCount: number;
  threadCount: number;
  handleCount: number;
  gpuUsage: number;
  gpuMemory: number;
}

const Z_INDEX_BASE = 10;
const DEFAULT_WORKSPACE_ID = 'workspace-1';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

const debounce = (func: Function, delay: number) => {
    let timeout: NodeJS.Timeout;
    return function (...args: any[]) {
        const context = this;
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(context, args), delay);
    };
};

const throttle = (func: Function, limit: number) => {
    let inThrottle: boolean;
    return function (...args: any[]) {
        const context = this;
        if (!inThrottle) {
            func.apply(context, args);
            inThrottle = true;
            setTimeout(() => (inThrottle = false), limit);
        }
    };
};

const getDesktopDimensions = (element: HTMLElement | null) => {
  if (!element) return { width: window.innerWidth, height: window.innerHeight };
  const rect = element.getBoundingClientRect();
  return { width: rect.width, height: rect.height };
};

const calculateSnapPosition = (desktopWidth: number, desktopHeight: number, region: WindowState['snapRegion']) => {
  const windowPadding = 8;
  switch (region) {
    case 'left':
      return { x: windowPadding, y: windowPadding, width: desktopWidth / 2 - windowPadding * 2, height: desktopHeight - windowPadding * 2 };
    case 'right':
      return { x: desktopWidth / 2 + windowPadding, y: windowPadding, width: desktopWidth / 2 - windowPadding * 2, height: desktopHeight - windowPadding * 2 };
    case 'top':
      return { x: windowPadding, y: windowPadding, width: desktopWidth - windowPadding * 2, height: desktopHeight / 2 - windowPadding * 2 };
    case 'bottom':
      return { x: windowPadding, y: desktopHeight / 2 + windowPadding, width: desktopWidth - windowPadding * 2, height: desktopHeight / 2 - windowPadding * 2 };
    case 'top-left':
      return { x: windowPadding, y: windowPadding, width: desktopWidth / 2 - windowPadding * 2, height: desktopHeight / 2 - windowPadding * 2 };
    case 'top-right':
      return { x: desktopWidth / 2 + windowPadding, y: windowPadding, width: desktopWidth / 2 - windowPadding * 2, height: desktopHeight / 2 - windowPadding * 2 };
    case 'bottom-left':
      return { x: windowPadding, y: desktopHeight / 2 + windowPadding, width: desktopWidth / 2 - windowPadding * 2, height: desktopHeight / 2 - windowPadding * 2 };
    case 'bottom-right':
      return { x: desktopWidth / 2 + windowPadding, y: desktopHeight / 2 + windowPadding, width: desktopWidth / 2 - windowPadding * 2, height: desktopHeight / 2 - windowPadding * 2 };
    case 'none':
    default:
      return null;
  }
};

const generateUniqueId = (prefix: string = 'id') => `${prefix}-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`;

const getClosestSnapRegion = (x: number, y: number, width: number, height: number, desktopWidth: number, desktopHeight: number) => {
  const threshold = 30;
  const edgeZone = 10;
  if (x < edgeZone) {
    if (y < edgeZone) return 'top-left';
    if (y > desktopHeight - edgeZone - height) return 'bottom-left';
    return 'left';
  }
  if (x > desktopWidth - edgeZone - width) {
    if (y < edgeZone) return 'top-right';
    if (y > desktopHeight - edgeZone - height) return 'bottom-right';
    return 'right';
  }
  if (y < edgeZone) return 'top';
  if (y > desktopHeight - edgeZone - height) return 'bottom';
  return 'none';
};

const formatUptime = (seconds: number) => {
  const days = Math.floor(seconds / (3600 * 24));
  seconds %= (3600 * 24);
  const hours = Math.floor(seconds / 3600);
  seconds %= 3600;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${days > 0 ? `${days}d ` : ''}${hours > 0 ? `${hours}h ` : ''}${minutes > 0 ? `${minutes}m ` : ''}${remainingSeconds}s`.trim();
};

const initialWorkspaces: Workspace[] = [
  { id: DEFAULT_WORKSPACE_ID, name: 'Workspace 1', background: 'bg-gradient-to-br from-indigo-900 to-purple-800', theme: 'dark', accentColor: '#3b82f6', wallpaperPath: 'url(/assets/wallpaper1.jpg)' },
  { id: generateUniqueId('ws'), name: 'Workspace 2', background: 'bg-gradient-to-br from-blue-800 to-teal-700', theme: 'dark', accentColor: '#ef4444', wallpaperPath: 'url(/assets/wallpaper2.jpg)' },
  { id: generateUniqueId('ws'), name: 'Workspace 3', background: 'bg-gradient-to-br from-green-800 to-lime-600', theme: 'light', accentColor: '#22c55e', wallpaperPath: 'url(/assets/wallpaper3.jpg)' },
  { id: generateUniqueId('ws'), name: 'Workspace 4', background: 'bg-gradient-to-br from-red-800 to-orange-700', theme: 'dark', accentColor: '#eab308', wallpaperPath: 'url(/assets/wallpaper4.jpg)' },
];

export const DesktopView: React.FC<{ openFeatureId?: string, onNavigate: (view: ViewType, props?: any) => void; }> = ({ openFeatureId, onNavigate }) => {
    const desktopRef = useRef<HTMLDivElement>(null);
    const [windows, setWindows] = useState<Record<string, WindowState>>({});
    const [activeId, setActiveId] = useState<string | null>(null);
    const [nextZIndex, setNextZIndex] = useState(Z_INDEX_BASE);
    const [workspaces, setWorkspaces] = useState<Workspace[]>(initialWorkspaces);
    const [currentWorkspaceId, setCurrentWorkspaceId] = useState(DEFAULT_WORKSPACE_ID);
    const [desktopContextMenu, setDesktopContextMenu] = useState<{ visible: boolean; x: number; y: number; } | null>(null);
    const [windowContextMenu, setWindowContextMenu] = useState<{ visible: boolean; x: number; y: number; windowId: string; } | null>(null);
    const [systemMetrics, setSystemMetrics] = useState<SystemMetrics>({
      cpuUsage: 0, memoryUsage: 0, networkActivity: 0, diskIO: 0, uptime: 0,
      batteryLevel: 100, temperature: 45, fanSpeed: 2000, processCount: 150,
      threadCount: 2000, handleCount: 50000, gpuUsage: 0, gpuMemory: 0,
    });
    const [isSnappingEnabled, setIsSnappingEnabled] = useState(true);
    const [isMultiMonitorMode, setIsMultiMonitorMode] = useState(false);
    const [monitorConfigurations, setMonitorConfigurations] = useState<any[]>([]);
    const [showSystemMetricsOverlay, setShowSystemMetricsOverlay] = useState(false);
    const [showWorkspaceSwitcherOverlay, setShowWorkspaceSwitcherOverlay] = useState(false);
    const [desktopTheme, setDesktopTheme] = useState<'light' | 'dark' | 'system'>('system');
    const [colorScheme, setColorScheme] = useState<'default' | 'blue' | 'green' | 'red'>('default');
    const [dynamicWallpaperEnabled, setDynamicWallpaperEnabled] = useState(false);
    const [systemTime, setSystemTime] = useState(new Date());
    const [notificationQueue, setNotificationQueue] = useState<any[]>([]);
    const [inputMethod, setInputMethod] = useState<'keyboard' | 'voice' | 'touch'>('keyboard');
    const [screenBrightness, setScreenBrightness] = useState(100);
    const [volumeLevel, setVolumeLevel] = useState(50);
    const [microphoneMuted, setMicrophoneMuted] = useState(false);
    const [cameraActive, setCameraActive] = useState(false);
    const [focusModeEnabled, setFocusModeEnabled] = useState(false);
    const [activeNotifications, setActiveNotifications] = useState<any[]>([]);
    const [clipboardHistory, setClipboardHistory] = useState<string[]>([]);
    const [isDarkMode, setIsDarkMode] = useState(true);

    useEffect(() => {
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        setIsDarkMode(mediaQuery.matches);
        const handleChange = (e: MediaQueryListEvent) => setIsDarkMode(e.matches);
        mediaQuery.addEventListener('change', handleChange);
        return () => mediaQuery.removeEventListener('change', handleChange);
    }, []);

    const currentWorkspace = useMemo(() => workspaces.find(ws => ws.id === currentWorkspaceId) || workspaces[0], [currentWorkspaceId, workspaces]);
    const currentTheme = useMemo(() => {
        if (desktopTheme === 'system') {
            return isDarkMode ? 'dark' : 'light';
        }
        return desktopTheme;
    }, [desktopTheme, isDarkMode]);

    const calculateDesktopRect = useCallback(() => {
        if (!desktopRef.current) return { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
        const rect = desktopRef.current.getBoundingClientRect();
        const taskbarHeight = 64;
        const dockWidth = 96;
        return {
            x: rect.x + dockWidth,
            y: rect.y,
            width: rect.width - dockWidth,
            height: rect.height - taskbarHeight,
        };
    }, []);

    const openWindow = useCallback((featureId: string, initialPosition?: { x: number; y: number }, initialSize?: { width: number; height: number }) => {
        if (!featureId) return;
        const newZIndex = nextZIndex + 1;
        setNextZIndex(newZIndex);
        setActiveId(featureId);

        setWindows(prev => {
            const existingWindow = prev[featureId];
            if (existingWindow) {
                return {
                    ...prev,
                    [featureId]: {
                        ...existingWindow,
                        isMinimized: false,
                        zIndex: newZIndex,
                        workspaceId: currentWorkspaceId,
                        lastActivity: Date.now(),
                    }
                };
            }

            const desktopRect = calculateDesktopRect();
            const openWindowsCount = Object.values(prev).filter(w => !w.isMinimized && w.workspaceId === currentWorkspaceId).length;
            const defaultWidth = initialSize?.width || 800;
            const defaultHeight = initialSize?.height || 600;
            const defaultX = initialPosition?.x || (desktopRect.x + 50 + (openWindowsCount % 5) * 30);
            const defaultY = initialPosition?.y || (desktopRect.y + 50 + (openWindowsCount % 5) * 30);

            const newWindow: WindowState = {
                id: featureId,
                position: { x: clamp(defaultX, desktopRect.x, desktopRect.x + desktopRect.width - defaultWidth), y: clamp(defaultY, desktopRect.y, desktopRect.y + desktopRect.height - defaultHeight) },
                size: { width: defaultWidth, height: defaultHeight },
                zIndex: newZIndex,
                isMinimized: false,
                isMaximized: false,
                workspaceId: currentWorkspaceId,
                lastActivity: Date.now(),
                isResizable: true,
                isMovable: true,
                canClose: true,
                canMinimize: true,
                canMaximize: true,
            };
            return { ...prev, [featureId]: newWindow };
        });
    }, [nextZIndex, currentWorkspaceId, calculateDesktopRect]);

    useEffect(() => {
        if(openFeatureId) {
            openWindow(openFeatureId);
            onNavigate('dashboard', {});
        }
    }, [openFeatureId, openWindow, onNavigate]);

    const closeWindow = useCallback((id: string) => {
        setWindows(prev => {
            const newState = { ...prev };
            delete newState[id];
            return newState;
        });
        if (activeId === id) {
            const visibleWindowsInCurrentWorkspace = Object.values(windows)
                .filter(w => w.workspaceId === currentWorkspaceId && !w.isMinimized && w.id !== id)
                .sort((a, b) => b.zIndex - a.zIndex);
            setActiveId(visibleWindowsInCurrentWorkspace.length > 0 ? visibleWindowsInCurrentWorkspace[0].id : null);
        }
    }, [activeId, windows, currentWorkspaceId]);

    const minimizeWindow = useCallback((id: string) => {
        setWindows(prev => ({
            ...prev,
            [id]: { ...prev[id], isMinimized: true }
        }));
        if (activeId === id) {
            const visibleWindowsInCurrentWorkspace = Object.values(windows)
                .filter(w => w.workspaceId === currentWorkspaceId && !w.isMinimized && w.id !== id)
                .sort((a, b) => b.zIndex - a.zIndex);
            setActiveId(visibleWindowsInCurrentWorkspace.length > 0 ? visibleWindowsInCurrentWorkspace[0].id : null);
        }
    }, [activeId, windows, currentWorkspaceId]);

    const maximizeWindow = useCallback((id: string) => {
        setWindows(prev => {
            const targetWindow = prev[id];
            if (!targetWindow || !targetWindow.canMaximize) return prev;

            const desktopRect = calculateDesktopRect();
            if (targetWindow.isMaximized) {
                return {
                    ...prev,
                    [id]: {
                        ...targetWindow,
                        position: targetWindow.prevPosition || { x: 50, y: 50 },
                        size: targetWindow.prevSize || { width: 800, height: 600 },
                        isMaximized: false,
                        snapRegion: 'none',
                    }
                };
            } else {
                return {
                    ...prev,
                    [id]: {
                        ...targetWindow,
                        prevPosition: targetWindow.position,
                        prevSize: targetWindow.size,
                        position: { x: desktopRect.x, y: desktopRect.y },
                        size: { width: desktopRect.width, height: desktopRect.height },
                        isMaximized: true,
                        snapRegion: 'none',
                    }
                };
            }
        });
        focusWindow(id);
    }, [calculateDesktopRect, focusWindow]);

    const snapWindow = useCallback((id: string, region: WindowState['snapRegion']) => {
        setWindows(prev => {
            const targetWindow = prev[id];
            if (!targetWindow || !targetWindow.isResizable) return prev;

            const desktopRect = calculateDesktopRect();
            const snapDimensions = calculateSnapPosition(desktopRect.width, desktopRect.height, region);

            if (snapDimensions) {
                return {
                    ...prev,
                    [id]: {
                        ...targetWindow,
                        prevPosition: targetWindow.position,
                        prevSize: targetWindow.size,
                        position: { x: desktopRect.x + snapDimensions.x, y: desktopRect.y + snapDimensions.y },
                        size: snapDimensions,
                        isMaximized: false,
                        snapRegion: region,
                    }
                };
            }
            return prev;
        });
        focusWindow(id);
    }, [calculateDesktopRect, focusWindow]);

    const focusWindow = useCallback((id: string) => {
        if (id === activeId) return;
        const newZIndex = nextZIndex + 1;
        setNextZIndex(newZIndex);
        setActiveId(id);
        setWindows(prev => ({
            ...prev,
            [id]: { ...prev[id], zIndex: newZIndex, isMinimized: false, lastActivity: Date.now() }
        }));
    }, [activeId, nextZIndex]);
    
    const updateWindowState = useCallback((id: string, updates: Partial<WindowState>) => {
        setWindows(prev => {
            const current = prev[id];
            if (!current) return prev;

            let updatedWindow = { ...current, ...updates };

            const desktopRect = calculateDesktopRect();

            if (updates.position || updates.size) {
                const newX = updatedWindow.position.x;
                const newY = updatedWindow.position.y;
                const newWidth = updatedWindow.size.width;
                const newHeight = updatedWindow.size.height;

                const snappedState = (updatedWindow.snapRegion !== 'none' && updatedWindow.snapRegion !== undefined);
                const maximizedState = updatedWindow.isMaximized;

                if (!maximizedState && !snappedState && updates.position) {
                    const snapRegionDetected = getClosestSnapRegion(
                        newX - desktopRect.x,
                        newY - desktopRect.y,
                        newWidth,
                        newHeight,
                        desktopRect.width,
                        desktopRect.height
                    );

                    if (isSnappingEnabled && snapRegionDetected !== 'none' && updatedWindow.snapRegion !== snapRegionDetected) {
                        const snapResult = calculateSnapPosition(desktopRect.width, desktopRect.height, snapRegionDetected);
                        if (snapResult) {
                            updatedWindow = {
                                ...updatedWindow,
                                prevPosition: current.position,
                                prevSize: current.size,
                                position: { x: desktopRect.x + snapResult.x, y: desktopRect.y + snapResult.y },
                                size: snapResult,
                                isMaximized: false,
                                snapRegion: snapRegionDetected,
                            };
                        }
                    } else if (updatedWindow.snapRegion !== 'none' && (!isSnappingEnabled || snapRegionDetected === 'none')) {
                        updatedWindow.snapRegion = 'none';
                    }
                } else if (maximizedState && updates.position) {
                    updatedWindow.isMaximized = false;
                    updatedWindow.snapRegion = 'none';
                    if (current.prevPosition) {
                         updatedWindow.position = { x: newX, y: current.prevPosition.y }; // restore Y and use new X
                         updatedWindow.size = current.prevSize || { width: 800, height: 600 };
                    }
                } else if (snappedState && updates.position && updatedWindow.snapRegion !== 'none') {
                    updatedWindow.snapRegion = 'none';
                    if (current.prevPosition) {
                         updatedWindow.position = { x: newX, y: current.prevPosition.y };
                         updatedWindow.size = current.prevSize || { width: 800, height: 600 };
                    }
                }

                updatedWindow.position = {
                    x: clamp(updatedWindow.position.x, desktopRect.x, desktopRect.x + desktopRect.width - updatedWindow.size.width),
                    y: clamp(updatedWindow.position.y, desktopRect.y, desktopRect.y + desktopRect.height - updatedWindow.size.height),
                };
            }

            return {
                ...prev,
                [id]: updatedWindow
            };
        });
    }, [isSnappingEnabled, calculateDesktopRect]);

    const addWorkspace = useCallback(() => {
        setWorkspaces(prev => {
            const newWorkspace = {
                id: generateUniqueId('ws'),
                name: `Workspace ${prev.length + 1}`,
                background: `bg-${['cyan', 'pink', 'amber', 'emerald'][prev.length % 4]}-900`,
                theme: 'dark',
                accentColor: '#3b82f6',
                wallpaperPath: `url(/assets/wallpaper${(prev.length % 4) + 1}.jpg)`,
            };
            return [...prev, newWorkspace];
        });
    }, []);

    const removeWorkspace = useCallback((id: string) => {
        setWorkspaces(prev => {
            if (prev.length <= 1) return prev;
            const newWorkspaces = prev.filter(ws => ws.id !== id);
            let newCurrentWorkspaceId = currentWorkspaceId;
            if (currentWorkspaceId === id) {
                newCurrentWorkspaceId = newWorkspaces[0].id;
                setCurrentWorkspaceId(newCurrentWorkspaceId);
            }
            setWindows(currentWindows => {
                const updatedWindows = { ...currentWindows };
                for (const windowId in updatedWindows) {
                    if (updatedWindows[windowId].workspaceId === id) {
                        updatedWindows[windowId].workspaceId = newCurrentWorkspaceId;
                        updatedWindows[windowId].isMinimized = false;
                    }
                }
                return updatedWindows;
            });
            return newWorkspaces;
        });
    }, [currentWorkspaceId]);

    const switchWorkspace = useCallback((id: string) => {
        if (id === currentWorkspaceId) return;
        setCurrentWorkspaceId(id);
        setActiveId(null);
        setDesktopContextMenu(null);
        setWindowContextMenu(null);
        const windowsInNewWorkspace = Object.values(windows).filter(w => w.workspaceId === id && !w.isMinimized);
        if (windowsInNewWorkspace.length > 0) {
            const mostRecent = windowsInNewWorkspace.reduce((prev, curr) => (prev.lastActivity > curr.lastActivity ? prev : curr));
            focusWindow(mostRecent.id);
        }
    }, [currentWorkspaceId, windows, focusWindow]);

    const moveWindowToWorkspace = useCallback((windowId: string, targetWorkspaceId: string) => {
        setWindows(prev => {
            if (!prev[windowId]) return prev;
            return {
                ...prev,
                [windowId]: { ...prev[windowId], workspaceId: targetWorkspaceId, isMinimized: false }
            };
        });
        if (targetWorkspaceId === currentWorkspaceId) {
            focusWindow(windowId);
        } else if (activeId === windowId) {
            setActiveId(null);
        }
    }, [currentWorkspaceId, focusWindow, activeId]);

    useEffect(() => {
        const interval = setInterval(() => {
            setSystemMetrics(prev => ({
                cpuUsage: clamp(Math.random() * 100, 0, 100),
                memoryUsage: clamp(Math.random() * 1024 * 8, 0, 1024 * 8),
                networkActivity: clamp(Math.random() * 100, 0, 100),
                diskIO: clamp(Math.random() * 500, 0, 500),
                uptime: prev.uptime + 1,
                batteryLevel: clamp(prev.batteryLevel + (Math.random() > 0.5 ? 0.1 : -0.1), 0, 100),
                temperature: clamp(40 + Math.random() * 20, 30, 90),
                fanSpeed: clamp(1500 + Math.random() * 1000, 1000, 5000),
                processCount: clamp(100 + Math.floor(Math.random() * 50), 50, 300),
                threadCount: clamp(1500 + Math.floor(Math.random() * 1000), 1000, 5000),
                handleCount: clamp(40000 + Math.floor(Math.random() * 20000), 30000, 100000),
                gpuUsage: clamp(Math.random() * 100, 0, 100),
                gpuMemory: clamp(Math.random() * 4096, 0, 4096),
            }));
            setSystemTime(new Date());
        }, 1000);
        return () => clearInterval(interval);
    }, []);

    const handleDesktopRightClick = useCallback((event: React.MouseEvent) => {
        event.preventDefault();
        setDesktopContextMenu({ visible: true, x: event.clientX, y: event.clientY });
        setWindowContextMenu(null);
    }, []);

    const closeAllContextMenus = useCallback(() => {
      setDesktopContextMenu(null);
      setWindowContextMenu(null);
    }, []);

    const desktopMenuItems: ContextMenuItem[] = useMemo(() => [
        { id: 'add-widget', label: 'Add Widget', action: () => console.log('Simulated action: Add Widget') },
        { id: 'change-wallpaper', label: 'Change Wallpaper', action: () => console.log('Simulated action: Change Wallpaper') },
        { id: 'desktop-settings', label: 'Desktop Settings', action: () => openWindow('desktop-settings-feature-id') },
        { id: 'arrange-icons', label: 'Arrange Icons', action: () => console.log('Simulated action: Arrange Icons') },
        { id: 'add-workspace', label: 'Add Workspace', action: addWorkspace },
        { id: 'toggle-snapping', label: `Snapping: ${isSnappingEnabled ? 'On' : 'Off'}`, action: () => setIsSnappingEnabled(prev => !prev) },
        { id: 'view-metrics', label: 'View System Metrics', action: () => setShowSystemMetricsOverlay(prev => !prev) },
        { id: 'show-workspaces', label: 'Show Workspaces', action: () => setShowWorkspaceSwitcherOverlay(prev => !prev) },
        { id: 'theme-mode', label: `Theme: ${desktopTheme}`, shortcut: 'sub-menu',
          subItems: [
            { id: 'theme-light', label: 'Light', action: () => setDesktopTheme('light') },
            { id: 'theme-dark', label: 'Dark', action: () => setDesktopTheme('dark') },
            { id: 'theme-system', label: 'System', action: () => setDesktopTheme('system') },
          ]
        },
        { id: 'refresh', label: 'Refresh', action: () => window.location.reload() },
        { id: 'shutdown', label: 'Shutdown', action: () => console.log('Simulated action: Initiating Shutdown') },
        { id: 'restart', label: 'Restart', action: () => console.log('Simulated action: Initiating Restart') },
        { id: 'lock', label: 'Lock Screen', action: () => console.log('Simulated action: Lock Screen') },
    ], [addWorkspace, isSnappingEnabled, openWindow, desktopTheme]);

    const handleWindowRightClick = useCallback((event: React.MouseEvent, windowId: string) => {
        event.preventDefault();
        event.stopPropagation();
        setWindowContextMenu({ visible: true, x: event.clientX, y: event.clientY, windowId });
        setDesktopContextMenu(null);
    }, []);

    const getWindowMenuItems = useCallback((windowId: string): ContextMenuItem[] => {
        const window = windows[windowId];
        if (!window) return [];
        const menuItems: ContextMenuItem[] = [
            { id: 'focus-window', label: 'Focus Window', action: () => focusWindow(windowId), isVisible: () => window.id !== activeId },
            { id: 'minimize-window', label: 'Minimize Window', action: () => minimizeWindow(windowId), isVisible: () => !window.isMinimized && window.canMinimize },
            { id: 'maximize-window', label: 'Maximize Window', action: () => maximizeWindow(windowId), isVisible: () => !window.isMaximized && window.canMaximize },
            { id: 'restore-window', label: 'Restore Window', action: () => maximizeWindow(windowId), isVisible: () => (window.isMaximized || window.snapRegion !== 'none') && window.canMaximize },
            { id: 'snap-left', label: 'Snap Left', action: () => snapWindow(windowId, 'left'), isVisible: () => isSnappingEnabled && window.isResizable },
            { id: 'snap-right', label: 'Snap Right', action: () => snapWindow(windowId, 'right'), isVisible: () => isSnappingEnabled && window.isResizable },
            { id: 'snap-top-left', label: 'Snap Top Left', action: () => snapWindow(windowId, 'top-left'), isVisible: () => isSnappingEnabled && window.isResizable },
            { id: 'move-to-workspace', label: 'Move to Workspace', shortcut: 'sub-menu', isVisible: () => workspaces.length > 1,
              subItems: workspaces.map(ws => ({
                id: `move-to-${ws.id}`, label: ws.name, action: () => moveWindowToWorkspace(windowId, ws.id),
                isDisabled: () => ws.id === window.workspaceId,
              }))
            },
            { id: 'close-window', label: 'Close Window', action: () => closeWindow(windowId), shortcut: 'Alt+F4', isVisible: () => window.canClose },
            { id: 'window-properties', label: 'Properties', action: () => console.log(`Simulated action: Open properties for ${windowId}`) },
        ];
        return menuItems;
    }, [windows, focusWindow, minimizeWindow, maximizeWindow, snapWindow, closeWindow, activeId, workspaces, isSnappingEnabled, moveWindowToWorkspace]);

    useEffect(() => {
        const handleGlobalKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented) return;
            const { key, ctrlKey, altKey, shiftKey, metaKey } = event;

            const combination = [
                metaKey ? 'Meta' : '',
                ctrlKey ? 'Ctrl' : '',
                altKey ? 'Alt' : '',
                shiftKey ? 'Shift' : '',
                key
            ].filter(Boolean).join('+');

            const executeShortcut = (action: string) => {
                event.preventDefault();
                console.log(`Simulated action for shortcut ${combination}: ${action}`);
            };

            const executeOpenWindow = (featureId: string) => {
                event.preventDefault();
                openWindow(featureId);
            };

            if (metaKey && key === 'd') { executeShortcut('Show Desktop (minimize all)'); Object.keys(windows).forEach(id => minimizeWindow(id)); return; }
            if (altKey && key === 'Tab') {
                executeShortcut('Cycle windows');
                const visibleWindows = Object.values(windows).filter(w => w.workspaceId === currentWorkspaceId && !w.isMinimized).sort((a, b) => a.lastActivity - b.lastActivity);
                if (visibleWindows.length > 0) {
                    const activeIndex = visibleWindows.findIndex(w => w.id === activeId);
                    const nextIndex = (activeIndex + 1) % visibleWindows.length;
                    focusWindow(visibleWindows[nextIndex].id);
                }
                return;
            }
            if (ctrlKey && altKey && key === 'ArrowLeft') { executeShortcut('Switch to previous workspace'); const currentIndex = workspaces.findIndex(ws => ws.id === currentWorkspaceId); const prevIndex = (currentIndex - 1 + workspaces.length) % workspaces.length; switchWorkspace(workspaces[prevIndex].id); return; }
            if (ctrlKey && altKey && key === 'ArrowRight') { executeShortcut('Switch to next workspace'); const currentIndex = workspaces.findIndex(ws => ws.id === currentWorkspaceId); const nextIndex = (currentIndex + 1) % workspaces.length; switchWorkspace(workspaces[nextIndex].id); return; }
            if (ctrlKey && altKey && key === 'n') { executeShortcut('Add new workspace'); addWorkspace(); return; }
            if (metaKey && key === 'w') { executeShortcut('Close active window'); if (activeId && windows[activeId]?.canClose) closeWindow(activeId); return; }
            if (metaKey && key === 'm') { executeShortcut('Minimize active window'); if (activeId && windows[activeId]?.canMinimize) minimizeWindow(activeId); return; }
            if (metaKey && key === 'ArrowUp') { executeShortcut('Maximize active window'); if (activeId && windows[activeId]?.canMaximize) maximizeWindow(activeId); return; }
            if (metaKey && key === 'ArrowDown') { executeShortcut('Restore/Minimize active window'); if (activeId && windows[activeId]?.canMinimize) { if (windows[activeId].isMaximized || windows[activeId].snapRegion !== 'none') maximizeWindow(activeId); else minimizeWindow(activeId); } return; }
            if (metaKey && key === 'ArrowLeft') { executeShortcut('Snap active window left'); if (activeId && isSnappingEnabled && windows[activeId]?.isResizable) snapWindow(activeId, 'left'); return; }
            if (metaKey && key === 'ArrowRight') { executeShortcut('Snap active window right'); if (activeId && isSnappingEnabled && windows[activeId]?.isResizable) snapWindow(activeId, 'right'); return; }
            if (metaKey && shiftKey && key === 'ArrowLeft') { executeShortcut('Move active window to previous workspace'); if (activeId) { const currentIndex = workspaces.findIndex(ws => ws.id === currentWorkspaceId); const prevIndex = (currentIndex - 1 + workspaces.length) % workspaces.length; moveWindowToWorkspace(activeId, workspaces[prevIndex].id); } return; }
            if (metaKey && shiftKey && key === 'ArrowRight') { executeShortcut('Move active window to next workspace'); if (activeId) { const currentIndex = workspaces.findIndex(ws => ws.id === currentWorkspaceId); const nextIndex = (currentIndex + 1) % workspaces.length; moveWindowToWorkspace(activeId, workspaces[nextIndex].id); } return; }
            if (ctrlKey && altKey && key === 't') { executeOpenWindow('terminal-feature-id'); return; }
            if (ctrlKey && altKey && key === 'f') { executeOpenWindow('file-explorer-feature-id'); return; }
            if (ctrlKey && altKey && key === 'p') { executeOpenWindow('settings-feature-id'); return; }
            if (ctrlKey && altKey && key === 'a') { executeOpenWindow('app-a-feature-id'); return; }
            if (ctrlKey && altKey && key === 's') { executeOpenWindow('app-s-feature-id'); return; }
            if (ctrlKey && altKey && key === 'd') { executeOpenWindow('app-d-feature-id'); return; }
            if (ctrlKey && altKey && key === 'g') { executeOpenWindow('app-g-feature-id'); return; }
            if (ctrlKey && altKey && key === 'h') { executeOpenWindow('app-h-feature-id'); return; }
            if (ctrlKey && altKey && key === 'j') { executeOpenWindow('app-j-feature-id'); return; }
            if (ctrlKey && altKey && key === 'k') { executeOpenWindow('app-k-feature-id'); return; }
            if (ctrlKey && altKey && key === 'l') { executeOpenWindow('app-l-feature-id'); return; }
            if (ctrlKey && altKey && key === ';') { executeOpenWindow('app-semicolon-feature-id'); return; }
            if (ctrlKey && altKey && key === "'") { executeOpenWindow('app-quote-feature-id'); return; }
            if (ctrlKey && altKey && key === '[') { executeOpenWindow('app-leftbracket-feature-id'); return; }
            if (ctrlKey && altKey && key === ']') { executeOpenWindow('app-rightbracket-feature-id'); return; }
            if (ctrlKey && altKey && key === '\\') { executeOpenWindow('app-backslash-feature-id'); return; }
            if (ctrlKey && altKey && key === ',') { executeOpenWindow('app-comma-feature-id'); return; }
            if (ctrlKey && altKey && key === '.') { executeOpenWindow('app-period-feature-id'); return; }
            if (ctrlKey && altKey && key === '/') { executeOpenWindow('app-slash-feature-id'); return; }
            if (ctrlKey && altKey && key === '1') { executeOpenWindow('app-1-feature-id'); return; }
            if (ctrlKey && altKey && key === '2') { executeOpenWindow('app-2-feature-id'); return; }
            if (ctrlKey && altKey && key === '3') { executeOpenWindow('app-3-feature-id'); return; }
            if (ctrlKey && altKey && key === '4') { executeOpenWindow('app-4-feature-id'); return; }
            if (ctrlKey && altKey && key === '5') { executeOpenWindow('app-5-feature-id'); return; }
            if (ctrlKey && altKey && key === '6') { executeOpenWindow('app-6-feature-id'); return; }
            if (ctrlKey && altKey && key === '7') { executeOpenWindow('app-7-feature-id'); return; }
            if (ctrlKey && altKey && key === '8') { executeOpenWindow('app-8-feature-id'); return; }
            if (ctrlKey && altKey && key === '9') { executeOpenWindow('app-9-feature-id'); return; }
            if (ctrlKey && altKey && key === '0') { executeOpenWindow('app-0-feature-id'); return; }
            if (ctrlKey && altKey && key === '-') { executeOpenWindow('app-minus-feature-id'); return; }
            if (ctrlKey && altKey && key === '=') { executeOpenWindow('app-equals-feature-id'); return; }
            if (ctrlKey && altKey && key === 'q') { executeOpenWindow('app-q-feature-id'); return; }
            if (ctrlKey && altKey && key === 'w') { executeOpenWindow('app-w-feature-id'); return; }
            if (ctrlKey && altKey && key === 'e') { executeOpenWindow('app-e-feature-id'); return; }
            if (ctrlKey && altKey && key === 'r') { executeOpenWindow('app-r-feature-id'); return; }
            if (ctrlKey && altKey && key === 't') { executeOpenWindow('app-t-feature-id'); return; }
            if (ctrlKey && altKey && key === 'y') { executeOpenWindow('app-y-feature-id'); return; }
            if (ctrlKey && altKey && key === 'u') { executeOpenWindow('app-u-feature-id'); return; }
            if (ctrlKey && altKey && key === 'i') { executeOpenWindow('app-i-feature-id'); return; }
            if (ctrlKey && altKey && key === 'o') { executeOpenWindow('app-o-feature-id'); return; }
            if (ctrlKey && altKey && key === 'p') { executeOpenWindow('app-p-feature-id'); return; }
            if (ctrlKey && altKey && key === 'z') { executeOpenWindow('app-z-feature-id'); return; }
            if (ctrlKey && altKey && key === 'x') { executeOpenWindow('app-x-feature-id'); return; }
            if (ctrlKey && altKey && key === 'c') { executeOpenWindow('app-c-feature-id'); return; }
            if (ctrlKey && altKey && key === 'v') { executeOpenWindow('app-v-feature-id'); return; }
            if (ctrlKey && altKey && key === 'b') { executeOpenWindow('app-b-feature-id'); return; }
            if (ctrlKey && altKey && key === 'n') { executeOpenWindow('app-n-feature-id'); return; }
            if (ctrlKey && altKey && key === 'm') { executeOpenWindow('app-m-feature-id'); return; }
            if (ctrlKey && altKey && key === ' ') { executeOpenWindow('app-space-feature-id'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'D') { executeShortcut('Complex shortcut D'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F') { executeShortcut('Complex shortcut F'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'G') { executeShortcut('Complex shortcut G'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'H') { executeShortcut('Complex shortcut H'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'J') { executeShortcut('Complex shortcut J'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'K') { executeShortcut('Complex shortcut K'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'L') { executeShortcut('Complex shortcut L'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'Q') { executeShortcut('Complex shortcut Q'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'W') { executeShortcut('Complex shortcut W'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'E') { executeShortcut('Complex shortcut E'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'R') { executeShortcut('Complex shortcut R'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'T') { executeShortcut('Complex shortcut T'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'Y') { executeShortcut('Complex shortcut Y'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'U') { executeShortcut('Complex shortcut U'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'I') { executeShortcut('Complex shortcut I'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'O') { executeShortcut('Complex shortcut O'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'P') { executeShortcut('Complex shortcut P'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'A') { executeShortcut('Complex shortcut A'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'S') { executeShortcut('Complex shortcut S'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'Z') { executeShortcut('Complex shortcut Z'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'X') { executeShortcut('Complex shortcut X'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'C') { executeShortcut('Complex shortcut C'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'V') { executeShortcut('Complex shortcut V'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'B') { executeShortcut('Complex shortcut B'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'N') { executeShortcut('Complex shortcut N'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'M') { executeShortcut('Complex shortcut M'); return; }
            if (ctrlKey && altKey && shiftKey && key === '1') { executeShortcut('Complex shortcut 1'); return; }
            if (ctrlKey && altKey && shiftKey && key === '2') { executeShortcut('Complex shortcut 2'); return; }
            if (ctrlKey && altKey && shiftKey && key === '3') { executeShortcut('Complex shortcut 3'); return; }
            if (ctrlKey && altKey && shiftKey && key === '4') { executeShortcut('Complex shortcut 4'); return; }
            if (ctrlKey && altKey && shiftKey && key === '5') { executeShortcut('Complex shortcut 5'); return; }
            if (ctrlKey && altKey && shiftKey && key === '6') { executeShortcut('Complex shortcut 6'); return; }
            if (ctrlKey && altKey && shiftKey && key === '7') { executeShortcut('Complex shortcut 7'); return; }
            if (ctrlKey && altKey && shiftKey && key === '8') { executeShortcut('Complex shortcut 8'); return; }
            if (ctrlKey && altKey && shiftKey && key === '9') { executeShortcut('Complex shortcut 9'); return; }
            if (ctrlKey && altKey && shiftKey && key === '0') { executeShortcut('Complex shortcut 0'); return; }
            if (ctrlKey && altKey && shiftKey && key === '-') { executeShortcut('Complex shortcut -'); return; }
            if (ctrlKey && altKey && shiftKey && key === '=') { executeShortcut('Complex shortcut ='); return; }
            if (ctrlKey && altKey && shiftKey && key === '[') { executeShortcut('Complex shortcut ['); return; }
            if (ctrlKey && altKey && shiftKey && key === ']') { executeShortcut('Complex shortcut ]'); return; }
            if (ctrlKey && altKey && shiftKey && key === ';') { executeShortcut('Complex shortcut ;'); return; }
            if (ctrlKey && altKey && shiftKey && key === "'") { executeShortcut('Complex shortcut \''); return; }
            if (ctrlKey && altKey && shiftKey && key === '\\') { executeShortcut('Complex shortcut \\'); return; }
            if (ctrlKey && altKey && shiftKey && key === ',') { executeShortcut('Complex shortcut ,'); return; }
            if (ctrlKey && altKey && shiftKey && key === '.') { executeShortcut('Complex shortcut .'); return; }
            if (ctrlKey && altKey && shiftKey && key === '/') { executeShortcut('Complex shortcut /'); return; }
            if (ctrlKey && altKey && shiftKey && key === ' ') { executeShortcut('Complex shortcut Space'); return; }
            if (ctrlKey && shiftKey && key === 'P') { executeOpenWindow('preferences-feature-id'); return; }
            if (altKey && shiftKey && key === 'F1') { executeOpenWindow('help-feature-id'); return; }
            if (altKey && shiftKey && key === 'F2') { executeOpenWindow('diagnostics-feature-id'); return; }
            if (altKey && shiftKey && key === 'F3') { executeOpenWindow('reports-feature-id'); return; }
            if (altKey && shiftKey && key === 'F4') { executeOpenWindow('admin-console-feature-id'); return; }
            if (altKey && shiftKey && key === 'F5') { executeOpenWindow('backup-tool-feature-id'); return; }
            if (altKey && shiftKey && key === 'F6') { executeOpenWindow('restore-tool-feature-id'); return; }
            if (altKey && shiftKey && key === 'F7') { executeOpenWindow('network-monitor-feature-id'); return; }
            if (altKey && shiftKey && key === 'F8') { executeOpenWindow('security-center-feature-id'); return; }
            if (altKey && shiftKey && key === 'F9') { executeOpenWindow('user-management-feature-id'); return; }
            if (altKey && shiftKey && key === 'F10') { executeOpenWindow('license-manager-feature-id'); return; }
            if (altKey && shiftKey && key === 'F11') { executeOpenWindow('update-manager-feature-id'); return; }
            if (altKey && shiftKey && key === 'F12') { executeOpenWindow('dev-tools-feature-id'); return; }
            if (ctrlKey && key === 's') { executeShortcut('Save active document'); return; }
            if (ctrlKey && key === 'o') { executeShortcut('Open file dialog'); return; }
            if (ctrlKey && key === 'n') { executeShortcut('New document'); return; }
            if (ctrlKey && key === 'p') { executeShortcut('Print dialog'); return; }
            if (ctrlKey && key === 'c') { executeShortcut('Copy selected item'); return; }
            if (ctrlKey && key === 'x') { executeShortcut('Cut selected item'); return; }
            if (ctrlKey && key === 'v') { executeShortcut('Paste item from clipboard'); return; }
            if (ctrlKey && key === 'z') { executeShortcut('Undo action'); return; }
            if (ctrlKey && key === 'y') { executeShortcut('Redo action'); return; }
            if (altKey && key === 'F4') { executeShortcut('Close active window (Alt+F4)'); if (activeId && windows[activeId]?.canClose) closeWindow(activeId); return; }
            if (metaKey && key === 'Escape') { executeShortcut('Activate Start menu/launcher'); return; }
            if (metaKey && shiftKey && key === 'S') { executeShortcut('Activate Screenshot tool'); return; }
            if (metaKey && key === 'l') { executeShortcut('Lock screen'); return; }
            if (metaKey && key === 'k') { executeShortcut('Connect to wireless display/audio'); return; }
            if (metaKey && key === 'i') { executeOpenWindow('system-info-feature-id'); return; }
            if (metaKey && key === 'x') { executeShortcut('Open Quick link menu'); return; }
            if (metaKey && key === 'g') { executeShortcut('Open Game bar'); return; }
            if (metaKey && key === 'h') { executeShortcut('Share current content'); return; }
            if (metaKey && key === 'j') { executeShortcut('Focus on next element'); return; }
            if (metaKey && key === 'o') { executeShortcut('Toggle device orientation lock'); return; }
            if (metaKey && key === 'p') { executeShortcut('Open Project screen options'); return; }
            if (metaKey && key === 'r') { executeShortcut('Open Run dialog'); return; }
            if (metaKey && key === 'u') { executeShortcut('Open Ease of Access Center'); return; }
            if (metaKey && key === 'v') { executeShortcut('Open clipboard history'); return; }
            if (metaKey && key === 'Shift' && key === 'S') { executeShortcut('Snip & Sketch triggered'); return; }
            if (metaKey && key === 'Tab') { executeShortcut('Open Task View/Workspace switcher'); return; }
            if (metaKey && key === 'F') { executeShortcut('Open Feedback Hub'); return; }
            if (metaKey && key === 'A') { executeShortcut('Open Action Center'); return; }
            if (metaKey && key === 'C') { executeShortcut('Open Cortana/Voice Assistant'); return; }
            if (metaKey && key === 'E') { executeOpenWindow('file-explorer-feature-id'); return; }
            if (metaKey && key === 'L') { executeShortcut('Lock computer (alternate)'); return; }
            if (metaKey && key === 'S') { executeShortcut('Open Search (alternate)'); return; }
            if (metaKey && key === 'U') { executeShortcut('Open Ease of Access settings (alternate)'); return; }
            if (metaKey && key === 'D') { executeShortcut('Show desktop (repeated)'); return; }
            if (metaKey && key === 'G') { executeShortcut('Game Bar (repeated)'); return; }
            if (metaKey && key === 'K') { executeShortcut('Connect (repeated)'); return; }
            if (metaKey && key === 'P') { executeShortcut('Project (repeated)'); return; }
            if (metaKey && key === 'R') { executeShortcut('Run (repeated)'); return; }
            if (metaKey && key === 'V') { executeShortcut('Clipboard history (repeated)'); return; }
            if (metaKey && key === 'W') { executeShortcut('Whiteboard (repeated)'); return; }
            if (metaKey && key === 'Z') { executeShortcut('Snap Assist (repeated)'); return; }
            if (ctrlKey && key === 'Delete') { executeShortcut('Simulate Task Manager activation'); return; }
            if (ctrlKey && altKey && key === 'Delete') { executeShortcut('Simulate Security Options screen'); return; }
            if (ctrlKey && shiftKey && key === 'Escape') { executeShortcut('Open Task Manager directly'); return; }
            if (metaKey && key === 'T') { executeShortcut('Cycle through taskbar apps'); return; }
            if (metaKey && key === '1') { executeShortcut('Launch app 1 from taskbar'); return; }
            if (metaKey && key === '2') { executeShortcut('Launch app 2 from taskbar'); return; }
            if (metaKey && key === '3') { executeShortcut('Launch app 3 from taskbar'); return; }
            if (metaKey && key === '4') { executeShortcut('Launch app 4 from taskbar'); return; }
            if (metaKey && key === '5') { executeShortcut('Launch app 5 from taskbar'); return; }
            if (metaKey && key === '6') { executeShortcut('Launch app 6 from taskbar'); return; }
            if (metaKey && key === '7') { executeShortcut('Launch app 7 from taskbar'); return; }
            if (metaKey && key === '8') { executeShortcut('Launch app 8 from taskbar'); return; }
            if (metaKey && key === '9') { executeShortcut('Launch app 9 from taskbar'); return; }
            if (metaKey && key === '0') { executeShortcut('Launch app 10 from taskbar'); return; }
            if (metaKey && key === 'Enter') { executeShortcut('Open Narrator'); return; }
            if (metaKey && key === 'M') { executeShortcut('Minimize all windows'); return; }
            if (metaKey && key === 'Home') { executeShortcut('Minimize all but active'); return; }
            if (metaKey && key === 'Pause') { executeShortcut('Open System Properties dialog'); return; }
            if (metaKey && key === 'Plus') { executeShortcut('Open Magnifier'); return; }
            if (metaKey && key === 'Minus') { executeShortcut('Open Magnifier'); return; }
            if (metaKey && key === 'Escape') { executeShortcut('Open Start Menu'); return; }
            if (metaKey && shiftKey && key === 'M') { executeShortcut('Restore minimized windows'); return; }
            if (metaKey && key === 'F1') { executeShortcut('Open Help'); return; }
            if (metaKey && key === 'F2') { executeShortcut('Rename file/folder'); return; }
            if (metaKey && key === 'F3') { executeShortcut('Open search for files/folders'); return; }
            if (metaKey && key === 'F4') { executeShortcut('Display Address Bar list in File Explorer'); return; }
            if (metaKey && key === 'F5') { executeShortcut('Refresh active window'); return; }
            if (metaKey && key === 'F6') { executeShortcut('Cycle through screen elements'); return; }
            if (metaKey && key === 'F10') { executeShortcut('Activate menu bar'); return; }
            if (metaKey && key === 'PrintScreen') { executeShortcut('Take screenshot to clipboard'); return; }
            if (metaKey && key === 'Up') { executeShortcut('Maximize window'); return; }
            if (metaKey && key === 'Down') { executeShortcut('Minimize/Restore window'); return; }
            if (metaKey && key === 'Left') { executeShortcut('Snap window left'); return; }
            if (metaKey && key === 'Right') { executeShortcut('Snap window right'); return; }
            if (metaKey && shiftKey && key === 'Left') { executeShortcut('Move window to left monitor'); return; }
            if (metaKey && shiftKey && key === 'Right') { executeShortcut('Move window to right monitor'); return; }
            if (metaKey && altKey && key === 'D') { executeShortcut('Toggle Desktop Peek'); return; }
            if (metaKey && altKey && key === 'F') { executeShortcut('File Explorer search'); return; }
            if (metaKey && altKey && key === 'I') { executeShortcut('Open Settings'); return; }
            if (metaKey && altKey && key === 'P') { executeShortcut('Open Project settings'); return; }
            if (metaKey && altKey && key === 'R') { executeShortcut('Open Run dialog'); return; }
            if (metaKey && altKey && key === 'S') { executeShortcut('Open Snip & Sketch'); return; }
            if (metaKey && altKey && key === 'T') { executeShortcut('Taskbar cycling'); return; }
            if (metaKey && altKey && key === 'V') { executeShortcut('Clipboard history'); return; }
            if (metaKey && altKey && key === 'X') { executeShortcut('Quick Link menu'); return; }
            if (metaKey && altKey && key === 'Z') { executeShortcut('Snap Assist'); return; }
            if (ctrlKey && shiftKey && key === 'N') { executeShortcut('Create new folder'); return; }
            if (ctrlKey && shiftKey && key === 'T') { executeShortcut('Reopen closed tab'); return; }
            if (ctrlKey && shiftKey && key === 'W') { executeShortcut('Close all windows in app'); return; }
            if (ctrlKey && shiftKey && key === 'Tab') { executeShortcut('Cycle through tabs in reverse'); return; }
            if (altKey && key === 'Enter') { executeShortcut('View properties for selected item'); return; }
            if (altKey && key === 'Space') { executeShortcut('Open shortcut menu for active window'); return; }
            if (altKey && key === 'Left') { executeShortcut('Go back'); return; }
            if (altKey && key === 'Right') { executeShortcut('Go forward'); return; }
            if (shiftKey && key === 'Delete') { executeShortcut('Delete permanently'); return; }
            if (shiftKey && key === 'F10') { executeShortcut('Open context menu'); return; }
            if (shiftKey && key === 'Tab') { executeShortcut('Move focus backwards through tabs'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'PageUp') { executeShortcut('Move to previous monitor'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'PageDown') { executeShortcut('Move to next monitor'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'Home') { executeShortcut('Move to primary monitor'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'End') { executeShortcut('Move to last active monitor'); return; }
            if (metaKey && key === 'F13') { executeShortcut('Custom shortcut F13'); return; }
            if (metaKey && key === 'F14') { executeShortcut('Custom shortcut F14'); return; }
            if (metaKey && key === 'F15') { executeShortcut('Custom shortcut F15'); return; }
            if (metaKey && key === 'F16') { executeShortcut('Custom shortcut F16'); return; }
            if (metaKey && key === 'F17') { executeShortcut('Custom shortcut F17'); return; }
            if (metaKey && key === 'F18') { executeShortcut('Custom shortcut F18'); return; }
            if (metaKey && key === 'F19') { executeShortcut('Custom shortcut F19'); return; }
            if (metaKey && key === 'F20') { executeShortcut('Custom shortcut F20'); return; }
            if (metaKey && key === 'F21') { executeShortcut('Custom shortcut F21'); return; }
            if (metaKey && key === 'F22') { executeShortcut('Custom shortcut F22'); return; }
            if (metaKey && key === 'F23') { executeShortcut('Custom shortcut F23'); return; }
            if (metaKey && key === 'F24') { executeShortcut('Custom shortcut F24'); return; }
            if (metaKey && ctrlKey && key === '1') { executeShortcut('Custom shortcut Win+Ctrl+1'); return; }
            if (metaKey && ctrlKey && key === '2') { executeShortcut('Custom shortcut Win+Ctrl+2'); return; }
            if (metaKey && ctrlKey && key === '3') { executeShortcut('Custom shortcut Win+Ctrl+3'); return; }
            if (metaKey && ctrlKey && key === '4') { executeShortcut('Custom shortcut Win+Ctrl+4'); return; }
            if (metaKey && ctrlKey && key === '5') { executeShortcut('Custom shortcut Win+Ctrl+5'); return; }
            if (metaKey && ctrlKey && key === '6') { executeShortcut('Custom shortcut Win+Ctrl+6'); return; }
            if (metaKey && ctrlKey && key === '7') { executeShortcut('Custom shortcut Win+Ctrl+7'); return; }
            if (metaKey && ctrlKey && key === '8') { executeShortcut('Custom shortcut Win+Ctrl+8'); return; }
            if (metaKey && ctrlKey && key === '9') { executeShortcut('Custom shortcut Win+Ctrl+9'); return; }
            if (metaKey && ctrlKey && key === '0') { executeShortcut('Custom shortcut Win+Ctrl+0'); return; }
            if (metaKey && shiftKey && key === 'PrintScreen') { executeShortcut('Take screenshot and save to file'); return; }
            if (metaKey && shiftKey && key === 'A') { executeShortcut('Open Action Center (alternate)'); return; }
            if (metaKey && shiftKey && key === 'C') { executeShortcut('Open Cortana/Voice Assistant (alternate)'); return; }
            if (metaKey && shiftKey && key === 'E') { executeShortcut('Open File Explorer (alternate)'); return; }
            if (metaKey && shiftKey && key === 'L') { executeShortcut('Lock computer (alternate)'); return; }
            if (metaKey && shiftKey && key === 'S') { executeShortcut('Search opened (alternate)'); return; }
            if (metaKey && shiftKey && key === 'U') { executeShortcut('Open Ease of Access settings (alternate)'); return; }
            if (metaKey && shiftKey && key === 'D') { executeShortcut('Show desktop (alternate)'); return; }
            if (metaKey && shiftKey && key === 'G') { executeShortcut('Game Bar (alternate)'); return; }
            if (metaKey && shiftKey && key === 'K') { executeShortcut('Connect (alternate)'); return; }
            if (metaKey && shiftKey && key === 'P') { executeShortcut('Project (alternate)'); return; }
            if (metaKey && shiftKey && key === 'R') { executeShortcut('Run (alternate)'); return; }
            if (metaKey && shiftKey && key === 'V') { executeShortcut('Clipboard history (alternate)'); return; }
            if (metaKey && shiftKey && key === 'W') { executeShortcut('Whiteboard (alternate)'); return; }
            if (metaKey && shiftKey && key === 'X') { executeShortcut('Quick Link menu (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Z') { executeShortcut('Snap Assist (alternate)'); return; }
            if (metaKey && shiftKey && key === 'F') { executeShortcut('Feedback Hub (alternate)'); return; }
            if (metaKey && shiftKey && key === 'H') { executeShortcut('Share current content (alternate)'); return; }
            if (metaKey && shiftKey && key === 'I') { executeShortcut('Open System Info (alternate)'); return; }
            if (metaKey && shiftKey && key === 'J') { executeShortcut('Focus on a specific element or app (alternate)'); return; }
            if (metaKey && shiftKey && key === 'O') { executeShortcut('Toggle device orientation lock (alternate)'); return; }
            if (metaKey && shiftKey && key === 'T') { executeShortcut('Cycle through taskbar apps (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Y') { executeShortcut('Toggle desktop preview (alternate)'); return; }
            if (metaKey && shiftKey && key === 'B') { executeShortcut('Set focus to first icon in Notification area'); return; }
            if (metaKey && shiftKey && key === 'M') { executeShortcut('Restore minimized windows (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Q') { executeShortcut('Open Quick Access menu'); return; }
            if (metaKey && shiftKey && key === 'K') { executeShortcut('Open Connect Quick Action'); return; }
            if (metaKey && shiftKey && key === 'N') { executeShortcut('Open Notification & action center'); return; }
            if (metaKey && shiftKey && key === 'O') { executeShortcut('Toggle device orientation lock'); return; }
            if (metaKey && shiftKey && key === 'U') { executeShortcut('Open Ease of Access Center'); return; }
            if (metaKey && shiftKey && key === 'V') { executeShortcut('Open clipboard history'); return; }
            if (metaKey && shiftKey && key === 'X') { executeShortcut('Open Quick Link menu'); return; }
            if (metaKey && shiftKey && key === 'Z') { executeShortcut('Snap Assist'); return; }
            if (metaKey && shiftKey && key === '1') { executeShortcut('Launch app 1 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === '2') { executeShortcut('Launch app 2 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === '3') { executeShortcut('Launch app 3 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === '4') { executeShortcut('Launch app 4 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === '5') { executeShortcut('Launch app 5 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === '6') { executeShortcut('Launch app 6 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === '7') { executeShortcut('Launch app 7 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === '8') { executeShortcut('Launch app 8 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === '9') { executeShortcut('Launch app 9 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === '0') { executeShortcut('Launch app 10 from taskbar (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Enter') { executeShortcut('Open Narrator (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Home') { executeShortcut('Minimize all but active (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Pause') { executeShortcut('Open System Properties dialog (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Plus') { executeShortcut('Open Magnifier (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Minus') { executeShortcut('Open Magnifier (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Escape') { executeShortcut('Open Start Menu (alternate)'); return; }
            if (metaKey && shiftKey && key === 'F1') { executeShortcut('Open Help (alternate)'); return; }
            if (metaKey && shiftKey && key === 'F2') { executeShortcut('Rename file/folder (alternate)'); return; }
            if (metaKey && shiftKey && key === 'F3') { executeShortcut('Open search for files/folders (alternate)'); return; }
            if (metaKey && shiftKey && key === 'F4') { executeShortcut('Display Address Bar list in File Explorer (alternate)'); return; }
            if (metaKey && shiftKey && key === 'F5') { executeShortcut('Refresh active window (alternate)'); return; }
            if (metaKey && shiftKey && key === 'F6') { executeShortcut('Cycle through screen elements (alternate)'); return; }
            if (metaKey && shiftKey && key === 'F10') { executeShortcut('Activate the menu bar in active app (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Up') { executeShortcut('Maximize window (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Down') { executeShortcut('Minimize/Restore window (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Left') { executeShortcut('Snap window to left (alternate)'); return; }
            if (metaKey && shiftKey && key === 'Right') { executeShortcut('Snap window to right (alternate)'); return; }
            if (metaKey && ctrlKey && shiftKey && key === 'Left') { executeShortcut('Move window to left monitor (alternate)'); return; }
            if (metaKey && ctrlKey && shiftKey && key === 'Right') { executeShortcut('Move window to right monitor (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'D') { executeShortcut('Toggle Desktop Peek (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'F') { executeShortcut('File Explorer search (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'I') { executeShortcut('Settings (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'P') { executeShortcut('Project settings (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'R') { executeShortcut('Run dialog (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'S') { executeShortcut('Snip & Sketch (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'T') { executeShortcut('Taskbar cycling (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'V') { executeShortcut('Clipboard history (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'X') { executeShortcut('Quick Link menu (alternate)'); return; }
            if (metaKey && altKey && shiftKey && key === 'Z') { executeShortcut('Snap Assist (alternate)'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'A') { executeShortcut('Special complex shortcut A'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'C') { executeShortcut('Special complex shortcut C'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'M') { executeShortcut('Special complex shortcut M'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'N') { executeShortcut('Special complex shortcut N'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'O') { executeShortcut('Special complex shortcut O'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'P') { executeShortcut('Special complex shortcut P'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'R') { executeShortcut('Special complex shortcut R'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'S') { executeShortcut('Special complex shortcut S'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'T') { executeShortcut('Special complex shortcut T'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'V') { executeShortcut('Special complex shortcut V'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'W') { executeShortcut('Special complex shortcut W'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'X') { executeShortcut('Special complex shortcut X'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'Y') { executeShortcut('Special complex shortcut Y'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'Z') { executeShortcut('Special complex shortcut Z'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F1') { executeShortcut('Special complex shortcut F1'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F2') { executeShortcut('Special complex shortcut F2'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F3') { executeShortcut('Special complex shortcut F3'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F4') { executeShortcut('Special complex shortcut F4'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F5') { executeShortcut('Special complex shortcut F5'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F6') { executeShortcut('Special complex shortcut F6'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F7') { executeShortcut('Special complex shortcut F7'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F8') { executeShortcut('Special complex shortcut F8'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F9') { executeShortcut('Special complex shortcut F9'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F10') { executeShortcut('Special complex shortcut F10'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F11') { executeShortcut('Special complex shortcut F11'); return; }
            if (ctrlKey && altKey && shiftKey && key === 'F12') { executeShortcut('Special complex shortcut F12'); return; }
            if (metaKey && key === '`') { executeShortcut('Quick launcher toggle'); return; }
            if (metaKey && key === '~') { executeShortcut('Quick launcher toggle (shift)'); return; }
            if (metaKey && key === '!') { executeShortcut('Launch pinned app 1'); return; }
            if (metaKey && key === '@') { executeShortcut('Launch pinned app 2'); return; }
            if (metaKey && key === '#') { executeShortcut('Launch pinned app 3'); return; }
            if (metaKey && key === '$') { executeShortcut('Launch pinned app 4'); return; }
            if (metaKey && key === '%') { executeShortcut('Launch pinned app 5'); return; }
            if (metaKey && key === '^') { executeShortcut('Launch pinned app 6'); return; }
            if (metaKey && key === '&') { executeShortcut('Launch pinned app 7'); return; }
            if (metaKey && key === '*') { executeShortcut('Launch pinned app 8'); return; }
            if (metaKey && key === '(') { executeShortcut('Launch pinned app 9'); return; }
            if (metaKey && key === ')') { executeShortcut('Launch pinned app 10'); return; }
            if (metaKey && key === '_') { executeShortcut('Custom shortcut Win+Shift+Minus'); return; }
            if (metaKey && key === '+') { executeShortcut('Custom shortcut Win+Shift+Equals'); return; }
            if (metaKey && key === '{') { executeShortcut('Custom shortcut Win+Shift+LeftBracket'); return; }
            if (metaKey && key === '}') { executeShortcut('Custom shortcut Win+Shift+RightBracket'); return; }
            if (metaKey && key === '|') { executeShortcut('Custom shortcut Win+Shift+Backslash'); return; }
            if (metaKey && key === '<') { executeShortcut('Custom shortcut Win+Shift+Comma'); return; }
            if (metaKey && key === '>') { executeShortcut('Custom shortcut Win+Shift+Period'); return; }
            if (metaKey && key === '?') { executeShortcut('Custom shortcut Win+Shift+Slash'); return; }
            if (metaKey && key === ':') { executeShortcut('Custom shortcut Win+Shift+Semicolon'); return; }
            if (metaKey && key === '"') { executeShortcut('Custom shortcut Win+Shift+Quote'); return; }
            if (metaKey && key === 'AltGraph') { executeShortcut('AltGraph key pressed'); return; }
            if (metaKey && key === 'ContextMenu') { executeShortcut('Context menu key pressed'); return; }
            if (metaKey && key === 'ScrollLock') { executeShortcut('ScrollLock key pressed'); return; }
            if (metaKey && key === 'NumLock') { executeShortcut('NumLock key pressed'); return; }
            if (metaKey && key === 'CapsLock') { executeShortcut('CapsLock key pressed'); return; }
            if (metaKey && key === 'Insert') { executeShortcut('Insert key pressed'); return; }
            if (metaKey && key === 'Home') { executeShortcut('Home key pressed'); return; }
            if (metaKey && key === 'End') { executeShortcut('End key pressed'); return; }
            if (metaKey && key === 'PageUp') { executeShortcut('PageUp key pressed'); return; }
            if (metaKey && key === 'PageDown') { executeShortcut('PageDown key pressed'); return; }
            if (metaKey && key === 'ArrowUp') { executeShortcut('ArrowUp key pressed'); return; }
            if (metaKey && key === 'ArrowDown') { executeShortcut('ArrowDown key pressed'); return; }
            if (metaKey && key === 'ArrowLeft') { executeShortcut('ArrowLeft key pressed'); return; }
            if (metaKey && key === 'ArrowRight') { executeShortcut('ArrowRight key pressed'); return; }
            if (metaKey && key === 'Delete') { executeShortcut('Delete key pressed'); return; }
            if (metaKey && key === 'Backspace') { executeShortcut('Backspace key pressed'); return; }
            if (metaKey && key === 'PrintScreen') { executeShortcut('PrintScreen key pressed'); return; }
            if (metaKey && key === 'MediaTrackPrevious') { executeShortcut('MediaTrackPrevious key pressed'); return; }
            if (metaKey && key === 'MediaTrackNext') { executeShortcut('MediaTrackNext key pressed'); return; }
            if (metaKey && key === 'MediaPlayPause') { executeShortcut('MediaPlayPause key pressed'); return; }
            if (metaKey && key === 'MediaStop') { executeShortcut('MediaStop key pressed'); return; }
            if (metaKey && key === 'VolumeMute') { executeShortcut('VolumeMute key pressed'); setVolumeLevel(0); setMicrophoneMuted(true); return; }
            if (metaKey && key === 'VolumeDown') { executeShortcut('VolumeDown key pressed'); setVolumeLevel(prev => clamp(prev - 5, 0, 100)); return; }
            if (metaKey && key === 'VolumeUp') { executeShortcut('VolumeUp key pressed'); setVolumeLevel(prev => clamp(prev + 5, 0, 100)); return; }
            if (metaKey && key === 'Power') { executeShortcut('Power key pressed'); return; }
            if (metaKey && key === 'WakeUp') { executeShortcut('WakeUp key pressed'); return; }
            if (metaKey && key === 'Sleep') { executeShortcut('Sleep key pressed'); return; }
            if (metaKey && key === 'BrowserHome') { executeShortcut('BrowserHome key pressed'); return; }
            if (metaKey && key === 'BrowserSearch') { executeShortcut('BrowserSearch key pressed'); return; }
            if (metaKey && key === 'BrowserFavorites') { executeShortcut('BrowserFavorites key pressed'); return; }
            if (metaKey && key === 'BrowserRefresh') { executeShortcut('BrowserRefresh key pressed'); return; }
            if (metaKey && key === 'BrowserStop') { executeShortcut('BrowserStop key pressed'); return; }
            if (metaKey && key === 'BrowserForward') { executeShortcut('BrowserForward key pressed'); return; }
            if (metaKey && key === 'BrowserBack') { executeShortcut('BrowserBack key pressed'); return; }
            if (metaKey && key === 'AppSwitch') { executeShortcut('AppSwitch key pressed'); return; }
            if (metaKey && key === 'ZoomToggle') { executeShortcut('ZoomToggle key pressed'); return; }
            if (metaKey && key === 'LaunchMail') { executeShortcut('LaunchMail key pressed'); return; }
            if (metaKey && key === 'LaunchMediaPlayer') { executeShortcut('LaunchMediaPlayer key pressed'); return; }
            if (metaKey && key === 'LaunchApplication1') { executeShortcut('LaunchApplication1 key pressed'); return; }
            if (metaKey && key === 'LaunchApplication2') { executeShortcut('LaunchApplication2 key pressed'); return; }
            if (metaKey && key === 'LaunchCalendar') { executeShortcut('LaunchCalendar key pressed'); return; }
            if (metaKey && key === 'LaunchContacts') { executeShortcut('LaunchContacts key pressed'); return; }
            if (metaKey && key === 'LaunchCalculator') { executeShortcut('LaunchCalculator key pressed'); return; }
            if (metaKey && key === 'Select') { executeShortcut('Select key pressed'); return; }
            if (metaKey && key === 'Execute') { executeShortcut('Execute key pressed'); return; }
            if (metaKey && key === 'Find') { executeShortcut('Find key pressed'); return; }
            if (metaKey && key === 'Help') { executeShortcut('Help key pressed'); return; }
            if (metaKey && key === 'Clear') { executeShortcut('Clear key pressed'); return; }
            if (metaKey && key === 'Add') { executeShortcut('Add key pressed'); return; }
            if (metaKey && key === 'Subtract') { executeShortcut('Subtract key pressed'); return; }
            if (metaKey && key === 'Multiply') { executeShortcut('Multiply key pressed');