'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isPermissionDeniedError,
} from '@/lib/firebase';

const ADMIN_AUTH_STORAGE_KEY = 'pordus2_admin_session_v1';
const ADMIN_AUTH_EVENT = 'pordus-admin-auth-updated';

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
    return window.localStorage.getItem(ADMIN_AUTH_STORAGE_KEY) === 'authenticated';
  } catch {
    return false;
  }
}

function getLocalAdminAuthServerSnapshot(): boolean {
  return false;
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  return username.trim() === 'admin' && password === 'Pordus2';
}

export function setAdminAuthenticated(authenticated: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (authenticated) {
      window.localStorage.setItem(ADMIN_AUTH_STORAGE_KEY, 'authenticated');
    } else {
      window.localStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
    }
    window.dispatchEvent(new Event(ADMIN_AUTH_EVENT));
  } catch {
    // Ignore storage errors
  }
}

async function checkUserIsCloudAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists() && snap.data()?.role === 'admin';
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return false;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface GoogleAdminSignInResult {
  ok: boolean;
  errorMessage?: string;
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

  useEffect(() => {
    let cancelled = false;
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

  const signInWithGoogleAdmin = useCallback(async (): Promise<GoogleAdminSignInResult> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      const authorized = await checkUserIsCloudAdmin(user);
      if (!authorized) {
        await signOut(auth).catch(() => undefined);
        setIsCloudAdmin(false);
        return {
          ok: false,
          errorMessage: `Akun Google (${user.email || 'tidak dikenal'}) bukan panitia admin terdaftar. Gunakan akun ${BOOTSTRAP_ADMIN_EMAIL}.`,
        };
      }
      setCloudUser(user);
      setIsCloudAdmin(true);
      setAdminAuthenticated(true);
      return { ok: true };
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return {
          ok: false,
          errorMessage: 'Login Google dibatalkan sebelum selesai.',
        };
      }
      if (code === 'auth/popup-blocked') {
        return {
          ok: false,
          errorMessage: 'Popup login diblokir browser. Izinkan popup lalu coba kembali.',
        };
      }
      return {
        ok: false,
        errorMessage: 'Gagal masuk dengan Google Panitia. Silakan coba lagi.',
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
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch {
      // Ignore signOut errors
    }
  }, []);

  return {
    isAdmin: isCloudAdmin || localAdmin,
    isCloudAdmin,
    cloudEmail: cloudUser?.email ?? null,
    authReady,
    signInWithGoogleAdmin,
    login,
    logout,
  };
}
