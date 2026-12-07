'use client';

import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { storage } from '@/lib/firebaseClient';

export const MAX_IMAGE_DIMENSION = 1280;
export const WEBP_QUALITY = 0.7;
export const MAX_COMPRESSED_BYTES = 2 * 1024 * 1024; // 2 MB

export interface CompressedWebPResult {
  blob: Blob;
  size: number;
  width: number;
  height: number;
  previewUrl: string;
}

export interface UploadedStoragePhoto {
  downloadURL: string;
  path: string;
  size: number;
  createdAt: number;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function compressImageToWebP(
  file: File
): Promise<CompressedWebPResult> {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('File yang dipilih harus berupa gambar.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Format gambar tidak didukung atau file rusak.'));
      el.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;
    if (!naturalWidth || !naturalHeight) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    const longestSide = Math.max(naturalWidth, naturalHeight);
    const scale =
      longestSide > MAX_IMAGE_DIMENSION
        ? MAX_IMAGE_DIMENSION / longestSide
        : 1;
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser gagal menyiapkan kanvas kompresi gambar.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/webp', WEBP_QUALITY);
    });

    if (!blob) {
      throw new Error('Gagal mengompres gambar ke format WebP.');
    }
    if (blob.type !== 'image/webp') {
      throw new Error('Browser ini tidak mendukung ekspor gambar ke format WebP.');
    }
    if (blob.size > MAX_COMPRESSED_BYTES) {
      throw new Error(
        `Ukuran foto hasil kompres (${formatFileSize(blob.size)}) melebihi batas maksimal 2 MB. Pilih foto lain.`
      );
    }

    return {
      blob,
      size: blob.size,
      width,
      height,
      previewUrl: URL.createObjectURL(blob),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadTeamPhotoToStorage(
  photoId: string,
  blob: Blob
): Promise<UploadedStoragePhoto> {
  if (!blob || blob.size <= 0) {
    throw new Error('File foto terkompres tidak valid.');
  }
  if (blob.type !== 'image/webp') {
    throw new Error('Format foto upload harus WebP.');
  }
  if (blob.size > MAX_COMPRESSED_BYTES) {
    throw new Error(
      `Ukuran foto (${formatFileSize(blob.size)}) melebihi batas maksimal 2 MB.`
    );
  }

  const cleanPhotoId = photoId
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 96) || 'teamphoto';
  const createdAt = Date.now();
  const storagePath = `team-photos/${cleanPhotoId}-${createdAt}.webp`;
  const storageRef = ref(storage, storagePath);

  try {
    const snapshot = await uploadBytes(storageRef, blob, {
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000',
    });
    const downloadURL = await getDownloadURL(snapshot.ref);
    if (!downloadURL || downloadURL.startsWith('data:')) {
      throw new Error('URL Firebase Storage tidak valid.');
    }
    return {
      downloadURL,
      path: storagePath,
      size: blob.size,
      createdAt,
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const message =
      err instanceof Error ? err.message : String(err || '');

    if (
      code === 'storage/bucket-not-found' ||
      message.includes('does not exist') ||
      message.includes('404')
    ) {
      throw new Error(
        'Bucket Firebase Storage belum aktif pada project Firebase ini. Aktifkan Storage di Firebase Console terlebih dahulu.'
      );
    }
    if (code === 'storage/unauthorized' || message.includes('403')) {
      throw new Error(
        'Izin upload Firebase Storage ditolak (Rules Storage belum mengizinkan upload).'
      );
    }
    throw new Error(
      message
        ? `Gagal mengunggah foto ke Firebase Storage: ${message}`
        : 'Gagal mengunggah foto ke Firebase Storage.'
    );
  }
}

export async function deleteTeamPhotoFromStorage(
  storagePath?: string
): Promise<void> {
  if (!storagePath || typeof storagePath !== 'string') return;
  const trimmed = storagePath.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('http')) {
    return;
  }
  try {
    await deleteObject(ref(storage, trimmed));
  } catch {
    // Best-effort cleanup; ignore missing object or bucket errors on delete
  }
}
