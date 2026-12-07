import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import {
  INITIAL_TEAM_PHOTOS,
  RW_LOGOS,
  type MatchItem,
  type TeamPhotoItem,
} from '@/data/pordusData';
import type { MatchResultPayload } from '@/components/MatchResultForm';
import seedDataJson from '@/data/admin-data-seed.json';
import { compareMatchesByDateTime } from '@/lib/matchDateTime';
import {
  FirestoreAlreadyExistsError,
  FirestoreNotFoundError,
  FirestorePermissionError,
  FirestoreQuotaError,
  firestoreDeleteDocument,
  firestoreQueryCollection,
  firestoreUpsertDocument,
  isFirestoreReadQuotaBackedOff,
} from '@/lib/firestoreRest';

export interface MatchesAdminDataset {
  version: number;
  updatedAt: string;
  customMatches: MatchItem[];
  defaultMatchOverrides: Record<string, MatchItem>;
  resultOverrides: Record<string, MatchResultPayload>;
  teamPhotos: TeamPhotoItem[];
}

const TMP_ADMIN_DATA_PATH = path.join(os.tmpdir(), 'pordus2-matches-data.json');
const REPO_SEED_PATH = path.join(process.cwd(), 'data', 'admin-data-seed.json');
const FIRESTORE_CACHE_TTL_MS = 45 * 1000;

export type DatasetSource = 'firestore' | 'fallback';

interface AdminDataGlobalState {
  memoryDataset: MatchesAdminDataset | null;
  lastAuthoritativeSource: DatasetSource;
  lastFirestoreSyncAt: number;
  mutationSeq: number;
  writeQueue: Promise<void>;
}

const globalForAdminData = globalThis as typeof globalThis & {
  __pordusAdminDataState?: AdminDataGlobalState;
};

function getAdminState(): AdminDataGlobalState {
  if (!globalForAdminData.__pordusAdminDataState) {
    globalForAdminData.__pordusAdminDataState = {
      memoryDataset: null,
      lastAuthoritativeSource: 'fallback',
      lastFirestoreSyncAt: 0,
      mutationSeq: 0,
      writeQueue: Promise.resolve(),
    };
  }
  return globalForAdminData.__pordusAdminDataState;
}

function withAdminWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const state = getAdminState();
  const next = state.writeQueue.then(task, task);
  state.writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function sanitizeId(raw: unknown): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
}

function clampScore(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(999, Math.round(n)));
}

function sanitizeMatchTeam(raw: unknown, fallbackRw: string): MatchItem['teamA'] {
  const team =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rw = String(team.rw || fallbackRw).trim().slice(0, 40) || fallbackRw;
  const name =
    typeof team.name === 'string' && team.name.trim()
      ? team.name.trim().slice(0, 100)
      : undefined;
  const logo =
    typeof team.logo === 'string' && team.logo.trim()
      ? team.logo.trim().slice(0, 300)
      : undefined;
  const score =
    typeof team.score === 'number' && Number.isFinite(team.score)
      ? clampScore(team.score)
      : undefined;

  return {
    rw,
    ...(name ? { name } : {}),
    ...(logo ? { logo } : {}),
    ...(score !== undefined ? { score } : {}),
  };
}

