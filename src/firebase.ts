import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { BoardId, SavedProject } from './arduino/types';
import type {
  SavedCircuit,
  StudentPart,
  StudentWire,
} from './components/workbench3d/studentCircuitTypes';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  await ensureUserAccount(result.user);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function sanitizeDisplayName(rawName: string | null | undefined): string {
  const trimmed = (rawName ?? '').trim();
  if (!trimmed) return 'Student Maker';
  return trimmed.slice(0, 80);
}

function sanitizeId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `proj_${Date.now()}`;
}

function sanitizeWorkspaceJson(state: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  const cloned = JSON.parse(JSON.stringify(state ?? {})) as Record<string, unknown>;
  if (cloned.blocks !== undefined) {
    clean.blocks = cloned.blocks;
  }
  if (cloned.variables !== undefined) {
    clean.variables = cloned.variables;
  }
  return clean;
}

export function formatFirebaseUserError(error: unknown): {
  title: string;
  message: string;
} {
  const raw = error instanceof Error ? error.message : String(error ?? 'Unknown error');

  let innerMessage = raw;
  let opPath: string | null = null;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      innerMessage = parsed.error;
      opPath = parsed.path ?? null;
    }
  } catch {
    // Not a JSON FirestoreErrorInfo string
  }

  const lower = innerMessage.toLowerCase();

  if (lower.includes('auth/popup-closed-by-user') || lower.includes('auth/cancelled-popup-request')) {
    return {
      title: 'Sign-In Cancelled',
      message: 'The Google Sign-In popup was closed before finishing. Click Try Again whenever you are ready.',
    };
  }
  if (lower.includes('auth/popup-blocked')) {
    return {
      title: 'Popup Blocked',
      message: 'Your browser blocked the Google Sign-In popup. Allow popups for this site and click Try Again.',
    };
  }
  if (lower.includes('auth/network-request-failed') || lower.includes('client is offline')) {
    return {
      title: 'Network Connection Issue',
      message: 'Could not reach Google / Cloud Firestore. Check your internet connection and try again.',
    };
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return {
      title: 'Account & Database Permissions',
      message: opPath
        ? `Could not access ${opPath}: ${innerMessage}. Please click Try Again or sign out and back in.`
        : `Cloud database permission error: ${innerMessage}. Please click Try Again.`,
    };
  }

  return {
    title: 'Sign-In & Cloud Sync Error',
    message: innerMessage || 'Something went wrong while connecting to your account.',
  };
}

const inFlightEnsureUser = new Map<string, Promise<void>>();

