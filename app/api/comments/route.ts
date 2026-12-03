import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import commentsSeedJson from '@/data/comments-seed.json';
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

const TMP_COMMENTS_PATH = path.join(os.tmpdir(), 'pordus2-comments.json');
const REPO_COMMENTS_SEED_PATH = path.join(process.cwd(), 'data', 'comments-seed.json');
const FIRESTORE_CACHE_TTL_MS = 45 * 1000;

interface CommentsGlobalState {
  memoryStore: CommentsStoreData | null;
  lastFirestoreSyncAt: number;
  mutationSeq: number;
  writeQueue: Promise<void>;
}

const globalForComments = globalThis as typeof globalThis & {
  __pordusCommentsState?: CommentsGlobalState;
};

function getCommentsState(): CommentsGlobalState {
  if (!globalForComments.__pordusCommentsState) {
    globalForComments.__pordusCommentsState = {
      memoryStore: null,
      lastFirestoreSyncAt: 0,
      mutationSeq: 0,
      writeQueue: Promise.resolve(),
    };
  }
  return globalForComments.__pordusCommentsState;
}

function withCommentsWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const state = getCommentsState();
  const next = state.writeQueue.then(task, task);
  state.writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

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

function parseCommentsStore(raw: unknown): CommentsStoreData {
  const parsed = raw && typeof raw === 'object' ? (raw as Partial<CommentsStoreData>) : {};
  const comments = Array.isArray(parsed.comments)
    ? parsed.comments
        .map(sanitizeComment)
        .filter((c): c is StoredComment => c !== null)
    : [];
  const deletedIds = Array.isArray(parsed.deletedIds)
    ? parsed.deletedIds.filter((id): id is string => typeof id === 'string')
    : [];
  return { comments, deletedIds };
}

async function readLocalStore(): Promise<CommentsStoreData> {
  const sources: CommentsStoreData[] = [parseCommentsStore(commentsSeedJson)];
  for (const filePath of [TMP_COMMENTS_PATH, REPO_COMMENTS_SEED_PATH]) {
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      sources.push(parseCommentsStore(JSON.parse(raw)));
    } catch {
      // Try next fallback
    }
  }

  const deletedSet = new Set<string>();
  const commentsMap = new Map<string, StoredComment>();

  for (const src of sources) {
    for (const id of src.deletedIds) {
      deletedSet.add(id);
    }
  }
  for (const src of sources) {
    for (const c of src.comments) {
      if (!deletedSet.has(c.id)) {
        commentsMap.set(c.id, c);
      }
    }
  }

  return {
    comments: Array.from(commentsMap.values()).sort((a, b) => b.createdAt - a.createdAt),
    deletedIds: Array.from(deletedSet).slice(-500),
  };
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

async function writeLocalStore(data: CommentsStoreData): Promise<void> {
  const serialized = JSON.stringify(data, null, 2);
  await Promise.allSettled([
    writeFileAtomic(TMP_COMMENTS_PATH, serialized),
    writeFileAtomic(REPO_COMMENTS_SEED_PATH, `${serialized}\n`),
  ]);
}

async function readStore(forceRefresh = false): Promise<CommentsStoreData> {
  const state = getCommentsState();
  const now = Date.now();
  if (
    state.memoryStore &&
    ((!forceRefresh && now - state.lastFirestoreSyncAt < FIRESTORE_CACHE_TTL_MS) ||
      isFirestoreReadQuotaBackedOff())
  ) {
    return state.memoryStore;
  }

  if (isFirestoreReadQuotaBackedOff()) {
    const local = await readLocalStore();
    state.memoryStore = local;
    state.lastFirestoreSyncAt = now;
    return local;
  }

  const startSeq = state.mutationSeq;
  try {
    const docs = await firestoreQueryCollection('comments', 300);
    if (state.mutationSeq !== startSeq && state.memoryStore) {
      return state.memoryStore;
    }
    const comments = docs
      .map((doc) => sanitizeComment({ ...doc.data, id: doc.data.id || doc.id }))
      .filter((c): c is StoredComment => c !== null)
      .sort((a, b) => b.createdAt - a.createdAt);

    const fallbackStore = state.memoryStore ?? (await readLocalStore());
    const nextStore: CommentsStoreData = {
      comments,
      deletedIds: fallbackStore.deletedIds,
    };
    state.memoryStore = nextStore;
    state.lastFirestoreSyncAt = now;
    await writeLocalStore(nextStore);
    return nextStore;
  } catch (err) {
    if (!(err instanceof FirestoreQuotaError)) {
      console.warn('Firestore read fallback triggered for comments:', err);
    }
    if (state.memoryStore) {
      state.lastFirestoreSyncAt = now;
      return state.memoryStore;
    }
    const local = await readLocalStore();
    state.memoryStore = local;
    state.lastFirestoreSyncAt = now;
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

  return withCommentsWriteLock(async () => {
    const state = getCommentsState();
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

    const shouldRefreshBeforeWrite =
      !isFirestoreReadQuotaBackedOff() &&
      (!state.memoryStore || Date.now() - state.lastFirestoreSyncAt > 10000);
    const store = await readStore(shouldRefreshBeforeWrite);
    const nextStore: CommentsStoreData = {
      comments: [
        sanitized,
        ...store.comments.filter((c) => c.id !== sanitized.id),
      ].sort((a, b) => b.createdAt - a.createdAt),
      deletedIds: store.deletedIds.filter((id) => id !== sanitized.id),
    };
    state.mutationSeq += 1;
    state.memoryStore = nextStore;
    state.lastFirestoreSyncAt = Date.now();
    await writeLocalStore(nextStore);

    return NextResponse.json({ ok: true, comment: sanitized });
  });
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

  return withCommentsWriteLock(async () => {
    const state = getCommentsState();
    const shouldRefreshBeforeWrite =
      !isFirestoreReadQuotaBackedOff() &&
      (!state.memoryStore || Date.now() - state.lastFirestoreSyncAt > 10000);
    const store = await readStore(shouldRefreshBeforeWrite);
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
    state.mutationSeq += 1;
    state.memoryStore = nextStore;
    state.lastFirestoreSyncAt = Date.now();
    await writeLocalStore(nextStore);

    return NextResponse.json({ ok: true, deletedIds: Array.from(idsToDelete) });
  });
}
