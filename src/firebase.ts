import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { AppMode, BetaUserDoc, BroadcastBannerDoc, FeedbackReportDoc } from './types';

export const APP_VERSION = '3.0.0-beta';
export const HOST_EMAIL = 'bhavya.panchal2458@gamil.com';

const CONFIGURED_HOST = (import.meta.env?.VITE_HOST_EMAIL || HOST_EMAIL).trim().toLowerCase();
const HOST_EMAIL_ALLOWLIST = new Set([
  CONFIGURED_HOST,
  'bhavya.panchal2458@gamil.com',
  'bhavya.panchal2458@gmail.com',
]);

export function isHostEmail(email?: string | null): boolean {
  if (!email) return false;
  return HOST_EMAIL_ALLOWLIST.has(email.trim().toLowerCase());
}

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const firestoreDbId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-6b63b468-95f8-467f-8dad-d1cd0b521c84';
export const db = getFirestore(app, firestoreDbId);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));

const DRIVE_TOKEN_STORAGE_KEY = 'zoned_drive_oauth_v1';
const DRIVE_ACCOUNT_STORAGE_KEY = 'zoned_drive_account_v1';
const DRIVE_TOKEN_TTL_MS = 55 * 60 * 1000; // ~55 minutes safe window before 60m Google OAuth expiry
const DRIVE_EXPIRY_SOON_MS = 5 * 60 * 1000; // Refresh proactively within 5 minutes of expiry

let cachedDriveAccessToken: string | null = null;
let cachedDriveExpiresAt = 0;
let cachedDriveEmail: string | null = null;
let cachedDriveWasConnected = false;
let driveTokenExpiredFlag = false;
let isSigningIn = false;

function loadPersistedDriveAccount(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(DRIVE_ACCOUNT_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { email?: string | null; connected?: boolean };
    cachedDriveEmail = typeof parsed?.email === 'string' && parsed.email.trim() ? parsed.email.trim() : null;
    cachedDriveWasConnected = Boolean(parsed?.connected || cachedDriveEmail);
  } catch {
    // ignore storage errors
  }
}

export function saveDriveAccountHint(email?: string | null): void {
  if (typeof window === 'undefined') return;
  const cleanEmail = typeof email === 'string' && email.trim() ? email.trim() : cachedDriveEmail;
  cachedDriveEmail = cleanEmail || null;
  cachedDriveWasConnected = true;
  try {
    localStorage.setItem(
      DRIVE_ACCOUNT_STORAGE_KEY,
      JSON.stringify({ email: cachedDriveEmail, connected: true })
    );
  } catch {
    // ignore quota errors
  }
}