export async function ensureUserAccount(user: User): Promise<void> {
  const existingPromise = inFlightEnsureUser.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async () => {
    const path = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    const displayName = sanitizeDisplayName(user.displayName || user.email?.split('@')[0]);

    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const data = snap.data();
        const isClean =
          data.uid === user.uid &&
          Boolean(data.createdAt) &&
          !('email' in data) &&
          !('photoURL' in data);

        if (isClean) {
          await updateDoc(userRef, {
            displayName,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(userRef, {
            uid: user.uid,
            displayName,
            createdAt: data.createdAt ?? serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      inFlightEnsureUser.delete(user.uid);
    }
  })();

  inFlightEnsureUser.set(user.uid, task);
  return task;
}

export async function saveCloudProject(
  user: User,
  input: {
    id?: string;
    name: string;
    boardId: BoardId;
    workspaceJson: Record<string, unknown>;
  },
): Promise<string> {
  const projectId = sanitizeId(
    input.id ?? `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  );
  const projectName = (input.name.trim() || 'Untitled Sketch').slice(0, 80);
  const cleanWorkspace = sanitizeWorkspaceJson(input.workspaceJson);
  const path = `users/${user.uid}/projects/${projectId}`;
  const projectRef = doc(db, 'users', user.uid, 'projects', projectId);

  try {
    const existingSnap = await getDoc(projectRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      const hasLegacyFields =
        'workspaceState' in existingData || !existingData.createdAt || !existingData.workspaceJson;
      if (hasLegacyFields) {
        await setDoc(projectRef, {
          id: projectId,
          ownerUid: existingData.ownerUid ?? user.uid,
          name: projectName,
          boardId: input.boardId,
          workspaceJson: cleanWorkspace,
          createdAt: existingData.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(projectRef, {
          name: projectName,
          boardId: input.boardId,
          workspaceJson: cleanWorkspace,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(projectRef, {
        id: projectId,
        ownerUid: user.uid,
        name: projectName,
        boardId: input.boardId,
        workspaceJson: cleanWorkspace,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return projectId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function renameCloudProject(
  user: User,
  projectId: string,
  newName: string,
): Promise<void> {
  const safeId = sanitizeId(projectId);
  const cleanName = (newName.trim() || 'Untitled Sketch').slice(0, 80);
  const path = `users/${user.uid}/projects/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', user.uid, 'projects', safeId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function duplicateCloudProject(
  user: User,
  source: SavedProject,
): Promise<string> {
  const copyName = `Copy of ${source.name}`.slice(0, 80);
  return saveCloudProject(user, {
    name: copyName,
    boardId: source.boardId,
    workspaceJson: source.workspaceState,
  });
}

export async function deleteCloudProject(user: User, projectId: string): Promise<void> {
  const safeId = sanitizeId(projectId);
  const path = `users/${user.uid}/projects/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'projects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function bulkDeleteCloudProjects(
  user: User,
  projectIds: string[],
): Promise<void> {
  if (projectIds.length === 0) return;
  const path = `users/${user.uid}/projects`;
  try {
    const batch = writeBatch(db);
    for (const id of projectIds) {
      const safeId = sanitizeId(id);
      batch.delete(doc(db, 'users', user.uid, 'projects', safeId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudProjects(
  uid: string,
  onProjects: (projects: SavedProject[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const path = `users/${uid}/projects`;
  const projectsQuery = query(collection(db, 'users', uid, 'projects'));

  return onSnapshot(
    projectsQuery,
    (snapshot) => {
      const items: SavedProject[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const updatedRaw = data.updatedAt;
        const createdRaw = data.createdAt;
        const updatedMs =
          updatedRaw instanceof Timestamp ? updatedRaw.toMillis() : Date.now();
        const createdMs =
          createdRaw instanceof Timestamp ? createdRaw.toMillis() : updatedMs;
        const reviewedRaw = data.reviewedAt;
        const reviewedMs =
          reviewedRaw instanceof Timestamp ? reviewedRaw.toMillis() : undefined;
        return {
          id: String(data.id ?? docSnap.id),
          name: String(data.name ?? 'Untitled Sketch'),
          boardId: (data.boardId as BoardId) || 'uno-hc05',
          workspaceState:
            ((data.workspaceJson ?? data.workspaceState) as Record<string, unknown>) || {},
          createdAt: createdMs,
          updatedAt: updatedMs,
          source: 'cloud',
          teacherGrade: typeof data.teacherGrade === 'string' ? data.teacherGrade : undefined,
          teacherRemark: typeof data.teacherRemark === 'string' ? data.teacherRemark : undefined,
          reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
          reviewedAt: reviewedMs,
        };
      });
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      onProjects(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );
}

// ============================================================================
// Build Mode 3D Circuits Cloud Persistence (/users/{uid}/circuits/{circuitId})
// ============================================================================

function sanitizeCircuitArray<T>(items: T[], maxItems: number): T[] {
  const safe = Array.isArray(items) ? items.slice(0, maxItems) : [];
  return JSON.parse(JSON.stringify(safe)) as T[];
}

export async function saveCloudCircuit(
  user: User,
  input: {
    id?: string;
    name: string;
    boardId: BoardId;
    bbCols: number;
    parts: StudentPart[];
    wires: StudentWire[];
  },
): Promise<string> {
  const circuitId = sanitizeId(
    input.id ?? `ckt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  );
  const circuitName = (input.name.trim() || 'Untitled Circuit').slice(0, 80);
  const safeCols = Math.max(30, Math.min(60, Math.round(input.bbCols || 30)));
  const safeParts = sanitizeCircuitArray(input.parts, 60);
  const safeWires = sanitizeCircuitArray(input.wires, 120);
  const path = `users/${user.uid}/circuits/${circuitId}`;
  const circuitRef = doc(db, 'users', user.uid, 'circuits', circuitId);

  try {
    const existingSnap = await getDoc(circuitRef);
    if (existingSnap.exists()) {
      await updateDoc(circuitRef, {
        name: circuitName,
        boardId: input.boardId,
        bbCols: safeCols,
        parts: safeParts,
        wires: safeWires,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(circuitRef, {
        id: circuitId,
        ownerUid: user.uid,
        name: circuitName,
        boardId: input.boardId,
        bbCols: safeCols,
        parts: safeParts,
        wires: safeWires,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return circuitId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function renameCloudCircuit(
  user: User,
  circuitId: string,
  newName: string,
): Promise<void> {
  const safeId = sanitizeId(circuitId);
  const cleanName = (newName.trim() || 'Untitled Circuit').slice(0, 80);
  const path = `users/${user.uid}/circuits/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', user.uid, 'circuits', safeId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudCircuit(user: User, circuitId: string): Promise<void> {
  const safeId = sanitizeId(circuitId);
  const path = `users/${user.uid}/circuits/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'circuits', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudCircuits(
  uid: string,
  onCircuits: (circuits: SavedCircuit[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const path = `users/${uid}/circuits`;
  const circuitsQuery = query(collection(db, 'users', uid, 'circuits'));

  return onSnapshot(
    circuitsQuery,
    (snapshot) => {
      const items: SavedCircuit[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const updatedRaw = data.updatedAt;
        const createdRaw = data.createdAt;
        const updatedMs =
          updatedRaw instanceof Timestamp ? updatedRaw.toMillis() : Date.now();
        const createdMs =
          createdRaw instanceof Timestamp ? createdRaw.toMillis() : updatedMs;
        const reviewedRaw = data.reviewedAt;
        const reviewedMs =
          reviewedRaw instanceof Timestamp ? reviewedRaw.toMillis() : undefined;
        return {
          id: String(data.id ?? docSnap.id),
          name: String(data.name ?? 'Untitled Circuit'),
          boardId: (data.boardId as BoardId) || 'uno-hc05',
          bbCols:
            typeof data.bbCols === 'number'
              ? Math.max(30, Math.min(60, Math.round(data.bbCols)))
              : 30,
          parts: Array.isArray(data.parts) ? (data.parts as StudentPart[]) : [],
          wires: Array.isArray(data.wires) ? (data.wires as StudentWire[]) : [],
          createdAt: createdMs,
          updatedAt: updatedMs,
          source: 'cloud',
          teacherGrade: typeof data.teacherGrade === 'string' ? data.teacherGrade : undefined,
          teacherRemark: typeof data.teacherRemark === 'string' ? data.teacherRemark : undefined,
          reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
          reviewedAt: reviewedMs,
        };
      });
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      onCircuits(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    },
  );
}
