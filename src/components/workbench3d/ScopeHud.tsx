import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Blocks,
  Bot,
  Cable,
  Camera,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  FileCode2,
  FlipHorizontal2,
  FolderOpen,
  Hash,
  History,
  Layers,
  MousePointer2,
  Navigation,
  Play,
  Plus,
  Radar,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  BOARD_GROUPS,
  BOARD_PROFILES,
  type AnalogPinName,
  type BoardId,
  type PinSimulationState,
} from '../../arduino/types';
import type { CameraPreset } from './workbenchScene';
import type { CircuitAssemblyPlan } from './autoAssembler';
import type { CircuitChallenge } from './circuitChallenges';
import { LabGuideHud } from './LabGuideHud';
import {
  PartsTray,
  type CustomPartDragPayload,
  type CustomPlacedPart,
} from './PartsTray';
import { ROBOT_BOARD_PRESETS } from './robotPresets';
import { formatSocketShortLabel } from './socketRegistry';
import type { ExtraSensorSimValues } from './Workbench3DCanvas';
import {
  LED_COLOR_OPTIONS,
  MULTIMETER_MODE_OPTIONS,
  PSU_VOLTAGE_OPTIONS,
  RESISTOR_OHM_OPTIONS,
  WIRE_COLOR_SWATCHES,
  type BuildSubMode,
  type BuildTool,
  type ElectricalNetSolveResult,
  type StudentPart,
  type StudentWire,
  type WorkbenchMode,
} from './studentCircuitTypes';

export interface ScopeHudProps {
  boardId: BoardId;
  onBoardChange?: (boardId: BoardId) => void;
  standaloneBuildMode?: boolean;
  workbenchMode: WorkbenchMode;
  onWorkbenchModeChange: (mode: WorkbenchMode) => void;
  buildTool: BuildTool;
  onBuildToolChange: (tool: BuildTool) => void;
  wireColor: string;
  onWireColorChange: (hex: string) => void;
  pendingWireStartSocketId: string | null;
  onCancelPendingWire: () => void;
  canUndo: boolean;
  onUndo: () => void;
  onClearBuildBench: () => void;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  onFlipPartPolarity: (id: string) => void;
  onRotateResistor: (id: string) => void;
  onUpdateStudentPart: (id: string, patch: Partial<StudentPart>) => void;
  buildSubMode: BuildSubMode;
  onBuildSubModeChange: (sub: BuildSubMode) => void;
  activeChallengeId: string;
  onSelectChallenge: (id: string) => void;
  completedChallengeIds: string[];
  stepResults: boolean[];
  solveResult: ElectricalNetSolveResult;
  studentWires: StudentWire[];
  onLoadChallengeBlocks: (challenge: CircuitChallenge) => void;
  bbCols: number;
  minBbCols?: number;
  onBbColsChange: (cols: number) => void;
  isRunning: boolean;
  showAllKit: boolean;
  stepLabel: string;
  probeText: string | null;
  disconnectedCount: number;
  activePins: string[];
  assemblyPlan: CircuitAssemblyPlan;
  pressedButtons: Record<number, boolean>;
  analogValues: Record<AnalogPinName, number>;
  ultrasonicCm: number;
  ambientLightPct: number;
  onAmbientLightChange: (pct: number) => void;
  dhtTempC: number;
  onDhtTempChange: (tempC: number) => void;
  dhtHumidityPct: number;
  onDhtHumidityChange: (humPct: number) => void;
  slideSwitchStates: Record<string, boolean>;
  onToggleSlideSwitch: (idOrPin: string) => void;
  customParts: CustomPlacedPart[];
  customLedLit: Record<string, boolean>;
  customPressedButtons: Record<string, boolean>;
  customPotValues: Record<string, number>;
  pinStatesRef: React.MutableRefObject<Record<number, PinSimulationState>>;
  analogValuesRef: React.MutableRefObject<Record<AnalogPinName, number>>;
  isRunningRef: React.MutableRefObject<boolean>;
  savedCircuitName?: string;
  hasUnsavedChanges?: boolean;
  manualPinStates?: Record<number, { mode: 'digital' | 'pwm'; value: number }>;
  onManualPinChange?: (pin: number, next: { mode: 'digital' | 'pwm'; value: number }) => void;
  onSaveCircuit?: () => void;
  onOpenCircuitLibrary?: () => void;
  onOpenSchematic?: () => void;
  onOpenInBlocksCoder?: () => void;
  onBackToBlocks: () => void;
  onToggleRun: () => void;
  onStopReset: () => void;
  onResetRestart: () => void;
  onToggleAllKit: () => void;
  onResetCamera: () => void;
  onCameraPreset?: (preset: CameraPreset) => void;
  onReconnectAllWires: () => void;
  onQuickAddCustomPart: (payload: CustomPartDragPayload) => void;
  onRemoveCustomPart: (id: string) => void;
  onClearCustomParts: () => void;
  onToggleCustomLed: (id: string) => void;
  onCustomButtonChange: (id: string, pressed: boolean) => void;
  onCustomPotChange: (id: string, value: number) => void;
  onButtonChange: (pin: number, pressed: boolean) => void;
  onPotChange: (analogPin: AnalogPinName, value: number) => void;
  onUltrasonicDistanceChange: (cm: number) => void;
  onDragPayloadChange?: (payload: CustomPartDragPayload | null) => void;
  autosaveAvailable?: boolean;
  autosaveName?: string;
  onLoadAutosave?: () => void;
  showBoard?: boolean;
  showBreadboard?: boolean;
  xrayMode?: boolean;
  onToggleXRayMode?: () => void;
  showPinLabels?: boolean;
  onTogglePinLabels?: () => void;
  roboticsDriveMode?: boolean;
  onToggleRoboticsDriveMode?: () => void;
  sonarConeVisible?: boolean;
  onToggleSonarCone?: () => void;
  onSpawnStarterRover?: () => void;
  onSpawnUnwiredRoverKit?: () => void;
  onLoadRobotPreset?: (boardId: BoardId, prewired: boolean) => void;
  onResetRover?: () => void;
  roboticsTelemetry?: {
    leftRpm: number;
    rightRpm: number;
    sonarCm: number;
    echoUs: number;
    obstacleDetected: boolean;
  };
  extraSensors?: ExtraSensorSimValues;
  onExtraSensorsChange?: (patch: Partial<ExtraSensorSimValues>) => void;
}

