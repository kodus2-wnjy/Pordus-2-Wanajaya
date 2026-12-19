'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Award,
  Camera,
  ChevronLeft,
  ChevronRight,
  Crown,
  Maximize2,
  Medal,
  Pencil,
  Shield,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { ChampionItem, RW_LOGOS } from '@/data/pordusData';
import { useAdminData } from '@/components/AdminDataProvider';
import {
  ChampionEditTarget,
  makeChampionSlotId,
} from '@/components/ChampionEditModal';

type SportKey = ChampionItem['sport'];
type SportFilter = 'Semua' | SportKey;
type GenderKey = 'Putra' | 'Putri';
type GenderFilter = 'Semua' | GenderKey;
type RankKey = 1 | 2 | 3;

const SPORT_ORDER: SportKey[] = [
  'Bulu Tangkis',
  'Bola Voli',
  'Tenis Meja',
  'Futsal Anak',
];

const CHAMPION_GROUPS: {
  key: string;
  sport: SportKey;
  gender: GenderKey;
  subtitle: string;
}[] = [
  {
    key: 'Bulu Tangkis::Putra',
    sport: 'Bulu Tangkis',
    gender: 'Putra',
    subtitle: 'Beregu Putra · 3 Ganda',
  },
  {
    key: 'Bulu Tangkis::Putri',
    sport: 'Bulu Tangkis',
    gender: 'Putri',
    subtitle: 'Beregu Putri · 3 Ganda',
  },
  {
    key: 'Bola Voli::Putra',
    sport: 'Bola Voli',
    gender: 'Putra',
    subtitle: 'Beregu Putra · Rally Point',
  },
  {
    key: 'Bola Voli::Putri',
    sport: 'Bola Voli',
    gender: 'Putri',
    subtitle: 'Beregu Putri · Sistem Bertemu',
  },
  {
    key: 'Tenis Meja::Putra',
    sport: 'Tenis Meja',
    gender: 'Putra',
    subtitle: 'Beregu Putra · 5 Partai',
  },
  {
    key: 'Futsal Anak::Putra',
    sport: 'Futsal Anak',
    gender: 'Putra',
    subtitle: 'Putra U-12 · Kategori Eksibisi',
  },
];

function getGenderFromCategory(category: string): GenderKey {
  return category.toLowerCase().includes('putri') ? 'Putri' : 'Putra';
}

function getRankTheme(rank: RankKey) {
  if (rank === 1) {
    return {
      title: 'Juara 1',
      medalLabel: 'Emas',
      borderClass: 'border-amber-400/45 shadow-[0_12px_36px_rgba(251,191,36,0.12)]',
      frameBg: 'from-amber-500/20 via-slate-900 to-slate-950',
      accentText: 'text-amber-300',
      numClass: 'text-amber-300/90',
      orderClass: 'order-1 md:order-2',
      elevationClass: 'md:-mt-4',
      stepHeight: 'h-1.5 bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500',
    };
  }
  if (rank === 2) {
    return {
      title: 'Juara 2',
      medalLabel: 'Perak',
      borderClass: 'border-slate-300/35 shadow-[0_10px_28px_rgba(148,163,184,0.08)]',
      frameBg: 'from-slate-300/15 via-slate-900 to-slate-950',
      accentText: 'text-slate-200',
      numClass: 'text-slate-200/85',
      orderClass: 'order-2 md:order-1',
      elevationClass: 'md:mt-3',
      stepHeight: 'h-1 bg-gradient-to-r from-slate-300 via-white/80 to-slate-400',
    };
  }
  return {
    title: 'Juara 3',
    medalLabel: 'Perunggu',
    borderClass: 'border-orange-400/35 shadow-[0_10px_28px_rgba(249,115,22,0.08)]',
    frameBg: 'from-orange-500/15 via-slate-900 to-slate-950',
    accentText: 'text-orange-300',
    numClass: 'text-orange-300/85',
    orderClass: 'order-3 md:order-3',
    elevationClass: 'md:mt-3',
    stepHeight: 'h-1 bg-gradient-to-r from-orange-400 via-amber-500 to-orange-600',
  };
}

