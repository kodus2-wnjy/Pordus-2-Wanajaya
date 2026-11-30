import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import type { GalleryItem, MatchItem } from '@/data/pordusData';
import type { MatchResultPayload } from '@/components/MatchResultForm';
import seedDataJson from '@/data/admin-data-seed.json';

export interface AdminDataset {
  version: number;
  updatedAt: string;
  customMatches: MatchItem[];
  defaultMatchOverrides: Record<string, MatchItem>;
  resultOverrides: Record<string, MatchResultPayload>;
  galleryCustomItems: GalleryItem[];
  galleryDefaultOverrides: Record<string, GalleryItem>;
}

const TMP_ADMIN_DATA_PATH = path.join(os.tmpdir(), 'pordus2-admin-data.json');
const REPO_SEED_PATH = path.join(process.cwd(), 'data', 'admin-data-seed.json');

let memoryDataset: AdminDataset | null = null;

function sanitizeId(raw: unknown): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
}

function sanitizeMatchItem(raw: unknown): MatchItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeId(obj.id);
  if (!id) return null;

  const teamA =
    obj.teamA && typeof obj.teamA === 'object'
      ? (obj.teamA as MatchItem['teamA'])
      : { rw: 'RW 015' };
  const teamB =
    obj.teamB && typeof obj.teamB === 'object'
      ? (obj.teamB as MatchItem['teamB'])
      : { rw: 'RW 016' };

  const match: MatchItem = {
    id,
    sport: (obj.sport as MatchItem['sport']) || 'Bulu Tangkis',
    category: String(obj.category || '').trim() || 'Dewasa',
    round: String(obj.round || '').trim() || 'Penyisihan',
    teamA: {
      rw: String(teamA.rw || '').trim() || 'RW 015',
      ...(teamA.name ? { name: String(teamA.name) } : {}),
      ...(teamA.logo ? { logo: String(teamA.logo) } : {}),
      ...(typeof teamA.score === 'number' ? { score: teamA.score } : {}),
    },
    teamB: {
      rw: String(teamB.rw || '').trim() || 'RW 016',
      ...(teamB.name ? { name: String(teamB.name) } : {}),
      ...(teamB.logo ? { logo: String(teamB.logo) } : {}),
      ...(typeof teamB.score === 'number' ? { score: teamB.score } : {}),
    },
    date: String(obj.date || '').trim(),
    time: String(obj.time || '').trim(),
    venue: String(obj.venue || '').trim(),
    status: (obj.status as MatchItem['status']) || 'Segera',
    ...(obj.winner ? { winner: String(obj.winner) } : {}),
    ...(Array.isArray(obj.sets) ? { sets: obj.sets as MatchItem['sets'] } : {}),
    ...(Array.isArray(obj.badmintonDoubles)
      ? { badmintonDoubles: obj.badmintonDoubles as MatchItem['badmintonDoubles'] }
      : {}),
    ...(Array.isArray(obj.tableTennisMatches)
      ? { tableTennisMatches: obj.tableTennisMatches as MatchItem['tableTennisMatches'] }
      : {}),
    ...(Array.isArray(obj.futsalGoalScorers)
      ? { futsalGoalScorers: obj.futsalGoalScorers as MatchItem['futsalGoalScorers'] }
      : {}),
    ...(typeof obj.isCustom === 'boolean' ? { isCustom: obj.isCustom } : {}),
  };

  return match;
}

function sanitizeGalleryItem(raw: unknown): GalleryItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeId(obj.id);
  const title = String(obj.title || '').trim().slice(0, 160);
  const imageUrl = String(obj.imageUrl || '').trim();
  if (!id || !title || !imageUrl) return null;

  return {
    id,
    title,
    category: (obj.category as GalleryItem['category']) || 'Seremoni',
    imageUrl,
    caption: String(obj.caption || '').trim().slice(0, 500),
    date: String(obj.date || '').trim().slice(0, 80),
    ...(typeof obj.isCustom === 'boolean' ? { isCustom: obj.isCustom } : {}),
  };
}

