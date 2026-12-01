import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');

export {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
};

export const ADMIN_EMAIL = 'givilamer2@gmail.com';

export function isRootAdminEmail(email: string | null | undefined, verified = false): boolean {
  return Boolean(email && email.toLowerCase() === ADMIN_EMAIL && verified);
}

export function isAdminUser(
  user: User | null | undefined,
  promotedUids?: Set<string> | null,
): boolean {
  if (!user || user.isAnonymous) return false;
  if (isRootAdminEmail(user.email, Boolean(user.emailVerified))) return true;
  if (promotedUids && promotedUids.has(user.uid)) return true;
  return false;
}

const explicitRtdbUrl =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_FIREBASE_DATABASE_URL) ||
  (firebaseConfig as { databaseURL?: string }).databaseURL ||
  '';
export const configuredRtdbUrl = explicitRtdbUrl;

export let rtdb: Database | null = null;
if (configuredRtdbUrl && /^https:\/\/.+firebaseio\.com|^https:\/\/.+firebasedatabase\.app/i.test(configuredRtdbUrl)) {
  try {
    rtdb = getDatabase(app, configuredRtdbUrl);
  } catch {
    rtdb = null;
  }
}

export async function probeRtdbAvailable(): Promise<boolean> {
  if (!rtdb || !explicitRtdbUrl) return false;
  try {
    const cleanBase = explicitRtdbUrl.replace(/\/+$/, '');
    const res = await fetch(`${cleanBase}/campus_world_rtdb.json?shallow=true`, {
      method: 'GET',
      cache: 'no-store',
    });
    // HTTP 200 or 401/403 (exists but restricted before auth) means database exists; 404 means RTDB not yet created
    return res.status !== 404;
  } catch {
    return false;
  }
}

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

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}
