'use client';

import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { app } from '@/lib/firebase';
import firebaseConfig from '../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

export interface DriveAuthUser {
  email: string | null;
  displayName: string | null;
}

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: { type?: string; message?: string }) => void;
          }) => GisTokenClient;
          revoke?: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => {
  provider.addScope(scope);
});
provider.setCustomParameters({
  prompt: 'select_account consent',
});

let isSigningIn = false;
// Cache the OAuth access token strictly in memory (never in localStorage or sessionStorage).
let cachedAccessToken: string | null = null;
let cachedDriveUser: DriveAuthUser | null = null;
let activeAuthMethod: 'firebase' | 'gis' | null = null;
let preferGisFallback = false;
let gisScriptPromise: Promise<void> | null = null;

function ensureGisScriptLoaded(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In hanya tersedia di browser.'));
  }
  if (window.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve();
  }
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Gagal memuat layanan Google Identity Services.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Gagal memuat layanan Google Identity Services.'));
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

async function fetchDriveUserProfile(accessToken: string): Promise<DriveAuthUser> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        cache: 'no-store',
      }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        user?: { emailAddress?: string; displayName?: string };
      };
      return {
        email: data.user?.emailAddress || null,
        displayName: data.user?.displayName || null,
      };
    }
  } catch {
    // Non-fatal
  }
  return { email: null, displayName: null };
}

async function signInWithGisFallback(): Promise<{
  user: DriveAuthUser;
  accessToken: string;
}> {
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (!clientId) {
    throw new Error('Konfigurasi oAuthClientId Google tidak ditemukan.');
  }

  await ensureGisScriptLoaded();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('Google OAuth client tidak tersedia di browser ini.');
  }

  const accessToken = await new Promise<string>((resolve, reject) => {
    let settled = false;
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES.join(' '),
      callback: (resp: GisTokenResponse) => {
        if (settled) return;
        settled = true;
        if (resp.error || !resp.access_token) {
          reject(
            new Error(
              resp.error_description ||
                resp.error ||
                'Otorisasi Google Drive dibatalkan atau gagal.'
            )
          );
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        if (err?.type === 'popup_failed_to_open') {
          reject(
            new Error(
              'Popup login Google diblokir oleh browser. Klik sekali lagi tombol "Sign in with Google" dan izinkan popup.'
            )
          );
          return;
        }
        reject(
          new Error(
            err?.message ||
              'Login Google dibatalkan atau popup ditutup sebelum selesai.'
          )
        );
      },
    });

    client.requestAccessToken({ prompt: 'select_account consent' });
  });

  const user = await fetchDriveUserProfile(accessToken);
  activeAuthMethod = 'gis';
  cachedAccessToken = accessToken;
  cachedDriveUser = user;
  return { user, accessToken };
}

function toDriveUser(user: User): DriveAuthUser {
  return {
    email: user.email,
    displayName: user.displayName,
  };
}

export function initGoogleDriveAuth(
  onAuthSuccess?: (user: DriveAuthUser, token: string) => void,
  onAuthFailure?: (user: DriveAuthUser | null) => void
) {
  if (typeof window !== 'undefined') {
    void ensureGisScriptLoaded().catch(() => {});
  }

  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      const mapped = toDriveUser(user);
      if (cachedAccessToken) {
        cachedDriveUser = mapped;
        onAuthSuccess?.(mapped, cachedAccessToken);
      } else if (!isSigningIn && activeAuthMethod !== 'gis') {
        cachedAccessToken = null;
        cachedDriveUser = mapped;
        onAuthFailure?.(mapped);
      }
    } else if (activeAuthMethod === 'gis' && cachedAccessToken && cachedDriveUser) {
      onAuthSuccess?.(cachedDriveUser, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      cachedDriveUser = null;
      activeAuthMethod = null;
      onAuthFailure?.(null);
    }
  });
}

export async function googleSignInDrive(): Promise<{
  user: DriveAuthUser;
  accessToken: string;
}> {
  try {
    isSigningIn = true;

    if (preferGisFallback) {
      return await signInWithGisFallback();
    }

    try {
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Gagal mendapatkan token akses Google Drive.');
      }
      activeAuthMethod = 'firebase';
      cachedAccessToken = credential.accessToken;
      cachedDriveUser = toDriveUser(result.user);
      return { user: cachedDriveUser, accessToken: cachedAccessToken };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const message = err instanceof Error ? err.message : String(err);

      if (
        code === 'auth/unauthorized-domain' ||
        message.includes('auth/unauthorized-domain')
      ) {
        preferGisFallback = true;
        try {
          return await signInWithGisFallback();
        } catch (gisErr) {
          const gisMsg = gisErr instanceof Error ? gisErr.message : String(gisErr);
          const host =
            typeof window !== 'undefined' ? window.location.hostname : '';
          throw new Error(
            gisMsg.includes('popup')
              ? gisMsg
              : `Domain "${host}" belum terdaftar di Firebase Auth & Google OAuth (${gisMsg}). Tambahkan domain tersebut di Firebase Console -> Authentication -> Authorized domains atau gunakan link Development.`
          );
        }
      }

      throw err;
    }
  } finally {
    isSigningIn = false;
  }
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedAccessToken = null;
  if (activeAuthMethod === 'gis') {
    activeAuthMethod = null;
    cachedDriveUser = null;
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  const tokenToRevoke = cachedAccessToken;
  const wasGis = activeAuthMethod === 'gis';
  cachedAccessToken = null;
  cachedDriveUser = null;
  activeAuthMethod = null;

  if (wasGis && tokenToRevoke && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(tokenToRevoke);
    } catch {
      // Ignore revoke error
    }
  }

  await auth.signOut().catch(() => {});
}
