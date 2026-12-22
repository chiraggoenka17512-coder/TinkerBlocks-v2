import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import * as Blockly from 'blockly';
import {
  Undo2,
  Redo2,
  Volume2,
  VolumeX,
  RotateCcw,
  Search,
  X,
  PlayCircle,
  Lightbulb,
  Radio,
  Music,
  Cog,
  Repeat,
  Calculator,
  Terminal,
  Monitor,
  Workflow,
} from 'lucide-react';
import {
  getFullCategoryToolboxConfig,
  registerArduinoBlocks,
  searchToolboxBlocks,
  TOOLBOX_CATEGORIES,
  type ToolboxCategoryId,
  type ToolboxCategoryMeta,
} from '../arduino/blocks';
import { soundEffects } from '../utils/soundEffects';

export interface GlobalHistoryBridge {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo: () => void;
  onRedo: () => void;
  onCommitSnapshot: (state: Record<string, unknown>, label: string) => void;
}

interface BlocklyEditorProps {
  workspaceLoadSignal: {
    version: number;
    state: Record<string, unknown>;
    clearHistory?: boolean;
    preserveViewport?: boolean;
  };
  onWorkspaceChange: (workspace: Blockly.WorkspaceSvg) => void;
  isActive?: boolean;
  globalHistory?: GlobalHistoryBridge;
}

interface HistoryStack {
  past: Record<string, unknown>[];
  present: Record<string, unknown> | null;
  future: Record<string, unknown>[];
}

function getCategoryIcon(id: ToolboxCategoryMeta['id']) {
  switch (id) {
    case 'basics':
      return PlayCircle;
    case 'pins':
      return Lightbulb;
    case 'inputs':
      return Radio;
    case 'displays':
      return Monitor;
    case 'sound':
      return Music;
    case 'motors':
      return Cog;
    case 'control':
      return Repeat;
    case 'logic':
      return Calculator;
    case 'variables':
      return Terminal;
    case 'functions':
      return Workflow;
  }
}

