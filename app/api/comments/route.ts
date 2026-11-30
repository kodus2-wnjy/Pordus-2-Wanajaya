import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import {
  FirestoreQuotaError,
  firestoreDeleteDocument,
  firestoreQueryCollection,
  firestoreUpsertDocument,
  isFirestoreReadQuotaBackedOff,
} from '@/lib/firestoreRest';

export interface StoredComment {
  id: string;
  parentId?: string;
  name: string;
  rw: string;
  message: string;
  createdAt: number;
}

interface CommentsStoreData {
  comments: StoredComment[];
  deletedIds: string[];
}

const COMMENTS_FILE_PATH = path.join(os.tmpdir(), 'pordus2-comments.json');
const FIRESTORE_CACHE_TTL_MS = 30 * 1000;

let memoryStore: CommentsStoreData | null = null;
let lastFirestoreSyncAt = 0;

function sanitizeComment(raw: unknown): StoredComment | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const cleanId = String(obj.id || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const name = String(obj.name || '').trim().slice(0, 80);
  const message = String(obj.message || '').trim().slice(0, 500);
  if (!cleanId || name.length < 2 || message.length < 3) return null;

  const cleanParentId =
    typeof obj.parentId === 'string'
      ? obj.parentId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128)
      : '';
  const rw =
    String(obj.rw || 'Umum / Warga').trim().slice(0, 32) || 'Umum / Warga';
  const createdAt =
    Number(obj.createdAt) > 0 ? Number(obj.createdAt) : Date.now();

  return {
    id: cleanId,
    ...(cleanParentId ? { parentId: cleanParentId } : {}),
    name,
    rw,
    message,
    createdAt,
  };
}

async function readLocalStore(): Promise<CommentsStoreData> {
  try {
    const raw = await fs.readFile(COMMENTS_FILE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<CommentsStoreData>;
    const comments = Array.isArray(parsed.comments)
      ? parsed.comments
          .map(sanitizeComment)
          .filter((c): c is StoredComment => c !== null)
      : [];
    const deletedIds = Array.isArray(parsed.deletedIds)
      ? parsed.deletedIds.filter((id): id is string => typeof id === 'string')
      : [];
    return { comments, deletedIds };
  } catch {
    return { comments: [], deletedIds: [] };
  }
}

async function writeLocalStore(data: CommentsStoreData): Promise<void> {
  try {
    await fs.writeFile(
      COMMENTS_FILE_PATH,
      JSON.stringify(data, null, 2),
      'utf-8'
    );
  } catch {
    // Ignore local fallback errors
  }
}

async function readStore(forceRefresh = false): Promise<CommentsStoreData> {
  const now = Date.now();
  if (
    memoryStore &&
    ((!forceRefresh && now - lastFirestoreSyncAt < FIRESTORE_CACHE_TTL_MS) ||
      isFirestoreReadQuotaBackedOff())
  ) {
    return memoryStore;
  }

  if (isFirestoreReadQuotaBackedOff()) {
    const local = await readLocalStore();
    memoryStore = local;
    lastFirestoreSyncAt = now;
    return local;
  }

  try {
    const docs = await firestoreQueryCollection('comments', 300);
    const comments = docs
      .map((doc) => sanitizeComment({ ...doc.data, id: doc.data.id || doc.id }))
      .filter((c): c is StoredComment => c !== null)
      .sort((a, b) => b.createdAt - a.createdAt);

    const fallbackStore = memoryStore ?? (await readLocalStore());
    const nextStore: CommentsStoreData = {
      comments,
      deletedIds: fallbackStore.deletedIds,
    };
    memoryStore = nextStore;
    lastFirestoreSyncAt = now;
    void writeLocalStore(nextStore);
    return nextStore;
  } catch (err) {
    if (!(err instanceof FirestoreQuotaError)) {
      console.warn('Firestore read fallback triggered for comments:', err);
    }
    if (memoryStore) {
      lastFirestoreSyncAt = now;
      return memoryStore;
    }
    const local = await readLocalStore();
    memoryStore = local;
    lastFirestoreSyncAt = now;
    return local;
  }
}

export async function GET() {
  const store = await readStore(false);
  return NextResponse.json(
    {
      comments: store.comments,
      deletedIds: store.deletedIds,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Payload komentar tidak valid.' },
      { status: 400 }
    );
  }

  const sanitized = sanitizeComment(body);
  if (!sanitized) {
    return NextResponse.json(
      { error: 'Nama (min. 2 huruf) dan komentar (min. 3 huruf) wajib diisi.' },
      { status: 400 }
    );
  }

  try {
    await firestoreUpsertDocument(
      'comments',
      sanitized.id,
      {
        id: sanitized.id,
        ...(sanitized.parentId ? { parentId: sanitized.parentId } : {}),
        name: sanitized.name,
        rw: sanitized.rw,
        message: sanitized.message,
        createdAt: sanitized.createdAt,
      },
      { mustNotExist: true }
    );
  } catch (err) {
    console.error('Failed to save comment to Firestore:', err);
    return NextResponse.json(
      { error: 'Gagal menyimpan komentar ke database. Coba lagi.' },
      { status: 500 }
    );
  }

  const store = await readStore(false);
  const nextStore: CommentsStoreData = {
    comments: [
      sanitized,
      ...store.comments.filter((c) => c.id !== sanitized.id),
    ].sort((a, b) => b.createdAt - a.createdAt),
    deletedIds: store.deletedIds.filter((id) => id !== sanitized.id),
  };
  memoryStore = nextStore;
  lastFirestoreSyncAt = Date.now();
  void writeLocalStore(nextStore);

  return NextResponse.json({ ok: true, comment: sanitized });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id')?.trim() || '';
  const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!cleanId) {
    return NextResponse.json(
      { error: 'ID komentar tidak valid.' },
      { status: 400 }
    );
  }

  const store = await readStore(false);
  const idsToDelete = new Set<string>([cleanId]);
  store.comments.forEach((c) => {
    if (c.parentId === cleanId) {
      idsToDelete.add(c.id);
    }
  });

  try {
    await Promise.all(
      Array.from(idsToDelete).map((targetId) =>
        firestoreDeleteDocument('comments', targetId)
      )
    );
  } catch (err) {
    console.error('Failed to delete comment from Firestore:', err);
    return NextResponse.json(
      { error: 'Gagal menghapus komentar dari database.' },
      { status: 500 }
    );
  }

  const nextStore: CommentsStoreData = {
    comments: store.comments.filter((c) => !idsToDelete.has(c.id)),
    deletedIds: Array.from(
      new Set([...store.deletedIds, ...Array.from(idsToDelete)])
    ).slice(-500),
  };
  memoryStore = nextStore;
  lastFirestoreSyncAt = Date.now();
  void writeLocalStore(nextStore);

  return NextResponse.json({ ok: true, deletedIds: Array.from(idsToDelete) });
}
