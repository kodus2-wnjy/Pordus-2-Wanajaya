'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  User,
  browserPopupRedirectResolver,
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
const REDIRECT_PENDING_KEY = 'pordus2_google_redirect_pending_v1';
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

function setRedirectPendingFlag(pending: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (pending) {
      window.sessionStorage.setItem(REDIRECT_PENDING_KEY, '1');
    } else {
      window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function hasRedirectPendingFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(REDIRECT_PENDING_KEY) === '1';
  } catch {
    return false;
  }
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
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const hostname =
    typeof window !== 'undefined' ? window.location.hostname : '';

  const isEmbedded =
    typeof window !== 'undefined' && window.self !== window.top;
  const isExpectedDismissal =
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request';

  if (!isExpectedDismissal) {
    console.warn('Google admin sign-in failed:', code || error, rawMessage);
  }

  if (
    code === 'auth/missing-initial-state' ||
    rawMessage.toLowerCase().includes('missing initial state') ||
    rawMessage.toLowerCase().includes('sessionstorage')
  ) {
    return {
      errorMessage:
        'Penyimpanan sesi browser diblokir saat login Google. Buka tautan ini langsung di Google Chrome atau Safari (bukan mode samaran/browser bawaan aplikasi).',
      suggestRedirect: false,
    };
  }

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        errorMessage: isEmbedded
          ? 'Jendela login Google ditutup sebelum selesai. Coba klik lagi dan tunggu jendela tertutup otomatis, atau buka web di tab browser baru.'
          : 'Jendela login Google ditutup sebelum selesai. Coba klik lagi, atau gunakan tombol Login via Halaman Penuh di bawah.',
        suggestRedirect: !isEmbedded,
      };
    case 'auth/cancelled-popup-request':
      return {
        errorMessage:
          'Permintaan login Google sebelumnya masih aktif. Tunggu sebentar lalu coba klik sekali lagi.',
        suggestRedirect: false,
      };
    case 'auth/popup-blocked':
      return {
        errorMessage: isEmbedded
          ? 'Popup login diblokir oleh browser Anda. Izinkan popup untuk situs ini atau buka web di tab browser baru.'
          : 'Popup login diblokir oleh browser Anda. Izinkan popup untuk situs ini atau gunakan Login via Halaman Penuh di bawah.',
        suggestRedirect: !isEmbedded,
      };
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return {
        errorMessage:
          'Browser ini (mis. browser bawaan WhatsApp/Instagram) tidak mendukung login Google. Buka link ini langsung di Chrome atau Safari.',
        suggestRedirect: false,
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
        errorMessage: isEmbedded
          ? 'Browser memblokir popup login Google di tampilan pratinjau. Buka web di tab browser baru (Chrome/Safari) lalu coba lagi.'
          : 'Browser memblokir popup login Google (cookie pihak ketiga diblokir). Buka di Chrome/Safari atau gunakan Login via Halaman Penuh.',
        suggestRedirect: !isEmbedded,
      };
    default: {
      const detail = code || rawMessage.slice(0, 80);
      return {
        errorMessage: detail
          ? `Gagal masuk dengan Google Panitia (${detail}). Silakan coba lagi.`
          : 'Gagal masuk dengan Google Panitia. Silakan coba lagi.',
        suggestRedirect: !isEmbedded,
      };
    }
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
  const isCloudAdminRef = useRef(false);

  useEffect(() => {
    isCloudAdminRef.current = isCloudAdmin;
  }, [isCloudAdmin]);

  useEffect(() => {
    let cancelled = false;

    if (hasRedirectPendingFlag()) {
      setRedirectPendingFlag(false);
      void getRedirectResult(auth, browserPopupRedirectResolver)
        .then(async (cred) => {
          if (cancelled || !cred?.user) return;
          if (!cred.user.emailVerified) {
            await signOut(auth).catch(() => undefined);
            setIsCloudAdmin(false);
            setCloudUser(null);
            setRedirectAuthError('Email Google Anda belum terverifikasi oleh Google.');
            return;
          }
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
    }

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

      if (isCloudAdminRef.current && auth.currentUser?.emailVerified) {
        setAdminAuthenticated(true);
        return { ok: true };
      }

      try {
        // Call signInWithPopup immediately inside the click gesture without prior awaits
        const cred = await signInWithPopup(
          auth,
          googleProvider,
          browserPopupRedirectResolver
        );
        const user = cred.user;
        if (!user.emailVerified) {
          await signOut(auth).catch(() => undefined);
          setIsCloudAdmin(false);
          setCloudUser(null);
          return {
            ok: false,
            errorMessage: 'Email Google Anda belum terverifikasi oleh Google.',
          };
        }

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
        const code =
          error && typeof error === 'object' && 'code' in error
            ? String((error as { code?: unknown }).code)
            : '';

        if (code === 'auth/popup-closed-by-user') {
          await new Promise((resolve) => setTimeout(resolve, 400));
          const recoveredUser = auth.currentUser;
          if (recoveredUser?.emailVerified) {
            const authorized = await checkUserIsCloudAdmin(recoveredUser);
            if (authorized) {
              setCloudUser(recoveredUser);
              setIsCloudAdmin(true);
              setAdminAuthenticated(true);
              return { ok: true };
            }
          }
        }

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
        setRedirectPendingFlag(true);
        await signInWithRedirect(auth, googleProvider, browserPopupRedirectResolver);
        return { ok: true };
      } catch (error) {
        setRedirectPendingFlag(false);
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
    setRedirectPendingFlag(false);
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

  const clearRedirectAuthError = useCallback(() => setRedirectAuthError(''), []);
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
    clearRedirectAuthError,
    signInWithGoogleAdmin,
    signInWithGoogleAdminRedirect,
    login,
    logout,
  };
}
