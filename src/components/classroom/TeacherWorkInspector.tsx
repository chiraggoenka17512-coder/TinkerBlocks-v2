import { useEffect, useMemo, useRef, useState } from 'react';
import * as Blockly from 'blockly';
import {
  ArrowLeft,
  Award,
  Box,
  Check,
  Code2,
  Copy,
  Cpu,
  MessageSquare,
  Play,
  Save,
  Sparkles,
} from 'lucide-react';
import { parseWorkspaceToAst } from '../../arduino/ast';
import { registerArduinoBlocks } from '../../arduino/blocks';
import { generateArduinoCpp } from '../../arduino/cppGenerator';
import { BOARD_PROFILES, type ProgramAst, type SavedProject } from '../../arduino/types';
import { saveTeacherFeedback } from '../../classroom/classroomService';
import { GRADE_OPTIONS, type StudentProfile } from '../../classroom/classroomTypes';
import { VirtualCircuit } from '../VirtualCircuit';
import type { SavedCircuit } from '../workbench3d/studentCircuitTypes';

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

export type InspectedWorkItem =
  | { kind: 'project'; project: SavedProject }
  | { kind: 'circuit'; circuit: SavedCircuit };

interface TeacherWorkInspectorProps {
  student: StudentProfile;
  item: InspectedWorkItem;
  teacherEmail: string;
  onClose: () => void;
  onFeedbackSaved: (update: {
    itemKind: 'project' | 'circuit';
    itemId: string;
    teacherGrade: string;
    teacherRemark: string;
    reviewedBy: string;
    reviewedAt: number;
  }) => void;
}

