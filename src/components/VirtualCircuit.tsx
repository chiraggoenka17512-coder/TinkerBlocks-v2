import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BOARD_PROFILES,
  MELODY_PRESETS,
  type AnalogPinName,
  type BoardId,
  type BooleanExpr,
  type DisplaySimState,
  type NumericExpr,
  type PinSimulationState,
  type ProgramAst,
  type StatementNode,
} from '../arduino/types';
import {
  clearActiveCircuitDraft,
  deleteLocalCircuit,
  loadActiveCircuitDraft,
  loadLocalCircuits,
  renameLocalCircuit,
  saveActiveCircuitDraft,
  saveLocalCircuit,
  type ActiveCircuitDraft,
} from '../utils/circuitStorage';
import { soundEffects } from '../utils/soundEffects';
import { buildCircuitAssemblyPlan } from './workbench3d/autoAssembler';
import { solveBreadboardCircuit } from './workbench3d/breadboardNetSolver';
import {
  CIRCUIT_CHALLENGES,
  loadCompletedChallengeIds,
  SANDBOX_CIRCUIT_STORAGE_KEY,
  saveCompletedChallengeIds,
  type CircuitChallenge,
} from './workbench3d/circuitChallenges';
import { evaluateCircuitContinuity } from './workbench3d/circuitContinuity';
import { CircuitLibraryModal } from './workbench3d/CircuitLibraryModal';
import {
  COMPONENT_DEFINITIONS,
  isPartCompatibleWithContext,
} from './workbench3d/componentBlueprints';
import type { CustomPartDragPayload, CustomPlacedPart } from './workbench3d/PartsTray';
import { SchematicViewerModal } from './workbench3d/SchematicViewerModal';
import {
  buildBoardRoverHardware,
  buildRoverAvoidanceAst,
  buildRoverAvoidanceWorkspaceState,
} from './workbench3d/robotPresets';
import { createUnwiredRoverKitPreset } from './workbench3d/roboticsChassis3D';
import {
  BB_LEFT_X,
  BB_POS,
  BB_TOP_Y,
  bbColLocalX,
  bbHoleId,
  checkPartFootprintCollision,
  formatSocketShortLabel,
  getBbRightX,
  getMinRequiredBbCols,
  getSocketCoord,
  isBenchMountKind,
  isHybridBreadboardOrBenchKind,
  PITCH,
  resolveWorkbenchCollisions,
  setActiveBoardId,
  setBreadboardColumns,
  snapPartToBreadboardGrid,
} from './workbench3d/socketRegistry';
import {
  MULTIMETER_MODE_ORDER,
  WIRE_COLOR_SWATCHES,
  type BuildSubMode,
  type BuildTool,
  type CircuitFault,
  type SavedCircuit,
  type StudentPart,
  type StudentWire,
  type WorkbenchMode,
} from './workbench3d/studentCircuitTypes';
import {
  Workbench3DCanvas,
  type ExtraSensorSimValues,
  type LiveSimulationSnapshot,
} from './workbench3d/Workbench3DCanvas';

export interface SerialLogEntry {
  id: number;
  time: string;
  direction: 'TX' | 'RX' | 'SIM';
  text: string;
}

export interface VirtualCircuitProps {
  ast: ProgramAst;
  boardId?: BoardId;
  onBoardChange?: (boardId: BoardId) => void;
  standaloneBuildMode?: boolean;
  initialWorkbenchMode?: WorkbenchMode;
  onSerialLog: (direction: 'TX' | 'RX' | 'SIM', text: string) => void;
  autoStartSignal?: number;
  onBackToBlocks?: () => void;
  onLoadWorkspaceState?: (workspaceState: Record<string, unknown>, title: string) => void;
  user?: User | null;
  cloudCircuits?: SavedCircuit[];
  onSaveCloudCircuit?: (input: {
    id?: string;
    name: string;
    boardId: BoardId;
    bbCols: number;
    parts: StudentPart[];
    wires: StudentWire[];
  }) => Promise<string>;
  onRenameCloudCircuit?: (id: string, newName: string) => Promise<void>;
  onDeleteCloudCircuit?: (id: string) => Promise<void>;
  initialCircuit?: SavedCircuit | null;
  initialCircuitNonce?: number;
  onOpenInBlocksCoder?: (circuit: {
    id: string | null;
    name: string;
    boardId: BoardId;
    bbCols: number;
    parts: StudentPart[];
    wires: StudentWire[];
  }) => void;
  controlledCircuit?: {
    parts: StudentPart[];
    wires: StudentWire[];
    bbCols: number;
  };
  onCircuitChange?: (
    next: { parts: StudentPart[]; wires: StudentWire[]; bbCols: number },
    label: string,
    recordHistory?: boolean,
  ) => void;
  globalCanUndo?: boolean;
  onGlobalUndo?: () => void;
  forceBuildModeNonce?: number;
  initialCompletedChallengeIds?: string[];
  onChallengeCompleted?: (
    challengeId: string,
    challengeTitle: string,
    allCompletedIds: string[],
  ) => void;
  disableAutosave?: boolean;
}

interface RgbVisualState {
  active: boolean;
  rPin: number;
  gPin: number;
  bPin: number;
  colorHex: string;
  r: number;
  g: number;
  b: number;
}

interface MotorVisualState {
  active: boolean;
  dirPin: number;
  pwmPin: number;
  direction: 'FORWARD' | 'BACKWARD';
  speed: number;
}

interface CircuitSnapshot {
  parts: StudentPart[];
  wires: StudentWire[];
}

const DIGITAL_PIN_LIST = [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

const INITIAL_DISPLAY_STATE: DisplaySimState = {
  lcdLines: ['', ''],
  oledCommands: [],
  sevenSegDigit: '',
};

function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 0, g: 229, b: 255 };
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return { r, g, b };
}

const EMPTY_INITIAL_BENCH = {
  id: null as string | null,
  name: 'Untitled Circuit',
  bbCols: 30,
  parts: [] as StudentPart[],
  wires: [] as StudentWire[],
};

function writeLcdLine(existing: string, col: number, text: string): string {
  const safeCol = Math.max(0, Math.min(15, Math.round(col)));
  const chars = existing.padEnd(16, ' ').slice(0, 16).split('');
  for (let i = 0; i < text.length && safeCol + i < 16; i++) {
    chars[safeCol + i] = text[i];
  }
  return chars.join('').trimEnd();
}

