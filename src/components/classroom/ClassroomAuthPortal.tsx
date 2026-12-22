import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  GraduationCap,
  Home,
  KeyRound,
  LogIn,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  ClassroomAuthError,
  FIREBASE_AUTH_PROVIDERS_URL,
  normalizeCode,
  registerStudentWithCode,
  signInStudentWithCodeAndPin,
  signInTeacherWithGoogle,
} from '../../classroom/classroomService';
import type { StudentProfile } from '../../classroom/classroomTypes';

interface ClassroomAuthPortalProps {
  initialRoleTab?: 'student' | 'teacher';
  googleBusy?: boolean;
  onGoogleSignIn?: () => Promise<void> | void;
  onBackToLanding: () => void;
  onEnterGuestMode: () => void;
  onStudentAuthenticated: (profile: StudentProfile) => void;
  onTeacherAuthenticated: () => void;
}

export function ClassroomAuthPortal({
  initialRoleTab = 'student',
  googleBusy = false,
  onGoogleSignIn,
  onBackToLanding,
  onEnterGuestMode,
  onStudentAuthenticated,
  onTeacherAuthenticated,
}: ClassroomAuthPortalProps) {
  const [roleTab, setRoleTab] = useState<'student' | 'teacher'>(initialRoleTab);
  const [studentMode, setStudentMode] = useState<'register' | 'login'>('register');

  useEffect(() => {
    setRoleTab(initialRoleTab);
  }, [initialRoleTab]);

  // Registration form fields
  const [regCode, setRegCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [regPin, setRegPin] = useState('');
  const [showRegPin, setShowRegPin] = useState(false);

  // Returning student login fields
  const [loginId, setLoginId] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [showLoginPin, setShowLoginPin] = useState(false);

  // Submission & confirmation state
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsEmailPasswordSetup, setNeedsEmailPasswordSetup] = useState(false);
  const [newlyRegistered, setNewlyRegistered] = useState<StudentProfile | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNeedsEmailPasswordSetup(false);
    setBusy(true);

    try {
      const profile = await registerStudentWithCode({
        registrationCode: regCode,
        displayName: fullName,
        className,
        section,
        rollNumber,
        pin: regPin,
      });
      setNewlyRegistered(profile);
    } catch (err) {
      if (err instanceof ClassroomAuthError) {
        if (err.code === 'EMAIL_PASSWORD_DISABLED') {
          setNeedsEmailPasswordSetup(true);
        }
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Could not complete registration.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStudentLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNeedsEmailPasswordSetup(false);
    setBusy(true);

    try {
      const profile = await signInStudentWithCodeAndPin(loginId, loginPin);
      onStudentAuthenticated(profile);
    } catch (err) {
      if (err instanceof ClassroomAuthError) {
        if (err.code === 'EMAIL_PASSWORD_DISABLED') {
          setNeedsEmailPasswordSetup(true);
        }
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Could not sign in.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTeacherGoogleSignIn = async () => {
    setErrorMsg(null);
    setNeedsEmailPasswordSetup(false);
    setBusy(true);
    try {
      await signInTeacherWithGoogle();
      onTeacherAuthenticated();
    } catch (err) {
      if (err instanceof ClassroomAuthError) {
        setErrorMsg(err.message);
      } else {
        const msg = err instanceof Error ? err.message : 'Google Sign-In did not complete.';
        if (!msg.toLowerCase().includes('popup-closed-by-user')) {
          setErrorMsg(msg);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLoginId = async (idText: string) => {
    try {
      await navigator.clipboard.writeText(idText);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard blocked in iframe
    }
  };

  return (
    <div className="min-h-[100dvh] lg:min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Studio Header Bar (matches Coding Studio #005F6B / 52px) */}
      <header className="h-[52px] shrink-0 bg-[#005F6B] border-b border-[#004650] px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] bg-[#004E58] hover:bg-[#00444D] border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Home</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-[6px] bg-[#00878F] border border-white/20 flex items-center justify-center text-white shrink-0">
              <Cpu className="w-4 h-4" />
            </div>
            <span className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap truncate">
              TinkerBlocks
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onEnterGuestMode}
          className="px-2.5 sm:px-3 py-1.5 rounded-[6px] bg-[#004E58] hover:bg-[#00444D] border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          Guest Sandbox
        </button>
      </header>

      {/* Centered Focused Sign-In Card */}
      <main className="flex-1 flex items-center justify-center p-3.5 sm:p-6">
        <div className="w-full max-w-[460px] bg-white border border-[#CBD5E1] rounded-[6px] overflow-hidden shadow-xs">
          {/* Card Top Role Switcher Strip (matches Coding Studio segmented control) */}
          {!newlyRegistered && (
            <div className="bg-[#005F6B] px-4 py-3 border-b border-[#004650]">
              <div className="grid grid-cols-2 p-0.5 rounded-[6px] bg-[#00414A] border border-white/15 gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('student');
                    setErrorMsg(null);
                    setNeedsEmailPasswordSetup(false);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-[5px] transition-colors cursor-pointer whitespace-nowrap ${
                    roleTab === 'student'
                      ? 'bg-white text-[#005F6B] shadow-xs'
                      : 'text-white/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <GraduationCap className="w-4 h-4 shrink-0" />
                  <span>Student Access</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('teacher');
                    setErrorMsg(null);
                    setNeedsEmailPasswordSetup(false);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-[5px] transition-colors cursor-pointer whitespace-nowrap ${
                    roleTab === 'teacher'
                      ? 'bg-white text-[#005F6B] shadow-xs'
                      : 'text-white/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Teacher Login</span>
                </button>
              </div>
            </div>
          )}

          <div className="p-5 sm:p-6">
            {newlyRegistered ? (
              /* Concise Registration Complete Card */
              <div className="space-y-5">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#16A34A]">
                    <Check className="w-4 h-4" />
                    <span>Registered</span>
                  </div>
                  <h1 className="font-display text-xl font-bold text-[#0F172A]">
                    {newlyRegistered.displayName}
                  </h1>
                  <p className="text-xs text-[#64748B]">
                    Class {newlyRegistered.className} · Sec {newlyRegistered.section} · Roll{' '}
                    <span className="font-mono tabular-nums">{newlyRegistered.rollNumber}</span>
                  </p>
                </div>

                <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-[6px] p-4 space-y-2">
                  <div className="text-xs font-semibold text-[#475569]">Your Student Login ID</div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-2xl font-bold tracking-wider text-[#005F6B] tabular-nums">
                      {newlyRegistered.studentLoginId}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyLoginId(newlyRegistered.studentLoginId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-white border border-[#CBD5E1] rounded-[6px] hover:bg-[#F1F5F9] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedId ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy ID</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStudentAuthenticated(newlyRegistered)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[6px] bg-[#005F6B] hover:bg-[#004E58] text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  <span>Enter Workspace</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {errorMsg && (
                  <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-[6px] p-3.5 text-xs text-[#991B1B] space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                      <p className="leading-snug">{errorMsg}</p>
                    </div>
                    {needsEmailPasswordSetup && (
                      <div className="pl-6 text-[11px] text-[#7F1D1D]">
                        Enable <strong>Email/Password</strong> once in{' '}
                        <a
                          href={FIREBASE_AUTH_PROVIDERS_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline font-semibold text-[#991B1B]"
                        >
                          Firebase Auth Providers
                        </a>
                        .
                      </div>
                    )}
                  </div>
                )}

                {roleTab === 'student' ? (
                  <div className="space-y-4">
                    {/* Compact Sub-Mode Tabs */}
                    <div className="flex items-center gap-5 border-b border-[#E2E8F0]">
                      <button
                        type="button"
                        onClick={() => {
                          setStudentMode('register');
                          setErrorMsg(null);
                        }}
                        className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                          studentMode === 'register'
                            ? 'border-[#005F6B] text-[#005F6B]'
                            : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        Join with Code
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStudentMode('login');
                          setErrorMsg(null);
                        }}
                        className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                          studentMode === 'login'
                            ? 'border-[#005F6B] text-[#005F6B]'
                            : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        Returning Student
                      </button>
                    </div>

                    {studentMode === 'register' ? (
                      <form onSubmit={(e) => void handleRegisterSubmit(e)} className="space-y-3.5">
                        <div>
                          <label
                            htmlFor="student-reg-code"
                            className="block text-xs font-semibold text-[#334155] mb-1"
                          >
                            Registration Code
                          </label>
                          <input
                            id="student-reg-code"
                            type="text"
                            required
                            autoComplete="off"
                            placeholder="e.g. 7A-LAB or TB-7A-01"
                            value={regCode}
                            onChange={(e) => setRegCode(normalizeCode(e.target.value))}
                            className="w-full px-3 py-2.5 sm:py-2 rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white font-mono text-base sm:text-sm uppercase tracking-wider text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#005F6B]/25 focus:border-[#005F6B]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="student-full-name"
                            className="block text-xs font-semibold text-[#334155] mb-1"
                          >
                            Full Name
                          </label>
                          <input
                            id="student-full-name"
                            type="text"
                            required
                            maxLength={80}
                            placeholder="e.g. Aarav Sharma"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className="w-full px-3 py-2.5 sm:py-2 rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#005F6B]/25 focus:border-[#005F6B]"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                          <div>
                            <label
                              htmlFor="student-class"
                              className="block text-xs font-semibold text-[#334155] mb-1"
                            >
                              Class
                            </label>
                            <input
                              id="student-class"
                              type="text"
                              required
                              maxLength={32}
                              placeholder="Grade 7"
                              value={className}
                              onChange={(e) => setClassName(e.target.value)}
                              className="w-full px-2.5 py-2.5 sm:py-2 rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#005F6B]/25 focus:border-[#005F6B]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="student-section"
                              className="block text-xs font-semibold text-[#334155] mb-1"
                            >
                              Section
                            </label>
                            <input
                              id="student-section"
                              type="text"
                              required
                              maxLength={16}
                              placeholder="A"
                              value={section}
                              onChange={(e) => setSection(e.target.value.toUpperCase())}
                              className="w-full px-2.5 py-2.5 sm:py-2 rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#005F6B]/25 focus:border-[#005F6B]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="student-roll"
                              className="block text-xs font-semibold text-[#334155] mb-1"
                            >
                              Roll No.
                            </label>
                            <input
                              id="student-roll"
                              type="text"
                              required
                              maxLength={24}
                              placeholder="14"
                              value={rollNumber}
                              onChange={(e) => setRollNumber(e.target.value)}
                              className="w-full px-2.5 py-2.5 sm:py-2 rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white font-mono text-base sm:text-sm text-[#0F172A] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005F6B]/25 focus:border-[#005F6B]"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="student-reg-pin"
                            className="block text-xs font-semibold text-[#334155] mb-1"
                          >
                            6-Digit PIN
                          </label>
                          <div className="relative">
                            <input
                              id="student-reg-pin"
                              type={showRegPin ? 'text' : 'password'}
                              required
                              minLength={6}
                              maxLength={24}
                              placeholder="Choose a 6-digit PIN"
                              value={regPin}
                              onChange={(e) => setRegPin(e.target.value)}
                              className="w-full pl-3 pr-10 py-2.5 sm:py-2 rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white font-mono text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#005F6B]/25 focus:border-[#005F6B]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowRegPin((v) => !v)}
                              aria-label={showRegPin ? 'Hide PIN' : 'Show PIN'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                            >
                              {showRegPin ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[6px] bg-[#005F6B] hover:bg-[#004E58] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                        >
                          <UserPlus className="w-4 h-4" />
                          <span>{busy ? 'Registering...' : 'Register & Enter'}</span>
                        </button>
                      </form>
                    ) : (
                      <form
                        onSubmit={(e) => void handleStudentLoginSubmit(e)}
                        className="space-y-3.5"
                      >
                        <div>
                          <label
                            htmlFor="student-login-id"
                            className="block text-xs font-semibold text-[#334155] mb-1"
                          >
                            Student Login ID
                          </label>
                          <input
                            id="student-login-id"
                            type="text"
                            required
                            autoComplete="username"
                            placeholder="e.g. 7A-14 or TB-7A-01"
                            value={loginId}
                            onChange={(e) => setLoginId(normalizeCode(e.target.value))}
                            className="w-full px-3 py-2.5 sm:py-2 rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white font-mono text-base sm:text-sm uppercase tracking-wider text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#005F6B]/25 focus:border-[#005F6B]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="student-login-pin"
                            className="block text-xs font-semibold text-[#334155] mb-1"
                          >
                            PIN
                          </label>
                          <div className="relative">
                            <input
                              id="student-login-pin"
                              type={showLoginPin ? 'text' : 'password'}
                              required
                              minLength={6}
                              autoComplete="current-password"
                              placeholder="Enter your PIN"
                              value={loginPin}
                              onChange={(e) => setLoginPin(e.target.value)}
                              className="w-full pl-3 pr-10 py-2.5 sm:py-2 rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white font-mono text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#005F6B]/25 focus:border-[#005F6B]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowLoginPin((v) => !v)}
                              aria-label={showLoginPin ? 'Hide PIN' : 'Show PIN'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                            >
                              {showLoginPin ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[6px] bg-[#005F6B] hover:bg-[#004E58] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                        >
                          <KeyRound className="w-4 h-4" />
                          <span>{busy ? 'Signing in...' : 'Sign In'}</span>
                        </button>
                      </form>
                    )}

                    {onGoogleSignIn && (
                      <div className="pt-1 space-y-3">
                        <div className="flex items-center gap-3 text-[11px] font-medium text-[#94A3B8]">
                          <div className="h-px flex-1 bg-[#E2E8F0]" />
                          <span>or</span>
                          <div className="h-px flex-1 bg-[#E2E8F0]" />
                        </div>
                        <button
                          type="button"
                          disabled={busy || googleBusy}
                          onClick={() => void onGoogleSignIn()}
                          className="w-full min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[6px] border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] disabled:opacity-60 text-[#0F172A] text-sm font-semibold transition-colors cursor-pointer"
                        >
                          <LogIn className="w-4 h-4 text-[#005F6B]" />
                          <span>
                            {googleBusy
                              ? 'Opening Google Sign-In...'
                              : 'Continue with Google'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Minimal Teacher Login Panel */
                  <div className="space-y-4 py-1">
                    <div>
                      <h1 className="font-display text-lg font-bold text-[#0F172A]">
                        Teacher Sign In
                      </h1>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        Sign in with your authorized Google account.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTeacherGoogleSignIn()}
                      className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[6px] bg-[#005F6B] hover:bg-[#004E58] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>{busy ? 'Signing in...' : 'Sign in with Google'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
