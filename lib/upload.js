import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db } from './firebaseClient';

export const CLOUDINARY_CLOUD_NAME = 'zrugdj8q';
export const CLOUDINARY_UPLOAD_PRESET = 'pordus';
export const CLOUDINARY_FOLDER = 'foto_tim';
export const CLOUDINARY_ENDPOINT = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;

export const MAX_ORIGINAL_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_COMPRESSED_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMAGE_WIDTH = 1280;
export const WEBP_QUALITY = 0.7;
export const FOTO_TIM_COLLECTION = 'foto_tim';

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Periksa konfigurasi Firebase Anda (client offline).');
    }
  }
}

export function formatUkuranFile(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function pantauStatusLogin(callback) {
  return onAuthStateChanged(auth, (user) => {
    callback(user || null);
  });
}

export async function loginGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function logoutGoogle() {
  await signOut(auth);
}

/**
 * Validasi dan kompres foto di browser menggunakan createImageBitmap + canvas:
 * - Tolak jika bukan gambar atau ukuran asli > 5 MB
 * - Resize maksimal lebar 1280px (menjaga rasio aspek)
 * - Konversi ke image/webp dengan kualitas 0.7
 * - Tolak jika hasil kompres > 2 MB
 */
export async function kompresFotoKeWebP(file) {
  if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) {
    throw new Error('File yang dipilih harus berupa gambar.');
  }

  if (file.size > MAX_ORIGINAL_BYTES) {
    throw new Error(
      `Ukuran file asli (${formatUkuranFile(file.size)}) melebihi batas maksimal 5 MB.`
    );
  }

  if (typeof createImageBitmap !== 'function') {
    throw new Error('Browser tidak mendukung createImageBitmap.');
  }

  const bitmap = await createImageBitmap(file);
  try {
    const srcWidth = bitmap.width;
    const srcHeight = bitmap.height;
    if (!srcWidth || !srcHeight) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    const targetWidth =
      srcWidth > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH : srcWidth;
    const targetHeight = Math.max(
      1,
      Math.round(srcHeight * (targetWidth / srcWidth))
    );

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Gagal menyiapkan kanvas kompresi gambar.');
    }
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, 'image/webp', WEBP_QUALITY);
    });

    if (!blob) {
      throw new Error('Gagal mengompres gambar ke format WebP.');
    }

    if (blob.type !== 'image/webp') {
      throw new Error('Browser tidak mendukung konversi gambar ke format WebP.');
    }

    if (blob.size > MAX_COMPRESSED_BYTES) {
      throw new Error(
        `Ukuran hasil kompres (${formatUkuranFile(blob.size)}) masih di atas 2 MB. Pilih foto lain.`
      );
    }

    const previewUrl = URL.createObjectURL(blob);
    return {
      blob,
      size: blob.size,
      width: targetWidth,
      height: targetHeight,
      format: 'webp',
      previewUrl,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Upload file Blob WebP ke Cloudinary (Unsigned Preset, tanpa API Secret).
 */
export async function uploadKeCloudinary(blob, fileName = 'foto-tim.webp') {
  if (!blob || blob.size <= 0) {
    throw new Error('File hasil kompres tidak valid.');
  }
  if (blob.size > MAX_COMPRESSED_BYTES) {
    throw new Error('Ukuran hasil kompres melebihi batas maksimal 2 MB.');
  }

  const formData = new FormData();
  formData.append('file', blob, fileName);
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
  formData.append('folder', CLOUDINARY_FOLDER);

  const response = await fetch(CLOUDINARY_ENDPOINT, {
    method: 'POST',
    body: formData,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg =
      payload?.error?.message ||
      `Upload ke Cloudinary gagal (HTTP ${response.status}).`;
    throw new Error(errMsg);
  }

  if (
    typeof payload.secure_url !== 'string' ||
    !payload.secure_url.startsWith('https://') ||
    typeof payload.public_id !== 'string' ||
    !payload.public_id
  ) {
    throw new Error('Respon Cloudinary tidak lengkap (secure_url / public_id kosong).');
  }

  return {
    secure_url: payload.secure_url,
    public_id: payload.public_id,
    bytes: Number(payload.bytes) > 0 ? Number(payload.bytes) : blob.size,
    width: Number(payload.width) || 0,
    height: Number(payload.height) || 0,
    format: String(payload.format || 'webp'),
  };
}

/**
 * Alur lengkap upload foto tim:
 * 1. Pastikan user sudah login Firebase Auth (jika belum, lempar error "Login dulu")
 * 2. Kompres gambar di browser ke WebP (max lebar 1280px, kualitas 0.7, max 2MB)
 * 3. Upload ke Cloudinary (unsigned preset "pordus", folder "foto_tim")
 * 4. Simpan hanya referensi URL & metadata ke Firestore koleksi "foto_tim"
 */
export async function uploadDanSimpanFotoTim(
  fileOrCompressed,
  options = {}
) {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Login dulu');
  }

  let compressed = null;
  let createdLocalPreview = false;

  if (
    fileOrCompressed &&
    typeof fileOrCompressed === 'object' &&
    'blob' in fileOrCompressed &&
    fileOrCompressed.blob instanceof Blob
  ) {
    compressed = fileOrCompressed;
  } else {
    compressed = await kompresFotoKeWebP(fileOrCompressed);
    createdLocalPreview = true;
  }

  try {
    const baseName = options.timId
      ? `${String(options.timId).replace(/[^a-zA-Z0-9_-]/g, '')}.webp`
      : 'foto-tim.webp';
    const cloudinaryRes = await uploadKeCloudinary(compressed.blob, baseName);

    if (cloudinaryRes.secure_url.startsWith('data:')) {
      throw new Error('Data base64 tidak boleh disimpan ke Firestore.');
    }

    const storedSize = Math.min(
      compressed.size,
      cloudinaryRes.bytes || compressed.size
    );
    if (storedSize >= MAX_COMPRESSED_BYTES) {
      throw new Error('Ukuran foto melebihi batas aturan Firestore (< 2 MB).');
    }

    const docData = {
      url: cloudinaryRes.secure_url,
      public_id: cloudinaryRes.public_id,
      size: storedSize,
      width: cloudinaryRes.width || compressed.width,
      height: cloudinaryRes.height || compressed.height,
      format: cloudinaryRes.format || 'webp',
      ownerId: user.uid,
      ownerEmail: user.email || '',
      createdAt: serverTimestamp(),
    };

    if (typeof options.timId === 'string' && options.timId.trim()) {
      docData.timId = options.timId.trim().slice(0, 128);
    }
    if (typeof options.keterangan === 'string' && options.keterangan.trim()) {
      docData.keterangan = options.keterangan.trim().slice(0, 500);
    }

    let docRef;
    try {
      docRef = await addDoc(collection(db, FOTO_TIM_COLLECTION), docData);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, FOTO_TIM_COLLECTION);
    }

    return {
      id: docRef.id,
      ...docData,
    };
  } finally {
    if (createdLocalPreview && compressed?.previewUrl) {
      URL.revokeObjectURL(compressed.previewUrl);
    }
  }
}

