import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Compass,
  HelpCircle,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { CIRCUIT_CHALLENGES, type CircuitChallenge } from './circuitChallenges';
import type {
  BuildSubMode,
  ElectricalNetSolveResult,
  StudentPart,
  StudentWire,
} from './studentCircuitTypes';

export interface LabGuideHudProps {
  buildSubMode: BuildSubMode;
  onBuildSubModeChange: (sub: BuildSubMode) => void;
  activeChallengeId: string;
  onSelectChallenge: (id: string) => void;
  completedChallengeIds: string[];
  stepResults: boolean[];
  solveResult: ElectricalNetSolveResult;
  studentParts: StudentPart[];
  studentWires: StudentWire[];
  onLoadChallengeBlocks: (challenge: CircuitChallenge) => void;
}

/**
 * Interactive Guided Challenges + Free Sandbox HUD & Real-Time Safety Diagnostics Strip
 * for Build Mode (solid dark-slate surfaces, zero backdrop-blur over WebGL, zero pulsing dots).
 */
export function LabGuideHud({
  buildSubMode,
  onBuildSubModeChange,
  activeChallengeId,
  onSelectChallenge,
  completedChallengeIds,
  stepResults,
  solveResult,
  studentParts,
  studentWires,
  onLoadChallengeBlocks,
}: LabGuideHudProps) {
  const [open, setOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [showHint, setShowHint] = useState(false);

  const challengeIndex = Math.max(
    0,
    CIRCUIT_CHALLENGES.findIndex((c) => c.id === activeChallengeId),
  );
  const challenge = CIRCUIT_CHALLENGES[challengeIndex] ?? CIRCUIT_CHALLENGES[0];
  const nextChallenge = CIRCUIT_CHALLENGES[challengeIndex + 1] ?? null;

  const completedStepsCount = stepResults.filter(Boolean).length;
  const allStepsDone = challenge.steps.length > 0 && completedStepsCount === challenge.steps.length;
  const currentStepIdx = stepResults.findIndex((done) => !done);
  const activeStep =
    currentStepIdx >= 0 ? challenge.steps[currentStepIdx] : challenge.steps[challenge.steps.length - 1];

  // Active safety / verification diagnostic (highest priority first)
  const topDiagnostic = solveResult.diagnostics[0] ?? null;
  const extraWarningsCount = Math.max(0, solveResult.diagnostics.length - 1);

  return (
    <>
      {/* Top-Center Real-Time Electrical Diagnostics & Safety Strip */}
      {topDiagnostic && (
        <div
          role="status"
          className={`pointer-events-auto absolute top-[96px] lg:top-[54px] left-1/2 -translate-x-1/2 z-20 w-[calc(100vw-24px)] sm:w-auto sm:max-w-[440px] lg:max-w-[min(520px,calc(100vw-340px))] px-3 py-1.5 rounded-[7px] border shadow-md flex items-center gap-2 text-[11px] ${
            topDiagnostic.severity === 'error'
              ? 'bg-[#2A1015] border-[#EF4444] text-[#FEE2E2]'
              : topDiagnostic.severity === 'warning'
                ? 'bg-[#261D0B] border-[#F59E0B] text-[#FEF3C7]'
                : 'bg-[#0D231B] border-[#22C55E] text-[#DCFCE7]'
          }`}
        >
          {topDiagnostic.severity === 'error' ? (
            <ShieldAlert className="w-4 h-4 text-[#F87171] shrink-0" />
          ) : topDiagnostic.severity === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
          )}
          <div className="min-w-0 leading-snug">
            <span className="font-semibold">{topDiagnostic.title}</span>
            <span className="text-white/75"> — {topDiagnostic.detail}</span>
            {extraWarningsCount > 0 && (
              <span className="ml-1.5 font-mono text-[10px] text-white/60">
                (+{extraWarningsCount} more)
              </span>
            )}
          </div>
        </div>
      )}

      {/* Top-Left Collapsible Lab Guide (Guided Challenges vs. Free Sandbox) */}
      <div
        className={`pointer-events-auto absolute top-[48px] lg:top-[50px] left-2.5 lg:left-3 rounded-[8px] bg-[#0F172A] border border-[#243447] shadow-md overflow-hidden lg:z-10 lg:w-[308px] lg:max-w-[calc(100vw-240px)] ${
          open ? 'z-30 w-[calc(100vw-20px)] sm:w-[320px]' : 'z-10 w-auto'
        }`}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-[#243447] bg-[#131C28]">
          <div className="flex items-center gap-1 bg-[#0B121D] p-0.5 rounded-[5px] border border-[#1E293B]">
            <button
              type="button"
              onClick={() => {
                onBuildSubModeChange('challenges');
                setOpen(true);
              }}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] text-[10.5px] font-semibold transition-colors cursor-pointer ${
                buildSubMode === 'challenges'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <BookOpen className="w-3 h-3" />
              <span>Challenges</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onBuildSubModeChange('sandbox');
                setOpen(true);
              }}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] text-[10.5px] font-semibold transition-colors cursor-pointer ${
                buildSubMode === 'sandbox'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Compass className="w-3 h-3" />
              <span>Sandbox</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {buildSubMode === 'challenges' && (
              <span className="font-mono text-[10px] text-[#38BDF8] tabular-nums">
                {completedChallengeIds.length}/{CIRCUIT_CHALLENGES.length}
              </span>
            )}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-label={open ? 'Collapse Lab Guide' : 'Expand Lab Guide'}
              className="p-0.5 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {open && buildSubMode === 'challenges' && (
          <div className="p-2.5 space-y-2 text-[11px] text-[#CBD5E1] max-h-[38vh] overflow-y-auto">
            {/* Challenge 1..7 Selector Row (Uno, Nano, ESP32) */}
            <div className="grid grid-cols-7 gap-1">
              {CIRCUIT_CHALLENGES.map((c) => {
                const isActive = c.id === challenge.id;
                const isDone = completedChallengeIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelectChallenge(c.id);
                      setShowHint(false);
                    }}
                    title={`Challenge ${c.number}: ${c.title}`}
                    className={`h-6 rounded-[4px] font-mono text-[10.5px] font-bold flex items-center justify-center gap-0.5 border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#0284C7] border-[#38BDF8] text-white'
                        : isDone
                          ? 'bg-[#0D231B] border-[#22C55E]/60 text-[#4ADE80] hover:bg-[#143629]'
                          : 'bg-[#16202E] border-[#243447] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {isDone && <Check className="w-2.5 h-2.5" />}
                    <span>{c.number}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Challenge Title & Matching Blocks Loader */}
            <div className="flex items-start justify-between gap-2 pt-0.5">
              <div className="min-w-0">
                <div className="text-[12px] font-bold text-white leading-tight">
                  {challenge.number}. {challenge.title}
                </div>
                <div className="font-mono text-[10px] text-[#94A3B8] mt-0.5">
                  {challenge.difficulty}
                  {challenge.boardId && (
                    <>
                      {' · '}
                      <span className="text-[#38BDF8]">
                        {challenge.boardId === 'nano'
                          ? 'Arduino UNO R4 Minima'
                          : challenge.boardId === 'esp32-ble'
                            ? 'ESP32'
                            : 'Arduino UNO R4 WiFi'}
                      </span>
                    </>
                  )}
                  {' · '}Step {Math.min(completedStepsCount + 1, challenge.steps.length)}/
                  {challenge.steps.length}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onLoadChallengeBlocks(challenge)}
                title={`Load matching Blockly sketch: ${challenge.starterTitle}`}
                className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-[5px] bg-[#162333] hover:bg-[#1E3247] border border-[#38BDF8]/40 text-[10px] font-semibold text-[#7DD3FC] cursor-pointer transition-colors"
              >
                <Code2 className="w-3 h-3" />
                <span>Load Blocks</span>
              </button>
            </div>

            {/* Step-by-Step Verification Checklist */}
            <div className="space-y-1.5">
              {challenge.steps.map((step, idx) => {
                const done = Boolean(stepResults[idx]);
                const isCurrent = !allStepsDone && idx === currentStepIdx;
                return (
                  <div
                    key={step.id}
                    className={`px-2 py-1.5 rounded-[5px] border text-[10.5px] leading-snug ${
                      done
                        ? 'bg-[#0D231B] border-[#22C55E]/40 text-[#BBF7D0]'
                        : isCurrent
                          ? 'bg-[#132234] border-[#38BDF8]/65 text-white'
                          : 'bg-[#131C28] border-[#1E293B] text-[#94A3B8]'
                    }`}
                  >
                    <div className="flex items-start gap-1.5">
                      <span
                        className={`mt-0.5 w-3.5 h-3.5 rounded-[3px] flex items-center justify-center shrink-0 font-mono text-[9.5px] font-bold ${
                          done
                            ? 'bg-[#22C55E] text-[#052E16]'
                            : isCurrent
                              ? 'bg-[#38BDF8] text-[#082F49]'
                              : 'bg-[#1E293B] text-[#64748B]'
                        }`}
                      >
                        {done ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold">{step.title}</div>
                        {(isCurrent || !done) && (
                          <div className="text-[10px] text-[#94A3B8] mt-0.5">{step.instruction}</div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Actionable Hint Toggle or Completion Banner */}
            {allStepsDone ? (
              <div className="p-2 rounded-[6px] bg-[#0D231B] border border-[#22C55E] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[#4ADE80] font-semibold text-[11px]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Challenge Complete!</span>
                </div>
                {nextChallenge && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectChallenge(nextChallenge.id);
                      setShowHint(false);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] bg-[#22C55E] hover:bg-[#4ADE80] text-[#052E16] font-bold text-[10.5px] cursor-pointer"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ) : (
              activeStep && (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setShowHint((h) => !h)}
                    className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#7DD3FC] hover:text-white cursor-pointer"
                  >
                    <HelpCircle className="w-3 h-3" />
                    <span>{showHint ? 'Hide Wiring Hint' : 'Show Wiring Hint'}</span>
                  </button>
                  {showHint && (
                    <div className="px-2 py-1.5 rounded-[5px] bg-[#131F2E] border border-[#2C425C] text-[10px] text-[#CBD5E1] leading-relaxed">
                      {activeStep.hint}
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        )}

        {open && buildSubMode === 'sandbox' && (
          <div className="p-2.5 space-y-2 text-[11px] text-[#CBD5E1] max-h-[34vh] overflow-y-auto">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#94A3B8]">
              <span className="inline-flex items-center gap-1 text-white font-semibold">
                <Wrench className="w-3 h-3 text-[#38BDF8]" />
                Free Circuit Sandbox
              </span>
              <span className="tabular-nums">
                {studentParts.length} parts · {studentWires.length} wires
              </span>
            </div>

            <div className="text-[10px] text-[#94A3B8] leading-relaxed">
              Drag components from the Parts Tray, press{' '}
              <span className="font-mono text-[#7DD3FC]">W</span> to draw jumper wires between Uno
              pins &amp; breadboard holes, and press <span className="font-mono text-[#7DD3FC]">V</span>{' '}
              to interact with buttons &amp; dials.
            </div>

            {/* Live Electrical Net Summary */}
            <div className="pt-1.5 border-t border-[#1E293B] space-y-1 font-mono text-[10px]">
              <div className="flex items-center justify-between">
                <span className="text-[#94A3B8]">+5V Breadboard Rail</span>
                <span className={solveResult.has5vRail ? 'text-[#4ADE80]' : 'text-[#64748B]'}>
                  {solveResult.has5vRail ? 'POWERED (5.0V)' : 'Unconnected'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#94A3B8]">GND Breadboard Rail</span>
                <span className={solveResult.hasGndRail ? 'text-[#4ADE80]' : 'text-[#64748B]'}>
                  {solveResult.hasGndRail ? 'GROUNDED (0V)' : 'Unconnected'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
