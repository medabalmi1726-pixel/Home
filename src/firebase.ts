import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import {
  getMessaging,
  getToken,
  isSupported as isMessagingSupported,
  onMessage,
  type Messaging,
} from 'firebase/messaging';
import appletFirebaseConfig from '../firebase-applet-config.json';

interface ResolvedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
}

function pickEnv(key: string): string {
  const val = import.meta.env[key] as string | undefined;
  return typeof val === 'string' ? val.trim() : '';
}

function isRealValue(val: string): boolean {
  if (!val) return false;
  const lower = val.toLowerCase();
  return (
    !lower.includes('remixed-project-id') &&
    !lower.startsWith('your_') &&
    !lower.startsWith('my_') &&
    !lower.includes('placeholder')
  );
}

const resolvedConfig: ResolvedFirebaseConfig = {
  apiKey: pickEnv('VITE_FIREBASE_API_KEY') || appletFirebaseConfig.apiKey || '',
  authDomain: pickEnv('VITE_FIREBASE_AUTH_DOMAIN') || appletFirebaseConfig.authDomain || '',
  projectId: pickEnv('VITE_FIREBASE_PROJECT_ID') || appletFirebaseConfig.projectId || '',
  storageBucket: pickEnv('VITE_FIREBASE_STORAGE_BUCKET') || appletFirebaseConfig.storageBucket || '',
  messagingSenderId:
    pickEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') || appletFirebaseConfig.messagingSenderId || '',
  appId: pickEnv('VITE_FIREBASE_APP_ID') || appletFirebaseConfig.appId || '',
  firestoreDatabaseId:
    pickEnv('VITE_FIREBASE_DATABASE_ID') || appletFirebaseConfig.firestoreDatabaseId || '(default)',
};

export const isFirebaseConfigured =
  isRealValue(resolvedConfig.apiKey) &&
  isRealValue(resolvedConfig.projectId) &&
  isRealValue(resolvedConfig.authDomain) &&
  isRealValue(resolvedConfig.appId);

let app: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;

if (isFirebaseConfigured) {
  app = initializeApp({
    apiKey: resolvedConfig.apiKey,
    authDomain: resolvedConfig.authDomain,
    projectId: resolvedConfig.projectId,
    storageBucket: resolvedConfig.storageBucket,
    messagingSenderId: resolvedConfig.messagingSenderId,
    appId: resolvedConfig.appId,
  });

  try {
    firestoreInstance = initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      resolvedConfig.firestoreDatabaseId
    );
  } catch {
    firestoreInstance = getFirestore(app, resolvedConfig.firestoreDatabaseId);
  }

  authInstance = getAuth(app);
}

// Non-null exports guarded cleanly by `isFirebaseConfigured` in hook calls
export const db = firestoreInstance as Firestore;
export const auth = authInstance as Auth;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!authInstance) {
    throw new Error('Firebase Authentication is not configured.');
  }
  await authInstance.authStateReady();
  const user = authInstance.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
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

export function buildFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): Error {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: authInstance?.currentUser?.uid,
      email: authInstance?.currentUser?.email,
      emailVerified: authInstance?.currentUser?.emailVerified,
      isAnonymous: authInstance?.currentUser?.isAnonymous,
      tenantId: authInstance?.currentUser?.tenantId,
      providerInfo:
        authInstance?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return new Error(JSON.stringify(errInfo));
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  throw buildFirestoreError(error, operationType, path);
}

// Startup connectivity verification required by Firebase integration guidelines
async function testConnection() {
  if (!firestoreInstance) return;
  try {
    await getDocFromServer(doc(firestoreInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// =============================================================================
// Firebase Cloud Messaging (FCM) + Instant Browser Notification Helper
// =============================================================================

let cachedMessaging: Messaging | null = null;

export async function getFcmMessaging(): Promise<Messaging | null> {
  if (!app) return null;
  if (cachedMessaging) return cachedMessaging;
  try {
    const supported = await isMessagingSupported();
    if (!supported) return null;
    cachedMessaging = getMessaging(app);
    return cachedMessaging;
  } catch {
    return null;
  }
}

export async function registerFcmForBrowser(): Promise<{
  permission: NotificationPermission | 'unsupported';
  fcmToken: string | null;
  serviceWorkerReady: boolean;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'unsupported', fcmToken: null, serviceWorkerReady: false };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return { permission, fcmToken: null, serviceWorkerReady: false };
  }

  let registration: ServiceWorkerRegistration | undefined;
  if ('serviceWorker' in navigator) {
    try {
      registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    } catch {
      registration = undefined;
    }
  }

  let fcmToken: string | null = null;
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
  const messaging = await getFcmMessaging();

  if (messaging && registration && vapidKey && vapidKey.trim().length > 10) {
    try {
      fcmToken = await getToken(messaging, {
        vapidKey: vapidKey.trim(),
        serviceWorkerRegistration: registration,
      });
    } catch {
      fcmToken = null;
    }
  }

  return {
    permission,
    fcmToken,
    serviceWorkerReady: Boolean(registration),
  };
}

export async function subscribeFcmForeground(
  onPayload: (title: string, body: string) => void
): Promise<() => void> {
  const messaging = await getFcmMessaging();
  if (!messaging) return () => {};
  return onMessage(messaging, (payload) => {
    const title = payload.notification?.title || 'NestLoop Chore Alert';
    const body = payload.notification?.body || 'A family chore was updated.';
    onPayload(title, body);
  });
}

export async function showInstantBrowserNotification(
  title: string,
  body: string,
  tag: string
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js');
      if (reg) {
        await reg.showNotification(title, { body, tag });
        return;
      }
    }
    new Notification(title, { body, tag });
  } catch {
    // Ignore if blocked by embedded iframe notification policy; in-app toast always renders
  }
}
