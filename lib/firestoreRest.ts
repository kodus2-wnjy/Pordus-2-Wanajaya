import firebaseConfig from '../firebase-applet-config.json';

type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

const PROJECT_ID = firebaseConfig.projectId;
const API_KEY = firebaseConfig.apiKey;
const DATABASE_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-pordus2wanajayak-b759c112-c8d7-467f-9c2e-a5d34c1bb106';

const BASE_DOC_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;

export function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    return Number.isInteger(val)
      ? { integerValue: String(val) }
      : { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val
          .filter((item) => item !== undefined)
          .map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    return {
      mapValue: {
        fields: toFirestoreFields(val as Record<string, unknown>),
      },
    };
  }
  return { stringValue: String(val) };
}

export function toFirestoreFields(
  obj: Record<string, unknown>
): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      fields[key] = toFirestoreValue(value);
    }
  }
  return fields;
}

export function fromFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map((item) => fromFirestoreValue(item))
      : [];
  }
  if ('mapValue' in val) {
    return fromFirestoreFields(val.mapValue?.fields || {});
  }
  return undefined;
}

export function fromFirestoreFields(
  fields: Record<string, FirestoreValue> | undefined
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (!fields) return result;
  for (const [key, val] of Object.entries(fields)) {
    result[key] = fromFirestoreValue(val);
  }
  return result;
}

function extractDocId(name: string | undefined): string {
  if (!name) return '';
  const idx = name.lastIndexOf('/');
  return idx >= 0 ? name.slice(idx + 1) : name;
}

export async function firestoreQueryCollection(
  collectionId: string,
  limit = 500
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const res = await fetch(`${BASE_DOC_URL}:runQuery?key=${encodeURIComponent(API_KEY)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        limit,
      },
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Firestore query ${collectionId} gagal (${res.status}): ${errText.slice(0, 200)}`
    );
  }

  const rows = (await res.json()) as Array<{
    document?: { name?: string; fields?: Record<string, FirestoreValue> };
  }>;

  if (!Array.isArray(rows)) return [];

  const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const row of rows) {
    if (row.document?.fields) {
      docs.push({
        id: extractDocId(row.document.name),
        data: fromFirestoreFields(row.document.fields),
      });
    }
  }
  return docs;
}

export async function firestoreGetDocument(
  collectionId: string,
  docId: string
): Promise<Record<string, unknown> | null> {
  const res = await fetch(
    `${BASE_DOC_URL}/${encodeURIComponent(collectionId)}/${encodeURIComponent(docId)}?key=${encodeURIComponent(API_KEY)}`,
    { cache: 'no-store' }
  );

  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Firestore get ${collectionId}/${docId} gagal (${res.status}): ${errText.slice(0, 200)}`
    );
  }

  const doc = (await res.json()) as { fields?: Record<string, FirestoreValue> };
  return fromFirestoreFields(doc.fields);
}

export async function firestoreUpsertDocument(
  collectionId: string,
  docId: string,
  data: Record<string, unknown>,
  options?: {
    timestampFields?: string[];
    updateMaskPaths?: string[];
    mustNotExist?: boolean;
  }
): Promise<void> {
  const fields = toFirestoreFields(data);
  if (options?.timestampFields) {
    const nowIso = new Date().toISOString();
    for (const fieldName of options.timestampFields) {
      fields[fieldName] = { timestampValue: nowIso };
    }
  }

  const params = new URLSearchParams({ key: API_KEY });
  if (options?.updateMaskPaths && options.updateMaskPaths.length > 0) {
    for (const p of options.updateMaskPaths) {
      params.append('updateMask.fieldPaths', p);
    }
    params.set('currentDocument.exists', 'true');
  } else if (options?.mustNotExist) {
    params.set('currentDocument.exists', 'false');
  }

  const res = await fetch(
    `${BASE_DOC_URL}/${encodeURIComponent(collectionId)}/${encodeURIComponent(docId)}?${params.toString()}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
      cache: 'no-store',
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Firestore write ${collectionId}/${docId} gagal (${res.status}): ${errText.slice(0, 240)}`
    );
  }
}

export async function firestoreDeleteDocument(
  collectionId: string,
  docId: string
): Promise<void> {
  const res = await fetch(
    `${BASE_DOC_URL}/${encodeURIComponent(collectionId)}/${encodeURIComponent(docId)}?key=${encodeURIComponent(API_KEY)}`,
    {
      method: 'DELETE',
      cache: 'no-store',
    }
  );

  if (res.status === 404) return;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Firestore delete ${collectionId}/${docId} gagal (${res.status}): ${errText.slice(0, 200)}`
    );
  }
}
