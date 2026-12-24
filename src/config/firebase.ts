import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';

interface LocalFirebaseConfig extends FirebaseOptions {
  firestoreDatabaseId?: string;
}

export const REQUIRED_FIREBASE_ENV_VARS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
] as const;

function readEnv(key: string): string | undefined {
  const raw = (import.meta.env as Record<string, string | undefined>)[key];
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  return cleaned.length > 0 ? cleaned : undefined;
}

function loadFirebaseConfig(): {
  options: FirebaseOptions | null;
  databaseId?: string;
  error: string | null;
} {
  const apiKey = readEnv('VITE_FIREBASE_API_KEY');
  const authDomain = readEnv('VITE_FIREBASE_AUTH_DOMAIN');
  const projectId = readEnv('VITE_FIREBASE_PROJECT_ID');
  const storageBucket = readEnv('VITE_FIREBASE_STORAGE_BUCKET');
  const messagingSenderId = readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID');
  const appId = readEnv('VITE_FIREBASE_APP_ID');
  const databaseId = readEnv('VITE_FIREBASE_DATABASE_ID');

  if (apiKey && projectId) {
    return {
      options: {
        apiKey,
        authDomain,
        projectId,
        storageBucket,
        messagingSenderId,
        appId,
      },
      databaseId,
      error: null,
    };
  }

  // Fallback for local AI Studio runtime where firebase-applet-config.json exists (gitignored).
  const localConfigs = import.meta.glob<LocalFirebaseConfig>('../../firebase-applet-config.json', {
    eager: true,
    import: 'default',
  });
  const localConfig = Object.values(localConfigs)[0];

  if (localConfig?.apiKey && localConfig?.projectId) {
    return {
      options: {
        apiKey: localConfig.apiKey,
        authDomain: localConfig.authDomain,
        projectId: localConfig.projectId,
        storageBucket: localConfig.storageBucket,
        messagingSenderId: localConfig.messagingSenderId,
        appId: localConfig.appId,
      },
      databaseId: localConfig.firestoreDatabaseId || undefined,
      error: null,
    };
  }

  return {
    options: null,
    databaseId: undefined,
    error: 'Firebase config not provided; running in local browser storage mode.',
  };
}

const configResult = loadFirebaseConfig();

let app: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;

if (configResult.options) {
  try {
    app = initializeApp(configResult.options);
    firestoreInstance = configResult.databaseId
      ? getFirestore(app, configResult.databaseId)
      : getFirestore(app);
    authInstance = getAuth(app);
  } catch (err) {
    console.error('Firebase initialization failed:', err);
    app = null;
    firestoreInstance = null;
    authInstance = null;
  }
}

export const db: Firestore | null = firestoreInstance;
export const auth: Auth | null = authInstance;
export const isFirebaseConfigured = Boolean(app && firestoreInstance);
export const firebaseConfigError: string | null = configResult.error;

export function requireDb(): Firestore {
  if (!firestoreInstance) {
    throw new Error(configResult.error || 'Firebase Firestore is not configured.');
  }
  return firestoreInstance;
}

// Keep Google Workspace access token strictly in JS memory (never localStorage/sessionStorage).
let cachedWorkspaceToken: string | null = null;
let isConnectingWorkspace = false;

function createWorkspaceProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err || '');

  if (code === 'auth/popup-blocked') {
    return 'Pop-up was blocked by your browser. Allow pop-ups for this site and click Connect Google again.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in window was closed before completing. Please try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Google Sign-In is disabled in Firebase Authentication. Enable Google provider in Firebase Console.';
  }
  return rawMessage || 'Could not connect Google account. Please allow pop-ups and try again.';
}

export function subscribeWorkspaceAuth(
  onUpdate: (user: User | null, accessToken: string | null) => void
): () => void {
  if (!authInstance) {
    onUpdate(null, null);
    return () => {};
  }
  return onAuthStateChanged(authInstance, (user) => {
    if (!user) {
      cachedWorkspaceToken = null;
      onUpdate(null, null);
      return;
    }
    if (!isConnectingWorkspace) {
      onUpdate(user, cachedWorkspaceToken);
    }
  });
}

export async function connectGoogleWorkspace(): Promise<{ user: User; accessToken: string }> {
  if (!authInstance) {
    throw new Error(
      'Firebase configuration is missing on this deployment. Add your VITE_FIREBASE_* environment variables in Vercel and redeploy.'
    );
  }
  try {
    isConnectingWorkspace = true;
    const provider = createWorkspaceProvider();
    const result = await signInWithPopup(authInstance, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google did not return an access token for Gmail and Sheets. Please try again and grant permissions.');
    }
    cachedWorkspaceToken = credential.accessToken;
    return { user: result.user, accessToken: credential.accessToken };
  } catch (err) {
    throw new Error(formatGoogleAuthError(err));
  } finally {
    isConnectingWorkspace = false;
  }
}

export function clearWorkspaceToken(): void {
  cachedWorkspaceToken = null;
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceToken;
}

export async function disconnectGoogleWorkspace(): Promise<void> {
  cachedWorkspaceToken = null;
  if (authInstance) {
    await authInstance.signOut();
  }
}

export async function testConnection(): Promise<boolean> {
  if (!firestoreInstance) return false;
  try {
    await getDocFromServer(doc(firestoreInstance, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase appears offline. Check configuration.');
      return false;
    }
    return true;
  }
}

if (firestoreInstance) {
  void testConnection();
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
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