function sanitizeMatchItem(raw: unknown): MatchItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeId(obj.id);
  if (!id) return null;

  const allowedSports: MatchItem['sport'][] = [
    'Bulu Tangkis',
    'Bola Voli',
    'Tenis Meja',
    'Futsal Anak',
  ];
  const sport = allowedSports.includes(obj.sport as MatchItem['sport'])
    ? (obj.sport as MatchItem['sport'])
    : 'Bulu Tangkis';

  const allowedStatuses: MatchItem['status'][] = [
    'Selesai',
    'Sedang Berlangsung',
    'Segera',
  ];
  const status = allowedStatuses.includes(obj.status as MatchItem['status'])
    ? (obj.status as MatchItem['status'])
    : 'Segera';

  const winner =
    typeof obj.winner === 'string' && obj.winner.trim()
      ? obj.winner.trim().slice(0, 40)
      : undefined;

  return {
    id,
    sport,
    category: String(obj.category || 'Dewasa').trim().slice(0, 64) || 'Dewasa',
    round: String(obj.round || 'Penyisihan').trim().slice(0, 64) || 'Penyisihan',
    teamA: sanitizeMatchTeam(obj.teamA, 'RW 015'),
    teamB: sanitizeMatchTeam(obj.teamB, 'RW 016'),
    date: String(obj.date || '-').trim().slice(0, 80) || '-',
    time: String(obj.time || '-').trim().slice(0, 40) || '-',
    venue: String(obj.venue || 'SOR RW 017').trim().slice(0, 120) || 'SOR RW 017',
    status,
    ...(winner ? { winner } : {}),
    ...(Array.isArray(obj.sets)
      ? { sets: (obj.sets as MatchItem['sets'])!.slice(0, 10) }
      : {}),
    ...(Array.isArray(obj.badmintonDoubles)
      ? {
          badmintonDoubles: (
            obj.badmintonDoubles as MatchItem['badmintonDoubles']
          )!.slice(0, 5),
        }
      : {}),
    ...(Array.isArray(obj.tableTennisMatches)
      ? {
          tableTennisMatches: (
            obj.tableTennisMatches as MatchItem['tableTennisMatches']
          )!.slice(0, 10),
        }
      : {}),
    ...(Array.isArray(obj.futsalGoalScorers)
      ? {
          futsalGoalScorers: (
            obj.futsalGoalScorers as MatchItem['futsalGoalScorers']
          )!.slice(0, 50),
        }
      : {}),
    ...(typeof obj.isCustom === 'boolean' ? { isCustom: obj.isCustom } : {}),
  };
}

function sanitizeResultPayload(raw: unknown): MatchResultPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const allowedStatuses: MatchItem['status'][] = [
    'Selesai',
    'Sedang Berlangsung',
    'Segera',
  ];
  const status = allowedStatuses.includes(obj.status as MatchItem['status'])
    ? (obj.status as MatchItem['status'])
    : 'Selesai';
  const winner =
    typeof obj.winner === 'string' && obj.winner.trim()
      ? obj.winner.trim().slice(0, 40)
      : undefined;

  return {
    status,
    scoreA: clampScore(obj.scoreA),
    scoreB: clampScore(obj.scoreB),
    ...(winner ? { winner } : {}),
    ...(Array.isArray(obj.sets)
      ? { sets: (obj.sets as MatchResultPayload['sets'])!.slice(0, 10) }
      : {}),
    ...(Array.isArray(obj.badmintonDoubles)
      ? {
          badmintonDoubles: (
            obj.badmintonDoubles as MatchResultPayload['badmintonDoubles']
          )!.slice(0, 5),
        }
      : {}),
    ...(Array.isArray(obj.tableTennisMatches)
      ? {
          tableTennisMatches: (
            obj.tableTennisMatches as MatchResultPayload['tableTennisMatches']
          )!.slice(0, 10),
        }
      : {}),
    ...(Array.isArray(obj.futsalGoalScorers)
      ? {
          futsalGoalScorers: (
            obj.futsalGoalScorers as MatchResultPayload['futsalGoalScorers']
          )!.slice(0, 50),
        }
      : {}),
  };
}

const MAX_TEAM_PHOTO_BYTES = 2 * 1024 * 1024;

function parseTeamPhotoSlotFromId(id: string): {
  sport: TeamPhotoItem['sport'];
  gender: 'Putra' | 'Putri';
  category: string;
  rw: string;
  teamName: string;
  caption: string;
  rosterNote?: string;
} {
  const clean = id.replace(/^teamphoto-/, '');
  const parts = clean.split('-');
  const sportSlug = parts[0] || 'bulutangkis';
  const genderSlug = parts[1] || 'putra';
  const rwSlug = parts.slice(2).join('') || 'rw015';

  const sportMap: Record<string, TeamPhotoItem['sport']> = {
    bulutangkis: 'Bulu Tangkis',
    bolavoli: 'Bola Voli',
    tenismeja: 'Tenis Meja',
    futsalanak: 'Futsal Anak',
  };
  const sport: TeamPhotoItem['sport'] = sportMap[sportSlug] || 'Bulu Tangkis';
  const gender: 'Putra' | 'Putri' = genderSlug === 'putri' ? 'Putri' : 'Putra';
  const category = sport === 'Futsal Anak' ? `${gender} · U-12` : gender;

  const rwMatch = rwSlug.match(/^rw(\d+)$/i);
  const rw = rwMatch ? `RW ${rwMatch[1]}` : 'RW 015';
  const rwInfo = RW_LOGOS[rw];
  const teamName = rwInfo?.name || 'Dusun II Wanajaya';

  const seeded = INITIAL_TEAM_PHOTOS.find(
    (p) =>
      p.sport === sport &&
      p.rw === rw &&
      (p.category.toLowerCase().includes('putri') ? 'Putri' : 'Putra') === gender
  );

  return {
    sport,
    gender,
    category,
    rw,
    teamName,
    caption:
      seeded?.caption ||
      `Skuad kontingen ${rw} (${teamName}) peserta resmi cabang ${sport} kategori ${gender}.`,
    ...(seeded?.rosterNote ? { rosterNote: seeded.rosterNote } : {}),
  };
}

function isAllowedStorageDownloadUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (/^data:/i.test(trimmed)) return false;
  return /^https:\/\//i.test(trimmed);
}

function sanitizeTeamPhotoItem(raw: unknown): TeamPhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawId = sanitizeId(obj.id);
  if (!rawId) return null;
  const id = (rawId.startsWith('teamphoto-') ? rawId : `teamphoto-${rawId}`).slice(
    0,
    128
  );

  const downloadURL = obj.downloadURL ?? obj.imageUrl;
  if (!isAllowedStorageDownloadUrl(downloadURL)) return null;

  const storagePathRaw = typeof (obj.path ?? obj.storagePath) === 'string'
    ? String(obj.path ?? obj.storagePath).trim()
    : '';
  if (
    !storagePathRaw ||
    storagePathRaw.length > 512 ||
    !/^team-photos\/[a-zA-Z0-9_./-]+\.webp$/i.test(storagePathRaw)
  ) {
    return null;
  }

  const sizeNum = typeof obj.size === 'number' ? obj.size : Number(obj.size);
  if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_TEAM_PHOTO_BYTES) {
    return null;
  }

  const createdAtNum =
    typeof obj.createdAt === 'number' ? obj.createdAt : Number(obj.createdAt);
  const createdAt =
    Number.isFinite(createdAtNum) && createdAtNum > 0 ? Math.round(createdAtNum) : Date.now();

  const derived = parseTeamPhotoSlotFromId(id);
  const allowedSports: TeamPhotoItem['sport'][] = [
    'Bulu Tangkis',
    'Bola Voli',
    'Tenis Meja',
    'Futsal Anak',
  ];
  const sport = allowedSports.includes(obj.sport as TeamPhotoItem['sport'])
    ? (obj.sport as TeamPhotoItem['sport'])
    : derived.sport;

  const rw =
    typeof obj.rw === 'string' && obj.rw.trim()
      ? obj.rw.trim().slice(0, 40)
      : derived.rw;
  const teamName =
    typeof obj.teamName === 'string' && obj.teamName.trim()
      ? obj.teamName.trim().slice(0, 100)
      : derived.teamName;
  const category =
    typeof obj.category === 'string' && obj.category.trim()
      ? obj.category.trim().slice(0, 64)
      : derived.category;
  const caption =
    typeof obj.caption === 'string' && obj.caption.trim()
      ? obj.caption.trim().slice(0, 500)
      : derived.caption;
  const rosterNote =
    typeof obj.rosterNote === 'string' && obj.rosterNote.trim()
      ? obj.rosterNote.trim().slice(0, 80)
      : derived.rosterNote;

  return {
    id,
    sport,
    category,
    rw,
    teamName,
    caption,
    imageUrl: downloadURL.trim(),
    storagePath: storagePathRaw,
    size: Math.round(sizeNum),
    createdAt,
    ...(rosterNote ? { rosterNote } : {}),
    isCustom: true,
  };
}

function teamPhotoToFirestoreDoc(photo: TeamPhotoItem): Record<string, unknown> {
  return {
    downloadURL: photo.imageUrl,
    path: photo.storagePath || `team-photos/${photo.id}.webp`,
    size: photo.size ?? 1,
    createdAt: photo.createdAt ?? Date.now(),
  };
}

