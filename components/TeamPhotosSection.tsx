'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  Award,
  BadgeCheck,
  Camera,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Pencil,
  Shield,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  INITIAL_TEAM_PHOTOS,
  MATCHES_SCHEDULE,
  MatchItem,
  RW_LOGOS,
  TeamPhotoItem,
} from '@/data/pordusData';
import { useAdminData } from '@/components/AdminDataProvider';

type SportKey = TeamPhotoItem['sport'];
type SportFilter = 'Semua' | SportKey;
type GenderKey = 'Putra' | 'Putri';
type GenderFilter = 'Semua' | GenderKey;

const SPORT_ORDER: SportKey[] = [
  'Bulu Tangkis',
  'Bola Voli',
  'Tenis Meja',
  'Futsal Anak',
];

const KNOCKOUT_ROUNDS = new Set(['Semi Final', 'Perebutan Juara 3', 'Final']);

const FALLBACK_SPORT_IMAGES: Record<string, string[]> = {
  'Bulu Tangkis::Putra': [
    '/assets/aistudio/RW_015_d2005df4.jpg',
    '/assets/aistudio/RW_016_7faf265a.jpg',
    '/assets/aistudio/RW_025_fd0e858c.jpg',
  ],
  'Bulu Tangkis::Putri': [
    '/assets/aistudio/RW_013_899f40ed.jpg',
    '/assets/aistudio/RW_015_d93925da.jpg',
    '/assets/aistudio/RW_016_9624e1e4.jpg',
    '/assets/aistudio/RW_017_d93a5f0f.jpg',
    '/assets/aistudio/RW_022_9cd65ca1.jpg',
    '/assets/aistudio/RW_025_15687350.jpg',
    '/assets/aistudio/RW_030_d33f2377.jpg',
  ],
  'Bola Voli::Putra': [
    '/assets/aistudio/RW_013_0a215a49.jpg',
    '/assets/aistudio/RW_015_2027e3bd.jpg',
    '/assets/aistudio/RW_016_voli_putra.jpg',
    '/assets/aistudio/RW_017_86ddba4f.jpg',
    '/assets/aistudio/RW_021_a1cfc1db.jpg',
    '/assets/aistudio/RW_022_85aba868.jpg',
    '/assets/aistudio/RW_025_884c7c6f',
    '/assets/aistudio/RW_030_0f560761.jpg',
  ],
  'Bola Voli::Putri': [
    '/assets/aistudio/RW_013_bcbc6be7.jpg',
    '/assets/aistudio/RW_015_29bba774.jpg',
    '/assets/aistudio/RW_017_0379e9fe.jpg',
    '/assets/aistudio/RW_022_59d32964.jpg',
    '/assets/aistudio/RW_025_3876dc18.jpg',
  ],
  'Tenis Meja::Putra': [
    '/assets/aistudio/RW_013_6ab52f71.jpg',
    '/assets/aistudio/RW_015_ce0d5493.jpg',
    '/assets/aistudio/RW_016_2a38a129.jpg',
    '/assets/aistudio/RW_017_97ed005d.jpg',
    '/assets/aistudio/RW_021_d4d23269.jpg',
    '/assets/aistudio/RW_022_e807d588.jpg',
    '/assets/aistudio/RW_025_cf080038.jpg',
    '/assets/aistudio/RW_030_e5c42606.jpg',
  ],
  'Futsal Anak::Putra': [
    '/assets/aistudio/RW_017_cd766357.jpg',
    '/assets/aistudio/RW_021_a22493c4.jpg',
    '/assets/aistudio/RW_022_b6c4a70c.jpg',
    '/assets/aistudio/RW_025_c26b63ae.jpg',
  ],
};