function normalizeDataset(raw: unknown): AdminDataset {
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
      if (cleanKey && val && typeof val === 'object') {
        resultOverrides[cleanKey] = val as MatchResultPayload;
      }
    }
  }

  const galleryCustomItems = Array.isArray(obj.galleryCustomItems)
    ? obj.galleryCustomItems
        .map(sanitizeGalleryItem)
        .filter((g): g is GalleryItem => g !== null)
    : [];

  const galleryDefaultOverrides: Record<string, GalleryItem> = {};
  if (obj.galleryDefaultOverrides && typeof obj.galleryDefaultOverrides === 'object') {
    for (const [key, val] of Object.entries(
      obj.galleryDefaultOverrides as Record<string, unknown>
    )) {
      const sanitized = sanitizeGalleryItem(val);
      if (sanitized) {
        galleryDefaultOverrides[sanitizeId(key) || sanitized.id] = {
          ...sanitized,
          isCustom: false,
        };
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
    galleryCustomItems,
    galleryDefaultOverrides,
  };
}

async function readDatasetFromFile(filePath: string): Promise<AdminDataset | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return normalizeDataset(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function readDataset(): Promise<AdminDataset> {
  if (memoryDataset) {
    return memoryDataset;
  }

  const fromTmp = await readDatasetFromFile(TMP_ADMIN_DATA_PATH);
  if (fromTmp) {
    memoryDataset = fromTmp;
    return fromTmp;
  }

  const fromRepo = await readDatasetFromFile(REPO_SEED_PATH);
  if (fromRepo) {
    memoryDataset = fromRepo;
    return fromRepo;
  }

  const bundled = normalizeDataset(seedDataJson);
  memoryDataset = bundled;
  return bundled;
}

async function writeDataset(next: AdminDataset): Promise<void> {
  const normalized: AdminDataset = {
    ...next,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
  memoryDataset = normalized;

  const serialized = JSON.stringify(normalized, null, 2);
  await Promise.allSettled([
    fs.writeFile(TMP_ADMIN_DATA_PATH, serialized, 'utf-8'),
    fs.writeFile(REPO_SEED_PATH, serialized, 'utf-8'),
  ]);
}

type AdminMutationBody =
  | { action: 'saveCustomMatch'; match: MatchItem }
  | { action: 'updateMatchSchedule'; match: MatchItem }
  | { action: 'removeCustomMatch'; matchId: string }
  | { action: 'saveMatchResult'; matchId: string; result: MatchResultPayload }
  | { action: 'removeMatchResult'; matchId: string }
  | { action: 'saveGalleryItems'; items: GalleryItem[] }
  | {
      action: 'updateGalleryItem';
      item: GalleryItem;
      patch: {
        title: string;
        category: GalleryItem['category'];
        caption: string;
        date: string;
      };
    }
  | { action: 'removeGalleryItem'; itemId: string };

export async function GET() {
  const dataset = await readDataset();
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
    return NextResponse.json({ error: 'Payload permintaan tidak valid.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json({ error: 'Aksi perubahan data tidak valid.' }, { status: 400 });
  }

  const current = await readDataset();
  let next: AdminDataset = current;

  switch (body.action) {
    case 'saveCustomMatch': {
      const sanitized = sanitizeMatchItem(body.match);
      if (!sanitized) {
        return NextResponse.json({ error: 'Data jadwal tidak valid.' }, { status: 400 });
      }
      const filtered = current.customMatches.filter((m) => m.id !== sanitized.id);
      next = {
        ...current,
        customMatches: [...filtered, { ...sanitized, isCustom: true }],
      };
      break;
    }

    case 'updateMatchSchedule': {
      const sanitized = sanitizeMatchItem(body.match);
      if (!sanitized) {
        return NextResponse.json({ error: 'Data pembaruan jadwal tidak valid.' }, { status: 400 });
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
        nextResultOverrides[sanitized.id] = {
          ...nextResultOverrides[sanitized.id],
          status: sanitized.status,
        };
      }

      next = {
        ...current,
        customMatches: nextCustomMatches,
        defaultMatchOverrides: nextDefaultOverrides,
        resultOverrides: nextResultOverrides,
      };
      break;
    }

    case 'removeCustomMatch': {
      const cleanId = sanitizeId(body.matchId);
      if (!cleanId) {
        return NextResponse.json({ error: 'ID jadwal tidak valid.' }, { status: 400 });
      }
      const nextResultOverrides = { ...current.resultOverrides };
      delete nextResultOverrides[cleanId];
      next = {
        ...current,
        customMatches: current.customMatches.filter((m) => m.id !== cleanId),
        resultOverrides: nextResultOverrides,
      };
      break;
    }

    case 'saveMatchResult': {
      const cleanId = sanitizeId(body.matchId);
      if (!cleanId || !body.result || typeof body.result !== 'object') {
        return NextResponse.json({ error: 'Data hasil pertandingan tidak valid.' }, { status: 400 });
      }
      next = {
        ...current,
        resultOverrides: {
          ...current.resultOverrides,
          [cleanId]: body.result,
        },
      };
      break;
    }

    case 'removeMatchResult': {
      const cleanId = sanitizeId(body.matchId);
      if (!cleanId) {
        return NextResponse.json({ error: 'ID pertandingan tidak valid.' }, { status: 400 });
      }
      const nextResults = { ...current.resultOverrides };
      delete nextResults[cleanId];
      next = {
        ...current,
        resultOverrides: nextResults,
      };
      break;
    }

    case 'saveGalleryItems': {
      if (!Array.isArray(body.items) || body.items.length === 0) {
        return NextResponse.json({ error: 'Daftar foto galeri tidak boleh kosong.' }, { status: 400 });
      }
      const validItems = body.items
        .map((item) => sanitizeGalleryItem({ ...item, isCustom: true }))
        .filter((item): item is GalleryItem => item !== null);

      if (validItems.length === 0) {
        return NextResponse.json({ error: 'Data foto galeri tidak valid.' }, { status: 400 });
      }

      const newIds = new Set(validItems.map((g) => g.id));
      next = {
        ...current,
        galleryCustomItems: [
          ...validItems,
          ...current.galleryCustomItems.filter((g) => !newIds.has(g.id)),
        ],
      };
      break;
    }

    case 'updateGalleryItem': {
      const baseItem = sanitizeGalleryItem(body.item);
      if (!baseItem || !body.patch || typeof body.patch !== 'object') {
        return NextResponse.json({ error: 'Data edit foto tidak valid.' }, { status: 400 });
      }
      const updatedItem: GalleryItem = {
        ...baseItem,
        title: String(body.patch.title || '').trim().slice(0, 160) || baseItem.title,
        category: body.patch.category || baseItem.category,
        caption: String(body.patch.caption || '').trim().slice(0, 500),
        date: String(body.patch.date || '').trim().slice(0, 80) || baseItem.date,
      };

      if (baseItem.isCustom) {
        const exists = current.galleryCustomItems.some((g) => g.id === updatedItem.id);
        next = {
          ...current,
          galleryCustomItems: exists
            ? current.galleryCustomItems.map((g) =>
                g.id === updatedItem.id ? updatedItem : g
              )
            : [{ ...updatedItem, isCustom: true }, ...current.galleryCustomItems],
        };
      } else {
        next = {
          ...current,
          galleryDefaultOverrides: {
            ...current.galleryDefaultOverrides,
            [updatedItem.id]: { ...updatedItem, isCustom: false },
          },
        };
      }
      break;
    }

    case 'removeGalleryItem': {
      const cleanId = sanitizeId(body.itemId);
      if (!cleanId) {
        return NextResponse.json({ error: 'ID foto tidak valid.' }, { status: 400 });
      }
      next = {
        ...current,
        galleryCustomItems: current.galleryCustomItems.filter((g) => g.id !== cleanId),
      };
      break;
    }

    default:
      return NextResponse.json({ error: 'Aksi tidak dikenal.' }, { status: 400 });
  }

  await writeDataset(next);
  return NextResponse.json({ ok: true, dataset: memoryDataset });
}