function teamPhotoFromFirestoreDoc(
  docId: string,
  data: Record<string, unknown>
): TeamPhotoItem | null {
  const id = sanitizeId(docId);
  if (!id.startsWith('teamphoto-')) return null;

  const downloadURL = data.downloadURL;
  if (!isAllowedStorageDownloadUrl(downloadURL)) return null;

  const storagePath = typeof data.path === 'string' ? data.path.trim() : '';
  if (!storagePath || storagePath.length > 512) return null;

  const sizeNum = typeof data.size === 'number' ? data.size : Number(data.size);
  if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_TEAM_PHOTO_BYTES) {
    return null;
  }

  const createdAtNum =
    typeof data.createdAt === 'number' ? data.createdAt : Number(data.createdAt);
  const createdAt =
    Number.isFinite(createdAtNum) && createdAtNum > 0 ? Math.round(createdAtNum) : Date.now();

  const derived = parseTeamPhotoSlotFromId(id);

  return {
    id,
    sport: derived.sport,
    category: derived.category,
    rw: derived.rw,
    teamName: derived.teamName,
    caption: derived.caption,
    imageUrl: downloadURL.trim(),
    storagePath,
    size: Math.round(sizeNum),
    createdAt,
    ...(derived.rosterNote ? { rosterNote: derived.rosterNote } : {}),
    isCustom: true,
  };
}

function normalizeDataset(raw: unknown): MatchesAdminDataset {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const customMatches = Array.isArray(obj.customMatches)
    ? obj.customMatches
        .map(sanitizeMatchItem)
        .filter((m): m is MatchItem => m !== null)
    : [];

  const defaultMatchOverrides: Record<string, MatchItem> = {};
  if (obj.defaultMatchOverrides && typeof obj.defaultMatchOverrides === 'object') {
    for (const [key, val] of Object.entries(
      obj.defaultMatchOverrides as Record<string, unknown>
    )) {
      const sanitized = sanitizeMatchItem(val);
      if (sanitized) {
        defaultMatchOverrides[sanitizeId(key) || sanitized.id] = {
          ...sanitized,
          isCustom: false,
        };
      }
    }
  }

  const resultOverrides: Record<string, MatchResultPayload> = {};
  if (obj.resultOverrides && typeof obj.resultOverrides === 'object') {
    for (const [key, val] of Object.entries(
      obj.resultOverrides as Record<string, unknown>
    )) {
      const cleanKey = sanitizeId(key);
      const sanitized = sanitizeResultPayload(val);
      if (cleanKey && sanitized) {
        resultOverrides[cleanKey] = sanitized;
      }
    }
  }

  const teamPhotos = Array.isArray(obj.teamPhotos)
    ? obj.teamPhotos
        .map(sanitizeTeamPhotoItem)
        .filter((p): p is TeamPhotoItem => p !== null)
    : [];

  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
    customMatches,
    defaultMatchOverrides,
    resultOverrides,
    teamPhotos,
  };
}

function scoreDatasetFreshness(ds: MatchesAdminDataset): number {
  const ts = Date.parse(ds.updatedAt || '') || 0;
  if (ts > 0) return ts;
  return (
    ds.customMatches.length +
    Object.keys(ds.resultOverrides).length +
    Object.keys(ds.defaultMatchOverrides).length +
    ds.teamPhotos.length
  );
}

