import {
  createUserWithEmailAndPassword,
  deleteUser,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { BoardId, SavedProject } from '../arduino/types';
import type {
  SavedCircuit,
  StudentPart,
  StudentWire,
} from '../components/workbench3d/studentCircuitTypes';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  LEAD_TEACHER_EMAIL,
  type ActivityEvent,
  type ActivityKind,
  type CodePatternConfig,
  type RegistrationCode,
  type RegistrationCodeType,
  type StudentProfile,
  type StudentRegistrationInput,
  type TeacherAllowlistEntry,
} from './classroomTypes';

export const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

export class ClassroomAuthError extends Error {
  code:
    | 'EMAIL_PASSWORD_DISABLED'
    | 'INVALID_CODE'
    | 'CODE_ALREADY_CLAIMED'
    | 'CODE_FULL'
    | 'CODE_INACTIVE'
    | 'LOGIN_ID_TAKEN'
    | 'INVALID_CREDENTIALS'
    | 'INVALID_INPUT'
    | 'NOT_A_TEACHER'
    | 'UNKNOWN';

  constructor(code: ClassroomAuthError['code'], message: string) {
    super(message);
    this.name = 'ClassroomAuthError';
    this.code = code;
  }
}

export function normalizeEmailKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .slice(0, 128);
}

export function normalizeCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 48);
}

export function studentLoginIdToSyntheticEmail(loginId: string): string {
  const clean = normalizeCode(loginId).toLowerCase();
  return `${clean}@students.tinkerblocks.app`;
}

export function buildClassRollLoginId(
  className: string,
  section: string,
  rollNumber: string,
): string {
  const c = className
    .trim()
    .toUpperCase()
    .replace(/^GRADE\s*/i, '')
    .replace(/^CLASS\s*/i, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  const s = section
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  const r = rollNumber
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
  const base = `${c || 'CLS'}${s || 'A'}-${r || '01'}`;
  return normalizeCode(base).slice(0, 40);
}

function tsToMs(value: unknown, fallback = Date.now()): number {
  return value instanceof Timestamp ? value.toMillis() : fallback;
}

function mapStudentDoc(uid: string, data: Record<string, unknown>): StudentProfile {
  const createdAt = tsToMs(data.createdAt);
  const updatedAt = tsToMs(data.updatedAt, createdAt);
  return {
    uid: String(data.uid ?? uid),
    studentLoginId: String(data.studentLoginId ?? ''),
    displayName: String(data.displayName ?? 'Student'),
    className: String(data.className ?? ''),
    section: String(data.section ?? ''),
    rollNumber: String(data.rollNumber ?? ''),
    registrationCode: String(data.registrationCode ?? ''),
    codeType: (data.codeType as RegistrationCodeType) || 'class',
    projectCount: typeof data.projectCount === 'number' ? data.projectCount : 0,
    circuitCount: typeof data.circuitCount === 'number' ? data.circuitCount : 0,
    simulationRuns: typeof data.simulationRuns === 'number' ? data.simulationRuns : 0,
    completedChallengeIds: Array.isArray(data.completedChallengeIds)
      ? data.completedChallengeIds.filter((x): x is string => typeof x === 'string').slice(0, 20)
      : [],
    lastActiveAt: tsToMs(data.lastActiveAt, updatedAt),
    createdAt,
    updatedAt,
  };
}

// ============================================================================
// Teacher Authentication & Allowlist
// ============================================================================

export async function checkIsTeacher(user: User | null): Promise<boolean> {
  if (!user || !user.email || !user.emailVerified) return false;
  const lower = user.email.trim().toLowerCase();
  if (lower === LEAD_TEACHER_EMAIL) return true;

  const key = normalizeEmailKey(lower);
  const path = `teachers/${key}`;
  try {
    const snap = await getDoc(doc(db, 'teachers', key));
    if (!snap.exists()) return false;
    return snap.data().active === true;
  } catch {
    return false;
  }
}

export async function signInTeacherWithGoogle(): Promise<{
  user: User;
  isTeacher: boolean;
}> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  const allowed = await checkIsTeacher(result.user);
  if (!allowed) {
    const email = result.user.email ?? 'this Google account';
    await signOut(auth);
    throw new ClassroomAuthError(
      'NOT_A_TEACHER',
      `${email} is not on the teacher allowlist yet. Ask the Lead Teacher (${LEAD_TEACHER_EMAIL}) to add your email under Co-Teachers.`,
    );
  }
  return { user: result.user, isTeacher: true };
}

