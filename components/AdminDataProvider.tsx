'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { GalleryItem, MatchItem } from '@/data/pordusData';
import type { MatchResultPayload } from '@/components/MatchResultForm';
import type { CloudWriteResult } from '@/lib/tournamentSync';

export interface MatchesAdminDataset {
  version: number;
  updatedAt: string;
  customMatches: MatchItem[];
  defaultMatchOverrides: Record<string, MatchItem>;
  resultOverrides: Record<string, MatchResultPayload>;
}

export interface GalleryAdminDataset {
  updatedAt?: string;
  galleryCustomItems: GalleryItem[];
  galleryDefaultOverrides: Record<string, GalleryItem>;
}

const CACHE_MATCHES_DATASET_KEY = 'pordus2_admin_matches_v1';
const CACHE_GALLERY_DATASET_KEY = 'pordus2_admin_gallery_v1';
const LEGACY_DATASET_KEY = 'pordus2_admin_dataset_v1';
const LEGACY_DRIVE_DATASET_KEY = 'pordus2_drive_dataset_cache_v1';

function createEmptyMatchesDataset(): MatchesAdminDataset {
  return {
    version: 1,
    updatedAt: '',
    customMatches: [],
    defaultMatchOverrides: {},
    resultOverrides: {},
  };
}

function createEmptyGalleryDataset(): GalleryAdminDataset {
  return {
    updatedAt: '',
    galleryCustomItems: [],
    galleryDefaultOverrides: {},
  };
}

function normalizeMatchesDataset(raw: unknown): MatchesAdminDataset {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
    customMatches: Array.isArray(obj.customMatches)
      ? (obj.customMatches as MatchItem[])
      : [],
    defaultMatchOverrides:
      obj.defaultMatchOverrides && typeof obj.defaultMatchOverrides === 'object'
        ? (obj.defaultMatchOverrides as Record<string, MatchItem>)
        : {},
    resultOverrides:
      obj.resultOverrides && typeof obj.resultOverrides === 'object'
        ? (obj.resultOverrides as Record<string, MatchResultPayload>)
        : {},
  };
}

function normalizeGalleryDataset(raw: unknown): GalleryAdminDataset {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
    galleryCustomItems: Array.isArray(obj.galleryCustomItems)
      ? (obj.galleryCustomItems as GalleryItem[])
      : [],
    galleryDefaultOverrides:
      obj.galleryDefaultOverrides && typeof obj.galleryDefaultOverrides === 'object'
        ? (obj.galleryDefaultOverrides as Record<string, GalleryItem>)
        : {},
  };
}

function readCachedMatchesDataset(): MatchesAdminDataset | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.localStorage.getItem(CACHE_MATCHES_DATASET_KEY) ||
      window.localStorage.getItem(LEGACY_DATASET_KEY) ||
      window.localStorage.getItem(LEGACY_DRIVE_DATASET_KEY);
    if (!raw) return null;
    return normalizeMatchesDataset(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCachedMatchesDataset(dataset: MatchesAdminDataset): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_MATCHES_DATASET_KEY, JSON.stringify(dataset));
  } catch {
    // Ignore storage quota errors
  }
}

function readCachedGalleryDataset(): GalleryAdminDataset | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_GALLERY_DATASET_KEY);
    if (!raw) return null;
    return normalizeGalleryDataset(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCachedGalleryDataset(dataset: GalleryAdminDataset): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_GALLERY_DATASET_KEY, JSON.stringify(dataset));
  } catch {
    // Ignore storage quota errors
  }
}

interface AdminDataContextValue {
  customMatches: MatchItem[];
  defaultMatchOverrides: Record<string, MatchItem>;
  resultOverrides: Record<string, MatchResultPayload>;
  galleryCustomItems: GalleryItem[];
  galleryDefaultOverrides: Record<string, GalleryItem>;
  saveCustomMatch: (match: MatchItem) => Promise<CloudWriteResult>;
  updateMatchSchedule: (match: MatchItem) => Promise<CloudWriteResult>;
  removeCustomMatch: (match: MatchItem) => Promise<CloudWriteResult>;
  saveMatchResult: (
    match: MatchItem,
    result: MatchResultPayload
  ) => Promise<CloudWriteResult>;
  removeMatchResult: (match: MatchItem) => Promise<CloudWriteResult>;
  saveGalleryItems: (items: GalleryItem[]) => Promise<CloudWriteResult>;
  updateGalleryItem: (
    item: GalleryItem,
    patch: {
      title: string;
      category: GalleryItem['category'];
      caption: string;
      date: string;
    }
  ) => Promise<CloudWriteResult>;
  removeGalleryItem: (item: GalleryItem) => Promise<CloudWriteResult>;
}