function formatDateTime(ms?: number): string {
  if (!ms) return 'Not saved';
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TeacherWorkInspector({
  student,
  item,
  teacherEmail,
  onClose,
  onFeedbackSaved,
}: TeacherWorkInspectorProps) {
  const isProject = item.kind === 'project';
  const itemId = isProject ? item.project.id : item.circuit.id;
  const itemTitle = isProject ? item.project.name : item.circuit.name;
  const boardId = isProject ? item.project.boardId : item.circuit.boardId;
  const boardProfile = BOARD_PROFILES[boardId] ?? BOARD_PROFILES['uno-hc05'];

  const existingGrade = isProject ? item.project.teacherGrade ?? '' : item.circuit.teacherGrade ?? '';
  const existingRemark = isProject
    ? item.project.teacherRemark ?? ''
    : item.circuit.teacherRemark ?? '';
  const existingReviewedBy = isProject ? item.project.reviewedBy : item.circuit.reviewedBy;
  const existingReviewedAt = isProject ? item.project.reviewedAt : item.circuit.reviewedAt;

  const [stageTab, setStageTab] = useState<'blocks' | 'cpp' | 'sim'>('blocks');
  const [mobileGradingOpen, setMobileGradingOpen] = useState(false);
  const [grade, setGrade] = useState(existingGrade);
  const [remark, setRemark] = useState(existingRemark);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);
  const [copiedCpp, setCopiedCpp] = useState(false);

  const blocklyContainerRef = useRef<HTMLDivElement | null>(null);
  const [parsedAst, setParsedAst] = useState<ProgramAst>(EMPTY_AST);
  const [generatedCpp, setGeneratedCpp] = useState('');
  const [blockCount, setBlockCount] = useState(0);
  const [parseError, setParseError] = useState<string | null>(null);

  // Parse headless AST & C++ immediately for project items so C++ and Simulator tabs are always ready
  useEffect(() => {
    if (!isProject) return;
    registerArduinoBlocks();
    let headless: Blockly.Workspace | null = null;
    try {
      headless = new Blockly.Workspace();
      const wsState = item.project.workspaceState;
      if (wsState && typeof wsState === 'object' && Object.keys(wsState).length > 0) {
        Blockly.serialization.workspaces.load(wsState, headless);
      }
      const ast = parseWorkspaceToAst(headless);
      setParsedAst(ast);
      setGeneratedCpp(generateArduinoCpp(ast));
      setBlockCount(headless.getAllBlocks(false).length);
      setParseError(null);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to parse Blockly workspace.');
      setParsedAst(EMPTY_AST);
      setGeneratedCpp('// Could not generate C++ from this saved workspace.');
    } finally {
      if (headless) {
        headless.dispose();
      }
    }
  }, [isProject, item]);

  // Mount interactive read-only Blockly canvas whenever Blocks tab is active
  useEffect(() => {
    if (!isProject || stageTab !== 'blocks') return;
    const container = blocklyContainerRef.current;
    if (!container) return;

    registerArduinoBlocks();
    container.innerHTML = '';

    const ws = Blockly.inject(container, {
      readOnly: true,
      renderer: 'zelos',
      scrollbars: true,
      move: {
        scrollbars: true,
        drag: true,
        wheel: true,
      },
      zoom: {
        controls: true,
        wheel: true,
        startScale: 0.9,
        maxScale: 1.8,
        minScale: 0.4,
      },
      grid: {
        spacing: 24,
        length: 2,
        colour: '#E2E8F0',
        snap: false,
      },
    });

    try {
      const wsState = item.project.workspaceState;
      if (wsState && typeof wsState === 'object' && Object.keys(wsState).length > 0) {
        Blockly.serialization.workspaces.load(wsState, ws);
        ws.scrollCenter();
      }
    } catch {
      // Handled by parseError state above
    }

    const resizeObserver = new ResizeObserver(() => {
      Blockly.svgResize(ws);
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      ws.dispose();
    };
  }, [isProject, item, stageTab]);

  const controlledCircuit = useMemo(() => {
    if (isProject) return undefined;
    return {
      parts: item.circuit.parts,
      wires: item.circuit.wires,
      bbCols: item.circuit.bbCols,
    };
  }, [isProject, item]);

  const handleSaveFeedback = async () => {
    setSaveError(null);
    setSavedBanner(false);
    setSaving(true);
    try {
      await saveTeacherFeedback({
        studentUid: student.uid,
        itemKind: item.kind,
        itemId,
        teacherGrade: grade,
        teacherRemark: remark,
        teacherEmail,
      });
      onFeedbackSaved({
        itemKind: item.kind,
        itemId,
        teacherGrade: grade.trim().slice(0, 24),
        teacherRemark: remark.trim().slice(0, 500),
        reviewedBy: teacherEmail.trim().toLowerCase(),
        reviewedAt: Date.now(),
      });
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save teacher feedback.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyCpp = async () => {
    try {
      await navigator.clipboard.writeText(generatedCpp);
      setCopiedCpp(true);
      window.setTimeout(() => setCopiedCpp(false), 1800);
    } catch {
      // Clipboard unavailable in iframe without focus
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Inspection Header */}
      <header className="shrink-0 border-b border-[#E2E8F0] bg-white px-3 sm:px-6 py-2.5 lg:py-0 lg:h-14 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-4">
        <div className="flex items-center justify-between lg:justify-start gap-2.5 lg:gap-3 min-w-0">
          <div className="flex items-center gap-2.5 lg:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-[#334155] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="sm:hidden">Back</span>
              <span className="hidden sm:inline">Back to Portfolio</span>
            </button>

            <div className="h-5 w-px bg-[#E2E8F0] hidden sm:block shrink-0" />

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-[#0F172A] truncate">
                {isProject ? (
                  <Code2 className="h-4 w-4 text-[#005A64] shrink-0" />
                ) : (
                  <Box className="h-4 w-4 text-[#005A64] shrink-0" />
                )}
                <span className="truncate font-['Outfit',sans-serif]">{itemTitle}</span>
                <span className="hidden md:inline-flex items-center rounded-md bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#475569] shrink-0">
                  Read-Only Inspection
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[#64748B] truncate">
                {student.displayName} · Class {student.className} {student.section} · Roll{' '}
                <span className="font-mono tabular-nums">{student.rollNumber}</span> ·{' '}
                {boardProfile.shortLabel}
              </p>
            </div>
          </div>

          {/* Mobile/Tablet Grading Drawer Toggle (< lg) */}
          <button
            type="button"
            onClick={() => setMobileGradingOpen((v) => !v)}
            className={`lg:hidden inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              mobileGradingOpen
                ? 'border-[#005A64] bg-[#005A64] text-white'
                : 'border-[#005A64]/40 bg-[#E6F4F5] text-[#005A64]'
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            <span>{mobileGradingOpen ? 'View Work' : grade ? `Grade: ${grade}` : 'Grade'}</span>
          </button>
        </div>

        {/* Project inspection view switcher */}
        {isProject ? (
          <div className="grid grid-cols-3 lg:flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setStageTab('blocks');
                setMobileGradingOpen(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 lg:px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                stageTab === 'blocks' && !mobileGradingOpen
                  ? 'bg-white text-[#005A64] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Blocks ({blockCount})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStageTab('cpp');
                setMobileGradingOpen(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 lg:px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                stageTab === 'cpp' && !mobileGradingOpen
                  ? 'bg-white text-[#005A64] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span className="sm:hidden">C++</span>
              <span className="hidden sm:inline">Arduino C++</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStageTab('sim');
                setMobileGradingOpen(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 lg:px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                stageTab === 'sim' && !mobileGradingOpen
                  ? 'bg-white text-[#005A64] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              <span className="sm:hidden">3D Sim</span>
              <span className="hidden sm:inline">Run in 3D Simulator</span>
            </button>
          </div>
        ) : (
          <div className="hidden sm:flex items-center gap-3 text-xs text-[#475569] font-mono tabular-nums shrink-0">
            <span>{item.circuit.parts.length} parts</span>
            <span>·</span>
            <span>{item.circuit.wires.length} jumper wires</span>
            <span>·</span>
            <span>{item.circuit.bbCols}-col breadboard</span>
          </div>
        )}
      </header>

      {/* Split Workspace: Stage (left) + Teacher Grading Dock (right on lg+, toggled pane on < lg) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Main Inspection Stage */}
        <div
          className={`flex-1 min-h-0 flex-col bg-[#F8FAFC] relative overflow-hidden ${
            mobileGradingOpen ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {isProject ? (
            <>
              {stageTab === 'blocks' && (
                <div className="flex-1 relative min-h-0 bg-white">
                  {parseError && (
                    <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                      {parseError}
                    </div>
                  )}
                  <div ref={blocklyContainerRef} className="absolute inset-0 w-full h-full" />
                  {blockCount === 0 && !parseError && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-4 text-center">
                        <p className="text-sm font-medium text-[#334155]">
                          This sketch has no blocks yet.
                        </p>
                        <p className="mt-1 text-xs text-[#64748B]">
                          The student saved an empty workspace.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {stageTab === 'cpp' && (
                <div className="flex-1 min-h-0 flex flex-col p-4 sm:p-6 overflow-hidden">
                  <div className="flex-1 min-h-0 rounded-xl border border-[#E2E8F0] bg-[#0F172A] text-[#E2E8F0] flex flex-col overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-[#1E293B] flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-mono text-[#94A3B8]">
                        <Cpu className="h-3.5 w-3.5 text-[#38BDF8]" />
                        <span>{itemTitle.replace(/\s+/g, '_')}.ino</span>
                        <span>·</span>
                        <span>{boardProfile.label}</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyCpp}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#334155] bg-[#1E293B] px-2.5 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#334155] transition-colors cursor-pointer"
                      >
                        {copiedCpp ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy C++
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="flex-1 overflow-auto p-4 text-xs sm:text-sm font-mono leading-relaxed text-[#E2E8F0]">
                      <code>{generatedCpp}</code>
                    </pre>
                  </div>
                </div>
              )}

              {stageTab === 'sim' && (
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  <VirtualCircuit
                    ast={parsedAst}
                    boardId={boardId}
                    initialWorkbenchMode="autowire"
                    disableAutosave
                    onSerialLog={() => {}}
                  />
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <VirtualCircuit
                ast={EMPTY_AST}
                boardId={boardId}
                standaloneBuildMode
                disableAutosave
                controlledCircuit={controlledCircuit}
                onSerialLog={() => {}}
              />
            </div>
          )}
        </div>

        {/* Right Docked Teacher Remarks & Grade Panel (Always docked on lg+, toggled on < lg) */}
        <aside
          className={`w-full lg:w-[350px] shrink-0 flex-1 lg:flex-none border-t lg:border-t-0 lg:border-l border-[#E2E8F0] bg-white flex-col overflow-y-auto ${
            mobileGradingOpen ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="p-5 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] font-['Outfit',sans-serif]">
              <Award className="h-4 w-4 text-[#005A64]" />
              Teacher Grade &amp; Remarks
            </div>
            <p className="mt-1 text-xs text-[#64748B]">
              Visible to {student.displayName} directly inside their Personal Space.
            </p>
          </div>

          <div className="p-5 space-y-5 flex-1">
            {/* Quick Grade Selector */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#475569] mb-2">
                Quick Grade
              </label>
              <div className="grid grid-cols-3 gap-2">
                {GRADE_OPTIONS.map((option) => {
                  const selected = grade.trim() === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setGrade(option)}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'border-[#005A64] bg-[#005A64] text-white'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#94A3B8] hover:bg-white'
                      }`}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Grade / Score */}
            <div>
              <label
                htmlFor="teacher-custom-grade"
                className="block text-xs font-semibold uppercase tracking-wider text-[#475569] mb-1.5"
              >
                Or Custom Grade / Score
              </label>
              <input
                id="teacher-custom-grade"
                type="text"
                maxLength={24}
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                placeholder="e.g. A+, 18/20, Excellent"
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#005A64] focus:outline-none focus:ring-2 focus:ring-[#005A64]/15"
              />
            </div>

            {/* Remarks Textarea */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="teacher-remark-input"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#475569]"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#64748B]" />
                  Teacher Remarks
                </label>
                <span className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
                  {remark.length}/500
                </span>
              </div>
              <textarea
                id="teacher-remark-input"
                rows={5}
                maxLength={500}
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Share what worked well, pin-wiring fixes, or next challenge ideas..."
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#005A64] focus:outline-none focus:ring-2 focus:ring-[#005A64]/15 resize-none"
              />
            </div>

            {saveError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                {saveError}
              </div>
            )}

            {savedBanner && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                Feedback saved to student&apos;s workspace.
              </div>
            )}

            <button
              type="button"
              onClick={handleSaveFeedback}
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#005A64] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#004750] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving Feedback...' : 'Save Grade & Remarks'}
            </button>

            {/* Submission Metadata */}
            <div className="pt-4 border-t border-[#E2E8F0] space-y-2 text-xs text-[#64748B]">
              <div className="flex items-center justify-between gap-2">
                <span>Student Login ID</span>
                <span className="font-mono font-medium text-[#0F172A]">
                  {student.studentLoginId}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Last Updated</span>
                <span className="font-mono tabular-nums text-[#334155]">
                  {formatDateTime(isProject ? item.project.updatedAt : item.circuit.updatedAt)}
                </span>
              </div>
              {existingReviewedAt && (
                <div className="flex items-center justify-between gap-2">
                  <span>Last Reviewed</span>
                  <span className="font-mono tabular-nums text-[#334155]">
                    {formatDateTime(existingReviewedAt)}
                  </span>
                </div>
              )}
              {existingReviewedBy && (
                <div className="flex items-center justify-between gap-2">
                  <span>Reviewed By</span>
                  <span className="truncate text-[#334155]">{existingReviewedBy}</span>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