export function clearDriveAccountHint(): void {
  cachedDriveEmail = null;
  cachedDriveWasConnected = false;
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(DRIVE_ACCOUNT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getSavedDriveEmail(): string | null {
  if (!cachedDriveEmail && !cachedDriveWasConnected) {
    loadPersistedDriveAccount();
  }
  return cachedDriveEmail || auth.currentUser?.email || null;
}

export function hasSavedDriveSession(): boolean {
  if (!cachedDriveWasConnected) {
    loadPersistedDriveAccount();
  }
  return cachedDriveWasConnected || Boolean(cachedDriveAccessToken) || driveTokenExpiredFlag;
}

function loadPersistedDriveToken(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { token?: string; expiresAt?: number; email?: string | null };
    if (parsed?.email && !cachedDriveEmail) {
      cachedDriveEmail = parsed.email;
      cachedDriveWasConnected = true;
    }
    if (parsed?.token && typeof parsed.expiresAt === 'number') {
      if (Date.now() < parsed.expiresAt) {
        cachedDriveAccessToken = parsed.token;
        cachedDriveExpiresAt = parsed.expiresAt;
        cachedDriveWasConnected = true;
        driveTokenExpiredFlag = false;
      } else {
        localStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
        cachedDriveAccessToken = null;
        cachedDriveExpiresAt = 0;
        cachedDriveWasConnected = true;
        driveTokenExpiredFlag = true;
      }
    }
  } catch {
    // ignore storage errors
  }
}

function persistDriveToken(
  token: string | null,
  ttlMs = DRIVE_TOKEN_TTL_MS,
  email?: string | null
): void {
  if (typeof window === 'undefined') return;
  if (!token) {
    cachedDriveAccessToken = null;
    cachedDriveExpiresAt = 0;
    try {
      localStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
    return;
  }
  const expiresAt = Date.now() + ttlMs;
  cachedDriveAccessToken = token;
  cachedDriveExpiresAt = expiresAt;
  driveTokenExpiredFlag = false;
  const resolvedEmail = email || cachedDriveEmail || auth.currentUser?.email || null;
  saveDriveAccountHint(resolvedEmail);
  try {
    localStorage.setItem(
      DRIVE_TOKEN_STORAGE_KEY,
      JSON.stringify({ token, expiresAt, email: resolvedEmail })
    );
  } catch {
    // ignore quota errors
  }
}

loadPersistedDriveAccount();
loadPersistedDriveToken();

export function isDriveTokenExpiringSoon(withinMs = DRIVE_EXPIRY_SOON_MS): boolean {
  const token = getDriveAccessToken();
  if (!token) return true;
  if (!cachedDriveExpiresAt) return false;
  return Date.now() + withinMs >= cachedDriveExpiresAt;
}

let silentRefreshInflight: Promise<string | null> | null = null;

/**
 * Attempts a silent Google Identity Services (GIS) OAuth token refresh (`prompt: ''` + `login_hint`)
 * when an expired or soon-to-expire Drive token is detected, never triggering a blocking popup on boot.
 */
export async function trySilentDriveTokenRefresh(forceRefresh = false): Promise<string | null> {
  const existing = getDriveAccessToken();
  if (existing && !forceRefresh && !isDriveTokenExpiringSoon()) {
    return existing;
  }
  if (typeof window === 'undefined') return existing || null;
  if (silentRefreshInflight) return silentRefreshInflight;

  const gis = (window as any)?.google?.accounts?.oauth2;
  const clientId =
    (import.meta.env?.VITE_GOOGLE_OAUTH_CLIENT_ID as string | undefined) ||
    (firebaseConfig as { oauthClientId?: string; googleClientId?: string }).oauthClientId ||
    (firebaseConfig as { oauthClientId?: string; googleClientId?: string }).googleClientId ||
    '';

  if (!gis?.initTokenClient || !clientId) {
    return existing || null;
  }

  const hint = getSavedDriveEmail() || undefined;

  silentRefreshInflight = new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(token);
    };
    const timer = window.setTimeout(() => finish(null), 5000);
    try {
      const tokenClient = gis.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPES.join(' '),
        prompt: '',
        ...(hint ? { hint } : {}),
        callback: (resp: { access_token?: string; expires_in?: number; error?: string }) => {
          if (resp?.access_token && !resp.error) {
            const ttlMs =
              typeof resp.expires_in === 'number' && resp.expires_in > 60
                ? (resp.expires_in - 60) * 1000
                : DRIVE_TOKEN_TTL_MS;
            persistDriveToken(resp.access_token, ttlMs, hint || null);
            finish(resp.access_token);
          } else {
            finish(null);
          }
        },
        error_callback: () => finish(null),
      });
      tokenClient.requestAccessToken({ prompt: '', ...(hint ? { hint } : {}) });
    } catch {
      finish(null);
    }
  }).finally(() => {
    silentRefreshInflight = null;
  });

  const refreshed = await silentRefreshInflight;
  return refreshed || (!forceRefresh ? existing : null);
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
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  testConnection();
}

export function detectDeviceOS(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Web';
}

export function subscribeAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, (user) => {
    if (user?.email && (cachedDriveWasConnected || cachedDriveAccessToken)) {
      saveDriveAccountHint(user.email);
    }
    // Do NOT clear a valid persisted localStorage Drive OAuth token during reload/auth hydration;
    // explicit signOutGoogle() or an unrecoverable 401 handles token revocation cleanly.
    callback(user);
  });
}