const THREAD_GROUPS: {
  key: string;
  sport: SportKey;
  gender: GenderKey;
  subtitle: string;
  summary: string;
}[] = [
  {
    key: 'Bulu Tangkis::Putra',
    sport: 'Bulu Tangkis',
    gender: 'Putra',
    subtitle: 'Beregu Putra · 3 Ganda',
    summary: 'Skuad ganda putra perwakilan RW dengan sistem rally 42 poin di SOR RW 017.',
  },
  {
    key: 'Bulu Tangkis::Putri',
    sport: 'Bulu Tangkis',
    gender: 'Putri',
    subtitle: 'Beregu Putri · 3 Ganda',
    summary: 'Tim ganda putri antar kontingen RW yang bertanding sportif di lapangan utama.',
  },
  {
    key: 'Bola Voli::Putra',
    sport: 'Bola Voli',
    gender: 'Putra',
    subtitle: 'Voli Putra · Fase Grup',
    summary: 'Kontingen bola voli putra antar RW dari fase grup hingga babak penentuan.',
  },
  {
    key: 'Bola Voli::Putri',
    sport: 'Bola Voli',
    gender: 'Putri',
    subtitle: 'Voli Putri · Sistem Bertemu',
    summary: 'Skuad bola voli putri antar RW dengan format sistem bertemu penuh.',
  },
  {
    key: 'Tenis Meja::Putra',
    sport: 'Tenis Meja',
    gender: 'Putra',
    subtitle: 'Beregu Putra · 5 Partai',
    summary: 'Formasi 2 tunggal dan 3 pasangan ganda putra dalam format 5 partai terbaik.',
  },
  {
    key: 'Tenis Meja::Putri',
    sport: 'Tenis Meja',
    gender: 'Putri',
    subtitle: 'Kategori Putri',
    summary: 'Dokumentasi tim putri cabang olahraga Tenis Meja.',
  },
  {
    key: 'Futsal Anak::Putra',
    sport: 'Futsal Anak',
    gender: 'Putra',
    subtitle: 'Putra U-12 · Eksibisi 5 vs 5',
    summary: 'Talenta muda putra U-12 antar RW yang bertanding sportif dalam format eksibisi.',
  },
  {
    key: 'Futsal Anak::Putri',
    sport: 'Futsal Anak',
    gender: 'Putri',
    subtitle: 'Putri U-12 · Eksibisi',
    summary: 'Dokumentasi tim putri U-12 cabang olahraga Futsal Anak.',
  },
];

function getGenderFromText(category: string): GenderKey {
  return category.toLowerCase().includes('putri') ? 'Putri' : 'Putra';
}

function getTeamPhotoGender(item: TeamPhotoItem): GenderKey {
  return getGenderFromText(item.category);
}

function makePhotoSlotId(sport: SportKey, gender: GenderKey, rw: string): string {
  const cleanSport = sport.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const cleanGender = gender.toLowerCase();
  const cleanRw = rw.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return `teamphoto-${cleanSport}-${cleanGender}-${cleanRw}`;
}

function SportAvatarIcon({ sport, gender }: { sport: SportKey; gender: GenderKey }) {
  const accentClass = gender === 'Putri' ? 'text-rose-300' : 'text-cyan-300';
  if (sport === 'Bulu Tangkis') {
    return <Award className={`w-4 h-4 ${accentClass}`} />;
  }
  if (sport === 'Bola Voli') {
    return <Trophy className={`w-4 h-4 ${gender === 'Putri' ? 'text-rose-300' : 'text-amber-300'}`} />;
  }
  if (sport === 'Tenis Meja') {
    return <Shield className={`w-4 h-4 ${gender === 'Putri' ? 'text-rose-300' : 'text-emerald-300'}`} />;
  }
  return <Users className={`w-4 h-4 ${accentClass}`} />;
}

