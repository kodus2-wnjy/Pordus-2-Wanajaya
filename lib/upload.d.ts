import type { User, Unsubscribe } from 'firebase/auth';

export const CLOUDINARY_CLOUD_NAME: string;
export const CLOUDINARY_UPLOAD_PRESET: string;
export const CLOUDINARY_FOLDER: string;
export const CLOUDINARY_ENDPOINT: string;
export const MAX_ORIGINAL_BYTES: number;
export const MAX_COMPRESSED_BYTES: number;
export const MAX_IMAGE_WIDTH: number;
export const WEBP_QUALITY: number;
export const FOTO_TIM_COLLECTION: string;

export interface CompressedWebPPhoto {
  blob: Blob;
  size: number;
  width: number;
  height: number;
  format: string;
  previewUrl: string;
}

export interface CloudinaryUploadResponse {
  secure_url: string;
  public_id: string;
  bytes: number;
  width: number;
  height: number;
  format: string;
}

export interface FotoTimDoc {
  id: string;
  url: string;
  public_id: string;
  size: number;
  width: number;
  height: number;
  format: string;
  ownerId: string;
  ownerEmail: string;
  timId?: string;
  keterangan?: string;
  createdAt: unknown;
}

export function testFirestoreConnection(): Promise<void>;
export function formatUkuranFile(bytes: number): string;
export function pantauStatusLogin(
  callback: (user: User | null) => void
): Unsubscribe;
export function loginGoogle(): Promise<User>;
export function logoutGoogle(): Promise<void>;
export function kompresFotoKeWebP(file: File): Promise<CompressedWebPPhoto>;
export function uploadKeCloudinary(
  blob: Blob,
  fileName?: string
): Promise<CloudinaryUploadResponse>;
export function uploadDanSimpanFotoTim(
  fileOrCompressed: File | CompressedWebPPhoto,
  options?: { timId?: string; keterangan?: string }
): Promise<FotoTimDoc>;
export function ambilDaftarFotoTim(): Promise<FotoTimDoc[]>;
export function hapusFotoTim(fotoId: string): Promise<void>;