const MANUAL_TEST_PINS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const PWM_CAPABLE_PINS = new Set([3, 5, 6, 9, 10, 11]);

export function ScopeHud({
  boardId,
  onBoardChange,
  standaloneBuildMode = false,
  workbenchMode,
  onWorkbenchModeChange,
  buildTool,
  onBuildToolChange,
  wireColor,
  onWireColorChange,
  pendingWireStartSocketId,
  onCancelPendingWire,
  canUndo,
  onUndo,
  onClearBuildBench,
  selectedPartId,
  onSelectPart,
  onFlipPartPolarity,
  onRotateResistor,
  onUpdateStudentPart,
  buildSubMode,
  onBuildSubModeChange,
  activeChallengeId,
  onSelectChallenge,
  completedChallengeIds,
  stepResults,
  solveResult,
  studentWires,
  onLoadChallengeBlocks,
  bbCols,
  minBbCols,
  onBbColsChange,
  isRunning,
  showAllKit,
  stepLabel,
  probeText,
  disconnectedCount,
  activePins,
  assemblyPlan,
  pressedButtons,
  analogValues,
  ultrasonicCm,
  ambientLightPct,
  onAmbientLightChange,
  dhtTempC,
  onDhtTempChange,
  dhtHumidityPct,
  onDhtHumidityChange,
  slideSwitchStates,
  onToggleSlideSwitch,
  customParts,
  customLedLit,
  customPressedButtons,
  customPotValues,
  pinStatesRef,
  analogValuesRef,
  isRunningRef,
  savedCircuitName,
  hasUnsavedChanges,
  manualPinStates,
  onManualPinChange,
  onSaveCircuit,
  onOpenCircuitLibrary,
  onOpenSchematic,
  onOpenInBlocksCoder,
  onBackToBlocks,
  onToggleRun,
  onStopReset,
  onResetRestart,
  onToggleAllKit,
  onResetCamera,
  onCameraPreset,
  onReconnectAllWires,
  onQuickAddCustomPart,
  onRemoveCustomPart,
  onClearCustomParts,
  onToggleCustomLed,
  onCustomButtonChange,
  onCustomPotChange,
  onButtonChange,
  onPotChange,
  onUltrasonicDistanceChange,
  onDragPayloadChange,
  autosaveAvailable = false,
  autosaveName,
  onLoadAutosave,
  showBoard = true,
  showBreadboard = true,
  xrayMode = false,
  onToggleXRayMode,
  showPinLabels = true,
  onTogglePinLabels,
  roboticsDriveMode = false,
  onToggleRoboticsDriveMode,
  sonarConeVisible = true,
  onToggleSonarCone,
  onSpawnStarterRover,
  onSpawnUnwiredRoverKit,
  onLoadRobotPreset,
  onResetRover,
  roboticsTelemetry,
  extraSensors,
  onExtraSensorsChange,
}: ScopeHudProps) {
  const [scopeOpen, setScopeOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [pinTesterOpen, setPinTesterOpen] = useState(
    () => standaloneBuildMode && (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true),
  );
  const [selectedPin, setSelectedPin] = useState<string>('13');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<number[]>(new Array(90).fill(0));
  const [voltageText, setVoltageText] = useState('0.0V');

  const boardProfile = BOARD_PROFILES[boardId] ?? BOARD_PROFILES['uno-hc05'];
  const maxV = boardProfile.logicVoltage;
  const channelList = activePins.length > 0 ? activePins : ['13', '12', '11', 'A0'];
  const effectivePin = channelList.includes(selectedPin) ? selectedPin : channelList[0];

  const selectedPart =
    (workbenchMode === 'build' || workbenchMode === 'robotics') && selectedPartId
      ? customParts.find((p) => p.id === selectedPartId) ?? null
      : null;

  useEffect(() => {
    if (!scopeOpen) return;
    let timer = 0;
    let lastVoltageLabel = '';

    const sampleAndDraw = () => {
      let volts = 0;
      if (isRunningRef.current) {
        if (effectivePin.startsWith('A')) {
          const adc = analogValuesRef.current[effectivePin as AnalogPinName] ?? 0;
          volts = (adc / 1023) * maxV;
        } else {
          const num = parseInt(effectivePin, 10);
          const st = pinStatesRef.current[num];
          if (st) {
            if (st.mode === 'digital' || st.mode === 'input') {
              volts = st.value > 0 ? maxV : 0;
            } else if (st.mode === 'pwm') {
              volts = (st.value / 255) * maxV;
            } else if (st.mode === 'buzzer' && st.value > 0) {
              volts = maxV * 0.5 + maxV * 0.5 * Math.sin(performance.now() * 0.04);
            } else if (st.mode === 'servo') {
              volts = 0.5 + (st.value / 180) * (maxV - 1);
            }
          }
        }
      }

      const buf = historyRef.current;
      buf.push(volts);
      if (buf.length > 90) buf.shift();

      const nextText = `${volts.toFixed(1)}V`;
      if (nextText !== lastVoltageLabel) {
        lastVoltageLabel = nextText;
        setVoltageText(nextText);
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          ctx.fillStyle = '#0D151C';
          ctx.fillRect(0, 0, w, h);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
          for (let x = 0; x <= w; x += w / 6) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }
          for (let y = 8; y <= h - 8; y += (h - 16) / 2) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }

          ctx.strokeStyle = '#22C55E';
          ctx.lineWidth = 2;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          const padY = 8;
          const usableH = h - padY * 2;
          for (let i = 0; i < buf.length; i++) {
            const x = (i / (buf.length - 1)) * w;
            const y = h - padY - (buf[i] / 5) * usableH;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      timer = window.setTimeout(sampleAndDraw, 55);
    };

    sampleAndDraw();
    return () => window.clearTimeout(timer);
  }, [scopeOpen, effectivePin, pinStatesRef, analogValuesRef, isRunningRef, maxV]);

  return (
    <>
      {/* Unified Top Floating Stack: Toolbar + Contextual Sub-Banners (zero overlap on any viewport) */}
      <div className="pointer-events-none absolute top-2 left-2 right-2 lg:top-3 lg:left-3 lg:right-3 z-20 flex flex-col gap-1.5">
        <div className="pointer-events-auto lg:pointer-events-none flex flex-nowrap overflow-x-auto no-scrollbar lg:flex-wrap lg:overflow-visible items-center justify-start lg:justify-between gap-2 pb-1 lg:pb-0">
          {/* Left Cluster: Back / Mode Switch / Board Switcher */}
          <div className="pointer-events-auto flex flex-nowrap lg:flex-wrap items-center gap-1.5 shrink-0">
          {!standaloneBuildMode && (
            <button
              type="button"
              onClick={onBackToBlocks}
              className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-[8px] bg-[#0B1218] hover:bg-[#142230] border border-white/12 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(2,6,23,0.45)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Blocks</span>
            </button>
          )}

          <div
            role="tablist"
            aria-label="3D Simulator Workbench Mode"
            className="inline-flex items-center p-0.5 h-8 rounded-[8px] bg-[#0B1218] border border-white/12 shadow-[0_6px_20px_rgba(2,6,23,0.45)]"
          >
            {!standaloneBuildMode && (
              <button
                type="button"
                role="tab"
                aria-selected={workbenchMode === 'autowire'}
                onClick={() => onWorkbenchModeChange('autowire')}
                className={`inline-flex items-center gap-1.5 px-2.5 h-full rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  workbenchMode === 'autowire'
                    ? 'bg-[#0284C7] text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Auto-Wire</span>
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={workbenchMode === 'build'}
              onClick={() => onWorkbenchModeChange('build')}
              className={`inline-flex items-center gap-1.5 px-2.5 h-full rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                workbenchMode === 'build'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>{standaloneBuildMode ? 'Workbench' : 'Build Mode'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workbenchMode === 'robotics'}
              onClick={() => onWorkbenchModeChange('robotics')}
              className={`inline-flex items-center gap-1.5 px-2.5 h-full rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                workbenchMode === 'robotics'
                  ? 'bg-[#0D9488] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Robotics Arena</span>
            </button>
          </div>

          {/* Switchable 3D Board Selector (all 10 Arduino, ESP32 & Raspberry Pi editions) */}
          {onBoardChange && (workbenchMode !== 'build' || showBoard) && (
            <div className="inline-flex items-center gap-1 px-2 h-8 rounded-[8px] bg-[#0B1218] border border-white/12 shadow-[0_6px_20px_rgba(2,6,23,0.45)]">
              <Cpu className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
              <select
                aria-label="Select 3D microcontroller board"
                value={boardId}
                onChange={(e) => onBoardChange(e.target.value as BoardId)}
                className="bg-transparent text-[11px] font-mono font-semibold text-[#E2E8F0] focus:outline-none cursor-pointer max-w-[170px] sm:max-w-none"
              >
                {BOARD_GROUPS.map((group) => (
                  <optgroup key={group.family} label={group.label} className="bg-[#0B1218] text-[#94A3B8]">
                    {group.boards.map((id) => {
                      const prof = BOARD_PROFILES[id];
                      return (
                        <option key={id} value={id} className="bg-[#0B1218] text-white">
                          {prof.shortLabel} ({prof.logicVoltage}V)
                        </option>
                      );
                    })}
                  </optgroup>
                ))}
              </select>
            </div>
          )}

          {workbenchMode === 'autowire' && (
            <div className="hidden xl:flex items-center gap-2 px-2.5 h-8 rounded-[8px] bg-[#0B1218] border border-white/12 text-xs text-[#E2E8F0] shadow-[0_6px_20px_rgba(2,6,23,0.45)]">
              <span className="font-mono font-semibold text-white truncate max-w-[155px] tabular-nums">
                {stepLabel}
              </span>
            </div>
          )}
        </div>

        {/* Center Cluster (Build Mode Only): Tool Strip + Contextual Value Editor */}
        {workbenchMode === 'build' && (
          <div className="pointer-events-auto flex flex-nowrap lg:flex-wrap items-center gap-1 px-1.5 min-h-8 py-1 rounded-[8px] bg-[#0B1218] border border-white/12 shadow-[0_6px_20px_rgba(2,6,23,0.45)] shrink-0">
            <button
              type="button"
              onClick={() => onBuildToolChange('select')}
              title="Select & Interact (V)"
              className={`inline-flex items-center gap-1 px-2 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer ${
                buildTool === 'select'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#CBD5E1] hover:bg-white/8 hover:text-white'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Select</span>
            </button>

            <button
              type="button"
              onClick={() => onBuildToolChange('wire')}
              title="Draw Jumper Wire (W)"
              className={`inline-flex items-center gap-1 px-2 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer ${
                buildTool === 'wire'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#CBD5E1] hover:bg-white/8 hover:text-white'
              }`}
            >
              <Cable className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Wire</span>
            </button>

            <button
              type="button"
              onClick={() => onBuildToolChange('delete')}
              title="Unplug Wire / Delete Part (X)"
              className={`inline-flex items-center gap-1 px-2 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer ${
                buildTool === 'delete'
                  ? 'bg-[#DC2626] text-white'
                  : 'text-[#CBD5E1] hover:bg-white/8 hover:text-white'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Unplug</span>
            </button>

            <div className="w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />

            <div className="flex items-center gap-1 px-0.5" role="group" aria-label="Wire insulation color">
              {WIRE_COLOR_SWATCHES.map((sw) => {
                const active = wireColor === sw.hex;
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    onClick={() => {
                      onWireColorChange(sw.hex);
                      if (buildTool !== 'wire') onBuildToolChange('wire');
                    }}
                    title={`Wire color: ${sw.name}`}
                    aria-label={`Wire color ${sw.name}`}
                    className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                      active ? 'ring-2 ring-white scale-110' : 'ring-1 ring-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                );
              })}
            </div>

            <div className="w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />

            {/* Contextual Component Value Editor & Orientation */}
            {selectedPart &&
              (selectedPart.kind === 'led' ||
                selectedPart.kind === 'buzzer' ||
                selectedPart.kind === 'capacitor' ||
                selectedPart.kind === 'diode') && (
              <button
                type="button"
                onClick={() => onFlipPartPolarity(selectedPart.id)}
                title="Flip polarity (+/-) (R)"
                className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-[#162333] hover:bg-[#1E3247] text-[10.5px] font-semibold text-[#7DD3FC] cursor-pointer"
              >
                <FlipHorizontal2 className="w-3 h-3" />
                <span>Flip +/-</span>
              </button>
            )}
            {selectedPart && selectedPart.kind === 'led' && (
              <div className="flex items-center gap-1 px-1">
                {LED_COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    title={`LED Color: ${opt.label}`}
                    onClick={() => onUpdateStudentPart(selectedPart.id, { colorName: opt.value })}
                    className={`w-3.5 h-3.5 rounded-full cursor-pointer ${
                      (selectedPart.colorName ?? 'red') === opt.value
                        ? 'ring-2 ring-white'
                        : 'ring-1 ring-white/30'
                    }`}
                    style={{ backgroundColor: opt.hex }}
                  />
                ))}
              </div>
            )}
            {selectedPart && selectedPart.kind === 'resistor' && (
              <>
                <button
                  type="button"
                  onClick={() => onRotateResistor(selectedPart.id)}
                  title="Rotate resistor 90° (R)"
                  className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-[#162333] hover:bg-[#1E3247] text-[10.5px] font-semibold text-[#7DD3FC] cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>Rotate</span>
                </button>
                <select
                  aria-label="Resistor Ohms value"
                  value={selectedPart.resistorOhms ?? 220}
                  onChange={(e) =>
                    onUpdateStudentPart(selectedPart.id, {
                      resistorOhms: Number(e.target.value) as StudentPart['resistorOhms'],
                    })
                  }
                  className="h-6 px-1.5 rounded-[5px] bg-[#162333] border border-[#38BDF8]/40 font-mono text-[10px] font-semibold text-[#7DD3FC] focus:outline-none cursor-pointer"
                >
                  {RESISTOR_OHM_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-[#0F172A]">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </>
            )}
            {selectedPart && selectedPart.kind === 'psu' && (
              <div className="flex items-center gap-0.5 px-0.5" role="group" aria-label="Bench PSU voltage">
                {PSU_VOLTAGE_OPTIONS.map((opt) => {
                  const active = (selectedPart.psuVoltage ?? 5) === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateStudentPart(selectedPart.id, { psuVoltage: opt.value })}
                      className={`px-1.5 h-6 rounded-[4px] font-mono text-[10px] font-bold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#0284C7] text-white'
                          : 'bg-[#162333] text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
            {selectedPart && selectedPart.kind === 'multimeter' && (
              <div className="flex items-center gap-0.5 px-0.5" role="group" aria-label="Multimeter mode">
                {MULTIMETER_MODE_OPTIONS.map((opt) => {
                  const active = (selectedPart.multimeterMode ?? 'DCV') === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      title={`Switch Multimeter to ${opt.label}`}
                      onClick={() =>
                        onUpdateStudentPart(selectedPart.id, { multimeterMode: opt.value })
                      }
                      className={`px-1.5 h-6 rounded-[4px] font-mono text-[10px] font-bold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#EAB308] text-[#0F172A]'
                          : 'bg-[#162333] text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo last circuit edit (Ctrl+Z)"
              aria-label="Undo last circuit edit"
              className={`inline-flex items-center justify-center w-6 h-6 rounded-[5px] transition-colors ${
                canUndo
                  ? 'text-[#E2E8F0] hover:bg-white/10 cursor-pointer'
                  : 'text-[#475569] cursor-not-allowed'
              }`}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onClearBuildBench}
              title="Clear all parts and wires on breadboard"
              aria-label="Clear breadboard"
              className="inline-flex items-center justify-center w-6 h-6 rounded-[5px] text-[#94A3B8] hover:text-[#FCA5A5] hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            {/* Save & Load Build Mode Circuits */}
            {onSaveCircuit && (
              <>
                <div className="w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />
                <button
                  type="button"
                  onClick={onSaveCircuit}
                  title={savedCircuitName ? `Save "${savedCircuitName}"` : 'Save Circuit'}
                  className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-[#0284C7] hover:bg-[#0369A1] text-[10.5px] font-semibold text-white cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  <span>{hasUnsavedChanges ? 'Save*' : 'Save'}</span>
                </button>
              </>
            )}
            {onOpenCircuitLibrary && (
              <button
                type="button"
                onClick={onOpenCircuitLibrary}
                title="Open Saved Circuits / Export JSON"
                className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-white/8 hover:bg-white/14 text-[10.5px] font-semibold text-[#E2E8F0] cursor-pointer"
              >
                <FolderOpen className="w-3 h-3 text-[#38BDF8]" />
                <span className="hidden md:inline">Circuits</span>
              </button>
            )}
            {autosaveAvailable &&
              onLoadAutosave &&
              customParts.length === 0 &&
              studentWires.length === 0 && (
                <button
                  type="button"
                  onClick={onLoadAutosave}
                  title={
                    autosaveName
                      ? `Restore last autosave "${autosaveName}"`
                      : 'Restore last autosave'
                  }
                  className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-[#005F6B] hover:bg-[#004A54] text-[10.5px] font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  <History className="w-3 h-3 text-[#7DD3FC]" />
                  <span>Autosave</span>
                </button>
              )}
          </div>
        )}

        {/* Center Cluster (Robotics Arena Mode Only): Manual Wiring Tools, Mount Kit, Pre-Wired, Write Code, Drive Test & Telemetry */}
        {workbenchMode === 'robotics' && (
          <div className="pointer-events-auto flex flex-nowrap lg:flex-wrap items-center gap-1 px-1.5 min-h-8 py-1 rounded-[8px] bg-[#0B1218] border border-[#0D9488]/55 shadow-[0_6px_20px_rgba(2,6,23,0.45)] shrink-0">
            {onToggleRoboticsDriveMode && (
              <button
                type="button"
                onClick={onToggleRoboticsDriveMode}
                title={
                  roboticsDriveMode
                    ? 'Switch back to Wire & Build view to edit rover pins'
                    : 'Run your code in the 3D Robotics Arena'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 h-6 rounded-[5px] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  roboticsDriveMode
                    ? 'bg-[#10B981] text-[#052E16]'
                    : 'bg-[#0284C7] text-white hover:bg-[#0369A1]'
                }`}
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>{roboticsDriveMode ? 'Back to Wiring' : 'Drive Test'}</span>
              </button>
            )}

            {/* Manual Rover Wiring Tools (active in Wire & Build mode) */}
            {!roboticsDriveMode && (
              <>
                <div className="w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => onBuildToolChange('select')}
                  title="Select Rover Part (V)"
                  className={`inline-flex items-center gap-1 px-1.5 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer ${
                    buildTool === 'select'
                      ? 'bg-[#0D9488] text-white'
                      : 'text-[#CBD5E1] hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <MousePointer2 className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Select</span>
                </button>
                <button
                  type="button"
                  onClick={() => onBuildToolChange('wire')}
                  title="Manually Wire Rover Pins (W)"
                  className={`inline-flex items-center gap-1 px-1.5 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer ${
                    buildTool === 'wire'
                      ? 'bg-[#0D9488] text-white'
                      : 'text-[#CBD5E1] hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <Cable className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Wire</span>
                </button>
                <button
                  type="button"
                  onClick={() => onBuildToolChange('delete')}
                  title="Unplug Rover Wire (X)"
                  className={`inline-flex items-center gap-1 px-1.5 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer ${
                    buildTool === 'delete'
                      ? 'bg-[#DC2626] text-white'
                      : 'text-[#CBD5E1] hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Unplug</span>
                </button>

                <div className="hidden sm:flex items-center gap-1 px-0.5" role="group" aria-label="Rover wire color">
                  {WIRE_COLOR_SWATCHES.slice(0, 6).map((sw) => {
                    const active = wireColor === sw.hex;
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => {
                          onWireColorChange(sw.hex);
                          if (buildTool !== 'wire') onBuildToolChange('wire');
                        }}
                        title={`Wire color: ${sw.name}`}
                        aria-label={`Wire color ${sw.name}`}
                        className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${
                          active ? 'ring-2 ring-white scale-110' : 'ring-1 ring-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  title="Undo last rover edit (Ctrl+Z)"
                  aria-label="Undo last rover edit"
                  className={`inline-flex items-center justify-center w-6 h-6 rounded-[5px] transition-colors ${
                    canUndo
                      ? 'text-[#E2E8F0] hover:bg-white/10 cursor-pointer'
                      : 'text-[#475569] cursor-not-allowed'
                  }`}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <div className="w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />

            {onSpawnUnwiredRoverKit && (
              <button
                type="button"
                onClick={onSpawnUnwiredRoverKit}
                title="Mount all 6 rover parts with 0 wires so you can wire every pin manually"
                className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-[#0D9488] hover:bg-[#0F766E] text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Wrench className="w-3 h-3" />
                <span>Mount Kit</span>
              </button>
            )}

            {onSpawnStarterRover && (
              <button
                type="button"
                onClick={onSpawnStarterRover}
                title="Mount and pre-wire the rover harness (write Blockly or Arduino code to drive it)"
                className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-white/8 hover:bg-white/16 text-[11px] font-semibold text-[#CCFBF1] cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3 text-[#2DD4BF]" />
                <span>Pre-Wired</span>
              </button>
            )}

            {onLoadRobotPreset && (
              <label
                className="inline-flex items-center gap-1 px-1.5 h-6 rounded-[5px] bg-[#0F2429] hover:bg-[#133138] border border-[#2DD4BF]/40 text-[10.5px] font-semibold text-[#99F6E4] cursor-pointer whitespace-nowrap"
                title="Load a ready-to-drive obstacle-avoiding robot preset for any board"
              >
                <Bot className="w-3 h-3 text-[#2DD4BF] shrink-0" />
                <select
                  aria-label="Load preset robot for any board"
                  value=""
                  onChange={(e) => {
                    const val = e.target.value as BoardId | '';
                    if (val) onLoadRobotPreset(val, true);
                  }}
                  className="bg-transparent text-[10.5px] font-semibold text-[#CCFBF1] focus:outline-none cursor-pointer pr-0.5 max-w-[116px]"
                >
                  <option value="" className="bg-[#0B1218] text-[#94A3B8]">
                    Preset Bots...
                  </option>
                  <optgroup label="Arduino Bots" className="bg-[#0B1218] text-white">
                    {ROBOT_BOARD_PRESETS.filter((p) => p.family === 'Arduino').map((p) => (
                      <option key={p.boardId} value={p.boardId} className="bg-[#0B1218] text-white">
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="ESP32 Bots" className="bg-[#0B1218] text-white">
                    {ROBOT_BOARD_PRESETS.filter((p) => p.family === 'ESP32').map((p) => (
                      <option key={p.boardId} value={p.boardId} className="bg-[#0B1218] text-white">
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Raspberry Pi Bots" className="bg-[#0B1218] text-white">
                    {ROBOT_BOARD_PRESETS.filter((p) => p.family === 'Raspberry Pi').map((p) => (
                      <option key={p.boardId} value={p.boardId} className="bg-[#0B1218] text-white">
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={onOpenInBlocksCoder ?? onBackToBlocks}
              title="Open Blocks / Arduino Code Editor to program your robot"
              className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-[#7C3AED] hover:bg-[#6D28D9] text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <Code2 className="w-3 h-3" />
              <span>Write Code</span>
            </button>

            {onToggleSonarCone && (
              <button
                type="button"
                onClick={onToggleSonarCone}
                title="Toggle HC-SR04 Ultrasonic Sonar Cone"
                className={`inline-flex items-center gap-1 px-2 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  sonarConeVisible
                    ? 'bg-[#22C55E]/20 text-[#4ADE80] border border-[#22C55E]/40'
                    : 'bg-white/6 text-[#CBD5E1] hover:bg-white/14'
                }`}
              >
                <Radar className="w-3 h-3" />
                <span className="hidden lg:inline">Sonar</span>
              </button>
            )}

            {onResetRover && (
              <button
                type="button"
                onClick={onResetRover}
                title="Reset rover position and arena obstacles"
                className="inline-flex items-center gap-1 px-1.5 h-6 rounded-[5px] bg-white/6 hover:bg-white/14 text-[11px] font-semibold text-[#E2E8F0] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}

            {roboticsTelemetry && (
              <div className="hidden 2xl:flex items-center gap-2 pl-1.5 border-l border-white/15 font-mono text-[10.5px] tabular-nums">
                <span className="text-[#94A3B8]">
                  L <strong className="text-white">{roboticsTelemetry.leftRpm}</strong> · R{' '}
                  <strong className="text-white">{roboticsTelemetry.rightRpm}</strong> RPM
                </span>
                <span
                  className={
                    roboticsTelemetry.obstacleDetected ? 'text-[#FCA5A5] font-bold' : 'text-[#4ADE80]'
                  }
                >
                  {roboticsTelemetry.sonarCm} cm ({roboticsTelemetry.echoUs} µs)
                </span>
              </div>
            )}
          </div>
        )}

        {/* Right Cluster: Pin # Labels / X-Ray Flow / 2D Schematic / Open in Blocks Coder / Play / Stop / Reset / Cam */}
        <div className="pointer-events-auto flex items-center gap-1 p-1 h-8 rounded-[8px] bg-[#0B1218] border border-white/12 shadow-[0_6px_20px_rgba(2,6,23,0.45)]">
          {onTogglePinLabels && (
            <button
              type="button"
              onClick={onTogglePinLabels}
              title="Toggle 3D Pin Number Legend Rails on All Boards"
              aria-pressed={showPinLabels}
              className={`inline-flex items-center gap-1 px-2 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                showPinLabels
                  ? 'bg-[#0284C7]/30 text-[#7DD3FC] border border-[#38BDF8]/45'
                  : 'bg-white/6 hover:bg-white/14 text-[#94A3B8] hover:text-white'
              }`}
            >
              <Hash className="w-3 h-3" />
              <span className="hidden sm:inline">Pin #</span>
            </button>
          )}
          {onToggleXRayMode && (
            <button
              type="button"
              onClick={onToggleXRayMode}
              title="Toggle Live Electron Flow (X-Ray Mode)"
              aria-pressed={xrayMode}
              className={`inline-flex items-center gap-1 px-2 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                xrayMode
                  ? 'bg-[#0284C7] text-white ring-1 ring-[#7DD3FC]'
                  : 'bg-white/6 hover:bg-white/14 text-[#E2E8F0]'
              }`}
            >
              <Activity className="w-3 h-3 text-[#7DD3FC]" />
              <span>X-Ray</span>
            </button>
          )}
          {onOpenSchematic && (
            <button
              type="button"
              onClick={onOpenSchematic}
              title="View 2D Circuit Schematic Diagram"
              className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-white/6 hover:bg-white/14 text-[11px] font-semibold text-[#E2E8F0] cursor-pointer whitespace-nowrap"
            >
              <FileCode2 className="w-3 h-3 text-[#38BDF8]" />
              <span className="hidden lg:inline">2D Schematic</span>
            </button>
          )}

          {standaloneBuildMode && onOpenInBlocksCoder && (
            <button
              type="button"
              onClick={onOpenInBlocksCoder}
              title="Program this circuit in Blocks Coder"
              className="inline-flex items-center gap-1 px-2.5 h-6 rounded-[5px] bg-[#7C3AED] hover:bg-[#6D28D9] text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <Blocks className="w-3 h-3" />
              <span className="hidden sm:inline">Open in Coder</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleRun}
            title={isRunning ? 'Power Off / Pause' : 'Power On / Play'}
            aria-label={isRunning ? 'Pause simulation' : 'Play simulation'}
            className={`inline-flex items-center gap-1 px-2.5 h-6 rounded-[5px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isRunning
                ? 'bg-[#22C55E]/20 text-[#4ADE80] hover:bg-[#22C55E]/30'
                : 'bg-[#22C55E] text-[#052E16] hover:bg-[#4ADE80]'
            }`}
          >
            <Play className="w-3 h-3 fill-current" />
            <span className="hidden sm:inline">
              {standaloneBuildMode
                ? showBoard
                  ? isRunning
                    ? `${maxV}V ON`
                    : `Power ${maxV}V`
                  : isRunning
                    ? 'Sim ON'
                    : 'Run Sim'
                : isRunning
                  ? 'Running'
                  : 'Play'}
            </span>
          </button>

          {!standaloneBuildMode && (
            <>
              <button
                type="button"
                onClick={onStopReset}
                title="Stop simulation"
                aria-label="Stop simulation"
                className="inline-flex items-center justify-center w-6 h-6 rounded-[5px] bg-white/6 hover:bg-white/14 text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
              </button>

              <button
                type="button"
                onClick={onResetRestart}
                title="Reset & restart sketch"
                aria-label="Reset & restart sketch"
                className="inline-flex items-center justify-center w-6 h-6 rounded-[5px] bg-white/6 hover:bg-white/14 text-[#E2E8F0] hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {workbenchMode === 'autowire' && (
            <>
              <div className="w-px h-4 bg-white/15 mx-0.5" aria-hidden="true" />
              <button
                type="button"
                onClick={onToggleAllKit}
                title={showAllKit ? 'Show active Blockly components only' : 'Show full starter hardware kit'}
                className={`inline-flex items-center gap-1 px-2 h-6 rounded-[5px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  showAllKit
                    ? 'bg-[#0284C7]/35 text-[#7DD3FC] border border-[#38BDF8]/40'
                    : 'bg-white/6 text-[#E2E8F0] hover:bg-white/14 border border-white/10'
                }`}
              >
                <Layers className="w-3 h-3 text-[#38BDF8]" />
                <span>{showAllKit ? 'All Kit' : 'Full Kit'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onResetCamera}
            title="Isometric 3D workbench view"
            className="inline-flex items-center gap-1 px-2 h-6 rounded-[5px] bg-white/6 hover:bg-white/14 text-[11px] font-semibold text-[#E2E8F0] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-3 h-3 text-[#38BDF8]" />
            <span className="hidden md:inline">Iso</span>
          </button>
          {onCameraPreset && (
            <>
              <button
                type="button"
                onClick={() => onCameraPreset('top')}
                title="Top-down wiring angle"
                className="hidden xl:inline-flex items-center px-1.5 h-6 rounded-[5px] bg-white/6 hover:bg-white/14 text-[10.5px] font-semibold text-[#CBD5E1] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Top
              </button>
              <button
                type="button"
                onClick={() => onCameraPreset('closeup')}
                title="Close-up board & pin view"
                className="hidden xl:inline-flex items-center px-1.5 h-6 rounded-[5px] bg-white/6 hover:bg-white/14 text-[10.5px] font-semibold text-[#CBD5E1] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Close
              </button>
            </>
          )}
          </div>
        </div>

        {/* Contextual Sub-Banners Row (flows strictly BELOW the toolbar — zero overlap even if toolbar wraps) */}
        {(xrayMode ||
          (workbenchMode === 'robotics' && !roboticsDriveMode && !pendingWireStartSocketId) ||
          (workbenchMode === 'autowire' && (probeText || disconnectedCount > 0))) && (
          <div className="pointer-events-none flex flex-wrap items-center justify-between gap-2">
            {/* Auto-Wire Mode Wire Probe / Unplugged Banner */}
            {workbenchMode === 'autowire' && (probeText || disconnectedCount > 0) && (
              <div className="pointer-events-auto flex items-center gap-2.5 px-3 py-1 rounded-[7px] bg-[#0B1218]/95 border border-[#38BDF8]/50 text-[11px] font-mono text-[#E2E8F0] shadow-[0_8px_24px_rgba(2,6,23,0.5)]">
                {probeText ? (
                  <span>{probeText}</span>
                ) : (
                  <span className="text-[#FCA5A5]">
                    {disconnectedCount} open {disconnectedCount === 1 ? 'wire' : 'wires'}
                  </span>
                )}
                {disconnectedCount > 0 && (
                  <button
                    type="button"
                    onClick={onReconnectAllWires}
                    className="text-[#38BDF8] hover:text-white underline cursor-pointer whitespace-nowrap"
                  >
                    Replug All
                  </button>
                )}
              </div>
            )}

            {/* Robotics Arena Manual Wiring & Code-Driven Hint Strip */}
            {workbenchMode === 'robotics' && !roboticsDriveMode && !pendingWireStartSocketId && (
              <div className="pointer-events-none mx-auto px-3 py-1 rounded-[7px] bg-[#0B1218]/95 border border-[#0D9488]/60 text-[11px] font-medium text-[#CCFBF1] shadow-[0_8px_24px_rgba(2,6,23,0.5)] max-w-[92vw] truncate">
                Mount parts or pick <strong className="text-[#2DD4BF]">Preset Bots</strong>, wire pins with{' '}
                <strong className="text-white">Wire (W)</strong>, then click{' '}
                <strong className="text-[#4ADE80]">Drive Test</strong>
              </div>
            )}

            {/* X-Ray Live Electron Flow Color Legend */}
            {xrayMode && (
              <div className="pointer-events-none ml-auto flex flex-wrap items-center gap-3 px-3 py-1 rounded-[7px] bg-[#0B121D]/95 border border-[#38BDF8]/50 text-[10.5px] font-mono text-[#E2E8F0] shadow-md">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#FF3B30]" aria-hidden="true" />
                  <span>+5V / +3.3V Power</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#38BDF8]" aria-hidden="true" />
                  <span>0V Ground</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#FACC15]" aria-hidden="true" />
                  <span>PWM / Signal</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#64748B]" aria-hidden="true" />
                  <span>Idle</span>
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Blank Canvas Quick-Start Card (Build Mode when bench is completely empty) */}
      {workbenchMode === 'build' &&
        customParts.length === 0 &&
        studentWires.length === 0 && (
          <div className="pointer-events-auto absolute top-14 lg:top-16 left-1/2 -translate-x-1/2 z-10 w-[min(92vw,480px)] rounded-[10px] bg-[#0B1218] border border-white/12 shadow-[0_20px_48px_rgba(2,6,23,0.72)] overflow-hidden text-[#E2E8F0]">
            <div className="px-3.5 py-2 bg-[#0F1923] border-b border-white/10 flex items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-tight text-white font-['Outfit',sans-serif]">
                3D Electronics Workbench
              </span>
              <span className="text-[10.5px] text-[#7DD3FC] font-mono">
                Drop parts or quick-start below
              </span>
            </div>
            <div className="p-3 space-y-2.5 bg-[#0B1218]">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { label: '9V Battery', payload: { kind: 'battery9v' as const } },
                    { label: 'Light Bulb', payload: { kind: 'bulb' as const } },
                    { label: 'Breadboard', payload: { kind: 'breadboard' as const } },
                    { label: 'UNO R4 WiFi', payload: { kind: 'arduino' as const, boardId: 'uno-hc05' as const } },
                    { label: 'ESP32', payload: { kind: 'arduino' as const, boardId: 'esp32-ble' as const } },
                    { label: 'RPi Pico W', payload: { kind: 'arduino' as const, boardId: 'rpi-pico-w' as const } },
                    { label: 'Raspberry Pi 5', payload: { kind: 'arduino' as const, boardId: 'rpi-5' as const } },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => onQuickAddCustomPart(item.payload)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#111B26] hover:bg-[#172638] border border-white/12 hover:border-[#38BDF8]/65 text-[11px] font-semibold text-[#F1F5F9] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-[#38BDF8]" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              {autosaveAvailable && onLoadAutosave && (
                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                  <div className="min-w-0 text-[11px] text-[#94A3B8] truncate">
                    Previous autosave:{' '}
                    <span className="font-semibold text-white">
                      {autosaveName || 'Untitled Circuit'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onLoadAutosave}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Open Autosave</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

      {/* Active Wire Anchor Banner (works in BOTH Electronics Build Mode & Manual Robotics Wiring Mode) */}
      {(workbenchMode === 'build' || workbenchMode === 'robotics') && pendingWireStartSocketId && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3 py-1.5 rounded-[8px] bg-[#0B1218] border border-[#38BDF8] text-[11px] font-mono text-white shadow-[0_12px_28px_rgba(2,6,23,0.65)]">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: wireColor }}
            aria-hidden="true"
          />
          <span>
            Wiring from{' '}
            <strong className="text-[#7DD3FC]">
              {formatSocketShortLabel(pendingWireStartSocketId)}
            </strong>{' '}
            — click destination pin
          </span>
          <button
            type="button"
            onClick={onCancelPendingWire}
            className="text-[#94A3B8] hover:text-white underline cursor-pointer"
          >
            Esc
          </button>
        </div>
      )}

      {/* Build Mode Guided Challenges + Free Sandbox + Safety Diagnostics */}
      {workbenchMode === 'build' && (
        <LabGuideHud
          buildSubMode={buildSubMode}
          onBuildSubModeChange={onBuildSubModeChange}
          activeChallengeId={activeChallengeId}
          onSelectChallenge={onSelectChallenge}
          completedChallengeIds={completedChallengeIds}
          stepResults={stepResults}
          solveResult={solveResult}
          studentParts={customParts}
          studentWires={studentWires}
          onLoadChallengeBlocks={onLoadChallengeBlocks}
        />
      )}

      {/* Bottom-Left: Mode-Isolated Parts Tray / Auto-Wire Hardware Panel */}
      <PartsTray
        boardId={boardId}
        workbenchMode={workbenchMode}
        bbCols={bbCols}
        minBbCols={minBbCols}
        onBbColsChange={onBbColsChange}
        assemblyPlan={assemblyPlan}
        pressedButtons={pressedButtons}
        analogValues={analogValues}
        ultrasonicCm={ultrasonicCm}
        ambientLightPct={ambientLightPct}
        onAmbientLightChange={onAmbientLightChange}
        dhtTempC={dhtTempC}
        onDhtTempChange={onDhtTempChange}
        dhtHumidityPct={dhtHumidityPct}
        onDhtHumidityChange={onDhtHumidityChange}
        slideSwitchStates={slideSwitchStates}
        onToggleSlideSwitch={onToggleSlideSwitch}
        customParts={customParts}
        customLedLit={customLedLit}
        customPressedButtons={customPressedButtons}
        customPotValues={customPotValues}
        selectedPartId={selectedPartId}
        solveResult={solveResult}
        onSelectPart={onSelectPart}
        onFlipPartPolarity={onFlipPartPolarity}
        onRotateResistor={onRotateResistor}
        onUpdateStudentPart={onUpdateStudentPart}
        onQuickAddCustomPart={onQuickAddCustomPart}
        onRemoveCustomPart={onRemoveCustomPart}
        onClearCustomParts={onClearCustomParts}
        onToggleCustomLed={onToggleCustomLed}
        onCustomButtonChange={onCustomButtonChange}
        onCustomPotChange={onCustomPotChange}
        onButtonChange={onButtonChange}
        onPotChange={onPotChange}
        onUltrasonicDistanceChange={onUltrasonicDistanceChange}
        onDragPayloadChange={onDragPayloadChange}
        showBreadboard={showBreadboard}
        extraSensors={extraSensors}
        onExtraSensorsChange={onExtraSensorsChange}
      />

      {/* Bottom-Right Stack: Manual Pin Tester (Standalone Mode with Arduino) + Live Pin Scope */}
      <div
        className={`absolute bottom-3 right-3 flex flex-col items-end gap-2 lg:z-10 ${
          scopeOpen || pinTesterOpen ? 'z-20' : 'z-10'
        }`}
      >
        {standaloneBuildMode && showBoard && manualPinStates && onManualPinChange && (
          <div
            className={`rounded-[10px] bg-[#0B1218] border border-white/12 shadow-[0_14px_36px_rgba(2,6,23,0.6)] overflow-hidden lg:w-[236px] ${
              pinTesterOpen ? 'w-[236px]' : 'w-auto'
            }`}
          >
            <div className="flex items-center justify-between gap-2 px-2.5 py-2 lg:py-1.5 border-b border-white/10 bg-[#0F1923]">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#E2E8F0]">
                <Zap className="w-3.5 h-3.5 text-[#FBBF24]" />
                <span className="sm:hidden">Pins</span>
                <span className="hidden sm:inline">Manual Pin Tester</span>
              </div>
              <button
                type="button"
                onClick={() => setPinTesterOpen((v) => !v)}
                aria-label={pinTesterOpen ? 'Collapse Pin Tester' : 'Expand Pin Tester'}
                className="p-0.5 text-[#94A3B8] hover:text-white cursor-pointer"
              >
                {pinTesterOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            {pinTesterOpen && (
              <div className="p-2 space-y-1.5 max-h-[210px] overflow-y-auto">
                <div className="grid grid-cols-4 gap-1">
                  {MANUAL_TEST_PINS.map((pin) => {
                    const st = manualPinStates[pin] ?? { mode: 'digital', value: 0 };
                    const isHigh = st.value > 0;
                    return (
                      <button
                        key={pin}
                        type="button"
                        onClick={() =>
                          onManualPinChange(pin, {
                            mode: 'digital',
                            value: isHigh ? 0 : 1,
                          })
                        }
                        className={`px-1 py-1 rounded-[5px] font-mono text-[10px] font-bold border transition-colors cursor-pointer ${
                          isHigh
                            ? 'bg-[#22C55E] border-[#4ADE80] text-[#052E16]'
                            : 'bg-[#111B26] border-white/10 text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        D{pin}
                      </button>
                    );
                  })}
                </div>
                <div className="pt-1 border-t border-white/10 space-y-1">
                  <div className="font-mono text-[9.5px] text-[#94A3B8]">PWM Quick Dimmer (D9)</div>
                  <input
                    type="range"
                    min={0}
                    max={255}
                    value={
                      manualPinStates[9]?.mode === 'pwm'
                        ? manualPinStates[9].value
                        : manualPinStates[9]?.value
                          ? 255
                          : 0
                    }
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (PWM_CAPABLE_PINS.has(9)) {
                        onManualPinChange(9, { mode: 'pwm', value: val });
                      }
                    }}
                    aria-label="PWM dimmer for pin D9"
                    className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div
          className={`rounded-[10px] bg-[#0B1218] border border-white/12 shadow-[0_14px_36px_rgba(2,6,23,0.6)] overflow-hidden lg:w-[216px] ${
            scopeOpen ? 'w-[216px]' : 'w-auto'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5 px-2.5 py-2 lg:py-1.5 border-b border-white/10 bg-[#0F1923]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold text-[#E2E8F0]">Scope</span>
              <select
                aria-label="Scope pin channel"
                value={effectivePin}
                onChange={(e) => setSelectedPin(e.target.value)}
                className="bg-[#0B1218] border border-white/15 rounded-[4px] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#4ADE80] focus:outline-none cursor-pointer"
              >
                {channelList.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch.startsWith('A') ? ch : `D${ch}`}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono text-[10.5px] font-bold text-[#4ADE80] tabular-nums">
                {voltageText}
              </span>
              <button
                type="button"
                onClick={() => setScopeOpen((v) => !v)}
                aria-label={scopeOpen ? 'Collapse Scope' : 'Expand Scope'}
                className="p-0.5 text-[#94A3B8] hover:text-white cursor-pointer"
              >
                {scopeOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {scopeOpen && (
            <div className="p-2">
              <canvas
                ref={canvasRef}
                width={196}
                height={76}
                className="w-full h-[76px] rounded-[5px] block border border-white/10"
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