function ChampionMedia({
  src,
  alt,
  rw,
  rank,
  className = '',
  sizes = '(max-width: 768px) 92vw, 360px',
}: {
  src: string;
  alt: string;
  rw: string;
  rank: RankKey;
  className?: string;
  sizes?: string;
}) {
  const [hasError, setHasError] = useState(false);

  if (hasError || !src) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-slate-900 via-[#0d162c] to-slate-950">
        <Camera className="w-7 h-7 text-amber-300/65 mb-2" />
        <p className="text-xs font-bold text-slate-200">
          {rw} · Juara {rank}
        </p>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Foto gagal dimuat
        </p>
      </div>
    );
  }

  const isLocalAsset = src.startsWith('/');
  const hasImageExtension = /\.(jpe?g|png|webp|gif|avif|svg)(\?|$)/i.test(src);

  if (isLocalAsset) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        unoptimized={!hasImageExtension}
        loading="lazy"
        sizes={sizes}
        onError={() => setHasError(true)}
        className={className}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setHasError(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

function RwLogoSmall({ rw }: { rw: string }) {
  const src = RW_LOGOS[rw]?.logo;
  if (!src) {
    return (
      <div className="w-8 h-8 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
        <Shield className="w-4 h-4 text-amber-300" />
      </div>
    );
  }
  if (src.endsWith('.svg')) {
    return (
      <div className="w-8 h-8 rounded-full bg-white p-0.5 border border-white/25 overflow-hidden shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={`Logo ${rw}`}
          loading="lazy"
          className="w-full h-full object-contain"
        />
      </div>
    );
  }
  return (
    <div className="w-8 h-8 rounded-full bg-white p-0.5 border border-white/25 overflow-hidden shrink-0">
      <Image
        src={src}
        alt={`Logo ${rw}`}
        width={32}
        height={32}
        loading="lazy"
        className="w-full h-full object-contain"
      />
    </div>
  );
}

function PodiumCard({
  sport,
  gender,
  rank,
  champion,
  isExhibition,
  isAdmin,
  onSelectPhoto,
  onEditChampion,
}: {
  sport: SportKey;
  gender: GenderKey;
  rank: RankKey;
  champion: ChampionItem | null;
  isExhibition: boolean;
  isAdmin: boolean;
  onSelectPhoto: (item: ChampionItem) => void;
  onEditChampion?: (target: ChampionEditTarget) => void;
}) {
  const theme = getRankTheme(rank);
  const medalText = isExhibition ? `Peringkat ${rank}` : theme.medalLabel;
  const hasPhoto = Boolean(champion?.imageUrl);
  const rwInfo = champion ? RW_LOGOS[champion.rw] : undefined;

  return (
    <div
      className={`${theme.orderClass} ${theme.elevationClass} flex flex-col rounded-2xl overflow-hidden bg-[#0b1328]/80 border ${theme.borderClass} transition-all duration-300`}
    >
      {/* Top metallic accent strip */}
      <div aria-hidden="true" className={theme.stepHeight} />

      {/* Photo / Placeholder Frame */}
      <div
        className={`relative aspect-[4/3] w-full bg-gradient-to-br ${theme.frameBg} group overflow-hidden`}
      >
        {champion && hasPhoto ? (
          <button
            type="button"
            onClick={() => onSelectPhoto(champion)}
            aria-label={`Perbesar foto ${theme.title} ${sport} ${gender} ${champion.rw}`}
            className="absolute inset-0 w-full h-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <ChampionMedia
              key={champion.imageUrl}
              src={champion.imageUrl!}
              alt={`Foto ${theme.title} ${sport} ${gender} ${champion.rw} ${champion.teamName}`}
              rw={champion.rw}
              rank={rank}
              className="object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
            <div className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/55 backdrop-blur-sm border border-white/15 text-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <Maximize2 className="w-3.5 h-3.5" />
            </div>
            <div className="absolute bottom-3 left-3 right-3 flex items-center gap-2.5">
              <RwLogoSmall rw={champion.rw} />
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-white drop-shadow leading-tight truncate">
                  {champion.rw}
                </p>
                <p className="text-[11px] text-slate-200/90 drop-shadow truncate">
                  {champion.teamName || rwInfo?.name || 'Dusun II Wanajaya'}
                </p>
              </div>
            </div>
          </button>
        ) : champion ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center">
            <div className="mb-2.5">
              <RwLogoSmall rw={champion.rw} />
            </div>
            <p className="text-base font-extrabold text-white tracking-tight">
              {champion.rw}
            </p>
            <p className="text-xs text-slate-300 truncate max-w-full">
              {champion.teamName || rwInfo?.name || 'Dusun II Wanajaya'}
            </p>
            <p className="text-[11px] text-slate-400 mt-2.5">
              Foto juara belum dilampirkan
            </p>
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center">
            <div className={`mb-2 ${theme.numClass}`}>
              {rank === 1 ? (
                <Crown className="w-9 h-9 mx-auto" strokeWidth={1.75} />
              ) : (
                <Medal className="w-8 h-8 mx-auto" strokeWidth={1.75} />
              )}
            </div>
            <p className={`text-sm font-extrabold tracking-tight ${theme.accentText}`}>
              {theme.title}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Menunggu hasil & dokumentasi panitia
            </p>
          </div>
        )}

        {/* Admin Edit/Upload button overlay */}
        {isAdmin && onEditChampion && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditChampion({ sport, gender, rank });
            }}
            aria-label={
              champion
                ? `Edit foto ${theme.title} ${sport} ${gender}`
                : `Unggah foto ${theme.title} ${sport} ${gender}`
            }
            className="absolute top-3 left-3 z-10 min-h-[34px] px-2.5 py-1.5 rounded-xl bg-black/65 hover:bg-amber-400 hover:text-slate-950 border border-white/25 text-[11px] font-bold text-white backdrop-blur-md transition-colors flex items-center gap-1 cursor-pointer"
          >
            {champion ? (
              <>
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </>
            ) : (
              <>
                <Upload className="w-3 h-3" />
                <span>Unggah Foto</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Podium Footer Metadata (unboxed typography, zero-pill discipline) */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-2 border-t border-white/10">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className={`font-extrabold tracking-tight flex items-center gap-1.5 ${theme.accentText}`}>
              {rank === 1 ? (
                <Trophy className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Award className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{theme.title}</span>
            </span>
            <span className="text-slate-400 font-medium">
              {medalText}
            </span>
          </div>

          {champion ? (
            <>
              <p className="text-sm sm:text-base font-bold text-white mt-1.5 truncate">
                {champion.rw} · {champion.teamName}
              </p>
              {champion.awardNote && (
                <p className="text-xs text-slate-300 mt-1 line-clamp-1">
                  {champion.awardNote}
                </p>
              )}
              {champion.caption && (
                <p className="text-xs text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                  {champion.caption}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Pemenang {theme.title.toLowerCase()} {sport} {gender} akan ditampilkan di sini.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ChampionsSection({
  isAdmin = false,
  onEditChampion,
}: {
  isAdmin?: boolean;
  onEditChampion?: (target: ChampionEditTarget) => void;
}) {
  const { champions } = useAdminData();
  const [sportFilter, setSportFilter] = useState<SportFilter>('Semua');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('Semua');
  const [lightboxItem, setLightboxItem] = useState<ChampionItem | null>(null);

  const visibleGroups = useMemo(() => {
    return CHAMPION_GROUPS.filter((group) => {
      const matchSport = sportFilter === 'Semua' || group.sport === sportFilter;
      const matchGender = genderFilter === 'Semua' || group.gender === genderFilter;
      return matchSport && matchGender;
    }).map((group) => {
      const slots: Record<RankKey, ChampionItem | null> = {
        1: null,
        2: null,
        3: null,
      };
      ([1, 2, 3] as RankKey[]).forEach((r) => {
        const slotId = makeChampionSlotId(group.sport, group.gender, r);
        slots[r] =
          champions.find((c) => c.id === slotId) ??
          champions.find(
            (c) =>
              c.sport === group.sport &&
              getGenderFromCategory(c.category) === group.gender &&
              c.rank === r
          ) ??
          null;
      });
      return {
        ...group,
        isExhibition: group.sport === 'Futsal Anak',
        slots,
        filledCount: ([1, 2, 3] as RankKey[]).filter((r) => Boolean(slots[r])).length,
      };
    });
  }, [champions, sportFilter, genderFilter]);

  const lightboxPhotos = useMemo(
    () =>
      visibleGroups.flatMap((g) =>
        ([1, 2, 3] as RankKey[])
          .map((r) => g.slots[r])
          .filter((item): item is ChampionItem => Boolean(item?.imageUrl))
      ),
    [visibleGroups]
  );

  useEffect(() => {
    if (!lightboxItem) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxItem(null);
      } else if (e.key === 'ArrowRight' && lightboxPhotos.length > 1) {
        const idx = lightboxPhotos.findIndex((p) => p.id === lightboxItem.id);
        if (idx >= 0) {
          setLightboxItem(lightboxPhotos[(idx + 1) % lightboxPhotos.length]);
        }
      } else if (e.key === 'ArrowLeft' && lightboxPhotos.length > 1) {
        const idx = lightboxPhotos.findIndex((p) => p.id === lightboxItem.id);
        if (idx >= 0) {
          setLightboxItem(
            lightboxPhotos[(idx - 1 + lightboxPhotos.length) % lightboxPhotos.length]
          );
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxItem, lightboxPhotos]);

  const activeLightboxIndex = lightboxItem
    ? lightboxPhotos.findIndex((p) => p.id === lightboxItem.id)
    : -1;

  return (
    <section id="juara" className="py-8 md:py-12 relative">
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-7 sm:mb-10">
          <span className="text-xs font-bold tracking-widest text-amber-300 uppercase">
            Podium Pemenang Turnamen
          </span>
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white mt-2 tracking-tight text-balance">
            JUARA PER CABANG OLAHRAGA
          </h2>
          <div className="w-16 h-1 bg-gradient-to-r from-amber-300 via-yellow-400 to-emerald-400 mx-auto mt-3.5 sm:mt-4 rounded-full" />
          <p className="mt-3.5 sm:mt-4 text-sm sm:text-base text-slate-300">
            Dokumentasi foto resmi peraih Juara 1, Juara 2, dan Juara 3 di setiap cabang olahraga PORDUS 2 Wanajaya Ke-IV 2026.
          </p>
        </div>

        {/* Main Container */}
        <div className="glass-card rounded-3xl border border-white/15 p-3.5 sm:p-6 md:p-8">
          {/* Interactive Filter Controls */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pb-5 border-b border-white/10">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 min-w-0">
              <div className="flex items-center gap-1.5 p-1.5 rounded-2xl glass-subcard overflow-x-auto flex-nowrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {(['Semua', ...SPORT_ORDER] as SportFilter[]).map((option) => {
                  const isActive = sportFilter === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setSportFilter(option)}
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-amber-300 to-emerald-400 text-slate-950 shadow-md font-bold'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {option === 'Semua' ? 'Semua Cabor' : option}
                    </button>
                  );
                })}
              </div>

              <div
                role="group"
                aria-label="Filter kategori juara Putra atau Putri"
                className="flex items-center gap-1 p-1.5 rounded-2xl glass-subcard self-start sm:self-auto shrink-0"
              >
                {(['Semua', 'Putra', 'Putri'] as GenderFilter[]).map((genderOption) => {
                  const isActive = genderFilter === genderOption;
                  const activeClass =
                    genderOption === 'Putri'
                      ? 'bg-rose-400 text-slate-950 shadow-md font-bold'
                      : genderOption === 'Putra'
                        ? 'bg-cyan-400 text-slate-950 shadow-md font-bold'
                        : 'bg-white text-slate-950 shadow-md font-bold';
                  return (
                    <button
                      key={genderOption}
                      type="button"
                      onClick={() => setGenderFilter(genderOption)}
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? activeClass
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {genderOption === 'Semua' ? 'Semua Kategori' : genderOption}
                    </button>
                  );
                })}
              </div>
            </div>

            {isAdmin && onEditChampion && (
              <button
                type="button"
                onClick={() =>
                  onEditChampion({
                    sport: sportFilter === 'Semua' ? 'Bulu Tangkis' : sportFilter,
                    gender:
                      genderFilter === 'Putri' &&
                      sportFilter !== 'Tenis Meja' &&
                      sportFilter !== 'Futsal Anak'
                        ? 'Putri'
                        : 'Putra',
                    rank: 1,
                  })
                }
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-emerald-400 text-slate-950 font-bold text-xs shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shrink-0"
              >
                <Upload className="w-4 h-4" />
                <span>Unggah Foto Juara</span>
              </button>
            )}
          </div>

          {/* Podium Rows per Sport & Category */}
          {visibleGroups.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-white">
                Kategori {genderFilter} tidak tersedia untuk cabang {sportFilter}.
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Tenis Meja dan Futsal Anak U-12 hanya mempertandingkan kategori Putra, sedangkan Bulu Tangkis dan Bola Voli tersedia untuk Putra dan Putri.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSportFilter('Semua');
                  setGenderFilter('Semua');
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-amber-300 transition-colors cursor-pointer"
              >
                Tampilkan Semua Cabang
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {visibleGroups.map((group) => (
                <article
                  key={group.key}
                  aria-label={`Juara 1 sampai 3 cabang ${group.sport} kategori ${group.gender}`}
                  className="py-6 sm:py-8 first:pt-6 last:pb-2"
                >
                  {/* Group Heading */}
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5 md:mb-8">
                    <div>
                      <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{group.sport}</span>
                        <span aria-hidden="true" className="text-slate-500 font-normal">
                          ·
                        </span>
                        <span
                          className={
                            group.gender === 'Putri'
                              ? 'text-rose-300'
                              : 'text-cyan-300'
                          }
                        >
                          {group.gender}
                        </span>
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-400 mt-1 tabular-nums">
                        {group.subtitle} · {group.filledCount}/3 Podium Terisi
                      </p>
                    </div>

                    {isAdmin && onEditChampion && (
                      <button
                        type="button"
                        onClick={() =>
                          onEditChampion({
                            sport: group.sport,
                            gender: group.gender,
                            rank: 1,
                          })
                        }
                        className="self-start sm:self-auto min-h-[38px] px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/15 text-xs font-semibold text-amber-200 transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Atur Juara 1–3</span>
                      </button>
                    )}
                  </div>

                  {/* Olympic Podium Grid: Mobile 1 -> 2 -> 3, Desktop 2 | 1 | 3 */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-start">
                    {([1, 2, 3] as RankKey[]).map((rank) => (
                      <PodiumCard
                        key={`${group.key}-j${rank}`}
                        sport={group.sport}
                        gender={group.gender}
                        rank={rank}
                        champion={group.slots[rank]}
                        isExhibition={group.isExhibition}
                        isAdmin={isAdmin}
                        onSelectPhoto={setLightboxItem}
                        onEditChampion={onEditChampion}
                      />
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Lightbox Modal */}
      {lightboxItem && lightboxItem.imageUrl && (
        <div
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-3xl glass-modal rounded-3xl overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setLightboxItem(null)}
              aria-label="Tutup pratinjau foto juara"
              className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 min-w-[44px] min-h-[44px] rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative aspect-[4/3] w-full bg-slate-950">
              <ChampionMedia
                key={lightboxItem.imageUrl}
                src={lightboxItem.imageUrl}
                alt={`Foto Juara ${lightboxItem.rank} ${lightboxItem.sport} ${lightboxItem.rw}`}
                rw={lightboxItem.rw}
                rank={lightboxItem.rank}
                sizes="(max-width: 768px) 95vw, 768px"
                className="object-cover object-top"
              />

              {lightboxPhotos.length > 1 && activeLightboxIndex >= 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxItem(
                        lightboxPhotos[
                          (activeLightboxIndex - 1 + lightboxPhotos.length) %
                            lightboxPhotos.length
                        ]
                      )
                    }
                    aria-label="Foto juara sebelumnya"
                    className="absolute left-3 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/80 border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxItem(
                        lightboxPhotos[(activeLightboxIndex + 1) % lightboxPhotos.length]
                      )
                    }
                    aria-label="Foto juara selanjutnya"
                    className="absolute right-3 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/80 border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            <div className="p-4 sm:p-6 bg-[rgba(11,18,36,0.68)] backdrop-blur-[10px] border-t border-white/20">
              <div className="flex items-start gap-3">
                <RwLogoSmall rw={lightboxItem.rw} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-amber-300">
                    Juara {lightboxItem.rank} · {lightboxItem.sport} · {lightboxItem.category}
                  </p>
                  <h4 className="text-base sm:text-lg font-extrabold text-white mt-0.5">
                    {lightboxItem.rw} · {lightboxItem.teamName}
                  </h4>
                  {lightboxItem.awardNote && (
                    <p className="text-xs text-slate-200 mt-1">
                      {lightboxItem.awardNote}
                    </p>
                  )}
                  {lightboxItem.caption && (
                    <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                      {lightboxItem.caption}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