const AdminDataContext = createContext<AdminDataContextValue | null>(null);

export function useAdminData(): AdminDataContextValue {
  const ctx = useContext(AdminDataContext);
  if (!ctx) {
    throw new Error('useAdminData harus digunakan di dalam AdminDataProvider.');
  }
  return ctx;
}

export default function AdminDataProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [matchesDataset, setMatchesDataset] = useState<MatchesAdminDataset>(() =>
    createEmptyMatchesDataset()
  );
  const [galleryDataset, setGalleryDataset] = useState<GalleryAdminDataset>(() =>
    createEmptyGalleryDataset()
  );

  const matchesRef = useRef<MatchesAdminDataset>(matchesDataset);
  const galleryRef = useRef<GalleryAdminDataset>(galleryDataset);
  const lastMatchesSigRef = useRef<string>('');
  const lastGallerySigRef = useRef<string>('');
  const lastMatchesFetchAtRef = useRef<number>(0);
  const lastGalleryFetchAtRef = useRef<number>(0);
  const lastMatchesMutationAtRef = useRef<number>(0);
  const lastGalleryMutationAtRef = useRef<number>(0);
  const matchesMutationSeqRef = useRef<number>(0);
  const galleryMutationSeqRef = useRef<number>(0);

  const applyMatchesDataset = useCallback((next: MatchesAdminDataset) => {
    const normalized = normalizeMatchesDataset(next);
    const sig = JSON.stringify(normalized);
    if (sig !== lastMatchesSigRef.current) {
      lastMatchesSigRef.current = sig;
      matchesRef.current = normalized;
      setMatchesDataset(normalized);
      writeCachedMatchesDataset(normalized);
    }
  }, []);

  const applyGalleryDataset = useCallback((next: GalleryAdminDataset) => {
    const normalized = normalizeGalleryDataset(next);
    const sig = JSON.stringify(normalized);
    if (sig !== lastGallerySigRef.current) {
      lastGallerySigRef.current = sig;
      galleryRef.current = normalized;
      setGalleryDataset(normalized);
      writeCachedGalleryDataset(normalized);
    }
  }, []);

  const fetchMatchesDataset = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastMatchesFetchAtRef.current < 120000) return;
      if (!force && now - lastMatchesMutationAtRef.current < 10000) return;
      lastMatchesFetchAtRef.current = now;
      const startSeq = matchesMutationSeqRef.current;

      try {
        const res = await fetch(`/api/admin-data?t=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as { dataset?: MatchesAdminDataset };
        if (startSeq !== matchesMutationSeqRef.current) return;
        if (json?.dataset) {
          const incomingTs = Date.parse(json.dataset.updatedAt || '') || 0;
          const currentTs = Date.parse(matchesRef.current.updatedAt || '') || 0;
          if (currentTs === 0 || (incomingTs > 0 && incomingTs >= currentTs)) {
            applyMatchesDataset(json.dataset);
          }
        }
      } catch {
        // Keep current cached dataset if offline
      }
    },
    [applyMatchesDataset]
  );

  const fetchGalleryDataset = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastGalleryFetchAtRef.current < 300000) return;
      if (!force && now - lastGalleryMutationAtRef.current < 10000) return;
      lastGalleryFetchAtRef.current = now;
      const startSeq = galleryMutationSeqRef.current;

      try {
        const res = await fetch(`/api/gallery-data?t=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as GalleryAdminDataset;
        if (startSeq !== galleryMutationSeqRef.current) return;
        if (json && (Array.isArray(json.galleryCustomItems) || json.galleryDefaultOverrides)) {
          const incomingTs = Date.parse(json.updatedAt || '') || 0;
          const currentTs = Date.parse(galleryRef.current.updatedAt || '') || 0;
          if (currentTs === 0 || (incomingTs > 0 && incomingTs >= currentTs)) {
            applyGalleryDataset(json);
          }
        }
      } catch {
        // Keep current gallery dataset if offline
      }
    },
    [applyGalleryDataset]
  );

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      await Promise.resolve();
      if (cancelled) return;
      const cachedMatches = readCachedMatchesDataset();
      if (cachedMatches) {
        applyMatchesDataset(cachedMatches);
      }
      const cachedGallery = readCachedGalleryDataset();
      if (cachedGallery) {
        applyGalleryDataset(cachedGallery);
      }
      await Promise.all([fetchMatchesDataset(true), fetchGalleryDataset(true)]);
    };

    void bootstrap();

    const handleFocusOrVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchMatchesDataset(false);
        void fetchGalleryDataset(false);
      }
    };

    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchMatchesDataset(false);
      }
    }, 300000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      window.clearInterval(intervalId);
    };
  }, [applyMatchesDataset, applyGalleryDataset, fetchMatchesDataset, fetchGalleryDataset]);

  const mutateMatches = useCallback(
    async (
      payload: Record<string, unknown>,
      optimisticUpdater: (prev: MatchesAdminDataset) => MatchesAdminDataset
    ): Promise<CloudWriteResult> => {
      const prevSnapshot = matchesRef.current;
      const mySeq = ++matchesMutationSeqRef.current;
      const optimisticNext = {
        ...optimisticUpdater(prevSnapshot),
        updatedAt: prevSnapshot.updatedAt,
      };
      lastMatchesMutationAtRef.current = Date.now();
      applyMatchesDataset(optimisticNext);

      try {
        const res = await fetch('/api/admin-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          if (matchesMutationSeqRef.current === mySeq) {
            applyMatchesDataset(prevSnapshot);
          }
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          return {
            syncedToCloud: false,
            errorMessage: errJson.error || 'Gagal menyimpan data ke server.',
          };
        }
        const json = (await res.json()) as { dataset?: MatchesAdminDataset };
        if (json?.dataset && matchesMutationSeqRef.current === mySeq) {
          applyMatchesDataset(json.dataset);
        }
        lastMatchesMutationAtRef.current = Date.now();
        return { syncedToCloud: true };
      } catch {
        if (matchesMutationSeqRef.current === mySeq) {
          applyMatchesDataset(prevSnapshot);
        }
        return {
          syncedToCloud: false,
          errorMessage: 'Koneksi ke server gagal. Perubahan tidak tersimpan.',
        };
      }
    },
    [applyMatchesDataset]
  );

  const mutateGallery = useCallback(
    async (
      payload: Record<string, unknown>,
      optimisticUpdater: (prev: GalleryAdminDataset) => GalleryAdminDataset
    ): Promise<CloudWriteResult> => {
      const prevSnapshot = galleryRef.current;
      const mySeq = ++galleryMutationSeqRef.current;
      const optimisticNext = {
        ...optimisticUpdater(prevSnapshot),
        updatedAt: prevSnapshot.updatedAt,
      };
      lastGalleryMutationAtRef.current = Date.now();
      applyGalleryDataset(optimisticNext);

      try {
        const res = await fetch('/api/gallery-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          if (galleryMutationSeqRef.current === mySeq) {
            applyGalleryDataset(prevSnapshot);
          }
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          return {
            syncedToCloud: false,
            errorMessage: errJson.error || 'Gagal menyimpan foto galeri ke server.',
          };
        }

        const json = (await res.json().catch(() => ({}))) as {
          updatedAt?: string;
          items?: GalleryItem[];
          updatedItem?: GalleryItem;
          removedId?: string;
        };
        const baseState =
          galleryMutationSeqRef.current === mySeq ? prevSnapshot : galleryRef.current;
        const nextUpdatedAt = json.updatedAt || baseState.updatedAt || '';

        if (Array.isArray(json.items)) {
          const savedIds = new Set(json.items.map((g) => g.id));
          applyGalleryDataset({
            ...baseState,
            updatedAt: nextUpdatedAt,
            galleryCustomItems: [
              ...json.items,
              ...baseState.galleryCustomItems.filter((g) => !savedIds.has(g.id)),
            ],
          });
        } else if (json.updatedItem) {
          const updated = json.updatedItem;
          if (updated.isCustom) {
            const exists = baseState.galleryCustomItems.some(
              (g) => g.id === updated.id
            );
            applyGalleryDataset({
              ...baseState,
              updatedAt: nextUpdatedAt,
              galleryCustomItems: exists
                ? baseState.galleryCustomItems.map((g) =>
                    g.id === updated.id ? updated : g
                  )
                : [updated, ...baseState.galleryCustomItems],
            });
          } else {
            applyGalleryDataset({
              ...baseState,
              updatedAt: nextUpdatedAt,
              galleryDefaultOverrides: {
                ...baseState.galleryDefaultOverrides,
                [updated.id]: { ...updated, isCustom: false },
              },
            });
          }
        } else if (json.removedId) {
          applyGalleryDataset({
            ...baseState,
            updatedAt: nextUpdatedAt,
            galleryCustomItems: baseState.galleryCustomItems.filter(
              (g) => g.id !== json.removedId
            ),
          });
        }

        lastGalleryMutationAtRef.current = Date.now();
        return { syncedToCloud: true };
      } catch {
        if (galleryMutationSeqRef.current === mySeq) {
          applyGalleryDataset(prevSnapshot);
        }
        return {
          syncedToCloud: false,
          errorMessage: 'Koneksi ke server gagal. Perubahan galeri tidak tersimpan.',
        };
      }
    },
    [applyGalleryDataset]
  );

  const saveCustomMatch = useCallback(
    (match: MatchItem) => {
      return mutateMatches(
        { action: 'saveCustomMatch', match },
        (prev) => ({
          ...prev,
          customMatches: [
            ...prev.customMatches.filter((m) => m.id !== match.id),
            { ...match, isCustom: true },
          ],
        })
      );
    },
    [mutateMatches]
  );

  const updateMatchSchedule = useCallback(
    (match: MatchItem) => {
      return mutateMatches(
        { action: 'updateMatchSchedule', match },
        (prev) => {
          const cleanId = String(match.id)
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .slice(0, 128);
          const normalized: MatchItem = { ...match, id: cleanId };
          let nextCustom = prev.customMatches;
          const nextDefaultOverrides = { ...prev.defaultMatchOverrides };

          if (normalized.isCustom) {
            const exists = prev.customMatches.some((m) => m.id === cleanId);
            nextCustom = exists
              ? prev.customMatches.map((m) => (m.id === cleanId ? normalized : m))
              : [...prev.customMatches, normalized];
          } else {
            nextDefaultOverrides[cleanId] = { ...normalized, isCustom: false };
          }

          const nextResultOverrides = { ...prev.resultOverrides };
          if (nextResultOverrides[cleanId]) {
            const existingRes = nextResultOverrides[cleanId];
            const validWinner =
              existingRes.winner === normalized.teamA.rw ||
              existingRes.winner === normalized.teamB.rw
                ? existingRes.winner
                : undefined;
            let syncedBadminton = existingRes.badmintonDoubles;
            if (
              normalized.sport === 'Bulu Tangkis' &&
              Array.isArray(normalized.badmintonDoubles) &&
              Array.isArray(existingRes.badmintonDoubles)
            ) {
              syncedBadminton = existingRes.badmintonDoubles.map((partaiRes) => {
                const schedPartai = normalized.badmintonDoubles?.find(
                  (p) => p.partai === partaiRes.partai
                );
                return {
                  ...partaiRes,
                  pairA: schedPartai?.pairA ?? partaiRes.pairA ?? '',
                  pairB: schedPartai?.pairB ?? partaiRes.pairB ?? '',
                };
              });
            }
            nextResultOverrides[cleanId] = {
              ...existingRes,
              status: normalized.status,
              winner: validWinner,
              ...(syncedBadminton ? { badmintonDoubles: syncedBadminton } : {}),
            };
          }

          return {
            ...prev,
            customMatches: nextCustom,
            defaultMatchOverrides: nextDefaultOverrides,
            resultOverrides: nextResultOverrides,
          };
        }
      );
    },
    [mutateMatches]
  );

  const removeCustomMatch = useCallback(
    (match: MatchItem) => {
      return mutateMatches(
        { action: 'removeCustomMatch', matchId: match.id },
        (prev) => {
          const nextResultOverrides = { ...prev.resultOverrides };
          delete nextResultOverrides[match.id];
          return {
            ...prev,
            customMatches: prev.customMatches.filter((m) => m.id !== match.id),
            resultOverrides: nextResultOverrides,
          };
        }
      );
    },
    [mutateMatches]
  );

  const saveMatchResult = useCallback(
    (match: MatchItem, result: MatchResultPayload) => {
      return mutateMatches(
        { action: 'saveMatchResult', matchId: match.id, result },
        (prev) => ({
          ...prev,
          resultOverrides: {
            ...prev.resultOverrides,
            [match.id]: result,
          },
        })
      );
    },
    [mutateMatches]
  );

  const removeMatchResult = useCallback(
    (match: MatchItem) => {
      return mutateMatches(
        { action: 'removeMatchResult', matchId: match.id },
        (prev) => {
          const nextResults = { ...prev.resultOverrides };
          delete nextResults[match.id];
          return {
            ...prev,
            resultOverrides: nextResults,
          };
        }
      );
    },
    [mutateMatches]
  );

  const saveGalleryItems = useCallback(
    (items: GalleryItem[]) => {
      return mutateGallery(
        { action: 'saveGalleryItems', items },
        (prev) => {
          const newIds = new Set(items.map((g) => g.id));
          return {
            ...prev,
            galleryCustomItems: [
              ...items.map((g) => ({ ...g, isCustom: true })),
              ...prev.galleryCustomItems.filter((g) => !newIds.has(g.id)),
            ],
          };
        }
      );
    },
    [mutateGallery]
  );

  const updateGalleryItem = useCallback(
    (
      item: GalleryItem,
      patch: {
        title: string;
        category: GalleryItem['category'];
        caption: string;
        date: string;
      }
    ) => {
      return mutateGallery(
        { action: 'updateGalleryItem', item, patch },
        (prev) => {
          const updatedItem: GalleryItem = {
            ...item,
            title: patch.title,
            category: patch.category,
            caption: patch.caption,
            date: patch.date,
          };

          if (item.isCustom) {
            const exists = prev.galleryCustomItems.some((g) => g.id === item.id);
            return {
              ...prev,
              galleryCustomItems: exists
                ? prev.galleryCustomItems.map((g) =>
                    g.id === item.id ? updatedItem : g
                  )
                : [updatedItem, ...prev.galleryCustomItems],
            };
          }

          return {
            ...prev,
            galleryDefaultOverrides: {
              ...prev.galleryDefaultOverrides,
              [item.id]: { ...updatedItem, isCustom: false },
            },
          };
        }
      );
    },
    [mutateGallery]
  );

  const removeGalleryItem = useCallback(
    (item: GalleryItem) => {
      return mutateGallery(
        { action: 'removeGalleryItem', itemId: item.id },
        (prev) => ({
          ...prev,
          galleryCustomItems: prev.galleryCustomItems.filter((g) => g.id !== item.id),
        })
      );
    },
    [mutateGallery]
  );

  const contextValue: AdminDataContextValue = {
    customMatches: matchesDataset.customMatches,
    defaultMatchOverrides: matchesDataset.defaultMatchOverrides,
    resultOverrides: matchesDataset.resultOverrides,
    galleryCustomItems: galleryDataset.galleryCustomItems,
    galleryDefaultOverrides: galleryDataset.galleryDefaultOverrides,
    saveCustomMatch,
    updateMatchSchedule,
    removeCustomMatch,
    saveMatchResult,
    removeMatchResult,
    saveGalleryItems,
    updateGalleryItem,
    removeGalleryItem,
  };

  return (
    <AdminDataContext.Provider value={contextValue}>
      {children}
    </AdminDataContext.Provider>
  );
}
