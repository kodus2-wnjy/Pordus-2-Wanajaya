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

type DatasetSource = 'local' | 'fallback';

interface LocalDeletions {
  customMatches: Record<string, number>;
  resultOverrides: Record<string, number>;
  teamPhotos: Record<string, number>;
}

const CACHE_MATCHES_DATASET_KEY = 'pordus2_admin_matches_v1';
const CACHE_TEAM_PHOTOS_KEY = 'pordus2_team_photos_v1';
const CACHE_LOCAL_DELETIONS_KEY = 'pordus2_local_deletions_v1';
const CACHE_SYNC_META_KEY = 'pordus2_admin_sync_meta_v1';
const LEGACY_DATASET_KEY = 'pordus2_admin_dataset_v1';
const LEGACY_DRIVE_DATASET_KEY = 'pordus2_drive_dataset_cache_v1';
const IDB_NAME = 'pordus2_storage_v1';
const IDB_STORE = 'kv';
const IDB_PHOTOS_KEY = 'teamPhotos';
const BROADCAST_CHANNEL_NAME = 'pordus2-admin-data-sync';
const DELETION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface SyncMeta {
  lastSyncedUpdatedAt: string;
  lastSyncedVersion: number;
  hasUnsyncedEdits: boolean;
}

function readSyncMeta(): SyncMeta {
  if (typeof window === 'undefined') {
    return { lastSyncedUpdatedAt: '', lastSyncedVersion: 0, hasUnsyncedEdits: false };
  }
  try {
    const raw = window.localStorage.getItem(CACHE_SYNC_META_KEY);
    if (!raw) {
      return { lastSyncedUpdatedAt: '', lastSyncedVersion: 0, hasUnsyncedEdits: false };
    }
    const parsed = JSON.parse(raw) as Partial<SyncMeta>;
    return {
      lastSyncedUpdatedAt:
        typeof parsed.lastSyncedUpdatedAt === 'string' ? parsed.lastSyncedUpdatedAt : '',
      lastSyncedVersion:
        typeof parsed.lastSyncedVersion === 'number' ? parsed.lastSyncedVersion : 0,
      hasUnsyncedEdits: Boolean(parsed.hasUnsyncedEdits),
    };
  } catch {
    return { lastSyncedUpdatedAt: '', lastSyncedVersion: 0, hasUnsyncedEdits: false };
  }
}

function writeSyncMeta(meta: SyncMeta): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage errors
  }
}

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

function createEmptyDeletions(): LocalDeletions {
  return {
    customMatches: {},
    resultOverrides: {},
    teamPhotos: {},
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
      ? (obj.teamPhotos as TeamPhotoItem[]).filter(
          (p) => p && typeof p.imageUrl === 'string' && p.imageUrl.trim().length > 0
        )
      : [],
  };
}

function readLocalDeletions(): LocalDeletions {
  if (typeof window === 'undefined') return createEmptyDeletions();
  try {
    const raw = window.localStorage.getItem(CACHE_LOCAL_DELETIONS_KEY);
    if (!raw) return createEmptyDeletions();
    const parsed = JSON.parse(raw) as Partial<LocalDeletions>;
    const cutoff = Date.now() - DELETION_TTL_MS;
    const prune = (rec: unknown): Record<string, number> => {
      const out: Record<string, number> = {};
      if (!rec || typeof rec !== 'object') return out;
      for (const [k, v] of Object.entries(rec as Record<string, unknown>)) {
        if (typeof v === 'number' && v >= cutoff) {
          out[k] = v;
        }
      }
      return out;
    };
    return {
      customMatches: prune(parsed.customMatches),
      resultOverrides: prune(parsed.resultOverrides),
      teamPhotos: prune(parsed.teamPhotos),
    };
  } catch {
    return createEmptyDeletions();
  }
}

function writeLocalDeletions(deletions: LocalDeletions): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_LOCAL_DELETIONS_KEY, JSON.stringify(deletions));
  } catch {
    // Ignore storage errors
  }
}

function markDeletion(
  bucket: keyof LocalDeletions,
  id: string,
  deleted: boolean
): LocalDeletions {
  const current = readLocalDeletions();
  if (deleted) {
    current[bucket][id] = Date.now();
  } else {
    delete current[bucket][id];
  }
  writeLocalDeletions(current);
  return current;
}

function openPhotosIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbTeamPhotos(): Promise<TeamPhotoItem[] | null> {
  const db = await openPhotosIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_PHOTOS_KEY);
      req.onsuccess = () => {
        const val = req.result;
        resolve(Array.isArray(val) ? (val as TeamPhotoItem[]) : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeIdbTeamPhotos(photos: TeamPhotoItem[]): Promise<void> {
  const db = await openPhotosIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(photos, IDB_PHOTOS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function readCachedCoreMatchesDataset(): {
  dataset: MatchesAdminDataset;
  legacyPhotos: TeamPhotoItem[];
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.localStorage.getItem(CACHE_MATCHES_DATASET_KEY) ||
      window.localStorage.getItem(LEGACY_DATASET_KEY) ||
      window.localStorage.getItem(LEGACY_DRIVE_DATASET_KEY);
    if (!raw) return null;
    const normalized = normalizeMatchesDataset(JSON.parse(raw));
    const rawPhotos = window.localStorage.getItem(CACHE_TEAM_PHOTOS_KEY);
    let mirrorPhotos: TeamPhotoItem[] = [];
    if (rawPhotos) {
      try {
        const parsed = JSON.parse(rawPhotos);
        if (Array.isArray(parsed)) {
          mirrorPhotos = parsed as TeamPhotoItem[];
        }
      } catch {
        mirrorPhotos = [];
      }
    }
    const legacyPhotos =
      mirrorPhotos.length > 0 ? mirrorPhotos : normalized.teamPhotos;
    return {
      dataset: {
        ...normalized,
        teamPhotos: legacyPhotos,
      },
      legacyPhotos,
    };
  } catch {
    return null;
  }
}

function writeCachedMatchesDataset(dataset: MatchesAdminDataset): void {
  if (typeof window === 'undefined') return;
  // Store schedules & results without bloated base64 teamPhotos so localStorage never hits 5MB quota
  const coreOnly: MatchesAdminDataset = {
    version: dataset.version,
    updatedAt: dataset.updatedAt,
    customMatches: dataset.customMatches,
    defaultMatchOverrides: dataset.defaultMatchOverrides,
    resultOverrides: dataset.resultOverrides,
    teamPhotos: [],
  };
  try {
    window.localStorage.setItem(CACHE_MATCHES_DATASET_KEY, JSON.stringify(coreOnly));
  } catch {
    // Ignore storage quota errors
  }

  // Persist teamPhotos in IndexedDB (handles tens of MB reliably)
  void writeIdbTeamPhotos(dataset.teamPhotos);

  // Mirror teamPhotos in localStorage if compact (< 2.2 MB) so instant reloads stay synchronous
  try {
    const serializedPhotos = JSON.stringify(dataset.teamPhotos);
    if (serializedPhotos.length < 2_200_000) {
      window.localStorage.setItem(CACHE_TEAM_PHOTOS_KEY, serializedPhotos);
    } else {
      window.localStorage.removeItem(CACHE_TEAM_PHOTOS_KEY);
    }
  } catch {
    try {
      window.localStorage.removeItem(CACHE_TEAM_PHOTOS_KEY);
    } catch {
      // Ignore
    }
  }
}

function datasetHasAnyData(ds: MatchesAdminDataset): boolean {
  return (
    ds.customMatches.length > 0 ||
    Object.keys(ds.defaultMatchOverrides).length > 0 ||
    Object.keys(ds.resultOverrides).length > 0 ||
    ds.teamPhotos.length > 0 ||
    Boolean(ds.updatedAt)
  );
}

/**
 * Union-merge fallback server data with richer local data so a degraded 429-fallback
 * container response never wipes out inputs the browser already saved.
 */
function mergeFallbackDatasets(
  serverDataset: MatchesAdminDataset,
  localDataset: MatchesAdminDataset,
  deletions: LocalDeletions,
  preferLocal = true
): MatchesAdminDataset {
  const customMap = new Map<string, MatchItem>();
  const primary = preferLocal ? serverDataset : localDataset;
  const secondary = preferLocal ? localDataset : serverDataset;

  for (const m of primary.customMatches) {
    if (m?.id && !deletions.customMatches[m.id]) {
      customMap.set(m.id, m);
    }
  }
  for (const m of secondary.customMatches) {
    if (m?.id && !deletions.customMatches[m.id]) {
      customMap.set(m.id, m);
    }
  }

  const defaultMatchOverrides = preferLocal
    ? { ...serverDataset.defaultMatchOverrides, ...localDataset.defaultMatchOverrides }
    : { ...localDataset.defaultMatchOverrides, ...serverDataset.defaultMatchOverrides };

  const rawResults = preferLocal
    ? { ...serverDataset.resultOverrides, ...localDataset.resultOverrides }
    : { ...localDataset.resultOverrides, ...serverDataset.resultOverrides };
  const resultOverrides: Record<string, MatchResultPayload> = {};
  for (const [id, val] of Object.entries(rawResults)) {
    if (!deletions.resultOverrides[id]) {
      resultOverrides[id] = val;
    }
  }

  const photoMap = new Map<string, TeamPhotoItem>();
  for (const p of primary.teamPhotos) {
    if (p?.id && !deletions.teamPhotos[p.id]) {
      photoMap.set(p.id, p);
    }
  }
  for (const p of secondary.teamPhotos) {
    if (p?.id && !deletions.teamPhotos[p.id]) {
      photoMap.set(p.id, p);
    }
  }

  const tsServer = Date.parse(serverDataset.updatedAt || '') || 0;
  const tsLocal = Date.parse(localDataset.updatedAt || '') || 0;
  const latestTs = Math.max(tsServer, tsLocal);

  return {
    version: Math.max(serverDataset.version || 1, localDataset.version || 1),
    updatedAt: latestTs > 0 ? new Date(latestTs).toISOString() : new Date().toISOString(),
    customMatches: Array.from(customMap.values()),
    defaultMatchOverrides,
    resultOverrides,
    teamPhotos: Array.from(photoMap.values()),
  };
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
  const channelRef = useRef<BroadcastChannel | null>(null);

  const applyMatchesDataset = useCallback(
    (next: MatchesAdminDataset, options?: { broadcast?: boolean }) => {
      const normalized = normalizeMatchesDataset(next);
      const sig = JSON.stringify(normalized);
      if (sig !== lastMatchesSigRef.current) {
        lastMatchesSigRef.current = sig;
        matchesRef.current = normalized;
        setMatchesDataset(normalized);
        writeCachedMatchesDataset(normalized);
        if (options?.broadcast && channelRef.current) {
          try {
            channelRef.current.postMessage({ type: 'dataset', dataset: normalized });
          } catch {
            // Ignore channel postMessage errors
          }
        }
      }
    },
    []
  );

  const pushMergedDatasetToServer = useCallback(
    async (
      datasetToSync: MatchesAdminDataset,
      deletions: LocalDeletions,
      authoritative = false
    ) => {
      try {
        const res = await fetch('/api/admin-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'syncDataset',
            dataset: datasetToSync,
            deletions,
            ...(authoritative ? { authoritative: true } : {}),
          }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as { dataset?: MatchesAdminDataset };
        if (json?.dataset) {
          const synced = normalizeMatchesDataset(json.dataset);
          writeSyncMeta({
            lastSyncedUpdatedAt: synced.updatedAt,
            lastSyncedVersion: synced.version || 1,
            hasUnsyncedEdits: false,
          });
          applyMatchesDataset(synced, { broadcast: true });
        }
      } catch {
        // Keep local dataset intact until server becomes reachable
      }
    },
    [applyMatchesDataset]
  );

  const fetchMatchesDataset = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastMatchesFetchAtRef.current < 45000) return;
      if (!force && now - lastMatchesMutationAtRef.current < 10000) return;
      lastMatchesFetchAtRef.current = now;
      const startSeq = matchesMutationSeqRef.current;

      try {
        const refreshParam = force ? '&refresh=1' : '';
        const res = await fetch(`/api/admin-data?t=${now}${refreshParam}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          dataset?: MatchesAdminDataset;
          source?: DatasetSource;
        };
        if (startSeq !== matchesMutationSeqRef.current) return;
        if (json?.dataset) {
          const incoming = normalizeMatchesDataset(json.dataset);
          const current = matchesRef.current;
          const deletions = readLocalDeletions();
          const meta = readSyncMeta();

          if (!datasetHasAnyData(current)) {
            applyMatchesDataset(incoming);
            writeSyncMeta({
              lastSyncedUpdatedAt: incoming.updatedAt,
              lastSyncedVersion: incoming.version || 1,
              hasUnsyncedEdits: false,
            });
            return;
          }

          const tsIncoming = Date.parse(incoming.updatedAt || '') || 0;
          const tsCurrent = Date.parse(current.updatedAt || '') || 0;
          const tsLastSynced = Date.parse(meta.lastSyncedUpdatedAt || '') || 0;
          const verIncoming = incoming.version || 1;
          const verCurrent = current.version || 1;

          const serverRegressed =
            (tsLastSynced > 0 && tsIncoming < tsLastSynced) ||
            (meta.lastSyncedVersion > 0 && verIncoming < meta.lastSyncedVersion);
          const localIsNewer =
            meta.hasUnsyncedEdits ||
            serverRegressed ||
            tsCurrent > tsIncoming ||
            (tsCurrent === tsIncoming && verCurrent > verIncoming);

          if (serverRegressed) {
            applyMatchesDataset(current);
            void pushMergedDatasetToServer(current, deletions, true);
            return;
          }

          if (localIsNewer || json.source === 'fallback') {
            const merged = mergeFallbackDatasets(incoming, current, deletions, true);
            applyMatchesDataset(merged);
            void pushMergedDatasetToServer(merged, deletions, false);
            return;
          }

          if (
            Date.now() - lastMatchesMutationAtRef.current >= 10000 &&
            (tsIncoming > tsCurrent || verIncoming > verCurrent)
          ) {
            const recentDeletions: LocalDeletions = {
              customMatches: {},
              resultOverrides: {},
              teamPhotos: {},
            };
            for (const [id, deletedAt] of Object.entries(deletions.customMatches)) {
              if (deletedAt > tsIncoming) recentDeletions.customMatches[id] = deletedAt;
            }
            for (const [id, deletedAt] of Object.entries(deletions.resultOverrides)) {
              if (deletedAt > tsIncoming) recentDeletions.resultOverrides[id] = deletedAt;
            }
            for (const [id, deletedAt] of Object.entries(deletions.teamPhotos)) {
              if (deletedAt > tsIncoming) recentDeletions.teamPhotos[id] = deletedAt;
            }

            const filteredIncoming: MatchesAdminDataset = {
              ...incoming,
              customMatches: incoming.customMatches.filter(
                (m) => !recentDeletions.customMatches[m.id]
              ),
              resultOverrides: Object.fromEntries(
                Object.entries(incoming.resultOverrides).filter(
                  ([id]) => !recentDeletions.resultOverrides[id]
                )
              ),
              teamPhotos: incoming.teamPhotos.filter(
                (p) => !recentDeletions.teamPhotos[p.id]
              ),
            };
            applyMatchesDataset(filteredIncoming);
            writeSyncMeta({
              lastSyncedUpdatedAt: incoming.updatedAt,
              lastSyncedVersion: incoming.version || 1,
              hasUnsyncedEdits: false,
            });
          }
        }
      } catch {
        // Keep current cached dataset if offline
      }
    },
    [applyMatchesDataset, pushMergedDatasetToServer]
  );

  useEffect(() => {
    let cancelled = false;

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        channelRef.current = ch;
        ch.onmessage = (event) => {
          const msg = event.data as { type?: string; dataset?: MatchesAdminDataset } | null;
          if (msg?.type === 'dataset' && msg.dataset) {
            applyMatchesDataset(msg.dataset);
          }
        };
      } catch {
        // Ignore BroadcastChannel errors
      }
    }

    const bootstrap = async () => {
      await Promise.resolve();
      if (cancelled) return;
      const cachedCore = readCachedCoreMatchesDataset();
      const idbPhotos = await readIdbTeamPhotos();
      if (cancelled) return;

      if (cachedCore || (idbPhotos && idbPhotos.length > 0)) {
        const initialCached: MatchesAdminDataset = {
          ...(cachedCore?.dataset ?? createEmptyMatchesDataset()),
          teamPhotos:
            idbPhotos && idbPhotos.length > 0
              ? idbPhotos
              : cachedCore?.legacyPhotos ?? [],
        };
        applyMatchesDataset(initialCached);
      }
      await fetchMatchesDataset(false);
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
    }, 90000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      window.clearInterval(intervalId);
      if (channelRef.current) {
        channelRef.current.close();
        channelRef.current = null;
      }
    };
  }, [applyMatchesDataset, fetchMatchesDataset]);

  const mutateMatches = useCallback(
    async (
      payload: Record<string, unknown>,
      optimisticUpdater: (prev: MatchesAdminDataset) => MatchesAdminDataset,
      deletionAction?: { bucket: keyof LocalDeletions; id: string; deleted: boolean }
    ): Promise<CloudWriteResult> => {
      const prevSnapshot = matchesRef.current;
      const prevMeta = readSyncMeta();
      const mySeq = ++matchesMutationSeqRef.current;
      const prevTs = Date.parse(prevSnapshot.updatedAt || '') || 0;
      const nextTs = Math.max(Date.now(), prevTs + 1);
      const optimisticNext: MatchesAdminDataset = {
        ...optimisticUpdater(prevSnapshot),
        version: Math.max(1, prevSnapshot.version || 1) + 1,
        updatedAt: new Date(nextTs).toISOString(),
      };
      lastMatchesMutationAtRef.current = Date.now();
      const updatedDeletions = deletionAction
        ? markDeletion(deletionAction.bucket, deletionAction.id, deletionAction.deleted)
        : readLocalDeletions();

      writeSyncMeta({
        ...prevMeta,
        hasUnsyncedEdits: true,
      });
      applyMatchesDataset(optimisticNext, { broadcast: true });

      try {
        const res = await fetch('/api/admin-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          if (deletionAction) {
            markDeletion(deletionAction.bucket, deletionAction.id, !deletionAction.deleted);
          }
          writeSyncMeta(prevMeta);
          if (matchesMutationSeqRef.current === mySeq) {
            applyMatchesDataset(prevSnapshot, { broadcast: true });
          }
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          return {
            syncedToCloud: false,
            errorMessage: errJson.error || 'Gagal menyimpan data ke server.',
          };
        }
        const json = (await res.json()) as {
          dataset?: MatchesAdminDataset;
          source?: DatasetSource;
        };
        if (json?.dataset && matchesMutationSeqRef.current === mySeq) {
          const incoming = normalizeMatchesDataset(json.dataset);
          if (json.source === 'local') {
            applyMatchesDataset(incoming, { broadcast: true });
            writeSyncMeta({
              lastSyncedUpdatedAt: incoming.updatedAt,
              lastSyncedVersion: incoming.version || 1,
              hasUnsyncedEdits: false,
            });
          } else {
            const merged = mergeFallbackDatasets(
              incoming,
              optimisticNext,
              updatedDeletions,
              true
            );
            applyMatchesDataset(merged, { broadcast: true });
            writeSyncMeta({
              lastSyncedUpdatedAt: merged.updatedAt,
              lastSyncedVersion: merged.version || 1,
              hasUnsyncedEdits: false,
            });
          }
        }
        lastMatchesMutationAtRef.current = Date.now();
        return { syncedToCloud: true };
      } catch {
        if (deletionAction) {
          markDeletion(deletionAction.bucket, deletionAction.id, !deletionAction.deleted);
        }
        writeSyncMeta(prevMeta);
        if (matchesMutationSeqRef.current === mySeq) {
          applyMatchesDataset(prevSnapshot, { broadcast: true });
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
        }),
        { bucket: 'customMatches', id: match.id, deleted: false }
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
              existingRes.winner === normalized.teamB.rw ||
              existingRes.winner === 'Seri'
                ? existingRes.winner
                : undefined;
            let syncedBadminton =
              normalized.sport === 'Bulu Tangkis' ? existingRes.badmintonDoubles : undefined;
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
              status: normalized.status,
              scoreA: existingRes.scoreA,
              scoreB: existingRes.scoreB,
              ...(validWinner ? { winner: validWinner } : {}),
              ...(normalized.sport === 'Bola Voli' && existingRes.sets
                ? { sets: existingRes.sets }
                : {}),
              ...(normalized.sport === 'Bulu Tangkis' && syncedBadminton
                ? { badmintonDoubles: syncedBadminton }
                : {}),
              ...(normalized.sport === 'Tenis Meja' && existingRes.tableTennisMatches
                ? { tableTennisMatches: existingRes.tableTennisMatches }
                : {}),
              ...(normalized.sport === 'Futsal Anak' && existingRes.futsalGoalScorers
                ? { futsalGoalScorers: existingRes.futsalGoalScorers }
                : {}),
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
        },
        { bucket: 'customMatches', id: match.id, deleted: true }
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
        }),
        { bucket: 'resultOverrides', id: match.id, deleted: false }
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
        },
        { bucket: 'resultOverrides', id: match.id, deleted: true }
      );
    },
    [mutateMatches]
  );

  const saveTeamPhoto = useCallback(
    (photo: TeamPhotoItem) => {
      const rawClean = String(photo.id).replace(/[^a-zA-Z0-9_-]/g, '');
      const cleanId = (
        rawClean.startsWith('teamphoto-') ? rawClean : `teamphoto-${rawClean}`
      ).slice(0, 128);
      const normalizedPhoto: TeamPhotoItem = {
        ...photo,
        id: cleanId,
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
        }),
        { bucket: 'teamPhotos', id: normalizedPhoto.id, deleted: false }
      );
    },
    [mutateMatches]
  );

  const removeTeamPhoto = useCallback(
    (photoId: string) => {
      const prefixedId = photoId.startsWith('teamphoto-')
        ? photoId
        : `teamphoto-${photoId}`;
      return mutateMatches(
        { action: 'removeTeamPhoto', photoId },
        (prev) => ({
          ...prev,
          teamPhotos: prev.teamPhotos.filter(
            (p) => p.id !== photoId && p.id !== prefixedId
          ),
        }),
        { bucket: 'teamPhotos', id: prefixedId, deleted: true }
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
