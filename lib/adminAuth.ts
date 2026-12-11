'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
} from '@/lib/firebase';

const ADMIN_AUTH_STORAGE_KEY = 'pordus2_admin_session_v1';
const ADMIN_AUTH_EVENT = 'pordus-admin-auth-updated';
const EMAIL_ID_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

let memoryLocalAdmin = false;

function subscribeLocalAdminAuth(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener('storage', handler);
  window.addEventListener(ADMIN_AUTH_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(ADMIN_AUTH_EVENT, handler);
  };
}

function getLocalAdminAuthSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      memoryLocalAdmin ||
      window.localStorage.getItem(ADMIN_AUTH_STORAGE_KEY) === 'authenticated'
    );
  } catch {
    return memoryLocalAdmin;
  }
}

function getLocalAdminAuthServerSnapshot(): boolean {
  return false;
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  return (
    username.trim().toLowerCase() === 'admin' && password.trim() === 'Pordus2'
  );
}

export function setAdminAuthenticated(authenticated: boolean): void {
  memoryLocalAdmin = authenticated;
  if (typeof window === 'undefined') return;
  try {
    if (authenticated) {
      window.localStorage.setItem(ADMIN_AUTH_STORAGE_KEY, 'authenticated');
    } else {
      window.localStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
    }
  } catch {
    // Fallback to in-memory session when storage is restricted
  }
  window.dispatchEvent(new Event(ADMIN_AUTH_EVENT));
}

function extractUserEmail(user: User | null): string {
  if (!user) return '';
  const raw =
    user.email ||
    user.providerData?.find((provider) => Boolean(provider?.email))?.email ||
    '';
  return raw.trim().toLowerCase();
}

async function checkUserIsCloudAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  const email = extractUserEmail(user);
  if (email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }

  if (email && EMAIL_ID_REGEX.test(email)) {
    try {
      const emailSnap = await getDoc(doc(db, 'adminEmails', email));
      if (emailSnap.exists() && emailSnap.data()?.role === 'admin') {
        return true;
      }
    } catch {
      // Continue checking UID registry
    }
  }

  try {
    const uidSnap = await getDoc(doc(db, 'admins', user.uid));
    return uidSnap.exists() && uidSnap.data()?.role === 'admin';
  } catch {
    return false;
  }
}

function mapFirebaseAuthError(error: unknown): {
  errorMessage: string;
  suggestRedirect: boolean;
} {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const hostname =
    typeof window !== 'undefined' ? window.location.hostname : '';

  console.error('Google admin sign-in error:', code || error);

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        errorMessage:
          'Jendela login Google ditutup sebelum selesai. Coba klik lagi, atau gunakan tombol Login via Halaman Penuh di bawah.',
        suggestRedirect: true,
      };
    case 'auth/cancelled-popup-request':
      return {
        errorMessage:
          'Permintaan login Google sebelumnya masih aktif. Tunggu sebentar lalu coba klik sekali lagi.',
        suggestRedirect: false,
      };
    case 'auth/popup-blocked':
      return {
        errorMessage:
          'Popup login diblokir oleh browser Anda. Izinkan popup untuk situs ini atau gunakan Login via Halaman Penuh di bawah.',
        suggestRedirect: true,
      };
    case 'auth/operation-not-supported-in-this-environment':
      return {
        errorMessage:
          'Browser ini (mis. browser bawaan WhatsApp/Instagram) tidak mendukung popup login. Buka link ini di Chrome/Safari atau coba Login via Halaman Penuh.',
        suggestRedirect: true,
      };
    case 'auth/unauthorized-domain':
      return {
        errorMessage: `Domain situs ini (${hostname || 'tidak dikenal'}) belum diizinkan untuk login Google di Firebase Authentication.`,
        suggestRedirect: false,
      };
    case 'auth/operation-not-allowed':
      return {
        errorMessage:
          'Login Google belum aktif pada pengaturan Firebase Authentication.',
        suggestRedirect: false,
      };
    case 'auth/network-request-failed':
      return {
        errorMessage:
          'Koneksi internet terganggu saat menghubungi Google. Periksa jaringan lalu coba lagi.',
        suggestRedirect: false,
      };
    case 'auth/internal-error':
      return {
        errorMessage:
          'Browser memblokir proses popup login Google (biasanya karena cookie pihak ketiga diblokir). Coba buka di Chrome/Safari atau gunakan Login via Halaman Penuh.',
        suggestRedirect: true,
      };
    default:
      return {
        errorMessage: code
          ? `Gagal masuk dengan Google Panitia (${code}). Silakan coba lagi.`
          : 'Gagal masuk dengan Google Panitia. Silakan coba lagi.',
        suggestRedirect: true,
      };
  }
}

export interface GoogleAdminSignInResult {
  ok: boolean;
  errorMessage?: string;
  suggestRedirect?: boolean;
}

