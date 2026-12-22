import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  ArrowLeft,
  Award,
  Box,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  KeyRound,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wand2,
} from 'lucide-react';
import { BOARD_PROFILES, type SavedProject } from '../../arduino/types';
import {
  addCoTeacher,
  createClassJoinCode,
  createIndividualCodesBatch,
  deleteRegistrationCode,
  fetchAllStudentsForTeacher,
  fetchCodePatternConfig,
  fetchCoTeachers,
  fetchRegistrationCodesForTeacher,
  fetchStudentPortfolioForTeacher,
  normalizeCode,
  removeCoTeacher,
  saveCodePatternConfig,
  toggleRegistrationCodeActive,
} from '../../classroom/classroomService';
import {
  LEAD_TEACHER_EMAIL,
  type ActivityEvent,
  type CodePatternConfig,
  type RegistrationCode,
  type StudentProfile,
  type TeacherAllowlistEntry,
} from '../../classroom/classroomTypes';
import { CIRCUIT_CHALLENGES } from '../workbench3d/circuitChallenges';
import type { SavedCircuit } from '../workbench3d/studentCircuitTypes';
import { TeacherWorkInspector, type InspectedWorkItem } from './TeacherWorkInspector';

interface TeacherDashboardProps {
  user: User;
  onSignOut: () => Promise<void>;
  onOpenMyStudio: () => void;
  onOpenCircuitLab: () => void;
}

type TeacherNavTab = 'roster' | 'codes' | 'teachers';