export async function signInWithGoogleDrive(forceConsent = false): Promise<{ user: User; accessToken: string | null }> {
  isSigningIn = true;
  try {
    const authProvider = new GoogleAuthProvider();
    DRIVE_SCOPES.forEach((scope) => authProvider.addScope(scope));
    const savedEmail = getSavedDriveEmail();
    const customParams: Record<string, string> = {};
    if (forceConsent || !getDriveAccessToken()) {
      customParams.prompt = 'consent';
    }
    if (savedEmail) {
      customParams.login_hint = savedEmail;
    }
    if (Object.keys(customParams).length > 0) {
      authProvider.setCustomParameters(customParams);
    }
    const result = await signInWithPopup(auth, authProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const freshToken = credential?.accessToken || null;
    if (result.user?.email) {
      saveDriveAccountHint(result.user.email);
    }
    if (freshToken) {
      persistDriveToken(freshToken, DRIVE_TOKEN_TTL_MS, result.user?.email || null);
    }
    // Silent beta check-in (never logs private media titles)
    await upsertBetaCheckIn(result.user).catch((err) => {
      console.warn('Silent beta check-in skipped:', err);
    });
    return { user: result.user, accessToken: freshToken };
  } finally {
    isSigningIn = false;
  }
}

export function clearCachedDriveToken(): void {
  persistDriveToken(null);
}

export async function signOutGoogle(): Promise<void> {
  driveTokenExpiredFlag = false;
  persistDriveToken(null);
  clearDriveAccountHint();
  await signOut(auth);
}

export function getDriveAccessToken(): string | null {
  if (!cachedDriveAccessToken) {
    loadPersistedDriveToken();
  }
  if (cachedDriveAccessToken && cachedDriveExpiresAt > 0 && Date.now() >= cachedDriveExpiresAt) {
    driveTokenExpiredFlag = true;
    persistDriveToken(null);
    return null;
  }
  return cachedDriveAccessToken;
}

export function isDriveTokenExpired(): boolean {
  getDriveAccessToken();
  return driveTokenExpiredFlag;
}

export function getDriveTokenExpiresAt(): number {
  return cachedDriveExpiresAt;
}

export async function upsertBetaCheckIn(user: User): Promise<void> {
  if (!user.uid || !user.email || !user.emailVerified) return;
  const path = `beta_users/${user.uid}`;
  const payload = {
    uid: user.uid.slice(0, 128),
    email: user.email.slice(0, 254),
    name: (user.displayName || user.email.split('@')[0] || 'Tester').slice(0, 120),
    photoURL: (user.photoURL || '').slice(0, 1024),
    last_seen: serverTimestamp(),
    device_os: detectDeviceOS().slice(0, 64),
    app_version: APP_VERSION.slice(0, 32),
  };
  try {
    await setDoc(doc(db, 'beta_users', user.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitFeedbackReport(params: {
  type: 'bug' | 'suggestion';
  message: string;
  activeMode: AppMode;
  activeTab: string;
  bugLogs: string[];
}): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified) {
    throw new Error('Please sign in with Google before sending beta feedback.');
  }
  const cleanMessage = params.message.trim().slice(0, 2000);
  if (cleanMessage.length < 3) {
    throw new Error('Please enter at least 3 characters.');
  }

  const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `feedback_reports/${reportId}`;
  const safeLogs = (params.bugLogs || [])
    .slice(-20)
    .map((entry) => String(entry).slice(0, 300));

  const payload = {
    uid: user.uid.slice(0, 128),
    email: user.email.slice(0, 254),
    name: (user.displayName || user.email.split('@')[0] || 'Tester').slice(0, 120),
    type: params.type,
    message: cleanMessage,
    active_mode: params.activeMode,
    active_tab: params.activeTab.slice(0, 40) || 'home',
    device_os: detectDeviceOS().slice(0, 64),
    app_version: APP_VERSION.slice(0, 32),
    bug_logs: safeLogs,
    status: 'open' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'feedback_reports', reportId), payload);
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeBroadcastBanner(
  onUpdate: (banner: BroadcastBannerDoc | null) => void
): Unsubscribe {
  const ref = doc(db, 'app_meta', 'banner');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data() as BroadcastBannerDoc;
      onUpdate(data.active && data.text?.trim() ? data : null);
    },
    (error) => {
      // Non-fatal if doc doesn't exist or offline
      console.warn('Broadcast banner listener warning:', error?.message);
      onUpdate(null);
    }
  );
}

export async function publishBroadcastBanner(text: string, active: boolean): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isHostEmail(user.email)) {
    throw new Error('Host permissions required.');
  }
  const path = 'app_meta/banner';
  const payload = {
    text: text.trim().slice(0, 240),
    active,
    updatedBy: (user.email || HOST_EMAIL).slice(0, 254),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'app_meta', 'banner'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchHostBetaUsers(): Promise<BetaUserDoc[]> {
  const path = 'beta_users';
  try {
    const q = query(collection(db, path), orderBy('last_seen', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as BetaUserDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchHostFeedbackReports(): Promise<FeedbackReportDoc[]> {
  const path = 'feedback_reports';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<FeedbackReportDoc, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleFeedbackStatus(reportId: string, nextStatus: 'open' | 'fixed'): Promise<void> {
  const path = `feedback_reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'feedback_reports', reportId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchBannerOnce(): Promise<BroadcastBannerDoc | null> {
  const path = 'app_meta/banner';
  try {
    const snap = await getDoc(doc(db, 'app_meta', 'banner'));
    return snap.exists() ? (snap.data() as BroadcastBannerDoc) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