export function BlocklyEditor({
  workspaceLoadSignal,
  onWorkspaceChange,
  isActive = true,
  globalHistory,
}: BlocklyEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const isRestoringRef = useRef<boolean>(false);
  const isDraggingRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);
  const pendingLabelRef = useRef<string>('Edit Blocks');
  const onWorkspaceChangeRef = useRef(onWorkspaceChange);
  onWorkspaceChangeRef.current = onWorkspaceChange;
  const globalHistoryRef = useRef(globalHistory);
  globalHistoryRef.current = globalHistory;

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => soundEffects.isEnabled());
  const [activeCategory, setActiveCategory] = useState<ToolboxCategoryId | null>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? null : 'basics',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [history, setHistory] = useState<HistoryStack>({
    past: [],
    present: null,
    future: [],
  });
  const historyRef = useRef<HistoryStack>(history);
  historyRef.current = history;

  const searchResults = useMemo(() => searchToolboxBlocks(searchQuery), [searchQuery]);

  const commitSnapshot = useCallback(
    (ws: Blockly.WorkspaceSvg, label?: string, clearFuture = true) => {
      const nextState = Blockly.serialization.workspaces.save(ws) as Record<string, unknown>;
      const actionLabel = label ?? pendingLabelRef.current ?? 'Edit Blocks';
      pendingLabelRef.current = 'Edit Blocks';

      if (globalHistoryRef.current) {
        globalHistoryRef.current.onCommitSnapshot(nextState, actionLabel);
        return;
      }

      const nextJson = JSON.stringify(nextState);
      const curr = historyRef.current;
      if (curr.present && JSON.stringify(curr.present) === nextJson) {
        return;
      }

      const nextHistory: HistoryStack = {
        past: curr.present ? [...curr.past.slice(-39), curr.present] : curr.past,
        present: nextState,
        future: clearFuture ? [] : curr.future,
      };
      historyRef.current = nextHistory;
      setHistory(nextHistory);
    },
    [],
  );

  const applySnapshot = useCallback((snapshot: Record<string, unknown>) => {
    const ws = workspaceRef.current;
    if (!ws) return;
    isRestoringRef.current = true;
    try {
      Blockly.Events.disable();
      ws.clear();
      Blockly.serialization.workspaces.load(snapshot, ws);
      Blockly.Events.enable();
      onWorkspaceChangeRef.current(ws);
    } finally {
      window.setTimeout(() => {
        isRestoringRef.current = false;
      }, 40);
    }
  }, []);

  const handleUndo = useCallback(() => {
    const curr = historyRef.current;
    if (curr.past.length === 0 || !curr.present) return;
    const previous = curr.past[curr.past.length - 1];
    const nextHistory: HistoryStack = {
      past: curr.past.slice(0, -1),
      present: previous,
      future: [curr.present, ...curr.future].slice(0, 40),
    };
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    applySnapshot(previous);
    soundEffects.playDisconnect();
  }, [applySnapshot]);

  const handleRedo = useCallback(() => {
    const curr = historyRef.current;
    if (curr.future.length === 0 || !curr.present) return;
    const next = curr.future[0];
    const nextHistory: HistoryStack = {
      past: [...curr.past, curr.present].slice(-40),
      present: next,
      future: curr.future.slice(1),
    };
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    applySnapshot(next);
    soundEffects.playConnect();
  }, [applySnapshot]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEffects.setEnabled(next);
    if (next) {
      soundEffects.playConnect();
    }
  };

  const handleResetZoom = () => {
    const ws = workspaceRef.current;
    if (!ws) return;
    ws.setScale(0.9);
    ws.scroll(0, 0);
  };

  // Sync category or search query with Blockly categoryToolbox flyout cleanly
  useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws) return;
    const toolbox = ws.getToolbox();
    const flyout = ws.getFlyout();
    if (!flyout) return;

    const trimmed = searchQuery.trim();
    if (trimmed) {
      toolbox?.clearSelection();
      if (searchResults.length > 0) {
        flyout.show(searchResults as unknown as Blockly.utils.toolbox.FlyoutItemInfoArray);
        flyout.setVisible(true);
      } else {
        flyout.hide();
      }
      Blockly.svgResize(ws);
      return;
    }

    if (activeCategory && toolbox) {
      const idx = TOOLBOX_CATEGORIES.findIndex((c) => c.id === activeCategory);
      if (idx >= 0) {
        toolbox.selectItemByPosition(idx);
        flyout.setVisible(true);
      }
    } else {
      toolbox?.clearSelection();
      flyout.hide();
    }
    Blockly.svgResize(ws);
  }, [activeCategory, searchQuery, searchResults]);

  // Initialize Blockly workspace once with subtle dotted engineering canvas
  useEffect(() => {
    if (!containerRef.current) return;
    registerArduinoBlocks();

    const workspace = Blockly.inject(containerRef.current, {
      toolbox: getFullCategoryToolboxConfig() as unknown as Blockly.utils.toolbox.ToolboxInfo,
      renderer: 'zelos',
      grid: {
        spacing: 20,
        length: 1,
        colour: '#CBD5E1',
        snap: true,
      },
      zoom: {
        controls: true,
        wheel: true,
        startScale: 0.88,
        maxScale: 1.5,
        minScale: 0.5,
        scaleSpeed: 1.1,
      },
      trashcan: true,
      move: {
        scrollbars: {
          horizontal: true,
          vertical: true,
        },
        drag: true,
        wheel: true,
      },
    });

    workspaceRef.current = workspace;

    const flyout = workspace.getFlyout();
    if (flyout) {
      if (
        typeof (flyout as unknown as { setAutoClose?: (v: boolean) => void }).setAutoClose ===
        'function'
      ) {
        (flyout as unknown as { setAutoClose: (v: boolean) => void }).setAutoClose(false);
      } else {
        flyout.autoClose = false;
      }
    }

    window.requestAnimationFrame(() => {
      const tb = workspace.getToolbox();
      if (tb) {
        tb.selectItemByPosition(0);
      }
      Blockly.svgResize(workspace);
    });

    const listener = (event: Blockly.Events.Abstract) => {
      if (isRestoringRef.current) return;

      if (event.type === Blockly.Events.BLOCK_DRAG) {
        const dragEvent = event as Blockly.Events.BlockDrag;
        if (dragEvent.isStart) {
          isDraggingRef.current = true;
          soundEffects.playDrag();
        } else {
          isDraggingRef.current = false;
          if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = window.setTimeout(() => {
            if (!isRestoringRef.current && workspaceRef.current) {
              commitSnapshot(workspaceRef.current);
              onWorkspaceChangeRef.current(workspaceRef.current);
            }
          }, 60);
        }
        return;
      }

      if (event.type === Blockly.Events.BLOCK_MOVE) {
        const moveEvent = event as Blockly.Events.BlockMove;
        const hadParent = Boolean(moveEvent.oldParentId);
        const hasParent = Boolean(moveEvent.newParentId);

        if (!hadParent && hasParent) {
          soundEffects.playConnect();
        } else if (hadParent && !hasParent) {
          soundEffects.playDisconnect();
        } else if (
          hadParent &&
          hasParent &&
          (moveEvent.oldParentId !== moveEvent.newParentId ||
            moveEvent.oldInputName !== moveEvent.newInputName)
        ) {
          soundEffects.playConnect();
        }
      }

      if (
        event.type === Blockly.Events.BLOCK_CREATE ||
        event.type === Blockly.Events.BLOCK_DELETE ||
        event.type === Blockly.Events.BLOCK_CHANGE ||
        event.type === Blockly.Events.BLOCK_MOVE
      ) {
        if (event.type === Blockly.Events.BLOCK_DELETE) {
          pendingLabelRef.current = 'Delete Block';
        } else if (event.type === Blockly.Events.BLOCK_CREATE) {
          pendingLabelRef.current = 'Add Block';
        } else if (event.type === Blockly.Events.BLOCK_CHANGE) {
          pendingLabelRef.current = 'Update Block Value';
        } else if (event.type === Blockly.Events.BLOCK_MOVE) {
          pendingLabelRef.current = 'Move Block';
        }

        if (!isDraggingRef.current) {
          if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = window.setTimeout(() => {
            if (!isRestoringRef.current && workspaceRef.current) {
              commitSnapshot(workspaceRef.current);
              onWorkspaceChangeRef.current(workspaceRef.current);
            }
          }, 90);
        } else {
          onWorkspaceChangeRef.current(workspace);
        }
      }
    };

    workspace.addChangeListener(listener);

    const resizeObserver = new ResizeObserver(() => {
      Blockly.svgResize(workspace);
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
      resizeObserver.disconnect();
      workspace.removeChangeListener(listener);
      workspace.dispose();
      workspaceRef.current = null;
    };
  }, [commitSnapshot]);

  // Load workspace state when starter, saved project, or global undo/redo changes
  useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws) return;

    isRestoringRef.current = true;
    try {
      Blockly.Events.disable();
      ws.clear();
      Blockly.serialization.workspaces.load(workspaceLoadSignal.state, ws);
      Blockly.Events.enable();
      if (!workspaceLoadSignal.preserveViewport) {
        ws.setScale(0.88);
        ws.scroll(0, 0);
      }
      Blockly.svgResize(ws);
      onWorkspaceChangeRef.current(ws);

      if (!globalHistoryRef.current) {
        const savedSnapshot = Blockly.serialization.workspaces.save(ws) as Record<string, unknown>;
        if (workspaceLoadSignal.clearHistory) {
          const fresh: HistoryStack = { past: [], present: savedSnapshot, future: [] };
          historyRef.current = fresh;
          setHistory(fresh);
        } else {
          const curr = historyRef.current;
          const nextHistory: HistoryStack = {
            past: curr.present ? [...curr.past.slice(-39), curr.present] : curr.past,
            present: savedSnapshot,
            future: [],
          };
          historyRef.current = nextHistory;
          setHistory(nextHistory);
        }
      }
    } finally {
      window.setTimeout(() => {
        isRestoringRef.current = false;
      }, 70);
    }
  }, [workspaceLoadSignal]);

  // Keyboard shortcuts for Undo / Redo (only when uncontrolled; App handles global shortcuts)
  useEffect(() => {
    if (!isActive || globalHistory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod) return;

      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        e.key.toLowerCase() === 'y' ||
        (e.key.toLowerCase() === 'z' && e.shiftKey)
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, globalHistory, handleUndo, handleRedo]);

  const isSearching = searchQuery.trim().length > 0;

  return (
    <div className="relative h-full w-full flex engineering-dots-bg overflow-hidden">
      {/* Compact, Clean Category Rail (Slim icon+label rail on phone, identical 152px rail on lg+) */}
      <aside
        aria-label="Block Categories"
        className="w-[68px] sm:w-[136px] lg:w-[152px] shrink-0 h-full bg-[#F8FAFC] border-r border-[#CBD5E1] flex flex-col z-20"
      >
        {/* Slim Search Input (sm+ and laptop) */}
        <div className="hidden sm:block p-2 border-b border-[#CBD5E1]">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              aria-label="Search blocks"
              className="w-full pl-7 pr-6 py-1.5 rounded-[6px] bg-white border border-[#CBD5E1] text-xs font-medium text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#005F6B]/30 focus:border-[#005F6B] transition-colors"
            />
            {isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-1.5 p-0.5 rounded-[4px] text-[#64748B] hover:text-[#1E293B] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          {isSearching && (
            <div className="mt-1.5 px-0.5 text-[11px] font-medium text-[#64748B] tabular-nums">
              {searchResults.length > 0
                ? `${searchResults.length} found`
                : 'No matches'}
            </div>
          )}
        </div>

        {/* Crisp Color-Coded Category Tabs */}
        <nav className="flex-1 overflow-y-auto py-1.5 px-1 sm:px-1.5 space-y-0.5">
          {TOOLBOX_CATEGORIES.map((cat) => {
            const Icon = getCategoryIcon(cat.id);
            const isActive = !isSearching && activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveCategory((prev) => (prev === cat.id ? null : cat.id));
                }}
                style={{
                  backgroundColor: isActive ? cat.softBg : undefined,
                }}
                className={`w-full flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-2 px-1 sm:px-2 py-2 rounded-[6px] text-center sm:text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[#0F172A] font-semibold'
                    : 'text-[#334155] font-medium hover:bg-[#E2E8F0]/60'
                }`}
              >
                <span
                  className="w-6 h-6 sm:w-5 sm:h-5 rounded-[4px] flex items-center justify-center shrink-0 text-white"
                  style={{ backgroundColor: cat.colour }}
                >
                  <Icon className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                </span>
                <span className="text-[10px] sm:text-[12px] leading-tight truncate max-w-full">
                  {cat.name}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Subtly Dotted Blockly Canvas + Compact Top-Right Toolbar */}
      <div className="relative flex-1 h-full min-w-0">
        <div className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 z-20 flex items-center bg-white border border-[#CBD5E1] rounded-[6px] shadow-2xs overflow-hidden">
          <button
            type="button"
            onClick={globalHistory ? globalHistory.onUndo : handleUndo}
            disabled={globalHistory ? !globalHistory.canUndo : history.past.length === 0}
            title={
              globalHistory?.undoLabel
                ? `Undo: ${globalHistory.undoLabel} (Ctrl+Z)`
                : 'Undo (Ctrl+Z)'
            }
            aria-label="Undo"
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-2 sm:py-1.5 text-xs font-semibold text-[#1E293B] hover:bg-[#F1F5F9] disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5 text-[#475569]" />
            <span className="hidden sm:inline">Undo</span>
          </button>

          <div className="w-px h-5 bg-[#CBD5E1]" aria-hidden="true" />

          <button
            type="button"
            onClick={globalHistory ? globalHistory.onRedo : handleRedo}
            disabled={globalHistory ? !globalHistory.canRedo : history.future.length === 0}
            title={
              globalHistory?.redoLabel
                ? `Redo: ${globalHistory.redoLabel} (Ctrl+Y)`
                : 'Redo (Ctrl+Y)'
            }
            aria-label="Redo"
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-2 sm:py-1.5 text-xs font-semibold text-[#1E293B] hover:bg-[#F1F5F9] disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5 text-[#475569]" />
            <span className="hidden sm:inline">Redo</span>
          </button>

          <div className="w-px h-5 bg-[#CBD5E1]" aria-hidden="true" />

          <button
            type="button"
            onClick={handleToggleSound}
            title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-2 sm:py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              soundEnabled
                ? 'bg-[#E0F2FE] text-[#0369A1]'
                : 'text-[#64748B] hover:bg-[#F1F5F9]'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{soundEnabled ? 'SFX' : 'Mute'}</span>
          </button>

          <div className="w-px h-5 bg-[#CBD5E1]" aria-hidden="true" />

          <button
            type="button"
            onClick={handleResetZoom}
            title="Reset zoom and center blocks"
            aria-label="Reset zoom"
            className="inline-flex items-center justify-center px-2 py-2 sm:py-1.5 text-[#475569] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Blockly Mount Container */}
        <div ref={containerRef} className="w-full h-full min-h-0" />
      </div>
    </div>
  );
}
