import { NextRequest, NextResponse } from 'next/server';
import type { GalleryItem } from '@/data/pordusData';
import {
  firestoreDeleteDocument,
  firestoreGetDocument,
  firestoreQueryCollection,
  firestoreUpsertDocument,
} from '@/lib/firestoreRest';

export interface GalleryDataset {
  galleryCustomItems: GalleryItem[];
  galleryDefaultOverrides: Record<string, GalleryItem>;
}

const FIRESTORE_CACHE_TTL_MS = 120_000;

let memoryGallery: GalleryDataset | null = null;
let lastFirestoreSyncAt = 0;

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
    galleryCustomItems,
    galleryDefaultOverrides: defaultOverrides,
  };
}

async function getGalleryDataset(forceRefresh = false): Promise<GalleryDataset> {
  const now = Date.now();
  if (
    memoryGallery &&
    !forceRefresh &&
    now - lastFirestoreSyncAt < FIRESTORE_CACHE_TTL_MS
  ) {
    return memoryGallery;
  }

  try {
    const fresh = await loadGalleryFromFirestore();
    memoryGallery = fresh;
    lastFirestoreSyncAt = now;
    return fresh;
  } catch (err) {
    console.error('Firestore read fallback triggered for gallery-data:', err);
    if (memoryGallery) return memoryGallery;
    return { galleryCustomItems: [], galleryDefaultOverrides: {} };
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
        memoryGallery = {
          ...current,
          galleryCustomItems: [
            ...cleanSaved,
            ...current.galleryCustomItems.filter((g) => !newIds.has(g.id)),
          ],
        };
        lastFirestoreSyncAt = Date.now();

        return NextResponse.json({ ok: true, items: cleanSaved });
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

        const existing = await firestoreGetDocument('gallery_items', baseItem.id);
        if (existing) {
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
            }
          );
        } else {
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

        if (updatedItem.isCustom) {
          const exists = current.galleryCustomItems.some(
            (g) => g.id === updatedItem.id
          );
          memoryGallery = {
            ...current,
            galleryCustomItems: exists
              ? current.galleryCustomItems.map((g) =>
                  g.id === updatedItem.id ? updatedItem : g
                )
              : [updatedItem, ...current.galleryCustomItems],
          };
        } else {
          memoryGallery = {
            ...current,
            galleryDefaultOverrides: {
              ...current.galleryDefaultOverrides,
              [updatedItem.id]: { ...updatedItem, isCustom: false },
            },
          };
        }
        lastFirestoreSyncAt = Date.now();

        return NextResponse.json({ ok: true, updatedItem });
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
        memoryGallery = {
          ...current,
          galleryCustomItems: current.galleryCustomItems.filter(
            (g) => g.id !== cleanId
          ),
        };
        lastFirestoreSyncAt = Date.now();

        return NextResponse.json({ ok: true, removedId: cleanId });
      }

      default:
        return NextResponse.json(
          { error: 'Aksi tidak dikenal.' },
          { status: 400 }
        );
    }
  } catch (err) {
    console.error('Failed to persist gallery mutation to Firestore:', err);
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
}
