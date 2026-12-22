import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Blockly from 'blockly';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bluetooth,
  BluetoothConnected,
  Bot,
  Box,
  Cable,
  Check,
  ChevronDown,
  Code2,
  Cpu,
  Download,
  FolderOpen,
  Home,
  LayoutGrid,
  Play,
  Redo2,
  Save,
  ShieldCheck,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import { parseWorkspaceToAst } from './arduino/ast';
import { TransitionProvider, useTransitionLoader } from './components/ModeTransitionOverlay';
import { compileAstToAtmega328pHex } from './arduino/avrHexCompiler';
import { generateArduinoCpp } from './arduino/cppGenerator';
import {
  connectHardware,
  disconnectHardware,
  uploadHexToHardware,
  type HardwareConnection,
  type UploadProgress,
} from './arduino/flasher';
import {
  inferTemplateClassFromStudentClass,
  STARTER_PROJECTS,
  TEMPLATE_CLASSES,
  type TemplateClassId,
} from './arduino/starterProjects';
import {
  BOARD_GROUPS,
  BOARD_PROFILES,
  type BoardId,
  type ProgramAst,
  type SavedProject,
} from './arduino/types';
import {
  checkIsTeacher,
  fetchStudentActivity,
  getStudentProfile,
  logStudentActivity,
  subscribeStudentProfile,
  updateStudentProgress,
} from './classroom/classroomService';
import type { ActivityEvent, StudentProfile } from './classroom/classroomTypes';
import { AiCodingBuddy } from './components/AiCodingBuddy';
import { AuthErrorModal } from './components/AuthErrorModal';
import { BlocklyEditor } from './components/BlocklyEditor';
import { ClassroomAuthPortal } from './components/classroom/ClassroomAuthPortal';
import { TeacherDashboard } from './components/classroom/TeacherDashboard';
import { CodePreviewPanel } from './components/CodePreviewPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BluetoothErrorModal, UploadProgressModal } from './components/HardwareModals';
import { LandingPage } from './components/LandingPage';
import { ProjectLibraryModal } from './components/ProjectLibraryModal';
import { ProjectsDashboard } from './components/ProjectsDashboard';
import { SerialBuildDrawer } from './components/SerialBuildDrawer';
import { VirtualCircuit, type SerialLogEntry } from './components/VirtualCircuit';
import { WiringGuideModal } from './components/WiringGuideModal';
import { lazy, Suspense } from 'react';
import { useProjectStore } from './state/projectStateStore';
import { buildProjectSnapshotFromCircuit, convertComponentsToPcb } from './state/projectStateBridge';

const LazySchematicStudio = lazy(() => import('./components/studios/SchematicStudio'));
const LazyPcbStudio = lazy(() => import('./components/studios/PcbStudio'));
const LazyCasingStudio = lazy(() => import('./components/studios/CasingStudio'));
const LazyCrossLayerAiPanel = lazy(() => import('./components/studios/CrossLayerAiPanel'));
import {
  auth,
  bulkDeleteCloudProjects,
  deleteCloudCircuit,
  deleteCloudProject,
  duplicateCloudProject,
  ensureUserAccount,
  formatFirebaseUserError,
  renameCloudCircuit,
  renameCloudProject,
  saveCloudCircuit,
  saveCloudProject,
  signInWithGoogle,
  signOutUser,
  subscribeCloudCircuits,
  subscribeCloudProjects,
} from './firebase';
import {
  deleteLocalCircuit,
  loadLocalCircuits,
  renameLocalCircuit,
} from './utils/circuitStorage';
import {
  deleteLocalProject,
  loadLocalProjects,
  saveLocalProject,
} from './utils/projectStorage';
import { soundEffects } from './utils/soundEffects';
import type { SavedCircuit, StudentPart, StudentWire } from './components/workbench3d/studentCircuitTypes';

const EMPTY_AST: ProgramAst = {
  setupStatements: [],
  loopStatements: [],
  functions: {},
  digitalOutputPins: [],
  pwmPins: [],
  servoPins: [],
  buzzerPins: [],
  buttonPins: [],
  slideSwitchPins: [],
  analogPins: [],
  ldrPins: [],
  dhtPins: [],
  sevenSegPins: [],
  rgbConfigs: [],
  motorConfigs: [],
  ultrasonicPairs: [],
  usesLcd: false,
  usesOled: false,
  variables: [],
  usesSerial: false,
};

const BLANK_WORKSPACE_STATE: Record<string, unknown> = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: 'arduino_on_start',
        id: 'blank_start',
        x: 42,
        y: 36,
      },
      {
        type: 'arduino_forever',
        id: 'blank_forever',
        x: 42,
        y: 174,
      },
    ],
  },
};

type AppView = 'landing' | 'auth' | 'dashboard' | 'teacher' | 'editor' | 'circuit_lab';
type HistoryOrigin = 'blocks' | 'simulator' | 'circuit_lab';

interface GlobalHistorySnapshot {
  workspaceState: Record<string, unknown>;
  boardId: BoardId;
  circuitParts: StudentPart[];
  circuitWires: StudentWire[];
  circuitBbCols: number;
  label: string;
  origin: HistoryOrigin;
}

interface GlobalHistoryStack {
  past: GlobalHistorySnapshot[];
  present: GlobalHistorySnapshot;
  future: GlobalHistorySnapshot[];
}

const MAX_GLOBAL_HISTORY = 60;

const FRESH_CIRCUIT_BENCH: {
  parts: StudentPart[];
  wires: StudentWire[];
  bbCols: number;
} = { parts: [], wires: [], bbCols: 30 };

function snapshotContentKey(snap: GlobalHistorySnapshot): string {
  return JSON.stringify({
    workspaceState: snap.workspaceState,
    boardId: snap.boardId,
    circuitParts: snap.circuitParts,
    circuitWires: snap.circuitWires,
    circuitBbCols: snap.circuitBbCols,
  });
}

