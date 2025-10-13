import React, { Suspense, useRef, useState, useEffect, useCallback, useMemo } from 'react';
import type { Feature } from '../../types.ts';
import { FEATURES_MAP } from '../features/index.ts';
import { LoadingIndicator } from '../../App.tsx';
import { MinimizeIcon, XMarkIcon } from '../icons.tsx';

const MaximizeIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg {...props} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v16.5M20.25 3.75v16.5M6.75 18.75h10.5a1.5 1.5 0 001.5-1.5V6.75a1.5 1.5 0 00-1.5-1.5H6.75a1.5 1.5 0 00-1.5 1.5v10.5a1.5 1.5 0 001.5 1.5z" />
  </svg>
);
const RestoreIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg {...props} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 6.75V3L21 7.5l-4.5 4.5V9H9l-4.5 4.5L9 18v-4.5M7.5 7.5L3 12l4.5 4.5V15h7.5" />
  </svg>
);
const SettingsIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg {...props} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0M3.75 18H7.5m9-12h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9 6h16.5m-16.5 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0" />
  </svg>
);
const StackIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg {...props} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
  </svg>
);

interface WindowState {
  id: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  zIndex: number;
  isMinimized: boolean;
  isMaximized: boolean;
  previousPosition?: { x: number; y: number };
  previousSize?: { width: number; height: number };
  isAlwaysOnTop?: boolean;
  opacity?: number;
  themeVariant?: 'default' | 'dark' | 'light' | 'custom';
  customAccentColor?: string;
  isActiveInteractionDetected?: boolean;
  showBorderHighlight?: boolean;
  enableSnapToGrid?: boolean;
  gridSize?: number;
  showShadow?: boolean;
  titleBarHeight?: number;
}

interface WindowProps {
  feature: Feature;
  state: WindowState;
  isActive: boolean;
  onClose: (id: string) => void;
  onMinimize: (id: string) => void;
  onFocus: (id: string) => void;
  onUpdate: (id: string, updates: Partial<WindowState>) => void;
  screenWidth: number;
  screenHeight: number;
  taskbarHeight: number;
  globalWindowZIndexManager: {
    requestZIndex: (id: string) => number;
    releaseZIndex: (id: string) => void;
    bumpZIndex: (id: string) => void;
  };
  onArrangeWindows: (type: 'cascade' | 'tile' | 'stack' | 'snap-left' | 'snap-right', targetWindowId: string) => void;
}

const MIN_WIDTH = 250;
const MIN_HEIGHT = 150;
const RESIZE_HANDLE_SIZE = 8;
const SNAP_THRESHOLD = 15;
const DOUBLE_CLICK_TIME_MS = 300;
const DEFAULT_TITLE_BAR_HEIGHT = 32; // h-8 = 32px

type ResizeDirection = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw' | null;

interface WindowSettingsPanelProps {
  windowId: string;
  onUpdate: (id: string, updates: Partial<WindowState>) => void;
  state: WindowState;
  onClose: () => void;
}

const WindowSettingsPanel: React.FC<WindowSettingsPanelProps> = ({ windowId, onUpdate, state, onClose }) => {
  const [localOpacity, setLocalOpacity] = useState(state.opacity ?? 1.0);
  const [localAccentColor, setLocalAccentColor] = useState(state.customAccentColor ?? '#0ea5e9');
  const [localGridSize, setLocalGridSize] = useState(state.gridSize ?? 10);

  useEffect(() => {
    setLocalOpacity(state.opacity ?? 1.0);
    setLocalAccentColor(state.customAccentColor ?? '#0ea5e9');
    setLocalGridSize(state.gridSize ?? 10);
  }, [state.opacity, state.customAccentColor, state.gridSize]);

  const handleOpacityChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newOpacity = parseFloat(e.target.value);
    setLocalOpacity(newOpacity);
    onUpdate(windowId, { opacity: newOpacity });
  }, [windowId, onUpdate]);

  const handleAccentColorChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newColor = e.target.value;
    setLocalAccentColor(newColor);
    onUpdate(windowId, { customAccentColor: newColor, themeVariant: 'custom' });
  }, [windowId, onUpdate]);

  const handleGridSizeChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newSize = parseInt(e.target.value, 10);
    setLocalGridSize(newSize);
    onUpdate(windowId, { gridSize: newSize });
  }, [windowId, onUpdate]);

  const handleToggle = useCallback((key: keyof WindowState) => {
    onUpdate(windowId, { [key]: !state[key] });
  }, [windowId, onUpdate, state]);

  const panelClasses = `absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-slate-700 p-6 rounded-lg shadow-xl border border-slate-600 w-96 z-[10000] text-sm text-slate-200`;
  const inputClasses = `w-full bg-slate-800 border border-slate-600 rounded-md p-1 mt-1 text-slate-100 focus:border-cyan-500 focus:ring-cyan-500`;
  const labelClasses = `block text-slate-400 mt-3 mb-1`;
  const buttonClasses = `px-3 py-1 rounded-md bg-cyan-600 hover:bg-cyan-700 transition-colors text-white`;
  const checkboxContainerClasses = `flex items-center justify-between mt-3`;

  return (
    <div className={panelClasses}>
      <h3 className="text-lg font-bold text-white mb-4 border-b border-slate-600 pb-2">Window Settings ({state.id})</h3>

      <div className={checkboxContainerClasses}>
        <label className="text-slate-300">Always On Top</label>
        <input
          type="checkbox"
          checked={state.isAlwaysOnTop ?? false}
          onChange={() => handleToggle('isAlwaysOnTop')}
          className="form-checkbox h-4 w-4 text-cyan-500 rounded border-slate-500 bg-slate-800 focus:ring-cyan-500"
        />
      </div>

      <div className={checkboxContainerClasses}>
        <label className="text-slate-300">Show Border Highlight</label>
        <input
          type="checkbox"
          checked={state.showBorderHighlight ?? true}
          onChange={() => handleToggle('showBorderHighlight')}
          className="form-checkbox h-4 w-4 text-cyan-500 rounded border-slate-500 bg-slate-800 focus:ring-cyan-500"
        />
      </div>

      <div className={checkboxContainerClasses}>
        <label className="text-slate-300">Enable Snap To Grid</label>
        <input
          type="checkbox"
          checked={state.enableSnapToGrid ?? false}
          onChange={() => handleToggle('enableSnapToGrid')}
          className="form-checkbox h-4 w-4 text-cyan-500 rounded border-slate-500 bg-slate-800 focus:ring-cyan-500"
        />
      </div>

      <label className={labelClasses}>Grid Size (px)</label>
      <input
        type="range"
        min="5"
        max="50"
        value={localGridSize}
        onChange={handleGridSizeChange}
        className="w-full h-2 bg-slate-600 rounded-lg appearance-none cursor-pointer range-sm accent-cyan-500"
        disabled={!state.enableSnapToGrid}
      />
      <div className="flex justify-between text-xs text-slate-400 mt-1">
          <span>5px</span>
          <span>{localGridSize}px</span>
          <span>50px</span>
      </div>

      <label className={labelClasses}>Window Opacity</label>
      <input
        type="range"
        min="0.5"
        max="1.0"
        step="0.05"
        value={localOpacity}
        onChange={handleOpacityChange}
        className="w-full h-2 bg-slate-600 rounded-lg appearance-none cursor-pointer range-sm accent-cyan-500"
      />
      <div className="flex justify-between text-xs text-slate-400 mt-1">
          <span>50%</span>
          <span>{(localOpacity * 100).toFixed(0)}%</span>
          <span>100%</span>
      </div>

      <label className={labelClasses}>Theme Variant</label>
      <select
        value={state.themeVariant ?? 'default'}
        onChange={(e) => onUpdate(windowId, { themeVariant: e.target.value as 'default' | 'dark' | 'light' | 'custom' })}
        className={inputClasses}
      >
        <option value="default">Default</option>
        <option value="dark">Dark</option>
        <option value="light">Light</option>
        <option value="custom">Custom</option>
      </select>

      {(state.themeVariant === 'custom' || (!state.themeVariant && localAccentColor !== '#0ea5e9')) && (
        <>
          <label className={labelClasses}>Custom Accent Color</label>
          <input
            type="color"
            value={localAccentColor}
            onChange={handleAccentColorChange}
            className="w-full h-8 cursor-pointer rounded-md border-none"
          />
        </>
      )}

      <div className="flex justify-end mt-6">
        <button onClick={onClose} className={buttonClasses}>
          Done
        </button>
      </div>
    </div>
  );
};