function TeamPhotoMedia({
  src,
  alt,
  rw,
  sport,
  className = '',
  sizes = '(max-width: 640px) 82vw, 320px',
}: {
  src: string;
  alt: string;
  rw: string;
  sport: string;
  className?: string;
  sizes?: string;
}) {
  const [hasError, setHasError] = useState(false);

  if (hasError || !src) {
    return (
      <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-[#0d162c] to-slate-950 flex flex-col items-center justify-center p-4 text-center">
        <Camera className="w-7 h-7 text-cyan-400/70 mb-2" />
        <p className="text-xs font-bold text-slate-200">{rw}</p>
        <p className="text-[11px] text-slate-400 mt-0.5">{sport}</p>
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
      width={300}
      onError={() => setHasError(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

function RwMiniLogo({ src, rw }: { src?: string; rw: string }) {
  if (!src) {
    return (
      <div className="w-7 h-7 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
        <Shield className="w-3.5 h-3.5 text-cyan-300" />
      </div>
    );
  }
  if (src.endsWith('.svg')) {
    return (
      <div className="w-7 h-7 rounded-full bg-white p-0.5 border border-white/25 overflow-hidden shrink-0">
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
    <div className="w-7 h-7 rounded-full bg-white p-0.5 border border-white/25 overflow-hidden shrink-0">
      <Image
        src={src}
        alt={`Logo ${rw}`}
        width={28}
        height={28}
        loading="lazy"
        className="w-full h-full object-contain"
      />
    </div>
  );
}

function ThreadsSportCarouselRow({
  sport,
  gender,
  subtitle,
  summary,
  photos,
  isLast,
  isAdmin,
  onSelectPhoto,
  onEditTeamPhoto,
}: {
  sport: SportKey;
  gender: GenderKey;
  subtitle: string;
  summary: string;
  photos: TeamPhotoItem[];
  isLast: boolean;
  isAdmin?: boolean;
  onSelectPhoto: (photo: TeamPhotoItem) => void;
  onEditTeamPhoto?: (target: { sport: SportKey; gender: GenderKey; rw: string }) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const isPutri = gender === 'Putri';

  const scrollTrack = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(260, Math.round(el.clientWidth * 0.78));
    el.scrollBy({
      left: direction === 'right' ? distance : -distance,
      behavior: 'smooth',
    });
  };

  return (
    <article
      aria-label={`Foto tim peserta ${sport} ${gender}`}
      className="py-5 sm:py-6 border-b border-white/10 last:border-b-0"
    >
      <div className="flex gap-3 sm:gap-4">
        {/* Threads-style left avatar rail & connector line */}
        <div className="flex flex-col items-center shrink-0 pt-0.5">
          <div
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full border flex items-center justify-center shrink-0 ${
              isPutri
                ? 'bg-rose-500/10 border-rose-400/25'
                : 'bg-cyan-500/10 border-cyan-400/25'
            }`}
          >
            <SportAvatarIcon sport={sport} gender={gender} />
          </div>
          {!isLast && (
            <div
              aria-hidden="true"
              className="w-[2px] flex-1 bg-white/10 mt-2.5 rounded-full min-h-[24px]"
            />
          )}
        </div>

        {/* Threads-style right post body & horizontal swipeable media strip */}
        <div className="min-w-0 flex-1 space-y-3">
          {/* Header Row */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h3 className="text-sm sm:text-base font-bold text-white tracking-tight flex items-center gap-1.5">
                  <span>{sport}</span>
                  <span aria-hidden="true" className="text-slate-500 font-normal">·</span>
                  <span className={isPutri ? 'text-rose-300' : 'text-cyan-300'}>
                    {gender}
                  </span>
                  <BadgeCheck
                    className={`w-4 h-4 shrink-0 ${isPutri ? 'text-rose-400' : 'text-cyan-400'}`}
                    aria-hidden="true"
                  />
                </h3>
                <span className="text-xs text-slate-400 tabular-nums">
                  {subtitle} · {photos.length} Tim Peserta
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
                {summary}
              </p>
            </div>

            {/* Desktop horizontal scroll controls */}
            {photos.length > 1 && (
              <div className="hidden sm:flex items-center gap-1.5 shrink-0 pt-0.5">
                <button
                  type="button"
                  onClick={() => scrollTrack('left')}
                  aria-label={`Geser foto tim ${sport} ${gender} ke kiri`}
                  className="min-w-[38px] min-h-[38px] rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollTrack('right')}
                  aria-label={`Geser foto tim ${sport} ${gender} ke kanan`}
                  className="min-w-[38px] min-h-[38px] rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Mobile swipe hint */}
          {photos.length > 1 && (
            <p className="sm:hidden text-[11px] text-slate-400">
              Geser kanan untuk melihat {photos.length} tim {sport} {gender} →
            </p>
          )}

          {/* Threads-style horizontal swipe track */}
          <div
            ref={trackRef}
            className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory touch-pan-x pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          >
            {photos.map((item) => {
              const rwInfo = RW_LOGOS[item.rw];
              const logoSrc = rwInfo?.logo;
              const itemGender = getTeamPhotoGender(item);
              const itemIsPutri = itemGender === 'Putri';
              return (
                <div
                  key={item.id}
                  className="w-[80%] sm:w-[296px] md:w-[316px] shrink-0 snap-start flex flex-col gap-2.5 group"
                >
                  {/* Media Frame */}
                  <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-900/70 border border-white/20 shadow-[0_8px_24px_rgba(2,6,23,0.35)]">
                    <button
                      type="button"
                      onClick={() => onSelectPhoto(item)}
                      aria-label={`Perbesar foto tim ${item.rw} ${item.teamName} cabang ${item.sport} kategori ${itemGender}`}
                      className="absolute inset-0 w-full h-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <TeamPhotoMedia
                        key={item.imageUrl}
                        src={item.imageUrl}
                        alt={`Foto tim ${item.rw} ${item.teamName} cabang ${item.sport} ${itemGender}`}
                        rw={item.rw}
                        sport={`${item.sport} ${itemGender}`}
                        className="object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
                      <div className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/55 backdrop-blur-sm border border-white/15 text-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <Maximize2 className="w-3.5 h-3.5" />
                      </div>
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                        <span className="text-xs font-bold text-white drop-shadow">
                          {item.rw} · {item.teamName}
                        </span>
                      </div>
                    </button>
                    {isAdmin && onEditTeamPhoto && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditTeamPhoto({
                            sport: item.sport,
                            gender: itemGender,
                            rw: item.rw,
                          });
                        }}
                        aria-label={`Edit foto tim ${item.rw} ${item.sport} ${itemGender}`}
                        className="absolute top-2.5 left-2.5 z-10 min-h-[34px] px-2.5 py-1.5 rounded-xl bg-black/65 hover:bg-cyan-500/85 border border-white/25 text-[11px] font-bold text-white backdrop-blur-md transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>

                  {/* Clean unboxed Threads-style caption & RW metadata */}
                  <div className="flex items-start gap-2.5 px-0.5">
                    <RwMiniLogo src={logoSrc} rw={item.rw} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-bold text-white truncate">{item.rw}</span>
                        <span className="text-slate-500" aria-hidden="true">·</span>
                        <span className={itemIsPutri ? 'text-rose-300 font-semibold shrink-0' : 'text-cyan-300 font-semibold shrink-0'}>
                          {itemGender}
                        </span>
                        {item.rosterNote && (
                          <>
                            <span className="text-slate-500" aria-hidden="true">·</span>
                            <span className="text-slate-400 truncate">{item.rosterNote}</span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-slate-300 mt-1 line-clamp-2 leading-relaxed">
                        {item.caption}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </article>
  );
}

export default function TeamPhotosSection({
  isAdmin = false,
  onEditTeamPhoto,
}: {
  isAdmin?: boolean;
  onEditTeamPhoto?: (target: { sport: SportKey; gender: GenderKey; rw: string }) => void;
}) {
  const { customMatches, defaultMatchOverrides, customTeamPhotos } = useAdminData();
  const [sportFilter, setSportFilter] = useState<SportFilter>('Semua');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('Semua');
  const [lightboxPhoto, setLightboxPhoto] = useState<TeamPhotoItem | null>(null);

  const allMatches = useMemo<MatchItem[]>(() => {
    const mergedDefaults = MATCHES_SCHEDULE.map(
      (match) => defaultMatchOverrides[match.id] ?? match
    );
    return [...mergedDefaults, ...customMatches];
  }, [customMatches, defaultMatchOverrides]);

  const groupedThreads = useMemo(() => {
    return THREAD_GROUPS.filter((group) => {
      const matchesSport = sportFilter === 'Semua' || group.sport === sportFilter;
      const matchesGender = genderFilter === 'Semua' || group.gender === genderFilter;
      return matchesSport && matchesGender;
    })
      .map((group) => {
        const groupKey = `${group.sport}::${group.gender}`;
        const matchingMatches = allMatches.filter(
          (m) =>
            m.sport === group.sport &&
            getGenderFromText(m.category) === group.gender
        );

        const teamStatsMap = new Map<
          string,
          { roundLabel: string; matchesCount: number }
        >();

        const registerTeam = (rw: string, round: string) => {
          if (!rw) return;
          const prev = teamStatsMap.get(rw);
          const isGroupStage = !KNOCKOUT_ROUNDS.has(round);
          if (prev) {
            prev.matchesCount += 1;
            if (isGroupStage && KNOCKOUT_ROUNDS.has(prev.roundLabel)) {
              prev.roundLabel = round;
            }
          } else {
            teamStatsMap.set(rw, {
              roundLabel: round,
              matchesCount: 1,
            });
          }
        };

        matchingMatches.forEach((m) => {
          registerTeam(m.teamA.rw, m.round);
          registerTeam(m.teamB.rw, m.round);
        });

        const customByRw = new Map<string, TeamPhotoItem>();
        customTeamPhotos.forEach((p) => {
          if (p.sport === group.sport && getTeamPhotoGender(p) === group.gender) {
            if (!customByRw.has(p.rw)) {
              customByRw.set(p.rw, p);
            }
            if (!teamStatsMap.has(p.rw)) {
              teamStatsMap.set(p.rw, {
                roundLabel: p.rosterNote || group.subtitle,
                matchesCount: 0,
              });
            }
          }
        });

        INITIAL_TEAM_PHOTOS.forEach((p) => {
          if (p.sport === group.sport && getTeamPhotoGender(p) === group.gender) {
            if (!teamStatsMap.has(p.rw)) {
              teamStatsMap.set(p.rw, {
                roundLabel: p.rosterNote || group.subtitle,
                matchesCount: 0,
              });
            }
          }
        });

        const sortedRws = Array.from(teamStatsMap.keys()).sort((a, b) =>
          a.localeCompare(b)
        );
        const fallbackPool =
          FALLBACK_SPORT_IMAGES[groupKey] || ['/images/hero_pordus_sports_1792865214551.jpg'];

        const photos: TeamPhotoItem[] = sortedRws.map((rw, idx) => {
          const customMatch = customByRw.get(rw);
          if (customMatch) {
            return customMatch;
          }

          const seeded = INITIAL_TEAM_PHOTOS.find(
            (p) =>
              p.sport === group.sport &&
              getTeamPhotoGender(p) === group.gender &&
              p.rw === rw
          );
          if (seeded) {
            return seeded;
          }

          const rwInfo = RW_LOGOS[rw];
          const teamName = rwInfo?.name || 'Dusun II Wanajaya';
          const stats = teamStatsMap.get(rw);
          const roundTag = stats?.roundLabel ? stats.roundLabel : 'Peserta Resmi';
          const matchesSuffix =
            stats && stats.matchesCount > 0 ? ` · ${stats.matchesCount} Laga` : '';

          return {
            id: makePhotoSlotId(group.sport, group.gender, rw),
            sport: group.sport,
            category:
              group.sport === 'Futsal Anak'
                ? `${group.gender} · U-12`
                : group.gender,
            rw,
            teamName,
            caption: `Skuad kontingen ${rw} (${teamName}) peserta resmi cabang ${group.sport} kategori ${group.gender}.`,
            imageUrl: fallbackPool[idx % fallbackPool.length],
            rosterNote: `${roundTag}${matchesSuffix}`,
          };
        });

        return {
          ...group,
          photos,
        };
      })
      .filter((group) => group.photos.length > 0);
  }, [allMatches, customTeamPhotos, sportFilter, genderFilter]);

  const flatVisiblePhotos = useMemo(
    () => groupedThreads.flatMap((g) => g.photos),
    [groupedThreads]
  );

  useEffect(() => {
    if (!lightboxPhoto) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxPhoto(null);
      } else if (e.key === 'ArrowRight') {
        const idx = flatVisiblePhotos.findIndex((p) => p.id === lightboxPhoto.id);
        if (idx >= 0 && flatVisiblePhotos.length > 1) {
          setLightboxPhoto(flatVisiblePhotos[(idx + 1) % flatVisiblePhotos.length]);
        }
      } else if (e.key === 'ArrowLeft') {
        const idx = flatVisiblePhotos.findIndex((p) => p.id === lightboxPhoto.id);
        if (idx >= 0 && flatVisiblePhotos.length > 1) {
          setLightboxPhoto(
            flatVisiblePhotos[(idx - 1 + flatVisiblePhotos.length) % flatVisiblePhotos.length]
          );
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxPhoto, flatVisiblePhotos]);

  const activeLightboxIndex = lightboxPhoto
    ? flatVisiblePhotos.findIndex((p) => p.id === lightboxPhoto.id)
    : -1;

  return (
    <section id="tim-peserta" className="py-8 md:py-12 relative">
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-7 sm:mb-10">
          <span className="text-xs font-bold tracking-widest text-cyan-400 uppercase">
            Kontingen RW Peserta
          </span>
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white mt-2 tracking-tight text-balance">
            Foto Tim Peserta per Cabang
          </h2>
          <div className="w-16 h-1 bg-gradient-to-r from-cyan-400 to-emerald-400 mx-auto mt-3.5 sm:mt-4 rounded-full" />
          <p className="mt-3.5 sm:mt-4 text-sm sm:text-base text-slate-300">
            Jumlah kartu tim menyesuaikan seluruh kontingen RW peserta di tiap cabang olahraga kategori Putra dan Putri. Geser ke kanan pada tiap baris untuk melihat seluruh tim peserta.
          </p>
        </div>

        {/* Threads-style Feed Container */}
        <div className="glass-card rounded-3xl border border-white/15 p-3.5 sm:p-6 md:p-8">
          {/* Sport Filter + Putra/Putri Category Filter */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pb-4 sm:pb-5 border-b border-white/10">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 min-w-0">
              {/* Sport Filter Tabs */}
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
                          ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-md font-bold'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {option === 'Semua' ? 'Semua Cabor' : option}
                    </button>
                  );
                })}
              </div>

              {/* Putra / Putri Filter Tabs */}
              <div
                role="group"
                aria-label="Filter kategori Putra atau Putri"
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
          </div>

          {/* Threads Feed Rows or Empty State */}
          {groupedThreads.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-white">
                Belum ada tim peserta untuk filter {sportFilter === 'Semua' ? 'cabor ini' : sportFilter}{' '}
                {genderFilter !== 'Semua' ? `kategori ${genderFilter}` : ''}.
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Cabang Tenis Meja dan Futsal Anak U-12 hanya mempertandingkan kategori Putra, sedangkan Bulu Tangkis dan Bola Voli tersedia untuk Putra maupun Putri.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSportFilter('Semua');
                  setGenderFilter('Semua');
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-cyan-300 transition-colors cursor-pointer"
              >
                Tampilkan Semua Cabor & Kategori
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {groupedThreads.map((group, idx) => (
                <ThreadsSportCarouselRow
                  key={group.key}
                  sport={group.sport}
                  gender={group.gender}
                  subtitle={group.subtitle}
                  summary={group.summary}
                  photos={group.photos}
                  isLast={idx === groupedThreads.length - 1}
                  isAdmin={isAdmin}
                  onSelectPhoto={setLightboxPhoto}
                  onEditTeamPhoto={onEditTeamPhoto}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Lightbox Modal */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-3xl glass-modal rounded-3xl overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              aria-label="Tutup pratinjau foto tim"
              className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 min-w-[44px] min-h-[44px] rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative aspect-[4/3] w-full bg-slate-950">
              <TeamPhotoMedia
                key={lightboxPhoto.imageUrl}
                src={lightboxPhoto.imageUrl}
                alt={`Foto tim ${lightboxPhoto.rw} ${lightboxPhoto.teamName}`}
                rw={lightboxPhoto.rw}
                sport={lightboxPhoto.sport}
                sizes="(max-width: 768px) 95vw, 768px"
                className="object-cover"
              />

              {flatVisiblePhotos.length > 1 && activeLightboxIndex >= 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxPhoto(
                        flatVisiblePhotos[
                          (activeLightboxIndex - 1 + flatVisiblePhotos.length) %
                            flatVisiblePhotos.length
                        ]
                      )
                    }
                    aria-label="Foto tim sebelumnya"
                    className="absolute left-3 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/80 border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxPhoto(
                        flatVisiblePhotos[(activeLightboxIndex + 1) % flatVisiblePhotos.length]
                      )
                    }
                    aria-label="Foto tim selanjutnya"
                    className="absolute right-3 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/80 border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            <div className="p-4 sm:p-6 bg-[rgba(11,18,36,0.68)] backdrop-blur-[10px] border-t border-white/20">
              <div className="flex items-start gap-3">
                <RwMiniLogo
                  src={RW_LOGOS[lightboxPhoto.rw]?.logo}
                  rw={lightboxPhoto.rw}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h4 className="text-base sm:text-lg font-bold text-white">
                      {lightboxPhoto.rw} · {lightboxPhoto.teamName}
                    </h4>
                    <span
                      className={`text-xs font-medium ${
                        getTeamPhotoGender(lightboxPhoto) === 'Putri'
                          ? 'text-rose-300'
                          : 'text-cyan-300'
                      }`}
                    >
                      {lightboxPhoto.sport} · {lightboxPhoto.category}
                      {lightboxPhoto.rosterNote ? ` · ${lightboxPhoto.rosterNote}` : ''}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                    {lightboxPhoto.caption}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
