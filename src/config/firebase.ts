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
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export const OPTIONAL_FIREBASE_ENV_VARS = [
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_DATABASE_ID',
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
  missingVars: string[];
  error: string | null;
} {
  const apiKey = readEnv('VITE_FIREBASE_API_KEY');
  const authDomain = readEnv('VITE_FIREBASE_AUTH_DOMAIN');
  const projectId = readEnv('VITE_FIREBASE_PROJECT_ID');
  const storageBucket = readEnv('VITE_FIREBASE_STORAGE_BUCKET');
  const messagingSenderId = readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID');
  const appId = readEnv('VITE_FIREBASE_APP_ID');
  const databaseId = readEnv('VITE_FIREBASE_DATABASE_ID');

  const missingEnvVars: string[] = [];
  if (!apiKey) missingEnvVars.push('VITE_FIREBASE_API_KEY');
  if (!authDomain) missingEnvVars.push('VITE_FIREBASE_AUTH_DOMAIN');
  if (!projectId) missingEnvVars.push('VITE_FIREBASE_PROJECT_ID');
  if (!appId) missingEnvVars.push('VITE_FIREBASE_APP_ID');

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
      missingVars: [],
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
      missingVars: [],
      error: null,
    };
  }

  return {
    options: null,
    databaseId: undefined,
    missingVars: missingEnvVars,
    error:
      'Firebase configuration is missing. Add the required VITE_FIREBASE_* environment variables in Vercel (or create a local .env.local / firebase-applet-config.json file).',
  };
}

const configResult = loadFirebaseConfig();

let app: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let initError: string | null = configResult.error;

if (configResult.options) {
  try {
    app = initializeApp(configResult.options);
    firestoreInstance = configResult.databaseId
      ? getFirestore(app, configResult.databaseId)
      : getFirestore(app);
    authInstance = getAuth(app);
  } catch (error) {
    app = null;
    firestoreInstance = null;
    authInstance = null;
    initError =
      error instanceof Error
        ? `Failed to initialize Firebase: ${error.message}`
        : 'Failed to initialize Firebase configuration.';
  }
}

export const db: Firestore | null = firestoreInstance;
export const auth: Auth | null = authInstance;
export const isFirebaseConfigured = Boolean(app && firestoreInstance && authInstance);
export const firebaseConfigError: string | null = initError;
export const missingFirebaseEnvVars: string[] = configResult.missingVars;

export function requireDb(): Firestore {
  if (!firestoreInstance) {
    throw new Error(initError || 'Firebase Firestore is not configured.');
  }
  return firestoreInstance;
}

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
] as const;

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// Keep OAuth access tokens strictly in memory — never persist in localStorage or sessionStorage.
let cachedAccessToken: string | null = null;

export async function testConnection(): Promise<void> {
  if (!firestoreInstance) return;
  try {
    await getDocFromServer(doc(firestoreInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: the client is offline.');
    }
  }
}

if (firestoreInstance) {
  void testConnection();
}

export function subscribeAuth(
  onUserChange: (user: User | null, accessToken: string | null) => void
): () => void {
  if (!authInstance) {
    onUserChange(null, null);
    return () => {};
  }
  return onAuthStateChanged(authInstance, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onUserChange(null, null);
      return;
    }
    if (!isSigningIn) {
      onUserChange(user, cachedAccessToken);
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string | null }> {
  if (!authInstance) {
    throw new Error(initError || 'Firebase Auth is not configured.');
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(authInstance, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedAccessToken = credential.accessToken;
    }
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  if (authInstance) {
    await authInstance.signOut();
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
  path: string | null
): never {
  const currentUser = authInstance?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
