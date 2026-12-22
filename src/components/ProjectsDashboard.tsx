import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Award,
  Box,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Code2,
  Copy,
  Cpu,
  Download,
  FolderOpen,
  HardDrive,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { BOARD_PROFILES, type SavedProject } from '../arduino/types';
import {
  inferTemplateClassFromStudentClass,
  STARTER_PROJECTS,
  TEMPLATE_CLASSES,
  type TemplateClassId,
} from '../arduino/starterProjects';
import type { ActivityEvent, StudentProfile } from '../classroom/classroomTypes';
import { exportCircuitToJsonFile } from '../utils/circuitStorage';
import { CIRCUIT_CHALLENGES } from './workbench3d/circuitChallenges';
import type { SavedCircuit } from './workbench3d/studentCircuitTypes';

interface ProjectsDashboardProps {
  user: User;
  studentProfile?: StudentProfile | null;
  isTeacher?: boolean;
  onOpenTeacherDashboard?: () => void;
  activityEvents?: ActivityEvent[];
  completedChallengeIds?: string[];
  projects: SavedProject[];
  circuits: SavedCircuit[];
  loading: boolean;
  onSignOut: () => Promise<void>;
  onNewProject: (starterId?: string) => void;
  onOpenProject: (project: SavedProject) => void;
  onRenameProject: (projectId: string, newName: string) => Promise<void>;
  onDuplicateProject: (project: SavedProject) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onBulkDeleteProjects: (projectIds: string[]) => Promise<void>;
  onOpenCircuitLab: (circuit?: SavedCircuit) => void;
  onOpenCircuitInCoder: (circuit: SavedCircuit) => void;
  onRenameCircuit: (circuit: SavedCircuit, newName: string) => Promise<void>;
  onDeleteCircuit: (circuit: SavedCircuit) => Promise<void>;
}

