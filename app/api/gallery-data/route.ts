import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import type { GalleryItem } from '@/data/pordusData';
import gallerySeedJson from '@/data/gallery-data-seed.json';
import {
  FirestoreNotFoundError,
  FirestorePermissionError,
  FirestoreQuotaError,
  firestoreDeleteDocument,
  firestoreQueryCollection,
  firestoreUpsertDocument,
  isFirestoreReadQuotaBackedOff,
} from '@/lib/firestoreRest';

export interface GalleryDataset {
  updatedAt?: string;
  galleryCustomItems: GalleryItem[];
  galleryDefaultOverrides: Record<string, GalleryItem>;
}

const TMP_GALLERY_DATA_PATH = path.join(os.tmpdir(), 'pordus2-gallery-data.json');
const REPO_GALLERY_SEED_PATH = path.join(process.cwd(), 'data', 'gallery-data-seed.json');
const FIRESTORE_CACHE_TTL_MS = 10 * 60 * 1000;

interface GalleryGlobalState {
  memoryGallery: GalleryDataset | null;
  lastFirestoreSyncAt: number;
  mutationSeq: number;
  writeQueue: Promise<void>;
}

const globalForGalleryData = globalThis as typeof globalThis & {
  __pordusGalleryDataState?: GalleryGlobalState;
};

function getGalleryState(): GalleryGlobalState {
  if (!globalForGalleryData.__pordusGalleryDataState) {
    globalForGalleryData.__pordusGalleryDataState = {
      memoryGallery: null,
      lastFirestoreSyncAt: 0,
      mutationSeq: 0,
      writeQueue: Promise.resolve(),
    };
  }
  return globalForGalleryData.__pordusGalleryDataState;
}

function withGalleryWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const state = getGalleryState();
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

const ALLOWED_CATEGORIES: GalleryItem['category'][] = [
  'Bulutangkis',
  'Bola Voli',
  'Tenis Meja',
  'Futsal Anak',
  'Seremoni',
];

function sanitizeGalleryItem(raw: unknown): (GalleryItem & { createdAt?: number }) | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeId(obj.id);
  const title = String(obj.title || '').trim().slice(0, 160);
  const imageUrl = String(obj.imageUrl || '').trim().slice(0, 900000);
  const date = String(obj.date || '15/11/2026').trim().slice(0, 80) || '15/11/2026';
  if (!id || !title || !imageUrl) return null;

  const category = ALLOWED_CATEGORIES.includes(obj.category as GalleryItem['category'])
    ? (obj.category as GalleryItem['category'])
    : 'Seremoni';

  return {
    id,
    title,
    category,
    imageUrl,
    caption: String(obj.caption || '').trim().slice(0, 500),
    date,
    isCustom: typeof obj.isCustom === 'boolean' ? obj.isCustom : true,
    ...(typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? { createdAt: obj.createdAt }
      : {}),
  };
}

function normalizeGalleryDataset(raw: unknown): GalleryDataset {
  const parsed = raw && typeof raw === 'object' ? (raw as Partial<GalleryDataset>) : {};
  const galleryCustomItems = Array.isArray(parsed.galleryCustomItems)
    ? parsed.galleryCustomItems
        .map((item) => sanitizeGalleryItem(item))
        .filter((item): item is GalleryItem => item !== null)
    : [];
  const galleryDefaultOverrides: Record<string, GalleryItem> = {};
  if (
    parsed.galleryDefaultOverrides &&
    typeof parsed.galleryDefaultOverrides === 'object'
  ) {
    for (const [k, v] of Object.entries(parsed.galleryDefaultOverrides)) {
      const sanitized = sanitizeGalleryItem(v);
      if (sanitized) {
        galleryDefaultOverrides[sanitizeId(k) || sanitized.id] = {
          ...sanitized,
          isCustom: false,
        };
      }
    }
  }
  return {
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    galleryCustomItems,
    galleryDefaultOverrides,
  };
}

function scoreGalleryFreshness(ds: GalleryDataset): number {
  const ts = Date.parse(ds.updatedAt || '') || 0;
  if (ts > 0) return ts;
  return ds.galleryCustomItems.length + Object.keys(ds.galleryDefaultOverrides).length;
}

async function readLocalFallbackGallery(): Promise<GalleryDataset> {
  const candidates: GalleryDataset[] = [normalizeGalleryDataset(gallerySeedJson)];
  for (const filePath of [TMP_GALLERY_DATA_PATH, REPO_GALLERY_SEED_PATH]) {
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      candidates.push(normalizeGalleryDataset(JSON.parse(raw)));
    } catch {
      // Try next fallback
    }
  }
  candidates.sort((a, b) => scoreGalleryFreshness(b) - scoreGalleryFreshness(a));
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