export async function fetchCoTeachers(): Promise<TeacherAllowlistEntry[]> {
  const path = 'teachers';
  try {
    const q = query(collection(db, 'teachers'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const createdAt = tsToMs(data.createdAt);
        return {
          emailKey: String(data.emailKey ?? d.id),
          email: String(data.email ?? ''),
          displayName: String(data.displayName ?? ''),
          addedBy: String(data.addedBy ?? ''),
          active: data.active === true,
          createdAt,
          updatedAt: tsToMs(data.updatedAt, createdAt),
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addCoTeacher(params: {
  email: string;
  displayName: string;
  addedBy: string;
}): Promise<TeacherAllowlistEntry> {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 120) {
    throw new ClassroomAuthError('INVALID_INPUT', 'Enter a valid Google email address.');
  }
  const emailKey = normalizeEmailKey(cleanEmail);
  const cleanName = (params.displayName.trim() || cleanEmail.split('@')[0]).slice(0, 80);
  const cleanAddedBy = params.addedBy.trim().toLowerCase().slice(0, 120);
  const path = `teachers/${emailKey}`;

  try {
    const ref = doc(db, 'teachers', emailKey);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        displayName: cleanName,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        emailKey,
        email: cleanEmail,
        displayName: cleanName,
        addedBy: cleanAddedBy,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const now = Date.now();
    return {
      emailKey,
      email: cleanEmail,
      displayName: cleanName,
      addedBy: cleanAddedBy,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeCoTeacher(emailKey: string): Promise<void> {
  const path = `teachers/${emailKey}`;
  try {
    await deleteDoc(doc(db, 'teachers', emailKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Registration Codes & Pattern Management (Teacher)
// ============================================================================

export async function fetchRegistrationCodesForTeacher(): Promise<RegistrationCode[]> {
  const path = 'registrationCodes';
  try {
    const q = query(collection(db, 'registrationCodes'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const createdAt = tsToMs(data.createdAt);
        return {
          code: String(data.code ?? d.id),
          type: data.type === 'individual' ? 'individual' : 'class',
          className: String(data.className ?? ''),
          section: String(data.section ?? ''),
          active: data.active === true,
          maxUses: typeof data.maxUses === 'number' ? data.maxUses : 1,
          usedCount: typeof data.usedCount === 'number' ? data.usedCount : 0,
          claimedByUid: String(data.claimedByUid ?? ''),
          claimedByName: String(data.claimedByName ?? ''),
          createdBy: String(data.createdBy ?? ''),
          createdAt,
          updatedAt: tsToMs(data.updatedAt, createdAt),
        } satisfies RegistrationCode;
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createClassJoinCode(params: {
  code: string;
  className: string;
  section: string;
  maxUses: number;
  createdBy: string;
}): Promise<RegistrationCode> {
  const code = normalizeCode(params.code);
  if (code.length < 2) {
    throw new ClassroomAuthError('INVALID_INPUT', 'Class code must be at least 2 letters or numbers.');
  }
  const safeMax = Math.max(1, Math.min(500, Math.round(params.maxUses || 60)));
  const cleanClass = params.className.trim().slice(0, 32);
  const cleanSection = params.section.trim().toUpperCase().slice(0, 16);
  const createdBy = params.createdBy.trim().toLowerCase().slice(0, 120);
  const path = `registrationCodes/${code}`;

  try {
    const ref = doc(db, 'registrationCodes', code);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new ClassroomAuthError('INVALID_INPUT', `Code "${code}" already exists.`);
    }
    await setDoc(ref, {
      code,
      type: 'class',
      className: cleanClass,
      section: cleanSection,
      active: true,
      maxUses: safeMax,
      usedCount: 0,
      claimedByUid: '',
      claimedByName: '',
      createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      code,
      type: 'class',
      className: cleanClass,
      section: cleanSection,
      active: true,
      maxUses: safeMax,
      usedCount: 0,
      claimedByUid: '',
      claimedByName: '',
      createdBy,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    if (error instanceof ClassroomAuthError) throw error;
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createIndividualCodesBatch(params: {
  codes: string[];
  className: string;
  section: string;
  createdBy: string;
}): Promise<{ created: string[]; skipped: string[] }> {
  const uniqueNormalized = Array.from(
    new Set(params.codes.map((c) => normalizeCode(c)).filter((c) => c.length >= 2)),
  ).slice(0, 100);

  if (uniqueNormalized.length === 0) {
    throw new ClassroomAuthError('INVALID_INPUT', 'Enter at least one valid code (letters, numbers, hyphens).');
  }

  const cleanClass = params.className.trim().slice(0, 32);
  const cleanSection = params.section.trim().toUpperCase().slice(0, 16);
  const createdBy = params.createdBy.trim().toLowerCase().slice(0, 120);
  const created: string[] = [];
  const skipped: string[] = [];

  try {
    const existingSnaps = await Promise.all(
      uniqueNormalized.map((code) => getDoc(doc(db, 'registrationCodes', code))),
    );
    const batch = writeBatch(db);
    existingSnaps.forEach((snap, idx) => {
      const code = uniqueNormalized[idx];
      if (snap.exists()) {
        skipped.push(code);
        return;
      }
      created.push(code);
      batch.set(doc(db, 'registrationCodes', code), {
        code,
        type: 'individual',
        className: cleanClass,
        section: cleanSection,
        active: true,
        maxUses: 1,
        usedCount: 0,
        claimedByUid: '',
        claimedByName: '',
        createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    if (created.length > 0) {
      await batch.commit();
    }
    return { created, skipped };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'registrationCodes');
  }
}

export async function toggleRegistrationCodeActive(code: string, active: boolean): Promise<void> {
  const clean = normalizeCode(code);
  const path = `registrationCodes/${clean}`;
  try {
    await updateDoc(doc(db, 'registrationCodes', clean), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRegistrationCode(code: string): Promise<void> {
  const clean = normalizeCode(code);
  const path = `registrationCodes/${clean}`;
  try {
    await deleteDoc(doc(db, 'registrationCodes', clean));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCodePatternConfig(): Promise<CodePatternConfig | null> {
  const path = 'codeSettings/pattern';
  try {
    const snap = await getDoc(doc(db, 'codeSettings', 'pattern'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      enabled: data.enabled === true,
      patternRegex: String(data.patternRegex ?? ''),
      exampleCode: String(data.exampleCode ?? ''),
      hintText: String(data.hintText ?? ''),
      defaultClass: String(data.defaultClass ?? ''),
      defaultSection: String(data.defaultSection ?? ''),
      updatedBy: String(data.updatedBy ?? ''),
      updatedAt: tsToMs(data.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function saveCodePatternConfig(params: {
  enabled: boolean;
  patternRegex: string;
  exampleCode: string;
  hintText: string;
  defaultClass: string;
  defaultSection: string;
  updatedBy: string;
}): Promise<CodePatternConfig> {
  const rawRegex = params.patternRegex.trim().slice(0, 120);
  if (!rawRegex) {
    throw new ClassroomAuthError('INVALID_INPUT', 'Enter a code pattern expression (for example: TB-[6-9][A-D]-[0-9]{2}).');
  }
  try {
    new RegExp(`^(?:${rawRegex})$`);
  } catch {
    throw new ClassroomAuthError('INVALID_INPUT', 'That pattern has a regular expression syntax error.');
  }

  const payload = {
    enabled: params.enabled,
    patternRegex: rawRegex,
    exampleCode: normalizeCode(params.exampleCode || ''),
    hintText: params.hintText.trim().slice(0, 160),
    defaultClass: params.defaultClass.trim().slice(0, 32),
    defaultSection: params.defaultSection.trim().toUpperCase().slice(0, 16),
    updatedBy: params.updatedBy.trim().toLowerCase().slice(0, 120),
    updatedAt: serverTimestamp(),
  };

  const path = 'codeSettings/pattern';
  try {
    const ref = doc(db, 'codeSettings', 'pattern');
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
    return {
      ...payload,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// Student Self-Registration & Returning Login (Code + Name + PIN)
// ============================================================================

async function cleanupTempAuthUser(user: User | null): Promise<void> {
  if (!user) return;
  try {
    await deleteUser(user);
  } catch {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  }
}

function classifyAuthError(err: unknown): ClassroomAuthError | null {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const combined = `${code} ${raw}`.toLowerCase();

  if (
    combined.includes('auth/operation-not-allowed') ||
    combined.includes('auth/configuration-not-found') ||
    combined.includes('admin-restricted-operation')
  ) {
    return new ClassroomAuthError(
      'EMAIL_PASSWORD_DISABLED',
      'Student code login needs the Email/Password sign-in method enabled once in Firebase Authentication.',
    );
  }
  if (
    combined.includes('auth/invalid-credential') ||
    combined.includes('auth/wrong-password') ||
    combined.includes('auth/user-not-found')
  ) {
    return new ClassroomAuthError(
      'INVALID_CREDENTIALS',
      'Student Login ID or 6-digit PIN did not match. Double-check your ID and PIN, or register with your class code first.',
    );
  }
  return null;
}

export async function registerStudentWithCode(
  input: StudentRegistrationInput,
): Promise<StudentProfile> {
  const code = normalizeCode(input.registrationCode);
  const displayName = input.displayName.trim().slice(0, 80);
  const className = input.className.trim().slice(0, 32);
  const section = input.section.trim().toUpperCase().slice(0, 16);
  const rollNumber = input.rollNumber.trim().slice(0, 24);
  const pin = input.pin.trim();

  if (code.length < 2) {
    throw new ClassroomAuthError('INVALID_INPUT', 'Enter the registration code from your teacher.');
  }
  if (displayName.length < 2) {
    throw new ClassroomAuthError('INVALID_INPUT', 'Enter your full name.');
  }
  if (!className || !section || !rollNumber) {
    throw new ClassroomAuthError('INVALID_INPUT', 'Enter your class, section, and roll number.');
  }
  if (pin.length < 6 || pin.length > 24) {
    throw new ClassroomAuthError(
      'INVALID_INPUT',
      'Choose a Student PIN with at least 6 digits or characters (for example: 246810).',
    );
  }

  const classRollId = buildClassRollLoginId(className, section, rollNumber);

  // Step 1: Establish an authenticated Firebase session to validate the code safely under Firestore rules.
  // Try the registration code itself first (natural login ID for individual & pattern codes);
  // if already in use (e.g. a shared class code or already-claimed individual code), fall back to classRollId.
  let activeUser: User | null = null;
  let usedCodeAsLoginId = false;

  try {
    const cred = await createUserWithEmailAndPassword(
      auth,
      studentLoginIdToSyntheticEmail(code),
      pin,
    );
    activeUser = cred.user;
    usedCodeAsLoginId = true;
  } catch (err) {
    const classified = classifyAuthError(err);
    if (classified) throw classified;

    const errCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    if (errCode !== 'auth/email-already-in-use') {
      throw new ClassroomAuthError(
        'UNKNOWN',
        err instanceof Error ? err.message : 'Could not start student registration.',
      );
    }

    // Try classRollId (for students joining via a shared class code already used by classmates)
    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        studentLoginIdToSyntheticEmail(classRollId),
        pin,
      );
      activeUser = cred.user;
      usedCodeAsLoginId = false;
    } catch (secondErr) {
      const classifiedSecond = classifyAuthError(secondErr);
      if (classifiedSecond) throw classifiedSecond;
      const secondCode =
        typeof secondErr === 'object' && secondErr !== null && 'code' in secondErr
          ? String((secondErr as { code?: unknown }).code)
          : '';
      if (secondCode === 'auth/email-already-in-use') {
        throw new ClassroomAuthError(
          'LOGIN_ID_TAKEN',
          `A student with ID "${classRollId}" (or code "${code}") is already registered. If that is you, switch to Returning Student Login and enter your PIN.`,
        );
      }
      throw new ClassroomAuthError(
        'UNKNOWN',
        secondErr instanceof Error ? secondErr.message : 'Could not register student account.',
      );
    }
  }

  // Step 2: Inspect the exact registration code (targeted getDoc; students can never list codes).
  let resolvedCodeType: RegistrationCodeType | null = null;
  let effectiveClassName = className;
  let effectiveSection = section;
  let codeDocData: Record<string, unknown> | null = null;

  try {
    const codeSnap = await getDoc(doc(db, 'registrationCodes', code));
    if (codeSnap.exists()) {
      const data = codeSnap.data();
      codeDocData = data;
      if (data.active !== true) {
        await cleanupTempAuthUser(activeUser);
        throw new ClassroomAuthError(
          'CODE_INACTIVE',
          `Registration code "${code}" is currently paused by your teacher.`,
        );
      }

      if (data.type === 'individual') {
        if (data.claimedByUid && String(data.claimedByUid).length > 0) {
          await cleanupTempAuthUser(activeUser);
          throw new ClassroomAuthError(
            'CODE_ALREADY_CLAIMED',
            `Individual code "${code}" has already been claimed. If you registered earlier, use Returning Student Login.`,
          );
        }
        resolvedCodeType = 'individual';
      } else if (data.type === 'class') {
        const used = typeof data.usedCount === 'number' ? data.usedCount : 0;
        const max = typeof data.maxUses === 'number' ? data.maxUses : 100;
        if (used >= max) {
          await cleanupTempAuthUser(activeUser);
          throw new ClassroomAuthError(
            'CODE_FULL',
            `Class code "${code}" has reached its student limit. Ask your teacher to raise the cap.`,
          );
        }
        resolvedCodeType = 'class';
      }

      if (typeof data.className === 'string' && data.className.trim() && !className) {
        effectiveClassName = data.className.trim();
      }
      if (typeof data.section === 'string' && data.section.trim() && !section) {
        effectiveSection = data.section.trim().toUpperCase();
      }
    } else {
      // Not in /registrationCodes -> check active Pattern Rule
      const patternSnap = await getDoc(doc(db, 'codeSettings', 'pattern'));
      if (patternSnap.exists() && patternSnap.data().enabled === true) {
        const patternRegex = String(patternSnap.data().patternRegex ?? '');
        let matched = false;
        try {
          matched = new RegExp(`^(?:${patternRegex})$`).test(code);
        } catch {
          matched = false;
        }
        if (matched) {
          const lockSnap = await getDoc(doc(db, 'claimedCodes', code));
          if (lockSnap.exists()) {
            await cleanupTempAuthUser(activeUser);
            throw new ClassroomAuthError(
              'CODE_ALREADY_CLAIMED',
              `Code "${code}" has already been registered. If it belongs to you, use Returning Student Login.`,
            );
          }
          resolvedCodeType = 'pattern';
        }
      }
    }

    if (!resolvedCodeType) {
      await cleanupTempAuthUser(activeUser);
      throw new ClassroomAuthError(
        'INVALID_CODE',
        `Code "${code}" was not recognized. Double-check the spelling or ask your teacher for your class or student code.`,
      );
    }

    // If this was the first student using a shared CLASS code and we temporarily created the Auth user
    // under the class code itself, swap to their personal classRollId so the class code stays clean.
    let finalLoginId = usedCodeAsLoginId ? code : classRollId;
    if (resolvedCodeType === 'class' && usedCodeAsLoginId) {
      await cleanupTempAuthUser(activeUser);
      try {
        const cred = await createUserWithEmailAndPassword(
          auth,
          studentLoginIdToSyntheticEmail(classRollId),
          pin,
        );
        activeUser = cred.user;
        finalLoginId = classRollId;
      } catch (swapErr) {
        const swapCode =
          typeof swapErr === 'object' && swapErr !== null && 'code' in swapErr
            ? String((swapErr as { code?: unknown }).code)
            : '';
        if (swapCode === 'auth/email-already-in-use') {
          throw new ClassroomAuthError(
            'LOGIN_ID_TAKEN',
            `Student ID "${classRollId}" is already registered. If that is you, switch to Returning Student Login.`,
          );
        }
        throw new ClassroomAuthError(
          'UNKNOWN',
          swapErr instanceof Error ? swapErr.message : 'Could not finalize student login ID.',
        );
      }
    }

    // Step 3: Commit atomic Firestore batch (StudentProfile + UserAccount + Code Claim/Increment)
    if (!activeUser) {
      throw new ClassroomAuthError('UNKNOWN', 'Authentication session was interrupted.');
    }

    await updateProfile(activeUser, { displayName }).catch(() => undefined);

    const uid = activeUser.uid;
    const batch = writeBatch(db);

    batch.set(doc(db, 'users', uid), {
      uid,
      displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'students', uid), {
      uid,
      studentLoginId: finalLoginId,
      displayName,
      className: effectiveClassName,
      section: effectiveSection,
      rollNumber,
      registrationCode: code,
      codeType: resolvedCodeType,
      projectCount: 0,
      circuitCount: 0,
      simulationRuns: 0,
      completedChallengeIds: [],
      lastActiveAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (resolvedCodeType === 'individual') {
      batch.update(doc(db, 'registrationCodes', code), {
        claimedByUid: uid,
        claimedByName: displayName,
        usedCount: 1,
        updatedAt: serverTimestamp(),
      });
    } else if (resolvedCodeType === 'class') {
      const currentUsed = typeof codeDocData?.usedCount === 'number' ? codeDocData.usedCount : 0;
      batch.update(doc(db, 'registrationCodes', code), {
        usedCount: currentUsed + 1,
        updatedAt: serverTimestamp(),
      });
    } else if (resolvedCodeType === 'pattern') {
      batch.set(doc(db, 'claimedCodes', code), {
        code,
        claimedByUid: uid,
        claimedByName: displayName,
        studentLoginId: finalLoginId,
        claimedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    const now = Date.now();
    return {
      uid,
      studentLoginId: finalLoginId,
      displayName,
      className: effectiveClassName,
      section: effectiveSection,
      rollNumber,
      registrationCode: code,
      codeType: resolvedCodeType,
      projectCount: 0,
      circuitCount: 0,
      simulationRuns: 0,
      completedChallengeIds: [],
      lastActiveAt: now,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    if (error instanceof ClassroomAuthError) throw error;
    await cleanupTempAuthUser(activeUser);
    handleFirestoreError(error, OperationType.WRITE, 'students');
  }
}

export async function signInStudentWithCodeAndPin(
  studentLoginId: string,
  pin: string,
): Promise<StudentProfile> {
  const cleanId = normalizeCode(studentLoginId);
  const cleanPin = pin.trim();
  if (cleanId.length < 2 || cleanPin.length < 6) {
    throw new ClassroomAuthError(
      'INVALID_INPUT',
      'Enter your Student Login ID (e.g. TB-7A-01 or 7A-14) and your 6-digit PIN.',
    );
  }

  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      studentLoginIdToSyntheticEmail(cleanId),
      cleanPin,
    );
    const profile = await getStudentProfile(cred.user.uid);
    if (!profile) {
      await signOut(auth);
      throw new ClassroomAuthError(
        'INVALID_CREDENTIALS',
        'No student workspace was found for this login ID. Please register with your class code first.',
      );
    }
    return profile;
  } catch (error) {
    if (error instanceof ClassroomAuthError) throw error;
    const classified = classifyAuthError(error);
    if (classified) throw classified;
    throw new ClassroomAuthError(
      'UNKNOWN',
      error instanceof Error ? error.message : 'Could not sign in.',
    );
  }
}

// ============================================================================
// Student Profile, Progress Counters & Activity Log
// ============================================================================

export async function getStudentProfile(uid: string): Promise<StudentProfile | null> {
  const path = `students/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'students', uid));
    if (!snap.exists()) return null;
    return mapStudentDoc(uid, snap.data());
  } catch {
    return null;
  }
}

export function subscribeStudentProfile(
  uid: string,
  onProfile: (profile: StudentProfile | null) => void,
  onError?: (err: Error) => void,
): () => void {
  const path = `students/${uid}`;
  return onSnapshot(
    doc(db, 'students', uid),
    (snap) => {
      if (!snap.exists()) {
        onProfile(null);
        return;
      }
      onProfile(mapStudentDoc(uid, snap.data()));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    },
  );
}

export async function updateStudentProgress(
  uid: string,
  patch: {
    projectCount?: number;
    circuitCount?: number;
    completedChallengeIds?: string[];
    incrementSimulationRuns?: boolean;
  },
): Promise<void> {
  const path = `students/${uid}`;
  const updates: Record<string, unknown> = {
    lastActiveAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.projectCount === 'number') {
    updates.projectCount = Math.max(0, Math.min(500, Math.round(patch.projectCount)));
  }
  if (typeof patch.circuitCount === 'number') {
    updates.circuitCount = Math.max(0, Math.min(500, Math.round(patch.circuitCount)));
  }
  if (Array.isArray(patch.completedChallengeIds)) {
    updates.completedChallengeIds = Array.from(new Set(patch.completedChallengeIds)).slice(0, 20);
  }
  if (patch.incrementSimulationRuns) {
    updates.simulationRuns = increment(1);
  }

  try {
    await updateDoc(doc(db, 'students', uid), updates);
  } catch {
    // Non-fatal if user is a teacher or non-enrolled Google account without /students/{uid}
  }
}

export async function logStudentActivity(
  uid: string,
  input: {
    kind: ActivityKind;
    title: string;
    detail: string;
    boardId: BoardId;
  },
): Promise<void> {
  const eventId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/activity/${eventId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activity', eventId), {
      id: eventId,
      ownerUid: uid,
      kind: input.kind,
      title: (input.title.trim() || 'Workspace update').slice(0, 100),
      detail: input.detail.trim().slice(0, 200),
      boardId: input.boardId,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Do not interrupt student coding if activity log write fails
  }
}

export async function fetchStudentActivity(
  uid: string,
  maxItems = 40,
): Promise<ActivityEvent[]> {
  const path = `users/${uid}/activity`;
  try {
    const q = query(collection(db, 'users', uid, 'activity'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          ownerUid: String(data.ownerUid ?? uid),
          kind: (data.kind as ActivityKind) || 'project_saved',
          title: String(data.title ?? ''),
          detail: String(data.detail ?? ''),
          boardId: (data.boardId as BoardId) || 'uno-hc05',
          createdAt: tsToMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============================================================================
// Teacher Roster, Portfolio Inspection & Grading
// ============================================================================

export async function fetchAllStudentsForTeacher(): Promise<StudentProfile[]> {
  const path = 'students';
  try {
    const q = query(collection(db, 'students'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapStudentDoc(d.id, d.data()))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchStudentPortfolioForTeacher(studentUid: string): Promise<{
  projects: SavedProject[];
  circuits: SavedCircuit[];
  activity: ActivityEvent[];
}> {
  const [projectsSnap, circuitsSnap, activity] = await Promise.all([
    getDocs(query(collection(db, 'users', studentUid, 'projects'), limit(100))).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${studentUid}/projects`);
    }),
    getDocs(query(collection(db, 'users', studentUid, 'circuits'), limit(100))).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${studentUid}/circuits`);
    }),
    fetchStudentActivity(studentUid, 50),
  ]);

  const projects: SavedProject[] = projectsSnap.docs
    .map((d) => {
      const data = d.data();
      const updatedAt = tsToMs(data.updatedAt);
      const createdAt = tsToMs(data.createdAt, updatedAt);
      return {
        id: String(data.id ?? d.id),
        name: String(data.name ?? 'Untitled Sketch'),
        boardId: (data.boardId as BoardId) || 'uno-hc05',
        workspaceState:
          ((data.workspaceJson ?? data.workspaceState) as Record<string, unknown>) || {},
        createdAt,
        updatedAt,
        source: 'cloud' as const,
        teacherGrade: typeof data.teacherGrade === 'string' ? data.teacherGrade : undefined,
        teacherRemark: typeof data.teacherRemark === 'string' ? data.teacherRemark : undefined,
        reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
        reviewedAt: data.reviewedAt instanceof Timestamp ? data.reviewedAt.toMillis() : undefined,
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const circuits: SavedCircuit[] = circuitsSnap.docs
    .map((d) => {
      const data = d.data();
      const updatedAt = tsToMs(data.updatedAt);
      const createdAt = tsToMs(data.createdAt, updatedAt);
      return {
        id: String(data.id ?? d.id),
        name: String(data.name ?? 'Untitled Circuit'),
        boardId: (data.boardId as BoardId) || 'uno-hc05',
        bbCols:
          typeof data.bbCols === 'number'
            ? Math.max(30, Math.min(60, Math.round(data.bbCols)))
            : 30,
        parts: Array.isArray(data.parts) ? (data.parts as StudentPart[]) : [],
        wires: Array.isArray(data.wires) ? (data.wires as StudentWire[]) : [],
        createdAt,
        updatedAt,
        source: 'cloud' as const,
        teacherGrade: typeof data.teacherGrade === 'string' ? data.teacherGrade : undefined,
        teacherRemark: typeof data.teacherRemark === 'string' ? data.teacherRemark : undefined,
        reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
        reviewedAt: data.reviewedAt instanceof Timestamp ? data.reviewedAt.toMillis() : undefined,
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);

  return { projects, circuits, activity };
}

export async function saveTeacherFeedback(params: {
  studentUid: string;
  itemKind: 'project' | 'circuit';
  itemId: string;
  teacherGrade: string;
  teacherRemark: string;
  teacherEmail: string;
}): Promise<void> {
  const sub = params.itemKind === 'project' ? 'projects' : 'circuits';
  const path = `users/${params.studentUid}/${sub}/${params.itemId}`;
  try {
    await updateDoc(doc(db, 'users', params.studentUid, sub, params.itemId), {
      teacherGrade: params.teacherGrade.trim().slice(0, 24),
      teacherRemark: params.teacherRemark.trim().slice(0, 500),
      reviewedBy: params.teacherEmail.trim().toLowerCase().slice(0, 120),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