export function ProjectsDashboard({
  user,
  studentProfile = null,
  isTeacher = false,
  onOpenTeacherDashboard,
  activityEvents = [],
  completedChallengeIds = [],
  projects,
  circuits,
  loading,
  onSignOut,
  onNewProject,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onBulkDeleteProjects,
  onOpenCircuitLab,
  onOpenCircuitInCoder,
  onRenameCircuit,
  onDeleteCircuit,
}: ProjectsDashboardProps) {
  const [activeTab, setActiveTab] = useState<'projects' | 'circuits' | 'progress'>('projects');
  const studentDefaultTemplateClass = useMemo(
    () => inferTemplateClassFromStudentClass(studentProfile?.className),
    [studentProfile?.className],
  );
  const [templateClassFilter, setTemplateClassFilter] = useState<TemplateClassId | 'all'>(
    () => inferTemplateClassFromStudentClass(studentProfile?.className) ?? 'class-5',
  );
  const [copiedLoginId, setCopiedLoginId] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'project' | 'circuit';
    mode: 'single' | 'bulk';
    ids: string[];
    circuit?: SavedCircuit;
    label: string;
  } | null>(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (BOARD_PROFILES[p.boardId]?.label ?? p.boardId).toLowerCase().includes(q),
    );
  }, [projects, searchQuery]);

  const filteredCircuits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return circuits;
    return circuits.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (BOARD_PROFILES[c.boardId]?.label ?? c.boardId).toLowerCase().includes(q),
    );
  }, [circuits, searchQuery]);

  const visibleIds = useMemo(() => filteredProjects.map((p) => p.id), [filteredProjects]);
  const selectedVisibleCount = visibleIds.filter((id) => selectedIds.has(id)).length;
  const allVisibleSelected =
    visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of visibleIds) next.delete(id);
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of visibleIds) next.add(id);
        return next;
      });
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startRename = (id: string, currentName: string) => {
    setRenamingId(id);
    setRenameDraft(currentName);
  };

  const submitProjectRename = async (projectId: string) => {
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingId(null);
      return;
    }
    setBusyId(projectId);
    try {
      await onRenameProject(projectId, clean);
      setRenamingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const submitCircuitRename = async (ckt: SavedCircuit) => {
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingId(null);
      return;
    }
    setBusyId(ckt.id);
    try {
      await onRenameCircuit(ckt, clean);
      setRenamingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const { kind, mode, ids, circuit } = confirmDelete;
    setConfirmDelete(null);

    if (kind === 'circuit' && circuit) {
      setBusyId(circuit.id);
      try {
        await onDeleteCircuit(circuit);
      } finally {
        setBusyId(null);
      }
      return;
    }

    if (mode === 'single' && ids[0]) {
      setBusyId(ids[0]);
      try {
        await onDeleteProject(ids[0]);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(ids[0]);
          return next;
        });
      } finally {
        setBusyId(null);
      }
    } else if (mode === 'bulk') {
      setBusyId('__bulk__');
      try {
        await onBulkDeleteProjects(ids);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const id of ids) next.delete(id);
          return next;
        });
      } finally {
        setBusyId(null);
      }
    }
  };

  const selectedArray = Array.from(selectedIds);

  const effectiveCompletedIds = useMemo(() => {
    const merged = new Set<string>(completedChallengeIds);
    if (studentProfile?.completedChallengeIds) {
      for (const id of studentProfile.completedChallengeIds) merged.add(id);
    }
    return merged;
  }, [completedChallengeIds, studentProfile]);

  const reviewedCount = useMemo(() => {
    const projReviewed = projects.filter((p) => Boolean(p.teacherGrade || p.teacherRemark)).length;
    const cktReviewed = circuits.filter((c) => Boolean(c.teacherGrade || c.teacherRemark)).length;
    return projReviewed + cktReviewed;
  }, [projects, circuits]);

  const handleCopyStudentId = async () => {
    if (!studentProfile?.studentLoginId) return;
    try {
      await navigator.clipboard.writeText(studentProfile.studentLoginId);
      setCopiedLoginId(true);
      window.setTimeout(() => setCopiedLoginId(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const displayName = studentProfile?.displayName || user.displayName || 'Student Maker';

  return (
    <div className="min-h-[100dvh] lg:min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-[#005A64] flex items-center justify-center text-white">
              <Cpu className="w-4 h-4" />
            </div>
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              TinkerBlocks
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isTeacher && onOpenTeacherDashboard && (
              <button
                type="button"
                onClick={onOpenTeacherDashboard}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg bg-[#005A64] hover:bg-[#004A52] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="sm:hidden">Teacher</span>
                <span className="hidden sm:inline">Teacher Console</span>
              </button>
            )}

            <div className="hidden sm:flex items-center gap-2 text-right">
              <div>
                <div className="text-xs font-semibold text-[#0F172A] leading-tight">
                  {displayName}
                </div>
                <div className="text-[11px] font-mono text-[#64748B] leading-tight">
                  {studentProfile
                    ? `${studentProfile.className} ${studentProfile.section} · Roll ${studentProfile.rollNumber} · ID ${studentProfile.studentLoginId}`
                    : user.email || 'Private Cloud Space'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:text-[#0F172A] transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
        {/* Dashboard Action Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
              {studentProfile ? `${displayName}'s Space` : 'My Electronics Workshop'}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#475569]">
              {studentProfile ? (
                <>
                  <span>
                    Class {studentProfile.className} · Section {studentProfile.section}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Roll {studentProfile.rollNumber}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#005A64] font-semibold">
                    Login ID: {studentProfile.studentLoginId}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyStudentId()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#005A64] underline cursor-pointer"
                  >
                    {copiedLoginId ? 'Copied' : 'Copy ID'}
                  </button>
                </>
              ) : (
                <span>
                  Private cloud workspace · automatically synced to your account
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => onOpenCircuitLab()}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-lg bg-[#005A64] hover:bg-[#004A52] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Box className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">3D Circuit Lab</span>
              <span className="hidden sm:inline">Open 3D Circuit Builder</span>
            </button>

            <button
              type="button"
              onClick={() => onNewProject()}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">New Project</span>
              <span className="hidden sm:inline">New Coding Project</span>
            </button>
          </div>
        </div>

        {/* Clean Single-Elevation Progress Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E8F0] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]">
          <div className="p-3.5 sm:p-4">
            <div className="text-xs font-medium text-[#64748B]">Saved Sketches</div>
            <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">
              {projects.length}
            </div>
          </div>
          <div className="p-3.5 sm:p-4 border-l border-[#E2E8F0] lg:border-l-0">
            <div className="text-xs font-medium text-[#64748B]">3D UNO R4 Circuits</div>
            <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">
              {circuits.length}
            </div>
          </div>
          <div className="p-3.5 sm:p-4">
            <div className="text-xs font-medium text-[#64748B]">Lab Challenges</div>
            <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-[#005A64] tabular-nums">
              {effectiveCompletedIds.size} / {CIRCUIT_CHALLENGES.length}
            </div>
          </div>
          <div className="p-3.5 sm:p-4 border-l border-[#E2E8F0] lg:border-l-0">
            <div className="text-xs font-medium text-[#64748B]">Teacher Reviews</div>
            <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-[#16A34A] tabular-nums">
              {reviewedCount}
            </div>
          </div>
        </div>

        {/* Clean Three-Tab Switcher: Coding Projects | Saved Circuits | Activity & Lab Progress */}
        <div className="flex items-center gap-1 sm:gap-2 border-b border-[#E2E8F0] overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setActiveTab('projects');
              setRenamingId(null);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'projects'
                ? 'border-[#005A64] text-[#005A64]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Code2 className="w-4 h-4" />
            <span>Coding Projects</span>
            <span className="font-mono text-xs tabular-nums opacity-75">({projects.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('circuits');
              setRenamingId(null);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'circuits'
                ? 'border-[#005A64] text-[#005A64]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Box className="w-4 h-4" />
            <span>Saved 3D Circuits</span>
            <span className="font-mono text-xs tabular-nums opacity-75">({circuits.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('progress');
              setRenamingId(null);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'progress'
                ? 'border-[#005A64] text-[#005A64]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>Activity &amp; Lab Progress</span>
            <span className="font-mono text-xs tabular-nums opacity-75">
              ({effectiveCompletedIds.size}/{CIRCUIT_CHALLENGES.length})
            </span>
          </button>
        </div>

        {/* Search & Bulk File Management Bar */}
        {activeTab !== 'progress' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-4 flex-1 min-w-0">
            {activeTab === 'projects' && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E293B] cursor-pointer select-none shrink-0">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  disabled={filteredProjects.length === 0}
                  className="w-4 h-4 rounded border-[#CBD5E1] accent-[#0284C7] cursor-pointer"
                />
                <span>Select All</span>
              </label>
            )}

            <div className="relative flex-1 max-w-md min-w-0">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === 'projects' ? 'Search coding projects...' : 'Search saved 3D circuits...'
                }
                aria-label="Search workspace"
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#FAF8F4] border border-[#E2DDD3] text-xs sm:text-sm font-medium text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#0284C7] focus:bg-white transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {activeTab === 'projects' && selectedArray.length > 0 && (
            <button
              type="button"
              disabled={busyId === '__bulk__'}
              onClick={() =>
                setConfirmDelete({
                  kind: 'project',
                  mode: 'bulk',
                  ids: selectedArray,
                  label: `${selectedArray.length} selected project${
                    selectedArray.length === 1 ? '' : 's'
                  }`,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#DC2626] text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Selected ({selectedArray.length})</span>
            </button>
          )}
        </div>
        )}

        {/* TAB 1: Coding Projects */}
        {activeTab === 'projects' && (
          <>
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-40 rounded-2xl bg-white border border-[#E2DDD3] p-5"
                  />
                ))}
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="bg-white border border-dashed border-[#CBD5E1] rounded-3xl py-14 px-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#EEF6FF] text-[#0284C7] flex items-center justify-center mx-auto">
                  <FolderOpen className="w-6 h-6" />
                </div>
                <h2 className="font-display text-lg font-bold text-[#1E293B]">
                  {searchQuery ? 'No matching projects found' : 'Your coding workshop is ready'}
                </h2>
                <p className="text-sm text-[#64748B] max-w-md mx-auto">
                  {searchQuery
                    ? 'Try clearing your search filter to see all of your saved Arduino sketches.'
                    : 'Click "New Coding Project" above or pick one of the starter kits below to build and save your first Arduino sketch.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredProjects.map((proj) => {
                  const checked = selectedIds.has(proj.id);
                  const isRenaming = renamingId === proj.id;
                  const isBusy = busyId === proj.id;
                  const boardLabel = BOARD_PROFILES[proj.boardId]?.label ?? proj.boardId;

                  return (
                    <article
                      key={proj.id}
                      className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all ${
                        checked
                          ? 'border-[#0284C7] ring-2 ring-[#0284C7]/20'
                          : 'border-[#E2DDD3] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <label className="inline-flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleOne(proj.id)}
                              aria-label={`Select ${proj.name}`}
                              className="w-4 h-4 rounded border-[#CBD5E1] accent-[#0284C7] shrink-0 cursor-pointer"
                            />
                            {!isRenaming && (
                              <h3 className="font-display text-base font-bold text-[#1E293B] truncate">
                                {proj.name}
                              </h3>
                            )}
                          </label>

                          <span className="text-[11px] font-mono text-[#64748B] tabular-nums shrink-0">
                            {new Date(proj.updatedAt).toLocaleDateString()}
                          </span>
                        </div>

                        {isRenaming && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void submitProjectRename(proj.id);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              maxLength={80}
                              autoFocus
                              aria-label="New project name"
                              className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-[#0284C7] bg-[#FAF8F4] text-sm font-semibold text-[#1E293B] focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={isBusy}
                              aria-label="Confirm rename"
                              className="p-2 rounded-lg bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              aria-label="Cancel rename"
                              className="p-2 rounded-lg bg-[#F3EFE6] text-[#475569] hover:bg-[#E7E0D3] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        )}

                        <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>{boardLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Updated{' '}
                            {new Date(proj.updatedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {(proj.teacherGrade || proj.teacherRemark) && (
                          <div className="pt-2.5 border-t border-[#E2E8F0] space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1 font-semibold text-[#16A34A]">
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Teacher Review</span>
                              </span>
                              {proj.teacherGrade && (
                                <span className="font-mono font-bold text-[#005A64]">
                                  Grade: {proj.teacherGrade}
                                </span>
                              )}
                            </div>
                            {proj.teacherRemark && (
                              <p className="text-xs text-[#334155] leading-relaxed">
                                {proj.teacherRemark}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#EAE4D7] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <span>Open</span>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startRename(proj.id, proj.name)}
                            title="Rename project"
                            aria-label={`Rename ${proj.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-[#475569] hover:bg-[#FAF8F4] hover:text-[#1E293B] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Rename</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setBusyId(proj.id);
                              void onDuplicateProject(proj).finally(() => setBusyId(null));
                            }}
                            title="Duplicate project"
                            aria-label={`Duplicate ${proj.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-[#475569] hover:bg-[#FAF8F4] hover:text-[#1E293B] transition-colors cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Duplicate</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'project',
                                mode: 'single',
                                ids: [proj.id],
                                label: `"${proj.name}"`,
                              })
                            }
                            title="Delete project"
                            aria-label={`Delete ${proj.name}`}
                            className="p-2 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* TAB 2: Saved 3D Circuits */}
        {activeTab === 'circuits' && (
          <>
            {filteredCircuits.length === 0 ? (
              <div className="bg-white border border-dashed border-[#CBD5E1] rounded-3xl py-14 px-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#ECFEFF] text-[#005F6B] flex items-center justify-center mx-auto">
                  <Box className="w-6 h-6" />
                </div>
                <h2 className="font-display text-lg font-bold text-[#1E293B]">
                  {searchQuery ? 'No matching circuits found' : 'No saved 3D circuits yet'}
                </h2>
                <p className="text-sm text-[#64748B] max-w-md mx-auto">
                  {searchQuery
                    ? 'Try clearing your search filter to see all saved circuits.'
                    : 'Open the 3D Circuit Builder to wire LEDs, displays, and sensors on Uno, Nano, or ESP32 and save your breadboard builds for free.'}
                </p>
                {!searchQuery && (
                  <button
                    type="button"
                    onClick={() => onOpenCircuitLab()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#005F6B] hover:bg-[#004A54] text-white text-xs font-bold cursor-pointer mt-2"
                  >
                    <Box className="w-4 h-4" />
                    <span>Launch 3D Circuit Builder</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredCircuits.map((ckt) => {
                  const isRenaming = renamingId === ckt.id;
                  const isBusy = busyId === ckt.id;
                  const boardLabel = BOARD_PROFILES[ckt.boardId]?.shortLabel ?? ckt.boardId;

                  return (
                    <article
                      key={`${ckt.source}-${ckt.id}`}
                      className="bg-white rounded-2xl border border-[#E2DDD3] hover:border-[#CBD5E1] p-5 flex flex-col justify-between gap-4 transition-all"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          {!isRenaming && (
                            <h3 className="font-display text-base font-bold text-[#1E293B] truncate">
                              {ckt.name}
                            </h3>
                          )}
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B] shrink-0">
                            {ckt.source === 'cloud' ? (
                              <>
                                <Cloud className="w-3 h-3 text-[#0284C7]" />
                                Cloud
                              </>
                            ) : (
                              <>
                                <HardDrive className="w-3 h-3 text-[#D97706]" />
                                Local
                              </>
                            )}
                          </span>
                        </div>

                        {isRenaming && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void submitCircuitRename(ckt);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              maxLength={80}
                              autoFocus
                              aria-label="New circuit name"
                              className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-[#0284C7] bg-[#FAF8F4] text-sm font-semibold text-[#1E293B] focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={isBusy}
                              aria-label="Confirm rename"
                              className="p-2 rounded-lg bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              aria-label="Cancel rename"
                              className="p-2 rounded-lg bg-[#F3EFE6] text-[#475569] hover:bg-[#E7E0D3] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        )}

                        <div className="text-xs font-mono text-[#64748B] tabular-nums">
                          {boardLabel} · {ckt.parts.length} parts · {ckt.wires.length} wires
                        </div>
                        <div className="text-[11px] text-[#94A3B8] tabular-nums">
                          Updated {new Date(ckt.updatedAt).toLocaleDateString()}
                        </div>

                        {(ckt.teacherGrade || ckt.teacherRemark) && (
                          <div className="pt-2.5 border-t border-[#E2E8F0] space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1 font-semibold text-[#16A34A]">
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Teacher Review</span>
                              </span>
                              {ckt.teacherGrade && (
                                <span className="font-mono font-bold text-[#005A64]">
                                  Grade: {ckt.teacherGrade}
                                </span>
                              )}
                            </div>
                            {ckt.teacherRemark && (
                              <p className="text-xs text-[#334155] leading-relaxed">
                                {ckt.teacherRemark}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#EAE4D7] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenCircuitLab(ckt)}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#005F6B] hover:bg-[#004A54] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Box className="w-3.5 h-3.5" />
                            <span>3D Lab</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenCircuitInCoder(ckt)}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#FAF8F4] hover:bg-[#F1EDE4] border border-[#E2DDD3] text-[#1E293B] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Code2 className="w-3.5 h-3.5 text-[#0284C7]" />
                            <span>Code</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => exportCircuitToJsonFile(ckt)}
                            title="Export .circuit.json"
                            aria-label={`Export ${ckt.name}`}
                            className="p-2 rounded-lg text-[#64748B] hover:text-[#1E293B] hover:bg-[#FAF8F4] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startRename(ckt.id, ckt.name)}
                            title="Rename circuit"
                            aria-label={`Rename ${ckt.name}`}
                            className="p-2 rounded-lg text-[#64748B] hover:text-[#1E293B] hover:bg-[#FAF8F4] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'circuit',
                                mode: 'single',
                                ids: [ckt.id],
                                circuit: ckt,
                                label: `"${ckt.name}"`,
                              })
                            }
                            title="Delete circuit"
                            aria-label={`Delete ${ckt.name}`}
                            className="p-2 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* TAB 3: Activity & 3D Lab Progress */}
        {activeTab === 'progress' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Guided 3D Circuit Lab Challenges Checklist */}
            <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0F172A]">
                    Guided 3D Lab Challenges
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Completed challenges sync automatically to your teacher&apos;s roster.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#005A64] tabular-nums">
                  {effectiveCompletedIds.size} / {CIRCUIT_CHALLENGES.length} Complete
                </span>
              </div>

              <div className="divide-y divide-[#E2E8F0]">
                {CIRCUIT_CHALLENGES.map((ch) => {
                  const done = effectiveCompletedIds.has(ch.id);
                  return (
                    <div
                      key={ch.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              done ? 'text-[#16A34A]' : 'text-[#CBD5E1]'
                            }`}
                          />
                          <span className="text-sm font-semibold text-[#0F172A] truncate">
                            {ch.number}. {ch.title}
                          </span>
                        </div>
                        <div className="pl-6 mt-0.5 text-xs text-[#64748B]">
                          {ch.difficulty} · {done ? 'Completed' : 'Not completed yet'}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenCircuitLab()}
                        className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-xs font-semibold text-[#334155] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {done ? 'Review in 3D Lab' : 'Start Lab'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Chronological Recorded Work Timeline */}
            <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-[#0F172A]">
                  Recorded Work Activity
                </h2>
                <span className="font-mono text-xs text-[#64748B] tabular-nums">
                  {activityEvents.length} events
                </span>
              </div>

              {activityEvents.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <Clock className="w-6 h-6 text-[#94A3B8] mx-auto" />
                  <p className="text-sm font-semibold text-[#0F172A]">No recorded activity yet</p>
                  <p className="text-xs text-[#64748B]">
                    Save a Blockly sketch, build a 3D UNO R4 circuit, or finish a lab challenge to
                    see your work timeline here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0] max-h-[420px] overflow-y-auto">
                  {activityEvents.map((ev) => (
                    <div key={ev.id} className="px-5 py-3 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A] truncate">
                          {ev.title}
                        </span>
                        <span className="font-mono text-[11px] text-[#64748B] tabular-nums shrink-0">
                          {new Date(ev.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="text-xs text-[#475569]">
                        {ev.detail || ev.kind.replace('_', ' ')} ·{' '}
                        {BOARD_PROFILES[ev.boardId]?.shortLabel ?? ev.boardId}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Quick-Start Classroom Templates (Organized by Class 5–10) */}
        <section className="pt-4 border-t border-[#E2DDD3] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#1E293B]">
                Class-Wise Starter Templates
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {templateClassFilter === 'all'
                  ? `Showing all ${STARTER_PROJECTS.length} Arduino projects across Classes 5–10`
                  : `${TEMPLATE_CLASSES.find((c) => c.id === templateClassFilter)?.label} · ${TEMPLATE_CLASSES.find((c) => c.id === templateClassFilter)?.themeTitle}`}
              </p>
            </div>
            <span className="text-xs text-[#64748B]">One click creates an editable sketch</span>
          </div>

          {/* Class Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter templates by class"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
          >
            {TEMPLATE_CLASSES.map((cls) => {
              const isSelected = templateClassFilter === cls.id;
              const isMyClass = studentDefaultTemplateClass === cls.id;
              return (
                <button
                  key={cls.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setTemplateClassFilter(cls.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                    isSelected
                      ? 'bg-[#005F6B] text-white border-[#005F6B] shadow-xs'
                      : 'bg-white text-[#334155] border-[#E2DDD3] hover:border-[#005F6B]/50 hover:text-[#0F172A]'
                  }`}
                >
                  <span>{cls.label}</span>
                  {isMyClass && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-[#CCFBF1] text-[#005F6B]'
                      }`}
                    >
                      You
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              role="tab"
              aria-selected={templateClassFilter === 'all'}
              onClick={() => setTemplateClassFilter('all')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                templateClassFilter === 'all'
                  ? 'bg-[#1E293B] text-white border-[#1E293B]'
                  : 'bg-white text-[#475569] border-[#E2DDD3] hover:border-[#94A3B8]'
              }`}
            >
              <span>All ({STARTER_PROJECTS.length})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(templateClassFilter === 'all'
              ? STARTER_PROJECTS
              : STARTER_PROJECTS.filter((s) => s.classId === templateClassFilter)
            ).map((starter) => (
              <button
                key={starter.id}
                type="button"
                onClick={() => onNewProject(starter.id)}
                className="text-left p-4 rounded-2xl bg-white border border-[#E2DDD3] hover:border-[#F97316] hover:shadow-sm transition-all flex flex-col justify-between gap-2.5 cursor-pointer"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#F97316]">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>{starter.classLabel}</span>
                    </div>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                      {starter.difficulty}
                    </span>
                  </div>
                  <div className="font-display text-sm font-bold text-[#1E293B]">
                    {starter.name}
                  </div>
                  <div className="text-xs text-[#64748B] leading-snug">{starter.subtitle}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  {starter.tags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-[#FAF8F4] border border-[#E2DDD3] text-[#475569]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>

      {/* In-App Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-title"
        >
          <div className="w-full max-w-md bg-white border border-[#E2DDD3] rounded-2xl shadow-xl p-6 space-y-4">
            <h2 id="confirm-delete-title" className="font-display text-lg font-bold text-[#1E293B]">
              Delete{' '}
              {confirmDelete.kind === 'circuit'
                ? '3D Circuit'
                : confirmDelete.mode === 'bulk'
                  ? 'Selected Projects'
                  : 'Project'}
              ?
            </h2>
            <p className="text-sm text-[#475569] leading-relaxed">
              Are you sure you want to permanently delete {confirmDelete.label}? This action cannot
              be undone.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF8F4] hover:bg-[#F3EFE6] border border-[#E2DDD3] text-xs font-semibold text-[#1E293B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