export function useAdminAuth() {
  const localAdmin = useSyncExternalStore(
    subscribeLocalAdminAuth,
    getLocalAdminAuthSnapshot,
    getLocalAdminAuthServerSnapshot
  );

  const [authReady, setAuthReady] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isCloudAdmin, setIsCloudAdmin] = useState(false);
  const [redirectAuthError, setRedirectAuthError] = useState('');

  useEffect(() => {
    let cancelled = false;

    void getRedirectResult(auth)
      .then(async (cred) => {
        if (cancelled || !cred?.user) return;
        const authorized = await checkUserIsCloudAdmin(cred.user);
        if (cancelled) return;
        if (!authorized) {
          const email = extractUserEmail(cred.user) || 'tidak dikenal';
          await signOut(auth).catch(() => undefined);
          setIsCloudAdmin(false);
          setCloudUser(null);
          setRedirectAuthError(
            `Akun Google (${email}) belum terdaftar sebagai panitia admin. Gunakan ${BOOTSTRAP_ADMIN_EMAIL} atau minta admin utama mendaftarkan email Anda.`
          );
          return;
        }
        setCloudUser(cred.user);
        setIsCloudAdmin(true);
        setAdminAuthenticated(true);
        setRedirectAuthError('');
      })
      .catch((error) => {
        if (cancelled) return;
        const mapped = mapFirebaseAuthError(error);
        setRedirectAuthError(mapped.errorMessage);
      });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      setCloudUser(user);
      if (!user) {
        setIsCloudAdmin(false);
        setAuthReady(true);
        return;
      }
      try {
        const authorized = await checkUserIsCloudAdmin(user);
        if (!cancelled) {
          setIsCloudAdmin(authorized);
          if (authorized) {
            setAdminAuthenticated(true);
            setRedirectAuthError('');
          }
        }
      } catch {
        if (!cancelled) {
          setIsCloudAdmin(false);
        }
      } finally {
        if (!cancelled) {
          setAuthReady(true);
        }
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const signInWithGoogleAdmin =
    useCallback(async (): Promise<GoogleAdminSignInResult> => {
      setRedirectAuthError('');
      try {
        if (auth.currentUser) {
          const alreadyAuthorized = await checkUserIsCloudAdmin(auth.currentUser);
          if (alreadyAuthorized) {
            setCloudUser(auth.currentUser);
            setIsCloudAdmin(true);
            setAdminAuthenticated(true);
            return { ok: true };
          }
        }

        const cred = await signInWithPopup(auth, googleProvider);
        const user = cred.user;
        const authorized = await checkUserIsCloudAdmin(user);
        if (!authorized) {
          const email = extractUserEmail(user) || 'tidak dikenal';
          await signOut(auth).catch(() => undefined);
          setIsCloudAdmin(false);
          setCloudUser(null);
          return {
            ok: false,
            errorMessage: `Akun Google (${email}) belum terdaftar sebagai panitia admin. Gunakan akun ${BOOTSTRAP_ADMIN_EMAIL} atau minta admin utama menambahkan email Anda di menu Kelola Akun Panitia.`,
          };
        }
        setCloudUser(user);
        setIsCloudAdmin(true);
        setAdminAuthenticated(true);
        return { ok: true };
      } catch (error) {
        const mapped = mapFirebaseAuthError(error);
        return {
          ok: false,
          errorMessage: mapped.errorMessage,
          suggestRedirect: mapped.suggestRedirect,
        };
      }
    }, []);

  const signInWithGoogleAdminRedirect =
    useCallback(async (): Promise<GoogleAdminSignInResult> => {
      setRedirectAuthError('');
      try {
        await signInWithRedirect(auth, googleProvider);
        return { ok: true };
      } catch (error) {
        const mapped = mapFirebaseAuthError(error);
        return {
          ok: false,
          errorMessage: mapped.errorMessage,
          suggestRedirect: false,
        };
      }
    }, []);

  const login = useCallback((username: string, password: string): boolean => {
    if (verifyAdminCredentials(username, password)) {
      setAdminAuthenticated(true);
      return true;
    }
    return false;
  }, []);

  const logout = useCallback(async () => {
    setAdminAuthenticated(false);
    setIsCloudAdmin(false);
    setCloudUser(null);
    setRedirectAuthError('');
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch {
      // Ignore signOut errors
    }
  }, []);

  const cloudEmail = extractUserEmail(cloudUser) || null;
  const isBootstrapAdmin =
    isCloudAdmin && cloudEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  return {
    isAdmin: isCloudAdmin || localAdmin,
    isCloudAdmin,
    isBootstrapAdmin,
    cloudEmail,
    authReady,
    redirectAuthError,
    clearRedirectAuthError: useCallback(() => setRedirectAuthError(''), []),
    signInWithGoogleAdmin,
    signInWithGoogleAdminRedirect,
    login,
    logout,
  };
}
