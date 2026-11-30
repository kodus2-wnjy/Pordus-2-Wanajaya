import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import type { MatchItem } from '@/data/pordusData';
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
}

const TMP_ADMIN_DATA_PATH = path.join(os.tmpdir(), 'pordus2-matches-data.json');
const REPO_SEED_PATH = path.join(process.cwd(), 'data', 'admin-data-seed.json');
const FIRESTORE_CACHE_TTL_MS = 45 * 1000;

let memoryDataset: MatchesAdminDataset | null = null;
let lastFirestoreSyncAt = 0;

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

  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
    customMatches,
    defaultMatchOverrides,
    resultOverrides,
  };
}

async function readLocalFallbackDataset(): Promise<MatchesAdminDataset> {
  const candidates: MatchesAdminDataset[] = [];
  for (const filePath of [TMP_ADMIN_DATA_PATH, REPO_SEED_PATH]) {
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      candidates.push(normalizeDataset(JSON.parse(raw)));
    } catch {
      // Try next fallback
    }
  }
  if (candidates.length === 0) {
    return normalizeDataset(seedDataJson);
  }
  candidates.sort((a, b) => {
    const tsA = Date.parse(a.updatedAt || '') || 0;
    const tsB = Date.parse(b.updatedAt || '') || 0;
    return tsB - tsA;
  });
  return candidates[0];
}

async function writeLocalFallbackDataset(dataset: MatchesAdminDataset): Promise<void> {
  const serialized = JSON.stringify(dataset, null, 2);
  await Promise.allSettled([
    fs.writeFile(TMP_ADMIN_DATA_PATH, serialized, 'utf-8'),
    fs.writeFile(REPO_SEED_PATH, `${serialized}\n`, 'utf-8'),
  ]);
}

async function loadFromFirestore(): Promise<MatchesAdminDataset> {
  const [matchDocs, resultDocs] = await Promise.all([
    firestoreQueryCollection('custom_matches', 500),
    firestoreQueryCollection('match_results', 500),
  ]);

  const customMatches: MatchItem[] = [];
  const defaultMatchOverrides: Record<string, MatchItem> = {};
  const resultOverrides: Record<string, MatchResultPayload> = {};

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

  customMatches.sort(
    (a, b) => compareMatchesByDateTime(a, b) || a.id.localeCompare(b.id)
  );

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    customMatches,
    defaultMatchOverrides,
    resultOverrides,
  };
}

async function getDataset(forceRefresh = false): Promise<MatchesAdminDataset> {
  const now = Date.now();
  if (
    memoryDataset &&
    ((!forceRefresh && now - lastFirestoreSyncAt < FIRESTORE_CACHE_TTL_MS) ||
      isFirestoreReadQuotaBackedOff())
  ) {
    return memoryDataset;
  }

  if (isFirestoreReadQuotaBackedOff()) {
    const fallback = await readLocalFallbackDataset();
    memoryDataset = fallback;
    lastFirestoreSyncAt = now;
    return fallback;
  }

  try {
    const fresh = await loadFromFirestore();
    memoryDataset = fresh;
    lastFirestoreSyncAt = now;
    void writeLocalFallbackDataset(fresh);
    return fresh;
  } catch (err) {
    if (!(err instanceof FirestoreQuotaError)) {
      console.warn('Firestore read fallback triggered for admin-data:', err);
    }
    if (memoryDataset) {
      lastFirestoreSyncAt = now;
      return memoryDataset;
    }
    const fallback = await readLocalFallbackDataset();
    memoryDataset = fallback;
    lastFirestoreSyncAt = now;
    return fallback;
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

  const updateMaskPaths = [...Object.keys(updatePayload), 'updatedAt'];
  const createPayload = {
    id: match.id,
    ...updatePayload,
    isCustom: Boolean(match.isCustom),
  };

  if (preferCreate) {
    try {
      await firestoreUpsertDocument('custom_matches', match.id, createPayload, {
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
      await firestoreUpsertDocument('custom_matches', match.id, updatePayload, {
        timestampFields: ['updatedAt'],
        updateMaskPaths,
        mustExist: true,
      });
      return;
    }
  }

  try {
    await firestoreUpsertDocument('custom_matches', match.id, updatePayload, {
      timestampFields: ['updatedAt'],
      updateMaskPaths,
      mustExist: true,
    });
  } catch (err) {
    if (
      !(err instanceof FirestoreNotFoundError) &&
      !(err instanceof FirestorePermissionError)
    ) {
      throw err;
    }
    await firestoreUpsertDocument('custom_matches', match.id, createPayload, {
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

type AdminMutationBody =
  | { action: 'saveCustomMatch'; match: MatchItem }
  | { action: 'updateMatchSchedule'; match: MatchItem }
  | { action: 'removeCustomMatch'; matchId: string }
  | { action: 'saveMatchResult'; matchId: string; result: MatchResultPayload }
  | { action: 'removeMatchResult'; matchId: string };

export async function GET(req: NextRequest) {
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  const dataset = await getDataset(forceRefresh);
  return NextResponse.json(
    { dataset },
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

  const current = await getDataset(false);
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
          let syncedBadminton = existingRes.badmintonDoubles;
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
            ...existingRes,
            status: sanitized.status,
            ...(validWinner ? { winner: validWinner } : { winner: undefined }),
            ...(syncedBadminton ? { badmintonDoubles: syncedBadminton } : {}),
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

  memoryDataset = next;
  lastFirestoreSyncAt = Date.now();
  void writeLocalFallbackDataset(next);

  return NextResponse.json({ ok: true, dataset: next });
}
