'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Save,
  Upload,
  X,
} from 'lucide-react';
import {
  INITIAL_TEAM_PHOTOS,
  RW_LOGOS,
  TeamPhotoItem,
} from '@/data/pordusData';
import { useAdminData } from '@/components/AdminDataProvider';

type SportKey = TeamPhotoItem['sport'];
type GenderKey = 'Putra' | 'Putri';

export interface TeamPhotoEditTarget {
  sport: SportKey;
  gender: GenderKey;
  rw: string;
}

interface TeamPhotoEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSelection?: TeamPhotoEditTarget | null;
}

const SPORTS_OPTIONS: SportKey[] = [
  'Bulu Tangkis',
  'Bola Voli',
  'Tenis Meja',
  'Futsal Anak',
];

const RW_OPTIONS = Object.keys(RW_LOGOS);

function getGenderFromCategory(category: string): GenderKey {
  return category.toLowerCase().includes('putri') ? 'Putri' : 'Putra';
}

function getAllowedGenders(sport: SportKey): GenderKey[] {
  if (sport === 'Tenis Meja' || sport === 'Futsal Anak') {
    return ['Putra'];
  }
  return ['Putra', 'Putri'];
}

function makePhotoSlotId(sport: SportKey, gender: GenderKey, rw: string): string {
  const cleanSport = sport.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const cleanGender = gender.toLowerCase();
  const cleanRw = rw.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return `teamphoto-${cleanSport}-${cleanGender}-${cleanRw}`;
}

