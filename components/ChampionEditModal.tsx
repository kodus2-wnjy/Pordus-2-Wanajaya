'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  Medal,
  Save,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { ChampionItem, RW_LOGOS } from '@/data/pordusData';
import { useAdminData } from '@/components/AdminDataProvider';

type SportKey = ChampionItem['sport'];
type GenderKey = 'Putra' | 'Putri';
type RankKey = 1 | 2 | 3;

export interface ChampionEditTarget {
  sport: SportKey;
  gender: GenderKey;
  rank: RankKey;
}

interface ChampionEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSelection?: ChampionEditTarget | null;
}

const SPORTS_OPTIONS: SportKey[] = [
  'Bulu Tangkis',
  'Bola Voli',
  'Tenis Meja',
  'Futsal Anak',
];

const RANK_OPTIONS: { rank: RankKey; label: string; short: string; activeClass: string }[] = [
  {
    rank: 1,
    label: 'Juara 1',
    short: '1',
    activeClass: 'bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 text-slate-950 shadow-md',
  },
  {
    rank: 2,
    label: 'Juara 2',
    short: '2',
    activeClass: 'bg-gradient-to-r from-slate-200 via-slate-100 to-slate-300 text-slate-950 shadow-md',
  },
  {
    rank: 3,
    label: 'Juara 3',
    short: '3',
    activeClass: 'bg-gradient-to-r from-orange-400 via-amber-500 to-orange-500 text-slate-950 shadow-md',
  },
];

const RW_OPTIONS = Object.keys(RW_LOGOS);

function getAllowedGenders(sport: SportKey): GenderKey[] {
  if (sport === 'Tenis Meja' || sport === 'Futsal Anak') {
    return ['Putra'];
  }
  return ['Putra', 'Putri'];
}

function getGenderFromCategory(category: string): GenderKey {
  return category.toLowerCase().includes('putri') ? 'Putri' : 'Putra';
}

export function makeChampionSlotId(
  sport: SportKey,
  gender: GenderKey,
  rank: RankKey
): string {
  const cleanSport = sport.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const cleanGender = gender.toLowerCase();
  return `champion-${cleanSport}-${cleanGender}-j${rank}`;
}

