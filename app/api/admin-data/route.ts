import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import type { MatchItem, TeamPhotoItem } from '@/data/pordusData';
import type { MatchResultPayload } from '@/components/MatchResultForm';
import seedDataJson from '@/data/admin-data-seed.json';

export const dynamic = 'force-dynamic';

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
const MAX_IMAGE_DATA_LENGTH = 2 * 1024 * 1024 * 1.4; // ~2MB binary encoded as base64

export type DatasetSource = 'local' | 'fallback';

interface AdminDataGlobalState {
  memoryDataset: MatchesAdminDataset | null;
  lastDiskStamp: string;
  writeQueue: Promise<void>;
}

const globalForAdminData = globalThis as typeof globalThis & {
  __pordusAdminDataState?: AdminDataGlobalState;
};

function getAdminState(): AdminDataGlobalState {
  if (!globalForAdminData.__pordusAdminDataState) {
    globalForAdminData.__pordusAdminDataState = {
      memoryDataset: null,
      lastDiskStamp: '',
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

function sanitizeTeamPhotoItem(raw: unknown): TeamPhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeId(obj.id);
  const imageUrl = typeof obj.imageUrl === 'string' ? obj.imageUrl.trim() : '';
  if (!id || !imageUrl) return null;

  const isAllowedUrl =
    imageUrl.startsWith('/') ||
    /^data:image\/(webp|jpeg|jpg|png);base64,/i.test(imageUrl);
  if (!isAllowedUrl || imageUrl.length > MAX_IMAGE_DATA_LENGTH) {
    return null;
  }

  const allowedSports: TeamPhotoItem['sport'][] = [
    'Bulu Tangkis',
    'Bola Voli',
    'Tenis Meja',
    'Futsal Anak',
  ];
  const sport = allowedSports.includes(obj.sport as TeamPhotoItem['sport'])
    ? (obj.sport as TeamPhotoItem['sport'])
    : 'Bulu Tangkis';

  return {
    id,
    sport,
    category: String(obj.category || 'Putra').trim().slice(0, 64) || 'Putra',
    rw: String(obj.rw || 'RW 015').trim().slice(0, 40) || 'RW 015',
    teamName:
      String(obj.teamName || 'Dusun II Wanajaya').trim().slice(0, 100) ||
      'Dusun II Wanajaya',
    caption: String(obj.caption || '').trim().slice(0, 500),
    imageUrl,
    ...(typeof obj.size === 'number' && Number.isFinite(obj.size)
      ? { size: obj.size }
      : {}),
    ...(typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? { createdAt: obj.createdAt }
      : {}),
    ...(typeof obj.rosterNote === 'string' && obj.rosterNote.trim()
      ? { rosterNote: obj.rosterNote.trim().slice(0, 120) }
      : {}),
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
    (ds.version || 1) +
    ds.customMatches.length +
    Object.keys(ds.resultOverrides).length +
    Object.keys(ds.defaultMatchOverrides).length +
    ds.teamPhotos.length
  );
}

function compareDatasetsFreshness(a: MatchesAdminDataset, b: MatchesAdminDataset): number {
  const tsA = Date.parse(a.updatedAt || '') || 0;
  const tsB = Date.parse(b.updatedAt || '') || 0;
  if (tsA !== tsB) return tsA - tsB;
  const verA = a.version || 1;
  const verB = b.version || 1;
  if (verA !== verB) return verA - verB;
  return scoreDatasetFreshness(a) - scoreDatasetFreshness(b);
}

function nextMonotonicTimestamp(prevUpdatedAt?: string): string {
  const prevTs = Date.parse(prevUpdatedAt || '') || 0;
  const nextTs = Math.max(Date.now(), prevTs + 1);
  return new Date(nextTs).toISOString();
}

async function readLocalDataset(): Promise<MatchesAdminDataset> {
  const candidates: MatchesAdminDataset[] = [normalizeDataset(seedDataJson)];
  for (const filePath of [TMP_ADMIN_DATA_PATH, REPO_SEED_PATH]) {
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      candidates.push(normalizeDataset(JSON.parse(raw)));
    } catch {
      // Try next source
    }
  }
  candidates.sort((a, b) => compareDatasetsFreshness(b, a));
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

async function writeLocalDataset(dataset: MatchesAdminDataset): Promise<void> {
  const serialized = JSON.stringify(dataset, null, 2);
  const results = await Promise.allSettled([
    writeFileAtomic(TMP_ADMIN_DATA_PATH, serialized),
    writeFileAtomic(REPO_SEED_PATH, `${serialized}\n`),
  ]);
  const allFailed = results.every((r) => r.status === 'rejected');
  if (allFailed) {
    console.warn('[admin-data] Failed to persist dataset to disk; kept in memory.');
  }
}

async function getDiskStamp(): Promise<string> {
  const stamps = await Promise.all(
    [TMP_ADMIN_DATA_PATH, REPO_SEED_PATH].map(async (filePath) => {
      try {
        const st = await fs.stat(filePath);
        return `${Math.trunc(st.mtimeMs)}:${st.size}`;
      } catch {
        return 'missing';
      }
    })
  );
  return stamps.join('|');
}

async function getDataset(
  forceRefresh = false
): Promise<{ dataset: MatchesAdminDataset; source: DatasetSource }> {
  const state = getAdminState();
  const diskStamp = await getDiskStamp();
  if (state.memoryDataset && !forceRefresh && diskStamp === state.lastDiskStamp) {
    return {
      dataset: state.memoryDataset,
      source: 'local',
    };
  }

  const local = await readLocalDataset();
  state.memoryDataset = local;
  state.lastDiskStamp = await getDiskStamp();
  return { dataset: local, source: 'local' };
}

interface SyncDeletionsPayload {
  customMatches?: Record<string, number>;
  resultOverrides?: Record<string, number>;
  teamPhotos?: Record<string, number>;
}

type AdminMutationBody =
  | { action: 'saveCustomMatch'; match: MatchItem }
  | { action: 'updateMatchSchedule'; match: MatchItem }
  | { action: 'removeCustomMatch'; matchId: string }
  | { action: 'saveMatchResult'; matchId: string; result: MatchResultPayload }
  | { action: 'removeMatchResult'; matchId: string }
  | { action: 'saveTeamPhoto'; photo: TeamPhotoItem }
  | { action: 'removeTeamPhoto'; photoId: string }
  | {
      action: 'syncDataset';
      dataset: MatchesAdminDataset;
      deletions?: SyncDeletionsPayload;
      authoritative?: boolean;
    };

export async function GET(req: NextRequest) {
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  const { dataset, source } = await getDataset(forceRefresh);
  return NextResponse.json(
    { dataset, source },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        Pragma: 'no-cache',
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
    const { dataset: current } = await getDataset(false);
    const nextVersion = Math.max(1, current.version || 1) + 1;
    const nextUpdatedAt = nextMonotonicTimestamp(current.updatedAt);
    let next: MatchesAdminDataset = current;

    switch (body.action) {
      case 'saveCustomMatch': {
        const sanitized = sanitizeMatchItem({ ...body.match, isCustom: true });
        if (!sanitized) {
          return NextResponse.json(
            { error: 'Data jadwal tidak valid.' },
            { status: 400 }
          );
        }
        const filtered = current.customMatches.filter((m) => m.id !== sanitized.id);
        next = {
          ...current,
          version: nextVersion,
          updatedAt: nextUpdatedAt,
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
            existingRes.winner === sanitized.teamB.rw ||
            existingRes.winner === 'Seri'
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
          nextResultOverrides[sanitized.id] = syncedResult;
        }

        next = {
          ...current,
          version: nextVersion,
          updatedAt: nextUpdatedAt,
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
        const nextResultOverrides = { ...current.resultOverrides };
        delete nextResultOverrides[cleanId];
        next = {
          ...current,
          version: nextVersion,
          updatedAt: nextUpdatedAt,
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
        next = {
          ...current,
          version: nextVersion,
          updatedAt: nextUpdatedAt,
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
        const nextResults = { ...current.resultOverrides };
        delete nextResults[cleanId];
        next = {
          ...current,
          version: nextVersion,
          updatedAt: nextUpdatedAt,
          resultOverrides: nextResults,
        };
        break;
      }

      case 'saveTeamPhoto': {
        const sanitizedPhoto = sanitizeTeamPhotoItem(body.photo);
        if (!sanitizedPhoto) {
          return NextResponse.json(
            { error: 'Data foto tim tidak valid atau melebihi batas ukuran 2 MB.' },
            { status: 400 }
          );
        }
        next = {
          ...current,
          version: nextVersion,
          updatedAt: nextUpdatedAt,
          teamPhotos: [
            sanitizedPhoto,
            ...current.teamPhotos.filter((p) => p.id !== sanitizedPhoto.id),
          ],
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
        next = {
          ...current,
          version: nextVersion,
          updatedAt: nextUpdatedAt,
          teamPhotos: current.teamPhotos.filter(
            (p) => p.id !== cleanId && p.id !== prefixedId
          ),
        };
        break;
      }

      case 'syncDataset': {
        const incoming = normalizeDataset(body.dataset);
        const delCustom = body.deletions?.customMatches ?? {};
        const delResults = body.deletions?.resultOverrides ?? {};
        const delPhotos = body.deletions?.teamPhotos ?? {};
        const useAuthoritative =
          Boolean(body.authoritative) && compareDatasetsFreshness(incoming, current) >= 0;

        const customMap = new Map<string, MatchItem>();
        if (!useAuthoritative) {
          for (const m of current.customMatches) {
            if (m?.id && !delCustom[m.id]) customMap.set(m.id, m);
          }
        }
        for (const m of incoming.customMatches) {
          if (m?.id && !delCustom[m.id]) customMap.set(m.id, m);
        }

        const defaultMatchOverrides: Record<string, MatchItem> = useAuthoritative
          ? { ...incoming.defaultMatchOverrides }
          : {
              ...current.defaultMatchOverrides,
              ...incoming.defaultMatchOverrides,
            };

        const rawResults = useAuthoritative
          ? { ...incoming.resultOverrides }
          : {
              ...current.resultOverrides,
              ...incoming.resultOverrides,
            };
        const resultOverrides: Record<string, MatchResultPayload> = {};
        for (const [id, val] of Object.entries(rawResults)) {
          if (!delResults[id]) {
            resultOverrides[id] = val;
          }
        }

        const photoMap = new Map<string, TeamPhotoItem>();
        if (!useAuthoritative) {
          for (const p of current.teamPhotos) {
            if (p?.id && !delPhotos[p.id]) photoMap.set(p.id, p);
          }
        }
        for (const p of incoming.teamPhotos) {
          if (p?.id && !delPhotos[p.id]) photoMap.set(p.id, p);
        }

        next = {
          version: Math.max(nextVersion, (incoming.version || 1) + 1),
          updatedAt: nextMonotonicTimestamp(
            Date.parse(incoming.updatedAt || '') > Date.parse(current.updatedAt || '')
              ? incoming.updatedAt
              : current.updatedAt
          ),
          customMatches: Array.from(customMap.values()),
          defaultMatchOverrides,
          resultOverrides,
          teamPhotos: Array.from(photoMap.values()),
        };
        break;
      }

      default:
        return NextResponse.json(
          { error: 'Aksi tidak dikenal.' },
          { status: 400 }
        );
    }

    state.memoryDataset = next;
    await writeLocalDataset(next);
    state.lastDiskStamp = await getDiskStamp();

    return NextResponse.json({
      ok: true,
      dataset: next,
      source: 'local',
    });
  });
}