function formatShortDate(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function formatRelativeTime(ms: number): string {
  if (!ms) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatShortDate(ms);
}

export function TeacherDashboard({
  user,
  onSignOut,
  onOpenMyStudio,
  onOpenCircuitLab,
}: TeacherDashboardProps) {
  const teacherEmail = (user.email ?? '').trim().toLowerCase();

  const [navTab, setNavTab] = useState<TeacherNavTab>('roster');

  // Roster state
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [sectionFilter, setSectionFilter] = useState('ALL');

  // Selected student portfolio state
  const [selectedStudent, setSelectedStudent] = useState<StudentProfile | null>(null);
  const [portfolioTab, setPortfolioTab] = useState<'projects' | 'circuits' | 'activity'>('projects');
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [portfolioError, setPortfolioError] = useState<string | null>(null);
  const [studentProjects, setStudentProjects] = useState<SavedProject[]>([]);
  const [studentCircuits, setStudentCircuits] = useState<SavedCircuit[]>([]);
  const [studentActivity, setStudentActivity] = useState<ActivityEvent[]>([]);
  const [inspectedItem, setInspectedItem] = useState<InspectedWorkItem | null>(null);

  // Registration codes & pattern state
  const [codes, setCodes] = useState<RegistrationCode[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [codesError, setCodesError] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  // Class Join Code form
  const [newClassCode, setNewClassCode] = useState('');
  const [newClassCodeGrade, setNewClassCodeGrade] = useState('');
  const [newClassCodeSection, setNewClassCodeSection] = useState('');
  const [newClassCodeMaxUses, setNewClassCodeMaxUses] = useState(60);
  const [creatingClassCode, setCreatingClassCode] = useState(false);
  const [classCodeMessage, setClassCodeMessage] = useState<string | null>(null);

  // Individual Student Codes batch form
  const [indMode, setIndMode] = useState<'generate' | 'paste'>('generate');
  const [indPrefix, setIndPrefix] = useState('TB-7A-');
  const [indStartNum, setIndStartNum] = useState(1);
  const [indCount, setIndCount] = useState(20);
  const [indPasteText, setIndPasteText] = useState('');
  const [indClass, setIndClass] = useState('');
  const [indSection, setIndSection] = useState('');
  const [creatingIndCodes, setCreatingIndCodes] = useState(false);
  const [indMessage, setIndMessage] = useState<string | null>(null);
  const [copiedAllAvailable, setCopiedAllAvailable] = useState(false);

  // Pattern rule state
  const [patternEnabled, setPatternEnabled] = useState(false);
  const [patternRegex, setPatternRegex] = useState('TB-[6-9][A-D]-[0-9]{2}');
  const [patternExample, setPatternExample] = useState('TB-7A-01');
  const [patternHint, setPatternHint] = useState('Format: TB-GradeSection-Roll (e.g. TB-7A-01)');
  const [patternDefaultClass, setPatternDefaultClass] = useState('');
  const [patternDefaultSection, setPatternDefaultSection] = useState('');
  const [patternTestInput, setPatternTestInput] = useState('TB-7A-14');
  const [savingPattern, setSavingPattern] = useState(false);
  const [patternMessage, setPatternMessage] = useState<string | null>(null);

  // Co-teachers state
  const [coTeachers, setCoTeachers] = useState<TeacherAllowlistEntry[]>([]);
  const [loadingTeachers, setLoadingTeachers] = useState(false);
  const [teachersError, setTeachersError] = useState<string | null>(null);
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [addingTeacher, setAddingTeacher] = useState(false);
  const [teacherMessage, setTeacherMessage] = useState<string | null>(null);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const [confirmRemoveTeacher, setConfirmRemoveTeacher] = useState<string | null>(null);

  const loadRoster = useCallback(async () => {
    setLoadingStudents(true);
    setRosterError(null);
    try {
      const list = await fetchAllStudentsForTeacher();
      setStudents(list);
    } catch (err) {
      setRosterError(err instanceof Error ? err.message : 'Could not load student roster.');
    } finally {
      setLoadingStudents(false);
    }
  }, []);

  const loadCodesAndPattern = useCallback(async () => {
    setLoadingCodes(true);
    setCodesError(null);
    try {
      const [codeList, patternCfg] = await Promise.all([
        fetchRegistrationCodesForTeacher(),
        fetchCodePatternConfig(),
      ]);
      setCodes(codeList);
      if (patternCfg) {
        applyPatternConfig(patternCfg);
      }
    } catch (err) {
      setCodesError(err instanceof Error ? err.message : 'Could not load registration codes.');
    } finally {
      setLoadingCodes(false);
    }
  }, []);

  const loadCoTeachers = useCallback(async () => {
    setLoadingTeachers(true);
    setTeachersError(null);
    try {
      const list = await fetchCoTeachers();
      setCoTeachers(list);
    } catch (err) {
      setTeachersError(err instanceof Error ? err.message : 'Could not load co-teachers list.');
    } finally {
      setLoadingTeachers(false);
    }
  }, []);

  function applyPatternConfig(cfg: CodePatternConfig) {
    setPatternEnabled(cfg.enabled);
    if (cfg.patternRegex) setPatternRegex(cfg.patternRegex);
    if (cfg.exampleCode) setPatternExample(cfg.exampleCode);
    if (cfg.hintText) setPatternHint(cfg.hintText);
    setPatternDefaultClass(cfg.defaultClass);
    setPatternDefaultSection(cfg.defaultSection);
  }

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    if (navTab === 'codes') {
      void loadCodesAndPattern();
    } else if (navTab === 'teachers') {
      void loadCoTeachers();
    }
  }, [navTab, loadCodesAndPattern, loadCoTeachers]);

  const handleOpenStudentPortfolio = async (student: StudentProfile) => {
    setSelectedStudent(student);
    setPortfolioTab('projects');
    setPortfolioLoading(true);
    setPortfolioError(null);
    try {
      const portfolio = await fetchStudentPortfolioForTeacher(student.uid);
      setStudentProjects(portfolio.projects);
      setStudentCircuits(portfolio.circuits);
      setStudentActivity(portfolio.activity);
    } catch (err) {
      setPortfolioError(
        err instanceof Error ? err.message : 'Could not load this student’s saved work.',
      );
      setStudentProjects([]);
      setStudentCircuits([]);
      setStudentActivity([]);
    } finally {
      setPortfolioLoading(false);
    }
  };

  // Derived filter lists & KPIs
  const classOptions = useMemo(() => {
    const set = new Set(students.map((s) => s.className).filter(Boolean));
    return Array.from(set).sort();
  }, [students]);

  const sectionOptions = useMemo(() => {
    const set = new Set(
      students
        .filter((s) => classFilter === 'ALL' || s.className === classFilter)
        .map((s) => s.section)
        .filter(Boolean),
    );
    return Array.from(set).sort();
  }, [students, classFilter]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (sectionFilter !== 'ALL' && s.section !== sectionFilter) return false;
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.studentLoginId.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.registrationCode.toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery, classFilter, sectionFilter]);

  const summaryStats = useMemo(() => {
    const totalStudents = students.length;
    const totalProjects = students.reduce((acc, s) => acc + s.projectCount, 0);
    const totalCircuits = students.reduce((acc, s) => acc + s.circuitCount, 0);
    const totalChallenges = students.reduce(
      (acc, s) => acc + (s.completedChallengeIds?.length ?? 0),
      0,
    );
    const avgChallenges =
      totalStudents > 0 ? (totalChallenges / totalStudents).toFixed(1) : '0.0';
    return { totalStudents, totalProjects, totalCircuits, avgChallenges };
  }, [students]);

  const classCodes = useMemo(() => codes.filter((c) => c.type === 'class'), [codes]);
  const individualCodes = useMemo(() => codes.filter((c) => c.type === 'individual'), [codes]);

  const patternTestResult = useMemo(() => {
    const candidate = normalizeCode(patternTestInput);
    if (!patternRegex.trim()) return { validRegex: false, matched: false, candidate };
    try {
      const rx = new RegExp(`^(?:${patternRegex.trim()})$`);
      return { validRegex: true, matched: candidate.length > 0 && rx.test(candidate), candidate };
    } catch {
      return { validRegex: false, matched: false, candidate };
    }
  }, [patternRegex, patternTestInput]);

  // Actions: Class Code
  const handleCreateClassCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setClassCodeMessage(null);
    setCodesError(null);
    setCreatingClassCode(true);
    try {
      const created = await createClassJoinCode({
        code: newClassCode,
        className: newClassCodeGrade,
        section: newClassCodeSection,
        maxUses: newClassCodeMaxUses,
        createdBy: teacherEmail,
      });
      setCodes((prev) => [created, ...prev]);
      setNewClassCode('');
      setClassCodeMessage(`Class code "${created.code}" is live for students.`);
    } catch (err) {
      setCodesError(err instanceof Error ? err.message : 'Could not create class code.');
    } finally {
      setCreatingClassCode(false);
    }
  };

  // Actions: Individual Codes Batch
  const handleCreateIndividualCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setIndMessage(null);
    setCodesError(null);

    let rawList: string[] = [];
    if (indMode === 'generate') {
      const count = Math.max(1, Math.min(80, Math.round(indCount || 1)));
      const start = Math.max(1, Math.round(indStartNum || 1));
      const cleanPrefix = normalizeCode(indPrefix || 'TB-');
      const padLen = start + count - 1 >= 100 ? 3 : 2;
      for (let i = 0; i < count; i += 1) {
        const numStr = String(start + i).padStart(padLen, '0');
        rawList.push(`${cleanPrefix}${numStr}`);
      }
    } else {
      rawList = indPasteText
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }

    setCreatingIndCodes(true);
    try {
      const res = await createIndividualCodesBatch({
        codes: rawList,
        className: indClass,
        section: indSection,
        createdBy: teacherEmail,
      });
      await loadCodesAndPattern();
      setIndPasteText('');
      setIndMessage(
        `Created ${res.created.length} student code${res.created.length === 1 ? '' : 's'}${
          res.skipped.length > 0 ? ` (${res.skipped.length} duplicate skipped)` : ''
        }.`,
      );
    } catch (err) {
      setCodesError(err instanceof Error ? err.message : 'Could not create individual codes.');
    } finally {
      setCreatingIndCodes(false);
    }
  };

  const handleToggleCode = async (codeObj: RegistrationCode) => {
    setCodesError(null);
    try {
      await toggleRegistrationCodeActive(codeObj.code, !codeObj.active);
      setCodes((prev) =>
        prev.map((c) => (c.code === codeObj.code ? { ...c, active: !c.active } : c)),
      );
    } catch (err) {
      setCodesError(err instanceof Error ? err.message : 'Could not update code status.');
    }
  };

  const handleDeleteCode = async (code: string) => {
    setCodesError(null);
    try {
      await deleteRegistrationCode(code);
      setCodes((prev) => prev.filter((c) => c.code !== code));
      setConfirmDeleteCode(null);
    } catch (err) {
      setCodesError(err instanceof Error ? err.message : 'Could not delete code.');
    }
  };

  const handleCopyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCodeId(id);
      window.setTimeout(() => setCopiedCodeId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleCopyAllAvailableIndividualCodes = async () => {
    const available = individualCodes
      .filter((c) => c.active && !c.claimedByUid)
      .map((c) => c.code);
    if (available.length === 0) return;
    try {
      await navigator.clipboard.writeText(available.join('\n'));
      setCopiedAllAvailable(true);
      window.setTimeout(() => setCopiedAllAvailable(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSavePattern = async (e: React.FormEvent) => {
    e.preventDefault();
    setPatternMessage(null);
    setCodesError(null);
    setSavingPattern(true);
    try {
      const saved = await saveCodePatternConfig({
        enabled: patternEnabled,
        patternRegex,
        exampleCode: patternExample,
        hintText: patternHint,
        defaultClass: patternDefaultClass,
        defaultSection: patternDefaultSection,
        updatedBy: teacherEmail,
      });
      applyPatternConfig(saved);
      setPatternMessage(
        saved.enabled
          ? 'School code pattern saved and active for student registration.'
          : 'School code pattern saved (currently paused).',
      );
    } catch (err) {
      setCodesError(err instanceof Error ? err.message : 'Could not save code pattern.');
    } finally {
      setSavingPattern(false);
    }
  };

  const handleAddCoTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeacherMessage(null);
    setTeachersError(null);
    setAddingTeacher(true);
    try {
      const added = await addCoTeacher({
        email: newTeacherEmail,
        displayName: newTeacherName,
        addedBy: teacherEmail,
      });
      setCoTeachers((prev) => [added, ...prev.filter((t) => t.emailKey !== added.emailKey)]);
      setNewTeacherEmail('');
      setNewTeacherName('');
      setTeacherMessage(`${added.email} can now sign in with Google as a Teacher.`);
    } catch (err) {
      setTeachersError(err instanceof Error ? err.message : 'Could not add co-teacher.');
    } finally {
      setAddingTeacher(false);
    }
  };

  const handleRemoveCoTeacher = async (emailKey: string) => {
    setTeachersError(null);
    try {
      await removeCoTeacher(emailKey);
      setCoTeachers((prev) => prev.filter((t) => t.emailKey !== emailKey));
      setConfirmRemoveTeacher(null);
    } catch (err) {
      setTeachersError(err instanceof Error ? err.message : 'Could not remove co-teacher.');
    }
  };

  return (
    <div className="min-h-[100dvh] lg:min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col lg:flex-row">
      {/* Left Navigation Rail (248px on desktop) */}
      <aside className="w-full lg:w-[248px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] bg-white flex flex-col">
        <div className="h-14 lg:h-16 px-4 lg:px-5 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#005A64] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-[#0F172A] font-['Outfit',sans-serif] truncate">
                TinkerBlocks
              </div>
              <div className="text-[11px] font-medium text-[#005A64] truncate">
                Teacher Console
              </div>
            </div>
          </div>
        </div>

        <nav className="p-2.5 lg:p-3 flex lg:flex-col gap-1 overflow-x-auto no-scrollbar lg:overflow-x-visible">
          <button
            type="button"
            onClick={() => {
              setNavTab('roster');
              setSelectedStudent(null);
            }}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              navTab === 'roster'
                ? 'bg-[#E6F4F5] text-[#005A64] font-semibold'
                : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            Class Roster
            <span className="ml-auto font-mono text-xs tabular-nums opacity-75">
              {students.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setNavTab('codes');
              setSelectedStudent(null);
            }}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              navTab === 'codes'
                ? 'bg-[#E6F4F5] text-[#005A64] font-semibold'
                : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
            }`}
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            Registration Codes
          </button>

          <button
            type="button"
            onClick={() => {
              setNavTab('teachers');
              setSelectedStudent(null);
            }}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              navTab === 'teachers'
                ? 'bg-[#E6F4F5] text-[#005A64] font-semibold'
                : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
            }`}
          >
            <UserPlus className="h-4 w-4 shrink-0" />
            Co-Teachers
          </button>
        </nav>

        <div className="mt-auto p-3 border-t border-[#E2E8F0] space-y-1.5 hidden lg:block">
          <div className="px-3 py-2">
            <div className="text-xs font-semibold text-[#0F172A] truncate">
              {user.displayName || 'Teacher'}
            </div>
            <div className="text-[11px] text-[#64748B] truncate">{teacherEmail}</div>
          </div>

          <button
            type="button"
            onClick={onOpenMyStudio}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-[#005A64]" />
            Open My Studio
          </button>

          <button
            type="button"
            onClick={onOpenCircuitLab}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            <Box className="h-3.5 w-3.5 text-[#005A64]" />
            Open 3D Circuit Lab
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#64748B] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Bar */}
        <header className="h-14 sm:h-16 shrink-0 border-b border-[#E2E8F0] bg-white px-4 sm:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-[#0F172A] font-['Outfit',sans-serif] truncate">
              {navTab === 'roster' && !selectedStudent && 'Classroom Roster & Progress'}
              {navTab === 'roster' && selectedStudent && `${selectedStudent.displayName} — Portfolio`}
              {navTab === 'codes' && 'Student Registration Codes'}
              {navTab === 'teachers' && 'Co-Teachers Allowlist'}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenMyStudio}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Studio</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (navTab === 'roster') void loadRoster();
                else if (navTab === 'codes') void loadCodesAndPattern();
                else void loadCoTeachers();
              }}
              aria-label="Refresh"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              aria-label="Sign Out"
              className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#64748B] hover:text-red-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <div className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto space-y-5 sm:space-y-6">
          {/* ================================================================= */}
          {/* TAB 1: CLASS ROSTER & STUDENT PORTFOLIO                           */}
          {/* ================================================================= */}
          {navTab === 'roster' && !selectedStudent && (
            <>
              {/* 4-Column Summary Metric Strip */}
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                  <div className="text-xs font-medium text-[#64748B]">Enrolled Students</div>
                  <div className="mt-1.5 text-2xl font-bold text-[#0F172A] font-['Outfit',sans-serif] tabular-nums">
                    {summaryStats.totalStudents}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                  <div className="text-xs font-medium text-[#64748B]">Saved Blockly Sketches</div>
                  <div className="mt-1.5 text-2xl font-bold text-[#0F172A] font-['Outfit',sans-serif] tabular-nums">
                    {summaryStats.totalProjects}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                  <div className="text-xs font-medium text-[#64748B]">3D UNO R4 Circuits</div>
                  <div className="mt-1.5 text-2xl font-bold text-[#0F172A] font-['Outfit',sans-serif] tabular-nums">
                    {summaryStats.totalCircuits}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                  <div className="text-xs font-medium text-[#64748B]">Avg Lab Challenges</div>
                  <div className="mt-1.5 text-2xl font-bold text-[#005A64] font-['Outfit',sans-serif] tabular-nums">
                    {summaryStats.avgChallenges}
                    <span className="text-sm font-medium text-[#64748B]">
                      /{CIRCUIT_CHALLENGES.length}
                    </span>
                  </div>
                </div>
              </section>

              {/* Filter Bar */}
              <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                <div className="p-4 border-b border-[#E2E8F0] flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by student name, roll number, login ID, or code..."
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#005A64] focus:outline-none focus:ring-2 focus:ring-[#005A64]/15"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                    <select
                      aria-label="Filter by Class"
                      value={classFilter}
                      onChange={(e) => {
                        setClassFilter(e.target.value);
                        setSectionFilter('ALL');
                      }}
                      className="w-full sm:w-auto rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#334155] focus:border-[#005A64] focus:outline-none"
                    >
                      <option value="ALL">All Classes</option>
                      {classOptions.map((c) => (
                        <option key={c} value={c}>
                          Class {c}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter by Section"
                      value={sectionFilter}
                      onChange={(e) => setSectionFilter(e.target.value)}
                      className="w-full sm:w-auto rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#334155] focus:border-[#005A64] focus:outline-none"
                    >
                      <option value="ALL">All Sections</option>
                      {sectionOptions.map((sec) => (
                        <option key={sec} value={sec}>
                          Section {sec}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {rosterError && (
                  <div className="m-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {rosterError}
                  </div>
                )}

                {loadingStudents ? (
                  <div className="p-8 space-y-3">
                    {[1, 2, 3, 4].map((row) => (
                      <div
                        key={row}
                        className="h-11 rounded-lg bg-[#F1F5F9] animate-pulse"
                      />
                    ))}
                  </div>
                ) : filteredStudents.length === 0 ? (
                  <div className="p-10 text-center">
                    <Users className="h-9 w-9 text-[#94A3B8] mx-auto" />
                    <h2 className="mt-3 text-base font-semibold text-[#0F172A] font-['Outfit',sans-serif]">
                      {students.length === 0
                        ? 'No students registered yet'
                        : 'No students match your filters'}
                    </h2>
                    <p className="mt-1 text-sm text-[#64748B] max-w-md mx-auto">
                      {students.length === 0
                        ? 'Create a Class Join Code, upload individual student codes, or enable a School Code Pattern so students can register themselves.'
                        : 'Try clearing the search query or switching to All Classes.'}
                    </p>
                    {students.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setNavTab('codes')}
                        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#005A64] px-4 py-2 text-sm font-semibold text-white hover:bg-[#004750] transition-colors cursor-pointer"
                      >
                        <KeyRound className="h-4 w-4" />
                        Set Up Registration Codes
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Phone-Optimized Stacked Student Cards (< md) */}
                    <div className="md:hidden divide-y divide-[#E2E8F0]">
                      {filteredStudents.map((student) => (
                        <div key={student.uid} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-[#0F172A] truncate">
                                {student.displayName}
                              </div>
                              <div className="text-xs text-[#64748B] mt-0.5">
                                Class {student.className} · Sec {student.section} · Roll{' '}
                                <span className="font-mono tabular-nums">{student.rollNumber}</span>
                              </div>
                            </div>
                            <span className="font-mono text-[11px] text-[#005A64] bg-[#E6F4F5] px-2 py-0.5 rounded shrink-0">
                              {student.studentLoginId}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-center bg-[#F8FAFC] rounded-lg p-2 border border-[#E2E8F0]">
                            <div>
                              <div className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                                {student.projectCount}
                              </div>
                              <div className="text-[10px] text-[#64748B]">Sketches</div>
                            </div>
                            <div>
                              <div className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                                {student.circuitCount}
                              </div>
                              <div className="text-[10px] text-[#64748B]">3D Circuits</div>
                            </div>
                            <div>
                              <div className="font-mono text-sm font-bold text-[#005A64] tabular-nums">
                                {student.completedChallengeIds.length}/{CIRCUIT_CHALLENGES.length}
                              </div>
                              <div className="text-[10px] text-[#64748B]">Labs</div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-3">
                            <span className="text-xs text-[#64748B]">
                              Active {formatRelativeTime(student.lastActiveAt)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleOpenStudentPortfolio(student)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#005A64] bg-[#005A64] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#004750] transition-colors cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Inspect Work
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Tablet & Desktop Full Table (md+) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                          <th className="py-3 px-4">Student</th>
                          <th className="py-3 px-4">Class / Sec</th>
                          <th className="py-3 px-4">Roll No.</th>
                          <th className="py-3 px-4 text-right">Sketches</th>
                          <th className="py-3 px-4 text-right">3D Circuits</th>
                          <th className="py-3 px-4 text-right">Labs</th>
                          <th className="py-3 px-4">Last Active</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] text-sm">
                        {filteredStudents.map((student) => (
                          <tr
                            key={student.uid}
                            className="hover:bg-[#F8FAFC] transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#0F172A]">
                                {student.displayName}
                              </div>
                              <div className="text-xs font-mono text-[#64748B]">
                                {student.studentLoginId}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-[#334155] whitespace-nowrap">
                              {student.className} · {student.section}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-[#334155] whitespace-nowrap">
                              {student.rollNumber}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                              {student.projectCount}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                              {student.circuitCount}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#005A64] font-semibold">
                              {student.completedChallengeIds.length}/{CIRCUIT_CHALLENGES.length}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap">
                              {formatRelativeTime(student.lastActiveAt)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void handleOpenStudentPortfolio(student)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#005A64] hover:border-[#005A64] hover:bg-[#E6F4F5] transition-colors cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Inspect Work
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}
              </section>
            </>
          )}

          {/* ================================================================= */}
          {/* STUDENT PORTFOLIO DETAIL VIEW                                     */}
          {/* ================================================================= */}
          {navTab === 'roster' && selectedStudent && (
            <div className="space-y-5">
              {/* Breadcrumb & Student Identity Bar */}
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedStudent(null)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Roster
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold text-[#0F172A] font-['Outfit',sans-serif] truncate">
                      {selectedStudent.displayName}
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Class {selectedStudent.className} · Section {selectedStudent.section} · Roll{' '}
                      <span className="font-mono tabular-nums text-[#334155]">
                        {selectedStudent.rollNumber}
                      </span>{' '}
                      · Login ID{' '}
                      <span className="font-mono font-semibold text-[#005A64]">
                        {selectedStudent.studentLoginId}
                      </span>{' '}
                      · Joined via{' '}
                      <span className="font-mono text-[#334155]">
                        {selectedStudent.registrationCode}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-[#475569] shrink-0">
                  <div>
                    <span className="font-bold text-[#0F172A] text-sm">
                      {studentProjects.length}
                    </span>{' '}
                    sketches
                  </div>
                  <div>
                    <span className="font-bold text-[#0F172A] text-sm">
                      {studentCircuits.length}
                    </span>{' '}
                    circuits
                  </div>
                  <div>
                    <span className="font-bold text-[#005A64] text-sm">
                      {selectedStudent.completedChallengeIds.length}/{CIRCUIT_CHALLENGES.length}
                    </span>{' '}
                    labs
                  </div>
                </div>
              </div>

              {/* Portfolio Sub-Tabs */}
              <div className="flex items-center gap-2 border-b border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setPortfolioTab('projects')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    portfolioTab === 'projects'
                      ? 'border-[#005A64] text-[#005A64]'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  <Code2 className="h-4 w-4" />
                  Blockly Sketches ({studentProjects.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPortfolioTab('circuits')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    portfolioTab === 'circuits'
                      ? 'border-[#005A64] text-[#005A64]'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  <Box className="h-4 w-4" />
                  3D Circuits ({studentCircuits.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPortfolioTab('activity')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    portfolioTab === 'activity'
                      ? 'border-[#005A64] text-[#005A64]'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  <Activity className="h-4 w-4" />
                  Activity &amp; Lab Challenges
                </button>
              </div>

              {portfolioError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {portfolioError}
                </div>
              )}

              {portfolioLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[1, 2].map((n) => (
                    <div
                      key={n}
                      className="h-36 rounded-xl border border-[#E2E8F0] bg-white animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <>
                  {portfolioTab === 'projects' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {studentProjects.length === 0 ? (
                        <div className="md:col-span-2 rounded-xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">
                          {selectedStudent.displayName} has not saved any Blockly sketches yet.
                        </div>
                      ) : (
                        studentProjects.map((project) => {
                          const board =
                            BOARD_PROFILES[project.boardId] ?? BOARD_PROFILES['uno-hc05'];
                          return (
                            <div
                              key={project.id}
                              className="rounded-xl border border-[#E2E8F0] bg-white p-5 flex flex-col justify-between gap-4"
                            >
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <h3 className="text-base font-bold text-[#0F172A] font-['Outfit',sans-serif] truncate">
                                      {project.name}
                                    </h3>
                                    <p className="text-xs text-[#64748B] mt-0.5">
                                      {board.shortLabel} · Updated{' '}
                                      {formatRelativeTime(project.updatedAt)}
                                    </p>
                                  </div>
                                  {project.teacherGrade && (
                                    <span className="inline-flex items-center gap-1 rounded-md bg-[#E6F4F5] px-2.5 py-1 text-xs font-bold text-[#005A64] shrink-0">
                                      <Award className="h-3.5 w-3.5" />
                                      {project.teacherGrade}
                                    </span>
                                  )}
                                </div>

                                {project.teacherRemark && (
                                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-xs text-[#334155] flex items-start gap-2">
                                    <MessageSquare className="h-3.5 w-3.5 text-[#005A64] mt-0.5 shrink-0" />
                                    <p className="line-clamp-2">{project.teacherRemark}</p>
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-end pt-2 border-t border-[#F1F5F9]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInspectedItem({ kind: 'project', project })
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#005A64] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#004750] transition-colors cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  Inspect Code &amp; Grade
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {portfolioTab === 'circuits' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {studentCircuits.length === 0 ? (
                        <div className="md:col-span-2 rounded-xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">
                          {selectedStudent.displayName} has not saved any 3D circuits yet.
                        </div>
                      ) : (
                        studentCircuits.map((circuit) => {
                          const board =
                            BOARD_PROFILES[circuit.boardId] ?? BOARD_PROFILES['uno-hc05'];
                          return (
                            <div
                              key={circuit.id}
                              className="rounded-xl border border-[#E2E8F0] bg-white p-5 flex flex-col justify-between gap-4"
                            >
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <h3 className="text-base font-bold text-[#0F172A] font-['Outfit',sans-serif] truncate">
                                      {circuit.name}
                                    </h3>
                                    <p className="text-xs text-[#64748B] mt-0.5">
                                      {board.shortLabel} ·{' '}
                                      <span className="font-mono tabular-nums">
                                        {circuit.parts.length} parts · {circuit.wires.length} wires
                                      </span>{' '}
                                      · {formatRelativeTime(circuit.updatedAt)}
                                    </p>
                                  </div>
                                  {circuit.teacherGrade && (
                                    <span className="inline-flex items-center gap-1 rounded-md bg-[#E6F4F5] px-2.5 py-1 text-xs font-bold text-[#005A64] shrink-0">
                                      <Award className="h-3.5 w-3.5" />
                                      {circuit.teacherGrade}
                                    </span>
                                  )}
                                </div>

                                {circuit.teacherRemark && (
                                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-xs text-[#334155] flex items-start gap-2">
                                    <MessageSquare className="h-3.5 w-3.5 text-[#005A64] mt-0.5 shrink-0" />
                                    <p className="line-clamp-2">{circuit.teacherRemark}</p>
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-end pt-2 border-t border-[#F1F5F9]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInspectedItem({ kind: 'circuit', circuit })
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#005A64] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#004750] transition-colors cursor-pointer"
                                >
                                  <Box className="h-3.5 w-3.5" />
                                  Inspect 3D Circuit &amp; Grade
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {portfolioTab === 'activity' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                      {/* 6 Guided Lab Challenges Checklist */}
                      <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
                        <h3 className="text-sm font-bold text-[#0F172A] font-['Outfit',sans-serif]">
                          3D Circuit Lab Challenges ({selectedStudent.completedChallengeIds.length}/
                          {CIRCUIT_CHALLENGES.length})
                        </h3>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          Automatically recorded when the student completes all wiring &amp; power
                          verification steps.
                        </p>
                        <div className="mt-4 divide-y divide-[#F1F5F9]">
                          {CIRCUIT_CHALLENGES.map((ch) => {
                            const done = selectedStudent.completedChallengeIds.includes(ch.id);
                            return (
                              <div
                                key={ch.id}
                                className="py-2.5 flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <CheckCircle2
                                    className={`h-4 w-4 shrink-0 ${
                                      done ? 'text-emerald-600' : 'text-[#CBD5E1]'
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div
                                      className={`text-sm font-medium truncate ${
                                        done ? 'text-[#0F172A]' : 'text-[#64748B]'
                                      }`}
                                    >
                                      {ch.number}. {ch.title}
                                    </div>
                                    <div className="text-[11px] text-[#94A3B8]">
                                      {ch.difficulty}
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`text-xs font-medium shrink-0 ${
                                    done ? 'text-emerald-700' : 'text-[#94A3B8]'
                                  }`}
                                >
                                  {done ? 'Completed' : 'Pending'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Chronological Activity Log */}
                      <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-[#0F172A] font-['Outfit',sans-serif]">
                            Recent Activity Timeline
                          </h3>
                          <span className="text-xs font-mono tabular-nums text-[#64748B]">
                            {selectedStudent.simulationRuns} sim runs
                          </span>
                        </div>
                        {studentActivity.length === 0 ? (
                          <p className="mt-6 text-sm text-[#64748B] text-center py-6">
                            No recorded activity events yet.
                          </p>
                        ) : (
                          <div className="mt-4 divide-y divide-[#F1F5F9] max-h-[380px] overflow-y-auto">
                            {studentActivity.map((ev) => (
                              <div
                                key={ev.id}
                                className="py-2.5 flex items-start justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-[#0F172A] truncate">
                                    {ev.title}
                                  </div>
                                  <div className="text-xs text-[#64748B] truncate">
                                    {ev.detail || ev.kind.replace('_', ' ')}
                                  </div>
                                </div>
                                <span className="text-[11px] font-mono tabular-nums text-[#94A3B8] whitespace-nowrap shrink-0">
                                  {formatRelativeTime(ev.createdAt)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 2: REGISTRATION CODES MANAGER                                 */}
          {/* ================================================================= */}
          {navTab === 'codes' && (
            <div className="space-y-6">
              {codesError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {codesError}
                </div>
              )}

              {/* 1. Reusable Class Join Codes */}
              <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                <div className="p-5 border-b border-[#E2E8F0]">
                  <h2 className="text-base font-bold text-[#0F172A] font-['Outfit',sans-serif]">
                    1. Class Join Codes (Reusable by a whole section)
                  </h2>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Share one code on the board (for example <span className="font-mono">7A-LAB</span>).
                    Students enter the code, their name, class/section, roll number, and pick a
                    6-digit PIN.
                  </p>
                </div>

                <form
                  onSubmit={handleCreateClassCode}
                  className="p-5 bg-[#F8FAFC] border-b border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Class Code
                    </label>
                    <input
                      type="text"
                      required
                      value={newClassCode}
                      onChange={(e) => setNewClassCode(e.target.value.toUpperCase())}
                      placeholder="e.g. 7A-LAB"
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono uppercase text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Class / Grade
                    </label>
                    <input
                      type="text"
                      value={newClassCodeGrade}
                      onChange={(e) => setNewClassCodeGrade(e.target.value)}
                      placeholder="e.g. 7"
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Section
                    </label>
                    <input
                      type="text"
                      value={newClassCodeSection}
                      onChange={(e) => setNewClassCodeSection(e.target.value.toUpperCase())}
                      placeholder="e.g. A"
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm uppercase text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Max Students
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={newClassCodeMaxUses}
                      onChange={(e) => setNewClassCodeMaxUses(Number(e.target.value) || 60)}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingClassCode}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#005A64] px-4 py-2 text-sm font-semibold text-white hover:bg-[#004750] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" />
                    {creatingClassCode ? 'Creating...' : 'Create Class Code'}
                  </button>
                </form>

                {classCodeMessage && (
                  <div className="mx-5 mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
                    {classCodeMessage}
                  </div>
                )}

                {loadingCodes ? (
                  <div className="p-6 text-sm text-[#64748B]">Loading registration codes...</div>
                ) : classCodes.length === 0 ? (
                  <div className="p-6 text-sm text-[#64748B]">
                    No class join codes created yet. Create one above to let an entire section join
                    in seconds.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                          <th className="py-2.5 px-5">Code</th>
                          <th className="py-2.5 px-4">Class / Sec</th>
                          <th className="py-2.5 px-4">Joined</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] text-sm">
                        {classCodes.map((c) => (
                          <tr key={c.code} className="hover:bg-[#F8FAFC]">
                            <td className="py-3 px-5 font-mono font-bold text-[#005A64]">
                              {c.code}
                            </td>
                            <td className="py-3 px-4 text-[#334155]">
                              {c.className || 'Any'} {c.section ? `· ${c.section}` : ''}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-[#0F172A]">
                              {c.usedCount} / {c.maxUses}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`text-xs font-semibold ${
                                  c.active ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {c.active ? 'Active' : 'Paused'}
                              </span>
                            </td>
                            <td className="py-3 px-5 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => void handleCopyText(c.code, c.code)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                              >
                                {copiedCodeId === c.code ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                {copiedCodeId === c.code ? 'Copied' : 'Copy'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleCode(c)}
                                className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                              >
                                {c.active ? 'Pause' : 'Resume'}
                              </button>
                              {confirmDeleteCode === c.code ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteCode(c.code)}
                                  className="inline-flex items-center rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCode(c.code)}
                                  aria-label={`Delete ${c.code}`}
                                  className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] hover:text-red-600 hover:border-red-200 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* 2. Single-Use Individual Student Codes */}
              <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                <div className="p-5 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#0F172A] font-['Outfit',sans-serif]">
                      2. Individual Student Codes (Single-use)
                    </h2>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      Generate a numbered batch or paste your school’s own list of student codes.
                      Each code can be claimed by only one student.
                    </p>
                  </div>
                  <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIndMode('generate')}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        indMode === 'generate'
                          ? 'bg-white text-[#005A64] border border-[#E2E8F0]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      Generate Batch
                    </button>
                    <button
                      type="button"
                      onClick={() => setIndMode('paste')}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        indMode === 'paste'
                          ? 'bg-white text-[#005A64] border border-[#E2E8F0]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      Paste Custom List
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={handleCreateIndividualCodes}
                  className="p-5 bg-[#F8FAFC] border-b border-[#E2E8F0] space-y-4"
                >
                  {indMode === 'generate' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-[#475569] mb-1">
                          Code Prefix
                        </label>
                        <input
                          type="text"
                          required
                          value={indPrefix}
                          onChange={(e) => setIndPrefix(e.target.value.toUpperCase())}
                          placeholder="TB-7A-"
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono uppercase text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#475569] mb-1">
                          Start Number
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={indStartNum}
                          onChange={(e) => setIndStartNum(Number(e.target.value) || 1)}
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#475569] mb-1">
                          How Many (max 80)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={80}
                          value={indCount}
                          onChange={(e) => setIndCount(Number(e.target.value) || 10)}
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#475569] mb-1">
                          Class / Section (optional)
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={indClass}
                            onChange={(e) => setIndClass(e.target.value)}
                            placeholder="Class"
                            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-sm text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                          />
                          <input
                            type="text"
                            value={indSection}
                            onChange={(e) => setIndSection(e.target.value.toUpperCase())}
                            placeholder="Sec"
                            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-sm uppercase text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={creatingIndCodes}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#005A64] px-4 py-2 text-sm font-semibold text-white hover:bg-[#004750] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Wand2 className="h-4 w-4" />
                        {creatingIndCodes ? 'Generating...' : 'Generate Codes'}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#475569] mb-1">
                          Paste Student Codes (one per line or comma-separated)
                        </label>
                        <textarea
                          rows={4}
                          required
                          value={indPasteText}
                          onChange={(e) => setIndPasteText(e.target.value)}
                          placeholder={'STU-7A-01\nSTU-7A-02\nSTU-7A-03'}
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono uppercase text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          type="text"
                          value={indClass}
                          onChange={(e) => setIndClass(e.target.value)}
                          placeholder="Default Class (optional)"
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={indSection}
                          onChange={(e) => setIndSection(e.target.value.toUpperCase())}
                          placeholder="Section (optional)"
                          className="w-36 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm uppercase text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={creatingIndCodes}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#005A64] px-4 py-2 text-sm font-semibold text-white hover:bg-[#004750] disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <Plus className="h-4 w-4" />
                          {creatingIndCodes ? 'Adding...' : 'Add Pasted Codes'}
                        </button>
                      </div>
                    </div>
                  )}
                </form>

                {indMessage && (
                  <div className="mx-5 mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
                    {indMessage}
                  </div>
                )}

                {individualCodes.length > 0 && (
                  <div className="px-5 pt-4 flex items-center justify-between gap-2">
                    <span className="text-xs text-[#64748B] font-mono tabular-nums">
                      {individualCodes.filter((c) => !c.claimedByUid).length} available ·{' '}
                      {individualCodes.filter((c) => Boolean(c.claimedByUid)).length} claimed
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyAllAvailableIndividualCodes()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      {copiedAllAvailable ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedAllAvailable ? 'Copied Available Codes' : 'Copy All Available'}
                    </button>
                  </div>
                )}

                {individualCodes.length === 0 ? (
                  <div className="p-6 text-sm text-[#64748B]">
                    No individual student codes created yet.
                  </div>
                ) : (
                  <div className="mt-3 overflow-x-auto max-h-[360px] overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-white">
                        <tr className="border-y border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                          <th className="py-2.5 px-5">Student Code</th>
                          <th className="py-2.5 px-4">Class / Sec</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] text-sm">
                        {individualCodes.map((c) => (
                          <tr key={c.code} className="hover:bg-[#F8FAFC]">
                            <td className="py-2.5 px-5 font-mono font-semibold text-[#0F172A]">
                              {c.code}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-[#64748B]">
                              {c.className || 'Any'} {c.section ? `· ${c.section}` : ''}
                            </td>
                            <td className="py-2.5 px-4 text-xs">
                              {c.claimedByUid ? (
                                <span className="font-medium text-[#005A64]">
                                  Claimed by {c.claimedByName || 'Student'}
                                </span>
                              ) : c.active ? (
                                <span className="text-emerald-700 font-medium">Available</span>
                              ) : (
                                <span className="text-amber-700 font-medium">Paused</span>
                              )}
                            </td>
                            <td className="py-2.5 px-5 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => void handleCopyText(c.code, c.code)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                              >
                                {copiedCodeId === c.code ? 'Copied' : 'Copy'}
                              </button>
                              {confirmDeleteCode === c.code ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteCode(c.code)}
                                  className="inline-flex items-center rounded-md bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCode(c.code)}
                                  aria-label={`Delete ${c.code}`}
                                  className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-white p-1 text-[#64748B] hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* 3. School Code Pattern Rule (Optional Regex) */}
              <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                <div className="p-5 border-b border-[#E2E8F0] flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold text-[#0F172A] font-['Outfit',sans-serif]">
                      3. School Code Pattern Rule (Optional)
                    </h2>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      Accept any student ID matching a pattern (like{' '}
                      <span className="font-mono">TB-[6-9][A-D]-[0-9]{'{2}'}</span>) without
                      pre-creating individual rows. Each matched code can still only be registered
                      once.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#334155] cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={patternEnabled}
                      onChange={(e) => setPatternEnabled(e.target.checked)}
                      className="h-4 w-4 accent-[#005A64]"
                    />
                    {patternEnabled ? 'Enabled' : 'Disabled'}
                  </label>
                </div>

                <form onSubmit={handleSavePattern} className="p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#475569] mb-1">
                        Pattern (Regular Expression)
                      </label>
                      <input
                        type="text"
                        value={patternRegex}
                        onChange={(e) => setPatternRegex(e.target.value)}
                        placeholder="TB-[6-9][A-D]-[0-9]{2}"
                        className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#475569] mb-1">
                        Example Code Shown to Students
                      </label>
                      <input
                        type="text"
                        value={patternExample}
                        onChange={(e) => setPatternExample(e.target.value.toUpperCase())}
                        placeholder="TB-7A-01"
                        className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono uppercase text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Student Hint Text
                    </label>
                    <input
                      type="text"
                      value={patternHint}
                      onChange={(e) => setPatternHint(e.target.value)}
                      placeholder="Enter your school lab ID (e.g. TB-7A-01)"
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                    />
                  </div>

                  {/* Live Pattern Tester */}
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                    <span className="text-xs font-semibold text-[#475569] whitespace-nowrap">
                      Test a Code:
                    </span>
                    <input
                      type="text"
                      value={patternTestInput}
                      onChange={(e) => setPatternTestInput(e.target.value.toUpperCase())}
                      placeholder="Type a sample code..."
                      className="flex-1 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm font-mono uppercase text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                    />
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${
                        !patternTestResult.validRegex
                          ? 'text-red-600'
                          : patternTestResult.matched
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {!patternTestResult.validRegex
                        ? 'Invalid regex syntax'
                        : patternTestResult.matched
                          ? `Match (${patternTestResult.candidate})`
                          : 'Does not match'}
                    </span>
                  </div>

                  {patternMessage && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
                      {patternMessage}
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingPattern}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#005A64] px-4 py-2 text-sm font-semibold text-white hover:bg-[#004750] disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4" />
                      {savingPattern ? 'Saving Pattern...' : 'Save Pattern Rule'}
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 3: CO-TEACHERS ALLOWLIST                                      */}
          {/* ================================================================= */}
          {navTab === 'teachers' && (
            <div className="space-y-6">
              {teachersError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {teachersError}
                </div>
              )}

              <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                <div className="p-5 border-b border-[#E2E8F0]">
                  <h2 className="text-base font-bold text-[#0F172A] font-['Outfit',sans-serif]">
                    Authorized Teachers
                  </h2>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Only Google accounts listed here can access the Teacher Console, view all
                    student work, or manage registration codes.
                  </p>
                </div>

                <form
                  onSubmit={handleAddCoTeacher}
                  className="p-5 bg-[#F8FAFC] border-b border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Co-Teacher Google Email
                    </label>
                    <input
                      type="email"
                      required
                      value={newTeacherEmail}
                      onChange={(e) => setNewTeacherEmail(e.target.value)}
                      placeholder="colleague@school.edu"
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Teacher Name
                    </label>
                    <input
                      type="text"
                      value={newTeacherName}
                      onChange={(e) => setNewTeacherName(e.target.value)}
                      placeholder="e.g. Ms. Sharma"
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#005A64] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={addingTeacher}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#005A64] px-4 py-2 text-sm font-semibold text-white hover:bg-[#004750] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <UserPlus className="h-4 w-4" />
                    {addingTeacher ? 'Adding...' : 'Add Co-Teacher'}
                  </button>
                </form>

                {teacherMessage && (
                  <div className="mx-5 mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
                    {teacherMessage}
                  </div>
                )}

                <div className="divide-y divide-[#E2E8F0]">
                  {/* Permanent Lead Teacher Row */}
                  <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A]">
                        Lead Teacher (Primary Admin)
                      </div>
                      <div className="text-xs font-mono text-[#64748B] truncate">
                        {LEAD_TEACHER_EMAIL}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#005A64] shrink-0">
                      Permanent Access
                    </span>
                  </div>

                  {loadingTeachers ? (
                    <div className="p-5 text-sm text-[#64748B]">Loading co-teachers...</div>
                  ) : (
                    coTeachers.map((t) => (
                      <div
                        key={t.emailKey}
                        className="px-5 py-3.5 flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0F172A] truncate">
                            {t.displayName}
                          </div>
                          <div className="text-xs font-mono text-[#64748B] truncate">
                            {t.email}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {confirmRemoveTeacher === t.emailKey ? (
                            <button
                              type="button"
                              onClick={() => void handleRemoveCoTeacher(t.emailKey)}
                              className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                            >
                              Confirm Remove
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveTeacher(t.emailKey)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#64748B] hover:text-red-600 hover:border-red-200 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </main>

      {/* Full-Screen Read-Only Work Inspector & Grader */}
      {selectedStudent && inspectedItem && (
        <TeacherWorkInspector
          student={selectedStudent}
          item={inspectedItem}
          teacherEmail={teacherEmail}
          onClose={() => setInspectedItem(null)}
          onFeedbackSaved={(update) => {
            if (update.itemKind === 'project') {
              setStudentProjects((prev) =>
                prev.map((p) =>
                  p.id === update.itemId
                    ? {
                        ...p,
                        teacherGrade: update.teacherGrade,
                        teacherRemark: update.teacherRemark,
                        reviewedBy: update.reviewedBy,
                        reviewedAt: update.reviewedAt,
                      }
                    : p,
                ),
              );
              setInspectedItem((prev) =>
                prev && prev.kind === 'project' && prev.project.id === update.itemId
                  ? {
                      kind: 'project',
                      project: {
                        ...prev.project,
                        teacherGrade: update.teacherGrade,
                        teacherRemark: update.teacherRemark,
                        reviewedBy: update.reviewedBy,
                        reviewedAt: update.reviewedAt,
                      },
                    }
                  : prev,
              );
            } else {
              setStudentCircuits((prev) =>
                prev.map((c) =>
                  c.id === update.itemId
                    ? {
                        ...c,
                        teacherGrade: update.teacherGrade,
                        teacherRemark: update.teacherRemark,
                        reviewedBy: update.reviewedBy,
                        reviewedAt: update.reviewedAt,
                      }
                    : c,
                ),
              );
              setInspectedItem((prev) =>
                prev && prev.kind === 'circuit' && prev.circuit.id === update.itemId
                  ? {
                      kind: 'circuit',
                      circuit: {
                        ...prev.circuit,
                        teacherGrade: update.teacherGrade,
                        teacherRemark: update.teacherRemark,
                        reviewedBy: update.reviewedBy,
                        reviewedAt: update.reviewedAt,
                      },
                    }
                  : prev,
              );
            }
          }}
        />
      )}
    </div>
  );
}