function TinkerBlocksStudio() {
  const { runTransition } = useTransitionLoader();
  const [view, setView] = useState<AppView>('landing');
  const viewRef = useRef<AppView>(view);
  viewRef.current = view;

  const [selectedBoard, setSelectedBoard] = useState<BoardId>('uno-hc05');
  const [studioMode, setStudioMode] = useState<'blocks' | 'simulator' | 'schematic' | 'pcb' | 'casing'>('blocks');
  const studioModeRef = useRef<'blocks' | 'simulator' | 'schematic' | 'pcb' | 'casing'>(studioMode);
  studioModeRef.current = studioMode;

  const [simAutoStartSignal, setSimAutoStartSignal] = useState(0);
  const [simInitialWorkbenchMode, setSimInitialWorkbenchMode] = useState<'autowire' | 'build'>(
    'autowire',
  );
  const [forceBuildModeNonce, setForceBuildModeNonce] = useState(0);
  const [rightTab, setRightTab] = useState<'code' | 'tutor'>('code');
  const [mobileBlocksPane, setMobileBlocksPane] = useState<'blocks' | 'inspector'>('blocks');
  const [activeBuildCircuit, setActiveBuildCircuit] = useState<SavedCircuit | null>(null);
  const [activeBuildCircuitNonce, setActiveBuildCircuitNonce] = useState(0);

  // Lifted canonical 3D Build Mode circuit state (starts fresh; previous work is recoverable from Autosave)
  const [circuitParts, setCircuitParts] = useState<StudentPart[]>(FRESH_CIRCUIT_BENCH.parts);
  const [circuitWires, setCircuitWires] = useState<StudentWire[]>(FRESH_CIRCUIT_BENCH.wires);
  const [circuitBbCols, setCircuitBbCols] = useState<number>(FRESH_CIRCUIT_BENCH.bbCols);

  const controlledCircuit = useMemo(
    () => ({
      parts: circuitParts,
      wires: circuitWires,
      bbCols: circuitBbCols,
    }),
    [circuitParts, circuitWires, circuitBbCols],
  );

  useEffect(() => {
    if (studioMode !== 'blocks') return;
    const timer = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 35);
    return () => window.clearTimeout(timer);
  }, [studioMode]);

  const lastSimLogMsRef = useRef<number>(0);

  const handleLaunchSimulator = useCallback(() => {
    setSimInitialWorkbenchMode('autowire');
    setStudioMode('simulator');
    setSimAutoStartSignal((n) => n + 1);
    const currUser = auth.currentUser;
    const now = Date.now();
    if (currUser && now - lastSimLogMsRef.current > 30_000) {
      lastSimLogMsRef.current = now;
      void updateStudentProgress(currUser.uid, { incrementSimulationRuns: true });
    }
  }, []);

  // Inline editable project title + Saved status (starts on a clean blank project)
  const [projectTitle, setProjectTitle] = useState('Untitled Project');
  const [activeLocalId, setActiveLocalId] = useState<string>('active_workspace_draft');
  const [activeCloudId, setActiveCloudId] = useState<string | undefined>(undefined);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');

  // Blockly workspace state & compiled outputs
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const [workspaceLoadSignal, setWorkspaceLoadSignal] = useState<{
    version: number;
    state: Record<string, unknown>;
    clearHistory?: boolean;
    preserveViewport?: boolean;
  }>({
    version: 1,
    state: BLANK_WORKSPACE_STATE,
    clearHistory: true,
  });

  const [programAst, setProgramAst] = useState<ProgramAst>(EMPTY_AST);
  const [cppCode, setCppCode] = useState<string>('');

  // Non-destructive ProjectState bridge sync (mirrors 3D circuit + Blockly code)
  useEffect(() => {
    const snap = buildProjectSnapshotFromCircuit(circuitParts, circuitWires, selectedBoard, cppCode);
    useProjectStore.getState().syncFromWorkspace({
      projectTitle,
      boardId: selectedBoard,
      parts: circuitParts,
      wires: circuitWires,
      components: snap.components,
      nets: snap.nets,
      ercIssues: snap.ercIssues,
      cppCode,
      microPythonCode: snap.microPythonCode,
      totalCostUsd: snap.totalCostUsd,
      totalCurrentMa: snap.totalCurrentMa,
    });
  }, [circuitParts, circuitWires, selectedBoard, cppCode, projectTitle]);
  const autoSaveTimerRef = useRef<number | null>(null);

  // Unified Global Undo/Redo History Stack (Blockly workspace + 3D Circuit edits + Board switches)
  const isRestoringHistoryRef = useRef<boolean>(false);
  const restoreReleaseTimerRef = useRef<number | null>(null);
  const [globalHistory, setGlobalHistory] = useState<GlobalHistoryStack>(() => ({
    past: [],
    present: {
      workspaceState: BLANK_WORKSPACE_STATE,
      boardId: 'uno-hc05',
      circuitParts: FRESH_CIRCUIT_BENCH.parts,
      circuitWires: FRESH_CIRCUIT_BENCH.wires,
      circuitBbCols: FRESH_CIRCUIT_BENCH.bbCols,
      label: 'Initial State',
      origin: 'blocks',
    },
    future: [],
  }));
  const globalHistoryRef = useRef<GlobalHistoryStack>(globalHistory);
  globalHistoryRef.current = globalHistory;

  const commitGlobalHistory = useCallback(
    (
      patch: Partial<
        Pick<
          GlobalHistorySnapshot,
          'workspaceState' | 'boardId' | 'circuitParts' | 'circuitWires' | 'circuitBbCols'
        >
      >,
      label: string,
      origin: HistoryOrigin,
    ) => {
      if (isRestoringHistoryRef.current) return;
      const curr = globalHistoryRef.current;
      const nextPresent: GlobalHistorySnapshot = {
        ...curr.present,
        ...patch,
        label,
        origin,
      };
      if (snapshotContentKey(nextPresent) === snapshotContentKey(curr.present)) {
        return;
      }
      const nextStack: GlobalHistoryStack = {
        past: [...curr.past.slice(-(MAX_GLOBAL_HISTORY - 1)), curr.present],
        present: nextPresent,
        future: [],
      };
      globalHistoryRef.current = nextStack;
      setGlobalHistory(nextStack);
    },
    [],
  );

  const resetGlobalHistory = useCallback(
    (
      patch: Partial<
        Pick<
          GlobalHistorySnapshot,
          'workspaceState' | 'boardId' | 'circuitParts' | 'circuitWires' | 'circuitBbCols'
        >
      >,
      origin: HistoryOrigin = 'blocks',
    ) => {
      const curr = globalHistoryRef.current.present;
      const fresh: GlobalHistoryStack = {
        past: [],
        present: {
          ...curr,
          ...patch,
          label: 'Initial State',
          origin,
        },
        future: [],
      };
      globalHistoryRef.current = fresh;
      setGlobalHistory(fresh);
    },
    [],
  );

  const handleGlobalWorkspaceSnapshot = useCallback(
    (state: Record<string, unknown>, label: string) => {
      commitGlobalHistory({ workspaceState: state }, label, 'blocks');
    },
    [commitGlobalHistory],
  );

  const handleGlobalCircuitChange = useCallback(
    (
      next: { parts: StudentPart[]; wires: StudentWire[]; bbCols: number },
      label: string,
      recordHistory = true,
    ) => {
      setCircuitParts(next.parts);
      setCircuitWires(next.wires);
      setCircuitBbCols(next.bbCols);
      if (recordHistory) {
        const origin: HistoryOrigin =
          viewRef.current === 'circuit_lab' ? 'circuit_lab' : 'simulator';
        commitGlobalHistory(
          {
            circuitParts: next.parts,
            circuitWires: next.wires,
            circuitBbCols: next.bbCols,
          },
          label,
          origin,
        );
      }
    },
    [commitGlobalHistory],
  );

  const handleBoardSelectionChange = useCallback(
    (nextBoard: BoardId) => {
      if (nextBoard === globalHistoryRef.current.present.boardId) {
        setSelectedBoard(nextBoard);
        return;
      }
      setSelectedBoard(nextBoard);
      const origin: HistoryOrigin =
        viewRef.current === 'circuit_lab'
          ? 'circuit_lab'
          : studioModeRef.current === 'simulator'
            ? 'simulator'
            : 'blocks';
      commitGlobalHistory(
        { boardId: nextBoard },
        `Switch Board (${BOARD_PROFILES[nextBoard].shortLabel})`,
        origin,
      );
    },
    [commitGlobalHistory],
  );

  const compiledHex = useMemo(() => compileAstToAtmega328pHex(programAst), [programAst]);

  // Unified Serial Monitor logs shared between Hardware Bench (left) and Serial & Build Drawer (right)
  const [serialLogs, setSerialLogs] = useState<SerialLogEntry[]>([]);
  const serialIdRef = useRef(1);

  const handleAppendSerialLog = useCallback((direction: 'TX' | 'RX' | 'SIM', text: string) => {
    const time = new Date().toTimeString().slice(0, 8);
    setSerialLogs((prev) => [
      ...prev.slice(-79),
      { id: serialIdRef.current++, time, direction, text },
    ]);
  }, []);

  // Header Menus (File ▾, Templates ▾) & Wiring Modal
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [studioTemplateClass, setStudioTemplateClass] = useState<TemplateClassId | 'all'>('class-5');
  const [wiringOpen, setWiringOpen] = useState(false);
  const fileMenuRef = useRef<HTMLDivElement | null>(null);
  const templatesMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) {
        setFileMenuOpen(false);
      }
      if (templatesMenuRef.current && !templatesMenuRef.current.contains(e.target as Node)) {
        setTemplatesOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Firebase Auth, Classroom Roles & Project Library (Cloud Firestore + localStorage)
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleReady, setRoleReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authPortalTab, setAuthPortalTab] = useState<'student' | 'teacher'>('student');
  const [isTeacher, setIsTeacher] = useState(false);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [studentActivity, setStudentActivity] = useState<ActivityEvent[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudProjects, setCloudProjects] = useState<SavedProject[]>([]);
  const [cloudCircuits, setCloudCircuits] = useState<SavedCircuit[]>([]);
  const [localCircuits, setLocalCircuits] = useState<SavedCircuit[]>(() => loadLocalCircuits());
  const [localProjects, setLocalProjects] = useState<SavedProject[]>(() =>
    loadLocalProjects(),
  );
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const isGuestSessionRef = useRef(false);

  const mergedDashboardCircuits = useMemo(() => {
    if (!user) return localCircuits;
    return [
      ...cloudCircuits,
      ...localCircuits.filter((lc) => !cloudCircuits.some((cc) => cc.id === lc.id)),
    ];
  }, [user, cloudCircuits, localCircuits]);

  const getCurrentWorkspaceJson = useCallback((): Record<string, unknown> => {
    const ws = workspaceRef.current;
    if (ws) {
      return Blockly.serialization.workspaces.save(ws) as Record<string, unknown>;
    }
    return workspaceLoadSignal.state;
  }, [workspaceLoadSignal.state]);

  const [authErrorModal, setAuthErrorModal] = useState<{
    open: boolean;
    title: string;
    message: string;
    retryLabel?: string;
    onRetry?: () => void;
  }>({ open: false, title: '', message: '' });

  const showAuthDbError = useCallback((err: unknown, onRetry?: () => void, retryLabel?: string) => {
    const formatted = formatFirebaseUserError(err);
    setAuthErrorModal({
      open: true,
      title: formatted.title,
      message: formatted.message,
      onRetry,
      retryLabel,
    });
  }, []);

  const persistActiveWorkspace = useCallback(
    async (titleOverride?: string, forceCreateCloud = false) => {
      const rawState = getCurrentWorkspaceJson();
      const cleanName = (titleOverride ?? projectTitle).trim() || 'Untitled Sketch';

      setSaveStatus('saving');

      if (user) {
        if (activeCloudId || forceCreateCloud) {
          try {
            const savedId = await saveCloudProject(user, {
              id: activeCloudId,
              name: cleanName,
              boardId: selectedBoard,
              workspaceJson: rawState,
            });
            setActiveCloudId(savedId);
            setSaveStatus('saved');
            return;
          } catch (err) {
            console.error('Cloud save failed:', err);
            setSaveStatus('unsaved');
            if (forceCreateCloud) {
              showAuthDbError(
                err,
                () => void persistActiveWorkspace(titleOverride, true),
                'Retry Save',
              );
            }
            return;
          }
        }
        setSaveStatus('unsaved');
        return;
      }

      const savedLocal = saveLocalProject({
        id: activeLocalId,
        name: cleanName,
        boardId: selectedBoard,
        workspaceState: rawState,
      });
      setActiveLocalId(savedLocal.id);
      setLocalProjects(loadLocalProjects());
      setSaveStatus('saved');
    },
    [
      activeCloudId,
      activeLocalId,
      getCurrentWorkspaceJson,
      projectTitle,
      selectedBoard,
      showAuthDbError,
      user,
    ],
  );

  const handleExplicitSave = async () => {
    setFileMenuOpen(false);
    await persistActiveWorkspace(projectTitle, true);
    if (user && studentProfile) {
      void logStudentActivity(user.uid, {
        kind: 'project_saved',
        title: projectTitle.trim() || 'Untitled Sketch',
        detail: `Saved Blockly sketch (${BOARD_PROFILES[selectedBoard].shortLabel})`,
        boardId: selectedBoard,
      });
    }
  };

  const handleWorkspaceChange = useCallback(
    (workspace: Blockly.WorkspaceSvg) => {
      workspaceRef.current = workspace;
      const ast = parseWorkspaceToAst(workspace);
      setProgramAst(ast);
      setCppCode(generateArduinoCpp(ast));

      setSaveStatus('unsaved');
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = window.setTimeout(() => {
        void persistActiveWorkspace();
      }, 950);
    },
    [persistActiveWorkspace],
  );

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
      if (restoreReleaseTimerRef.current) window.clearTimeout(restoreReleaseTimerRef.current);
    };
  }, []);

  const loadStarterIntoEditor = (starterId: string) => {
    const starter = STARTER_PROJECTS.find((s) => s.id === starterId);
    if (!starter) return;
    setSelectedBoard(starter.recommendedBoard);
    setProjectTitle(starter.name);
    setActiveCloudId(undefined);
    setSaveStatus(user ? 'unsaved' : 'saved');
    setWorkspaceLoadSignal((prev) => ({
      version: prev.version + 1,
      state: starter.workspaceState,
      clearHistory: true,
    }));
    resetGlobalHistory(
      { workspaceState: starter.workspaceState, boardId: starter.recommendedBoard },
      'blocks',
    );
    setTemplatesOpen(false);
  };

  const triggerDownload = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setFileMenuOpen(false);
  };

  // Auth listener: resolves Teacher vs Student role and routes signed-in sessions safely
  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        setIsTeacher(false);
        setRoleReady(true);
        setStudentProfile(null);
        setStudentActivity([]);
        setActiveCloudId(undefined);
        setCloudProjects([]);
        setCloudCircuits([]);
        setView((prev) =>
          prev === 'circuit_lab' ||
          prev === 'auth' ||
          (isGuestSessionRef.current && prev === 'editor')
            ? prev
            : 'landing',
        );
        return;
      }

      isGuestSessionRef.current = false;
      setRoleReady(false);

      void (async () => {
        try {
          const teacher = await checkIsTeacher(firebaseUser);
          if (!active) return;
          setIsTeacher(teacher);

          if (teacher) {
            setStudentProfile(null);
            setStudentActivity([]);
            void ensureUserAccount(firebaseUser).catch(() => undefined);
            setView((prev) => (prev === 'landing' ? 'teacher' : prev));
            return;
          }

          // If user is mid-registration inside ClassroomAuthPortal, do not interrupt the welcome screen
          if (viewRef.current === 'auth') {
            return;
          }

          const profile = await getStudentProfile(firebaseUser.uid);
          if (!active) return;

          if (profile) {
            setStudentProfile(profile);
          } else {
            setStudentProfile(null);
            void ensureUserAccount(firebaseUser).catch((err) => {
              console.error('Could not sync user account:', err);
            });
          }
          setView((prev) => (prev === 'landing' || prev === 'teacher' ? 'dashboard' : prev));
        } catch (err) {
          console.error('Auth role resolution failed:', err);
          if (!active) return;
          setView((prev) => (prev === 'landing' ? 'dashboard' : prev));
        } finally {
          if (active) {
            setRoleReady(true);
          }
        }
      })();
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Live subscription to Student Profile & Activity when signed in as a student
  useEffect(() => {
    if (!authReady || !user || isTeacher || view === 'auth') return;
    const unsubProfile = subscribeStudentProfile(user.uid, (profile) => {
      setStudentProfile(profile);
    });
    return () => unsubProfile();
  }, [authReady, user, isTeacher, view]);

  useEffect(() => {
    if (!authReady || !user || isTeacher || view !== 'dashboard') return;
    void fetchStudentActivity(user.uid, 40)
      .then((events) => setStudentActivity(events))
      .catch(() => undefined);
  }, [authReady, user, isTeacher, view]);

  // Keep student profile counters synced cleanly with cloud projects & circuits
  useEffect(() => {
    if (!user || !studentProfile || cloudLoading || isTeacher) return;
    const projDiff = studentProfile.projectCount !== cloudProjects.length;
    const cktDiff = studentProfile.circuitCount !== cloudCircuits.length;
    if (!projDiff && !cktDiff) return;
    void updateStudentProgress(user.uid, {
      projectCount: cloudProjects.length,
      circuitCount: cloudCircuits.length,
    });
  }, [user, studentProfile, cloudLoading, isTeacher, cloudProjects.length, cloudCircuits.length]);

  useEffect(() => {
    if (!authReady || !user || view === 'auth') {
      setCloudProjects([]);
      setCloudCircuits([]);
      setCloudLoading(false);
      return;
    }
    setCloudLoading(true);
    const unsubProjects = subscribeCloudProjects(
      user.uid,
      (projects) => {
        setCloudProjects(projects);
        setCloudLoading(false);
      },
      (err) => {
        console.error('Cloud projects sync error:', err);
        setCloudLoading(false);
        showAuthDbError(err, () => {
          void ensureUserAccount(user).catch((retryErr) => showAuthDbError(retryErr));
        }, 'Retry Sync');
      },
    );
    const unsubCircuits = subscribeCloudCircuits(
      user.uid,
      (circuits) => {
        setCloudCircuits(circuits);
      },
      (err) => {
        console.error('Cloud circuits sync error:', err);
      },
    );
    return () => {
      unsubProjects();
      unsubCircuits();
    };
  }, [authReady, user, view, showAuthDbError]);

  const handleOpenClassroomPortal = (tab: 'student' | 'teacher' = 'student') => {
    setAuthPortalTab(tab);
    setView('auth');
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    try {
      const signedInUser = await signInWithGoogle();
      isGuestSessionRef.current = false;
      const teacher = await checkIsTeacher(signedInUser);
      setIsTeacher(teacher);
      setRoleReady(true);
      setView(teacher ? 'teacher' : 'dashboard');
    } catch (err) {
      showAuthDbError(err, () => void handleGoogleSignIn(), 'Retry Sign-In');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    isGuestSessionRef.current = false;
    setIsTeacher(false);
    setStudentProfile(null);
    setStudentActivity([]);
    setActiveCloudId(undefined);
    await signOutUser();
    setView('landing');
  };

  const handleChallengeCompleted = useCallback(
    (_challengeId: string, challengeTitle: string, allCompletedIds: string[]) => {
      if (!user || isTeacher) return;
      void updateStudentProgress(user.uid, { completedChallengeIds: allCompletedIds });
      void logStudentActivity(user.uid, {
        kind: 'lab_completed',
        title: challengeTitle,
        detail: `Completed 3D Circuit Lab challenge (${allCompletedIds.length}/6)`,
        boardId: selectedBoard,
      });
    },
    [user, isTeacher, selectedBoard],
  );

  const handleEnterGuestMode = (starterId?: string) => {
    isGuestSessionRef.current = true;
    const starter = starterId
      ? STARTER_PROJECTS.find((s) => s.id === starterId)
      : undefined;
    const nextBoard = starter?.recommendedBoard ?? 'uno-hc05';
    const nextWorkspace = starter ? starter.workspaceState : BLANK_WORKSPACE_STATE;
    setSelectedBoard(nextBoard);
    setProjectTitle(starter?.name ?? 'Untitled Project');
    setActiveCloudId(undefined);
    setActiveLocalId(`guest_${starter?.id ?? 'blank'}_${Date.now()}`);
    setSaveStatus('saved');
    setWorkspaceLoadSignal((prev) => ({
      version: prev.version + 1,
      state: nextWorkspace,
      clearHistory: true,
    }));
    resetGlobalHistory(
      { workspaceState: nextWorkspace, boardId: nextBoard },
      'blocks',
    );
    setView('editor');
  };

  // Standalone 3D Circuit Lab Navigation & Cloud Circuit CRUD
  const handleOpenCircuitLab = (circuit?: SavedCircuit) => {
    setLocalCircuits(loadLocalCircuits());
    if (circuit) {
      const nextBoard =
        circuit.boardId && BOARD_PROFILES[circuit.boardId] ? circuit.boardId : selectedBoard;
      const nextCols = Math.max(30, Math.min(60, circuit.bbCols || 30));
      setSelectedBoard(nextBoard);
      setCircuitParts(circuit.parts);
      setCircuitWires(circuit.wires);
      setCircuitBbCols(nextCols);
      setActiveBuildCircuit(circuit);
      setActiveBuildCircuitNonce((n) => n + 1);
      resetGlobalHistory(
        {
          boardId: nextBoard,
          circuitParts: circuit.parts,
          circuitWires: circuit.wires,
          circuitBbCols: nextCols,
        },
        'circuit_lab',
      );
    } else {
      // Always start a brand-new blank 3D circuit when opening Circuit Lab fresh
      // (previous unfinished circuit remains safely recoverable via Autosave)
      setCircuitParts([]);
      setCircuitWires([]);
      setCircuitBbCols(30);
      setActiveBuildCircuit(null);
      setActiveBuildCircuitNonce((n) => n + 1);
      resetGlobalHistory(
        {
          boardId: selectedBoard,
          circuitParts: [],
          circuitWires: [],
          circuitBbCols: 30,
        },
        'circuit_lab',
      );
    }
    setView('circuit_lab');
  };

  const handleOpenCircuitInCoder = (circuit: {
    id: string | null;
    name: string;
    boardId: BoardId;
    bbCols: number;
    parts: StudentPart[];
    wires: StudentWire[];
  }) => {
    if (!user) {
      isGuestSessionRef.current = true;
    }
    const nextBoard =
      circuit.boardId && BOARD_PROFILES[circuit.boardId] ? circuit.boardId : selectedBoard;
    const nextCols = Math.max(30, Math.min(60, circuit.bbCols || 30));
    setSelectedBoard(nextBoard);
    setCircuitParts(circuit.parts);
    setCircuitWires(circuit.wires);
    setCircuitBbCols(nextCols);
    setActiveBuildCircuit({
      id: circuit.id ?? `draft_${Date.now()}`,
      name: circuit.name,
      boardId: nextBoard,
      bbCols: nextCols,
      parts: circuit.parts,
      wires: circuit.wires,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      source: user ? 'cloud' : 'local',
    });
    setActiveBuildCircuitNonce((n) => n + 1);
    setStudioMode('blocks');
    setView('editor');
  };

  const handleSaveCloudCircuitAction = useCallback(
    async (input: {
      id?: string;
      name: string;
      boardId: BoardId;
      bbCols: number;
      parts: StudentPart[];
      wires: StudentWire[];
    }): Promise<string> => {
      if (!user) throw new Error('Sign in to save to cloud');
      const savedId = await saveCloudCircuit(user, input);
      if (!isTeacher) {
        void logStudentActivity(user.uid, {
          kind: 'circuit_saved',
          title: input.name.trim() || 'Untitled 3D Circuit',
          detail: `${input.parts.length} parts · ${input.wires.length} wires`,
          boardId: input.boardId,
        });
      }
      return savedId;
    },
    [user, isTeacher],
  );

  const handleRenameCloudCircuitAction = useCallback(
    async (id: string, newName: string) => {
      if (!user) return;
      await renameCloudCircuit(user, id, newName);
    },
    [user],
  );

  const handleDeleteCloudCircuitAction = useCallback(
    async (id: string) => {
      if (!user) return;
      await deleteCloudCircuit(user, id);
    },
    [user],
  );

  const handleDashboardRenameCircuit = async (ckt: SavedCircuit, newName: string) => {
    if (ckt.source === 'cloud' && user) {
      try {
        await renameCloudCircuit(user, ckt.id, newName);
      } catch (err) {
        showAuthDbError(err, () => void handleDashboardRenameCircuit(ckt, newName));
      }
    } else {
      setLocalCircuits(renameLocalCircuit(ckt.id, newName));
    }
  };

  const handleDashboardDeleteCircuit = async (ckt: SavedCircuit) => {
    if (ckt.source === 'cloud' && user) {
      try {
        await deleteCloudCircuit(user, ckt.id);
      } catch (err) {
        showAuthDbError(err, () => void handleDashboardDeleteCircuit(ckt));
      }
    } else {
      setLocalCircuits(deleteLocalCircuit(ckt.id));
    }
  };

  // Dashboard Actions
  const handleDashboardNewProject = (starterId?: string) => {
    const starter = starterId ? STARTER_PROJECTS.find((s) => s.id === starterId) : undefined;
    const nextBoard = starter?.recommendedBoard ?? 'uno-hc05';
    const nextWorkspace = starter ? starter.workspaceState : BLANK_WORKSPACE_STATE;
    setSelectedBoard(nextBoard);
    setProjectTitle(starter?.name ?? 'Untitled Arduino Project');
    setActiveCloudId(undefined);
    setSaveStatus('unsaved');
    setWorkspaceLoadSignal((prev) => ({
      version: prev.version + 1,
      state: nextWorkspace,
      clearHistory: true,
    }));
    resetGlobalHistory({ workspaceState: nextWorkspace, boardId: nextBoard }, 'blocks');
    setView('editor');
  };

  const handleDashboardOpenProject = (proj: SavedProject) => {
    const nextBoard =
      proj.boardId && BOARD_PROFILES[proj.boardId] ? proj.boardId : selectedBoard;
    setSelectedBoard(nextBoard);
    setProjectTitle(proj.name);
    if (proj.source === 'cloud') {
      setActiveCloudId(proj.id);
    } else {
      setActiveLocalId(proj.id);
      setActiveCloudId(undefined);
    }
    setSaveStatus('saved');
    setWorkspaceLoadSignal((prev) => ({
      version: prev.version + 1,
      state: proj.workspaceState,
      clearHistory: true,
    }));
    resetGlobalHistory({ workspaceState: proj.workspaceState, boardId: nextBoard }, 'blocks');
    setView('editor');
  };

  const handleRenameCloudProject = async (projectId: string, newName: string) => {
    if (!user) return;
    try {
      await renameCloudProject(user, projectId, newName);
    } catch (err) {
      showAuthDbError(err, () => void handleRenameCloudProject(projectId, newName));
    }
  };

  const handleDuplicateCloudProject = async (proj: SavedProject) => {
    if (!user) return;
    try {
      await duplicateCloudProject(user, proj);
    } catch (err) {
      showAuthDbError(err, () => void handleDuplicateCloudProject(proj));
    }
  };

  const handleDeleteCloudProjectById = async (projectId: string) => {
    if (!user) return;
    try {
      await deleteCloudProject(user, projectId);
      if (activeCloudId === projectId) {
        setActiveCloudId(undefined);
      }
    } catch (err) {
      showAuthDbError(err, () => void handleDeleteCloudProjectById(projectId));
    }
  };

  const handleBulkDeleteCloud = async (projectIds: string[]) => {
    if (!user) return;
    try {
      await bulkDeleteCloudProjects(user, projectIds);
      if (activeCloudId && projectIds.includes(activeCloudId)) {
        setActiveCloudId(undefined);
      }
    } catch (err) {
      showAuthDbError(err, () => void handleBulkDeleteCloud(projectIds));
    }
  };

  const handleSaveProjectFromModal = async (name: string) => {
    const rawState = getCurrentWorkspaceJson();
    const cleanName = name.trim() || 'Untitled Sketch';
    setProjectTitle(cleanName);
    setSaveStatus('saving');

    const localRec = saveLocalProject({
      name: cleanName,
      boardId: selectedBoard,
      workspaceState: rawState,
    });
    setActiveLocalId(localRec.id);
    setLocalProjects(loadLocalProjects());

    if (user) {
      try {
        const cloudId = await saveCloudProject(user, {
          id: activeCloudId,
          name: cleanName,
          boardId: selectedBoard,
          workspaceJson: rawState,
        });
        setActiveCloudId(cloudId);
        if (!isTeacher) {
          void logStudentActivity(user.uid, {
            kind: 'project_saved',
            title: cleanName,
            detail: `Saved Blockly sketch (${BOARD_PROFILES[selectedBoard].shortLabel})`,
            boardId: selectedBoard,
          });
        }
      } catch (err) {
        setSaveStatus('unsaved');
        showAuthDbError(err, () => void handleSaveProjectFromModal(name), 'Retry Save');
        return;
      }
    }
    setSaveStatus('saved');
  };

  const handleDeleteSavedProjectFromModal = async (proj: SavedProject) => {
    if (proj.source === 'cloud' && user) {
      try {
        await deleteCloudProject(user, proj.id);
        if (activeCloudId === proj.id) setActiveCloudId(undefined);
      } catch (err) {
        showAuthDbError(err, () => void handleDeleteSavedProjectFromModal(proj));
      }
    } else {
      setLocalProjects(deleteLocalProject(proj.id));
    }
  };

  const handleReturnHome = async () => {
    setFileMenuOpen(false);
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    if (user && activeCloudId) {
      await persistActiveWorkspace(projectTitle, false);
    } else if (!user) {
      await persistActiveWorkspace(projectTitle, false);
    }

    if (user) {
      setView(isTeacher ? 'teacher' : 'dashboard');
    } else {
      isGuestSessionRef.current = false;
      setView('landing');
    }
  };

  // Bluetooth / Serial Hardware Connection & Upload State
  const [connection, setConnection] = useState<HardwareConnection | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const [btErrorModal, setBtErrorModal] = useState<{
    open: boolean;
    title: string;
    message: string;
  }>({ open: false, title: '', message: '' });

  const [uploadModal, setUploadModal] = useState<{
    open: boolean;
    progress: UploadProgress | null;
    error: string | null;
  }>({ open: false, progress: null, error: null });

  const handleConnectBluetooth = async () => {
    if (connection) {
      await disconnectHardware(connection);
      setConnection(null);
      return;
    }

    setIsConnecting(true);
    try {
      const conn = await connectHardware(selectedBoard, () => {
        setConnection(null);
        setBtErrorModal({
          open: true,
          title: 'Bluetooth Disconnected',
          message:
            'Your Arduino or Bluetooth connection was unplugged or turned off. Reconnect your board before uploading.',
        });
      });
      setConnection(conn);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const isUserCancel =
        rawMsg.toLowerCase().includes('no port selected') ||
        rawMsg.toLowerCase().includes('user cancelled');

      setBtErrorModal({
        open: true,
        title: isUserCancel ? 'No Device Selected' : 'Could Not Connect Bluetooth',
        message: isUserCancel
          ? 'You closed the device picker before choosing your Arduino or HC-05 port. Click Connect to pick a port.'
          : rawMsg,
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const runUpload = async () => {
    if (!connection) {
      setBtErrorModal({
        open: true,
        title: 'Bluetooth Is Disconnected',
        message:
          'Connect your Arduino via HC-05 Bluetooth, USB Serial, or ESP32 BLE first—or use File -> Download .hex to flash manually.',
      });
      return;
    }

    setUploadModal({
      open: true,
      progress: {
        step: 'packaging',
        progressPct: 10,
        message: 'Packaging your Blockly blocks into ATmega328P .hex instructions...',
      },
      error: null,
    });

    try {
      await uploadHexToHardware(connection, compiledHex.hex, (prog) => {
        setUploadModal({
          open: true,
          progress: prog,
          error: null,
        });
      });
    } catch (err) {
      setUploadModal((prev) => ({
        open: true,
        progress: prev.progress,
        error: err instanceof Error ? err.message : 'Upload failed unexpectedly.',
      }));
    }
  };

  const applyGlobalSnapshot = useCallback(
    (
      targetSnap: GlobalHistorySnapshot,
      previousSnap: GlobalHistorySnapshot,
      actionOrigin: HistoryOrigin,
      direction: 'undo' | 'redo',
    ) => {
      isRestoringHistoryRef.current = true;
      if (restoreReleaseTimerRef.current) {
        window.clearTimeout(restoreReleaseTimerRef.current);
      }

      setSelectedBoard(targetSnap.boardId);
      setCircuitParts(targetSnap.circuitParts);
      setCircuitWires(targetSnap.circuitWires);
      setCircuitBbCols(targetSnap.circuitBbCols);

      const workspaceChanged =
        JSON.stringify(targetSnap.workspaceState) !==
        JSON.stringify(previousSnap.workspaceState);
      if (workspaceChanged) {
        setWorkspaceLoadSignal((prev) => ({
          version: prev.version + 1,
          state: targetSnap.workspaceState,
          preserveViewport: true,
        }));
      }

      // Auto-switch view so the user immediately sees the reverted/reapplied change
      if (actionOrigin === 'blocks') {
        if (viewRef.current === 'circuit_lab') {
          if (!user) isGuestSessionRef.current = true;
          setView('editor');
        }
        setStudioMode('blocks');
      } else if (actionOrigin === 'simulator' || actionOrigin === 'circuit_lab') {
        if (viewRef.current === 'editor') {
          setSimInitialWorkbenchMode('build');
          setStudioMode('simulator');
          setForceBuildModeNonce((n) => n + 1);
        }
      }

      if (direction === 'undo') {
        soundEffects.playDisconnect();
      } else {
        soundEffects.playConnect();
      }

      restoreReleaseTimerRef.current = window.setTimeout(() => {
        isRestoringHistoryRef.current = false;
      }, 140);
    },
    [user],
  );

  const handleGlobalUndo = useCallback(() => {
    const curr = globalHistoryRef.current;
    if (curr.past.length === 0) return;
    const previous = curr.past[curr.past.length - 1];
    const revertedAction = curr.present;
    const nextStack: GlobalHistoryStack = {
      past: curr.past.slice(0, -1),
      present: previous,
      future: [revertedAction, ...curr.future].slice(0, MAX_GLOBAL_HISTORY),
    };
    globalHistoryRef.current = nextStack;
    setGlobalHistory(nextStack);
    applyGlobalSnapshot(previous, revertedAction, revertedAction.origin, 'undo');
  }, [applyGlobalSnapshot]);

  const handleGlobalRedo = useCallback(() => {
    const curr = globalHistoryRef.current;
    if (curr.future.length === 0) return;
    const next = curr.future[0];
    const nextStack: GlobalHistoryStack = {
      past: [...curr.past, curr.present].slice(-MAX_GLOBAL_HISTORY),
      present: next,
      future: curr.future.slice(1),
    };
    globalHistoryRef.current = nextStack;
    setGlobalHistory(nextStack);
    applyGlobalSnapshot(next, curr.present, next.origin, 'redo');
  }, [applyGlobalSnapshot]);

  const canGlobalUndo = globalHistory.past.length > 0;
  const canGlobalRedo = globalHistory.future.length > 0;
  const globalUndoLabel = canGlobalUndo ? globalHistory.present.label : undefined;
  const globalRedoLabel = canGlobalRedo ? globalHistory.future[0].label : undefined;

  const blocklyGlobalHistoryBridge = useMemo(
    () => ({
      canUndo: canGlobalUndo,
      canRedo: canGlobalRedo,
      undoLabel: globalUndoLabel,
      redoLabel: globalRedoLabel,
      onUndo: handleGlobalUndo,
      onRedo: handleGlobalRedo,
      onCommitSnapshot: handleGlobalWorkspaceSnapshot,
    }),
    [
      canGlobalUndo,
      canGlobalRedo,
      globalUndoLabel,
      globalRedoLabel,
      handleGlobalUndo,
      handleGlobalRedo,
      handleGlobalWorkspaceSnapshot,
    ],
  );

  // Global Keyboard Shortcuts (Ctrl/Cmd+Z for Undo, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z for Redo)
  useEffect(() => {
    if (view !== 'editor' && view !== 'circuit_lab') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        wiringOpen ||
        projectModalOpen ||
        uploadModal.open ||
        authErrorModal.open ||
        btErrorModal.open
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod) return;
      const key = e.key.toLowerCase();

      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleGlobalUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleGlobalRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    view,
    wiringOpen,
    projectModalOpen,
    uploadModal.open,
    authErrorModal.open,
    btErrorModal.open,
    handleGlobalUndo,
    handleGlobalRedo,
  ]);

  const boardProfile = BOARD_PROFILES[selectedBoard];

  // Session restore gate: prevents flashing the Blockly editor while Firebase Auth/role loads
  if (
    !authReady ||
    (user && !roleReady && (view === 'landing' || view === 'teacher' || view === 'dashboard'))
  ) {
    return (
      <div className="min-h-[100dvh] lg:min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-11 h-11 rounded-[10px] bg-[#005F6B] border border-[#004650] flex items-center justify-center text-white shadow-sm">
            <Cpu className="w-6 h-6 animate-pulse" />
          </div>
          <div className="font-display text-lg font-bold tracking-tight text-[#0F172A]">
            TinkerBlocks
          </div>
          <p className="text-xs font-medium text-[#64748B]">
            Restoring your workspace...
          </p>
        </div>
      </div>
    );
  }

  // VIEW 0: Classroom Login & Self-Registration Portal (Student Code + PIN / Google)
  if (view === 'auth') {
    return (
      <>
        <ClassroomAuthPortal
          initialRoleTab={authPortalTab}
          googleBusy={authBusy}
          onGoogleSignIn={handleGoogleSignIn}
          onBackToLanding={() => runTransition('Home', () => setView('landing'))}
          onEnterGuestMode={() => handleEnterGuestMode()}
          onStudentAuthenticated={(profile) => {
            setIsTeacher(false);
            setRoleReady(true);
            setStudentProfile(profile);
            setView('dashboard');
          }}
          onTeacherAuthenticated={() => {
            setIsTeacher(true);
            setRoleReady(true);
            setStudentProfile(null);
            setView('teacher');
          }}
        />
        <AuthErrorModal
          isOpen={authErrorModal.open}
          title={authErrorModal.title}
          message={authErrorModal.message}
          onClose={() => setAuthErrorModal({ open: false, title: '', message: '' })}
          onRetry={authErrorModal.onRetry}
          retryLabel={authErrorModal.retryLabel}
        />
      </>
    );
  }

  // VIEW 1: Landing Page (when signed out)
  if (!user && (view === 'landing' || view === 'dashboard' || view === 'teacher')) {
    return (
      <>
        <LandingPage
          authBusy={authBusy}
          onOpenClassroomPortal={handleOpenClassroomPortal}
          onEnterGuestMode={handleEnterGuestMode}
          onOpenCircuitLab={() => runTransition('3D Circuit Lab', () => handleOpenCircuitLab())}
        />
        <AuthErrorModal
          isOpen={authErrorModal.open}
          title={authErrorModal.title}
          message={authErrorModal.message}
          onClose={() => setAuthErrorModal({ open: false, title: '', message: '' })}
          onRetry={authErrorModal.onRetry}
          retryLabel={authErrorModal.retryLabel}
        />
        <BluetoothErrorModal
          isOpen={btErrorModal.open}
          title={btErrorModal.title}
          message={btErrorModal.message}
          hexContent={compiledHex.hex}
          onClose={() => setBtErrorModal({ open: false, title: '', message: '' })}
          onReconnect={() => void handleConnectBluetooth()}
        />
      </>
    );
  }

  // VIEW 1B: Teacher Classroom Console (Authorized Teachers only)
  if (user && isTeacher && (view === 'teacher' || view === 'landing')) {
    return (
      <>
        <TeacherDashboard
          user={user}
          onSignOut={handleSignOut}
          onOpenMyStudio={() => runTransition('My Studio', () => setView('dashboard'))}
          onOpenCircuitLab={() => runTransition('3D Circuit Lab', () => handleOpenCircuitLab())}
        />
        <AuthErrorModal
          isOpen={authErrorModal.open}
          title={authErrorModal.title}
          message={authErrorModal.message}
          onClose={() => setAuthErrorModal({ open: false, title: '', message: '' })}
          onRetry={authErrorModal.onRetry}
          retryLabel={authErrorModal.retryLabel}
        />
      </>
    );
  }

  // VIEW 2: Student Personal Space / My Projects & Saved Circuits Dashboard (after signing in)
  if (user && (view === 'dashboard' || view === 'landing' || (view === 'teacher' && !isTeacher))) {
    return (
      <>
        <ProjectsDashboard
          user={user}
          studentProfile={studentProfile}
          isTeacher={isTeacher}
          onOpenTeacherDashboard={() => runTransition('Teacher Console', () => setView('teacher'))}
          activityEvents={studentActivity}
          completedChallengeIds={studentProfile?.completedChallengeIds ?? []}
          projects={cloudProjects}
          circuits={mergedDashboardCircuits}
          loading={cloudLoading}
          onSignOut={handleSignOut}
          onNewProject={handleDashboardNewProject}
          onOpenProject={handleDashboardOpenProject}
          onRenameProject={handleRenameCloudProject}
          onDuplicateProject={handleDuplicateCloudProject}
          onDeleteProject={handleDeleteCloudProjectById}
          onBulkDeleteProjects={handleBulkDeleteCloud}
          onOpenCircuitLab={handleOpenCircuitLab}
          onOpenCircuitInCoder={handleOpenCircuitInCoder}
          onRenameCircuit={handleDashboardRenameCircuit}
          onDeleteCircuit={handleDashboardDeleteCircuit}
        />
        <AuthErrorModal
          isOpen={authErrorModal.open}
          title={authErrorModal.title}
          message={authErrorModal.message}
          onClose={() => setAuthErrorModal({ open: false, title: '', message: '' })}
          onRetry={authErrorModal.onRetry}
          retryLabel={authErrorModal.retryLabel}
        />
      </>
    );
  }

  // VIEW 2B: Standalone 3D Circuit Lab (accessible directly outside Coding Studio)
  if (view === 'circuit_lab') {
    return (
      <div className="h-[100dvh] lg:h-screen w-screen flex flex-col overflow-hidden bg-[#141E26] text-white">
        <header className="h-[52px] shrink-0 bg-[#005F6B] border-b border-[#004650] px-2.5 sm:px-4 lg:px-5 flex items-center justify-between gap-2 lg:gap-3 z-30">
          <div className="flex items-center gap-2 lg:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() =>
                runTransition(
                  isTeacher ? 'Teacher Console' : user ? 'My Space' : 'Home',
                  () => {
                    setLocalCircuits(loadLocalCircuits());
                    setView(user ? (isTeacher ? 'teacher' : 'dashboard') : 'landing');
                  },
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] bg-[#004E58] hover:bg-[#00444D] border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer shrink-0"
            >
              {isTeacher ? <ShieldCheck className="w-3.5 h-3.5" /> : <Home className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {isTeacher ? 'Teacher Console' : user ? 'My Space' : 'Home'}
              </span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-[6px] bg-[#00878F] border border-white/20 flex items-center justify-center text-white shrink-0">
                <Box className="w-4 h-4" />
              </div>
              <span className="font-display text-xs sm:text-sm font-bold tracking-tight text-white truncate">
                <span className="sm:hidden">3D Lab</span>
                <span className="hidden sm:inline">TinkerBlocks 3D Circuit Lab</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Global Undo / Redo */}
            <div className="inline-flex items-center rounded-[6px] bg-[#004E58] border border-white/15 overflow-hidden shrink-0">
              <button
                type="button"
                onClick={handleGlobalUndo}
                disabled={!canGlobalUndo}
                title={globalUndoLabel ? `Undo: ${globalUndoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
                aria-label={globalUndoLabel ? `Undo ${globalUndoLabel}` : 'Undo'}
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#00444D] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Undo</span>
              </button>
              <div className="w-px h-4 bg-white/20" aria-hidden="true" />
              <button
                type="button"
                onClick={handleGlobalRedo}
                disabled={!canGlobalRedo}
                title={globalRedoLabel ? `Redo: ${globalRedoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'}
                aria-label={globalRedoLabel ? `Redo ${globalRedoLabel}` : 'Redo'}
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#00444D] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
              >
                <Redo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Redo</span>
              </button>
            </div>

            <select
              aria-label="Select 3D Microcontroller Board"
              value={selectedBoard}
              onChange={(e) => handleBoardSelectionChange(e.target.value as BoardId)}
              className="max-w-[128px] sm:max-w-[200px] px-2 sm:px-2.5 py-1.5 rounded-[6px] bg-[#004E58] hover:bg-[#00444D] border border-white/15 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[#38BDF8] cursor-pointer truncate"
            >
              {BOARD_GROUPS.map((group) => (
                <optgroup key={group.family} label={group.label} className="text-[#475569] bg-white">
                  {group.boards.map((id) => (
                    <option key={id} value={id} className="text-[#0F172A] bg-white">
                      {BOARD_PROFILES[id].shortLabel}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                if (!user) isGuestSessionRef.current = true;
                setStudioMode('blocks');
                setView('editor');
              }}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[6px] bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span className="sm:hidden">Code</span>
              <span className="hidden sm:inline">Open in Blocks Coder</span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-h-0">
          <VirtualCircuit
            ast={EMPTY_AST}
            boardId={selectedBoard}
            onBoardChange={handleBoardSelectionChange}
            standaloneBuildMode
            onSerialLog={handleAppendSerialLog}
            onBackToBlocks={() => {
              if (!user) isGuestSessionRef.current = true;
              setStudioMode('blocks');
              setView('editor');
            }}
            onLoadWorkspaceState={(state, title) => {
              setProjectTitle(title);
              setActiveCloudId(undefined);
              setSaveStatus(user ? 'unsaved' : 'saved');
              setWorkspaceLoadSignal((prev) => ({
                version: prev.version + 1,
                state,
                clearHistory: true,
              }));
              commitGlobalHistory({ workspaceState: state }, `Load Sketch "${title}"`, 'blocks');
            }}
            user={user}
            cloudCircuits={cloudCircuits}
            onSaveCloudCircuit={user ? handleSaveCloudCircuitAction : undefined}
            onRenameCloudCircuit={user ? handleRenameCloudCircuitAction : undefined}
            onDeleteCloudCircuit={user ? handleDeleteCloudCircuitAction : undefined}
            initialCircuit={activeBuildCircuit}
            initialCircuitNonce={activeBuildCircuitNonce}
            onOpenInBlocksCoder={handleOpenCircuitInCoder}
            controlledCircuit={controlledCircuit}
            onCircuitChange={handleGlobalCircuitChange}
            globalCanUndo={canGlobalUndo}
            onGlobalUndo={handleGlobalUndo}
            forceBuildModeNonce={forceBuildModeNonce}
            initialCompletedChallengeIds={studentProfile?.completedChallengeIds}
            onChallengeCompleted={handleChallengeCompleted}
          />
        </main>
      </div>
    );
  }

  // VIEW 3: Authentic 3-Column Hardware Engineering Studio
  return (
    <div className="h-[100dvh] lg:h-screen w-screen flex flex-col overflow-hidden bg-[#F8FAFC] text-[#0F172A]">
      {/* 1. Authentic Arduino Studio Header (#005F6B, 52px height) */}
      <header className="h-[52px] shrink-0 bg-[#005F6B] border-b border-[#004650] px-2.5 sm:px-4 lg:px-5 flex items-center justify-between gap-2 lg:gap-3 z-30">
        {/* Left Zone: Brand + Inline Editable Project Name + File ▾ + Templates ▾ + Wiring */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {/* Brand */}
          <div className="flex items-center gap-2 shrink-0 pr-0.5 sm:pr-1">
            <div className="w-7 h-7 rounded-[6px] bg-[#00878F] border border-white/20 flex items-center justify-center text-white">
              <Cpu className="w-4 h-4" />
            </div>
            <span className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap hidden md:inline">
              TinkerBlocks
            </span>
          </div>

          {/* Inline Editable Project Name */}
          <div className="flex items-center gap-1.5 min-w-0">
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => {
                setProjectTitle(e.target.value);
                setSaveStatus('unsaved');
              }}
              onBlur={() => void persistActiveWorkspace()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              maxLength={80}
              aria-label="Project name"
              className="w-24 sm:w-40 px-2 sm:px-2.5 py-1 rounded-[6px] bg-[#004E58] border border-white/15 hover:border-white/30 focus:border-[#38BDF8] focus:bg-[#00444D] text-xs font-semibold text-white placeholder:text-white/60 focus:outline-none transition-colors truncate"
            />
            {saveStatus === 'saved' && (
              <span
                title="Saved"
                className="hidden xl:inline-flex items-center gap-0.5 text-[11px] font-medium text-[#A7F3D0] whitespace-nowrap"
              >
                <Check className="w-3 h-3" />
                <span>Saved</span>
              </span>
            )}
          </div>

          <div className="w-px h-5 bg-white/20 mx-0.5 hidden sm:block" aria-hidden="true" />

          {/* Compact File ▾ Dropdown */}
          <div className="relative shrink-0" ref={fileMenuRef}>
            <button
              type="button"
              onClick={() => {
                setFileMenuOpen((o) => !o);
                setTemplatesOpen(false);
              }}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-[6px] bg-[#004E58] hover:bg-[#00444D] border border-white/15 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>File</span>
              <ChevronDown className="w-3.5 h-3.5 text-white/75" />
            </button>

            {fileMenuOpen && (
              <div className="absolute left-0 mt-1.5 w-52 bg-white border border-[#CBD5E1] rounded-[6px] shadow-lg py-1 z-50 text-[#0F172A]">
                <button
                  type="button"
                  onClick={() => void handleReturnHome()}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 sm:py-2 text-left text-xs font-semibold hover:bg-[#F1F5F9] cursor-pointer"
                >
                  {isTeacher ? (
                    <ShieldCheck className="w-3.5 h-3.5 text-[#005F6B]" />
                  ) : (
                    <Home className="w-3.5 h-3.5 text-[#005F6B]" />
                  )}
                  <span>
                    {isTeacher ? 'Teacher Console' : user ? 'My Personal Space' : 'Home'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExplicitSave()}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 sm:py-2 text-left text-xs font-semibold hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>{user ? 'Save to Cloud' : 'Save Locally'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    setProjectModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 sm:py-2 text-left text-xs font-semibold hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#475569]" />
                  <span>Load Project...</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFileMenuOpen(false);
                    setWiringOpen(true);
                  }}
                  className="sm:hidden w-full flex items-center gap-2.5 px-3 py-2.5 text-left text-xs font-semibold hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <Cable className="w-3.5 h-3.5 text-[#059669]" />
                  <span>Wiring Guide</span>
                </button>

                <div className="my-1 border-t border-[#E2E8F0]" />

                <button
                  type="button"
                  onClick={() => triggerDownload('tinkerblocks_sketch.ino', cppCode)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 sm:py-2 text-left text-xs font-semibold hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>Download .ino</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerDownload('tinkerblocks_firmware.hex', compiledHex.hex)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 sm:py-2 text-left text-xs font-semibold hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#F97316]" />
                  <span>Download .hex</span>
                </button>
              </div>
            )}
          </div>

          {/* Class-Wise Templates ▾ Popover */}
          <div className="relative shrink-0" ref={templatesMenuRef}>
            <button
              type="button"
              onClick={() => {
                setTemplatesOpen((o) => {
                  const nextOpen = !o;
                  if (nextOpen) {
                    const matched = inferTemplateClassFromStudentClass(studentProfile?.className);
                    if (matched) setStudioTemplateClass(matched);
                  }
                  return nextOpen;
                });
                setFileMenuOpen(false);
              }}
              aria-label="Starter Templates"
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-[6px] bg-[#004E58] hover:bg-[#00444D] border border-white/15 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FDE047]" />
              <span className="hidden sm:inline">Templates</span>
              <ChevronDown className="w-3.5 h-3.5 text-white/75" />
            </button>

            {templatesOpen && (
              <div className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto top-[56px] sm:top-auto sm:mt-1.5 sm:w-[420px] max-w-[calc(100vw-24px)] bg-white border border-[#CBD5E1] rounded-[8px] shadow-xl z-50 text-[#0F172A] overflow-hidden">
                <div className="px-3 pt-2.5 pb-2 bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#005F6B]">
                      Class-Wise Templates
                    </span>
                    <span className="text-[11px] text-[#64748B]">
                      {studioTemplateClass === 'all'
                        ? `${STARTER_PROJECTS.length} sketches`
                        : TEMPLATE_CLASSES.find((c) => c.id === studioTemplateClass)?.themeTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                    {TEMPLATE_CLASSES.map((cls) => {
                      const active = studioTemplateClass === cls.id;
                      const isStudentClass =
                        inferTemplateClassFromStudentClass(studentProfile?.className) === cls.id;
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => setStudioTemplateClass(cls.id)}
                          className={`px-2 py-1 rounded text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#005F6B] text-white'
                              : 'bg-white border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]'
                          }`}
                        >
                          {cls.shortLabel}
                          {isStudentClass ? ' ★' : ''}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setStudioTemplateClass('all')}
                      className={`px-2 py-1 rounded text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        studioTemplateClass === 'all'
                          ? 'bg-[#0F172A] text-white'
                          : 'bg-white border border-[#CBD5E1] text-[#475569] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      All
                    </button>
                  </div>
                </div>

                <div className="max-h-[60vh] sm:max-h-[360px] overflow-y-auto divide-y divide-[#F1F5F9]">
                  {(studioTemplateClass === 'all'
                    ? STARTER_PROJECTS
                    : STARTER_PROJECTS.filter((s) => s.classId === studioTemplateClass)
                  ).map((starter) => (
                    <button
                      key={starter.id}
                      type="button"
                      onClick={() => loadStarterIntoEditor(starter.id)}
                      className="w-full text-left px-3 py-2.5 hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F172A] truncate">
                          {starter.name}
                        </span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1] shrink-0">
                          {starter.classLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#64748B] mt-0.5 leading-snug">
                        {starter.subtitle}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                        {starter.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Wiring Button */}
          <button
            type="button"
            onClick={() => setWiringOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] bg-[#004E58] hover:bg-[#00444D] border border-white/15 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Cable className="w-3.5 h-3.5 text-[#34D399]" />
            <span className="hidden xl:inline">Wiring</span>
          </button>

          {/* Global Undo / Redo across Blocks & 3D Circuit */}
          <div className="hidden sm:inline-flex items-center rounded-[6px] bg-[#004E58] border border-white/15 overflow-hidden shrink-0">
            <button
              type="button"
              onClick={handleGlobalUndo}
              disabled={!canGlobalUndo}
              title={globalUndoLabel ? `Undo: ${globalUndoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
              aria-label={globalUndoLabel ? `Undo ${globalUndoLabel}` : 'Undo'}
              className="inline-flex items-center justify-center p-1.5 text-white hover:bg-[#00444D] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-white/20" aria-hidden="true" />
            <button
              type="button"
              onClick={handleGlobalRedo}
              disabled={!canGlobalRedo}
              title={globalRedoLabel ? `Redo: ${globalRedoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'}
              aria-label={globalRedoLabel ? `Redo ${globalRedoLabel}` : 'Redo'}
              className="inline-flex items-center justify-center p-1.5 text-white hover:bg-[#00444D] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center Zone: Prominent Segmented Toggle (Laptop/Desktop lg+ identical; moved to sub-bar on < lg) */}
        <div
          role="tablist"
          aria-label="Workspace mode"
          className="hidden lg:inline-flex items-center p-0.5 rounded-[8px] bg-[#00414A] border border-white/20 shrink-0 shadow-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'blocks'}
            onClick={() => runTransition('Blocks & Code', () => setStudioMode('blocks'))}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[6px] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              studioMode === 'blocks'
                ? 'bg-white text-[#005F6B] shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Blocks &amp; Code</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'simulator'}
            onClick={() => runTransition('3D Simulator', () => setStudioMode('simulator'))}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              studioMode === 'simulator'
                ? 'bg-white text-[#005F6B] shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D Lab</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'schematic'}
            onClick={() => runTransition('Schematic Studio', () => setStudioMode('schematic'))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              studioMode === 'schematic'
                ? 'bg-white text-[#005F6B] shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            <span>Schematic</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'pcb'}
            onClick={() => runTransition('PCB Studio', () => setStudioMode('pcb'))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              studioMode === 'pcb'
                ? 'bg-white text-[#005F6B] shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            <span>PCB</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'casing'}
            onClick={() => runTransition('3D Casing Studio', () => setStudioMode('casing'))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              studioMode === 'casing'
                ? 'bg-white text-[#005F6B] shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
            }`}
          >
            <span>3D Casing</span>
          </button>
        </div>

        {/* Right Zone: Simulate Quick-Jump + Board Selector + Connect + Upload */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pr-0.5 sm:pr-1">
          {studioMode === 'blocks' && (
            <button
              type="button"
              onClick={handleLaunchSimulator}
              title="Open 3D Simulator and run sketch"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Simulate</span>
              <Play className="w-3 h-3 fill-current" />
            </button>
          )}

          <label className="sr-only" htmlFor="board-selector">
            Select Arduino Board
          </label>
          <select
            id="board-selector"
            value={selectedBoard}
            onChange={async (e) => {
              const nextBoard = e.target.value as BoardId;
              if (connection) {
                await disconnectHardware(connection);
                setConnection(null);
              }
              handleBoardSelectionChange(nextBoard);
            }}
            className="hidden md:block max-w-[195px] px-2.5 py-1.5 rounded-[6px] bg-[#004E58] hover:bg-[#00444D] border border-white/15 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[#38BDF8] cursor-pointer whitespace-nowrap truncate"
          >
            {BOARD_GROUPS.map((group) => (
              <optgroup key={group.family} label={group.label} className="text-[#475569] bg-white">
                {group.boards.map((id) => (
                  <option key={id} value={id} className="text-[#0F172A] bg-white">
                    {BOARD_PROFILES[id].shortLabel}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleConnectBluetooth()}
            disabled={isConnecting}
            className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              connection
                ? 'bg-[#059669] border-[#34D399] text-white hover:bg-[#047857]'
                : 'bg-[#004E58] border-white/20 text-white hover:bg-[#00444D]'
            }`}
          >
            {connection ? (
              <>
                <BluetoothConnected className="w-3.5 h-3.5" />
                <span>Connected</span>
              </>
            ) : (
              <>
                <Bluetooth className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>{isConnecting ? 'Pairing...' : 'Connect'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void runUpload()}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-[6px] bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload</span>
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Unified 3-Tab Workspace Switcher (< lg) */}
      <div
        role="tablist"
        aria-label="Mobile workspace view"
        className="lg:hidden shrink-0 grid grid-cols-3 gap-1.5 px-2.5 py-1.5 bg-white border-b border-[#CBD5E1]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={studioMode === 'blocks' && mobileBlocksPane === 'blocks'}
          onClick={() => {
            setStudioMode('blocks');
            setMobileBlocksPane('blocks');
          }}
          className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-[6px] text-xs font-bold border transition-colors cursor-pointer ${
            studioMode === 'blocks' && mobileBlocksPane === 'blocks'
              ? 'bg-[#005F6B] border-[#005F6B] text-white shadow-xs'
              : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155]'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
          <span>Blocks</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={studioMode === 'blocks' && mobileBlocksPane === 'inspector'}
          onClick={() => {
            setStudioMode('blocks');
            setMobileBlocksPane('inspector');
          }}
          className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-[6px] text-xs font-bold border transition-colors cursor-pointer ${
            studioMode === 'blocks' && mobileBlocksPane === 'inspector'
              ? 'bg-[#005F6B] border-[#005F6B] text-white shadow-xs'
              : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155]'
          }`}
        >
          <Code2 className="w-3.5 h-3.5 shrink-0" />
          <span>C++ &amp; AI</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={studioMode === 'simulator'}
          onClick={() => setStudioMode('simulator')}
          className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-[6px] text-xs font-bold border transition-colors cursor-pointer ${
            studioMode === 'simulator'
              ? 'bg-[#005F6B] border-[#005F6B] text-white shadow-xs'
              : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155]'
          }`}
        >
          <Box className="w-3.5 h-3.5 shrink-0" />
          <span>3D Sim</span>
        </button>
      </div>

      {/* 2. Dedicated Full-Size Workspace Modes */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row relative">
        {/* Mode 1 — Blocks & Code (Default: ~70% Blockly Canvas + ~30% C++ / AI Inspector) */}
        <section
          aria-label="Visual Blockly Canvas"
          className={`h-full min-h-0 min-w-0 lg:w-[70%] lg:flex-1 ${
            studioMode === 'blocks'
              ? mobileBlocksPane === 'blocks'
                ? 'block flex-1'
                : 'hidden lg:block'
              : 'hidden'
          }`}
        >
          <BlocklyEditor
            workspaceLoadSignal={workspaceLoadSignal}
            onWorkspaceChange={handleWorkspaceChange}
            isActive={studioMode === 'blocks'}
            globalHistory={blocklyGlobalHistoryBridge}
          />
        </section>

        <aside
          aria-label="Code and AI Inspector"
          className={`h-full min-h-0 border-l border-[#CBD5E1] flex-col bg-white lg:w-[30%] lg:min-w-[330px] lg:max-w-[460px] lg:shrink-0 ${
            studioMode === 'blocks'
              ? mobileBlocksPane === 'inspector'
                ? 'flex flex-1 lg:flex-none'
                : 'hidden lg:flex'
              : 'hidden'
          }`}
        >
          {/* Top Tabs: C++ Code | AI Tutor */}
          <div className="shrink-0 flex items-center bg-[#F8FAFC] border-b border-[#CBD5E1] px-2 pt-1.5 gap-1">
            <button
              type="button"
              onClick={() => setRightTab('code')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-t-[6px] text-xs font-semibold border-t border-x transition-colors whitespace-nowrap cursor-pointer ${
                rightTab === 'code'
                  ? 'bg-white border-[#CBD5E1] text-[#0F172A] -mb-px pb-[9px]'
                  : 'bg-transparent border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>C++ Code</span>
            </button>

            <button
              type="button"
              onClick={() => setRightTab('tutor')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-t-[6px] text-xs font-semibold border-t border-x transition-colors whitespace-nowrap cursor-pointer ${
                rightTab === 'tutor'
                  ? 'bg-white border-[#CBD5E1] text-[#0F172A] -mb-px pb-[9px]'
                  : 'bg-transparent border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Bot className="w-3.5 h-3.5 text-[#005F6B]" />
              <span>AI Tutor</span>
            </button>
          </div>

          {/* Active Inspector Tab */}
          <div className="flex-1 min-h-0">
            {rightTab === 'code' ? (
              <CodePreviewPanel cppCode={cppCode} boardLabel={boardProfile.shortLabel} />
            ) : (
              <AiCodingBuddy
                cppCode={cppCode}
                boardLabel={boardProfile.label}
                projectTitle={projectTitle}
              />
            )}
          </div>

          {/* Bottom Collapsible Serial Monitor & Build Info Drawer */}
          <SerialBuildDrawer
            compiledHex={compiledHex}
            serialLogs={serialLogs}
            onClearLogs={() => setSerialLogs([])}
            onSendSerial={(text) => handleAppendSerialLog('RX', text)}
          />
        </aside>

        {/* Mode 2 — Full-Screen 3D Hardware Simulator (w-full h-full below header) */}
        {studioMode === 'simulator' && (
          <section
            aria-label="3D Hardware Simulator"
            className="w-full h-full min-h-0 flex-1"
          >
            <VirtualCircuit
              ast={programAst}
              boardId={selectedBoard}
              onBoardChange={handleBoardSelectionChange}
              initialWorkbenchMode={simInitialWorkbenchMode}
              onSerialLog={handleAppendSerialLog}
              autoStartSignal={simAutoStartSignal}
              onBackToBlocks={() => setStudioMode('blocks')}
              onLoadWorkspaceState={(state, title) => {
                setProjectTitle(title);
                setActiveCloudId(undefined);
                setSaveStatus(user ? 'unsaved' : 'saved');
                setWorkspaceLoadSignal((prev) => ({
                  version: prev.version + 1,
                  state,
                  clearHistory: true,
                }));
                commitGlobalHistory({ workspaceState: state }, `Load Sketch "${title}"`, 'blocks');
              }}
              user={user}
              cloudCircuits={cloudCircuits}
              onSaveCloudCircuit={user ? handleSaveCloudCircuitAction : undefined}
              onRenameCloudCircuit={user ? handleRenameCloudCircuitAction : undefined}
              onDeleteCloudCircuit={user ? handleDeleteCloudCircuitAction : undefined}
              initialCircuit={activeBuildCircuit}
              initialCircuitNonce={activeBuildCircuitNonce}
              controlledCircuit={controlledCircuit}
              onCircuitChange={handleGlobalCircuitChange}
              globalCanUndo={canGlobalUndo}
              onGlobalUndo={handleGlobalUndo}
              forceBuildModeNonce={forceBuildModeNonce}
              initialCompletedChallengeIds={studentProfile?.completedChallengeIds}
              onChallengeCompleted={handleChallengeCompleted}
            />
          </section>
        )}

        {/* Mode 3 — Lazy-loaded 2D Schematic Studio + Live ERC */}
        {studioMode === 'schematic' && (
          <section aria-label="2D Schematic Studio" className="w-full h-full min-h-0 flex-1 flex flex-col">
            <Suspense fallback={<div className="flex-1 flex items-center justify-center bg-[#0B1220] text-cyan-300 text-sm">Loading Schematic Studio…</div>}>
              <div className="flex-1 min-h-0">
                <LazySchematicStudio
                  onLoadDemoCircuit={(parts, wires) => {
                    setCircuitParts(parts);
                    setCircuitWires(wires);
                  }}
                  onConvertToPcb={() => {
                    const snap = buildProjectSnapshotFromCircuit(circuitParts, circuitWires, selectedBoard, cppCode);
                    const pcbRes = convertComponentsToPcb(snap.components);
                    useProjectStore.getState().setPcbState({
                      converted: true,
                      footprints: pcbRes.footprints,
                      ratsnest: pcbRes.ratsnest,
                    });
                    useProjectStore.getState().setCasingState({ cutouts: pcbRes.cutouts });
                    setStudioMode('pcb');
                  }}
                />
              </div>
              <div className="shrink-0 p-2 bg-[#070D17] border-t border-[#1E293B]">
                <LazyCrossLayerAiPanel
                  onMutateCircuit={(nextParts, nextWires) => {
                    setCircuitParts(nextParts);
                    setCircuitWires(nextWires);
                  }}
                />
              </div>
            </Suspense>
          </section>
        )}

        {/* Mode 4 — Lazy-loaded 2D PCB Studio + Auto-Router + DRC + Export */}
        {studioMode === 'pcb' && (
          <section aria-label="2D PCB Studio" className="w-full h-full min-h-0 flex-1 flex flex-col">
            <Suspense fallback={<div className="flex-1 flex items-center justify-center bg-[#070D17] text-amber-300 text-sm">Loading PCB Studio…</div>}>
              <LazyPcbStudio onOpenCasing={() => setStudioMode('casing')} />
            </Suspense>
          </section>
        )}

        {/* Mode 5 — Lazy-loaded Parametric 3D Casing Studio */}
        {studioMode === 'casing' && (
          <section aria-label="3D Casing Studio" className="w-full h-full min-h-0 flex-1 flex flex-col overflow-hidden">
            <Suspense fallback={<div className="flex-1 flex items-center justify-center bg-[#070D17] text-teal-300 text-sm">Loading 3D Casing Studio…</div>}>
              <div className="flex-1 min-h-0 overflow-hidden">
                <LazyCasingStudio />
              </div>
              <div className="shrink-0 p-2 bg-[#070D17] border-t border-[#1E293B]">
                <LazyCrossLayerAiPanel
                  onMutateCircuit={(nextParts, nextWires) => {
                    setCircuitParts(nextParts);
                    setCircuitWires(nextWires);
                  }}
                />
              </div>
            </Suspense>
          </section>
        )}
      </main>

      {/* Modals */}
      <WiringGuideModal
        isOpen={wiringOpen}
        onClose={() => setWiringOpen(false)}
        ast={programAst}
        boardId={selectedBoard}
      />

      <ProjectLibraryModal
        isOpen={projectModalOpen}
        onClose={() => setProjectModalOpen(false)}
        user={user}
        onSignIn={async () => {
          setProjectModalOpen(false);
          handleOpenClassroomPortal('student');
        }}
        currentBoardId={selectedBoard}
        cloudProjects={cloudProjects}
        localProjects={localProjects}
        onSaveProject={handleSaveProjectFromModal}
        onLoadProject={handleDashboardOpenProject}
        onDeleteProject={handleDeleteSavedProjectFromModal}
      />

      <UploadProgressModal
        isOpen={uploadModal.open}
        boardLabel={boardProfile.label}
        progress={uploadModal.progress}
        error={uploadModal.error}
        hexContent={compiledHex.hex}
        byteSize={compiledHex.byteSize}
        onClose={() => setUploadModal({ open: false, progress: null, error: null })}
        onRetry={() => void runUpload()}
      />

      <AuthErrorModal
        isOpen={authErrorModal.open}
        title={authErrorModal.title}
        message={authErrorModal.message}
        onClose={() => setAuthErrorModal({ open: false, title: '', message: '' })}
        onRetry={authErrorModal.onRetry}
        retryLabel={authErrorModal.retryLabel}
      />

      <BluetoothErrorModal
        isOpen={btErrorModal.open}
        title={btErrorModal.title}
        message={btErrorModal.message}
        hexContent={compiledHex.hex}
        onClose={() => setBtErrorModal({ open: false, title: '', message: '' })}
        onReconnect={() => void handleConnectBluetooth()}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TransitionProvider>
        <TinkerBlocksStudio />
      </TransitionProvider>
    </ErrorBoundary>
  );
}