/**
 * Ambil daftar foto tim dari Firestore koleksi foto_tim, urut createdAt desc.
 */
export async function ambilDaftarFotoTim() {
  const activeUser = auth.currentUser;
  if (!activeUser) {
    return [];
  }

  try {
    await activeUser.getIdToken();
    const q = query(
      collection(db, FOTO_TIM_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        url: String(data.url || ''),
        public_id: String(data.public_id || ''),
        size: Number(data.size || 0),
        width: Number(data.width || 0),
        height: Number(data.height || 0),
        format: String(data.format || 'webp'),
        ownerId: String(data.ownerId || ''),
        ownerEmail: String(data.ownerEmail || ''),
        timId: typeof data.timId === 'string' ? data.timId : '',
        keterangan: typeof data.keterangan === 'string' ? data.keterangan : '',
        createdAt: data.createdAt || null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, FOTO_TIM_COLLECTION);
  }
}

/**
 * Hapus hanya dokumen Firestore dari koleksi foto_tim (deleteDoc).
 */
export async function hapusFotoTim(fotoId) {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Login dulu');
  }
  if (!fotoId) {
    throw new Error('ID foto tidak valid.');
  }

  const targetPath = `${FOTO_TIM_COLLECTION}/${fotoId}`;
  try {
    await deleteDoc(doc(db, FOTO_TIM_COLLECTION, fotoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, targetPath);
  }
}
