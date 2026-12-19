'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { ChampionItem, MatchItem, TeamPhotoItem } from '@/data/pordusData';
import type { MatchResultPayload } from '@/components/MatchResultForm';
import type { CloudWriteResult } from '@/lib/tournamentSync';
import seedDataJson from '@/data/admin-data-seed.json';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isPermissionDeniedError,
  isQuotaExceededError,
} from '@/lib/firebase';

export interface MatchesAdminDataset {
  version: number;
  updatedAt: string;
  customMatches: MatchItem[];
  defaultMatchOverrides: Record<string, MatchItem>;
  resultOverrides: Record<string, MatchResultPayload>;
  teamPhotos: TeamPhotoItem[];
}

interface FirestoreMatchRecord extends MatchItem {
  deleted?: boolean;
}

interface FirestoreResultRecord extends MatchResultPayload {
  matchId: string;
  deleted?: boolean;
}

interface FirestoreTeamPhotoRecord extends TeamPhotoItem {
  deleted?: boolean;
}

const CACHE_MATCHES_DATASET_KEY = 'pordus2_admin_matches_v2';
const CACHE_TEAM_PHOTOS_KEY = 'pordus2_team_photos_v2';
const IDB_NAME = 'pordus2_storage_v2';
const IDB_STORE = 'kv';
const IDB_PHOTOS_KEY = 'teamPhotos';
const IDB_CHAMPIONS_KEY = 'champions';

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

function sanitizeTeamPhotoItem(raw: unknown): TeamPhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeId(obj.id);
  const imageUrl = typeof obj.imageUrl === 'string' ? obj.imageUrl.trim() : '';
  if (!id || !imageUrl) return null;

  const isAllowedUrl =
    imageUrl.startsWith('/') ||
    /^data:image\/(webp|jpeg|jpg|png);base64,/i.test(imageUrl);
  if (!isAllowedUrl || imageUrl.length > 800_000) {
    return null;
  }

  const allowedSports: TeamPhotoItem['sport'][] = [
    'Bulu Tangkis',
    'Bola Voli',
    'Tenis Meja',
    'Futsal Anak',
  ];
  const sport = allowedSports.includes(obj.sport as TeamPhotoItem['sport'])
    ? (obj.sport as TeamPhotoItem['sport'])
    : 'Bulu Tangkis';

  const cleanCaption =
    String(obj.caption || 'Skuad resmi kontingen PORDUS 2 Wanajaya.')
      .trim()
      .slice(0, 500) || 'Skuad resmi kontingen PORDUS 2 Wanajaya.';

  return {
    id,
    sport,
    category: String(obj.category || 'Putra').trim().slice(0, 64) || 'Putra',
    rw: String(obj.rw || 'RW 015').trim().slice(0, 40) || 'RW 015',
    teamName:
      String(obj.teamName || 'Dusun II Wanajaya').trim().slice(0, 100) ||
      'Dusun II Wanajaya',
    caption: cleanCaption.length >= 3 ? cleanCaption : 'Skuad PORDUS 2',
    imageUrl,
    ...(typeof obj.size === 'number' && Number.isFinite(obj.size)
      ? { size: obj.size }
      : {}),
    ...(typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? { createdAt: obj.createdAt }
      : {}),
    ...(typeof obj.rosterNote === 'string' && obj.rosterNote.trim()
      ? { rosterNote: obj.rosterNote.trim().slice(0, 120) }
      : {}),
    isCustom: true,
  };
}

function sanitizeChampionItem(raw: unknown): ChampionItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeId(obj.id);
  if (!id) return null;

  const allowedSports: ChampionItem['sport'][] = [
    'Bulu Tangkis',
    'Bola Voli',
    'Tenis Meja',
    'Futsal Anak',
  ];
  const sport = allowedSports.includes(obj.sport as ChampionItem['sport'])
    ? (obj.sport as ChampionItem['sport'])
    : null;
  if (!sport) return null;

  const rawRank = Number(obj.rank);
  const rank: 1 | 2 | 3 | null =
    rawRank === 1 || rawRank === 2 || rawRank === 3 ? rawRank : null;
  if (!rank) return null;

  const category = String(obj.category || 'Putra').trim().slice(0, 64) || 'Putra';
  const rw = String(obj.rw || '').trim().slice(0, 40);
  const teamName =
    String(obj.teamName || 'Dusun II Wanajaya').trim().slice(0, 100) ||
    'Dusun II Wanajaya';
  if (!rw) return null;

  const rawImageUrl =
    typeof obj.imageUrl === 'string' ? obj.imageUrl.trim() : '';
  const isAllowedUrl =
    !rawImageUrl ||
    (rawImageUrl.length <= 800_000 &&
      (rawImageUrl.startsWith('/') ||
        /^data:image\/(webp|jpeg|jpg|png);base64,/i.test(rawImageUrl)));
  if (!isAllowedUrl) return null;

  const caption =
    typeof obj.caption === 'string' && obj.caption.trim()
      ? obj.caption.trim().slice(0, 500)
      : undefined;
  const awardNote =
    typeof obj.awardNote === 'string' && obj.awardNote.trim()
      ? obj.awardNote.trim().slice(0, 120)
      : undefined;

  return {
    id,
    sport,
    category,
    rank,
    rw,
    teamName,
    ...(caption ? { caption } : {}),
    ...(awardNote ? { awardNote } : {}),
    ...(rawImageUrl ? { imageUrl: rawImageUrl } : {}),
    ...(typeof obj.size === 'number' && Number.isFinite(obj.size)
      ? { size: obj.size }
      : {}),
    ...(typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? { createdAt: obj.createdAt }
      : {}),
  };
}