export function VirtualCircuit({
  ast,
  boardId = 'uno-hc05',
  onBoardChange,
  standaloneBuildMode = false,
  initialWorkbenchMode,
  onSerialLog,
  autoStartSignal = 0,
  onBackToBlocks = () => {},
  onLoadWorkspaceState,
  user = null,
  cloudCircuits = [],
  onSaveCloudCircuit,
  onRenameCloudCircuit,
  onDeleteCloudCircuit,
  initialCircuit = null,
  initialCircuitNonce = 0,
  onOpenInBlocksCoder,
  controlledCircuit,
  onCircuitChange,
  globalCanUndo,
  onGlobalUndo,
  forceBuildModeNonce = 0,
  initialCompletedChallengeIds,
  onChallengeCompleted,
  disableAutosave = false,
}: VirtualCircuitProps) {
  const [isRunning, setIsRunning] = useState(true);
  const [restartNonce, setRestartNonce] = useState(0);

  // Interactive Build Mode vs Auto-Wire Mode state
  const [workbenchMode, setWorkbenchMode] = useState<WorkbenchMode>(
    standaloneBuildMode ? 'build' : (initialWorkbenchMode ?? 'autowire'),
  );
  const workbenchModeRef = useRef<WorkbenchMode>(workbenchMode);
  workbenchModeRef.current = workbenchMode;

  useEffect(() => {
    if (standaloneBuildMode && workbenchMode === 'autowire') {
      setWorkbenchMode('build');
    }
  }, [standaloneBuildMode, workbenchMode]);

  // X-Ray Electron Flow + Pin Labels + Robotics Arena Mode states
  const [xrayMode, setXrayMode] = useState(false);
  const [showPinLabels, setShowPinLabels] = useState(true);
  const [roboticsDriveMode, setRoboticsDriveMode] = useState(false);
  const [sonarConeVisible, setSonarConeVisible] = useState(true);
  const [resetRoverNonce, setResetRoverNonce] = useState(0);
  const [roboticsTelemetry, setRoboticsTelemetry] = useState({
    leftRpm: 0,
    rightRpm: 0,
    sonarCm: 120,
    echoUs: 6960,
    obstacleDetected: false,
  });

  const lastForceBuildNonceRef = useRef(forceBuildModeNonce);
  useEffect(() => {
    if (forceBuildModeNonce === 0 || forceBuildModeNonce === lastForceBuildNonceRef.current) return;
    lastForceBuildNonceRef.current = forceBuildModeNonce;
    setWorkbenchMode('build');
    setPendingWireStartSocketId(null);
  }, [forceBuildModeNonce]);

  const [buildTool, setBuildTool] = useState<BuildTool>('wire');
  const [wireColor, setWireColor] = useState<string>(WIRE_COLOR_SWATCHES[0].hex);
  const [pendingWireStartSocketId, setPendingWireStartSocketId] = useState<string | null>(null);
  const pendingWireStartSocketIdRef = useRef<string | null>(pendingWireStartSocketId);
  pendingWireStartSocketIdRef.current = pendingWireStartSocketId;
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [buildSubMode, setBuildSubMode] = useState<BuildSubMode>(
    standaloneBuildMode ? 'sandbox' : 'challenges',
  );
  const [activeChallengeId, setActiveChallengeId] = useState<string>(CIRCUIT_CHALLENGES[0].id);
  const [completedChallengeIds, setCompletedChallengeIds] = useState<string[]>(() =>
    loadCompletedChallengeIds(),
  );

  // Saved Circuits Library + Autosave Recovery + Schematic Modal state
  // Always open on a fresh blank canvas unless an explicit initialCircuit is provided.
  const [activeCircuitId, setActiveCircuitId] = useState<string | null>(
    initialCircuit?.id ?? EMPTY_INITIAL_BENCH.id,
  );
  const [activeCircuitName, setActiveCircuitName] = useState<string>(
    initialCircuit?.name ?? EMPTY_INITIAL_BENCH.name,
  );
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [localCircuits, setLocalCircuits] = useState<SavedCircuit[]>(() => loadLocalCircuits());
  const [autosaveDraft, setAutosaveDraft] = useState<ActiveCircuitDraft | null>(() =>
    disableAutosave ? null : loadActiveCircuitDraft(),
  );
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [schematicOpen, setSchematicOpen] = useState(false);

  useEffect(() => {
    if (autoStartSignal > 0) {
      setIsRunning(true);
      setRestartNonce((n) => n + 1);
    }
  }, [autoStartSignal]);

  const [showAllParts, setShowAllParts] = useState(false);
  const [localBbCols, setLocalBbCols] = useState(
    initialCircuit?.bbCols ?? EMPTY_INITIAL_BENCH.bbCols,
  );
  const isCircuitControlled = Boolean(controlledCircuit && onCircuitChange);
  const bbCols = isCircuitControlled ? controlledCircuit!.bbCols : localBbCols;
  const bbColsRef = useRef(bbCols);
  bbColsRef.current = bbCols;
  const onCircuitChangeRef = useRef(onCircuitChange);
  onCircuitChangeRef.current = onCircuitChange;
  const isCircuitControlledRef = useRef(isCircuitControlled);
  isCircuitControlledRef.current = isCircuitControlled;
  const [ultrasonicCm, setUltrasonicCm] = useState(35);
  const [ambientLightPct, setAmbientLightPct] = useState(65);
  const [dhtTempC, setDhtTempC] = useState(24);
  const [dhtHumidityPct, setDhtHumidityPct] = useState(50);
  const [extraSensors, setExtraSensors] = useState<ExtraSensorSimValues>({
    gasPpm: 180,
    flameDetected: false,
    pirMotion: false,
    gyroTiltX: 0,
    gyroTiltY: 0,
    soilMoisturePct: 45,
    soundLevelPct: 25,
    irObstacle: false,
    joystickX: 0,
    joystickY: 0,
  });
  const handleExtraSensorsChange = useCallback((patch: Partial<ExtraSensorSimValues>) => {
    setExtraSensors((prev) => ({ ...prev, ...patch }));
  }, []);

  const [pinStates, setPinStates] = useState<Record<number, PinSimulationState>>({});
  // Standalone 5V/3.3V Manual Pin Tester states (D2..D13 + D9 PWM)
  const [manualPinStates, setManualPinStates] = useState<
    Record<number, { mode: 'digital' | 'pwm'; value: number }>
  >({});

  const [stepLabel, setStepLabel] = useState(standaloneBuildMode ? 'Manual Pin Tester' : 'Ready');
  const [disconnectedWireIds, setDisconnectedWireIds] = useState<Set<string>>(() => new Set());
  const disconnectedWireIdsRef = useRef(disconnectedWireIds);
  disconnectedWireIdsRef.current = disconnectedWireIds;

  // Interactive Pushbuttons (Auto-Wire)
  const [pressedButtons, setPressedButtons] = useState<Record<number, boolean>>({});
  const pressedButtonsRef = useRef(pressedButtons);
  pressedButtonsRef.current = pressedButtons;

  // Slide Switch Toggle States (both Auto-Wire `pin:${n}` and Build Mode `${part.id}`)
  const [slideSwitchStates, setSlideSwitchStates] = useState<Record<string, boolean>>({});
  const slideSwitchStatesRef = useRef(slideSwitchStates);
  slideSwitchStatesRef.current = slideSwitchStates;

  // Display Simulator State (16x2 LCD, 128x64 OLED, 7-Segment Digit)
  const [displaySimState, setDisplaySimState] = useState<DisplaySimState>(INITIAL_DISPLAY_STATE);
  const displaySimStateRef = useRef(displaySimState);
  displaySimStateRef.current = displaySimState;

  // Student / Custom Placed Workbench Components + Student Jumper Wires + Undo History
  const [localCustomParts, setLocalCustomParts] = useState<CustomPlacedPart[]>(
    initialCircuit?.parts ?? EMPTY_INITIAL_BENCH.parts,
  );
  const customParts = isCircuitControlled ? controlledCircuit!.parts : localCustomParts;
  const customPartsRef = useRef(customParts);
  customPartsRef.current = customParts;

  const [localStudentWires, setLocalStudentWires] = useState<StudentWire[]>(
    initialCircuit?.wires ?? EMPTY_INITIAL_BENCH.wires,
  );
  const studentWires = isCircuitControlled ? controlledCircuit!.wires : localStudentWires;
  const studentWiresRef = useRef(studentWires);
  studentWiresRef.current = studentWires;

  const [undoStack, setUndoStack] = useState<CircuitSnapshot[]>([]);

  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      {
        parts: customPartsRef.current,
        wires: studentWiresRef.current,
      },
    ]);
    setHasUnsavedChanges(true);
  }, []);

  const commitCircuitMutation = useCallback(
    (
      next: { parts: CustomPlacedPart[]; wires: StudentWire[]; bbCols?: number },
      label: string,
      recordHistory = true,
    ) => {
      const nextCols = next.bbCols ?? bbColsRef.current;
      if (isCircuitControlledRef.current && onCircuitChangeRef.current) {
        onCircuitChangeRef.current(
          { parts: next.parts, wires: next.wires, bbCols: nextCols },
          label,
          recordHistory,
        );
        if (recordHistory) {
          setHasUnsavedChanges(true);
        }
      } else {
        if (recordHistory) {
          pushUndoSnapshot();
        }
        setLocalCustomParts(next.parts);
        setLocalStudentWires(next.wires);
        setLocalBbCols(nextCols);
      }
    },
    [pushUndoSnapshot],
  );

  // Apply external initialCircuit (or reset to a fresh blank bench when initialCircuit is null)
  const lastAppliedNonceRef = useRef(0);
  useEffect(() => {
    if (initialCircuitNonce === 0 || initialCircuitNonce === lastAppliedNonceRef.current) return;
    lastAppliedNonceRef.current = initialCircuitNonce;
    if (initialCircuit) {
      setActiveCircuitId(initialCircuit.id);
      setActiveCircuitName(initialCircuit.name);
      if (!isCircuitControlledRef.current) {
        setLocalBbCols(Math.max(30, Math.min(60, initialCircuit.bbCols || 30)));
        setLocalCustomParts(initialCircuit.parts);
        setLocalStudentWires(initialCircuit.wires);
      }
      setPendingWireStartSocketId(null);
      setSelectedPartId(null);
      setUndoStack([]);
      setHasUnsavedChanges(false);
      if (!standaloneBuildMode) {
        setWorkbenchMode('build');
      }
    } else {
      setActiveCircuitId(null);
      setActiveCircuitName('Untitled Circuit');
      if (!isCircuitControlledRef.current) {
        setLocalBbCols(30);
        setLocalCustomParts([]);
        setLocalStudentWires([]);
      }
      setPendingWireStartSocketId(null);
      setSelectedPartId(null);
      setUndoStack([]);
      setHasUnsavedChanges(false);
      if (!disableAutosave) {
        setAutosaveDraft(loadActiveCircuitDraft());
      }
    }
  }, [initialCircuit, initialCircuitNonce, standaloneBuildMode, disableAutosave]);

  // Auto-save non-empty Build Mode work to browser localStorage (never overwrite with blank canvas)
  useEffect(() => {
    if (disableAutosave) return;
    if (customParts.length === 0 && studentWires.length === 0) return;
    const nextDraft: ActiveCircuitDraft = {
      id: activeCircuitId,
      name: activeCircuitName,
      boardId,
      bbCols,
      parts: customParts,
      wires: studentWires,
      updatedAt: Date.now(),
    };
    saveActiveCircuitDraft(nextDraft);
    setAutosaveDraft(nextDraft);
    try {
      window.localStorage.setItem(
        SANDBOX_CIRCUIT_STORAGE_KEY,
        JSON.stringify({ parts: customParts, wires: studentWires }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    disableAutosave,
    activeCircuitId,
    activeCircuitName,
    boardId,
    bbCols,
    customParts,
    studentWires,
  ]);

  const [customLedLit, setCustomLedLit] = useState<Record<string, boolean>>({});
  const [customPressedButtons, setCustomPressedButtons] = useState<Record<string, boolean>>({});
  const customPressedButtonsRef = useRef(customPressedButtons);
  customPressedButtonsRef.current = customPressedButtons;

  const [customPotValues, setCustomPotValues] = useState<Record<string, number>>({});
  const customPotValuesRef = useRef(customPotValues);
  customPotValuesRef.current = customPotValues;

  // Interactive Rotary Potentiometers (A0-A5)
  const [analogValues, setAnalogValues] = useState<Record<AnalogPinName, number>>({
    A0: 512,
    A1: 256,
    A2: 768,
    A3: 0,
    A4: 512,
    A5: 1023,
  });
  const analogValuesRef = useRef(analogValues);
  analogValuesRef.current = analogValues;

  // Piezo Buzzer Active Visual State
  const [buzzerState, setBuzzerState] = useState<{ active: boolean; freq: number }>({
    active: false,
    freq: 523,
  });

  // RGB LED & DC Motor Visual States
  const [rgbState, setRgbState] = useState<RgbVisualState>({
    active: false,
    rPin: 9,
    gPin: 10,
    bPin: 11,
    colorHex: '#000000',
    r: 0,
    g: 0,
    b: 0,
  });

  const [motorState, setMotorState] = useState<MotorVisualState>({
    active: false,
    dirPin: 4,
    pwmPin: 5,
    direction: 'FORWARD',
    speed: 0,
  });

  // Executable AST for pre-coded Preset Bots when running inside Standalone 3D Studio
  const [presetBotAst, setPresetBotAst] = useState<ProgramAst | null>(null);

  // Effective pin states: merges manualPinStates when in standaloneBuildMode
  const effectivePinStates = useMemo(() => {
    if (!standaloneBuildMode) return pinStates;
    const merged: Record<number, PinSimulationState> = { ...pinStates };
    for (const [pinStr, st] of Object.entries(manualPinStates)) {
      merged[Number(pinStr)] = { mode: st.mode, value: st.value };
    }
    return merged;
  }, [standaloneBuildMode, pinStates, manualPinStates]);

  // Compute Auto-Assembled 3D Breadboard Plan & Closed-Loop Electrical Continuity
  const assemblyPlan = useMemo(() => {
    setActiveBoardId(boardId);
    setBreadboardColumns(bbCols);
    return buildCircuitAssemblyPlan(ast, showAllParts, bbCols);
  }, [ast, showAllParts, bbCols, boardId]);

  // Prune any disconnected wire IDs that are no longer present in the rebuilt circuit
  useEffect(() => {
    const validIds = new Set(assemblyPlan.wires.map((w) => w.id));
    setDisconnectedWireIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [assemblyPlan.wires]);

  const continuityReport = useMemo(
    () => evaluateCircuitContinuity(assemblyPlan, disconnectedWireIds),
    [assemblyPlan, disconnectedWireIds],
  );
  const continuityRef = useRef(continuityReport);
  continuityRef.current = continuityReport;

  // 555 Timer IC astable oscillator clock (~1.5 Hz square wave when a 555 is placed & sim is running)
  const hasIc555 = useMemo(
    () => customParts.some((p) => p.kind === 'ic555'),
    [customParts],
  );
  const [clock555High, setClock555High] = useState(true);
  useEffect(() => {
    if (!isRunning || !hasIc555) {
      setClock555High(false);
      return;
    }
    setClock555High(true);
    const id = window.setInterval(() => {
      setClock555High((prev) => !prev);
    }, 330);
    return () => window.clearInterval(id);
  }, [isRunning, hasIc555]);

  // Full Breadboard & General Electronics Net Solver + Hybrid MNA Solver
  const solveResult = useMemo(() => {
    setActiveBoardId(boardId);
    setBreadboardColumns(bbCols);
    return solveBreadboardCircuit({
      parts: customParts,
      wires: studentWires,
      pinStates: effectivePinStates,
      isRunning,
      buzzerActive: buzzerState.active,
      pressedCustomButtons: customPressedButtons,
      slideSwitchStates,
      sevenSegDigit: displaySimState.sevenSegDigit || '8',
      boardId,
      clock555High,
      customPotValues,
      ambientLightPct,
    });
  }, [
    boardId,
    bbCols,
    customParts,
    studentWires,
    effectivePinStates,
    isRunning,
    buzzerState.active,
    customPressedButtons,
    slideSwitchStates,
    displaySimState.sevenSegDigit,
    clock555High,
    customPotValues,
    ambientLightPct,
  ]);
  const solveRef = useRef(solveResult);
  solveRef.current = solveResult;

  // Evaluate Guided Challenge steps live against the Breadboard Net Solver
  const activeChallenge = useMemo(
    () => CIRCUIT_CHALLENGES.find((c) => c.id === activeChallengeId) ?? CIRCUIT_CHALLENGES[0],
    [activeChallengeId],
  );

  const stepResults = useMemo(() => {
    const ctx = {
      parts: customParts,
      wires: studentWires,
      solve: solveResult,
      isRunning,
    };
    return activeChallenge.steps.map((step) => step.verify(ctx));
  }, [activeChallenge, customParts, studentWires, solveResult, isRunning]);

  const guidedTargetSockets = useMemo(() => {
    if (workbenchMode !== 'build' || buildSubMode !== 'challenges') return [];
    const nextIdx = stepResults.findIndex((done) => !done);
    if (nextIdx < 0) return [];
    return activeChallenge.steps[nextIdx]?.highlightSockets ?? [];
  }, [workbenchMode, buildSubMode, activeChallenge, stepResults]);

  // Merge cloud-synced completed challenges into local state for cross-computer students
  useEffect(() => {
    if (!initialCompletedChallengeIds || initialCompletedChallengeIds.length === 0) return;
    setCompletedChallengeIds((prev) => {
      const merged = Array.from(new Set([...prev, ...initialCompletedChallengeIds]));
      if (merged.length === prev.length) return prev;
      saveCompletedChallengeIds(merged);
      return merged;
    });
  }, [initialCompletedChallengeIds]);

  const onChallengeCompletedRef = useRef(onChallengeCompleted);
  onChallengeCompletedRef.current = onChallengeCompleted;

  // Mark challenge complete & persist in localStorage + cloud callback when all steps pass
  useEffect(() => {
    if (workbenchMode !== 'build' || buildSubMode !== 'challenges') return;
    if (stepResults.length > 0 && stepResults.every(Boolean)) {
      setCompletedChallengeIds((prev) => {
        if (prev.includes(activeChallenge.id)) return prev;
        const next = [...prev, activeChallenge.id];
        saveCompletedChallengeIds(next);
        onChallengeCompletedRef.current?.(activeChallenge.id, activeChallenge.title, next);
        return next;
      });
    }
  }, [workbenchMode, buildSubMode, activeChallenge.id, activeChallenge.title, stepResults]);

  const varsRef = useRef<Map<string, number>>(new Map());
  const prevButtonEdgeRef = useRef<Record<number, boolean>>({});
  const runStartMsRef = useRef<number>(performance.now());
  const [txFlash, setTxFlash] = useState(false);

  const onSerialLogRef = useRef(onSerialLog);
  onSerialLogRef.current = onSerialLog;

  const runningRef = useRef(isRunning);
  runningRef.current = isRunning;

  const ultrasonicRef = useRef(ultrasonicCm);
  ultrasonicRef.current = ultrasonicCm;

  const ambientLightRef = useRef(ambientLightPct);
  ambientLightRef.current = ambientLightPct;

  const dhtTempRef = useRef(dhtTempC);
  dhtTempRef.current = dhtTempC;

  const dhtHumidityRef = useRef(dhtHumidityPct);
  dhtHumidityRef.current = dhtHumidityPct;

  const pinStatesRef = useRef(effectivePinStates);
  pinStatesRef.current = effectivePinStates;

  const motorAngleRef = useRef(0);
  const runTokenRef = useRef(0);

  // Synchronous 60fps snapshot ref read directly inside Workbench3DCanvas tick()
  const simRef = useRef<LiveSimulationSnapshot>({
    isRunning,
    workbenchMode,
    pinStates: effectivePinStates,
    pressedButtons,
    customPressedButtons,
    customLedLit,
    customPotValues,
    slideSwitchStates,
    analogValues,
    ultrasonicCm,
    ambientLightPct,
    dhtTempC,
    dhtHumidityPct,
    displaySimState,
    txFlash,
    buzzerActive: buzzerState.active,
    rgbState: {
      active: rgbState.active,
      rPin: rgbState.rPin,
      gPin: rgbState.gPin,
      bPin: rgbState.bPin,
      r: rgbState.r,
      g: rgbState.g,
      b: rgbState.b,
    },
    motorState: {
      active: motorState.active,
      dirPin: motorState.dirPin,
      pwmPin: motorState.pwmPin,
      direction: motorState.direction,
      speed: motorState.speed,
    },
    motorAngle: motorAngleRef.current,
    solveResult,
    extraSensors,
  });
  simRef.current.isRunning = isRunning;
  simRef.current.workbenchMode = workbenchMode;
  simRef.current.pinStates = effectivePinStates;
  simRef.current.pressedButtons = pressedButtons;
  simRef.current.customPressedButtons = customPressedButtons;
  simRef.current.customLedLit = customLedLit;
  simRef.current.customPotValues = customPotValues;
  simRef.current.slideSwitchStates = slideSwitchStates;
  simRef.current.analogValues = analogValues;
  simRef.current.ultrasonicCm = ultrasonicCm;
  simRef.current.ambientLightPct = ambientLightPct;
  simRef.current.dhtTempC = dhtTempC;
  simRef.current.dhtHumidityPct = dhtHumidityPct;
  simRef.current.displaySimState = displaySimState;
  simRef.current.txFlash = txFlash;
  simRef.current.buzzerActive = buzzerState.active;
  simRef.current.solveResult = solveResult;
  simRef.current.extraSensors = extraSensors;
  simRef.current.rgbState = {
    active: rgbState.active,
    rPin: rgbState.rPin,
    gPin: rgbState.gPin,
    bPin: rgbState.bPin,
    r: rgbState.r,
    g: rgbState.g,
    b: rgbState.b,
  };
  simRef.current.motorState = {
    active: motorState.active,
    dirPin: motorState.dirPin,
    pwmPin: motorState.pwmPin,
    direction: motorState.direction,
    speed: motorState.speed,
  };

  // Integrate DC motor rotor angle smoothly (works in both Auto-Wire and Build Mode!)
  useEffect(() => {
    if (!isRunning) return;
    let rafId = 0;
    let last = performance.now();
    const tickMotor = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (workbenchModeRef.current === 'autowire') {
        if (motorState.active && motorState.speed > 0 && continuityRef.current.motorOk) {
          const degPerSec = (motorState.speed / 255) * 540;
          const dir = motorState.direction === 'FORWARD' ? 1 : -1;
          motorAngleRef.current = (motorAngleRef.current + dir * degPerSec * dt) % 360;
          simRef.current.motorAngle = motorAngleRef.current;
        }
      } else {
        const dcBinding = Object.values(solveRef.current.partBindings).find(
          (b): b is Extract<typeof b, { kind: 'dcmotor' }> =>
            b.kind === 'dcmotor' && b.active && !solveRef.current.hasShortCircuit,
        );
        if (dcBinding) {
          const spd = Math.max(0.25, dcBinding.speed / 255);
          const dir = dcBinding.direction === 'BACKWARD' ? -1 : 1;
          motorAngleRef.current = (motorAngleRef.current + dir * spd * 540 * dt) % 360;
          simRef.current.motorAngle = motorAngleRef.current;
        }
      }
      rafId = window.requestAnimationFrame(tickMotor);
    };
    rafId = window.requestAnimationFrame(tickMotor);
    return () => window.cancelAnimationFrame(rafId);
  }, [isRunning, motorState.active, motorState.speed, motorState.direction]);

  // Stop buzzer audio immediately if buzzer wire is unplugged or a short occurs
  useEffect(() => {
    if (workbenchMode === 'autowire' && !continuityReport.buzzerOk) {
      soundEffects.stopContinuousTone();
    } else if (workbenchMode !== 'autowire' && (solveResult.hasShortCircuit || !solveResult.buzzerActiveAny)) {
      soundEffects.stopContinuousTone();
    }
  }, [workbenchMode, continuityReport.buzzerOk, solveResult.hasShortCircuit, solveResult.buzzerActiveAny]);

  const emitSerial = useCallback((direction: 'TX' | 'RX' | 'SIM', text: string) => {
    onSerialLogRef.current(direction, text);
    if (direction === 'TX') {
      setTxFlash(true);
      window.setTimeout(() => setTxFlash(false), 140);
    }
  }, []);

  const resetPins = useCallback(() => {
    soundEffects.stopContinuousTone();
    varsRef.current.clear();
    prevButtonEdgeRef.current = {};
    runStartMsRef.current = performance.now();
    const initial: Record<number, PinSimulationState> = {};
    for (const p of DIGITAL_PIN_LIST) {
      initial[p] = { mode: 'idle', value: 0 };
    }
    setPinStates(initial);
    setBuzzerState((prev) => ({ ...prev, active: false }));
    setRgbState((prev) => ({ ...prev, active: false, r: 0, g: 0, b: 0, colorHex: '#000000' }));
    setMotorState((prev) => ({ ...prev, active: false, speed: 0 }));
    setDisplaySimState(INITIAL_DISPLAY_STATE);
    setStepLabel(standaloneBuildMode ? 'Manual Pin Tester' : 'Reset');
  }, [standaloneBuildMode]);

  useEffect(() => {
    return () => {
      soundEffects.stopContinuousTone();
    };
  }, []);

  // Arduino Blockly Sketch Execution Engine (works seamlessly in Auto-Wire, Build, & Preset Rover Mode!)
  useEffect(() => {
    if (standaloneBuildMode && !presetBotAst) return;
    const activeAst = standaloneBuildMode && presetBotAst ? presetBotAst : ast;
    const token = ++runTokenRef.current;
    resetPins();

    if (!isRunning) {
      setStepLabel('Paused');
      return;
    }

    const cancelled = () => runTokenRef.current !== token || !runningRef.current;

    const sleepInterruptible = async (ms: number) => {
      const clampedMs = Math.max(20, Math.min(30000, ms));
      const slice = 40;
      let elapsed = 0;
      while (elapsed < clampedMs) {
        if (cancelled()) return;
        await new Promise((r) => setTimeout(r, Math.min(slice, clampedMs - elapsed)));
        elapsed += slice;
      }
    };

    const canDriveBuzzerPin = (pin: number): boolean => {
      if (workbenchModeRef.current !== 'autowire') {
        if (solveRef.current.hasShortCircuit) return false;
        return Object.values(solveRef.current.partBindings).some(
          (b) => b.kind === 'buzzer' && b.signalPin === pin && b.grounded && !b.reversed,
        );
      }
      return continuityRef.current.buzzerOk;
    };

    const readButtonState = (pin: number): boolean => {
      if (workbenchModeRef.current !== 'autowire') {
        if (solveRef.current.hasShortCircuit) return false;
        const partId = solveRef.current.buttonPinMap[pin];
        return partId ? Boolean(customPressedButtonsRef.current[partId]) : false;
      }
      return continuityRef.current.buttonOk ? Boolean(pressedButtonsRef.current[pin]) : false;
    };

    const evalNumeric = (expr: NumericExpr): number => {
      switch (expr.kind) {
        case 'ultrasonic': {
          if (workbenchModeRef.current === 'robotics') {
            if (solveRef.current.hasShortCircuit) return 0;
            const hasChassisSonar = customPartsRef.current.some(
              (p) => p.kind === 'ultrasonic' && p.placementMode === 'chassis',
            );
            if (hasChassisSonar) return ultrasonicRef.current;
            const ub = solveRef.current.ultrasonicBinding;
            if (!ub) return 0;
            return ub.trigPin === expr.trigPin && ub.echoPin === expr.echoPin
              ? ultrasonicRef.current
              : 0;
          }
          if (workbenchModeRef.current === 'build') {
            if (solveRef.current.hasShortCircuit) return 0;
            const ub = solveRef.current.ultrasonicBinding;
            if (!ub) return 0;
            return ub.trigPin === expr.trigPin && ub.echoPin === expr.echoPin
              ? ultrasonicRef.current
              : 0;
          }
          return continuityRef.current.ultrasonicOk ? ultrasonicRef.current : 0;
        }
        case 'analog_read': {
          if (workbenchModeRef.current !== 'autowire') {
            if (solveRef.current.hasShortCircuit) return 0;
            const partId = solveRef.current.potPinMap[expr.pin];
            if (partId) return customPotValuesRef.current[partId] ?? 512;
            const ldrId = solveRef.current.ldrPinMap[expr.pin];
            if (ldrId) return Math.round((ambientLightRef.current / 100) * 1023);
            return 0;
          }
          return continuityRef.current.potOk ? (analogValuesRef.current[expr.pin] ?? 0) : 0;
        }
        case 'ldr_read': {
          if (workbenchModeRef.current !== 'autowire') {
            if (solveRef.current.hasShortCircuit) return 0;
            const ldrId = solveRef.current.ldrPinMap[expr.pin];
            return ldrId ? Math.round((ambientLightRef.current / 100) * 1023) : 0;
          }
          return continuityRef.current.ldrOk
            ? Math.round((ambientLightRef.current / 100) * 1023)
            : 0;
        }
        case 'dht_read': {
          if (workbenchModeRef.current !== 'autowire') {
            if (solveRef.current.hasShortCircuit) return 0;
            const dhtId = solveRef.current.dhtPinMap[expr.pin];
            if (!dhtId) return 0;
            return expr.metric === 'TEMP' ? dhtTempRef.current : dhtHumidityRef.current;
          }
          if (!continuityRef.current.dhtOk) return 0;
          return expr.metric === 'TEMP' ? dhtTempRef.current : dhtHumidityRef.current;
        }
        case 'millis':
          return Math.max(0, Math.round(performance.now() - runStartMsRef.current));
        case 'constrain': {
          const val = evalNumeric(expr.value);
          const lo = evalNumeric(expr.min);
          const hi = evalNumeric(expr.max);
          return Math.max(Math.min(lo, hi), Math.min(Math.max(lo, hi), val));
        }
        case 'math_abs':
          return Math.abs(evalNumeric(expr.value));
        case 'map_range': {
          const val = evalNumeric(expr.value);
          const inSpan = expr.fromHigh - expr.fromLow;
          if (inSpan === 0) return expr.toLow;
          return Math.round(
            ((val - expr.fromLow) * (expr.toHigh - expr.toLow)) / inSpan + expr.toLow,
          );
        }
        case 'math_op': {
          const left = evalNumeric(expr.left);
          const right = evalNumeric(expr.right);
          switch (expr.op) {
            case 'ADD':
              return left + right;
            case 'SUB':
              return left - right;
            case 'MUL':
              return left * right;
            case 'DIV':
              return right === 0 ? 0 : Math.round(left / right);
            case 'MOD':
              return right === 0 ? 0 : left % right;
          }
          break;
        }
        case 'random': {
          const min = Math.ceil(evalNumeric(expr.min));
          const max = Math.floor(evalNumeric(expr.max));
          const lo = Math.min(min, max);
          const hi = Math.max(min, max);
          return Math.floor(Math.random() * (hi - lo + 1)) + lo;
        }
        case 'var_get':
          return varsRef.current.get(expr.name) ?? 0;
        case 'number':
        default:
          return expr.value;
      }
      return 0;
    };

    const evalBool = (expr: BooleanExpr): boolean => {
      switch (expr.kind) {
        case 'boolean':
          return expr.value;
        case 'button_pressed':
        case 'button_debounced':
          return readButtonState(expr.pin);
        case 'button_edge': {
          const nowPressed = readButtonState(expr.pin);
          const wasPressed = Boolean(prevButtonEdgeRef.current[expr.pin]);
          prevButtonEdgeRef.current[expr.pin] = nowPressed;
          return nowPressed && !wasPressed;
        }
        case 'slideswitch_on': {
          if (workbenchModeRef.current !== 'autowire') {
            if (solveRef.current.hasShortCircuit) return false;
            const partId = solveRef.current.slideSwitchPinMap[expr.pin];
            return partId ? Boolean(slideSwitchStatesRef.current[partId]) : false;
          }
          return continuityRef.current.slideSwitchOk
            ? Boolean(slideSwitchStatesRef.current[`pin:${expr.pin}`])
            : false;
        }
        case 'logic_not':
          return !evalBool(expr.operand);
        case 'logic_op': {
          const left = evalBool(expr.left);
          if (expr.op === 'AND') return left && evalBool(expr.right);
          return left || evalBool(expr.right);
        }
        case 'compare': {
          const left = evalNumeric(expr.left);
          const right = evalNumeric(expr.right);
          switch (expr.op) {
            case 'LT':
              return left < right;
            case 'LTE':
              return left <= right;
            case 'GT':
              return left > right;
            case 'GTE':
              return left >= right;
            case 'EQ':
              return left === right;
            case 'NEQ':
              return left !== right;
          }
        }
      }
    };

    const execStatements = async (stmts: StatementNode[], depth = 0) => {
      if (depth > 6) return;
      for (const stmt of stmts) {
        if (cancelled()) return;

        switch (stmt.kind) {
          case 'led_digital': {
            const val = stmt.state === 'HIGH' ? 1 : 0;
            setPinStates((prev) => ({
              ...prev,
              [stmt.pin]: { mode: 'digital', value: val },
            }));
            setStepLabel(`D${stmt.pin} -> ${stmt.state}`);
            break;
          }

          case 'led_blink': {
            const count = Math.max(1, Math.min(20, Math.round(evalNumeric(stmt.times))));
            const sec = Math.max(0.05, Math.min(5, evalNumeric(stmt.intervalSec)));
            for (let i = 0; i < count; i++) {
              if (cancelled()) return;
              setPinStates((prev) => ({
                ...prev,
                [stmt.pin]: { mode: 'digital', value: 1 },
              }));
              setStepLabel(`Blink D${stmt.pin} (${i + 1}/${count})`);
              await sleepInterruptible(sec * 1000);
              if (cancelled()) return;
              setPinStates((prev) => ({
                ...prev,
                [stmt.pin]: { mode: 'digital', value: 0 },
              }));
              await sleepInterruptible(sec * 1000);
            }
            break;
          }

          case 'led_fade': {
            const fromV = Math.max(0, Math.min(255, Math.round(evalNumeric(stmt.fromVal))));
            const toV = Math.max(0, Math.min(255, Math.round(evalNumeric(stmt.toVal))));
            const durMs = Math.max(100, Math.min(8000, evalNumeric(stmt.durationSec) * 1000));
            const steps = 12;
            setStepLabel(`Fade D${stmt.pin} ${fromV}→${toV}`);
            for (let i = 0; i <= steps; i++) {
              if (cancelled()) return;
              const cur = Math.round(fromV + ((toV - fromV) * i) / steps);
              setPinStates((prev) => ({
                ...prev,
                [stmt.pin]: { mode: 'pwm', value: cur },
              }));
              if (i < steps) {
                await sleepInterruptible(durMs / steps);
              }
            }
            break;
          }

          case 'pwm_write': {
            const val = Math.max(0, Math.min(255, Math.round(evalNumeric(stmt.value))));
            setPinStates((prev) => ({
              ...prev,
              [stmt.pin]: { mode: 'pwm', value: val },
            }));
            setStepLabel(`PWM D${stmt.pin} = ${val}`);
            break;
          }

          case 'rgb_led': {
            const { r, g, b } = parseHexRgb(stmt.colorHex);
            const lit = r > 0 || g > 0 || b > 0;
            setRgbState({
              active: lit,
              rPin: stmt.rPin,
              gPin: stmt.gPin,
              bPin: stmt.bPin,
              colorHex: stmt.colorHex,
              r,
              g,
              b,
            });
            setPinStates((prev) => ({
              ...prev,
              [stmt.rPin]: { mode: 'pwm', value: r },
              [stmt.gPin]: { mode: 'pwm', value: g },
              [stmt.bPin]: { mode: 'pwm', value: b },
            }));
            setStepLabel(`RGB ${stmt.colorHex}`);
            break;
          }

          case 'dc_motor': {
            const spd = Math.max(0, Math.min(255, Math.round(evalNumeric(stmt.speed))));
            setMotorState({
              active: spd > 0,
              dirPin: stmt.dirPin,
              pwmPin: stmt.pwmPin,
              direction: stmt.direction,
              speed: spd,
            });
            setPinStates((prev) => ({
              ...prev,
              [stmt.dirPin]: { mode: 'digital', value: stmt.direction === 'FORWARD' ? 1 : 0 },
              [stmt.pwmPin]: { mode: 'pwm', value: spd },
            }));
            setStepLabel(`Fan ${stmt.direction} ${spd}`);
            break;
          }

          case 'servo_move': {
            const angle = Math.max(0, Math.min(180, Math.round(evalNumeric(stmt.angle))));
            setPinStates((prev) => ({
              ...prev,
              [stmt.pin]: { mode: 'servo', value: angle },
            }));
            setStepLabel(`Servo D${stmt.pin} -> ${angle}°`);
            break;
          }

          case 'buzzer_tone': {
            const freq = Math.max(80, Math.min(4000, Math.round(evalNumeric(stmt.frequency))));
            setBuzzerState({ active: true, freq });
            setPinStates((prev) => ({
              ...prev,
              [stmt.pin]: { mode: 'buzzer', value: freq },
            }));

            if (stmt.durationSec === null) {
              setStepLabel(`Tone ${freq} Hz`);
              if (canDriveBuzzerPin(stmt.pin)) {
                soundEffects.startContinuousTone(freq);
              }
            } else {
              const dur = Math.max(0.05, Math.min(2.5, evalNumeric(stmt.durationSec)));
              setStepLabel(`Note ${freq} Hz (${dur}s)`);
              soundEffects.stopContinuousTone();
              if (canDriveBuzzerPin(stmt.pin)) {
                soundEffects.playBuzzerTone(freq, dur);
              }
              await sleepInterruptible(dur * 1000);
              setBuzzerState((prev) => ({ ...prev, active: false }));
            }
            break;
          }

          case 'buzzer_melody': {
            const notes = MELODY_PRESETS[stmt.preset] ?? MELODY_PRESETS.BEEP;
            setStepLabel(`Melody ${stmt.preset}`);
            soundEffects.stopContinuousTone();
            for (const note of notes) {
              if (cancelled()) return;
              setBuzzerState({ active: true, freq: note.freq });
              setPinStates((prev) => ({
                ...prev,
                [stmt.pin]: { mode: 'buzzer', value: note.freq },
              }));
              if (canDriveBuzzerPin(stmt.pin)) {
                soundEffects.playBuzzerTone(note.freq, note.ms / 1000);
              }
              await sleepInterruptible(note.ms + 30);
            }
            setBuzzerState((prev) => ({ ...prev, active: false }));
            break;
          }

          case 'buzzer_stop': {
            soundEffects.stopContinuousTone();
            setBuzzerState((prev) => ({ ...prev, active: false }));
            setPinStates((prev) => ({
              ...prev,
              [stmt.pin]: { mode: 'idle', value: 0 },
            }));
            setStepLabel(`noTone D${stmt.pin}`);
            break;
          }

          case 'lcd_clear': {
            setDisplaySimState((prev) => ({ ...prev, lcdLines: ['', ''] }));
            setStepLabel('LCD Clear');
            break;
          }

          case 'lcd_print': {
            const rendered =
              stmt.value != null
                ? `${stmt.text}${stmt.text && !stmt.text.endsWith(' ') ? ' ' : ''}${evalNumeric(stmt.value)}`
                : stmt.text;
            const rowIdx = stmt.row === 1 ? 1 : 0;
            setDisplaySimState((prev) => {
              const nextLines: [string, string] = [prev.lcdLines[0], prev.lcdLines[1]];
              nextLines[rowIdx] = writeLcdLine(nextLines[rowIdx], stmt.col, rendered);
              return { ...prev, lcdLines: nextLines };
            });
            setStepLabel(`LCD R${rowIdx + 1}: ${rendered.slice(0, 14)}`);
            break;
          }

          case 'oled_clear': {
            setDisplaySimState((prev) => ({ ...prev, oledCommands: [] }));
            setStepLabel('OLED Clear');
            break;
          }

          case 'oled_text': {
            const x = Math.max(0, Math.min(120, Math.round(evalNumeric(stmt.x))));
            const y = Math.max(0, Math.min(58, Math.round(evalNumeric(stmt.y))));
            const txt =
              stmt.value != null
                ? `${stmt.text}${stmt.text && !stmt.text.endsWith(' ') ? ' ' : ''}${evalNumeric(stmt.value)}`
                : stmt.text;
            setDisplaySimState((prev) => ({
              ...prev,
              oledCommands: [
                ...prev.oledCommands.slice(-23),
                { kind: 'text', x, y, text: txt },
              ],
            }));
            setStepLabel(`OLED: ${txt.slice(0, 14)}`);
            break;
          }

          case 'oled_shape': {
            const x = Math.max(0, Math.min(124, Math.round(evalNumeric(stmt.x))));
            const y = Math.max(0, Math.min(60, Math.round(evalNumeric(stmt.y))));
            const size = Math.max(2, Math.min(120, Math.round(evalNumeric(stmt.size))));
            const kind =
              stmt.shape === 'CIRCLE' ? 'circle' : stmt.shape === 'BAR' ? 'bar' : 'rect';
            setDisplaySimState((prev) => ({
              ...prev,
              oledCommands: [...prev.oledCommands.slice(-23), { kind, x, y, size }],
            }));
            setStepLabel(`OLED ${stmt.shape}`);
            break;
          }

          case 'sevenseg_digit': {
            const rawVal = Math.round(evalNumeric(stmt.value));
            const digit =
              rawVal < 0 ? '-' : String(Math.abs(rawVal) % 10);
            setDisplaySimState((prev) => ({ ...prev, sevenSegDigit: digit }));
            setPinStates((prev) => ({
              ...prev,
              [stmt.pin]: { mode: 'digital', value: 1 },
            }));
            setStepLabel(`7-Seg -> ${digit}`);
            break;
          }

          case 'var_set': {
            const val = Math.round(evalNumeric(stmt.value));
            varsRef.current.set(stmt.name, val);
            setStepLabel(`${stmt.name} = ${val}`);
            break;
          }

          case 'var_change': {
            const cur = varsRef.current.get(stmt.name) ?? 0;
            const next = Math.round(cur + evalNumeric(stmt.delta));
            varsRef.current.set(stmt.name, next);
            setStepLabel(`${stmt.name} = ${next}`);
            break;
          }

          case 'serial_print': {
            const val = evalNumeric(stmt.value);
            emitSerial('TX', `${stmt.label}: ${val}`);
            setStepLabel(`Serial: ${val}`);
            break;
          }

          case 'wait_sec': {
            const secs = Math.max(0.04, evalNumeric(stmt.seconds));
            setStepLabel(`Wait ${secs}s`);
            await sleepInterruptible(secs * 1000);
            break;
          }

          case 'wait_until': {
            setStepLabel('Waiting for condition...');
            while (!cancelled() && !evalBool(stmt.condition)) {
              await sleepInterruptible(40);
            }
            break;
          }

          case 'repeat': {
            const times = Math.max(0, Math.min(100, Math.round(evalNumeric(stmt.times))));
            for (let i = 0; i < times; i++) {
              if (cancelled()) return;
              await execStatements(stmt.body, depth + 1);
            }
            break;
          }

          case 'while_loop': {
            let guard = 0;
            while (!cancelled() && evalBool(stmt.condition) && guard < 200) {
              guard++;
              await execStatements(stmt.body, depth + 1);
              await sleepInterruptible(25);
            }
            break;
          }

          case 'fn_call': {
            const fnBody = activeAst.functions?.[stmt.name];
            if (fnBody && fnBody.length > 0) {
              setStepLabel(`Call ${stmt.name}()`);
              await execStatements(fnBody, depth + 1);
            }
            break;
          }

          case 'if_else': {
            const result = evalBool(stmt.condition);
            setStepLabel(result ? 'If -> Then' : 'If -> Else');
            await execStatements(result ? stmt.thenBody : stmt.elseBody, depth + 1);
            break;
          }
        }
      }
    };

    const runLoop = async () => {
      if (activeAst.setupStatements.length > 0) {
        await execStatements(activeAst.setupStatements, 0);
      }

      if (activeAst.loopStatements.length === 0) {
        setStepLabel(activeAst.setupStatements.length === 0 ? 'Add loop blocks' : 'Setup done');
        return;
      }

      while (!cancelled()) {
        await execStatements(activeAst.loopStatements, 0);
        await sleepInterruptible(45);
      }
    };

    void runLoop();

    return () => {
      runTokenRef.current++;
      soundEffects.stopContinuousTone();
    };
  }, [ast, presetBotAst, isRunning, restartNonce, resetPins, emitSerial, standaloneBuildMode]);

  // Build & Robotics Mode: Point-to-Point Jumper Wire Creation
  const handleSocketClick = useCallback(
    (socketId: string) => {
      if (workbenchModeRef.current === 'autowire') return;
      const startId = pendingWireStartSocketIdRef.current;
      if (!startId) {
        setPendingWireStartSocketId(socketId);
        return;
      }
      if (startId === socketId) {
        setPendingWireStartSocketId(null);
        return;
      }
      const duplicate = studentWiresRef.current.some(
        (w) =>
          (w.fromSocketId === startId && w.toSocketId === socketId) ||
          (w.fromSocketId === socketId && w.toSocketId === startId),
      );
      if (!duplicate) {
        const newWire: StudentWire = {
          id: `sw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fromSocketId: startId,
          toSocketId: socketId,
          color: wireColor,
          label: `${formatSocketShortLabel(startId)} → ${formatSocketShortLabel(socketId)}`,
        };
        commitCircuitMutation(
          {
            parts: customPartsRef.current,
            wires: [...studentWiresRef.current, newWire],
          },
          'Connect Jumper Wire',
        );
        emitSerial('SIM', `Wired ${newWire.label}`);
      }
      setPendingWireStartSocketId(null);
    },
    [wireColor, commitCircuitMutation, emitSerial],
  );

  const handleDeleteStudentWire = useCallback(
    (wireId: string) => {
      commitCircuitMutation(
        {
          parts: customPartsRef.current,
          wires: studentWiresRef.current.filter((w) => w.id !== wireId),
        },
        'Remove Jumper Wire',
      );
      emitSerial('SIM', 'Unplugged jumper wire');
    },
    [commitCircuitMutation, emitSerial],
  );

  const handleUndo = useCallback(() => {
    if (onGlobalUndo) {
      setPendingWireStartSocketId(null);
      onGlobalUndo();
      return;
    }
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setLocalCustomParts(last.parts);
      setLocalStudentWires(last.wires);
      setPendingWireStartSocketId(null);
      return prev.slice(0, -1);
    });
  }, [onGlobalUndo]);

  const handleClearBuildBench = useCallback(() => {
    if (customPartsRef.current.length === 0 && studentWiresRef.current.length === 0) return;
    commitCircuitMutation({ parts: [], wires: [] }, 'Clear 3D Breadboard');
    setPendingWireStartSocketId(null);
    setSelectedPartId(null);
    setCustomLedLit({});
    setCustomPressedButtons({});
    setCustomPotValues({});
    emitSerial('SIM', 'Cleared Build Mode breadboard');
  }, [commitCircuitMutation, emitSerial]);

  const handleFlipPartPolarity = useCallback(
    (id: string) => {
      const nextParts = customPartsRef.current.map((p) =>
        p.id === id ? { ...p, reversed: !p.reversed } : p,
      );
      commitCircuitMutation(
        { parts: nextParts, wires: studentWiresRef.current },
        'Flip Component Polarity',
      );
      emitSerial('SIM', 'Flipped component polarity (+/-)');
    },
    [commitCircuitMutation, emitSerial],
  );

  const handleUpdateStudentPart = useCallback(
    (id: string, patch: Partial<StudentPart>) => {
      const nextParts = customPartsRef.current.map((p) =>
        p.id === id ? { ...p, ...patch } : p,
      );
      const label =
        patch.resistorOhms !== undefined
          ? `Set Resistor ${patch.resistorOhms}Ω`
          : patch.colorName !== undefined
            ? `Set LED ${patch.colorName}`
            : patch.psuVoltage !== undefined
              ? `Set PSU ${patch.psuVoltage}V`
              : patch.multimeterMode !== undefined
                ? `Set Multimeter ${patch.multimeterMode}`
                : 'Update Component';
      commitCircuitMutation({ parts: nextParts, wires: studentWiresRef.current }, label);
      if (patch.resistorOhms !== undefined) {
        emitSerial('SIM', `Updated resistor value to ${patch.resistorOhms}Ω`);
      } else if (patch.colorName !== undefined) {
        emitSerial('SIM', `Updated LED color to ${patch.colorName}`);
      } else if (patch.psuVoltage !== undefined) {
        emitSerial('SIM', `Updated bench power supply to ${patch.psuVoltage}V`);
      } else if (patch.multimeterMode !== undefined) {
        soundEffects.playDrag();
        emitSerial('SIM', `Switched multimeter dial to ${patch.multimeterMode}`);
      }
    },
    [commitCircuitMutation, emitSerial],
  );

  const handleCycleMultimeterMode = useCallback(
    (id: string) => {
      const target = customPartsRef.current.find((p) => p.id === id);
      if (!target || target.kind !== 'multimeter') return;
      const cur = target.multimeterMode ?? 'DCV';
      const idx = MULTIMETER_MODE_ORDER.indexOf(cur);
      const nextMode = MULTIMETER_MODE_ORDER[(idx + 1) % MULTIMETER_MODE_ORDER.length];
      handleUpdateStudentPart(id, { multimeterMode: nextMode });
    },
    [handleUpdateStudentPart],
  );

  const handleRotateResistor = useCallback(
    (id: string) => {
      setBreadboardColumns(bbCols);
      const target = customPartsRef.current.find((p) => p.id === id);
      if (!target || target.kind !== 'resistor') return;
      const col = target.bbCol ?? 5;
      const nextVertical = !target.vertical;
      const safeCol = nextVertical ? col : Math.min(bbCols - 5, col);
      const nextSockets = nextVertical
        ? [bbHoleId('d', safeCol), bbHoleId('g', safeCol)]
        : [bbHoleId(target.bbRow ?? 'd', safeCol), bbHoleId(target.bbRow ?? 'd', safeCol + 4)];
      const p0 = getSocketCoord(nextSockets[0]).pos;
      const p1 = getSocketCoord(nextSockets[1]).pos;
      const nextHalf: 'top' | 'bottom' | 'center' = nextVertical
        ? 'center'
        : (target.bbRow ?? 'd') <= 'e'
          ? 'top'
          : 'bottom';
      const nextWorldPos = {
        x: (p0.x + p1.x) / 2,
        y: BB_TOP_Y,
        z: (p0.z + p1.z) / 2,
      };
      const collision = checkPartFootprintCollision(
        {
          kind: 'resistor',
          centerWorldPos: nextWorldPos,
          vertical: nextVertical,
          bbHalf: nextHalf,
          socketIds: nextSockets,
        },
        customPartsRef.current,
        id,
      );
      if (collision.blocked) {
        emitSerial('SIM', `Cannot rotate resistor: ${collision.reason ?? 'space blocked'}`);
        return;
      }

      const nextParts = customPartsRef.current.map((p) =>
        p.id !== id
          ? p
          : {
              ...p,
              bbCol: safeCol,
              vertical: nextVertical,
              bbHalf: nextHalf,
              socketIds: nextSockets,
              worldPos: nextWorldPos,
            },
      );
      commitCircuitMutation(
        { parts: nextParts, wires: studentWiresRef.current },
        'Rotate Resistor',
      );
      emitSerial('SIM', 'Rotated resistor orientation');
    },
    [bbCols, commitCircuitMutation, emitSerial],
  );

  const handleToggleWire = useCallback(
    (wireId: string, label: string) => {
      const wasDisconnected = disconnectedWireIdsRef.current.has(wireId);
      setDisconnectedWireIds((prev) => {
        const next = new Set(prev);
        if (next.has(wireId)) {
          next.delete(wireId);
        } else {
          next.add(wireId);
        }
        return next;
      });
      emitSerial(
        'SIM',
        wasDisconnected
          ? `Wire reconnected: ${label}`
          : `Wire unplugged (open circuit): ${label}`,
      );
    },
    [emitSerial],
  );

  const handleReconnectAllWires = useCallback(() => {
    setDisconnectedWireIds(new Set());
    emitSerial('SIM', 'All breadboard jumpers reconnected');
  }, [emitSerial]);

  const handleResetRestart = useCallback(() => {
    resetPins();
    setManualPinStates({});
    setIsRunning(true);
    setRestartNonce((n) => n + 1);
    emitSerial('SIM', 'Microcontroller RESET pressed');
  }, [resetPins, emitSerial]);

  const handleStopReset = useCallback(() => {
    setIsRunning(false);
    resetPins();
  }, [resetPins]);

  const handleButtonChange = useCallback(
    (pin: number, pressed: boolean) => {
      if (Boolean(pressedButtonsRef.current[pin]) === pressed) return;
      setPressedButtons((prev) =>
        Boolean(prev[pin]) === pressed ? prev : { ...prev, [pin]: pressed },
      );
      emitSerial('SIM', `Button D${pin} ${pressed ? 'PRESSED' : 'RELEASED'}`);
    },
    [emitSerial],
  );

  const handleToggleSlideSwitch = useCallback(
    (idOrPin: string) => {
      setSlideSwitchStates((prev) => {
        const nextVal = !prev[idOrPin];
        emitSerial('SIM', `Slide Switch (${idOrPin}) -> ${nextVal ? 'ON' : 'OFF'}`);
        return { ...prev, [idOrPin]: nextVal };
      });
    },
    [emitSerial],
  );

  const handlePotChange = useCallback((analogPin: AnalogPinName, value: number) => {
    setAnalogValues((prev) => (prev[analogPin] === value ? prev : { ...prev, [analogPin]: value }));
  }, []);

  const handleUltrasonicDistanceChange = useCallback((cm: number) => {
    setUltrasonicCm(cm);
  }, []);

  const handleManualPinChange = useCallback(
    (pin: number, next: { mode: 'digital' | 'pwm'; value: number }) => {
      setManualPinStates((prev) => ({ ...prev, [pin]: next }));
      emitSerial(
        'SIM',
        next.mode === 'pwm'
          ? `Manual PWM D${pin} = ${next.value}`
          : `Manual D${pin} -> ${next.value > 0 ? 'HIGH' : 'LOW'}`,
      );
    },
    [emitSerial],
  );

  const handleBbColsChange = useCallback(
    (nextCols: number) => {
      const minNeeded =
        workbenchModeRef.current === 'build' ? getMinRequiredBbCols(customPartsRef.current) : 30;
      const clamped = Math.max(minNeeded, Math.min(60, nextCols));
      if (clamped === bbColsRef.current) return;
      const resolved = resolveWorkbenchCollisions(customPartsRef.current, clamped, boardId);
      commitCircuitMutation(
        {
          parts: resolved.parts,
          wires: studentWiresRef.current,
          bbCols: clamped,
        },
        `Resize Breadboard (${clamped} cols)`,
      );
      if (resolved.movedCount > 0) {
        emitSerial(
          'SIM',
          `Resized breadboard to ${clamped} cols · shifted ${resolved.movedCount} bench part${resolved.movedCount > 1 ? 's' : ''} to prevent overlap`,
        );
      }
    },
    [boardId, commitCircuitMutation, emitSerial],
  );

  const snapAndPlaceCustomPart = useCallback(
    (
      payload: CustomPartDragPayload,
      worldPoint?: { x: number; z: number },
      exactSnap?: Pick<CustomPlacedPart, 'bbCol' | 'bbRow' | 'bbHalf' | 'socketIds' | 'vertical'>,
    ) => {
      setActiveBoardId(boardId);
      setBreadboardColumns(bbCols);
      const prevParts = customPartsRef.current;

      // Singleton bench platforms: Microcontroller/SBC Board & Solderless Breadboard
      if (payload.kind === 'arduino' || payload.kind === 'breadboard') {
        const effectiveBoardId = payload.boardId ?? boardId;
        const boardLabel = (BOARD_PROFILES[effectiveBoardId] ?? BOARD_PROFILES['uno-hc05']).label;
        if (payload.kind === 'arduino' && payload.boardId && onBoardChange) {
          onBoardChange(payload.boardId);
        }
        const existing = prevParts.find((p) => p.kind === payload.kind);
        if (existing) {
          setSelectedPartId(existing.id);
          emitSerial(
            'SIM',
            payload.kind === 'arduino'
              ? payload.boardId
                ? `Switched workbench board to ${boardLabel}`
                : `${boardLabel} is already on the workbench`
              : 'Breadboard is already on the workbench',
          );
          return;
        }
        const id = `${payload.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newBase: CustomPlacedPart = {
          id,
          kind: payload.kind,
          placementMode: 'bench',
          socketIds: [],
          worldPos:
            payload.kind === 'arduino' ? { x: -4.65, y: 0, z: 0 } : { x: BB_POS.x, y: 0, z: BB_POS.z },
        };
        const resolved = resolveWorkbenchCollisions(
          [...prevParts, newBase],
          bbCols,
          effectiveBoardId,
        );
        commitCircuitMutation(
          { parts: resolved.parts, wires: studentWiresRef.current },
          payload.kind === 'arduino' ? `Add ${boardLabel}` : 'Add Breadboard',
        );
        setSelectedPartId(id);
        emitSerial(
          'SIM',
          payload.kind === 'arduino'
            ? `Added ${boardLabel} to workbench`
            : 'Added solderless breadboard to workbench',
        );
        return;
      }

      // Bench-mounted offboard modules (Power Supplies, L298N, LiPo, Bulb, Toggle Switch, Multimeter, Servo, BO Motor, LCD, OLED)
      if (isBenchMountKind(payload.kind)) {
        const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const id =
          payload.kind === 'battery9v'
            ? `bat9v-${suffix}`
            : payload.kind === 'battery_aa'
              ? `bataa-${suffix}`
              : payload.kind === 'lipo_battery'
                ? `lipo-${suffix}`
                : payload.kind === 'l298n'
                  ? `l298n-${suffix}`
                  : payload.kind === 'psu'
                    ? `psu-${suffix}`
                    : payload.kind === 'bulb'
                      ? `bulb-${suffix}`
                      : payload.kind === 'toggleswitch'
                        ? `togsw-${suffix}`
                        : payload.kind === 'multimeter'
                          ? `meter-${suffix}`
                          : `custom-${suffix}`;

        const hasBreadboardOnBench = prevParts.some(
          (p) => p.kind === 'breadboard' || p.placementMode === 'breadboard',
        );
        const benchCount = prevParts.filter(
          (p) =>
            p.kind === 'battery9v' ||
            p.kind === 'battery_aa' ||
            p.kind === 'lipo_battery' ||
            p.kind === 'l298n' ||
            p.kind === 'psu' ||
            p.kind === 'bulb' ||
            p.kind === 'toggleswitch' ||
            p.kind === 'multimeter' ||
            p.kind === 'gas_mq2' ||
            p.kind === 'flame_sensor' ||
            p.kind === 'pir_motion' ||
            p.kind === 'gyro_mpu6050' ||
            p.kind === 'soil_moisture' ||
            p.kind === 'sound_sensor' ||
            p.kind === 'ir_obstacle' ||
            p.kind === 'relay5v' ||
            p.kind === 'stepper' ||
            p.kind === 'joystick',
        ).length;

        let sx = getBbRightX(bbCols) + 2.15;
        let sz = 0;
        let socketIds: string[] = [];
        let slotIdx = 0;

        const isFreeDeskPart =
          payload.kind === 'battery9v' ||
          payload.kind === 'battery_aa' ||
          payload.kind === 'lipo_battery' ||
          payload.kind === 'l298n' ||
          payload.kind === 'psu' ||
          payload.kind === 'bulb' ||
          payload.kind === 'toggleswitch' ||
          payload.kind === 'multimeter' ||
          payload.kind === 'gas_mq2' ||
          payload.kind === 'flame_sensor' ||
          payload.kind === 'pir_motion' ||
          payload.kind === 'gyro_mpu6050' ||
          payload.kind === 'soil_moisture' ||
          payload.kind === 'sound_sensor' ||
          payload.kind === 'ir_obstacle' ||
          payload.kind === 'relay5v' ||
          payload.kind === 'stepper' ||
          payload.kind === 'joystick';

        const maxBenchX = Math.max(12.5, getBbRightX(bbCols) + 4.8);
        if (isFreeDeskPart) {
          if (worldPoint) {
            sx = Math.max(-12.5, Math.min(maxBenchX, worldPoint.x));
            sz = Math.max(-7.2, Math.min(7.2, worldPoint.z));
          } else if (!hasBreadboardOnBench) {
            // Centered tabletop grid when building general electronics on a blank canvas
            const presets: Array<{ x: number; z: number }> = [
              { x: -3.2, z: 0.4 },
              { x: 0.2, z: 0.4 },
              { x: 3.4, z: 0.4 },
              { x: -3.2, z: -2.8 },
              { x: 0.4, z: -2.8 },
              { x: 3.6, z: -2.8 },
              { x: -1.5, z: 3.3 },
              { x: 2.2, z: 3.3 },
            ];
            const slot = presets[benchCount % presets.length];
            sx = slot.x;
            sz = slot.z;
          } else {
            // Neatly arranged around the breadboard when breadboard is present
            const defaultX =
              payload.kind === 'battery9v' ||
              payload.kind === 'battery_aa' ||
              payload.kind === 'lipo_battery' ||
              payload.kind === 'psu'
                ? -4.6
                : payload.kind === 'l298n'
                  ? getBbRightX(bbCols) + 2.5
                  : payload.kind === 'multimeter'
                    ? getBbRightX(bbCols) + 2.5
                    : BB_LEFT_X + 1.5 + (benchCount % 4) * 2.4;
            const defaultZ =
              payload.kind === 'battery9v' ||
              payload.kind === 'battery_aa' ||
              payload.kind === 'lipo_battery' ||
              payload.kind === 'psu'
                ? 3.8
                : payload.kind === 'l298n'
                  ? 3.4
                  : payload.kind === 'multimeter'
                    ? -3.5
                    : benchCount % 2 === 0
                      ? 4.25
                      : -4.25;
            sx = defaultX;
            sz = defaultZ;
          }

          if (
            payload.kind === 'battery9v' ||
            payload.kind === 'battery_aa' ||
            payload.kind === 'lipo_battery' ||
            payload.kind === 'psu' ||
            payload.kind === 'multimeter'
          ) {
            socketIds = [`offboard:${id}:pos`, `offboard:${id}:neg`];
          } else if (payload.kind === 'l298n') {
            socketIds = [
              `offboard:${id}:v12`,
              `offboard:${id}:gnd`,
              `offboard:${id}:v5`,
              `offboard:${id}:ena`,
              `offboard:${id}:in1`,
              `offboard:${id}:in2`,
              `offboard:${id}:in3`,
              `offboard:${id}:in4`,
              `offboard:${id}:enb`,
              `offboard:${id}:out1`,
              `offboard:${id}:out2`,
              `offboard:${id}:out3`,
              `offboard:${id}:out4`,
            ];
          } else if (payload.kind === 'bulb') {
            socketIds = [`offboard:${id}:a`, `offboard:${id}:b`];
          } else if (payload.kind === 'toggleswitch') {
            socketIds = [`offboard:${id}:nc`, `offboard:${id}:com`, `offboard:${id}:no`];
          } else {
            const def = COMPONENT_DEFINITIONS[payload.kind];
            if (def && def.pins.length > 0) {
              socketIds = def.pins.map((p) => `offboard:${id}:${p.id}`);
            }
          }
        } else if (payload.kind === 'servo') {
          slotIdx = prevParts.filter((p) => p.kind === 'servo' || p.kind === 'dcmotor').length;
          sx =
            worldPoint?.x !== undefined && !hasBreadboardOnBench
              ? Math.max(-10.5, Math.min(11.5, worldPoint.x))
              : getBbRightX(bbCols) + 2.15;
          sz =
            worldPoint?.z !== undefined
              ? Math.max(-5.5, Math.min(5.5, worldPoint.z))
              : slotIdx % 2 === 0
                ? -1.25
                : 1.35;
          socketIds = [
            `offboard:student_servo_${id}:vcc`,
            `offboard:student_servo_${id}:gnd`,
            `offboard:student_servo_${id}:sig`,
          ];
        } else if (payload.kind === 'dcmotor') {
          slotIdx = prevParts.filter((p) => p.kind === 'servo' || p.kind === 'dcmotor').length;
          sx =
            worldPoint?.x !== undefined && !hasBreadboardOnBench
              ? Math.max(-10.5, Math.min(11.5, worldPoint.x))
              : getBbRightX(bbCols) + 2.15;
          sz =
            worldPoint?.z !== undefined
              ? Math.max(-5.5, Math.min(5.5, worldPoint.z))
              : slotIdx % 2 === 0
                ? 1.35
                : -1.25;
          socketIds = [
            `offboard:${id}:dir`,
            `offboard:${id}:pwm`,
            `offboard:${id}:gnd`,
          ];
        } else if (payload.kind === 'lcd1602') {
          const lcdCount = prevParts.filter((p) => p.kind === 'lcd1602').length;
          sx =
            worldPoint?.x !== undefined
              ? Math.max(-9.5, Math.min(10.5, worldPoint.x))
              : BB_LEFT_X + 2.4 + lcdCount * 4.5;
          sz = worldPoint?.z !== undefined && !hasBreadboardOnBench ? worldPoint.z : -4.15;
          socketIds = [
            `offboard:${id}:vcc`,
            `offboard:${id}:gnd`,
            `offboard:${id}:sda`,
            `offboard:${id}:scl`,
          ];
        } else if (payload.kind === 'oled') {
          const oledCount = prevParts.filter((p) => p.kind === 'oled').length;
          sx =
            worldPoint?.x !== undefined
              ? Math.max(-9.5, Math.min(10.5, worldPoint.x))
              : getBbRightX(bbCols) - 1.75 - oledCount * 2.5;
          sz = worldPoint?.z !== undefined && !hasBreadboardOnBench ? worldPoint.z : -4.0;
          socketIds = [
            `offboard:${id}:vcc`,
            `offboard:${id}:gnd`,
            `offboard:${id}:scl`,
            `offboard:${id}:sda`,
          ];
        }

        // Prevent bench-mount overlaps with a clean spiral/nudge search
        let chosenPos = { x: sx, y: 0, z: sz };
        const firstCol = checkPartFootprintCollision(
          { kind: payload.kind, centerWorldPos: chosenPos, socketIds },
          prevParts,
        );
        if (firstCol.blocked) {
          let nudged = false;
          const offsets: Array<[number, number]> = isFreeDeskPart
            ? [
                [2.4, 0],
                [-2.4, 0],
                [0, 2.4],
                [0, -2.4],
                [2.8, 2.4],
                [-2.8, 2.4],
                [2.8, -2.4],
                [-2.8, -2.4],
                [4.8, 0],
                [-4.8, 0],
              ]
            : payload.kind === 'lcd1602' || payload.kind === 'oled'
              ? [
                  [1.8, 0],
                  [-1.8, 0],
                  [3.4, 0],
                  [-3.4, 0],
                ]
              : [
                  [0, 1.5],
                  [0, -1.5],
                  [0, 2.8],
                  [0, -2.8],
                  [2.2, 0],
                ];
          for (const [dx, dz] of offsets) {
            const candPos = {
              x: Math.max(-12.5, Math.min(maxBenchX, sx + dx)),
              y: 0,
              z: Math.max(-7.2, Math.min(7.2, sz + dz)),
            };
            if (
              !checkPartFootprintCollision(
                { kind: payload.kind, centerWorldPos: candPos, socketIds },
                prevParts,
              ).blocked
            ) {
              chosenPos = candPos;
              nudged = true;
              break;
            }
          }
          if (!nudged) {
            // Fallback: place cleanly to the right of the breadboard or below it
            const fallbacks = [
              { x: getBbRightX(bbCols) + 2.6, y: 0, z: 0 },
              { x: getBbRightX(bbCols) + 2.6, y: 0, z: -3.6 },
              { x: getBbRightX(bbCols) + 2.6, y: 0, z: 3.6 },
              { x: BB_POS.x, y: 0, z: 5.2 },
              { x: BB_POS.x, y: 0, z: -5.2 },
            ];
            for (const fb of fallbacks) {
              if (
                !checkPartFootprintCollision(
                  { kind: payload.kind, centerWorldPos: fb, socketIds },
                  prevParts,
                ).blocked
              ) {
                chosenPos = fb;
                nudged = true;
                break;
              }
            }
          }
          if (!nudged) {
            emitSerial('SIM', `Bench space blocked for ${payload.kind}`);
            return;
          }
        }

        const newPart: CustomPlacedPart = {
          id,
          kind: payload.kind,
          psuVoltage: payload.kind === 'psu' ? (payload.psuVoltage ?? 5) : undefined,
          placementMode: 'bench',
          servoSlotIndex: slotIdx,
          socketIds,
          worldPos: chosenPos,
        };
        commitCircuitMutation(
          { parts: [...prevParts, newPart], wires: studentWiresRef.current },
          `Place ${payload.kind.toUpperCase()}`,
        );
        setSelectedPartId(id);
        emitSerial('SIM', `Placed ${payload.kind} on workbench`);
        return;
      }

      // Breadboard-mounted components (all 15 families including capacitor, diode, transistor, 555 IC)
      const fallbackCol = Math.min(
        bbCols - 6,
        3 + ((prevParts.length * 4) % Math.max(6, bbCols - 9)),
      );
      const baseX = worldPoint?.x ?? BB_POS.x + bbColLocalX(fallbackCol, bbCols);
      const baseZ =
        worldPoint?.z ??
        (payload.kind === 'button' ||
        payload.kind === 'resistor' ||
        payload.kind === 'sevenseg' ||
        payload.kind === 'ic555'
          ? BB_POS.z
          : payload.kind === 'ultrasonic'
            ? BB_POS.z + 1.416
            : BB_POS.z - 0.654);

      const baseSnap =
        exactSnap?.socketIds && exactSnap.socketIds.length > 0 && exactSnap.bbCol !== undefined
          ? {
              valid: true,
              bbCol: exactSnap.bbCol,
              bbRow: exactSnap.bbRow ?? ('d' as const),
              bbHalf: exactSnap.bbHalf ?? ('top' as const),
              socketIds: exactSnap.socketIds,
            }
          : snapPartToBreadboardGrid(baseX, baseZ, payload.kind, payload.colorName);
      if (!baseSnap.valid) return;

      const buildCandidate = (col: number) => {
        let sockets: string[];
        let vertical = false;
        let bbHalf = baseSnap.bbHalf;
        if (payload.kind === 'button') {
          sockets = [
            bbHoleId('e', col),
            bbHoleId('e', col + 1),
            bbHoleId('f', col),
            bbHoleId('f', col + 1),
          ];
          bbHalf = 'center';
        } else if (payload.kind === 'ic555') {
          // Standard 8-pin DIP straddling center trench: pins 1-4 bottom (f), pins 5-8 top (e)
          sockets = [
            bbHoleId('f', col),
            bbHoleId('f', col + 1),
            bbHoleId('f', col + 2),
            bbHoleId('f', col + 3),
            bbHoleId('e', col + 3),
            bbHoleId('e', col + 2),
            bbHoleId('e', col + 1),
            bbHoleId('e', col),
          ];
          bbHalf = 'center';
        } else if (payload.kind === 'sevenseg') {
          sockets = [
            bbHoleId('e', col),
            bbHoleId('e', col + 1),
            bbHoleId('e', col + 2),
            bbHoleId('f', col),
            bbHoleId('f', col + 1),
            bbHoleId('f', col + 2),
          ];
          bbHalf = 'center';
        } else if (
          payload.kind === 'pot' ||
          payload.kind === 'slideswitch' ||
          payload.kind === 'dht11' ||
          payload.kind === 'transistor'
        ) {
          sockets = [
            bbHoleId(baseSnap.bbRow, col),
            bbHoleId(baseSnap.bbRow, col + 1),
            bbHoleId(baseSnap.bbRow, col + 2),
          ];
        } else if (payload.kind === 'buzzer' || payload.kind === 'diode') {
          sockets = [bbHoleId(baseSnap.bbRow, col), bbHoleId(baseSnap.bbRow, col + 2)];
        } else if (payload.kind === 'rgb') {
          sockets = [
            bbHoleId(baseSnap.bbRow, col),
            bbHoleId(baseSnap.bbRow, col + 1),
            bbHoleId(baseSnap.bbRow, col + 2),
            bbHoleId(baseSnap.bbRow, col + 3),
          ];
        } else if (payload.kind === 'ultrasonic') {
          sockets = [
            bbHoleId('j', col),
            bbHoleId('j', col + 1),
            bbHoleId('j', col + 2),
            bbHoleId('j', col + 3),
          ];
          bbHalf = 'bottom';
        } else if (payload.kind === 'resistor') {
          if (baseSnap.bbHalf === 'center') {
            sockets = [bbHoleId('d', col), bbHoleId('g', col)];
            vertical = true;
            bbHalf = 'center';
          } else {
            sockets = [bbHoleId(baseSnap.bbRow, col), bbHoleId(baseSnap.bbRow, col + 4)];
          }
        } else {
          // led, ldr, capacitor
          sockets = [bbHoleId(baseSnap.bbRow, col), bbHoleId(baseSnap.bbRow, col + 1)];
        }
        const p0 = getSocketCoord(sockets[0]).pos;
        const pLast =
          payload.kind === 'ic555'
            ? getSocketCoord(sockets[4]).pos
            : getSocketCoord(sockets[sockets.length - 1]).pos;
        return {
          col,
          sockets,
          vertical,
          bbHalf,
          worldPos: {
            x: (p0.x + pLast.x) / 2 || BB_POS.x + bbColLocalX(col, bbCols) + PITCH * 0.5,
            y: BB_TOP_Y,
            z: (p0.z + pLast.z) / 2,
          },
        };
      };

      const maxCol =
        payload.kind === 'resistor' && baseSnap.bbHalf !== 'center'
          ? bbCols - 5
          : payload.kind === 'ultrasonic'
            ? bbCols - 6
            : payload.kind === 'rgb' || payload.kind === 'ic555'
              ? bbCols - 4
              : payload.kind === 'pot' ||
                  payload.kind === 'buzzer' ||
                  payload.kind === 'diode' ||
                  payload.kind === 'transistor' ||
                  payload.kind === 'slideswitch' ||
                  payload.kind === 'dht11' ||
                  payload.kind === 'sevenseg'
                ? bbCols - 3
                : bbCols - 2;

      const minCol = payload.kind === 'ultrasonic' ? 2 : 0;

      let chosen = buildCandidate(Math.max(minCol, Math.min(maxCol, baseSnap.bbCol)));
      const initialCheck = checkPartFootprintCollision(
        {
          kind: payload.kind,
          centerWorldPos: chosen.worldPos,
          vertical: chosen.vertical,
          bbHalf: chosen.bbHalf,
          socketIds: chosen.sockets,
        },
        prevParts,
      );

      if (initialCheck.blocked) {
        let found = false;
        for (let d = 1; d < bbCols; d++) {
          for (const candCol of [baseSnap.bbCol + d, baseSnap.bbCol - d]) {
            if (candCol < minCol || candCol > maxCol) continue;
            const cand = buildCandidate(candCol);
            const chk = checkPartFootprintCollision(
              {
                kind: payload.kind,
                centerWorldPos: cand.worldPos,
                vertical: cand.vertical,
                bbHalf: cand.bbHalf,
                socketIds: cand.sockets,
              },
              prevParts,
            );
            if (!chk.blocked) {
              chosen = cand;
              found = true;
              break;
            }
          }
          if (found) break;
        }
        if (!found) {
          emitSerial('SIM', `Breadboard space blocked — widen breadboard columns or clear space`);
          return;
        }
      }

      const newPart: CustomPlacedPart = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: payload.kind,
        colorName: payload.colorName,
        resistorOhms: payload.kind === 'resistor' ? (payload.resistorOhms ?? 220) : undefined,
        capacitorUf: payload.kind === 'capacitor' ? (payload.capacitorUf ?? 100) : undefined,
        placementMode: 'breadboard',
        bbCol: chosen.col,
        bbRow: baseSnap.bbRow,
        bbHalf: chosen.bbHalf,
        vertical: chosen.vertical,
        socketIds: chosen.sockets,
        worldPos: chosen.worldPos,
      };

      commitCircuitMutation(
        { parts: [...prevParts, newPart], wires: studentWiresRef.current },
        `Place ${newPart.kind.toUpperCase()}`,
      );
      setSelectedPartId(newPart.id);
      if (newPart.kind === 'led') {
        setCustomLedLit((litPrev) => ({ ...litPrev, [newPart.id]: true }));
      } else if (newPart.kind === 'pot') {
        setCustomPotValues((potPrev) => ({ ...potPrev, [newPart.id]: 512 }));
      }
      const s0 = chosen.sockets[0].split(':');
      const s1 = chosen.sockets[chosen.sockets.length - 1].split(':');
      emitSerial(
        'SIM',
        `Placed ${newPart.kind} at ${s0[1]}${Number(s0[2]) + 1}-${s1[1]}${Number(s1[2]) + 1}`,
      );
    },
    [boardId, bbCols, commitCircuitMutation, emitSerial, onBoardChange],
  );

  const handlePlaceCustomPart = useCallback(
    (part: CustomPlacedPart) => {
      // Strict compatibility guard: enforce Robotics Arena & selected-component compatibility
      const activeMode = workbenchModeRef.current === 'robotics' ? 'robotics' : 'build';
      const selectedKind = selectedPartId
        ? (customPartsRef.current.find((p) => p.id === selectedPartId)?.kind ?? null)
        : null;
      const compat = isPartCompatibleWithContext(part.kind, {
        workbenchMode: activeMode,
        selectedPartKind: selectedKind,
        activeBoardId: boardId,
      });
      if (!compat.compatible) {
        emitSerial('SIM', compat.reason ?? `${part.kind} is not compatible with current selection`);
        return;
      }

      // 1. Robotics Arena Chassis Snap-Socket Placement
      if (part.placementMode === 'chassis' && part.chassisSocketId) {
        const prevParts = customPartsRef.current;
        const filtered = prevParts.filter(
          (p) => !(p.placementMode === 'chassis' && p.chassisSocketId === part.chassisSocketId),
        );
        commitCircuitMutation(
          { parts: [...filtered, part], wires: studentWiresRef.current },
          `Snap ${part.kind.toUpperCase()} to Robot`,
        );
        setSelectedPartId(part.id);
        emitSerial('SIM', `Snapped ${part.kind} into ${part.chassisSocketId}`);
        return;
      }

      // 2. Hybrid parts dropped freestanding on the desk outside the breadboard
      if (part.placementMode === 'bench' && isHybridBreadboardOrBenchKind(part.kind)) {
        setActiveBoardId(boardId);
        setBreadboardColumns(bbCols);
        const prevParts = customPartsRef.current;
        const maxBenchX = Math.max(12.5, getBbRightX(bbCols) + 4.8);
        let chosenPos = {
          x: Math.max(-12.5, Math.min(maxBenchX, part.worldPos.x)),
          y: 0,
          z: Math.max(-7.2, Math.min(7.2, part.worldPos.z)),
        };
        const id = part.id || `hybrid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const socketIds =
          part.socketIds && part.socketIds.length > 0
            ? part.socketIds
            : part.kind === 'ultrasonic'
              ? [`offboard:${id}:vcc`, `offboard:${id}:trig`, `offboard:${id}:echo`, `offboard:${id}:gnd`]
              : part.kind === 'pot'
                ? [`offboard:${id}:vcc`, `offboard:${id}:wiper`, `offboard:${id}:gnd`]
                : [`offboard:${id}:vcc`, `offboard:${id}:gnd`, `offboard:${id}:scl`, `offboard:${id}:sda`];

        if (
          checkPartFootprintCollision(
            { kind: part.kind, centerWorldPos: chosenPos, socketIds },
            prevParts,
          ).blocked
        ) {
          const offsets: Array<[number, number]> = [
            [2.0, 0],
            [-2.0, 0],
            [0, 2.0],
            [0, -2.0],
            [2.4, 2.0],
            [-2.4, -2.0],
          ];
          for (const [dx, dz] of offsets) {
            const cand = {
              x: Math.max(-12.5, Math.min(maxBenchX, chosenPos.x + dx)),
              y: 0,
              z: Math.max(-7.2, Math.min(7.2, chosenPos.z + dz)),
            };
            if (
              !checkPartFootprintCollision(
                { kind: part.kind, centerWorldPos: cand, socketIds },
                prevParts,
              ).blocked
            ) {
              chosenPos = cand;
              break;
            }
          }
        }
        const newPart: CustomPlacedPart = {
          ...part,
          id,
          mountType: 'hybrid',
          placementMode: 'bench',
          socketIds,
          worldPos: chosenPos,
        };
        commitCircuitMutation(
          { parts: [...prevParts, newPart], wires: studentWiresRef.current },
          `Place ${part.kind.toUpperCase()} on Desk`,
        );
        setSelectedPartId(id);
        if (part.kind === 'pot') {
          setCustomPotValues((potPrev) => ({ ...potPrev, [id]: 512 }));
        }
        emitSerial('SIM', `Placed hybrid ${part.kind} freestanding on workbench`);
        return;
      }

      if (part.kind === 'arduino' || part.kind === 'breadboard') {
        snapAndPlaceCustomPart({ kind: part.kind });
      } else if (isBenchMountKind(part.kind)) {
        snapAndPlaceCustomPart(
          { kind: part.kind, psuVoltage: part.psuVoltage },
          { x: part.worldPos.x, z: part.worldPos.z },
        );
      } else if (part.socketIds && part.socketIds.length > 0 && part.bbCol !== undefined) {
        snapAndPlaceCustomPart(
          {
            kind: part.kind,
            colorName: part.colorName,
            resistorOhms: part.resistorOhms,
            capacitorUf: part.capacitorUf,
          },
          { x: part.worldPos.x, z: part.worldPos.z },
          {
            bbCol: part.bbCol,
            bbRow: part.bbRow,
            bbHalf: part.bbHalf,
            vertical: part.vertical,
            socketIds: part.socketIds,
          },
        );
      } else {
        snapAndPlaceCustomPart({
          kind: part.kind,
          colorName: part.colorName,
          resistorOhms: part.resistorOhms,
          capacitorUf: part.capacitorUf,
          psuVoltage: part.psuVoltage,
        });
      }
    },
    [boardId, bbCols, selectedPartId, commitCircuitMutation, emitSerial, snapAndPlaceCustomPart],
  );

  // Magic Smoke 1-Click Auto-Fix Handler (invoked after user reviews Step-by-Step Fix Preview)
  const handleApplyAutoFix = useCallback(
    (fault: CircuitFault) => {
      const prevParts = customPartsRef.current;
      const prevWires = studentWiresRef.current;
      const { actionKind, targetPartId, targetWireIds, recommendedOhms } = fault.fixPreview;

      if (actionKind === 'remove_short_wire') {
        const removeSet = new Set(targetWireIds ?? []);
        const nextWires =
          removeSet.size > 0
            ? prevWires.filter((w) => !removeSet.has(w.id))
            : prevWires.filter((w) => {
                const a = w.fromSocketId.toLowerCase();
                const b = w.toSocketId.toLowerCase();
                const isDirectShort =
                  ((a.includes('5v') || a.includes('3v3') || a.endsWith(':pos')) &&
                    (b.includes('gnd') || b.endsWith(':neg'))) ||
                  ((b.includes('5v') || b.includes('3v3') || b.endsWith(':pos')) &&
                    (a.includes('gnd') || a.endsWith(':neg')));
                return !isDirectShort;
              });
        commitCircuitMutation(
          { parts: prevParts, wires: nextWires },
          'Auto-Fix Short Circuit',
        );
        soundEffects.playDrag();
        emitSerial('SIM', 'Auto-Fix: Removed short-circuit jumper wire');
        return;
      }

      if (actionKind === 'flip_polarity' && targetPartId) {
        const target = prevParts.find((p) => p.id === targetPartId);
        if (!target) return;
        if (target.kind === 'l298n') {
          const v12Sock = `offboard:${target.id}:v12`;
          const gndSock = `offboard:${target.id}:gnd`;
          const nextWires = prevWires.map((w) => {
            const swap = (s: string) => (s === v12Sock ? gndSock : s === gndSock ? v12Sock : s);
            return { ...w, fromSocketId: swap(w.fromSocketId), toSocketId: swap(w.toSocketId) };
          });
          commitCircuitMutation(
            { parts: prevParts, wires: nextWires },
            'Auto-Fix L298N Polarity',
          );
        } else {
          const nextParts = prevParts.map((p) =>
            p.id === targetPartId ? { ...p, reversed: !p.reversed } : p,
          );
          commitCircuitMutation(
            { parts: nextParts, wires: prevWires },
            `Auto-Fix Flip ${target.kind.toUpperCase()}`,
          );
        }
        soundEffects.playDrag();
        emitSerial('SIM', `Auto-Fix: Flipped polarity on ${target.kind}`);
        return;
      }

      if (actionKind === 'insert_resistor') {
        const ledId = targetPartId ?? fault.partId;
        const led = prevParts.find((p) => p.id === ledId && p.kind === 'led');
        if (!led || led.socketIds.length < 2) return;
        setActiveBoardId(boardId);
        setBreadboardColumns(bbCols);

        const anodeSock = led.reversed ? led.socketIds[1] : led.socketIds[0];
        const partsOfSock = anodeSock.split(':'); // bb:row:col
        const anodeRow = (partsOfSock[1] ?? 'd') as 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j';
        const anodeCol = Number(partsOfSock[2] ?? led.bbCol ?? 5);
        const isTopStrip = ['a', 'b', 'c', 'd', 'e'].includes(anodeRow);
        const stripRows = isTopStrip ? ['a', 'b', 'c', 'd', 'e'] : ['f', 'g', 'h', 'i', 'j'];

        // Try bridging vertically across the breadboard trench at anodeCol (d <-> g)
        const nearLeg = isTopStrip ? bbHoleId('e', anodeCol) : bbHoleId('f', anodeCol);
        const farLeg = isTopStrip ? bbHoleId('f', anodeCol) : bbHoleId('e', anodeCol);
        const farWireSocket = isTopStrip ? bbHoleId('h', anodeCol) : bbHoleId('b', anodeCol);
        const vertSockets = [bbHoleId('d', anodeCol), bbHoleId('g', anodeCol)];
        const p0 = getSocketCoord(vertSockets[0]).pos;
        const p1 = getSocketCoord(vertSockets[1]).pos;
        const vertPos = { x: (p0.x + p1.x) / 2, y: BB_TOP_Y, z: (p0.z + p1.z) / 2 };

        let resSockets = vertSockets;
        let resPos = vertPos;
        let resVertical = true;
        let resHalf: 'top' | 'bottom' | 'center' = 'center';
        let resRow: 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' = 'd';
        let resCol = anodeCol;
        let rerouteTargetSocket = farWireSocket;

        const vertCheck = checkPartFootprintCollision(
          {
            kind: 'resistor',
            centerWorldPos: vertPos,
            vertical: true,
            bbHalf: 'center',
            socketIds: vertSockets,
          },
          prevParts,
        );

        if (vertCheck.blocked) {
          // Fallback: horizontal 4-column resistor starting in anodeCol on a free row of the same strip
          const altCol = anodeCol >= 4 ? anodeCol - 4 : Math.min(bbCols - 5, anodeCol);
          const endCol = anodeCol >= 4 ? anodeCol : altCol + 4;
          const farCol = anodeCol >= 4 ? altCol : endCol;
          const altRow = isTopStrip ? (anodeRow === 'b' ? 'c' : 'b') : (anodeRow === 'i' ? 'h' : 'i');
          resSockets = [bbHoleId(altRow, altCol), bbHoleId(altRow, endCol)];
          const hp0 = getSocketCoord(resSockets[0]).pos;
          const hp1 = getSocketCoord(resSockets[1]).pos;
          resPos = { x: (hp0.x + hp1.x) / 2, y: BB_TOP_Y, z: (hp0.z + hp1.z) / 2 };
          resVertical = false;
          resHalf = isTopStrip ? 'top' : 'bottom';
          resRow = altRow;
          resCol = altCol;
          rerouteTargetSocket = bbHoleId(isTopStrip ? 'a' : 'j', farCol);
        }

        const newResistor: CustomPlacedPart = {
          id: `autofix-res-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          kind: 'resistor',
          resistorOhms: recommendedOhms ?? 220,
          mountType: 'breadboard',
          placementMode: 'breadboard',
          bbCol: resCol,
          bbRow: resRow,
          bbHalf: resHalf,
          vertical: resVertical,
          socketIds: resSockets,
          worldPos: resPos,
        };

        // Re-terminate any wire touching the LED's anode strip onto the far side of the new 220Ω resistor
        const isInAnodeStrip = (sid: string) => {
          const sp = sid.split(':');
          return sp[0] === 'bb' && Number(sp[2]) === anodeCol && stripRows.includes(sp[1]);
        };
        const nextWires = prevWires.map((w) => {
          if (isInAnodeStrip(w.fromSocketId)) {
            return { ...w, fromSocketId: rerouteTargetSocket };
          }
          if (isInAnodeStrip(w.toSocketId)) {
            return { ...w, toSocketId: rerouteTargetSocket };
          }
          return w;
        });

        // Silence unused helper lint while preserving nearLeg/farLeg intent
        void nearLeg;
        void farLeg;

        commitCircuitMutation(
          { parts: [...prevParts, newResistor], wires: nextWires },
          `Auto-Fix Insert ${recommendedOhms ?? 220}Ω Resistor`,
        );
        soundEffects.playDrag();
        emitSerial(
          'SIM',
          `Auto-Fix: Inserted ${recommendedOhms ?? 220}Ω resistor in series with LED`,
        );
      }
    },
    [boardId, bbCols, commitCircuitMutation, emitSerial],
  );

  const handleSpawnUnwiredRoverKit = useCallback(() => {
    const preset = createUnwiredRoverKitPreset();
    setWorkbenchMode('robotics');
    setPendingWireStartSocketId(null);
    setSelectedPartId(null);
    setBuildTool('wire');
    setPresetBotAst(null);
    setRoboticsDriveMode(false);
    commitCircuitMutation(
      { parts: preset.parts, wires: preset.wires },
      'Mount Unwired 2WD Rover Kit',
    );
    setResetRoverNonce((n) => n + 1);
    soundEffects.playDrag();
    emitSerial(
      'SIM',
      'Mounted Unwired 2WD Rover Kit — use Wire Tool (W) to manually wire Battery -> L298N -> Motors & Arduino pins (D5..D12), then write code to drive!',
    );
  }, [commitCircuitMutation, emitSerial]);

  const handleLoadRobotPreset = useCallback(
    (targetBoardId: BoardId, prewired: boolean) => {
      setActiveBoardId(targetBoardId);
      onBoardChange?.(targetBoardId);
      const hardware = buildBoardRoverHardware(targetBoardId, prewired);
      const presetInfo = hardware.preset;
      setWorkbenchMode('robotics');
      setPendingWireStartSocketId(null);
      setSelectedPartId(null);
      commitCircuitMutation(
        { parts: hardware.parts, wires: hardware.wires },
        `Load ${presetInfo.name}`,
      );
      if (onLoadWorkspaceState) {
        onLoadWorkspaceState(
          buildRoverAvoidanceWorkspaceState(presetInfo),
          presetInfo.name,
        );
      }
      if (prewired) {
        setManualPinStates({});
        setPresetBotAst(buildRoverAvoidanceAst(presetInfo));
        setRoboticsDriveMode(true);
        setIsRunning(true);
        setRestartNonce((n) => n + 1);
      } else {
        setPresetBotAst(null);
        setRoboticsDriveMode(false);
      }
      setResetRoverNonce((n) => n + 1);
      soundEffects.playDrag();
      emitSerial(
        'SIM',
        prewired
          ? `Loaded ${presetInfo.name} (${presetInfo.badge}) — pre-wired & autonomous obstacle-avoidance code running! Click Write Code to view or customize.`
          : `Loaded ${presetInfo.name} kit (unwired) — wire the parts manually or load the pre-coded preset.`,
      );
    },
    [commitCircuitMutation, emitSerial, onBoardChange, onLoadWorkspaceState],
  );

  const handleSpawnStarterRover = useCallback(() => {
    handleLoadRobotPreset(boardId, true);
  }, [boardId, handleLoadRobotPreset]);

  const handleResetRover = useCallback(() => {
    setResetRoverNonce((n) => n + 1);
    emitSerial('SIM', 'Reset robot & arena obstacles to starting positions');
  }, [emitSerial]);

  const handleRoboticsTelemetryUpdate = useCallback(
    (t: {
      leftRpm: number;
      rightRpm: number;
      sonarCm: number;
      echoUs: number;
      obstacleDetected: boolean;
    }) => {
      setRoboticsTelemetry(t);
      const roundedCm = Math.max(2, Math.min(400, Math.round(t.sonarCm)));
      setUltrasonicCm((prev) => (Math.abs(prev - roundedCm) >= 1 ? roundedCm : prev));
    },
    [],
  );

  const handleRemoveCustomPart = useCallback(
    (id: string) => {
      const targetPart = customPartsRef.current.find((p) => p.id === id);
      const nextParts = customPartsRef.current.filter((p) => p.id !== id);
      let nextWires = studentWiresRef.current;
      if (targetPart?.kind === 'arduino') {
        nextWires = studentWiresRef.current.filter(
          (w) => !w.fromSocketId.startsWith('uno:') && !w.toSocketId.startsWith('uno:'),
        );
      } else if (targetPart?.kind === 'breadboard') {
        nextWires = studentWiresRef.current.filter(
          (w) => !w.fromSocketId.startsWith('bb:') && !w.toSocketId.startsWith('bb:'),
        );
      } else if (
        targetPart &&
        (isBenchMountKind(targetPart.kind) ||
          targetPart.placementMode === 'bench' ||
          targetPart.placementMode === 'chassis')
      ) {
        const prefixA = `offboard:student_servo_${id}:`;
        const prefixB = `offboard:${id}:`;
        nextWires = studentWiresRef.current.filter(
          (w) =>
            !w.fromSocketId.startsWith(prefixA) &&
            !w.toSocketId.startsWith(prefixA) &&
            !w.fromSocketId.startsWith(prefixB) &&
            !w.toSocketId.startsWith(prefixB),
        );
      }
      commitCircuitMutation(
        { parts: nextParts, wires: nextWires },
        targetPart ? `Remove ${targetPart.kind.toUpperCase()}` : 'Remove Component',
      );
      setSelectedPartId((cur) => (cur === id ? null : cur));
      setCustomLedLit((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setCustomPressedButtons((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setCustomPotValues((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setSlideSwitchStates((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    },
    [commitCircuitMutation],
  );

  const handleClearCustomParts = useCallback(() => {
    const nextWires = studentWiresRef.current.filter(
      (w) => !w.fromSocketId.startsWith('offboard:') && !w.toSocketId.startsWith('offboard:'),
    );
    commitCircuitMutation({ parts: [], wires: nextWires }, 'Clear Placed Parts');
    setSelectedPartId(null);
    setCustomLedLit({});
    setCustomPressedButtons({});
    setCustomPotValues({});
    emitSerial('SIM', 'Cleared placed workbench parts');
  }, [commitCircuitMutation, emitSerial]);

  const handleToggleCustomLed = useCallback((id: string) => {
    setCustomLedLit((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleCustomButtonChange = useCallback((id: string, pressed: boolean) => {
    setCustomPressedButtons((prev) =>
      Boolean(prev[id]) === pressed ? prev : { ...prev, [id]: pressed },
    );
  }, []);

  const handleCustomPotChange = useCallback((id: string, value: number) => {
    setCustomPotValues((prev) => (prev[id] === value ? prev : { ...prev, [id]: value }));
  }, []);

  const handleSelectChallenge = useCallback(
    (id: string) => {
      setActiveChallengeId(id);
      const found = CIRCUIT_CHALLENGES.find((c) => c.id === id);
      if (found?.boardId && onBoardChange) {
        onBoardChange(found.boardId);
      }
    },
    [onBoardChange],
  );

  const handleLoadChallengeBlocks = useCallback(
    (challenge: CircuitChallenge) => {
      if (challenge.boardId && onBoardChange) {
        onBoardChange(challenge.boardId);
      }
      onLoadWorkspaceState?.(challenge.starterWorkspaceState, challenge.starterTitle);
      setIsRunning(true);
      setRestartNonce((n) => n + 1);
      emitSerial('SIM', `Loaded Blockly sketch: ${challenge.starterTitle}`);
    },
    [onBoardChange, onLoadWorkspaceState, emitSerial],
  );

  // Save / Load / Rename / Delete Circuit Library Handlers
  const handleSaveCircuitAs = useCallback(
    async (name: string, saveAsNew: boolean) => {
      const cleanName = name.trim() || 'Untitled Circuit';
      const targetId = saveAsNew ? undefined : (activeCircuitId ?? undefined);
      const payload = {
        id: targetId,
        name: cleanName,
        boardId,
        bbCols,
        parts: customPartsRef.current,
        wires: studentWiresRef.current,
      };
      if (user && onSaveCloudCircuit) {
        const savedId = await onSaveCloudCircuit(payload);
        setActiveCircuitId(savedId);
        setActiveCircuitName(cleanName);
        setHasUnsavedChanges(false);
        emitSerial('SIM', `Saved circuit "${cleanName}" to cloud`);
      } else {
        const rec = saveLocalCircuit(payload);
        setLocalCircuits(loadLocalCircuits());
        setActiveCircuitId(rec.id);
        setActiveCircuitName(rec.name);
        setHasUnsavedChanges(false);
        emitSerial('SIM', `Saved circuit "${rec.name}" locally`);
      }
    },
    [activeCircuitId, boardId, bbCols, user, onSaveCloudCircuit, emitSerial],
  );

  const handleQuickSaveCircuit = useCallback(() => {
    if (!activeCircuitId) {
      setLibraryOpen(true);
      return;
    }
    void handleSaveCircuitAs(activeCircuitName, false);
  }, [activeCircuitId, activeCircuitName, handleSaveCircuitAs]);

  const handleLoadSavedCircuit = useCallback(
    (ckt: SavedCircuit) => {
      setActiveCircuitId(ckt.id);
      setActiveCircuitName(ckt.name);
      commitCircuitMutation(
        {
          parts: ckt.parts,
          wires: ckt.wires,
          bbCols: Math.max(30, Math.min(60, ckt.bbCols || 30)),
        },
        `Load Circuit "${ckt.name}"`,
        true,
      );
      setPendingWireStartSocketId(null);
      setSelectedPartId(null);
      setUndoStack([]);
      setHasUnsavedChanges(false);
      if (onBoardChange && ckt.boardId) {
        onBoardChange(ckt.boardId);
      }
      emitSerial('SIM', `Loaded circuit "${ckt.name}" (${ckt.parts.length} parts)`);
    },
    [commitCircuitMutation, onBoardChange, emitSerial],
  );

  const handleRenameSavedCircuit = useCallback(
    async (ckt: SavedCircuit, newName: string) => {
      if (ckt.source === 'cloud' && onRenameCloudCircuit) {
        await onRenameCloudCircuit(ckt.id, newName);
      } else {
        setLocalCircuits(renameLocalCircuit(ckt.id, newName));
      }
      if (ckt.id === activeCircuitId) {
        setActiveCircuitName(newName);
      }
    },
    [activeCircuitId, onRenameCloudCircuit],
  );

  const handleDeleteSavedCircuit = useCallback(
    async (ckt: SavedCircuit) => {
      if (ckt.source === 'cloud' && onDeleteCloudCircuit) {
        await onDeleteCloudCircuit(ckt.id);
      } else {
        setLocalCircuits(deleteLocalCircuit(ckt.id));
      }
      if (ckt.id === activeCircuitId) {
        setActiveCircuitId(null);
      }
    },
    [activeCircuitId, onDeleteCloudCircuit],
  );

  const handleImportCircuit = useCallback(
    (imported: {
      name: string;
      boardId: BoardId;
      bbCols: number;
      parts: StudentPart[];
      wires: StudentWire[];
    }) => {
      setActiveCircuitId(null);
      setActiveCircuitName(imported.name);
      commitCircuitMutation(
        {
          parts: imported.parts,
          wires: imported.wires,
          bbCols: imported.bbCols,
        },
        `Import Circuit "${imported.name}"`,
      );
      setPendingWireStartSocketId(null);
      setSelectedPartId(null);
      setHasUnsavedChanges(true);
      if (onBoardChange) {
        onBoardChange(imported.boardId);
      }
      emitSerial('SIM', `Imported circuit "${imported.name}"`);
    },
    [commitCircuitMutation, onBoardChange, emitSerial],
  );

  const handleLoadAutosave = useCallback(() => {
    const draft = loadActiveCircuitDraft() ?? autosaveDraft;
    if (!draft) return;
    setActiveCircuitId(draft.id);
    setActiveCircuitName(draft.name || 'Untitled Circuit');
    commitCircuitMutation(
      {
        parts: draft.parts,
        wires: draft.wires,
        bbCols: Math.max(30, Math.min(60, draft.bbCols || 30)),
      },
      `Restore Autosave "${draft.name || 'Untitled Circuit'}"`,
      true,
    );
    setPendingWireStartSocketId(null);
    setSelectedPartId(null);
    setUndoStack([]);
    setHasUnsavedChanges(true);
    if (!standaloneBuildMode) {
      setWorkbenchMode('build');
    }
    if (onBoardChange && draft.boardId) {
      onBoardChange(draft.boardId);
    }
    emitSerial('SIM', `Restored autosave "${draft.name || 'Untitled Circuit'}" (${draft.parts.length} parts)`);
  }, [autosaveDraft, commitCircuitMutation, standaloneBuildMode, onBoardChange, emitSerial]);

  const handleClearAutosave = useCallback(() => {
    clearActiveCircuitDraft();
    try {
      window.localStorage.removeItem(SANDBOX_CIRCUIT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setAutosaveDraft(null);
    emitSerial('SIM', 'Discarded saved autosave draft');
  }, [emitSerial]);

  // Build & Robotics Mode Keyboard Shortcuts (Esc, V/W/X, R, Delete/Backspace, Ctrl+S, optional Ctrl+Z)
  useEffect(() => {
    if (workbenchMode === 'autowire') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (libraryOpen || schematicOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (!onGlobalUndo && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleQuickSaveCircuit();
        return;
      }
      if (e.key === 'Escape') {
        setPendingWireStartSocketId(null);
        setSelectedPartId(null);
        return;
      }
      if (e.key === 'v' || e.key === 'V') {
        setBuildTool('select');
        setPendingWireStartSocketId(null);
        return;
      }
      if (e.key === 'w' || e.key === 'W') {
        setBuildTool('wire');
        return;
      }
      if (e.key === 'x' || e.key === 'X') {
        setBuildTool('delete');
        setPendingWireStartSocketId(null);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPartId) {
        e.preventDefault();
        handleRemoveCustomPart(selectedPartId);
        return;
      }
      if ((e.key === 'r' || e.key === 'R') && selectedPartId) {
        const p = customPartsRef.current.find((c) => c.id === selectedPartId);
        if (p?.kind === 'resistor') {
          handleRotateResistor(selectedPartId);
        } else if (
          p?.kind === 'led' ||
          p?.kind === 'buzzer' ||
          p?.kind === 'capacitor' ||
          p?.kind === 'diode'
        ) {
          handleFlipPartPolarity(selectedPartId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    workbenchMode,
    libraryOpen,
    schematicOpen,
    selectedPartId,
    onGlobalUndo,
    handleUndo,
    handleQuickSaveCircuit,
    handleRemoveCustomPart,
    handleRotateResistor,
    handleFlipPartPolarity,
  ]);

  return (
    <div className="w-full h-full bg-[#141E26] overflow-hidden select-none relative">
      <Workbench3DCanvas
        boardId={boardId}
        onBoardChange={onBoardChange}
        standaloneBuildMode={standaloneBuildMode}
        workbenchMode={workbenchMode}
        onWorkbenchModeChange={(m) => {
          if (standaloneBuildMode && m === 'autowire') return;
          if (m !== 'robotics') {
            setRoboticsDriveMode(false);
          }
          // When leaving Robotics Arena back to Workbench, cleanly spread any
          // chassis-mounted rover parts onto free desk spots so they NEVER stack on the board!
          if (workbenchMode === 'robotics' && m === 'build' && customPartsRef.current.length > 0) {
            const hasChassisParts = customPartsRef.current.some(
              (p) => p.placementMode === 'chassis',
            );
            const { parts: spreadParts, movedCount } = resolveWorkbenchCollisions(
              customPartsRef.current,
              bbColsRef.current,
              boardId,
            );
            if (hasChassisParts || movedCount > 0) {
              commitCircuitMutation(
                { parts: spreadParts, wires: studentWiresRef.current },
                'Arrange Bench Components',
              );
            }
          }
          setWorkbenchMode(m);
          setPendingWireStartSocketId(null);
          setSelectedPartId(null);
        }}
        buildTool={buildTool}
        onBuildToolChange={(t) => {
          setBuildTool(t);
          if (t !== 'wire') setPendingWireStartSocketId(null);
        }}
        wireColor={wireColor}
        onWireColorChange={setWireColor}
        pendingWireStartSocketId={pendingWireStartSocketId}
        onSocketClick={handleSocketClick}
        onCancelPendingWire={() => setPendingWireStartSocketId(null)}
        studentWires={studentWires}
        onDeleteStudentWire={handleDeleteStudentWire}
        canUndo={onGlobalUndo ? Boolean(globalCanUndo) : undoStack.length > 0}
        onUndo={handleUndo}
        onClearBuildBench={handleClearBuildBench}
        selectedPartId={selectedPartId}
        onSelectPart={setSelectedPartId}
        onFlipPartPolarity={handleFlipPartPolarity}
        onRotateResistor={handleRotateResistor}
        onUpdateStudentPart={handleUpdateStudentPart}
        buildSubMode={buildSubMode}
        onBuildSubModeChange={setBuildSubMode}
        activeChallengeId={activeChallengeId}
        onSelectChallenge={handleSelectChallenge}
        completedChallengeIds={completedChallengeIds}
        stepResults={stepResults}
        guidedTargetSockets={guidedTargetSockets}
        solveResult={solveResult}
        onLoadChallengeBlocks={handleLoadChallengeBlocks}
        bbCols={bbCols}
        onBbColsChange={handleBbColsChange}
        assemblyPlan={assemblyPlan}
        showAllKit={showAllParts}
        stepLabel={stepLabel}
        pressedButtons={pressedButtons}
        analogValues={analogValues}
        ultrasonicCm={ultrasonicCm}
        ambientLightPct={ambientLightPct}
        onAmbientLightChange={setAmbientLightPct}
        dhtTempC={dhtTempC}
        onDhtTempChange={setDhtTempC}
        dhtHumidityPct={dhtHumidityPct}
        onDhtHumidityChange={setDhtHumidityPct}
        slideSwitchStates={slideSwitchStates}
        onToggleSlideSwitch={handleToggleSlideSwitch}
        onCycleMultimeterMode={handleCycleMultimeterMode}
        customParts={customParts}
        customLedLit={customLedLit}
        customPressedButtons={customPressedButtons}
        customPotValues={customPotValues}
        simRef={simRef}
        pinStatesRef={pinStatesRef}
        analogValuesRef={analogValuesRef}
        isRunningRef={runningRef}
        isRunning={isRunning}
        disconnectedWireIds={disconnectedWireIds}
        savedCircuitName={activeCircuitName}
        hasUnsavedChanges={hasUnsavedChanges}
        manualPinStates={standaloneBuildMode ? manualPinStates : undefined}
        onManualPinChange={standaloneBuildMode ? handleManualPinChange : undefined}
        onSaveCircuit={handleQuickSaveCircuit}
        onOpenCircuitLibrary={() => setLibraryOpen(true)}
        onOpenSchematic={() => setSchematicOpen(true)}
        onOpenInBlocksCoder={
          onOpenInBlocksCoder
            ? () =>
                onOpenInBlocksCoder({
                  id: activeCircuitId,
                  name: activeCircuitName,
                  boardId,
                  bbCols,
                  parts: customPartsRef.current,
                  wires: studentWiresRef.current,
                })
            : undefined
        }
        onToggleWire={handleToggleWire}
        onReconnectAllWires={handleReconnectAllWires}
        onToggleRun={() => setIsRunning((r) => !r)}
        onStopReset={handleStopReset}
        onResetRestart={handleResetRestart}
        onToggleAllKit={() => setShowAllParts((v) => !v)}
        onBackToBlocks={onBackToBlocks}
        onPlaceCustomPart={handlePlaceCustomPart}
        onRemoveCustomPart={handleRemoveCustomPart}
        onClearCustomParts={handleClearCustomParts}
        onToggleCustomLed={handleToggleCustomLed}
        onCustomButtonChange={handleCustomButtonChange}
        onCustomPotChange={handleCustomPotChange}
        onButtonChange={handleButtonChange}
        onPotChange={handlePotChange}
        onUltrasonicDistanceChange={handleUltrasonicDistanceChange}
        autosaveAvailable={!disableAutosave && Boolean(autosaveDraft)}
        autosaveName={autosaveDraft?.name}
        onLoadAutosave={!disableAutosave && autosaveDraft ? handleLoadAutosave : undefined}
        xrayMode={xrayMode}
        onToggleXRayMode={() => setXrayMode((v) => !v)}
        showPinLabels={showPinLabels}
        onTogglePinLabels={() => setShowPinLabels((v) => !v)}
        onApplyAutoFix={handleApplyAutoFix}
        roboticsDriveMode={roboticsDriveMode}
        onToggleRoboticsDriveMode={() => setRoboticsDriveMode((v) => !v)}
        sonarConeVisible={sonarConeVisible}
        onToggleSonarCone={() => setSonarConeVisible((v) => !v)}
        onSpawnUnwiredRoverKit={handleSpawnUnwiredRoverKit}
        onSpawnStarterRover={handleSpawnStarterRover}
        onLoadRobotPreset={handleLoadRobotPreset}
        onResetRover={handleResetRover}
        resetRoverNonce={resetRoverNonce}
        roboticsTelemetry={roboticsTelemetry}
        onRoboticsTelemetryUpdate={handleRoboticsTelemetryUpdate}
        extraSensors={extraSensors}
        onExtraSensorsChange={handleExtraSensorsChange}
      />

      {/* 2D Engineering Circuit Schematic Diagram Modal */}
      <SchematicViewerModal
        open={schematicOpen}
        onClose={() => setSchematicOpen(false)}
        boardId={boardId}
        workbenchMode={workbenchMode}
        assemblyPlan={assemblyPlan}
        studentParts={customParts}
        studentWires={studentWires}
        solveResult={solveResult}
        circuitName={activeCircuitName}
      />

      {/* Free Multi-Tier 3D Circuit Library & Save/Import/Export Modal */}
      <CircuitLibraryModal
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        user={user}
        currentCircuitId={activeCircuitId}
        currentCircuitName={activeCircuitName}
        currentBoardId={boardId}
        currentBbCols={bbCols}
        currentParts={customParts}
        currentWires={studentWires}
        cloudCircuits={cloudCircuits}
        localCircuits={localCircuits}
        onSaveCircuitAs={handleSaveCircuitAs}
        onLoadCircuit={handleLoadSavedCircuit}
        onRenameCircuit={handleRenameSavedCircuit}
        onDeleteCircuit={handleDeleteSavedCircuit}
        onImportCircuit={handleImportCircuit}
        autosaveDraft={disableAutosave ? null : autosaveDraft}
        onLoadAutosave={disableAutosave ? undefined : handleLoadAutosave}
        onClearAutosave={disableAutosave ? undefined : handleClearAutosave}
      />
    </div>
  );
}
