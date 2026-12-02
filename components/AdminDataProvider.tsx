'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { MatchItem, TeamPhotoItem } from '@/data/pordusData';
import type { MatchResultPayload } from '@/components/MatchResultForm';
import type { CloudWriteResult } from '@/lib/tournamentSync';

export interface MatchesAdminDataset {
  version: number;
  updatedAt: string;
  customMatches: MatchItem[];
  defaultMatchOverrides: Record<string, MatchItem>;
  resultOverrides: Record<string, MatchResultPayload>;
  teamPhotos: TeamPhotoItem[];
}

const CACHE_MATCHES_DATASET_KEY = 'pordus2_admin_matches_v1';
const LEGACY_DATASET_KEY = 'pordus2_admin_dataset_v1';
const LEGACY_DRIVE_DATASET_KEY = 'pordus2_drive_dataset_cache_v1';

function createEmptyMatchesDataset(): MatchesAdminDataset {
  return {
    version: 1,
    updatedAt: '',
    customMatches: [],
    defaultMatchOverrides: {},
    resultOverrides: {},
    teamPhotos: [],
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
    teamPhotos: Array.isArray(obj.teamPhotos)
      ? (obj.teamPhotos as TeamPhotoItem[])
      : [],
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

interface AdminDataContextValue {
  customMatches: MatchItem[];
  defaultMatchOverrides: Record<string, MatchItem>;
  resultOverrides: Record<string, MatchResultPayload>;
  customTeamPhotos: TeamPhotoItem[];
  saveCustomMatch: (match: MatchItem) => Promise<CloudWriteResult>;
  updateMatchSchedule: (match: MatchItem) => Promise<CloudWriteResult>;
  removeCustomMatch: (match: MatchItem) => Promise<CloudWriteResult>;
  saveMatchResult: (
    match: MatchItem,
    result: MatchResultPayload
  ) => Promise<CloudWriteResult>;
  removeMatchResult: (match: MatchItem) => Promise<CloudWriteResult>;
  saveTeamPhoto: (photo: TeamPhotoItem) => Promise<CloudWriteResult>;
  removeTeamPhoto: (photoId: string) => Promise<CloudWriteResult>;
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

  const matchesRef = useRef<MatchesAdminDataset>(matchesDataset);
  const lastMatchesSigRef = useRef<string>('');
  const lastMatchesFetchAtRef = useRef<number>(0);
  const lastMatchesMutationAtRef = useRef<number>(0);
  const matchesMutationSeqRef = useRef<number>(0);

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

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      await Promise.resolve();
      if (cancelled) return;
      const cachedMatches = readCachedMatchesDataset();
      if (cachedMatches) {
        applyMatchesDataset(cachedMatches);
      }
      await fetchMatchesDataset(true);
    };

    void bootstrap();

    const handleFocusOrVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchMatchesDataset(false);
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
  }, [applyMatchesDataset, fetchMatchesDataset]);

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

  const saveTeamPhoto = useCallback(
    (photo: TeamPhotoItem) => {
      const normalizedPhoto: TeamPhotoItem = {
        ...photo,
        id: photo.id.startsWith('teamphoto-') ? photo.id : `teamphoto-${photo.id}`,
        isCustom: true,
      };
      return mutateMatches(
        { action: 'saveTeamPhoto', photo: normalizedPhoto },
        (prev) => ({
          ...prev,
          teamPhotos: [
            normalizedPhoto,
            ...prev.teamPhotos.filter((p) => p.id !== normalizedPhoto.id),
          ],
        })
      );
    },
    [mutateMatches]
  );

  const removeTeamPhoto = useCallback(
    (photoId: string) => {
      return mutateMatches(
        { action: 'removeTeamPhoto', photoId },
        (prev) => ({
          ...prev,
          teamPhotos: prev.teamPhotos.filter((p) => p.id !== photoId),
        })
      );
    },
    [mutateMatches]
  );

  const contextValue: AdminDataContextValue = {
    customMatches: matchesDataset.customMatches,
    defaultMatchOverrides: matchesDataset.defaultMatchOverrides,
    resultOverrides: matchesDataset.resultOverrides,
    customTeamPhotos: matchesDataset.teamPhotos,
    saveCustomMatch,
    updateMatchSchedule,
    removeCustomMatch,
    saveMatchResult,
    removeMatchResult,
    saveTeamPhoto,
    removeTeamPhoto,
  };

  return (
    <AdminDataContext.Provider value={contextValue}>
      {children}
    </AdminDataContext.Provider>
  );
}