function normalizeMatchesDataset(raw: unknown): MatchesAdminDataset {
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

  const teamPhotos = Array.isArray(obj.teamPhotos)
    ? obj.teamPhotos
        .map(sanitizeTeamPhotoItem)
        .filter((p): p is TeamPhotoItem => p !== null)
    : [];

  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
    customMatches,
    defaultMatchOverrides,
    resultOverrides,
    teamPhotos,
  };
}

const BUNDLED_SEED_DATASET = normalizeMatchesDataset(seedDataJson);
const SEED_CUSTOM_MATCH_MAP = new Map(
  BUNDLED_SEED_DATASET.customMatches.map((m) => [m.id, m])
);
const SEED_RESULT_SET = new Set(
  Object.keys(BUNDLED_SEED_DATASET.resultOverrides)
);
const SEED_PHOTO_MAP = new Map(
  BUNDLED_SEED_DATASET.teamPhotos.map((p) => [p.id, p])
);

function openPhotosIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const dbInst = req.result;
        if (!dbInst.objectStoreNames.contains(IDB_STORE)) {
          dbInst.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbTeamPhotos(): Promise<TeamPhotoItem[] | null> {
  const idb = await openPhotosIdb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_PHOTOS_KEY);
      req.onsuccess = () => {
        const val = req.result;
        resolve(Array.isArray(val) ? (val as TeamPhotoItem[]) : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => idb.close();
    } catch {
      idb.close();
      resolve(null);
    }
  });
}

async function writeIdbTeamPhotos(photos: TeamPhotoItem[]): Promise<void> {
  const idb = await openPhotosIdb();
  if (!idb) return;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(photos, IDB_PHOTOS_KEY);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      idb.close();
      resolve();
    }
  });
}

async function readIdbChampions(): Promise<ChampionItem[] | null> {
  const idb = await openPhotosIdb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_CHAMPIONS_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (!Array.isArray(val)) {
          resolve(null);
          return;
        }
        resolve(
          val
            .map(sanitizeChampionItem)
            .filter((item): item is ChampionItem => item !== null)
        );
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => idb.close();
    } catch {
      idb.close();
      resolve(null);
    }
  });
}

async function writeIdbChampions(champions: ChampionItem[]): Promise<void> {
  const idb = await openPhotosIdb();
  if (!idb) return;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(champions, IDB_CHAMPIONS_KEY);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      idb.close();
      resolve();
    }
  });
}

function readCachedDataset(): MatchesAdminDataset | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_MATCHES_DATASET_KEY);
    if (!raw) return null;
    const normalized = normalizeMatchesDataset(JSON.parse(raw));
    const rawPhotos = window.localStorage.getItem(CACHE_TEAM_PHOTOS_KEY);
    if (rawPhotos) {
      try {
        const parsedPhotos = JSON.parse(rawPhotos);
        if (Array.isArray(parsedPhotos)) {
          normalized.teamPhotos = parsedPhotos
            .map(sanitizeTeamPhotoItem)
            .filter((p): p is TeamPhotoItem => p !== null);
        }
      } catch {
        // Ignore
      }
    }
    return normalized;
  } catch {
    return null;
  }
}