async function writeLocalFallbackGallery(data: GalleryDataset): Promise<void> {
  const serialized = JSON.stringify(data);
  await Promise.allSettled([
    writeFileAtomic(TMP_GALLERY_DATA_PATH, serialized),
    writeFileAtomic(REPO_GALLERY_SEED_PATH, `${serialized}\n`),
  ]);
}

async function loadGalleryFromFirestore(): Promise<GalleryDataset> {
  const docs = await firestoreQueryCollection('gallery_items', 500);
  const customWithTime: Array<GalleryItem & { createdAt?: number }> = [];
  const defaultOverrides: Record<string, GalleryItem> = {};

  for (const doc of docs) {
    const sanitized = sanitizeGalleryItem({ ...doc.data, id: doc.data.id || doc.id });
    if (!sanitized) continue;
    if (sanitized.isCustom === false) {
      const { createdAt: _ignored, ...clean } = sanitized;
      void _ignored;
      defaultOverrides[clean.id] = { ...clean, isCustom: false };
    } else {
      customWithTime.push({ ...sanitized, isCustom: true });
    }
  }

  customWithTime.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const galleryCustomItems: GalleryItem[] = customWithTime.map((item) => {
    const { createdAt: _ignored, ...clean } = item;
    void _ignored;
    return clean;
  });

  return {
    updatedAt: new Date().toISOString(),
    galleryCustomItems,
    galleryDefaultOverrides: defaultOverrides,
  };
}

async function getGalleryDataset(forceRefresh = false): Promise<GalleryDataset> {
  const state = getGalleryState();
  const now = Date.now();
  if (
    state.memoryGallery &&
    ((!forceRefresh && now - state.lastFirestoreSyncAt < FIRESTORE_CACHE_TTL_MS) ||
      isFirestoreReadQuotaBackedOff())
  ) {
    return state.memoryGallery;
  }

  if (isFirestoreReadQuotaBackedOff()) {
    const fallback = await readLocalFallbackGallery();
    state.memoryGallery = fallback;
    state.lastFirestoreSyncAt = now;
    return fallback;
  }

  const startSeq = state.mutationSeq;
  try {
    const fresh = await loadGalleryFromFirestore();
    if (state.mutationSeq !== startSeq && state.memoryGallery) {
      return state.memoryGallery;
    }
    state.memoryGallery = fresh;
    state.lastFirestoreSyncAt = now;
    await writeLocalFallbackGallery(fresh);
    return fresh;
  } catch (err) {
    if (!(err instanceof FirestoreQuotaError)) {
      console.warn('Firestore read fallback triggered for gallery-data:', err);
    }
    if (state.memoryGallery) {
      state.lastFirestoreSyncAt = now;
      return state.memoryGallery;
    }
    const fallback = await readLocalFallbackGallery();
    state.memoryGallery = fallback;
    state.lastFirestoreSyncAt = now;
    return fallback;
  }
}

type GalleryMutationBody =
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