async function compressChampionImage(
  file: File
): Promise<{ dataUrl: string; size: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File gambar tidak dapat dibaca.'));
      el.src = objectUrl;
    });

    const attempts: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 1080, quality: 0.78 },
      { maxDim: 1080, quality: 0.64 },
      { maxDim: 860, quality: 0.62 },
      { maxDim: 720, quality: 0.52 },
      { maxDim: 600, quality: 0.45 },
    ];

    let dataUrl = '';
    for (const attempt of attempts) {
      const scale = Math.min(
        1,
        attempt.maxDim / Math.max(img.width || 1, img.height || 1)
      );
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Browser tidak mendukung pemrosesan gambar.');
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
      if (dataUrl.length <= 750_000) {
        break;
      }
    }

    if (!dataUrl || dataUrl.length > 780_000) {
      throw new Error(
        'Ukuran gambar masih terlalu besar untuk sinkronisasi cloud. Gunakan foto beresolusi lebih kecil.'
      );
    }

    return {
      dataUrl,
      size: Math.round((dataUrl.length * 3) / 4),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function ChampionEditModal({
  isOpen,
  onClose,
  initialSelection,
}: ChampionEditModalProps) {
  if (!isOpen) return null;

  const modalKey = initialSelection
    ? `${initialSelection.sport}-${initialSelection.gender}-j${initialSelection.rank}`
    : 'default-champion-editor';

  return (
    <ChampionEditModalInner
      key={modalKey}
      onClose={onClose}
      initialSelection={initialSelection}
    />
  );
}

function ChampionEditModalInner({
  onClose,
  initialSelection,
}: {
  onClose: () => void;
  initialSelection?: ChampionEditTarget | null;
}) {
  const { champions, saveChampion, removeChampion } = useAdminData();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resolveSlot = useCallback(
    (targetSport: SportKey, targetGender: GenderKey, targetRank: RankKey) => {
      const slotId = makeChampionSlotId(targetSport, targetGender, targetRank);
      return (
        champions.find((c) => c.id === slotId) ??
        champions.find(
          (c) =>
            c.sport === targetSport &&
            getGenderFromCategory(c.category) === targetGender &&
            c.rank === targetRank
        ) ??
        null
      );
    },
    [champions]
  );

  const initialSport: SportKey = initialSelection?.sport ?? 'Bulu Tangkis';
  const initialAllowedGenders = getAllowedGenders(initialSport);
  const initialGender: GenderKey =
    initialSelection?.gender && initialAllowedGenders.includes(initialSelection.gender)
      ? initialSelection.gender
      : initialAllowedGenders[0];
  const initialRank: RankKey = initialSelection?.rank ?? 1;
  const initialExisting = resolveSlot(initialSport, initialGender, initialRank);

  const [sport, setSport] = useState<SportKey>(initialSport);
  const [gender, setGender] = useState<GenderKey>(initialGender);
  const [rank, setRank] = useState<RankKey>(initialRank);
  const [rw, setRw] = useState<string>(initialExisting?.rw ?? 'RW 013');
  const [awardNote, setAwardNote] = useState<string>(initialExisting?.awardNote ?? '');
  const [caption, setCaption] = useState<string>(initialExisting?.caption ?? '');
  const [pendingImageUrl, setPendingImageUrl] = useState<string>('');
  const [pendingSize, setPendingSize] = useState<number | undefined>(undefined);
  const [clearPhoto, setClearPhoto] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const currentExisting = useMemo(
    () => resolveSlot(sport, gender, rank),
    [resolveSlot, sport, gender, rank]
  );

  const filledRanks = useMemo(() => {
    const set = new Set<RankKey>();
    ([1, 2, 3] as RankKey[]).forEach((r) => {
      if (resolveSlot(sport, gender, r)) {
        set.add(r);
      }
    });
    return set;
  }, [resolveSlot, sport, gender]);

  const allowedGenders = getAllowedGenders(sport);
  const rwDisplayName = RW_LOGOS[rw]?.name || 'Dusun II Wanajaya';
  const previewSrc = clearPhoto
    ? ''
    : pendingImageUrl || currentExisting?.imageUrl || '';

  const applySelection = (
    nextSport: SportKey,
    nextGender: GenderKey,
    nextRank: RankKey
  ) => {
    const existing = resolveSlot(nextSport, nextGender, nextRank);
    setSport(nextSport);
    setGender(nextGender);
    setRank(nextRank);
    setRw(existing?.rw ?? 'RW 013');
    setAwardNote(existing?.awardNote ?? '');
    setCaption(existing?.caption ?? '');
    setPendingImageUrl('');
    setPendingSize(undefined);
    setClearPhoto(false);
    setNotice(null);
  };

  const handleSelectSport = (nextSport: SportKey) => {
    const allowed = getAllowedGenders(nextSport);
    const nextGender = allowed.includes(gender) ? gender : allowed[0];
    applySelection(nextSport, nextGender, rank);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setNotice({
        type: 'error',
        text: 'File harus berupa gambar (JPG, PNG, atau WebP).',
      });
      return;
    }

    setNotice(null);
    setIsCompressing(true);
    try {
      const compressed = await compressChampionImage(file);
      setPendingImageUrl(compressed.dataUrl);
      setPendingSize(compressed.size);
      setClearPhoto(false);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses file foto.',
      });
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isCompressing) return;
    setNotice(null);

    if (!rw.trim()) {
      setNotice({
        type: 'error',
        text: 'Pilih kontingen RW pemenang terlebih dahulu.',
      });
      return;
    }

    const finalImageUrl = clearPhoto
      ? ''
      : pendingImageUrl || currentExisting?.imageUrl || '';
    const categoryLabel = sport === 'Futsal Anak' ? `${gender} · U-12` : gender;
    const item: ChampionItem = {
      id: makeChampionSlotId(sport, gender, rank),
      sport,
      category: categoryLabel,
      rank,
      rw: rw.trim(),
      teamName: rwDisplayName,
      ...(caption.trim() ? { caption: caption.trim().slice(0, 500) } : {}),
      ...(awardNote.trim() ? { awardNote: awardNote.trim().slice(0, 120) } : {}),
      ...(finalImageUrl ? { imageUrl: finalImageUrl } : {}),
      ...(pendingSize
        ? { size: pendingSize }
        : !clearPhoto && currentExisting?.size
          ? { size: currentExisting.size }
          : {}),
      createdAt: Date.now(),
    };

    setIsSaving(true);
    const result = await saveChampion(item);
    setIsSaving(false);

    if (!result.syncedToCloud) {
      setNotice({
        type: 'error',
        text: result.errorMessage || 'Gagal menyimpan data foto juara.',
      });
      return;
    }

    setPendingImageUrl('');
    setPendingSize(undefined);
    setClearPhoto(false);
    setNotice({
      type: 'success',
      text: `Juara ${rank} ${sport} ${gender} (${rw}) berhasil disimpan dan langsung tersinkron ke semua perangkat.`,
    });
  };

  const handleDeleteSlot = async () => {
    if (!currentExisting || isDeleting || isSaving) return;
    setNotice(null);
    setIsDeleting(true);
    const result = await removeChampion(currentExisting.id);
    setIsDeleting(false);

    if (!result.syncedToCloud) {
      setNotice({
        type: 'error',
        text: result.errorMessage || 'Gagal menghapus data juara.',
      });
      return;
    }

    setAwardNote('');
    setCaption('');
    setPendingImageUrl('');
    setPendingSize(undefined);
    setClearPhoto(false);
    setNotice({
      type: 'success',
      text: `Slot Juara ${rank} ${sport} ${gender} berhasil dikosongkan.`,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-champion-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full sm:max-w-3xl glass-modal rounded-t-3xl sm:rounded-3xl p-4 sm:p-7 max-h-[92dvh] overflow-y-auto overscroll-contain">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup editor foto juara"
          className="absolute top-4 right-4 sm:top-5 sm:right-5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 pr-12 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400/25 to-yellow-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold text-amber-300 tracking-wide">
              Panel Admin Panitia
            </span>
            <h3
              id="edit-champion-title"
              className="text-lg sm:text-2xl font-extrabold text-white tracking-tight"
            >
              Kelola Foto Juara 1–3
            </h3>
          </div>
        </div>

        {/* Notice Alert */}
        {notice && (
          <div
            role="status"
            className={`mb-5 p-3.5 rounded-xl border flex items-start gap-2.5 text-xs sm:text-sm ${
              notice.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Sport, Category, Rank & RW Selectors */}
          <div className="glass-subcard rounded-2xl p-3.5 sm:p-4 space-y-4">
            <div className="glass-grid glass-grid-2">
              <div>
                <label
                  htmlFor="edit-champion-sport"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Cabang Olahraga
                </label>
                <select
                  id="edit-champion-sport"
                  value={sport}
                  onChange={(e) => handleSelectSport(e.target.value as SportKey)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl glass-input text-white cursor-pointer"
                >
                  {SPORTS_OPTIONS.map((item) => (
                    <option key={item} value={item} className="bg-[#0a0f24] text-white">
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Kategori
                </span>
                <div className="flex items-center gap-2">
                  {allowedGenders.map((g) => {
                    const active = gender === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => applySelection(sport, g, rank)}
                        className={`flex-1 min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                          active
                            ? g === 'Putri'
                              ? 'bg-rose-400 text-slate-950 shadow-md'
                              : 'bg-cyan-400 text-slate-950 shadow-md'
                            : 'glass-input text-slate-300 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {sport === 'Futsal Anak' ? `${g} · U-12` : g}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Podium Rank Selector */}
            <div>
              <span className="block text-xs font-semibold text-slate-200 mb-2">
                Peringkat Juara
              </span>
              <div className="grid grid-cols-3 gap-2">
                {RANK_OPTIONS.map((option) => {
                  const isActive = rank === option.rank;
                  const isFilled = filledRanks.has(option.rank);
                  return (
                    <button
                      key={option.rank}
                      type="button"
                      onClick={() => applySelection(sport, gender, option.rank)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        isActive
                          ? option.activeClass
                          : isFilled
                            ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25'
                            : 'glass-input text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <Medal className="w-4 h-4 shrink-0" />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Winning RW Picker */}
            <div>
              <span className="block text-xs font-semibold text-slate-200 mb-2">
                Kontingen RW Pemenang
              </span>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 sm:gap-2">
                {RW_OPTIONS.map((rwItem) => {
                  const isSelected = rw === rwItem;
                  return (
                    <button
                      key={rwItem}
                      type="button"
                      onClick={() => setRw(rwItem)}
                      className={`min-h-[42px] px-2 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center ${
                        isSelected
                          ? 'bg-gradient-to-r from-amber-300 to-emerald-400 text-slate-950 shadow-md'
                          : 'glass-input text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {rwItem.replace('RW ', '')}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Photo Preview + Notes */}
          <div className="glass-grid glass-grid-2 items-start">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  Foto Juara {rank} ({rw})
                </span>
                <span className="text-slate-400 truncate max-w-[160px]">
                  {rwDisplayName}
                </span>
              </div>

              <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-900 border border-white/20">
                {previewSrc ? (
                  previewSrc.startsWith('data:') ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewSrc}
                      alt={`Pratinjau foto Juara ${rank} ${sport} ${gender} ${rw}`}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <Image
                      src={previewSrc}
                      alt={`Pratinjau foto Juara ${rank} ${sport} ${gender} ${rw}`}
                      fill
                      unoptimized={!/\.(jpe?g|png|webp|gif|avif|svg)(\?|$)/i.test(previewSrc)}
                      sizes="(max-width: 640px) 92vw, 360px"
                      className="object-cover object-top"
                      referrerPolicy="no-referrer"
                    />
                  )
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                    <Camera className="w-7 h-7 mb-2 text-amber-300/75" />
                    <p className="text-xs">Belum ada foto juara yang dilampirkan.</p>
                  </div>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                onChange={handleFileChange}
                className="sr-only"
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isCompressing || isSaving}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl glass-subcard hover:bg-white/15 border border-amber-400/35 text-xs sm:text-sm font-semibold text-amber-200 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isCompressing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>
                        {previewSrc ? 'Ganti Foto Juara' : 'Unggah Foto Juara'}
                      </span>
                    </>
                  )}
                </button>
                {previewSrc && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingImageUrl('');
                      setPendingSize(undefined);
                      setClearPhoto(true);
                    }}
                    disabled={isCompressing || isSaving}
                    aria-label="Lepas foto juara"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/15 text-slate-300 hover:text-rose-200 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="edit-champion-note"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Label Penghargaan / Nama Skuad (Opsional)
                </label>
                <input
                  id="edit-champion-note"
                  type="text"
                  maxLength={120}
                  value={awardNote}
                  onChange={(e) => setAwardNote(e.target.value)}
                  placeholder="Contoh: Medali Emas · Kapten Budi & Tim"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl glass-input text-white placeholder-slate-400"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-champion-caption"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Keterangan / Catatan Pertandingan (Opsional)
                </label>
                <textarea
                  id="edit-champion-caption"
                  rows={4}
                  maxLength={500}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Contoh: Menang 2-0 di laga final setelah tampil solid sejak fase grup..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl glass-input text-white placeholder-slate-400 resize-none leading-relaxed"
                />
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Foto otomatis dikompres agar ringan dimuat di semua perangkat dan langsung tampil pada bagian Juara PORDUS 2 Wanajaya.
              </p>
            </div>
          </div>

          {/* Modal Footer Actions */}
          <div className="pt-4 border-t border-white/10 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div>
              {currentExisting && (
                <button
                  type="button"
                  onClick={handleDeleteSlot}
                  disabled={isDeleting || isSaving}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-xs font-semibold text-rose-200 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isDeleting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>Hapus Data Juara</span>
                </button>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={isSaving || isCompressing}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-emerald-400 text-slate-950 font-bold text-xs shadow-lg hover:shadow-[0_0_24px_rgba(251,191,36,0.35)] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Simpan Juara {rank}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