function writeCachedDataset(dataset: MatchesAdminDataset): void {
  if (typeof window === 'undefined') return;
  const coreOnly: MatchesAdminDataset = {
    version: dataset.version,
    updatedAt: dataset.updatedAt,
    customMatches: dataset.customMatches,
    defaultMatchOverrides: dataset.defaultMatchOverrides,
    resultOverrides: dataset.resultOverrides,
    teamPhotos: [],
  };
  try {
    window.localStorage.setItem(CACHE_MATCHES_DATASET_KEY, JSON.stringify(coreOnly));
  } catch {
    // Ignore storage quota errors
  }
  void writeIdbTeamPhotos(dataset.teamPhotos);
  try {
    const serializedPhotos = JSON.stringify(dataset.teamPhotos);
    if (serializedPhotos.length < 2_200_000) {
      window.localStorage.setItem(CACHE_TEAM_PHOTOS_KEY, serializedPhotos);
    } else {
      window.localStorage.removeItem(CACHE_TEAM_PHOTOS_KEY);
    }
  } catch {
    try {
      window.localStorage.removeItem(CACHE_TEAM_PHOTOS_KEY);
    } catch {
      // Ignore
    }
  }
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(stripUndefinedDeep) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function toFirestoreMatchDoc(
  match: MatchItem,
  uid: string,
  deleted = false
): Record<string, unknown> {
  const sanitized = sanitizeMatchItem(match);
  if (!sanitized) {
    throw new Error('Data pertandingan tidak valid.');
  }
  return stripUndefinedDeep({
    id: sanitized.id,
    sport: sanitized.sport,
    category: sanitized.category,
    round: sanitized.round,
    teamA: sanitized.teamA,
    teamB: sanitized.teamB,
    date: sanitized.date,
    time: sanitized.time,
    venue: sanitized.venue,
    status: sanitized.status,
    ...(sanitized.winner ? { winner: sanitized.winner } : {}),
    ...(sanitized.sets ? { sets: sanitized.sets } : {}),
    ...(sanitized.badmintonDoubles
      ? { badmintonDoubles: sanitized.badmintonDoubles }
      : {}),
    ...(sanitized.tableTennisMatches
      ? { tableTennisMatches: sanitized.tableTennisMatches }
      : {}),
    ...(sanitized.futsalGoalScorers
      ? { futsalGoalScorers: sanitized.futsalGoalScorers }
      : {}),
    ...(typeof sanitized.isCustom === 'boolean'
      ? { isCustom: sanitized.isCustom }
      : {}),
    ...(deleted ? { deleted: true } : {}),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

function toFirestoreResultDoc(
  matchId: string,
  result: MatchResultPayload,
  uid: string,
  deleted = false
): Record<string, unknown> {
  const cleanId = sanitizeId(matchId);
  const sanitized = sanitizeResultPayload(result);
  if (!cleanId || !sanitized) {
    throw new Error('Data hasil pertandingan tidak valid.');
  }
  return stripUndefinedDeep({
    matchId: cleanId,
    status: sanitized.status,
    scoreA: sanitized.scoreA,
    scoreB: sanitized.scoreB,
    ...(sanitized.winner ? { winner: sanitized.winner } : {}),
    ...(sanitized.sets ? { sets: sanitized.sets } : {}),
    ...(sanitized.badmintonDoubles
      ? { badmintonDoubles: sanitized.badmintonDoubles }
      : {}),
    ...(sanitized.tableTennisMatches
      ? { tableTennisMatches: sanitized.tableTennisMatches }
      : {}),
    ...(sanitized.futsalGoalScorers
      ? { futsalGoalScorers: sanitized.futsalGoalScorers }
      : {}),
    ...(deleted ? { deleted: true } : {}),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

function toFirestoreTeamPhotoDoc(
  photo: TeamPhotoItem,
  uid: string,
  deleted = false
): Record<string, unknown> {
  const sanitized = sanitizeTeamPhotoItem(photo);
  if (!sanitized) {
    throw new Error('Data foto tim tidak valid atau melebihi batas ukuran.');
  }
  return stripUndefinedDeep({
    id: sanitized.id,
    sport: sanitized.sport,
    category: sanitized.category,
    rw: sanitized.rw,
    teamName: sanitized.teamName,
    caption: sanitized.caption,
    imageUrl: sanitized.imageUrl,
    ...(sanitized.rosterNote ? { rosterNote: sanitized.rosterNote } : {}),
    ...(typeof sanitized.size === 'number' ? { size: sanitized.size } : {}),
    ...(typeof sanitized.createdAt === 'number'
      ? { createdAt: sanitized.createdAt }
      : {}),
    isCustom: true,
    ...(deleted ? { deleted: true } : {}),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

function toFirestoreChampionDoc(
  champion: ChampionItem,
  uid: string
): Record<string, unknown> {
  const sanitized = sanitizeChampionItem(champion);
  if (!sanitized) {
    throw new Error('Data juara tidak valid atau ukuran foto melebihi batas.');
  }
  return stripUndefinedDeep({
    id: sanitized.id,
    sport: sanitized.sport,
    category: sanitized.category,
    rank: sanitized.rank,
    rw: sanitized.rw,
    teamName: sanitized.teamName,
    ...(sanitized.caption ? { caption: sanitized.caption } : {}),
    ...(sanitized.awardNote ? { awardNote: sanitized.awardNote } : {}),
    ...(sanitized.imageUrl ? { imageUrl: sanitized.imageUrl } : {}),
    ...(typeof sanitized.size === 'number' ? { size: sanitized.size } : {}),
    ...(typeof sanitized.createdAt === 'number'
      ? { createdAt: sanitized.createdAt }
      : {}),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

function syncResultFromMatchUpdate(
  match: MatchItem,
  existingRes: MatchResultPayload
): MatchResultPayload {
  const validWinner =
    existingRes.winner === match.teamA.rw ||
    existingRes.winner === match.teamB.rw ||
    existingRes.winner === 'Seri'
      ? existingRes.winner
      : undefined;

  let syncedBadminton =
    match.sport === 'Bulu Tangkis' ? existingRes.badmintonDoubles : undefined;
  if (
    match.sport === 'Bulu Tangkis' &&
    Array.isArray(match.badmintonDoubles) &&
    Array.isArray(existingRes.badmintonDoubles)
  ) {
    syncedBadminton = existingRes.badmintonDoubles.map((partaiRes) => {
      const schedPartai = match.badmintonDoubles?.find(
        (p) => p.partai === partaiRes.partai
      );
      return {
        ...partaiRes,
        pairA: schedPartai?.pairA ?? partaiRes.pairA ?? '',
        pairB: schedPartai?.pairB ?? partaiRes.pairB ?? '',
      };
    });
  }

  return {
    status: match.status,
    scoreA: existingRes.scoreA,
    scoreB: existingRes.scoreB,
    ...(validWinner ? { winner: validWinner } : {}),
    ...(match.sport === 'Bola Voli' && existingRes.sets
      ? { sets: existingRes.sets }
      : {}),
    ...(match.sport === 'Bulu Tangkis' && syncedBadminton
      ? { badmintonDoubles: syncedBadminton }
      : {}),
    ...(match.sport === 'Tenis Meja' && existingRes.tableTennisMatches
      ? { tableTennisMatches: existingRes.tableTennisMatches }
      : {}),
    ...(match.sport === 'Futsal Anak' && existingRes.futsalGoalScorers
      ? { futsalGoalScorers: existingRes.futsalGoalScorers }
      : {}),
  };
}

interface AdminDataContextValue {
  customMatches: MatchItem[];
  defaultMatchOverrides: Record<string, MatchItem>;
  resultOverrides: Record<string, MatchResultPayload>;
  customTeamPhotos: TeamPhotoItem[];
  saveCustomMatch: (match: MatchItem) => Promise<CloudWriteResult>;
  updateMatchSchedule: (match: MatchItem) => Promise<CloudWriteResult>;
  removeCustomMatch: (match: MatchItem) => Promise<CloudWriteResult>;
  saveMatchResult: (
    match: MatchItem,
    result: MatchResultPayload
  ) => Promise<CloudWriteResult>;
  removeMatchResult: (match: MatchItem) => Promise<CloudWriteResult>;
  saveTeamPhoto: (photo: TeamPhotoItem) => Promise<CloudWriteResult>;
  removeTeamPhoto: (photoId: string) => Promise<CloudWriteResult>;
  champions: ChampionItem[];
  saveChampion: (champion: ChampionItem) => Promise<CloudWriteResult>;
  removeChampion: (championId: string) => Promise<CloudWriteResult>;
}

const AdminDataContext = createContext<AdminDataContextValue | null>(null);

export function useAdminData(): AdminDataContextValue {
  const ctx = useContext(AdminDataContext);
  if (!ctx) {
    throw new Error('useAdminData harus digunakan di dalam AdminDataProvider.');
  }
  return ctx;
}

function getSignedInCloudUid(): { uid?: string; errorMessage?: string } {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return {
      errorMessage: `Silakan login menggunakan akun Google Panitia (${BOOTSTRAP_ADMIN_EMAIL}) agar perubahan tersimpan ke Firebase Cloud dan langsung sinkron ke semua perangkat.`,
    };
  }
  return { uid: user.uid };
}

export default function AdminDataProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [matchesDataset, setMatchesDataset] = useState<MatchesAdminDataset>(
    () => BUNDLED_SEED_DATASET
  );
  const [champions, setChampions] = useState<ChampionItem[]>([]);
  const [asyncFirestoreError, setAsyncFirestoreError] = useState<Error | null>(null);

  if (asyncFirestoreError) {
    throw asyncFirestoreError;
  }

  const cloudMatchesRef = useRef<Map<string, FirestoreMatchRecord>>(new Map());
  const cloudDefaultOverridesRef = useRef<Map<string, MatchItem>>(new Map());
  const cloudResultsRef = useRef<Map<string, FirestoreResultRecord>>(new Map());
  const cloudPhotosRef = useRef<Map<string, FirestoreTeamPhotoRecord>>(new Map());
  const currentDatasetRef = useRef<MatchesAdminDataset>(BUNDLED_SEED_DATASET);

  const rebuildMergedDataset = useCallback(() => {
    const customMap = new Map<string, MatchItem>();
    for (const m of BUNDLED_SEED_DATASET.customMatches) {
      customMap.set(m.id, m);
    }
    cloudMatchesRef.current.forEach((docItem, id) => {
      if (docItem.deleted) {
        customMap.delete(id);
      } else {
        const sanitized = sanitizeMatchItem({ ...docItem, isCustom: true });
        if (sanitized) {
          customMap.set(sanitized.id, sanitized);
        }
      }
    });

    const defaultMatchOverrides: Record<string, MatchItem> = {
      ...BUNDLED_SEED_DATASET.defaultMatchOverrides,
    };
    cloudDefaultOverridesRef.current.forEach((docItem, id) => {
      defaultMatchOverrides[id] = { ...docItem, isCustom: false };
    });

    const resultOverrides: Record<string, MatchResultPayload> = {
      ...BUNDLED_SEED_DATASET.resultOverrides,
    };
    cloudResultsRef.current.forEach((docItem, id) => {
      if (docItem.deleted) {
        delete resultOverrides[id];
      } else {
        const sanitized = sanitizeResultPayload(docItem);
        if (sanitized) {
          resultOverrides[id] = sanitized;
        }
      }
    });

    const photoMap = new Map<string, TeamPhotoItem>();
    for (const p of BUNDLED_SEED_DATASET.teamPhotos) {
      photoMap.set(p.id, p);
    }
    cloudPhotosRef.current.forEach((docItem, id) => {
      if (docItem.deleted) {
        photoMap.delete(id);
      } else {
        const sanitized = sanitizeTeamPhotoItem(docItem);
        if (sanitized) {
          photoMap.set(sanitized.id, sanitized);
        }
      }
    });

    const next: MatchesAdminDataset = {
      version: BUNDLED_SEED_DATASET.version,
      updatedAt: new Date().toISOString(),
      customMatches: Array.from(customMap.values()),
      defaultMatchOverrides,
      resultOverrides,
      teamPhotos: Array.from(photoMap.values()),
    };

    currentDatasetRef.current = next;
    setMatchesDataset(next);
    writeCachedDataset(next);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const hydrateCache = async () => {
      const cached = readCachedDataset();
      const [idbPhotos, idbChampions] = await Promise.all([
        readIdbTeamPhotos(),
        readIdbChampions(),
      ]);
      if (cancelled) return;
      if (cached) {
        const withPhotos: MatchesAdminDataset = {
          ...cached,
          teamPhotos:
            idbPhotos && idbPhotos.length > 0
              ? idbPhotos
              : cached.teamPhotos.length > 0
                ? cached.teamPhotos
                : BUNDLED_SEED_DATASET.teamPhotos,
        };
        currentDatasetRef.current = withPhotos;
        setMatchesDataset(withPhotos);
      }
      if (idbChampions && idbChampions.length > 0) {
        setChampions(idbChampions);
      }
    };
    void hydrateCache();

    const handleListenerError = (path: string) => (err: unknown) => {
      if (cancelled) return;
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (isPermissionDeniedError(err) || isQuotaExceededError(err)) {
          setAsyncFirestoreError(
            wrapped instanceof Error ? wrapped : new Error(String(wrapped))
          );
        }
      }
    };

    const unsubMatches = onSnapshot(
      query(collection(db, 'matches'), limit(200)),
      (snap) => {
        if (cancelled) return;
        const map = new Map<string, FirestoreMatchRecord>();
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          if (data.deleted === true) {
            map.set(docSnap.id, {
              ...(sanitizeMatchItem({ ...data, id: docSnap.id }) ?? {
                id: docSnap.id,
                sport: 'Bulu Tangkis',
                category: 'Dewasa',
                round: 'Penyisihan',
                teamA: { rw: 'RW 015' },
                teamB: { rw: 'RW 016' },
                date: '-',
                time: '-',
                venue: 'SOR RW 017',
                status: 'Segera',
              }),
              deleted: true,
            });
          } else {
            const sanitized = sanitizeMatchItem({ ...data, id: docSnap.id });
            if (sanitized) {
              map.set(docSnap.id, { ...sanitized, isCustom: true });
            }
          }
        });
        cloudMatchesRef.current = map;
        rebuildMergedDataset();
      },
      handleListenerError('matches')
    );

    const unsubDefaultOverrides = onSnapshot(
      query(collection(db, 'defaultMatchOverrides'), limit(200)),
      (snap) => {
        if (cancelled) return;
        const map = new Map<string, MatchItem>();
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          if (data.deleted !== true) {
            const sanitized = sanitizeMatchItem({ ...data, id: docSnap.id });
            if (sanitized) {
              map.set(docSnap.id, { ...sanitized, isCustom: false });
            }
          }
        });
        cloudDefaultOverridesRef.current = map;
        rebuildMergedDataset();
      },
      handleListenerError('defaultMatchOverrides')
    );

    const unsubResults = onSnapshot(
      query(collection(db, 'resultOverrides'), limit(200)),
      (snap) => {
        if (cancelled) return;
        const map = new Map<string, FirestoreResultRecord>();
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          if (data.deleted === true) {
            map.set(docSnap.id, {
              matchId: docSnap.id,
              status: 'Segera',
              scoreA: 0,
              scoreB: 0,
              deleted: true,
            });
          } else {
            const sanitized = sanitizeResultPayload(data);
            if (sanitized) {
              map.set(docSnap.id, { matchId: docSnap.id, ...sanitized });
            }
          }
        });
        cloudResultsRef.current = map;
        rebuildMergedDataset();
      },
      handleListenerError('resultOverrides')
    );

    const unsubPhotos = onSnapshot(
      query(collection(db, 'teamPhotos'), limit(100)),
      (snap) => {
        if (cancelled) return;
        const map = new Map<string, FirestoreTeamPhotoRecord>();
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          if (data.deleted === true) {
            map.set(docSnap.id, {
              id: docSnap.id,
              sport: 'Bola Voli',
              category: 'Putra',
              rw: 'RW 015',
              teamName: 'Dusun II Wanajaya',
              caption: 'deleted',
              imageUrl: '/deleted',
              deleted: true,
            });
          } else {
            const sanitized = sanitizeTeamPhotoItem({ ...data, id: docSnap.id });
            if (sanitized) {
              map.set(docSnap.id, sanitized);
            }
          }
        });
        cloudPhotosRef.current = map;
        rebuildMergedDataset();
      },
      handleListenerError('teamPhotos')
    );

    const unsubChampions = onSnapshot(
      query(collection(db, 'champions'), limit(60)),
      (snap) => {
        if (cancelled) return;
        const list: ChampionItem[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          const sanitized = sanitizeChampionItem({ ...data, id: docSnap.id });
          if (sanitized) {
            list.push(sanitized);
          }
        });
        setChampions(list);
        void writeIdbChampions(list);
      },
      handleListenerError('champions')
    );

    return () => {
      cancelled = true;
      unsubMatches();
      unsubDefaultOverrides();
      unsubResults();
      unsubPhotos();
      unsubChampions();
    };
  }, [rebuildMergedDataset]);

  const mapWriteException = useCallback(
    (error: unknown, operation: OperationType, path: string): CloudWriteResult => {
      if (isPermissionDeniedError(error)) {
        try {
          handleFirestoreError(error, operation, path);
        } catch {
          return {
            syncedToCloud: false,
            errorMessage: `Izin database ditolak. Pastikan Anda login menggunakan Google Panitia (${BOOTSTRAP_ADMIN_EMAIL}).`,
          };
        }
      }
      if (isQuotaExceededError(error)) {
        return {
          syncedToCloud: false,
          errorMessage:
            'Kuota harian gratis Firestore hari ini habis dan akan reset otomatis besok.',
        };
      }
      return {
        syncedToCloud: false,
        errorMessage:
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan data ke Firebase Cloud.',
      };
    },
    []
  );

  const saveCustomMatch = useCallback(
    async (match: MatchItem): Promise<CloudWriteResult> => {
      const authCheck = getSignedInCloudUid();
      if (!authCheck.uid) {
        return { syncedToCloud: false, errorMessage: authCheck.errorMessage };
      }
      const cleanId = sanitizeId(match.id);
      const path = `matches/${cleanId}`;
      try {
        const payload = toFirestoreMatchDoc(
          { ...match, id: cleanId, isCustom: true },
          authCheck.uid,
          false
        );
        await setDoc(doc(db, 'matches', cleanId), payload);
        return { syncedToCloud: true };
      } catch (error) {
        return mapWriteException(error, OperationType.WRITE, path);
      }
    },
    [mapWriteException]
  );

  const updateMatchSchedule = useCallback(
    async (match: MatchItem): Promise<CloudWriteResult> => {
      const authCheck = getSignedInCloudUid();
      if (!authCheck.uid) {
        return { syncedToCloud: false, errorMessage: authCheck.errorMessage };
      }
      const cleanId = sanitizeId(match.id);
      const targetCol = match.isCustom ? 'matches' : 'defaultMatchOverrides';
      const path = `${targetCol}/${cleanId}`;
      try {
        const batch = writeBatch(db);
        const matchPayload = toFirestoreMatchDoc(
          { ...match, id: cleanId, isCustom: Boolean(match.isCustom) },
          authCheck.uid,
          false
        );
        batch.set(doc(db, targetCol, cleanId), matchPayload);

        const existingRes = currentDatasetRef.current.resultOverrides[cleanId];
        if (existingRes) {
          const syncedRes = syncResultFromMatchUpdate(match, existingRes);
          batch.set(
            doc(db, 'resultOverrides', cleanId),
            toFirestoreResultDoc(cleanId, syncedRes, authCheck.uid, false)
          );
        }

        await batch.commit();
        return { syncedToCloud: true };
      } catch (error) {
        return mapWriteException(error, OperationType.WRITE, path);
      }
    },
    [mapWriteException]
  );

  const removeCustomMatch = useCallback(
    async (match: MatchItem): Promise<CloudWriteResult> => {
      const authCheck = getSignedInCloudUid();
      if (!authCheck.uid) {
        return { syncedToCloud: false, errorMessage: authCheck.errorMessage };
      }
      const cleanId = sanitizeId(match.id);
      const path = `matches/${cleanId}`;
      try {
        const batch = writeBatch(db);
        if (SEED_CUSTOM_MATCH_MAP.has(cleanId)) {
          batch.set(
            doc(db, 'matches', cleanId),
            toFirestoreMatchDoc(
              { ...match, id: cleanId, isCustom: true },
              authCheck.uid,
              true
            )
          );
        } else {
          batch.delete(doc(db, 'matches', cleanId));
        }

        if (SEED_RESULT_SET.has(cleanId)) {
          batch.set(
            doc(db, 'resultOverrides', cleanId),
            toFirestoreResultDoc(
              cleanId,
              { status: 'Segera', scoreA: 0, scoreB: 0 },
              authCheck.uid,
              true
            )
          );
        } else if (cloudResultsRef.current.has(cleanId)) {
          batch.delete(doc(db, 'resultOverrides', cleanId));
        }

        await batch.commit();
        return { syncedToCloud: true };
      } catch (error) {
        return mapWriteException(error, OperationType.DELETE, path);
      }
    },
    [mapWriteException]
  );

  const saveMatchResult = useCallback(
    async (
      match: MatchItem,
      result: MatchResultPayload
    ): Promise<CloudWriteResult> => {
      const authCheck = getSignedInCloudUid();
      if (!authCheck.uid) {
        return { syncedToCloud: false, errorMessage: authCheck.errorMessage };
      }
      const cleanId = sanitizeId(match.id);
      const path = `resultOverrides/${cleanId}`;
      try {
        const payload = toFirestoreResultDoc(cleanId, result, authCheck.uid, false);
        await setDoc(doc(db, 'resultOverrides', cleanId), payload);
        return { syncedToCloud: true };
      } catch (error) {
        return mapWriteException(error, OperationType.WRITE, path);
      }
    },
    [mapWriteException]
  );

  const removeMatchResult = useCallback(
    async (match: MatchItem): Promise<CloudWriteResult> => {
      const authCheck = getSignedInCloudUid();
      if (!authCheck.uid) {
        return { syncedToCloud: false, errorMessage: authCheck.errorMessage };
      }
      const cleanId = sanitizeId(match.id);
      const path = `resultOverrides/${cleanId}`;
      try {
        if (SEED_RESULT_SET.has(cleanId)) {
          await setDoc(
            doc(db, 'resultOverrides', cleanId),
            toFirestoreResultDoc(
              cleanId,
              { status: 'Segera', scoreA: 0, scoreB: 0 },
              authCheck.uid,
              true
            )
          );
        } else {
          await deleteDoc(doc(db, 'resultOverrides', cleanId));
        }
        return { syncedToCloud: true };
      } catch (error) {
        return mapWriteException(error, OperationType.DELETE, path);
      }
    },
    [mapWriteException]
  );

  const saveTeamPhoto = useCallback(
    async (photo: TeamPhotoItem): Promise<CloudWriteResult> => {
      const authCheck = getSignedInCloudUid();
      if (!authCheck.uid) {
        return { syncedToCloud: false, errorMessage: authCheck.errorMessage };
      }
      const rawClean = sanitizeId(photo.id);
      const cleanId = (
        rawClean.startsWith('teamphoto-') ? rawClean : `teamphoto-${rawClean}`
      ).slice(0, 128);
      const path = `teamPhotos/${cleanId}`;
      try {
        const payload = toFirestoreTeamPhotoDoc(
          { ...photo, id: cleanId, isCustom: true },
          authCheck.uid,
          false
        );
        await setDoc(doc(db, 'teamPhotos', cleanId), payload);
        return { syncedToCloud: true };
      } catch (error) {
        return mapWriteException(error, OperationType.WRITE, path);
      }
    },
    [mapWriteException]
  );

  const removeTeamPhoto = useCallback(
    async (photoId: string): Promise<CloudWriteResult> => {
      const authCheck = getSignedInCloudUid();
      if (!authCheck.uid) {
        return { syncedToCloud: false, errorMessage: authCheck.errorMessage };
      }
      const cleanRaw = sanitizeId(photoId);
      const prefixedId = (
        cleanRaw.startsWith('teamphoto-') ? cleanRaw : `teamphoto-${cleanRaw}`
      ).slice(0, 128);
      const seedPhoto =
        SEED_PHOTO_MAP.get(cleanRaw) || SEED_PHOTO_MAP.get(prefixedId);
      const targetId = seedPhoto ? seedPhoto.id : prefixedId;
      const path = `teamPhotos/${targetId}`;
      try {
        if (seedPhoto) {
          await setDoc(
            doc(db, 'teamPhotos', targetId),
            toFirestoreTeamPhotoDoc(
              {
                ...seedPhoto,
                caption: 'deleted',
                imageUrl: '/deleted',
              },
              authCheck.uid,
              true
            )
          );
        } else {
          await deleteDoc(doc(db, 'teamPhotos', targetId));
        }
        return { syncedToCloud: true };
      } catch (error) {
        return mapWriteException(error, OperationType.DELETE, path);
      }
    },
    [mapWriteException]
  );

  const saveChampion = useCallback(
    async (champion: ChampionItem): Promise<CloudWriteResult> => {
      const authCheck = getSignedInCloudUid();
      if (!authCheck.uid) {
        return { syncedToCloud: false, errorMessage: authCheck.errorMessage };
      }
      const rawClean = sanitizeId(champion.id);
      const cleanId = (
        rawClean.startsWith('champion-') ? rawClean : `champion-${rawClean}`
      ).slice(0, 128);
      const path = `champions/${cleanId}`;
      try {
        const payload = toFirestoreChampionDoc(
          { ...champion, id: cleanId },
          authCheck.uid
        );
        await setDoc(doc(db, 'champions', cleanId), payload);
        return { syncedToCloud: true };
      } catch (error) {
        return mapWriteException(error, OperationType.WRITE, path);
      }
    },
    [mapWriteException]
  );

  const removeChampion = useCallback(
    async (championId: string): Promise<CloudWriteResult> => {
      const authCheck = getSignedInCloudUid();
      if (!authCheck.uid) {
        return { syncedToCloud: false, errorMessage: authCheck.errorMessage };
      }
      const cleanRaw = sanitizeId(championId);
      const targetId = (
        cleanRaw.startsWith('champion-') ? cleanRaw : `champion-${cleanRaw}`
      ).slice(0, 128);
      const path = `champions/${targetId}`;
      try {
        await deleteDoc(doc(db, 'champions', targetId));
        return { syncedToCloud: true };
      } catch (error) {
        return mapWriteException(error, OperationType.DELETE, path);
      }
    },
    [mapWriteException]
  );

  const contextValue = useMemo<AdminDataContextValue>(
    () => ({
      customMatches: matchesDataset.customMatches,
      defaultMatchOverrides: matchesDataset.defaultMatchOverrides,
      resultOverrides: matchesDataset.resultOverrides,
      customTeamPhotos: matchesDataset.teamPhotos,
      champions,
      saveCustomMatch,
      updateMatchSchedule,
      removeCustomMatch,
      saveMatchResult,
      removeMatchResult,
      saveTeamPhoto,
      removeTeamPhoto,
      saveChampion,
      removeChampion,
    }),
    [
      matchesDataset,
      champions,
      saveCustomMatch,
      updateMatchSchedule,
      removeCustomMatch,
      saveMatchResult,
      removeMatchResult,
      saveTeamPhoto,
      removeTeamPhoto,
      saveChampion,
      removeChampion,
    ]
  );

  return (
    <AdminDataContext.Provider value={contextValue}>
      {children}
    </AdminDataContext.Provider>
  );
}