export const Window: React.FC<WindowProps> = ({ feature, state, isActive, onClose, onMinimize, onFocus, onUpdate, screenWidth, screenHeight, taskbarHeight, globalWindowZIndexManager, onArrangeWindows }) => {
  const windowRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const dragStartPos = useRef<{ x: number; y: number } | null>(null);
  const initialPos = useRef<{ x: number; y: number } | null>(null);
  const resizeStartPos = useRef<{ x: number; y: number } | null>(null);
  const initialSize = useRef<{ width: number; height: number } | null>(null);
  const initialWindowPos = useRef<{ x: number; y: number } | null>(null);
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const [resizeDirection, setResizeDirection] = useState<ResizeDirection>(null);
  const lastClickTimeRef = useRef<number>(0);
  const animationFrameRef = useRef<number | null>(null);
  const [isHovering, setIsHovering] = useState<boolean>(false);
  const [windowOpacity, setWindowOpacity] = useState<number>(state.opacity ?? 1.0);
  const [currentThemeVariant, setCurrentThemeVariant] = useState<'default' | 'dark' | 'light' | 'custom'>(state.themeVariant ?? 'default');
  const [customAccentColor, setCustomAccentColor] = useState<string>(state.customAccentColor ?? '#0ea5e9');
  const [showBorderHighlight, setShowBorderHighlight] = useState<boolean>(state.showBorderHighlight ?? true);
  const [enableSnapToGrid, setEnableSnapToGrid] = useState<boolean>(state.enableSnapToGrid ?? false);
  const [gridSize, setGridSize] = useState<number>(state.gridSize ?? 10);
  const [showSettingsPanel, setShowSettingsPanel] = useState<boolean>(false);

  const effectiveTitleBarHeight = state.titleBarHeight ?? DEFAULT_TITLE_BAR_HEIGHT;

  const effectiveWindowDimensions = useMemo(() => {
    if (state.isMaximized) {
      return {
        x: 0,
        y: 0,
        width: screenWidth,
        height: screenHeight - taskbarHeight,
      };
    }
    return {
      x: state.position.x,
      y: state.position.y,
      width: state.size.width,
      height: state.size.height,
    };
  }, [state.isMaximized, state.position, state.size, screenWidth, screenHeight, taskbarHeight]);

  useEffect(() => {
    if (state.opacity !== undefined && state.opacity !== windowOpacity) {
      setWindowOpacity(state.opacity);
    }
    if (state.themeVariant !== undefined && state.themeVariant !== currentThemeVariant) {
      setCurrentThemeVariant(state.themeVariant);
    }
    if (state.customAccentColor !== undefined && state.customAccentColor !== customAccentColor) {
      setCustomAccentColor(state.customAccentColor);
    }
    if (state.showBorderHighlight !== undefined && state.showBorderHighlight !== showBorderHighlight) {
      setShowBorderHighlight(state.showBorderHighlight);
    }
    if (state.enableSnapToGrid !== undefined && state.enableSnapToGrid !== enableSnapToGrid) {
      setEnableSnapToGrid(state.enableSnapToGrid);
    }
    if (state.gridSize !== undefined && state.gridSize !== gridSize) {
      setGridSize(state.gridSize);
    }
  }, [state.opacity, windowOpacity, state.themeVariant, currentThemeVariant, state.customAccentColor, customAccentColor, state.showBorderHighlight, showBorderHighlight, state.enableSnapToGrid, enableSnapToGrid, state.gridSize, gridSize]);

  const FeatureComponent = FEATURES_MAP.get(feature.id)?.component;

  const clampWindowBounds = useCallback((x: number, y: number, width: number, height: number) => {
    let finalX = Math.max(0, Math.min(x, screenWidth - width));
    let finalY = Math.max(0, Math.min(y, screenHeight - taskbarHeight - height));
    let finalWidth = Math.max(MIN_WIDTH, Math.min(width, screenWidth));
    let finalHeight = Math.max(MIN_HEIGHT, Math.min(height, screenHeight - taskbarHeight));

    if (finalX + finalWidth > screenWidth) {
      finalWidth = screenWidth - finalX;
      if (finalWidth < MIN_WIDTH) { finalWidth = MIN_WIDTH; finalX = screenWidth - MIN_WIDTH; }
    }
    if (finalY + finalHeight > screenHeight - taskbarHeight) {
      finalHeight = screenHeight - taskbarHeight - finalY;
      if (finalHeight < MIN_HEIGHT) { finalHeight = MIN_HEIGHT; finalY = screenHeight - taskbarHeight - MIN_HEIGHT; }
    }
    finalX = Math.max(0, finalX);
    finalY = Math.max(0, finalY);
    finalWidth = Math.max(MIN_WIDTH, finalWidth);
    finalHeight = Math.max(MIN_HEIGHT, finalHeight);

    return { x: finalX, y: finalY, width: finalWidth, height: finalHeight };
  }, [screenWidth, screenHeight, taskbarHeight]);

  const snapToGrid = useCallback((value: number, snap: boolean, grid: number) => {
    if (!snap || grid <= 0) return value;
    return Math.round(value / grid) * grid;
  }, []);

  const handleDragStart = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (state.isMaximized || isResizing || e.button !== 0 || showSettingsPanel) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus(feature.id);
    dragStartPos.current = { x: e.clientX, y: e.clientY };
    initialPos.current = { x: state.position.x, y: state.position.y };
    window.addEventListener('mousemove', handleDragMove, { passive: false });
    window.addEventListener('mouseup', handleDragEnd);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';
    onUpdate(feature.id, { isActiveInteractionDetected: true });
  }, [feature.id, state.position.x, state.position.y, state.isMaximized, isResizing, onFocus, onUpdate, showSettingsPanel]);

  const handleDragMove = useCallback((e: MouseEvent) => {
    if (!dragStartPos.current || !initialPos.current || state.isMaximized || isResizing || showSettingsPanel) return;
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    animationFrameRef.current = requestAnimationFrame(() => {
      const dx = e.clientX - dragStartPos.current!.x;
      const dy = e.clientY - dragStartPos.current!.y;
      let newX = initialPos.current!.x + dx;
      let newY = initialPos.current!.y + dy;

      const currentWidth = effectiveWindowDimensions.width;
      const currentHeight = effectiveWindowDimensions.height;

      if (Math.abs(newX) < SNAP_THRESHOLD) newX = 0;
      if (Math.abs(newY) < SNAP_THRESHOLD) newY = 0;
      if (Math.abs(newX + currentWidth - screenWidth) < SNAP_THRESHOLD) newX = screenWidth - currentWidth;
      if (Math.abs(newY + currentHeight - (screenHeight - taskbarHeight)) < SNAP_THRESHOLD) newY = screenHeight - taskbarHeight - currentHeight;

      newX = snapToGrid(newX, enableSnapToGrid, gridSize);
      newY = snapToGrid(newY, enableSnapToGrid, gridSize);

      const clamped = clampWindowBounds(newX, newY, currentWidth, currentHeight);
      onUpdate(feature.id, { position: { x: clamped.x, y: clamped.y }});
    });
  }, [feature.id, dragStartPos, initialPos, state.isMaximized, isResizing, effectiveWindowDimensions.width, effectiveWindowDimensions.height, screenWidth, screenHeight, taskbarHeight, onUpdate, clampWindowBounds, snapToGrid, enableSnapToGrid, gridSize, showSettingsPanel]);

  const handleDragEnd = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    dragStartPos.current = null;
    initialPos.current = null;
    window.removeEventListener('mousemove', handleDragMove);
    window.removeEventListener('mouseup', handleDragEnd);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    onUpdate(feature.id, { isActiveInteractionDetected: false });
  }, [feature.id, handleDragMove, onUpdate]);

  const getCursorStyle = useCallback((direction: ResizeDirection) => {
    switch (direction) {
      case 'n': case 's': return 'ns-resize';
      case 'e': case 'w': return 'ew-resize';
      case 'ne': case 'sw': return 'nesw-resize';
      case 'nw': case 'se': return 'nwse-resize';
      default: return 'default';
    }
  }, []);

  const handleResizeStart = useCallback((e: React.MouseEvent<HTMLDivElement>, direction: ResizeDirection) => {
    if (state.isMaximized || e.button !== 0 || showSettingsPanel) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus(feature.id);
    setIsResizing(true);
    setResizeDirection(direction);
    resizeStartPos.current = { x: e.clientX, y: e.clientY };
    initialSize.current = { width: state.size.width, height: state.size.height };
    initialWindowPos.current = { x: state.position.x, y: state.position.y };
    window.addEventListener('mousemove', handleResizeMove, { passive: false });
    window.addEventListener('mouseup', handleResizeEnd);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = getCursorStyle(direction);
    onUpdate(feature.id, { isActiveInteractionDetected: true });
  }, [feature.id, state.size.width, state.size.height, state.position.x, state.position.y, state.isMaximized, onFocus, getCursorStyle, onUpdate, showSettingsPanel]);

  const handleResizeMove = useCallback((e: MouseEvent) => {
    if (!resizeStartPos.current || !initialSize.current || !initialWindowPos.current || !resizeDirection || state.isMaximized || showSettingsPanel) return;

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    animationFrameRef.current = requestAnimationFrame(() => {
      const dx = e.clientX - resizeStartPos.current!.x;
      const dy = e.clientY - resizeStartPos.current!.y;

      let newWidth = initialSize.current!.width;
      let newHeight = initialSize.current!.height;
      let newX = initialWindowPos.current!.x;
      let newY = initialWindowPos.current!.y;

      const currentRight = initialWindowPos.current!.x + initialSize.current!.width;
      const currentBottom = initialWindowPos.current!.y + initialSize.current!.height;

      if (resizeDirection.includes('e')) {
        newWidth = Math.max(MIN_WIDTH, initialSize.current!.width + dx);
      } else if (resizeDirection.includes('w')) {
        newWidth = Math.max(MIN_WIDTH, initialSize.current!.width - dx);
        if (newWidth > MIN_WIDTH) { newX = initialWindowPos.current!.x + dx; }
        else { newX = currentRight - MIN_WIDTH; }
      }

      if (resizeDirection.includes('s')) {
        newHeight = Math.max(MIN_HEIGHT, initialSize.current!.height + dy);
      } else if (resizeDirection.includes('n')) {
        newHeight = Math.max(MIN_HEIGHT, initialSize.current!.height - dy);
        if (newHeight > MIN_HEIGHT) { newY = initialWindowPos.current!.y + dy; }
        else { newY = currentBottom - MIN_HEIGHT; }
      }

      let finalX = snapToGrid(newX, enableSnapToGrid, gridSize);
      let finalY = snapToGrid(newY, enableSnapToGrid, gridSize);
      let finalWidth = snapToGrid(newWidth, enableSnapToGrid, gridSize);
      let finalHeight = snapToGrid(newHeight, enableSnapToGrid, gridSize);

      const clamped = clampWindowBounds(finalX, finalY, finalWidth, finalHeight);

      onUpdate(feature.id, {
        position: { x: clamped.x, y: clamped.y },
        size: { width: clamped.width, height: clamped.height }
      });
    });
  }, [resizeStartPos, initialSize, initialWindowPos, resizeDirection, feature.id, state.isMaximized, onUpdate, screenWidth, screenHeight, taskbarHeight, clampWindowBounds, snapToGrid, enableSnapToGrid, gridSize, showSettingsPanel]);

  const handleResizeEnd = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    setIsResizing(false);
    setResizeDirection(null);
    resizeStartPos.current = null;
    initialSize.current = null;
    initialWindowPos.current = null;
    window.removeEventListener('mousemove', handleResizeMove);
    window.removeEventListener('mouseup', handleResizeEnd);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    onUpdate(feature.id, { isActiveInteractionDetected: false });
  }, [handleResizeMove, onUpdate, feature.id]);

  const handleMaximizeRestore = useCallback(() => {
    onFocus(feature.id);
    if (state.isMaximized) {
      const restoredPosition = state.previousPosition || { x: (screenWidth - (state.previousSize?.width || 800)) / 2, y: (screenHeight - taskbarHeight - (state.previousSize?.height || 600)) / 2 };
      const restoredSize = state.previousSize || { width: 800, height: 600 };
      onUpdate(feature.id, {
        isMaximized: false,
        position: clampWindowBounds(restoredPosition.x, restoredPosition.y, restoredSize.width, restoredSize.height),
        size: restoredSize,
        previousPosition: undefined,
        previousSize: undefined
      });
    } else {
      onUpdate(feature.id, {
        isMaximized: true,
        previousPosition: state.position,
        previousSize: state.size,
        position: { x: 0, y: 0 },
        size: { width: screenWidth, height: screenHeight - taskbarHeight }
      });
    }
  }, [feature.id, state.isMaximized, state.position, state.size, state.previousPosition, state.previousSize, onFocus, onUpdate, screenWidth, screenHeight, taskbarHeight, clampWindowBounds]);

  const handleHeaderDoubleClick = useCallback((e: React.MouseEvent) => {
    const now = Date.now();
    if (now - lastClickTimeRef.current < DOUBLE_CLICK_TIME_MS) {
      handleMaximizeRestore();
      lastClickTimeRef.current = 0;
    } else {
      lastClickTimeRef.current = now;
    }
  }, [handleMaximizeRestore]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (!isActive || !windowRef.current || showSettingsPanel) return;

    let handled = false;
    let newX = effectiveWindowDimensions.x;
    let newY = effectiveWindowDimensions.y;
    let newWidth = effectiveWindowDimensions.width;
    let newHeight = effectiveWindowDimensions.height;

    const moveStep = 10;
    const resizeStep = 10;
    const isModifierPressed = e.altKey || e.ctrlKey || e.metaKey;

    if (e.key === 'Escape') {
      if (isContextMenuOpen) {
        setIsContextMenuOpen(false);
      } else {
        // onClose(feature.id);
      }
      handled = true;
    } else if (e.key === 'ArrowLeft' && isModifierPressed) { newX -= moveStep; handled = true; }
    else if (e.key === 'ArrowRight' && isModifierPressed) { newX += moveStep; handled = true; }
    else if (e.key === 'ArrowUp' && isModifierPressed) { newY -= moveStep; handled = true; }
    else if (e.key === 'ArrowDown' && isModifierPressed) { newY += moveStep; handled = true; }
    else if (e.key === 'ArrowLeft' && e.shiftKey && e.altKey) { newWidth = Math.max(MIN_WIDTH, newWidth - resizeStep); newX += resizeStep; handled = true; }
    else if (e.key === 'ArrowRight' && e.shiftKey && e.altKey) { newWidth = Math.max(MIN_WIDTH, newWidth + resizeStep); handled = true; }
    else if (e.key === 'ArrowUp' && e.shiftKey && e.altKey) { newHeight = Math.max(MIN_HEIGHT, newHeight - resizeStep); newY += resizeStep; handled = true; }
    else if (e.key === 'ArrowDown' && e.shiftKey && e.altKey) { newHeight = Math.max(MIN_HEIGHT, newHeight + resizeStep); handled = true; }
    else if (e.key === 'm' && e.ctrlKey) { onMinimize(feature.id); handled = true; }
    else if (e.key === 'x' && e.ctrlKey) { onClose(feature.id); handled = true; }
    else if (e.key === 'M' && e.shiftKey && e.ctrlKey) { handleMaximizeRestore(); handled = true; }
    else if (e.key === 'F10' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const headerRect = headerRef.current?.getBoundingClientRect();
        if (headerRect) {
            contextMenuPosition.current = {
                x: headerRect.left + headerRect.width / 2,
                y: headerRect.bottom
            };
            setIsContextMenuOpen(true);
        }
        handled = true;
    }

    if (handled) {
      e.preventDefault();
      onUpdate(feature.id, {
        position: { x: newX, y: newY },
        size: { width: newWidth, height: newHeight }
      });
    }
  }, [isActive, feature.id, effectiveWindowDimensions.x, effectiveWindowDimensions.y, effectiveWindowDimensions.width, effectiveWindowDimensions.height, isContextMenuOpen, onClose, onMinimize, handleMaximizeRestore, onUpdate, showSettingsPanel]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);

  useEffect(() => {
    globalWindowZIndexManager.requestZIndex(feature.id);
    if (isActive) {
      globalWindowZIndexManager.bumpZIndex(feature.id);
    }
    return () => {
      globalWindowZIndexManager.releaseZIndex(feature.id);
    };
  }, [feature.id, isActive, globalWindowZIndexManager]);

  const saveWindowState = useCallback(() => {
    const savedState = {
      position: state.position,
      size: state.size,
      isMaximized: state.isMaximized,
      isMinimized: state.isMinimized,
      isAlwaysOnTop: state.isAlwaysOnTop,
      opacity: state.opacity,
      themeVariant: state.themeVariant,
      customAccentColor: state.customAccentColor,
      showBorderHighlight: state.showBorderHighlight,
      enableSnapToGrid: state.enableSnapToGrid,
      gridSize: state.gridSize,
      showShadow: state.showShadow,
      titleBarHeight: state.titleBarHeight,
    };
    try {
      localStorage.setItem(`windowState_${feature.id}`, JSON.stringify(savedState));
    } catch (error) {
      console.error("Failed to save window state to local storage:", error);
    }
  }, [feature.id, state.position, state.size, state.isMaximized, state.isMinimized, state.isAlwaysOnTop, state.opacity, state.themeVariant, state.customAccentColor, state.showBorderHighlight, state.enableSnapToGrid, state.gridSize, state.showShadow, state.titleBarHeight]);

  useEffect(() => {
    const handler = setTimeout(() => {
      saveWindowState();
    }, 500);

    return () => {
      clearTimeout(handler);
    };
  }, [state.position, state.size, state.isMaximized, state.isMinimized, state.isAlwaysOnTop, state.opacity, state.themeVariant, state.customAccentColor, state.showBorderHighlight, state.enableSnapToGrid, state.gridSize, state.showShadow, state.titleBarHeight, saveWindowState]);

  useEffect(() => {
    try {
      const storedState = localStorage.getItem(`windowState_${feature.id}`);
      if (storedState) {
        const parsedState = JSON.parse(storedState);
        const updates: Partial<WindowState> = {};

        const mergeIfChanged = (key: keyof WindowState) => {
          if (parsedState[key] !== undefined && parsedState[key] !== (state as any)[key]) {
            (updates as any)[key] = parsedState[key];
          }
        };

        mergeIfChanged('position');
        mergeIfChanged('size');
        mergeIfChanged('isMaximized');
        mergeIfChanged('isMinimized');
        mergeIfChanged('isAlwaysOnTop');
        mergeIfChanged('opacity');
        mergeIfChanged('themeVariant');
        mergeIfChanged('customAccentColor');
        mergeIfChanged('showBorderHighlight');
        mergeIfChanged('enableSnapToGrid');
        mergeIfChanged('gridSize');
        mergeIfChanged('showShadow');
        mergeIfChanged('titleBarHeight');

        if (Object.keys(updates).length > 0) {
          const clampedLoaded = clampWindowBounds(
            updates.position?.x ?? state.position.x,
            updates.position?.y ?? state.position.y,
            updates.size?.width ?? state.size.width,
            updates.size?.height ?? state.size.height
          );
          onUpdate(feature.id, {
            ...updates,
            position: clampedLoaded.x === 0 && clampedLoaded.y === 0 && updates.isMaximized ? { x:0, y:0} : clampedLoaded,
            size: clampedLoaded.width === screenWidth && clampedLoaded.height === screenHeight - taskbarHeight && updates.isMaximized ? { width:screenWidth, height:screenHeight-taskbarHeight} : clampedLoaded,
          });
        }
      }
    } catch (error) {
      console.error("Failed to load window state from local storage:", error);
      localStorage.removeItem(`windowState_${feature.id}`);
    }
  }, [feature.id, state.position, state.size, state.isMaximized, state.isMinimized, state.isAlwaysOnTop, state.opacity, state.themeVariant, state.customAccentColor, state.showBorderHighlight, state.enableSnapToGrid, state.gridSize, state.showShadow, state.titleBarHeight, onUpdate, screenWidth, screenHeight, taskbarHeight, clampWindowBounds]);

  const calculateDynamicStyle = useCallback(() => {
    const baseStyle: React.CSSProperties = {
      left: effectiveWindowDimensions.x,
      top: effectiveWindowDimensions.y,
      width: effectiveWindowDimensions.width,
      height: effectiveWindowDimensions.height,
      zIndex: state.zIndex,
      opacity: windowOpacity,
      transition: (isResizing || dragStartPos.current || state.isMaximized) ? 'none' : 'left 0.1s ease-out, top 0.1s ease-out, width 0.1s ease-out, height 0.1s ease-out, border-color 0.1s ease-out, opacity 0.2s ease-out',
    };

    if (state.isMinimized) {
      return {
        ...baseStyle,
        transform: 'scale(0.01)',
        opacity: 0,
        pointerEvents: 'none',
        left: state.position.x + state.size.width / 2,
        top: screenHeight - taskbarHeight - 20,
        transition: 'all 0.2s ease-out',
      };
    }

    if (state.isAlwaysOnTop && globalWindowZIndexManager) {
        baseStyle.zIndex = Math.max(baseStyle.zIndex, globalWindowZIndexManager.requestZIndex(feature.id) + 1000);
    }
    if (!(state.showShadow ?? true)) {
        baseStyle.boxShadow = 'none';
    }

    return baseStyle;
  }, [effectiveWindowDimensions, state.zIndex, state.isMinimized, state.isMaximized, state.position, state.size, screenHeight, taskbarHeight, isResizing, dragStartPos, windowOpacity, state.isAlwaysOnTop, globalWindowZIndexManager, feature.id, state.showShadow]);

  const getClassName = useCallback(() => {
    let baseClasses = `absolute backdrop-blur-md ${state.showShadow ?? true ? 'shadow-2xl shadow-black/50' : ''} flex flex-col transition-all duration-100 ease-in-out`;
    if (state.isMaximized) {
      baseClasses += ' rounded-none';
    } else {
      baseClasses += ' rounded-lg';
    }
    if (isResizing) {
      baseClasses += ' pointer-events-none';
    }
    const themeBgClass = getThemeBackgroundClass();
    return `${baseClasses} ${themeBgClass} ${getThemeBorderClass()}`;
  }, [state.isMaximized, isResizing, state.showShadow, getThemeBackgroundClass, getThemeBorderClass]);

  const getThemeBackgroundClass = useCallback(() => {
    switch (currentThemeVariant) {
        case 'dark': return 'bg-gray-900/60';
        case 'light': return 'bg-gray-100/60';
        case 'custom': return 'bg-gradient-to-br from-slate-800/70 to-slate-900/80';
        default: return 'bg-slate-800/70';
    }
  }, [currentThemeVariant]);

  const getThemeBorderClass = useCallback(() => {
    if (!(showBorderHighlight ?? true)) return 'border-transparent';
    const borderColor = isActive
      ? (currentThemeVariant === 'custom' ? customAccentColor : '#0ea5e9') // cyan-500
      : '#4a5568'; // slate-700
    // Tailwind JIT only works for static classes. For dynamic color, direct style is safer.
    return ''; // Return empty class, rely on inline style
  }, [isActive, showBorderHighlight, currentThemeVariant, customAccentColor]);

  const getHeaderClasses = useCallback(() => {
    let headerBaseClasses = `flex items-center justify-between px-2 border-b cursor-move`;
    let headerBgClass = '';
    let headerBorderClass = '';

    if (isActive) {
      headerBgClass = 'bg-slate-700/50';
      headerBorderClass = 'border-slate-600';
    } else {
      headerBgClass = 'bg-slate-800/50';
      headerBorderClass = 'border-slate-700';
    }

    if (state.isMaximized) {
      headerBaseClasses += ' rounded-none';
    } else {
      headerBaseClasses += ' rounded-t-lg';
    }

    if (currentThemeVariant === 'dark') {
      headerBgClass = 'bg-gray-900/60';
      headerBorderClass = 'border-gray-800';
    } else if (currentThemeVariant === 'light') {
      headerBgClass = 'bg-gray-100/60 text-gray-800';
      headerBorderClass = 'border-gray-200';
    } else if (currentThemeVariant === 'custom') {
        return `${headerBaseClasses} ${headerBgClass} border-opacity-50`;
    }

    return `${headerBaseClasses} ${headerBgClass} ${headerBorderClass}`;
  }, [isActive, state.isMaximized, currentThemeVariant]);


  const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const contextMenuPosition = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onFocus(feature.id);
    contextMenuPosition.current = { x: e.clientX, y: e.clientY };
    setIsContextMenuOpen(true);
  }, [feature.id, onFocus]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(event.target as Node)) {
        setIsContextMenuOpen(false);
        setIsArrangeSubMenuOpen(false);
        setIsThemeSubMenuOpen(false);
        setIsSettingsSubMenuOpen(false);
      }
    };
    const handleScroll = () => {
      if (isContextMenuOpen) {
        setIsContextMenuOpen(false);
        setIsArrangeSubMenuOpen(false);
        setIsThemeSubMenuOpen(false);
        setIsSettingsSubMenuOpen(false);
      }
    };

    if (isContextMenuOpen) {
      window.addEventListener('click', handleClickOutside);
      window.addEventListener('scroll', handleScroll, true);
    } else {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('scroll', handleScroll, true);
    }
    return () => {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [isContextMenuOpen]);

  const [isArrangeSubMenuOpen, setIsArrangeSubMenuOpen] = useState(false);
  const [isThemeSubMenuOpen, setIsThemeSubMenuOpen] = useState(false);
  const [isSettingsSubMenuOpen, setIsSettingsSubMenuOpen] = useState(false);
  const arrangeSubMenuRef = useRef<HTMLDivElement>(null);
  const themeSubMenuRef = useRef<HTMLDivElement>(null);
  const settingsSubMenuRef = useRef<HTMLDivElement>(null);

  const handleSubMenuToggle = useCallback((menuType: 'arrange' | 'theme' | 'settings', open: boolean) => {
    setIsArrangeSubMenuOpen(menuType === 'arrange' && open);
    setIsThemeSubMenuOpen(menuType === 'theme' && open);
    setIsSettingsSubMenuOpen(menuType === 'settings' && open);
  }, []);

  const handleContextMenuItemClick = useCallback((action: () => void, closeMenu: boolean = true, disabled?: boolean) => {
    if (!disabled) {
      action();
      if (closeMenu) {
        setIsContextMenuOpen(false);
        handleSubMenuToggle('arrange', false);
        handleSubMenuToggle('theme', false);
        handleSubMenuToggle('settings', false);
      }
    }
  }, [handleSubMenuToggle]);

  const renderSubMenu = (menuType: 'arrange' | 'theme' | 'settings', parentRect: DOMRect) => {
    let menuItems: { label: string; action: () => void; checked?: boolean; disabled?: boolean; subMenu?: boolean; }[] = [];
    let menuTitle = '';
    let ref;

    const submenuStyle: React.CSSProperties = {
      position: 'absolute',
      left: parentRect.width - 4,
      top: 0,
      background: '#2d3748',
      border: `1px solid ${isActive ? customAccentColor : '#4a5568'}`,
      borderRadius: '4px',
      padding: '4px 0',
      zIndex: state.zIndex + 1001,
      boxShadow: '0px 2px 10px rgba(0,0,0,0.5)',
      minWidth: '150px',
    };

    if (menuType === 'arrange') {
      menuTitle = 'Arrange Windows';
      ref = arrangeSubMenuRef;
      menuItems = [
        { label: 'Cascade All', action: () => onArrangeWindows('cascade', feature.id) },
        { label: 'Tile All Horizontal', action: () => onArrangeWindows('tile', feature.id), disabled: true },
        { label: 'Tile All Vertical', action: () => onArrangeWindows('tile', feature.id), disabled: true },
        { label: 'Snap Left', action: () => onArrangeWindows('snap-left', feature.id) },
        { label: 'Snap Right', action: () => onArrangeWindows('snap-right', feature.id) },
        { label: 'Stack All', action: () => onArrangeWindows('stack', feature.id), disabled: true },
      ];
    } else if (menuType === 'theme') {
        menuTitle = 'Theme';
        ref = themeSubMenuRef;
        menuItems = [
            { label: 'Default', action: () => onUpdate(feature.id, { themeVariant: 'default' }), checked: currentThemeVariant === 'default' },
            { label: 'Dark', action: () => onUpdate(feature.id, { themeVariant: 'dark' }), checked: currentThemeVariant === 'dark' },
            { label: 'Light', action: () => onUpdate(feature.id, { themeVariant: 'light' }), checked: currentThemeVariant === 'light' },
            { label: 'Custom Accent', action: () => onUpdate(feature.id, { themeVariant: 'custom' }), checked: currentThemeVariant === 'custom' },
        ];
    } else if (menuType === 'settings') {
        menuTitle = 'Window Settings';
        ref = settingsSubMenuRef;
        menuItems = [
            { label: 'Open Settings Panel', action: () => { setShowSettingsPanel(true); setIsContextMenuOpen(false); } },
            { label: 'Always On Top', action: () => onUpdate(feature.id, { isAlwaysOnTop: !state.isAlwaysOnTop }), checked: state.isAlwaysOnTop },
            { label: 'Show Border Highlight', action: () => onUpdate(feature.id, { showBorderHighlight: !state.showBorderHighlight }), checked: state.showBorderHighlight ?? true },
            { label: 'Enable Snap to Grid', action: () => onUpdate(feature.id, { enableSnapToGrid: !state.enableSnapToGrid }), checked: state.enableSnapToGrid ?? false },
            { label: 'Show Shadow', action: () => onUpdate(feature.id, { showShadow: !(state.showShadow ?? true) }), checked: state.showShadow ?? true },
            { label: 'Toggle Debug Overlay', action: () => setInternalMode(prev => prev === 'debug' ? 'default' : 'debug') },
        ];
    }

    const contextMenuItemStyle: React.CSSProperties = { padding: '6px 12px', cursor: 'pointer', color: '#cbd5e1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' };
    const contextMenuItemHoverStyle: React.CSSProperties = { backgroundColor: '#4a5568' };
    const contextMenuItemDisabledStyle: React.CSSProperties = { opacity: 0.5, cursor: 'not-allowed' };

    return (
      <div
        ref={ref}
        style={submenuStyle}
        className="text-sm"
        onMouseEnter={() => handleSubMenuToggle(menuType, true)}
        onMouseLeave={() => handleSubMenuToggle(menuType, false)}
      >
        <div style={{ padding: '6px 12px', color: '#94a3b8', borderBottom: '1px solid #4a5568', marginBottom: '4px' }}>
          {menuTitle}
        </div>
        {menuItems.map((option, index) => (
          <div
            key={`${menuType}-${option.label}-${index}`}
            style={{ ...contextMenuItemStyle, ...(option.disabled ? contextMenuItemDisabledStyle : {}) }}
            className="hover:bg-slate-700"
            onClick={(e) => { e.stopPropagation(); handleContextMenuItemClick(option.action, true, option.disabled); }}
            onMouseEnter={e => e.currentTarget.style.backgroundColor = contextMenuItemHoverStyle.backgroundColor as string}
            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
          >
            {option.label}
            {option.checked !== undefined && (
              <span style={{ marginLeft: '10px' }}>{option.checked ? '✓' : ''}</span>
            )}
            {option.subMenu && (
                <span style={{ marginLeft: 'auto', marginRight: '5px' }}>&gt;</span>
            )}
          </div>
        ))}
      </div>
    );
  };


  const renderContextMenu = () => {
    if (!isContextMenuOpen) return null;

    const contextMenuItemStyle: React.CSSProperties = { padding: '6px 12px', cursor: 'pointer', color: '#cbd5e1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' };
    const contextMenuItemHoverStyle: React.CSSProperties = { backgroundColor: '#4a5568' };
    const contextMenuItemDisabledStyle: React.CSSProperties = { opacity: 0.5, cursor: 'not-allowed' };

    const mainContextMenuOptions = [
        { label: 'Minimize', action: () => onMinimize(feature.id), icon: <MinimizeIcon className="w-4 h-4" /> },
        { label: state.isMaximized ? 'Restore' : 'Maximize', action: handleMaximizeRestore, icon: state.isMaximized ? <RestoreIcon className="w-4 h-4" /> : <MaximizeIcon className="w-4 h-4" /> },
        { type: 'separator' },
        { label: 'Always On Top', action: () => onUpdate(feature.id, { isAlwaysOnTop: !state.isAlwaysOnTop }), checked: state.isAlwaysOnTop },
        { label: 'Theme', action: () => handleSubMenuToggle('theme', true), isSubMenu: true, isSubMenuOpen: isThemeSubMenuOpen },
        { label: 'Settings', action: () => handleSubMenuToggle('settings', true), isSubMenu: true, isSubMenuOpen: isSettingsSubMenuOpen },
        { type: 'separator' },
        { label: 'Arrange', action: () => handleSubMenuToggle('arrange', true), isSubMenu: true, isSubMenuOpen: isArrangeSubMenuOpen },
        { label: 'Focus', action: () => onFocus(feature.id) },
        { type: 'separator' },
        { label: 'Close', action: () => onClose(feature.id), icon: <XMarkIcon className="w-4 h-4" />, isDestructive: true },
    ];


    return (
      <div
        ref={contextMenuRef}
        style={{
          position: 'fixed',
          left: contextMenuPosition.current.x,
          top: contextMenuPosition.current.y,
          background: '#2d3748',
          border: `1px solid ${isActive && showBorderHighlight ? customAccentColor : '#4a5568'}`,
          borderRadius: '4px',
          padding: '4px 0',
          zIndex: state.zIndex + 1000,
          boxShadow: '0px 2px 10px rgba(0,0,0,0.5)',
          minWidth: '180px',
        }}
        className="text-sm"
        onContextMenu={(e) => e.preventDefault()}
      >
        <div style={{ padding: '6px 12px', color: '#94a3b8', borderBottom: '1px solid #4a5568', marginBottom: '4px' }}>
          {feature.name}
        </div>
        {mainContextMenuOptions.map((option, index) => {
          if (option.type === 'separator') {
            return <div key={`sep-${index}`} className="border-t border-slate-700 my-1 mx-2"></div>;
          }
          const itemStyle: React.CSSProperties = {
            ...contextMenuItemStyle,
            ...(option.disabled ? contextMenuItemDisabledStyle : {}),
            ...(option.isDestructive ? { color: '#ef4444' } : {}),
          };

          return (
            <div
              key={option.label}
              style={itemStyle}
              className="hover:bg-slate-700 group relative"
              onClick={(e) => {
                if (!option.isSubMenu) {
                  handleContextMenuItemClick(option.action, true, option.disabled);
                } else {
                    e.stopPropagation();
                    handleSubMenuToggle(option.label.toLowerCase() as any, !option.isSubMenuOpen);
                }
              }}
              onMouseEnter={(e) => {
                if (!option.disabled) {
                  e.currentTarget.style.backgroundColor = option.isDestructive ? 'rgb(185 28 28 / 50%)' : contextMenuItemHoverStyle.backgroundColor as string;
                  if (option.isSubMenu) {
                    handleSubMenuToggle(option.label.toLowerCase() as any, true);
                  }
                }
              }}
              onMouseLeave={(e) => {
                if (!option.disabled) {
                  e.currentTarget.style.backgroundColor = 'transparent';
                  if (option.isSubMenu && !e.currentTarget.contains(e.relatedTarget as Node) && !isSubMenuOpen) {
                      handleSubMenuToggle(option.label.toLowerCase() as any, false);
                  }
                }
              }}
            >
              <div className="flex items-center gap-2">
                {option.icon}
                <span>{option.label}</span>
              </div>
              {option.checked !== undefined && (
                <span style={{ marginLeft: '10px' }}>{option.checked ? '✓' : ''}</span>
              )}
              {option.isSubMenu && (
                <span style={{ marginLeft: 'auto', marginRight: '5px' }}>&gt;</span>
              )}

              {option.isSubMenu && option.isSubMenuOpen && contextMenuRef.current && (
                renderSubMenu(option.label.toLowerCase() as any, e.currentTarget.getBoundingClientRect())
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderResizeHandles = () => {
    if (state.isMaximized || state.isMinimized || showSettingsPanel) return null;

    const resizeHandleStyle = (direction: ResizeDirection, cursor: string): React.CSSProperties => ({
      position: 'absolute',
      background: 'transparent',
      zIndex: state.zIndex + 1,
      cursor: cursor,
    });

    const commonHandleClasses = "absolute z-[9999] hover:bg-cyan-500/10";

    return (
      <>
        <div className={`${commonHandleClasses}`} style={{ ...resizeHandleStyle('n', 'ns-resize'), top: -RESIZE_HANDLE_SIZE / 2, left: RESIZE_HANDLE_SIZE, right: RESIZE_HANDLE_SIZE, height: RESIZE_HANDLE_SIZE }} onMouseDown={(e) => handleResizeStart(e, 'n')}></div>
        <div className={`${commonHandleClasses}`} style={{ ...resizeHandleStyle('s', 'ns-resize'), bottom: -RESIZE_HANDLE_SIZE / 2, left: RESIZE_HANDLE_SIZE, right: RESIZE_HANDLE_SIZE, height: RESIZE_HANDLE_SIZE }} onMouseDown={(e) => handleResizeStart(e, 's')}></div>
        <div className={`${commonHandleClasses}`} style={{ ...resizeHandleStyle('w', 'ew-resize'), left: -RESIZE_HANDLE_SIZE / 2, top: RESIZE_HANDLE_SIZE, bottom: RESIZE_HANDLE_SIZE, width: RESIZE_HANDLE_SIZE }} onMouseDown={(e) => handleResizeStart(e, 'w')}></div>
        <div className={`${commonHandleClasses}`} style={{ ...resizeHandleStyle('e', 'ew-resize'), right: -RESIZE_HANDLE_SIZE / 2, top: RESIZE_HANDLE_SIZE, bottom: RESIZE_HANDLE_SIZE, width: RESIZE_HANDLE_SIZE }} onMouseDown={(e) => handleResizeStart(e, 'e')}></div>
        <div className={`${commonHandleClasses}`} style={{ ...resizeHandleStyle('nw', 'nwse-resize'), top: -RESIZE_HANDLE_SIZE / 2, left: -RESIZE_HANDLE_SIZE / 2, width: RESIZE_HANDLE_SIZE * 2, height: RESIZE_HANDLE_SIZE * 2 }} onMouseDown={(e) => handleResizeStart(e, 'nw')}></div>
        <div className={`${commonHandleClasses}`} style={{ ...resizeHandleStyle('ne', 'nesw-resize'), top: -RESIZE_HANDLE_SIZE / 2, right: -RESIZE_HANDLE_SIZE / 2, width: RESIZE_HANDLE_SIZE * 2, height: RESIZE_HANDLE_SIZE * 2 }} onMouseDown={(e) => handleResizeStart(e, 'ne')}></div>
        <div className={`${commonHandleClasses}`} style={{ ...resizeHandleStyle('sw', 'nesw-resize'), bottom: -RESIZE_HANDLE_SIZE / 2, left: -RESIZE_HANDLE_SIZE / 2, width: RESIZE_HANDLE_SIZE * 2, height: RESIZE_HANDLE_SIZE * 2 }} onMouseDown={(e) => handleResizeStart(e, 'sw')}></div>
        <div className={`${commonHandleClasses}`} style={{ ...resizeHandleStyle('se', 'nwse-resize'), bottom: -RESIZE_HANDLE_SIZE / 2, right: -RESIZE_HANDLE_SIZE / 2, width: RESIZE_HANDLE_SIZE * 2, height: RESIZE_HANDLE_SIZE * 2 }} onMouseDown={(e) => handleResizeStart(e, 'se')}></div>
      </>
    );
  };

  const [debugInfo, setDebugInfo] = useState<{ mouseX: number; mouseY: number; windowX: number; windowY: number; windowWidth: number; windowHeight: number; zIndex: number; actualOpacity: number; isHovering: boolean; isFocused: boolean; } | null>(null);
  const [internalMode, setInternalMode] = useState<'default' | 'debug' | 'advanced'>('default');

  const handleMouseMoveForDebug = useCallback((e: MouseEvent) => {
    if (internalMode === 'debug' && windowRef.current) {
      setDebugInfo({
        mouseX: e.clientX,
        mouseY: e.clientY,
        windowX: effectiveWindowDimensions.x,
        windowY: effectiveWindowDimensions.y,
        windowWidth: effectiveWindowDimensions.width,
        windowHeight: effectiveWindowDimensions.height,
        zIndex: state.zIndex,
        actualOpacity: windowOpacity,
        isHovering: isHovering,
        isFocused: isActive,
      });
    }
  }, [internalMode, effectiveWindowDimensions, state.zIndex, windowOpacity, isHovering, isActive]);

  useEffect(() => {
    if (internalMode === 'debug') {
      window.addEventListener('mousemove', handleMouseMoveForDebug);
    } else {
      window.removeEventListener('mousemove', handleMouseMoveForDebug);
      setDebugInfo(null);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMoveForDebug);
    };
  }, [internalMode, handleMouseMoveForDebug]);

  const debugOverlayStyle: React.CSSProperties = {
    position: 'absolute',
    bottom: 0,
    right: 0,
    background: 'rgba(0,0,0,0.8)',
    color: 'lime',
    fontSize: '10px',
    padding: '4px 8px',
    zIndex: state.zIndex + 999,
    pointerEvents: 'none',
    borderTopLeftRadius: '8px',
    userSelect: 'none',
  };

  if (state.isMinimized) {
    return null;
  }

  return (
    <div
      ref={windowRef}
      id={`window-${feature.id}`}
      className={getClassName()}
      style={{
        ...calculateDynamicStyle(),
        borderColor: getThemeBorderClass() ? '' : (isActive && (showBorderHighlight ?? true) ? customAccentColor : ''),
        borderWidth: (showBorderHighlight ?? true) ? '1px' : '0px',
      }}
      onMouseDown={(e) => {
        if (!isResizing && dragStartPos.current === null && !showSettingsPanel) {
          onFocus(feature.id);
        }
      }}
      onContextMenu={handleContextMenu}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      aria-labelledby={`window-header-${feature.id}`}
      role="dialog"
      aria-modal={showSettingsPanel ? "true" : "false"}
      tabIndex={-1}
    >
      {renderResizeHandles()}
      <header
        ref={headerRef}
        id={`window-header-${feature.id}`}
        className={getHeaderClasses()}
        style={{height: effectiveTitleBarHeight}}
        onMouseDown={handleDragStart}
        onDoubleClick={handleHeaderDoubleClick}
        aria-label={`${feature.name} Window Header`}
      >
        <div className="flex items-center gap-2 text-xs text-white">
           <div className="w-4 h-4 text-cyan-400">{feature.icon}</div>
           <span className="truncate max-w-[calc(100%-2rem)]" style={{ color: currentThemeVariant === 'light' ? '#334155' : 'inherit' }}>
             {feature.name}
             {internalMode === 'debug' && <span className="text-lime-400 ml-2">[DEBUG]</span>}
           </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onMinimize(feature.id)}
            className="p-1 rounded hover:bg-slate-600/50 transition-colors duration-75"
            aria-label="Minimize Window"
            title="Minimize Window (Ctrl+M)"
            disabled={showSettingsPanel}
          >
            <MinimizeIcon className="w-4 h-4"/>
          </button>
          <button
            onClick={handleMaximizeRestore}
            className="p-1 rounded hover:bg-slate-600/50 transition-colors duration-75"
            aria-label={state.isMaximized ? "Restore Window" : "Maximize Window"}
            title={state.isMaximized ? "Restore Window (Ctrl+Shift+M)" : "Maximize Window (Ctrl+Shift+M)"}
            disabled={showSettingsPanel}
          >
            {state.isMaximized ? <RestoreIcon className="w-4 h-4"/> : <MaximizeIcon className="w-4 h-4"/>}
          </button>
          <button
            onClick={() => onClose(feature.id)}
            className="p-1 rounded hover:bg-red-500/50 transition-colors duration-75"
            aria-label="Close Window"
            title="Close Window (Ctrl+X)"
            disabled={showSettingsPanel}
          >
            <XMarkIcon className="w-4 h-4"/>
          </button>
        </div>
      </header>
      <main className={`flex-1 overflow-auto bg-slate-800/50 ${state.isMaximized ? '' : 'rounded-b-lg'}`}>
        {FeatureComponent ? (
          <Suspense fallback={<LoadingIndicator/>}>
            <FeatureComponent />
          </Suspense>
        ) : (
            <div className="p-4 text-red-400">Error: Component not found for {feature.name}</div>
        )}
      </main>
      {internalMode === 'debug' && debugInfo && (
        <div style={debugOverlayStyle}>
          <div>ID: {feature.id}</div>
          <div>Mouse: {debugInfo.mouseX}, {debugInfo.mouseY}</div>
          <div>Window: {debugInfo.windowX}, {debugInfo.windowY}</div>
          <div>Size: {debugInfo.windowWidth}x{debugInfo.windowHeight}</div>
          <div>Z-Index: {debugInfo.zIndex} {state.isAlwaysOnTop ? '(AlwaysOnTop)' : ''}</div>
          <div>Opacity: {debugInfo.actualOpacity.toFixed(2)}</div>
          <div>Resize: {isResizing ? resizeDirection : 'No'}</div>
          <div>Maximized: {state.isMaximized ? 'Yes' : 'No'}</div>
          <div>Active: {debugInfo.isFocused ? 'Yes' : 'No'}</div>
          <div>Hovered: {debugInfo.isHovering ? 'Yes' : 'No'}</div>
          <div>Theme: {currentThemeVariant}</div>
          <div>Snap Grid: {enableSnapToGrid ? `${gridSize}px` : 'Off'}</div>
        </div>
      )}
      {renderContextMenu()}
      {showSettingsPanel && (
        <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999]">
          <WindowSettingsPanel windowId={feature.id} onUpdate={onUpdate} state={state} onClose={() => setShowSettingsPanel(false)} />
        </div>
      )}
    </div>
  );
};