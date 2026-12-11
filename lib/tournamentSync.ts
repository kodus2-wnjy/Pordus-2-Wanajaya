'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import commentsSeedJson from '@/data/comments-seed.json';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isPermissionDeniedError,
  isQuotaExceededError,
} from '@/lib/firebase';

const CACHE_COMMENTS_KEY = 'pordus2_cache_comments_v2';

export interface CloudWriteResult {
  syncedToCloud: boolean;
  cancelled?: boolean;
  errorMessage?: string;
}

export interface TournamentComment {
  id: string;
  parentId?: string;
  name: string;
  rw: string;
  message: string;
  createdAt: number;
}

function sanitizeId(raw: unknown): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
}

function parseCreatedAtMs(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  if (
    raw &&
    typeof raw === 'object' &&
    'toMillis' in raw &&
    typeof (raw as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (raw as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function normalizeComment(raw: unknown, fallbackId?: string): TournamentComment | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeId(obj.id || fallbackId);
  const name = String(obj.name || '').trim().slice(0, 80);
  const message = String(obj.message || '').trim().slice(0, 500);
  if (!id || name.length < 2 || message.length < 3) return null;

  const parentId = obj.parentId ? sanitizeId(obj.parentId) : '';
  const rw =
    String(obj.rw || 'Umum / Warga').trim().slice(0, 32) || 'Umum / Warga';

  return {
    id,
    ...(parentId ? { parentId } : {}),
    name,
    rw,
    message,
    createdAt: parseCreatedAtMs(obj.createdAt),
  };
}

const SEED_COMMENTS: TournamentComment[] = Array.isArray(commentsSeedJson.comments)
  ? commentsSeedJson.comments
      .map((c) => normalizeComment(c))
      .filter((c): c is TournamentComment => c !== null)
  : [];

function readCachedComments(): TournamentComment[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CACHE_COMMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .map((c) => normalizeComment(c))
          .filter((c): c is TournamentComment => c !== null)
      : [];
  } catch {
    return [];
  }
}

function writeCachedComments(list: TournamentComment[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_COMMENTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function useCommentsSync() {
  const [comments, setComments] = useState<TournamentComment[]>(() => SEED_COMMENTS);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>('');

  useEffect(() => {
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (cancelled) return;
      const cached = readCachedComments();
      if (cached.length > 0) {
        setComments(cached);
        setIsLoading(false);
      }
    });

    const q = query(
      collection(db, 'comments'),
      orderBy('createdAt', 'desc'),
      limit(150)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (cancelled) return;
        const map = new Map<string, TournamentComment>();
        SEED_COMMENTS.forEach((c) => map.set(c.id, c));
        snapshot.forEach((docSnap) => {
          const item = normalizeComment(docSnap.data(), docSnap.id);
          if (item) {
            map.set(item.id, item);
          }
        });
        const merged = Array.from(map.values()).sort(
          (a, b) => b.createdAt - a.createdAt
        );
        setComments(merged);
        writeCachedComments(merged);
        setLoadError('');
        setIsLoading(false);
      },
      (error) => {
        if (cancelled) return;
        setIsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'comments');
        } catch {
          setLoadError('Gagal memuat komentar secara real-time.');
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return { comments, isLoading, loadError };
}

export async function saveComment(
  comment: TournamentComment
): Promise<CloudWriteResult> {
  const cleanId = sanitizeId(comment.id);
  const cleanParentId = comment.parentId ? sanitizeId(comment.parentId) : '';
  const name = String(comment.name || '').trim().slice(0, 80);
  const rw =
    String(comment.rw || 'Umum / Warga').trim().slice(0, 32) || 'Umum / Warga';
  const message = String(comment.message || '').trim().slice(0, 500);

  if (!cleanId || name.length < 2 || message.length < 3 || rw.length < 2) {
    return {
      syncedToCloud: false,
      errorMessage: 'Nama (min. 2 huruf) dan komentar (min. 3 huruf) wajib diisi.',
    };
  }

  const payload: Record<string, unknown> = {
    id: cleanId,
    name,
    rw,
    message,
    createdAt: serverTimestamp(),
    ...(cleanParentId ? { parentId: cleanParentId } : {}),
    ...(auth.currentUser?.uid ? { authorUid: auth.currentUser.uid } : {}),
  };

  const path = `comments/${cleanId}`;
  try {
    await setDoc(doc(db, 'comments', cleanId), payload);
    return { syncedToCloud: true };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        handleFirestoreError(error, OperationType.CREATE, path);
      } catch {
        return {
          syncedToCloud: false,
          errorMessage: 'Komentar ditolak oleh aturan keamanan database.',
        };
      }
    }
    if (isQuotaExceededError(error)) {
      return {
        syncedToCloud: false,
        errorMessage: 'Kuota harian database tercapai. Silakan coba lagi besok.',
      };
    }
    return {
      syncedToCloud: false,
      errorMessage: 'Gagal mengirim komentar ke database cloud.',
    };
  }
}

export async function removeComment(
  commentId: string
): Promise<CloudWriteResult> {
  const cleanId = sanitizeId(commentId);
  if (!cleanId) {
    return { syncedToCloud: false, errorMessage: 'ID komentar tidak valid.' };
  }

  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return {
      syncedToCloud: false,
      errorMessage: `Login Google Panitia (${BOOTSTRAP_ADMIN_EMAIL}) diperlukan untuk menghapus komentar.`,
    };
  }

  const path = `comments/${cleanId}`;
  try {
    const repliesSnap = await getDocs(
      query(
        collection(db, 'comments'),
        where('parentId', '==', cleanId),
        limit(100)
      )
    );
    if (repliesSnap.empty) {
      await deleteDoc(doc(db, 'comments', cleanId));
    } else {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'comments', cleanId));
      repliesSnap.forEach((replyDoc) => {
        batch.delete(replyDoc.ref);
      });
      await batch.commit();
    }
    return { syncedToCloud: true };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch {
        return {
          syncedToCloud: false,
          errorMessage: `Hanya akun Google Panitia (${BOOTSTRAP_ADMIN_EMAIL}) yang dapat menghapus komentar.`,
        };
      }
    }
    return {
      syncedToCloud: false,
      errorMessage: 'Gagal menghapus komentar dari database cloud.',
    };
  }
}