export async function GET(req: NextRequest) {
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  const gallery = await getGalleryDataset(forceRefresh);
  return NextResponse.json(gallery, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(req: NextRequest) {
  let body: GalleryMutationBody;
  try {
    body = (await req.json()) as GalleryMutationBody;
  } catch {
    return NextResponse.json(
      { error: 'Payload galeri tidak valid.' },
      { status: 400 }
    );
  }

  if (!body || typeof body !== 'object' || !('action' in body)) {
    return NextResponse.json(
      { error: 'Aksi perubahan galeri tidak valid.' },
      { status: 400 }
    );
  }

  return withGalleryWriteLock(async () => {
    const state = getGalleryState();
    const current = await getGalleryDataset(false);

    try {
      switch (body.action) {
        case 'saveGalleryItems': {
          if (!Array.isArray(body.items) || body.items.length === 0) {
            return NextResponse.json(
              { error: 'Daftar foto galeri tidak boleh kosong.' },
              { status: 400 }
            );
          }

          const baseTs = Date.now();
          const validItems = body.items
            .map((item, idx) =>
              sanitizeGalleryItem({
                ...item,
                isCustom: true,
                createdAt: baseTs + (body.items.length - idx),
              })
            )
            .filter(
              (item): item is GalleryItem & { createdAt?: number } => item !== null
            );

          if (validItems.length === 0) {
            return NextResponse.json(
              { error: 'Data foto galeri tidak valid atau terlalu besar.' },
              { status: 400 }
            );
          }

          await Promise.all(
            validItems.map((item) =>
              firestoreUpsertDocument('gallery_items', item.id, {
                id: item.id,
                title: item.title,
                category: item.category,
                imageUrl: item.imageUrl,
                caption: item.caption,
                date: item.date,
                isCustom: true,
                createdAt: item.createdAt || baseTs,
              })
            )
          );

          const cleanSaved: GalleryItem[] = validItems.map((item) => {
            const { createdAt: _ignored, ...clean } = item;
            void _ignored;
            return clean;
          });
          const newIds = new Set(cleanSaved.map((g) => g.id));
          const nextGallery: GalleryDataset = {
            ...current,
            updatedAt: new Date().toISOString(),
            galleryCustomItems: [
              ...cleanSaved,
              ...current.galleryCustomItems.filter((g) => !newIds.has(g.id)),
            ],
          };
          state.mutationSeq += 1;
          state.memoryGallery = nextGallery;
          state.lastFirestoreSyncAt = Date.now();
          await writeLocalFallbackGallery(nextGallery);

          return NextResponse.json({
            ok: true,
            updatedAt: nextGallery.updatedAt,
            items: cleanSaved,
          });
        }

        case 'updateGalleryItem': {
          const baseItem = sanitizeGalleryItem(body.item);
          if (!baseItem || !body.patch || typeof body.patch !== 'object') {
            return NextResponse.json(
              { error: 'Data edit foto tidak valid.' },
              { status: 400 }
            );
          }

          const cleanTitle =
            String(body.patch.title || '').trim().slice(0, 160) || baseItem.title;
          const cleanCategory = ALLOWED_CATEGORIES.includes(body.patch.category)
            ? body.patch.category
            : baseItem.category;
          const cleanCaption = String(body.patch.caption || '').trim().slice(0, 500);
          const cleanDate =
            String(body.patch.date || '').trim().slice(0, 80) || baseItem.date;

          try {
            await firestoreUpsertDocument(
              'gallery_items',
              baseItem.id,
              {
                title: cleanTitle,
                category: cleanCategory,
                caption: cleanCaption,
                date: cleanDate,
              },
              {
                updateMaskPaths: ['title', 'category', 'caption', 'date'],
                mustExist: true,
              }
            );
          } catch (err) {
            if (
              !(err instanceof FirestoreNotFoundError) &&
              !(err instanceof FirestorePermissionError)
            ) {
              throw err;
            }
            await firestoreUpsertDocument(
              'gallery_items',
              baseItem.id,
              {
                id: baseItem.id,
                title: cleanTitle,
                category: cleanCategory,
                imageUrl: baseItem.imageUrl,
                caption: cleanCaption,
                date: cleanDate,
                isCustom: Boolean(baseItem.isCustom),
                createdAt: Date.now(),
              },
              { mustNotExist: true }
            );
          }

          const updatedItem: GalleryItem = {
            id: baseItem.id,
            title: cleanTitle,
            category: cleanCategory,
            imageUrl: baseItem.imageUrl,
            caption: cleanCaption,
            date: cleanDate,
            isCustom: Boolean(baseItem.isCustom),
          };

          let nextGallery: GalleryDataset;
          if (updatedItem.isCustom) {
            const exists = current.galleryCustomItems.some(
              (g) => g.id === updatedItem.id
            );
            nextGallery = {
              ...current,
              updatedAt: new Date().toISOString(),
              galleryCustomItems: exists
                ? current.galleryCustomItems.map((g) =>
                    g.id === updatedItem.id ? updatedItem : g
                  )
                : [updatedItem, ...current.galleryCustomItems],
            };
          } else {
            nextGallery = {
              ...current,
              updatedAt: new Date().toISOString(),
              galleryDefaultOverrides: {
                ...current.galleryDefaultOverrides,
                [updatedItem.id]: { ...updatedItem, isCustom: false },
              },
            };
          }
          state.mutationSeq += 1;
          state.memoryGallery = nextGallery;
          state.lastFirestoreSyncAt = Date.now();
          await writeLocalFallbackGallery(nextGallery);

          return NextResponse.json({
            ok: true,
            updatedAt: nextGallery.updatedAt,
            updatedItem,
          });
        }

        case 'removeGalleryItem': {
          const cleanId = sanitizeId(body.itemId);
          if (!cleanId) {
            return NextResponse.json(
              { error: 'ID foto tidak valid.' },
              { status: 400 }
            );
          }

          await firestoreDeleteDocument('gallery_items', cleanId);
          const nextGallery: GalleryDataset = {
            ...current,
            updatedAt: new Date().toISOString(),
            galleryCustomItems: current.galleryCustomItems.filter(
              (g) => g.id !== cleanId
            ),
          };
          state.mutationSeq += 1;
          state.memoryGallery = nextGallery;
          state.lastFirestoreSyncAt = Date.now();
          await writeLocalFallbackGallery(nextGallery);

          return NextResponse.json({
            ok: true,
            updatedAt: nextGallery.updatedAt,
            removedId: cleanId,
          });
        }

        default:
          return NextResponse.json(
            { error: 'Aksi tidak dikenal.' },
            { status: 400 }
          );
      }
    } catch (err) {
      console.warn('Failed to persist gallery mutation to Firestore:', err);
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? `Gagal menyimpan foto ke database: ${err.message}`
              : 'Gagal menyimpan foto ke database.',
        },
        { status: 500 }
      );
    }
  });
}
