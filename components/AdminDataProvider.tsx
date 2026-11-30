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

export interface AdminDataset {
  version: number;
  updatedAt: string;
  customMatches: MatchItem[];
  defaultMatchOverrides: Record<string, MatchItem>;
  resultOverrides: Record<string, MatchResultPayload>;
  galleryCustomItems: GalleryItem[];
  galleryDefaultOverrides: Record<string, GalleryItem>;
}

const CACHE_ADMIN_DATASET_KEY = 'pordus2_admin_dataset_v1';
const LEGACY_DRIVE_DATASET_KEY = 'pordus2_drive_dataset_cache_v1';

function createEmptyDataset(): AdminDataset {
  return {
    version: 1,
    updatedAt: '',
    customMatches: [],
    defaultMatchOverrides: {},
    resultOverrides: {},
    galleryCustomItems: [],
    galleryDefaultOverrides: {},
  };
}

function normalizeDataset(raw: unknown): AdminDataset {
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
    galleryCustomItems: Array.isArray(obj.galleryCustomItems)
      ? (obj.galleryCustomItems as GalleryItem[])
      : [],
    galleryDefaultOverrides:
      obj.galleryDefaultOverrides && typeof obj.galleryDefaultOverrides === 'object'
        ? (obj.galleryDefaultOverrides as Record<string, GalleryItem>)
        : {},
  };
}

function readCachedDataset(): AdminDataset | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.localStorage.getItem(CACHE_ADMIN_DATASET_KEY) ||
      window.localStorage.getItem(LEGACY_DRIVE_DATASET_KEY);
    if (!raw) return null;
    return normalizeDataset(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCachedDataset(dataset: AdminDataset): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_ADMIN_DATASET_KEY, JSON.stringify(dataset));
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
  const [dataset, setDataset] = useState<AdminDataset>(() => createEmptyDataset());
  const datasetRef = useRef<AdminDataset>(dataset);
  const lastSigRef = useRef<string>('');
  const lastFetchAtRef = useRef<number>(0);

  const applyDataset = useCallback((next: AdminDataset) => {
    const normalized = normalizeDataset(next);
    const sig = JSON.stringify(normalized);
    if (sig !== lastSigRef.current) {
      lastSigRef.current = sig;
      datasetRef.current = normalized;
      setDataset(normalized);
      writeCachedDataset(normalized);
    }
  }, []);

  const fetchServerDataset = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastFetchAtRef.current < 8000) return;
      lastFetchAtRef.current = now;

      try {
        const res = await fetch(`/api/admin-data?t=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as { dataset?: AdminDataset };
        if (json?.dataset) {
          applyDataset(json.dataset);
        }
      } catch {
        // Keep cached dataset if offline
      }
    },
    [applyDataset]
  );

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      await Promise.resolve();
      if (cancelled) return;
      const cached = readCachedDataset();
      if (cached) {
        applyDataset(cached);
      }
      await fetchServerDataset(true);
    };

    void bootstrap();

    const handleFocusOrVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchServerDataset(false);
      }
    };

    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchServerDataset(false);
      }
    }, 25000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      window.clearInterval(intervalId);
    };
  }, [applyDataset, fetchServerDataset]);

  const mutateDataset = useCallback(
    async (
      payload: Record<string, unknown>,
      optimisticUpdater: (prev: AdminDataset) => AdminDataset
    ): Promise<CloudWriteResult> => {
      const optimisticNext = {
        ...optimisticUpdater(datasetRef.current),
        updatedAt: new Date().toISOString(),
      };
      applyDataset(optimisticNext);

      try {
        const res = await fetch('/api/admin-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          return {
            syncedToCloud: false,
            errorMessage: errJson.error || 'Gagal menyimpan data ke server.',
          };
        }
        const json = (await res.json()) as { dataset?: AdminDataset };
        if (json?.dataset) {
          applyDataset(json.dataset);
        }
        return { syncedToCloud: true };
      } catch {
        return { syncedToCloud: true };
      }
    },
    [applyDataset]
  );

  const saveCustomMatch = useCallback(
    (match: MatchItem) => {
      return mutateDataset(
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
    [mutateDataset]
  );

  const updateMatchSchedule = useCallback(
    (match: MatchItem) => {
      return mutateDataset(
        { action: 'updateMatchSchedule', match },
        (prev) => {
          const cleanId = String(match.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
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
            nextResultOverrides[cleanId] = {
              ...nextResultOverrides[cleanId],
              status: normalized.status,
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
    [mutateDataset]
  );

  const removeCustomMatch = useCallback(
    (match: MatchItem) => {
      return mutateDataset(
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
    [mutateDataset]
  );

  const saveMatchResult = useCallback(
    (match: MatchItem, result: MatchResultPayload) => {
      return mutateDataset(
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
    [mutateDataset]
  );

  const removeMatchResult = useCallback(
    (match: MatchItem) => {
      return mutateDataset(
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
    [mutateDataset]
  );

  const saveGalleryItems = useCallback(
    (items: GalleryItem[]) => {
      return mutateDataset(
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
    [mutateDataset]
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
      return mutateDataset(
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
    [mutateDataset]
  );

  const removeGalleryItem = useCallback(
    (item: GalleryItem) => {
      return mutateDataset(
        { action: 'removeGalleryItem', itemId: item.id },
        (prev) => ({
          ...prev,
          galleryCustomItems: prev.galleryCustomItems.filter((g) => g.id !== item.id),
        })
      );
    },
    [mutateDataset]
  );

  const contextValue: AdminDataContextValue = {
    customMatches: dataset.customMatches,
    defaultMatchOverrides: dataset.defaultMatchOverrides,
    resultOverrides: dataset.resultOverrides,
    galleryCustomItems: dataset.galleryCustomItems,
    galleryDefaultOverrides: dataset.galleryDefaultOverrides,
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