async function compressImageFile(file: File): Promise<{ dataUrl: string; size: number }> {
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

export default function TeamPhotoEditModal({
  isOpen,
  onClose,
  initialSelection,
}: TeamPhotoEditModalProps) {
  if (!isOpen) return null;

  const modalKey = initialSelection
    ? `${initialSelection.sport}-${initialSelection.gender}-${initialSelection.rw}`
    : 'default-team-photo-editor';

  return (
    <TeamPhotoEditModalInner
      key={modalKey}
      onClose={onClose}
      initialSelection={initialSelection}
    />
  );
}

function TeamPhotoEditModalInner({
  onClose,
  initialSelection,
}: {
  onClose: () => void;
  initialSelection?: TeamPhotoEditTarget | null;
}) {
  const { customTeamPhotos, saveTeamPhoto, removeTeamPhoto } = useAdminData();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resolveSlotData = useCallback(
    (targetSport: SportKey, targetGender: GenderKey, targetRw: string) => {
      const customMatch = customTeamPhotos.find(
        (p) =>
          p.sport === targetSport &&
          getGenderFromCategory(p.category) === targetGender &&
          p.rw === targetRw
      );
      const initialMatch = INITIAL_TEAM_PHOTOS.find(
        (p) =>
          p.sport === targetSport &&
          getGenderFromCategory(p.category) === targetGender &&
          p.rw === targetRw
      );

      const active = customMatch ?? initialMatch;
      const rwName = RW_LOGOS[targetRw]?.name || 'Dusun II Wanajaya';
      const defaultCategory =
        targetSport === 'Futsal Anak' ? `${targetGender} · U-12` : targetGender;

      return {
        customMatch,
        initialMatch,
        imageUrl: active?.imageUrl || '',
        caption:
          active?.caption ||
          `Skuad kontingen ${targetRw} (${rwName}) peserta resmi cabang ${targetSport} kategori ${targetGender}.`,
        rosterNote:
          active?.rosterNote ||
          (targetSport === 'Futsal Anak' ? 'Sistem Bertemu · U-12' : `${targetSport} · ${defaultCategory}`),
      };
    },
    [customTeamPhotos]
  );

  const initialSport: SportKey = initialSelection?.sport ?? 'Bola Voli';
  const initialAllowedGenders = getAllowedGenders(initialSport);
  const initialGender: GenderKey =
    initialSelection?.gender && initialAllowedGenders.includes(initialSelection.gender)
      ? initialSelection.gender
      : initialAllowedGenders[0];
  const initialRw = initialSelection?.rw ?? 'RW 013';
  const initialSlot = resolveSlotData(initialSport, initialGender, initialRw);

  const [sport, setSport] = useState<SportKey>(initialSport);
  const [gender, setGender] = useState<GenderKey>(initialGender);
  const [rw, setRw] = useState<string>(initialRw);
  const [caption, setCaption] = useState(initialSlot.caption);
  const [rosterNote, setRosterNote] = useState(initialSlot.rosterNote);
  const [pendingImageUrl, setPendingImageUrl] = useState<string>('');
  const [pendingSize, setPendingSize] = useState<number | undefined>(undefined);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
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

  const currentSlot = useMemo(
    () => resolveSlotData(sport, gender, rw),
    [resolveSlotData, sport, gender, rw]
  );

  const customRwSet = useMemo(() => {
    const set = new Set<string>();
    customTeamPhotos.forEach((p) => {
      if (p.sport === sport && getGenderFromCategory(p.category) === gender) {
        set.add(p.rw);
      }
    });
    return set;
  }, [customTeamPhotos, sport, gender]);

  const allowedGenders = getAllowedGenders(sport);
  const previewSrc = pendingImageUrl || currentSlot.imageUrl;
  const rwDisplayName = RW_LOGOS[rw]?.name || 'Dusun II Wanajaya';

  const applySelection = (nextSport: SportKey, nextGender: GenderKey, nextRw: string) => {
    const slot = resolveSlotData(nextSport, nextGender, nextRw);
    setSport(nextSport);
    setGender(nextGender);
    setRw(nextRw);
    setCaption(slot.caption);
    setRosterNote(slot.rosterNote);
    setPendingImageUrl('');
    setPendingSize(undefined);
    setNotice(null);
  };

  const handleSelectSport = (nextSport: SportKey) => {
    const allowed = getAllowedGenders(nextSport);
    const nextGender = allowed.includes(gender) ? gender : allowed[0];
    applySelection(nextSport, nextGender, rw);
  };

  const handleSelectGender = (nextGender: GenderKey) => {
    applySelection(sport, nextGender, rw);
  };

  const handleSelectRw = (nextRw: string) => {
    applySelection(sport, gender, nextRw);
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
      const compressed = await compressImageFile(file);
      setPendingImageUrl(compressed.dataUrl);
      setPendingSize(compressed.size);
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

    const finalImageUrl = pendingImageUrl || currentSlot.imageUrl;
    if (!finalImageUrl) {
      setNotice({
        type: 'error',
        text: 'Pilih file foto terlebih dahulu sebelum menyimpan.',
      });
      return;
    }

    const cleanCaption = caption.trim();
    if (cleanCaption.length < 3) {
      setNotice({
        type: 'error',
        text: 'Keterangan foto tim minimal 3 karakter.',
      });
      return;
    }

    const categoryLabel = sport === 'Futsal Anak' ? `${gender} · U-12` : gender;
    const item: TeamPhotoItem = {
      id: makePhotoSlotId(sport, gender, rw),
      sport,
      category: categoryLabel,
      rw,
      teamName: rwDisplayName,
      caption: cleanCaption,
      imageUrl: finalImageUrl,
      ...(pendingSize ? { size: pendingSize } : {}),
      createdAt: Date.now(),
      ...(rosterNote.trim() ? { rosterNote: rosterNote.trim() } : {}),
      isCustom: true,
    };

    setIsSaving(true);
    const result = await saveTeamPhoto(item);
    setIsSaving(false);

    if (!result.syncedToCloud) {
      setNotice({
        type: 'error',
        text: result.errorMessage || 'Gagal menyimpan perubahan foto tim.',
      });
      return;
    }

    setPendingImageUrl('');
    setPendingSize(undefined);
    setNotice({
      type: 'success',
      text: `Foto tim ${rw} (${sport} ${gender}) berhasil diperbarui dan langsung tampil di halaman.`,
    });
  };

  const handleResetDefault = async () => {
    if (!currentSlot.customMatch) return;
    setNotice(null);
    setIsResetting(true);
    const result = await removeTeamPhoto(currentSlot.customMatch.id);
    setIsResetting(false);

    if (!result.syncedToCloud) {
      setNotice({
        type: 'error',
        text: result.errorMessage || 'Gagal mengembalikan foto ke bawaan.',
      });
      return;
    }

    const fallbackSlot = resolveSlotData(sport, gender, rw);
    setPendingImageUrl('');
    setPendingSize(undefined);
    setCaption(fallbackSlot.caption);
    setRosterNote(fallbackSlot.rosterNote);
    setNotice({
      type: 'success',
      text: `Foto tim ${rw} (${sport} ${gender}) dikembalikan ke foto bawaan.`,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-team-photo-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full sm:max-w-3xl glass-modal rounded-t-3xl sm:rounded-3xl p-4 sm:p-7 max-h-[92dvh] overflow-y-auto overscroll-contain">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup editor foto tim peserta"
          className="absolute top-4 right-4 sm:top-5 sm:right-5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 pr-12 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
            <Camera className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold text-cyan-400 tracking-wide">
              Panel Admin Panitia
            </span>
            <h3
              id="edit-team-photo-title"
              className="text-lg sm:text-2xl font-extrabold text-white tracking-tight"
            >
              Edit Foto Tim Peserta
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
          {/* Sport & Category Selectors */}
          <div className="glass-subcard rounded-2xl p-3.5 sm:p-4 space-y-3.5">
            <div className="glass-grid glass-grid-2">
              <div>
                <label
                  htmlFor="edit-photo-sport"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Cabang Olahraga
                </label>
                <select
                  id="edit-photo-sport"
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
                        onClick={() => handleSelectGender(g)}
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

            {/* RW Quick Picker Grid */}
            <div>
              <span className="block text-xs font-semibold text-slate-200 mb-2">
                Pilih Kontingen RW
              </span>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 sm:gap-2">
                {RW_OPTIONS.map((rwItem) => {
                  const isSelected = rw === rwItem;
                  const hasCustom = customRwSet.has(rwItem);
                  return (
                    <button
                      key={rwItem}
                      type="button"
                      onClick={() => handleSelectRw(rwItem)}
                      className={`min-h-[42px] px-2 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex flex-col items-center justify-center ${
                        isSelected
                          ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-md'
                          : hasCustom
                            ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25'
                            : 'glass-input text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <span>{rwItem.replace('RW ', '')}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Photo Preview + Edit Fields */}
          <div className="glass-grid glass-grid-2 items-start">
            {/* Preview Box */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  Pratinjau Foto ({rw})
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
                      alt={`Pratinjau foto tim ${rw} ${sport} ${gender}`}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <Image
                      src={previewSrc}
                      alt={`Pratinjau foto tim ${rw} ${sport} ${gender}`}
                      fill
                      unoptimized={!/\.(jpe?g|png|webp|gif|avif|svg)(\?|$)/i.test(previewSrc)}
                      sizes="(max-width: 640px) 92vw, 360px"
                      className="object-cover object-top"
                      referrerPolicy="no-referrer"
                    />
                  )
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                    <Camera className="w-7 h-7 mb-2 text-cyan-400/70" />
                    <p className="text-xs">Belum ada foto untuk kontingen ini.</p>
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

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isCompressing || isSaving}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl glass-subcard hover:bg-white/15 border border-cyan-400/35 text-xs sm:text-sm font-semibold text-cyan-200 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isCompressing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memproses Foto...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>{pendingImageUrl ? 'Ganti File Foto Lain' : 'Pilih Foto Tim Baru'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Metadata Inputs */}
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="edit-photo-roster"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Catatan Grup / Skuad
                </label>
                <input
                  id="edit-photo-roster"
                  type="text"
                  maxLength={120}
                  value={rosterNote}
                  onChange={(e) => setRosterNote(e.target.value)}
                  placeholder="Contoh: Group A · Voli Putra"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl glass-input text-white placeholder-slate-400"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-photo-caption"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Keterangan / Caption Tim
                </label>
                <textarea
                  id="edit-photo-caption"
                  rows={4}
                  maxLength={500}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Tulis keterangan tim peserta..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl glass-input text-white placeholder-slate-400 resize-none leading-relaxed"
                  required
                />
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Foto baru otomatis disesuaikan ukurannya agar cepat dimuat dan langsung menggantikan foto tim {rw} pada bagian Foto Tim Peserta.
              </p>
            </div>
          </div>

          {/* Modal Footer Actions */}
          <div className="pt-4 border-t border-white/10 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div>
              {currentSlot.customMatch && (
                <button
                  type="button"
                  onClick={handleResetDefault}
                  disabled={isResetting || isSaving}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-xs font-semibold text-amber-200 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isResetting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  <span>Reset Foto Bawaan</span>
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
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 text-slate-950 font-bold text-xs shadow-lg hover:shadow-[0_0_24px_rgba(34,211,238,0.35)] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Simpan Perubahan</span>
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