async function readLocalFallbackDataset(): Promise<MatchesAdminDataset> {
  const candidates: MatchesAdminDataset[] = [normalizeDataset(seedDataJson)];
  for (const filePath of [TMP_ADMIN_DATA_PATH, REPO_SEED_PATH]) {
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      candidates.push(normalizeDataset(JSON.parse(raw)));
    } catch {
      // Try next fallback
    }
  }
  candidates.sort((a, b) => scoreDatasetFreshness(b) - scoreDatasetFreshness(a));
  return candidates[0];
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random()
    .toString(36)
    .slice(2, 8)}.tmp`;
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(tmpPath, content, 'utf-8');
    await fs.rename(tmpPath, filePath);
  } catch {
    await fs.unlink(tmpPath).catch(() => undefined);
    await fs.writeFile(filePath, content, 'utf-8');
  }
}

async function writeLocalFallbackDataset(dataset: MatchesAdminDataset): Promise<void> {
  const serialized = JSON.stringify(dataset, null, 2);
  await Promise.allSettled([
    writeFileAtomic(TMP_ADMIN_DATA_PATH, serialized),
    writeFileAtomic(REPO_SEED_PATH, `${serialized}\n`),
  ]);
}

async function loadFromFirestore(): Promise<MatchesAdminDataset> {
  const [matchDocs, resultDocs, photoDocs] = await Promise.all([
    firestoreQueryCollection('custom_matches', 500),
    firestoreQueryCollection('match_results', 500),
    firestoreQueryCollection('team_photos', 100).catch((err) => {
      if (err instanceof FirestoreQuotaError) throw err;
      return [] as Array<{ id: string; data: Record<string, unknown> }>;
    }),
  ]);

  const customMatches: MatchItem[] = [];
  const defaultMatchOverrides: Record<string, MatchItem> = {};
  const resultOverrides: Record<string, MatchResultPayload> = {};
  const teamPhotos: TeamPhotoItem[] = [];

  for (const doc of matchDocs) {
    const sanitized = sanitizeMatchItem({ ...doc.data, id: doc.data.id || doc.id });
    if (!sanitized) continue;
    if (sanitized.isCustom === false) {
      defaultMatchOverrides[sanitized.id] = { ...sanitized, isCustom: false };
    } else {
      customMatches.push({ ...sanitized, isCustom: true });
    }
  }

  for (const doc of resultDocs) {
    const cleanId = sanitizeId(doc.data.matchId || doc.id);
    const sanitized = sanitizeResultPayload(doc.data);
    if (cleanId && sanitized) {
      resultOverrides[cleanId] = sanitized;
    }
  }

  for (const doc of photoDocs) {
    const parsed = teamPhotoFromFirestoreDoc(doc.id, doc.data);
    if (parsed) {
      teamPhotos.push(parsed);
    }
  }

  customMatches.sort(
    (a, b) => compareMatchesByDateTime(a, b) || a.id.localeCompare(b.id)
  );

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    customMatches,
    defaultMatchOverrides,
    resultOverrides,
    teamPhotos,
  };
}

async function getDataset(
  forceRefresh = false
): Promise<{ dataset: MatchesAdminDataset; source: DatasetSource }> {
  const state = getAdminState();
  const now = Date.now();
  if (
    state.memoryDataset &&
    ((!forceRefresh && now - state.lastFirestoreSyncAt < FIRESTORE_CACHE_TTL_MS) ||
      isFirestoreReadQuotaBackedOff())
  ) {
    return {
      dataset: state.memoryDataset,
      source: state.lastAuthoritativeSource,
    };
  }

  if (isFirestoreReadQuotaBackedOff()) {
    const fallback = await readLocalFallbackDataset();
    state.memoryDataset = fallback;
    state.lastAuthoritativeSource = 'fallback';
    state.lastFirestoreSyncAt = now;
    return { dataset: fallback, source: 'fallback' };
  }

  const startSeq = state.mutationSeq;
  try {
    const fresh = await loadFromFirestore();
    if (state.mutationSeq !== startSeq && state.memoryDataset) {
      return {
        dataset: state.memoryDataset,
        source: state.lastAuthoritativeSource,
      };
    }
    state.memoryDataset = fresh;
    state.lastAuthoritativeSource = 'firestore';
    state.lastFirestoreSyncAt = now;
    await writeLocalFallbackDataset(fresh);
    return { dataset: fresh, source: 'firestore' };
  } catch (err) {
    if (!(err instanceof FirestoreQuotaError)) {
      console.warn('Firestore read fallback triggered for admin-data:', err);
    }
    if (state.memoryDataset) {
      state.lastFirestoreSyncAt = now;
      return {
        dataset: state.memoryDataset,
        source: state.lastAuthoritativeSource,
      };
    }
    const fallback = await readLocalFallbackDataset();
    state.memoryDataset = fallback;
    state.lastAuthoritativeSource = 'fallback';
    state.lastFirestoreSyncAt = now;
    return { dataset: fallback, source: 'fallback' };
  }
}

async function persistMatchToFirestore(
  match: MatchItem,
  preferCreate = false
): Promise<void> {
  const updatePayload: Record<string, unknown> = {
    sport: match.sport,
    category: match.category,
    round: match.round,
    teamA: match.teamA,
    teamB: match.teamB,
    date: match.date,
    time: match.time,
    venue: match.venue,
    status: match.status,
    ...(match.winner ? { winner: match.winner } : {}),
    ...(match.sets ? { sets: match.sets } : {}),
    ...(match.badmintonDoubles ? { badmintonDoubles: match.badmintonDoubles } : {}),
    ...(match.tableTennisMatches
      ? { tableTennisMatches: match.tableTennisMatches }
      : {}),
    ...(match.futsalGoalScorers ? { futsalGoalScorers: match.futsalGoalScorers } : {}),
  };

  const fullPayload = {
    id: match.id,
    ...updatePayload,
    isCustom: Boolean(match.isCustom),
  };

  if (preferCreate) {
    try {
      await firestoreUpsertDocument('custom_matches', match.id, fullPayload, {
        timestampFields: ['updatedAt'],
        mustNotExist: true,
      });
      return;
    } catch (err) {
      if (
        !(err instanceof FirestoreAlreadyExistsError) &&
        !(err instanceof FirestorePermissionError)
      ) {
        throw err;
      }
      await firestoreUpsertDocument('custom_matches', match.id, fullPayload, {
        timestampFields: ['updatedAt'],
      });
      return;
    }
  }

  try {
    await firestoreUpsertDocument('custom_matches', match.id, fullPayload, {
      timestampFields: ['updatedAt'],
    });
  } catch (err) {
    if (
      !(err instanceof FirestoreNotFoundError) &&
      !(err instanceof FirestorePermissionError)
    ) {
      throw err;
    }
    await firestoreUpsertDocument('custom_matches', match.id, fullPayload, {
      timestampFields: ['updatedAt'],
      mustNotExist: true,
    });
  }
}

async function persistResultToFirestore(
  matchId: string,
  result: MatchResultPayload
): Promise<void> {
  const payload: Record<string, unknown> = {
    matchId,
    status: result.status,
    scoreA: result.scoreA,
    scoreB: result.scoreB,
    ...(result.winner ? { winner: result.winner } : {}),
    ...(result.sets ? { sets: result.sets } : {}),
    ...(result.badmintonDoubles
      ? { badmintonDoubles: result.badmintonDoubles }
      : {}),
    ...(result.tableTennisMatches
      ? { tableTennisMatches: result.tableTennisMatches }
      : {}),
    ...(result.futsalGoalScorers
      ? { futsalGoalScorers: result.futsalGoalScorers }
      : {}),
  };

  await firestoreUpsertDocument('match_results', matchId, payload, {
    timestampFields: ['updatedAt'],
  });
}

async function persistTeamPhotoToFirestore(
  photo: TeamPhotoItem
): Promise<void> {
  const fullDoc = teamPhotoToFirestoreDoc(photo);
  try {
    await firestoreUpsertDocument('team_photos', photo.id, fullDoc, {
      mustNotExist: true,
    });
    return;
  } catch (err) {
    if (!(err instanceof FirestoreAlreadyExistsError)) {
      throw err;
    }
  }

  try {
    await firestoreUpsertDocument('team_photos', photo.id, fullDoc, {
      updateMaskPaths: ['downloadURL', 'path', 'size', 'createdAt'],
      mustExist: true,
    });
  } catch (err) {
    if (
      !(err instanceof FirestorePermissionError) &&
      !(err instanceof FirestoreNotFoundError)
    ) {
      throw err;
    }
    await firestoreDeleteDocument('team_photos', photo.id);
    await firestoreUpsertDocument('team_photos', photo.id, fullDoc, {
      mustNotExist: true,
    });
  }
}

type AdminMutationBody =
  | { action: 'saveCustomMatch'; match: MatchItem }
  | { action: 'updateMatchSchedule'; match: MatchItem }
  | { action: 'removeCustomMatch'; matchId: string }
  | { action: 'saveMatchResult'; matchId: string; result: MatchResultPayload }
  | { action: 'removeMatchResult'; matchId: string }
  | { action: 'saveTeamPhoto'; photo: TeamPhotoItem }
  | { action: 'removeTeamPhoto'; photoId: string };

export async function GET(req: NextRequest) {
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  const { dataset, source } = await getDataset(forceRefresh);
  return NextResponse.json(
    { dataset, source },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function POST(req: NextRequest) {
  let body: AdminMutationBody;
  try {
    body = (await req.json()) as AdminMutationBody;
  } catch {
    return NextResponse.json(
      { error: 'Payload permintaan tidak valid.' },
      { status: 400 }
    );
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json(
      { error: 'Aksi perubahan data tidak valid.' },
      { status: 400 }
    );
  }

  return withAdminWriteLock(async () => {
    const state = getAdminState();
    const shouldRefreshBeforeWrite =
      !isFirestoreReadQuotaBackedOff() &&
      (!state.memoryDataset || Date.now() - state.lastFirestoreSyncAt > 10000);
    const { dataset: current } = await getDataset(shouldRefreshBeforeWrite);
    let next: MatchesAdminDataset = current;

    try {
      switch (body.action) {
        case 'saveCustomMatch': {
          const sanitized = sanitizeMatchItem({ ...body.match, isCustom: true });
          if (!sanitized) {
            return NextResponse.json(
              { error: 'Data jadwal tidak valid.' },
              { status: 400 }
            );
          }
          await persistMatchToFirestore(sanitized, true);
          const filtered = current.customMatches.filter((m) => m.id !== sanitized.id);
          next = {
            ...current,
            updatedAt: new Date().toISOString(),
            customMatches: [...filtered, sanitized],
          };
          break;
        }

        case 'updateMatchSchedule': {
          const sanitized = sanitizeMatchItem(body.match);
          if (!sanitized) {
            return NextResponse.json(
              { error: 'Data pembaruan jadwal tidak valid.' },
              { status: 400 }
            );
          }
          await persistMatchToFirestore(sanitized);

          let nextCustomMatches = current.customMatches;
          const nextDefaultOverrides = { ...current.defaultMatchOverrides };

          if (sanitized.isCustom) {
            const exists = current.customMatches.some((m) => m.id === sanitized.id);
            nextCustomMatches = exists
              ? current.customMatches.map((m) => (m.id === sanitized.id ? sanitized : m))
              : [...current.customMatches, sanitized];
          } else {
            nextDefaultOverrides[sanitized.id] = { ...sanitized, isCustom: false };
          }

          const nextResultOverrides = { ...current.resultOverrides };
          if (nextResultOverrides[sanitized.id]) {
            const existingRes = nextResultOverrides[sanitized.id];
            const validWinner =
              existingRes.winner === sanitized.teamA.rw ||
              existingRes.winner === sanitized.teamB.rw
                ? existingRes.winner
                : undefined;
            let syncedBadminton =
              sanitized.sport === 'Bulu Tangkis' ? existingRes.badmintonDoubles : undefined;
            if (
              sanitized.sport === 'Bulu Tangkis' &&
              Array.isArray(sanitized.badmintonDoubles) &&
              Array.isArray(existingRes.badmintonDoubles)
            ) {
              syncedBadminton = existingRes.badmintonDoubles.map((partaiRes) => {
                const schedPartai = sanitized.badmintonDoubles?.find(
                  (p) => p.partai === partaiRes.partai
                );
                return {
                  ...partaiRes,
                  pairA: schedPartai?.pairA ?? partaiRes.pairA ?? '',
                  pairB: schedPartai?.pairB ?? partaiRes.pairB ?? '',
                };
              });
            }
            const syncedResult: MatchResultPayload = {
              status: sanitized.status,
              scoreA: existingRes.scoreA,
              scoreB: existingRes.scoreB,
              ...(validWinner ? { winner: validWinner } : {}),
              ...(sanitized.sport === 'Bola Voli' && existingRes.sets
                ? { sets: existingRes.sets }
                : {}),
              ...(sanitized.sport === 'Bulu Tangkis' && syncedBadminton
                ? { badmintonDoubles: syncedBadminton }
                : {}),
              ...(sanitized.sport === 'Tenis Meja' && existingRes.tableTennisMatches
                ? { tableTennisMatches: existingRes.tableTennisMatches }
                : {}),
              ...(sanitized.sport === 'Futsal Anak' && existingRes.futsalGoalScorers
                ? { futsalGoalScorers: existingRes.futsalGoalScorers }
                : {}),
            };
            await persistResultToFirestore(sanitized.id, syncedResult);
            nextResultOverrides[sanitized.id] = syncedResult;
          }

          next = {
            ...current,
            updatedAt: new Date().toISOString(),
            customMatches: nextCustomMatches,
            defaultMatchOverrides: nextDefaultOverrides,
            resultOverrides: nextResultOverrides,
          };
          break;
        }

        case 'removeCustomMatch': {
          const cleanId = sanitizeId(body.matchId);
          if (!cleanId) {
            return NextResponse.json(
              { error: 'ID jadwal tidak valid.' },
              { status: 400 }
            );
          }
          await Promise.all([
            firestoreDeleteDocument('custom_matches', cleanId),
            firestoreDeleteDocument('match_results', cleanId),
          ]);
          const nextResultOverrides = { ...current.resultOverrides };
          delete nextResultOverrides[cleanId];
          next = {
            ...current,
            updatedAt: new Date().toISOString(),
            customMatches: current.customMatches.filter((m) => m.id !== cleanId),
            resultOverrides: nextResultOverrides,
          };
          break;
        }

        case 'saveMatchResult': {
          const cleanId = sanitizeId(body.matchId);
          const sanitizedResult = sanitizeResultPayload(body.result);
          if (!cleanId || !sanitizedResult) {
            return NextResponse.json(
              { error: 'Data hasil pertandingan tidak valid.' },
              { status: 400 }
            );
          }
          await persistResultToFirestore(cleanId, sanitizedResult);
          next = {
            ...current,
            updatedAt: new Date().toISOString(),
            resultOverrides: {
              ...current.resultOverrides,
              [cleanId]: sanitizedResult,
            },
          };
          break;
        }

        case 'removeMatchResult': {
          const cleanId = sanitizeId(body.matchId);
          if (!cleanId) {
            return NextResponse.json(
              { error: 'ID pertandingan tidak valid.' },
              { status: 400 }
            );
          }
          await firestoreDeleteDocument('match_results', cleanId);
          const nextResults = { ...current.resultOverrides };
          delete nextResults[cleanId];
          next = {
            ...current,
            updatedAt: new Date().toISOString(),
            resultOverrides: nextResults,
          };
          break;
        }

        case 'saveTeamPhoto': {
          const sanitizedPhoto = sanitizeTeamPhotoItem(body.photo);
          if (!sanitizedPhoto) {
            return NextResponse.json(
              {
                error:
                  'Data foto tim tidak valid. Pastikan foto sudah diunggah ke Firebase Storage (format WebP, maks. 2 MB) dan bukan base64.',
              },
              { status: 400 }
            );
          }
          await persistTeamPhotoToFirestore(sanitizedPhoto);
          const remaining = current.teamPhotos.filter((p) => p.id !== sanitizedPhoto.id);
          next = {
            ...current,
            updatedAt: new Date().toISOString(),
            teamPhotos: [sanitizedPhoto, ...remaining],
          };
          break;
        }

        case 'removeTeamPhoto': {
          const cleanId = sanitizeId(body.photoId);
          if (!cleanId) {
            return NextResponse.json(
              { error: 'ID foto tim tidak valid.' },
              { status: 400 }
            );
          }
          const prefixedId = cleanId.startsWith('teamphoto-')
            ? cleanId
            : `teamphoto-${cleanId}`;
          await firestoreDeleteDocument('team_photos', prefixedId);
          next = {
            ...current,
            updatedAt: new Date().toISOString(),
            teamPhotos: current.teamPhotos.filter(
              (p) => p.id !== cleanId && p.id !== prefixedId
            ),
          };
          break;
        }

        default:
          return NextResponse.json(
            { error: 'Aksi tidak dikenal.' },
            { status: 400 }
          );
      }
    } catch (err) {
      console.error('Failed to persist admin-data mutation to Firestore:', err);
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? `Gagal menyimpan ke database: ${err.message}`
              : 'Gagal menyimpan data ke database.',
        },
        { status: 500 }
      );
    }

    state.mutationSeq += 1;
    state.memoryDataset = next;
    state.lastFirestoreSyncAt = Date.now();
    await writeLocalFallbackDataset(next);

    return NextResponse.json({
      ok: true,
      dataset: next,
      source: state.lastAuthoritativeSource,
    });
  });
}
