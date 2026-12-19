'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'motion/react';
import {
  Search,
  Trophy,
  Clock,
  MapPin,
  Filter,
  Shield,
  CalendarDays,
  ChevronDown,
  Award,
  PlusCircle,
  CheckCircle2,
  AlertCircle,
  Trash2,
  ClipboardEdit,
  Pencil,
  X,
  LogOut,
  Users
} from 'lucide-react';
import { MATCHES_SCHEDULE, INITIAL_STANDINGS, RW_LOGOS, MatchItem, RWStanding } from '@/data/pordusData';
import MatchScheduleForm from '@/components/MatchScheduleForm';
import MatchResultForm, { MatchResultPayload } from '@/components/MatchResultForm';
import CompactPagination from '@/components/CompactPagination';
import { useAdminData } from '@/components/AdminDataProvider';
import {
  compareIndonesianDates,
  compareMatchesByDateTime,
  formatDateDDMMYYYY,
  parseMatchTimeMinutes,
} from '@/lib/matchDateTime';

export type HubTab = 'jadwal' | 'hasil' | 'klasemen' | 'bagan';

interface HubSectionProps {
  activeTab?: HubTab;
  onTabChange?: (tab: HubTab) => void;
  onOpenRules?: () => void;
  isAdmin: boolean;
  adminPanel: 'none' | 'jadwal' | 'edit-jadwal' | 'hasil';
  onAdminPanelChange: (panel: 'none' | 'jadwal' | 'edit-jadwal' | 'hasil') => void;
  onRequestAdminLogin: (intent?: 'jadwal' | 'edit-jadwal' | 'hasil') => void;
  onLogoutAdmin: () => void;
}

interface SportStandingRow {
  rw: string;
  name: string;
  logo?: string;
  played: number;
  won: number;
  draw: number;
  lost: number;
  ga: number;
  gf: number;
  gd: number;
  partaiPointDiff: number;
  points: number;
}

function getMatchSetScores(m: MatchItem): { scoreA: number; scoreB: number } {
  const rawA = m.teamA.score ?? 0;
  const rawB = m.teamB.score ?? 0;
  if (rawA > 0 || rawB > 0) {
    return { scoreA: rawA, scoreB: rawB };
  }
  if (m.sport === 'Bola Voli' && m.sets && m.sets.length > 0) {
    let winsA = 0;
    let winsB = 0;
    m.sets.forEach((s) => {
      if (s.scoreA > s.scoreB) winsA += 1;
      else if (s.scoreB > s.scoreA) winsB += 1;
    });
    return { scoreA: winsA, scoreB: winsB };
  }
  if (m.sport === 'Bulu Tangkis' && m.badmintonDoubles && m.badmintonDoubles.length > 0) {
    let winsA = 0;
    let winsB = 0;
    m.badmintonDoubles.forEach((d) => {
      if (d.scoreA > d.scoreB) winsA += 1;
      else if (d.scoreB > d.scoreA) winsB += 1;
    });
    return { scoreA: winsA, scoreB: winsB };
  }
  if (m.sport === 'Tenis Meja' && m.tableTennisMatches && m.tableTennisMatches.length > 0) {
    let winsA = 0;
    let winsB = 0;
    m.tableTennisMatches.forEach((p) => {
      if (p.scoreA > p.scoreB) winsA += 1;
      else if (p.scoreB > p.scoreA) winsB += 1;
    });
    return { scoreA: winsA, scoreB: winsB };
  }
  return { scoreA: rawA, scoreB: rawB };
}

function getMatchPartaiPointDiff(m: MatchItem): { diffA: number; diffB: number } {
  if (m.sport === 'Bola Voli' && Array.isArray(m.sets) && m.sets.length > 0) {
    let diffA = 0;
    let hasPoints = false;
    m.sets.forEach((s) => {
      const a = Number(s.scoreA) || 0;
      const b = Number(s.scoreB) || 0;
      if (a > 0 || b > 0) hasPoints = true;
      diffA += a - b;
    });
    if (hasPoints) return { diffA, diffB: -diffA };
  }
  if (
    m.sport === 'Bulu Tangkis' &&
    Array.isArray(m.badmintonDoubles) &&
    m.badmintonDoubles.length > 0
  ) {
    let diffA = 0;
    let hasPoints = false;
    m.badmintonDoubles.forEach((d) => {
      const a = Number(d.scoreA) || 0;
      const b = Number(d.scoreB) || 0;
      if (a > 0 || b > 0) hasPoints = true;
      diffA += a - b;
    });
    if (hasPoints) return { diffA, diffB: -diffA };
  }
  if (
    m.sport === 'Tenis Meja' &&
    Array.isArray(m.tableTennisMatches) &&
    m.tableTennisMatches.length > 0
  ) {
    let diffA = 0;
    let hasPoints = false;
    m.tableTennisMatches.forEach((p) => {
      const a = Number(p.scoreA) || 0;
      const b = Number(p.scoreB) || 0;
      if (a > 0 || b > 0) hasPoints = true;
      diffA += a - b;
    });
    if (hasPoints) return { diffA, diffB: -diffA };
  }
  const { scoreA, scoreB } = getMatchSetScores(m);
  const diffA = scoreA - scoreB;
  return { diffA, diffB: -diffA };
}

function buildSportStandings(
  matches: MatchItem[],
  seedAllRwsWhenEmpty = false
): SportStandingRow[] {
  const map = new Map<string, SportStandingRow>();
  const ensureTeam = (team: MatchItem['teamA']) => {
    if (!map.has(team.rw)) {
      map.set(team.rw, {
        rw: team.rw,
        name: team.name || RW_LOGOS[team.rw]?.name || 'Dusun II Wanajaya',
        logo: team.logo || RW_LOGOS[team.rw]?.logo,
        played: 0,
        won: 0,
        draw: 0,
        lost: 0,
        ga: 0,
        gf: 0,
        gd: 0,
        partaiPointDiff: 0,
        points: 0,
      });
    }
    return map.get(team.rw)!;
  };

  if (matches.length === 0 && seedAllRwsWhenEmpty) {
    INITIAL_STANDINGS.forEach((rwItem) => {
      ensureTeam({
        rw: rwItem.rw,
        name: rwItem.rwName,
        logo: rwItem.logo,
      });
    });
  }

  matches.forEach((m) => {
    const rowA = ensureTeam(m.teamA);
    const rowB = ensureTeam(m.teamB);
    if (m.status !== 'Selesai') return;

    const { scoreA, scoreB } = getMatchSetScores(m);
    const { diffA, diffB } = getMatchPartaiPointDiff(m);

    rowA.played += 1;
    rowB.played += 1;

    rowA.ga += scoreA;
    rowA.gf += scoreB;
    rowB.ga += scoreB;
    rowB.gf += scoreA;

    rowA.partaiPointDiff += diffA;
    rowB.partaiPointDiff += diffB;

    if (m.winner === 'Seri') {
      rowA.draw += 1;
      rowB.draw += 1;
      rowA.points += 1;
      rowB.points += 1;
    } else if (m.winner === m.teamA.rw) {
      rowA.won += 1;
      rowA.points += 3;
      rowB.lost += 1;
    } else if (m.winner === m.teamB.rw) {
      rowB.won += 1;
      rowB.points += 3;
      rowA.lost += 1;
    } else if (scoreA > scoreB) {
      rowA.won += 1;
      rowA.points += 3;
      rowB.lost += 1;
    } else if (scoreB > scoreA) {
      rowB.won += 1;
      rowB.points += 3;
      rowA.lost += 1;
    } else {
      rowA.draw += 1;
      rowB.draw += 1;
      rowA.points += 1;
      rowB.points += 1;
    }
  });

  const rows = Array.from(map.values()).map((row) => ({
    ...row,
    gd: row.ga - row.gf,
  }));

  return rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.gd - a.gd ||
      b.ga - a.ga ||
      b.partaiPointDiff - a.partaiPointDiff ||
      b.won - a.won ||
      a.rw.localeCompare(b.rw)
  );
}

const KNOCKOUT_ONLY_ROUNDS = new Set(['Semi Final', 'Perebutan Juara 3', 'Final']);

function groupMatchesForStandings(
  matches: MatchItem[],
  includeCategory: boolean
): { label: string; rows: SportStandingRow[] }[] {
  const nonKnockout = matches.filter((m) => !KNOCKOUT_ONLY_ROUNDS.has(m.round));
  const source = nonKnockout.length > 0 ? nonKnockout : matches;
  if (source.length === 0) return [];

  const buckets = new Map<string, MatchItem[]>();
  source.forEach((m) => {
    const isGroupRound = m.round.toLowerCase().startsWith('group');
    let label = '';
    if (includeCategory && isGroupRound) {
      label = `${m.category} · ${m.round}`;
    } else if (includeCategory) {
      label = m.category;
    } else if (isGroupRound) {
      label = m.round;
    } else {
      label = 'Klasemen';
    }
    const existing = buckets.get(label) ?? [];
    existing.push(m);
    buckets.set(label, existing);
  });

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, groupMatches]) => ({
      label,
      rows: buildSportStandings(groupMatches),
    }));
}

const EXHIBITION_SPORTS = new Set<MatchItem['sport']>(['Futsal Anak']);

function buildMedalStandings(matches: MatchItem[]): RWStanding[] {
  const medalMap = new Map<string, RWStanding>();

  INITIAL_STANDINGS.forEach((item) => {
    medalMap.set(item.rw, {
      ...item,
      gold: 0,
      silver: 0,
      bronze: 0,
      points: 0,
    });
  });

  const ensureRw = (team: MatchItem['teamA']) => {
    if (!medalMap.has(team.rw)) {
      medalMap.set(team.rw, {
        rw: team.rw,
        rwName: team.name || RW_LOGOS[team.rw]?.name || 'Dusun II Wanajaya',
        logo: team.logo || RW_LOGOS[team.rw]?.logo,
        gold: 0,
        silver: 0,
        bronze: 0,
        points: 0,
      });
    }
    return medalMap.get(team.rw)!;
  };

  const awardMedal = (rwCode: string, medal: 'gold' | 'silver' | 'bronze', team?: MatchItem['teamA']) => {
    if (!rwCode) return;
    const target = ensureRw(team ?? { rw: rwCode });
    target[medal] += 1;
    target.points = target.gold * 5 + target.silver * 3 + target.bronze * 1;
  };

  // Only official sports count toward RW medal standings; exhibition sports (e.g. Futsal Anak) are excluded.
  const officialMatches = matches.filter((m) => !EXHIBITION_SPORTS.has(m.sport));

  officialMatches.forEach((m) => {
    if (m.status !== 'Selesai') return;
    if (m.winner === 'Seri') return;
    const { scoreA, scoreB } = getMatchSetScores(m);
    const resolvedWinner =
      m.winner ||
      (scoreA > scoreB ? m.teamA.rw : scoreB > scoreA ? m.teamB.rw : '');
    if (!resolvedWinner) return;

    if (m.round === 'Final') {
      const runnerUpTeam = resolvedWinner === m.teamA.rw ? m.teamB : m.teamA;
      const winnerTeam = resolvedWinner === m.teamA.rw ? m.teamA : m.teamB;
      awardMedal(resolvedWinner, 'gold', winnerTeam);
      awardMedal(runnerUpTeam.rw, 'silver', runnerUpTeam);
    } else if (m.round === 'Perebutan Juara 3') {
      const bronzeTeam = resolvedWinner === m.teamA.rw ? m.teamA : m.teamB;
      awardMedal(resolvedWinner, 'bronze', bronzeTeam);
    }
  });

  // Official round-robin sport without a final (Bola Voli Putri): award medals once all scheduled matches finish
  const voliPutriMatches = officialMatches.filter(
    (m) => m.sport === 'Bola Voli' && m.category === 'Putri'
  );
  const hasVoliPutriFinal = voliPutriMatches.some((m) => m.round === 'Final');
  if (
    !hasVoliPutriFinal &&
    voliPutriMatches.length > 0 &&
    voliPutriMatches.every((m) => m.status === 'Selesai')
  ) {
    const voliPutriRows = buildSportStandings(voliPutriMatches);
    if (voliPutriRows[0]) awardMedal(voliPutriRows[0].rw, 'gold');
    if (voliPutriRows[1]) awardMedal(voliPutriRows[1].rw, 'silver');
    if (voliPutriRows[2]) awardMedal(voliPutriRows[2].rw, 'bronze');
  }

  return Array.from(medalMap.values()).sort(
    (a, b) =>
      b.points - a.points ||
      b.gold - a.gold ||
      b.silver - a.silver ||
      b.bronze - a.bronze ||
      a.rw.localeCompare(b.rw)
  );
}

interface FutsalTopScorerRow {
  key: string;
  playerName: string;
  rw: string;
  logo?: string;
  goals: number;
  matchesCount: number;
}

function buildFutsalTopScorers(matches: MatchItem[]): FutsalTopScorerRow[] {
  const map = new Map<string, FutsalTopScorerRow & { matchIds: Set<string> }>();

  matches.forEach((m) => {
    if (!m.futsalGoalScorers || m.futsalGoalScorers.length === 0) return;
    m.futsalGoalScorers.forEach((scorer) => {
      const cleanName = scorer.playerName?.trim();
      const goals = Number(scorer.goals) || 0;
      if (!cleanName || goals <= 0) return;

      const team = scorer.team === 'B' ? m.teamB : m.teamA;
      const rw = team.rw || (scorer.team === 'B' ? 'Tim B' : 'Tim A');
      const logo = team.logo || RW_LOGOS[rw]?.logo;
      const normalizedKey = `${rw.toLowerCase()}::${cleanName.toLowerCase()}`;

      const existing = map.get(normalizedKey);
      if (existing) {
        existing.goals += goals;
        existing.matchIds.add(m.id);
        existing.matchesCount = existing.matchIds.size;
      } else {
        map.set(normalizedKey, {
          key: normalizedKey,
          playerName: cleanName,
          rw,
          logo,
          goals,
          matchesCount: 1,
          matchIds: new Set([m.id]),
        });
      }
    });
  });

  return Array.from(map.values())
    .map(({ matchIds: _matchIds, ...row }) => row)
    .sort(
      (a, b) =>
        b.goals - a.goals ||
        a.rw.localeCompare(b.rw) ||
        a.playerName.localeCompare(b.playerName)
    );
}

const TOP_SCORERS_PER_PAGE = 5;

function FutsalTopScorersCard({ scorers }: { scorers: FutsalTopScorerRow[] }) {
  const [currentPage, setCurrentPage] = useState(1);
  const totalGoals = scorers.reduce((sum, item) => sum + item.goals, 0);
  const totalPages = Math.max(1, Math.ceil(scorers.length / TOP_SCORERS_PER_PAGE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * TOP_SCORERS_PER_PAGE;
  const visibleScorers = scorers.slice(startIndex, startIndex + TOP_SCORERS_PER_PAGE);
  const endDisplay = Math.min(startIndex + TOP_SCORERS_PER_PAGE, scorers.length);

  return (
    <div className="pt-4 border-t border-white/10 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-emerald-400 shrink-0" />
          <h6 className="text-xs sm:text-sm font-bold text-white">
            Daftar Pencetak Gol (Top Skor)
          </h6>
        </div>
        {scorers.length > 0 && (
          <span className="text-[11px] text-emerald-300 font-semibold tabular-nums">
            {scorers.length} Pemain · {totalGoals} Gol
          </span>
        )}
      </div>

      {scorers.length === 0 ? (
        <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/10 text-xs text-slate-400">
          Belum ada pencetak gol tercatat. Daftar top skor akan otomatis muncul saat hasil pertandingan Futsal Anak diinput.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-white/10 overflow-hidden bg-white/[0.02]">
            <div className="grid grid-cols-[2rem_1fr_auto] sm:grid-cols-[2.5rem_1fr_auto] items-center gap-2 px-3 py-2 bg-white/5 border-b border-white/10 text-[11px] font-semibold uppercase text-slate-400">
              <span className="text-center">#</span>
              <span>Pemain &amp; Kontingen RW</span>
              <span className="text-right">Gol</span>
            </div>
            <div className="divide-y divide-white/5">
              {visibleScorers.map((scorer, idx) => {
                const rank = startIndex + idx + 1;
                return (
                  <div
                    key={scorer.key}
                    className={`grid grid-cols-[2rem_1fr_auto] sm:grid-cols-[2.5rem_1fr_auto] items-center gap-2 px-3 py-2.5 text-xs ${
                      rank === 1 ? 'bg-amber-500/[0.06]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-center tabular-nums">
                      {rank === 1 ? (
                        <span className="w-6 h-6 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 flex items-center justify-center font-extrabold text-[11px]">
                          1
                        </span>
                      ) : rank === 2 ? (
                        <span className="w-6 h-6 rounded-full bg-slate-400/20 text-slate-200 border border-slate-400/40 flex items-center justify-center font-extrabold text-[11px]">
                          2
                        </span>
                      ) : rank === 3 ? (
                        <span className="w-6 h-6 rounded-full bg-amber-700/20 text-amber-500 border border-amber-700/40 flex items-center justify-center font-extrabold text-[11px]">
                          3
                        </span>
                      ) : (
                        <span className="font-bold text-slate-400">{rank}</span>
                      )}
                    </div>

                    <div className="min-w-0 flex items-center gap-2.5">
                      {scorer.logo ? (
                        <div className="w-6 h-6 rounded bg-white p-0.5 border border-white/20 shrink-0 overflow-hidden">
                          <RwLogoImage
                            src={scorer.logo}
                            alt={`Logo ${scorer.rw}`}
                            size={24}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      ) : (
                        <div className="w-6 h-6 rounded bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                          <Shield className="w-3.5 h-3.5 text-emerald-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{scorer.playerName}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {scorer.rw}
                          {scorer.matchesCount > 1 ? ` · ${scorer.matchesCount} laga` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-right tabular-nums shrink-0">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 font-extrabold text-emerald-300 text-xs">
                        {scorer.goals} Gol
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <CompactPagination
            currentPage={safePage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            ariaLabel="Pagination daftar pencetak gol"
            prevAriaLabel="Daftar pencetak gol halaman sebelumnya"
            nextAriaLabel="Daftar pencetak gol halaman selanjutnya"
            info={
              <>
                <span className="font-semibold text-slate-200">
                  {startIndex + 1}–{endDisplay}
                </span>{' '}
                dari {scorers.length} pemain
              </>
            }
            className="pt-3"
          />
        </div>
      )}
    </div>
  );
}

function StandingsTable({
  rows,
  showDraw = false,
  accent = 'cyan',
}: {
  rows: SportStandingRow[];
  showDraw?: boolean;
  accent?: 'cyan' | 'emerald';
}) {
  const pointTextClass = accent === 'emerald' ? 'text-emerald-300' : 'text-cyan-300';
  return (
    <div className="space-y-1.5">
      <p className="sm:hidden text-[11px] text-slate-400 text-right">
        Geser tabel ke samping →
      </p>
      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full min-w-[440px] text-left text-xs text-slate-300">
          <thead className="bg-white/5 text-[11px] uppercase text-slate-400 border-b border-white/10">
            <tr>
              <th className="px-2 sm:px-2.5 py-2.5 text-center font-semibold w-8 sm:w-9">#</th>
              <th className="px-2 sm:px-3 py-2.5 font-semibold">Tim RW</th>
              <th className="px-1.5 sm:px-2 py-2.5 text-center font-semibold">P</th>
              <th className="px-1.5 sm:px-2 py-2.5 text-center font-semibold">W</th>
              {showDraw && <th className="px-1.5 sm:px-2 py-2.5 text-center font-semibold">D</th>}
              <th className="px-1.5 sm:px-2 py-2.5 text-center font-semibold">L</th>
              <th className="px-1.5 sm:px-2 py-2.5 text-center font-semibold">GA</th>
              <th className="px-1.5 sm:px-2 py-2.5 text-center font-semibold">GF</th>
              <th className="px-1.5 sm:px-2 py-2.5 text-center font-semibold">GD</th>
              <th className={`px-2 sm:px-3 py-2.5 text-right font-semibold ${pointTextClass}`}>Poin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 tabular-nums">
            {rows.map((row, idx) => (
              <tr key={row.rw} className="hover:bg-white/[0.03]">
                <td className="px-2 sm:px-2.5 py-2.5 text-center font-bold text-slate-400">
                  {idx + 1}
                </td>
                <td className="px-2 sm:px-3 py-2.5 font-semibold text-white whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    {row.logo && (
                      <div className="w-5 h-5 rounded bg-white p-0.5 border border-white/20 shrink-0 overflow-hidden">
                        <RwLogoImage
                          src={row.logo}
                          alt={`Logo ${row.rw}`}
                          size={20}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    )}
                    <span>{row.rw}</span>
                    <span className="text-slate-400 font-normal hidden sm:inline">· {row.name}</span>
                  </div>
                </td>
                <td className="px-1.5 sm:px-2 py-2.5 text-center">{row.played}</td>
                <td className="px-1.5 sm:px-2 py-2.5 text-center text-emerald-300 font-semibold">{row.won}</td>
                {showDraw && <td className="px-1.5 sm:px-2 py-2.5 text-center">{row.draw}</td>}
                <td className="px-1.5 sm:px-2 py-2.5 text-center">{row.lost}</td>
                <td className="px-1.5 sm:px-2 py-2.5 text-center text-slate-200">{row.ga}</td>
                <td className="px-1.5 sm:px-2 py-2.5 text-center text-slate-200">{row.gf}</td>
                <td
                  className={`px-1.5 sm:px-2 py-2.5 text-center font-semibold ${
                    row.gd > 0
                      ? 'text-emerald-300'
                      : row.gd < 0
                        ? 'text-rose-300'
                        : 'text-slate-400'
                  }`}
                >
                  {row.gd > 0 ? `+${row.gd}` : row.gd}
                </td>
                <td className={`px-2 sm:px-3 py-2.5 text-right font-bold ${pointTextClass}`}>
                  {row.points}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showDraw && (
        <p className="text-[11px] text-slate-400">
          Keterangan: P = Main · W = Menang (3 poin) · D = Seri (1 poin) · L = Kalah (0 poin) · GA = Gol Masuk · GF = Gol Kemasukan · GD = Selisih Gol
        </p>
      )}
    </div>
  );
}

function RwLogoImage({
  src,
  alt,
  size = 80,
  className = 'w-full h-full object-contain rounded-xl',
}: {
  src: string;
  alt: string;
  size?: number;
  className?: string;
}) {
  if (src.endsWith('.svg')) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        className={className}
      />
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      className={className}
      referrerPolicy="no-referrer"
    />
  );
}

export default function HubSection({
  activeTab: controlledTab,
  onTabChange,
  isAdmin,
  adminPanel,
  onAdminPanelChange,
  onRequestAdminLogin,
  onLogoutAdmin,
}: HubSectionProps) {
  const [internalTab, setInternalTab] = useState<HubTab>('jadwal');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: HubTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  const tabsScrollRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<Record<HubTab, HTMLButtonElement | null>>({
    jadwal: null,
    hasil: null,
    klasemen: null,
    bagan: null,
  });
  const isInitialTabMount = useRef(true);

  useEffect(() => {
    if (isInitialTabMount.current) {
      isInitialTabMount.current = false;
      return;
    }
    const container = tabsScrollRef.current;
    const btn = tabButtonRefs.current[activeTab];
    if (!container || !btn) return;
    if (container.scrollWidth <= container.clientWidth) return;
    const targetLeft =
      btn.offsetLeft - container.clientWidth / 2 + btn.offsetWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, [activeTab]);

  const [sportFilter, setSportFilter] = useState<string>('Semua');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | 'Putra' | 'Putri'>('Semua');
  const [rwFilter, setRwFilter] = useState<string>('Semua');
  const [klasemenFilter, setKlasemenFilter] = useState<string>('Semua');
  const [dateFilter, setDateFilter] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentDatePage, setCurrentDatePage] = useState<number>(1);
  const [bracketSport, setBracketSport] = useState<
    'Bola Voli Putra' | 'Bulu Tangkis Putra' | 'Bulu Tangkis Putri' | 'Tenis Meja'
  >('Bola Voli Putra');
  const [selectedMatchForResult, setSelectedMatchForResult] = useState<string | undefined>(undefined);
  const [selectedMatchForEdit, setSelectedMatchForEdit] = useState<string | undefined>(undefined);
  const [successMessage, setSuccessMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  const isFormOpen = isAdmin && adminPanel === 'jadwal';
  const isEditFormOpen = isAdmin && adminPanel === 'edit-jadwal';
  const isResultFormOpen = isAdmin && adminPanel === 'hasil';

  const {
    customMatches,
    defaultMatchOverrides,
    resultOverrides,
    saveCustomMatch,
    updateMatchSchedule,
    removeCustomMatch,
    saveMatchResult,
    removeMatchResult,
  } = useAdminData();

  const allMatches = useMemo<MatchItem[]>(() => {
    const mergedDefaults = MATCHES_SCHEDULE.map(
      (match) => defaultMatchOverrides[match.id] ?? match
    );
    return [...mergedDefaults, ...customMatches]
      .map((match) => {
        const override = resultOverrides[match.id];
        const teamAInfo = RW_LOGOS[match.teamA.rw];
        const teamBInfo = RW_LOGOS[match.teamB.rw];
        const baseTeamA = {
          ...match.teamA,
          name: teamAInfo?.name || match.teamA.name,
          logo: teamAInfo?.logo || match.teamA.logo,
        };
        const baseTeamB = {
          ...match.teamB,
          name: teamBInfo?.name || match.teamB.name,
          logo: teamBInfo?.logo || match.teamB.logo,
        };
        const normalizedDate = formatDateDDMMYYYY(match.date);
        if (!override) {
          return {
            ...match,
            date: normalizedDate,
            teamA: baseTeamA,
            teamB: baseTeamB,
          };
        }
        const mergedBadmintonDoubles =
          match.sport === 'Bulu Tangkis'
            ? (() => {
                if (!override.badmintonDoubles) return match.badmintonDoubles;
                if (!match.badmintonDoubles) return override.badmintonDoubles;
                const maxLen = Math.max(
                  match.badmintonDoubles.length,
                  override.badmintonDoubles.length
                );
                return Array.from({ length: maxLen }, (_, idx) => {
                  const sched = match.badmintonDoubles?.[idx];
                  const ovr = override.badmintonDoubles?.[idx];
                  if (!ovr) return sched!;
                  if (!sched) return ovr;
                  return {
                    ...ovr,
                    partai: sched.partai ?? ovr.partai,
                    label: sched.label || ovr.label,
                    pairA: ovr.pairA || sched.pairA,
                    pairB: ovr.pairB || sched.pairB,
                    scoreA: ovr.scoreA,
                    scoreB: ovr.scoreB,
                  };
                });
              })()
            : undefined;
        const validWinner =
          override.winner === baseTeamA.rw ||
          override.winner === baseTeamB.rw ||
          override.winner === 'Seri'
            ? override.winner
            : undefined;
        return {
          ...match,
          date: normalizedDate,
          status: override.status,
          winner: validWinner,
          teamA: { ...baseTeamA, score: override.scoreA },
          teamB: { ...baseTeamB, score: override.scoreB },
          sets: match.sport === 'Bola Voli' ? override.sets ?? match.sets : undefined,
          badmintonDoubles: mergedBadmintonDoubles,
          tableTennisMatches:
            match.sport === 'Tenis Meja'
              ? override.tableTennisMatches ?? match.tableTennisMatches
              : undefined,
          futsalGoalScorers:
            match.sport === 'Futsal Anak'
              ? override.futsalGoalScorers ?? match.futsalGoalScorers
              : undefined,
        };
      })
      .sort(compareMatchesByDateTime);
  }, [customMatches, defaultMatchOverrides, resultOverrides]);

  const standings = useMemo<RWStanding[]>(
    () => buildMedalStandings(allMatches),
    [allMatches]
  );

  const focusMatchOnPage = (targetDate: string, nextMatchesList: MatchItem[]) => {
    const normalizedTargetDate = formatDateDDMMYYYY(targetDate);
    const nextDates = Array.from(
      new Set(nextMatchesList.map((m) => formatDateDDMMYYYY(m.date)))
    ).sort(compareIndonesianDates);
    const targetPage = Math.max(1, nextDates.indexOf(normalizedTargetDate) + 1);
    setSportFilter('Semua');
    setCategoryFilter('Semua');
    setRwFilter('Semua');
    setDateFilter('Semua');
    setSearchQuery('');
    setCurrentDatePage(targetPage);
  };

  const handleAddMatch = async (newMatch: MatchItem) => {
    if (!isAdmin) {
      onRequestAdminLogin('jadwal');
      return;
    }
    setErrorMessage('');
    setSuccessMessage('');
    const result = await saveCustomMatch(newMatch);
    if (!result.syncedToCloud) {
      setErrorMessage(
        result.errorMessage
          ? `Gagal menyimpan jadwal: ${result.errorMessage}`
          : 'Gagal menyimpan jadwal ke database.'
      );
      return;
    }
    focusMatchOnPage(newMatch.date, [...allMatches, newMatch]);
    setActiveTab('jadwal');
    onAdminPanelChange('none');
    setSuccessMessage(
      `Jadwal ${newMatch.sport} (${newMatch.teamA.rw} vs ${newMatch.teamB.rw}) pada ${newMatch.date} pukul ${newMatch.time} berhasil disimpan.`
    );
  };

  const handleUpdateMatch = async (updatedMatch: MatchItem) => {
    if (!isAdmin) {
      onRequestAdminLogin('edit-jadwal');
      return;
    }
    setErrorMessage('');
    setSuccessMessage('');
    const result = await updateMatchSchedule(updatedMatch);
    if (!result.syncedToCloud) {
      setErrorMessage(
        result.errorMessage
          ? `Gagal memperbarui jadwal: ${result.errorMessage}`
          : 'Gagal memperbarui jadwal ke database.'
      );
      return;
    }
    const nextList = allMatches.map((m) => (m.id === updatedMatch.id ? updatedMatch : m));
    focusMatchOnPage(updatedMatch.date, nextList);
    onAdminPanelChange('none');
    setSelectedMatchForEdit(undefined);
    setSuccessMessage(
      `Jadwal ${updatedMatch.sport} (${updatedMatch.teamA.rw} vs ${updatedMatch.teamB.rw}) berhasil diperbarui ke ${updatedMatch.date} pukul ${updatedMatch.time}.`
    );
  };

  const handleDeleteCustomMatch = async (match: MatchItem) => {
    if (!isAdmin) {
      onRequestAdminLogin('jadwal');
      return;
    }
    setErrorMessage('');
    setSuccessMessage('');
    const res = await removeCustomMatch(match);
    if (res.syncedToCloud) {
      setSuccessMessage(
        `Jadwal ${match.sport} (${match.teamA.rw} vs ${match.teamB.rw}) berhasil dihapus.`
      );
    } else {
      setErrorMessage(
        res.errorMessage
          ? `Gagal menghapus jadwal: ${res.errorMessage}`
          : 'Gagal menghapus jadwal dari database.'
      );
    }
  };

  const handleSaveResult = async (matchId: string, result: MatchResultPayload) => {
    if (!isAdmin) {
      onRequestAdminLogin('hasil');
      return;
    }
    const targetMatch = allMatches.find((m) => m.id === matchId);
    if (!targetMatch) return;
    setErrorMessage('');
    setSuccessMessage('');
    const writeRes = await saveMatchResult(targetMatch, result);
    if (!writeRes.syncedToCloud) {
      setErrorMessage(
        writeRes.errorMessage
          ? `Gagal menyimpan hasil: ${writeRes.errorMessage}`
          : 'Gagal menyimpan hasil pertandingan ke database.'
      );
      return;
    }
    focusMatchOnPage(targetMatch.date, allMatches);
    setActiveTab('hasil');
    onAdminPanelChange('none');
    setSelectedMatchForResult(undefined);
    setSuccessMessage(
      `Hasil ${targetMatch.sport} (${targetMatch.teamA.rw} ${result.scoreA} - ${result.scoreB} ${targetMatch.teamB.rw}) berhasil disimpan.`
    );
  };

  const handleResetResult = async (matchId: string) => {
    if (!isAdmin) {
      onRequestAdminLogin('hasil');
      return;
    }
    const targetMatch = allMatches.find((m) => m.id === matchId);
    if (!targetMatch) return;
    setErrorMessage('');
    setSuccessMessage('');
    const writeRes = await removeMatchResult(targetMatch);
    if (!writeRes.syncedToCloud) {
      setErrorMessage(
        writeRes.errorMessage
          ? `Gagal mereset skor: ${writeRes.errorMessage}`
          : 'Gagal mereset skor di database.'
      );
      return;
    }
    focusMatchOnPage(targetMatch.date, allMatches);
    onAdminPanelChange('none');
    setSelectedMatchForResult(undefined);
    setSuccessMessage('Skor pertandingan dikembalikan ke kondisi awal.');
  };

  const openResultFormForMatch = (matchId?: string) => {
    if (!isAdmin) {
      onRequestAdminLogin('hasil');
      return;
    }
    setSelectedMatchForResult(matchId);
    onAdminPanelChange('hasil');
    setActiveTab('hasil');
    const el = document.getElementById('hub-content-view');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const openEditScheduleForMatch = (matchId?: string) => {
    if (!isAdmin) {
      onRequestAdminLogin('edit-jadwal');
      return;
    }
    setSelectedMatchForEdit(matchId);
    onAdminPanelChange('edit-jadwal');
    if (activeTab !== 'jadwal' && activeTab !== 'hasil') {
      setActiveTab('jadwal');
    }
    const el = document.getElementById('hub-content-view');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const uniqueRws = Array.from(
    new Set([
      ...Object.keys(RW_LOGOS),
      ...allMatches.flatMap((m) => [m.teamA.rw, m.teamB.rw]),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const matchesCategoryFilter = (match: MatchItem, cat: 'Semua' | 'Putra' | 'Putri') => {
    if (cat === 'Semua') return true;
    const lower = match.category.toLowerCase();
    if (cat === 'Putra') return lower.includes('putra');
    return lower.includes('putri');
  };

  const uniqueDates = Array.from(
    new Set(
      allMatches
        .filter(
          (m) =>
            (sportFilter === 'Semua' || m.sport === sportFilter) &&
            matchesCategoryFilter(m, categoryFilter) &&
            (rwFilter === 'Semua' || m.teamA.rw === rwFilter || m.teamB.rw === rwFilter)
        )
        .map((m) => m.date)
    )
  ).sort(compareIndonesianDates);

  const effectiveDateFilter =
    dateFilter === 'Semua' || uniqueDates.includes(dateFilter) ? dateFilter : 'Semua';

  const filteredMatches = allMatches.filter((match) => {
    const matchesSport = sportFilter === 'Semua' || match.sport === sportFilter;
    const matchesCategory = matchesCategoryFilter(match, categoryFilter);
    const matchesRw =
      rwFilter === 'Semua' || match.teamA.rw === rwFilter || match.teamB.rw === rwFilter;
    const matchesDate = effectiveDateFilter === 'Semua' || match.date === effectiveDateFilter;
    const query = searchQuery.toLowerCase();
    const matchesSearch = 
      match.teamA.rw.toLowerCase().includes(query) ||
      match.teamB.rw.toLowerCase().includes(query) ||
      (match.teamA.name?.toLowerCase().includes(query) ?? false) ||
      (match.teamB.name?.toLowerCase().includes(query) ?? false) ||
      match.round.toLowerCase().includes(query) ||
      match.sport.toLowerCase().includes(query) ||
      match.category.toLowerCase().includes(query) ||
      match.venue.toLowerCase().includes(query);
    return matchesSport && matchesCategory && matchesRw && matchesDate && matchesSearch;
  });

  const dateGroups = useMemo(() => {
    const map = new Map<string, MatchItem[]>();
    filteredMatches.forEach((match) => {
      const list = map.get(match.date);
      if (list) {
        list.push(match);
      } else {
        map.set(match.date, [match]);
      }
    });
    return Array.from(map.entries())
      .sort(([dateA], [dateB]) => compareIndonesianDates(dateA, dateB))
      .map(
        ([dateLabel, items]) =>
          [
            dateLabel,
            [...items].sort(
              (a, b) => parseMatchTimeMinutes(a.time) - parseMatchTimeMinutes(b.time)
            ),
          ] as [string, MatchItem[]]
      );
  }, [filteredMatches]);

  // When filtering by Cabor or RW (via dropdown or search), show all matching matches without date pagination
  const showAllWithoutDatePagination =
    sportFilter !== 'Semua' ||
    rwFilter !== 'Semua' ||
    searchQuery.trim().length > 0;

  const totalDatePages = dateGroups.length;
  const safeDatePage =
    totalDatePages > 0 ? Math.min(Math.max(1, currentDatePage), totalDatePages) : 1;
  const activeDateGroup = totalDatePages > 0 ? dateGroups[safeDatePage - 1] : null;

  const groupedMatches: Record<string, MatchItem[]> = showAllWithoutDatePagination
    ? Object.fromEntries(dateGroups)
    : activeDateGroup
      ? { [activeDateGroup[0]]: activeDateGroup[1] }
      : {};

  const handlePageChange = (page: number) => {
    const next = Math.min(Math.max(1, page), Math.max(1, totalDatePages));
    setCurrentDatePage(next);
    const el = document.getElementById('hub-content-view');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section id="jadwal" className="py-8 md:py-12 relative">
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8">
        
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-7 sm:mb-10">
          <span className="text-xs font-bold tracking-widest text-cyan-400 uppercase">
            Pusat Informasi Turnamen
          </span>
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white mt-2 tracking-tight">
            Jadwal, Hasil, & Peraturan
          </h2>
          <div className="w-16 h-1 bg-gradient-to-r from-cyan-400 to-emerald-400 mx-auto mt-3.5 sm:mt-4 rounded-full" />
          <p className="mt-3.5 sm:mt-4 text-sm sm:text-base text-slate-300">
            Akses cepat jadwal pertandingan, papan skor hasil laga, klasemen medali RW, dan buku pedoman peraturan teknis.
          </p>
        </div>

        {/* Interactive Hub Content Area with Tabs */}
        <div id="hub-content-view" className="glass-card rounded-3xl border border-white/15 p-3.5 sm:p-6 md:p-8">
          
          {/* Segmented Control Filter Tabs */}
          <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3.5 sm:gap-4 border-b border-white/10 pb-4 sm:pb-6 mb-5 sm:mb-8">
            <div className="w-full xl:w-auto space-y-1.5">
              <div
                ref={tabsScrollRef}
                role="tablist"
                aria-label="Navigasi informasi turnamen"
                className="flex items-center gap-1.5 p-1.5 rounded-2xl glass-subcard w-full xl:w-auto overflow-x-auto flex-nowrap snap-x snap-mandatory touch-pan-x [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
              >
                <button
                  ref={(el) => {
                    tabButtonRefs.current.jadwal = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'jadwal'}
                  onClick={() => setActiveTab('jadwal')}
                  className={`min-h-[44px] px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 snap-start cursor-pointer ${
                    activeTab === 'jadwal'
                      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-md font-bold'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  Jadwal Pertandingan
                </button>
                <button
                  ref={(el) => {
                    tabButtonRefs.current.hasil = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'hasil'}
                  onClick={() => setActiveTab('hasil')}
                  className={`min-h-[44px] px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 snap-start cursor-pointer ${
                    activeTab === 'hasil'
                      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-md font-bold'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  Hasil Pertandingan
                </button>
                <button
                  ref={(el) => {
                    tabButtonRefs.current.klasemen = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'klasemen'}
                  onClick={() => setActiveTab('klasemen')}
                  className={`min-h-[44px] px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 snap-start cursor-pointer ${
                    activeTab === 'klasemen'
                      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-md font-bold'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  Klasemen
                </button>
                <button
                  ref={(el) => {
                    tabButtonRefs.current.bagan = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'bagan'}
                  onClick={() => setActiveTab('bagan')}
                  className={`min-h-[44px] px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 snap-start cursor-pointer ${
                    activeTab === 'bagan'
                      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-md font-bold'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  Bagan Turnamen
                </button>
              </div>
              <p className="sm:hidden text-[11px] text-slate-400 text-right pr-1">
                Geser ke kanan untuk menu lainnya →
              </p>
            </div>

            {/* Search Input & Admin-only Input Jadwal / Input Hasil Buttons */}
            {(activeTab === 'jadwal' || activeTab === 'hasil') && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full xl:w-auto">
                <div className={`relative w-full ${isAdmin ? 'sm:w-52' : 'sm:w-64'}`}>
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari RW, cabang, atau grup..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentDatePage(1);
                    }}
                    className="w-full min-h-[44px] pl-10 pr-4 py-2 text-xs sm:text-sm rounded-xl glass-input text-slate-100 placeholder-slate-400 transition-all"
                  />
                </div>
                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (activeTab !== 'jadwal') setActiveTab('jadwal');
                        onAdminPanelChange(isFormOpen ? 'none' : 'jadwal');
                      }}
                      className={`flex-1 sm:flex-none min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        isFormOpen
                          ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                          : activeTab === 'jadwal'
                            ? 'bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 text-slate-950 shadow-md hover:shadow-[0_0_20px_rgba(34,211,238,0.35)] active:scale-95'
                            : 'bg-white/10 hover:bg-white/15 text-slate-100 border border-white/15'
                      }`}
                    >
                      <PlusCircle className="w-4 h-4" />
                      <span>{isFormOpen ? 'Tutup Form' : 'Input Jadwal'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeTab !== 'jadwal' && activeTab !== 'hasil') setActiveTab('jadwal');
                        const firstMatchForFilter =
                          filteredMatches[0]?.id ||
                          (sportFilter !== 'Semua'
                            ? allMatches.find((m) => m.sport === sportFilter)?.id
                            : allMatches[0]?.id);
                        setSelectedMatchForEdit(firstMatchForFilter);
                        onAdminPanelChange(isEditFormOpen ? 'none' : 'edit-jadwal');
                      }}
                      className={`flex-1 sm:flex-none min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        isEditFormOpen
                          ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                          : 'bg-white/10 hover:bg-white/15 text-slate-100 border border-white/15'
                      }`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{isEditFormOpen ? 'Tutup Edit' : 'Edit Jadwal'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeTab !== 'hasil') setActiveTab('hasil');
                        const firstMatchForFilter =
                          sportFilter !== 'Semua'
                            ? allMatches.find((m) => m.sport === sportFilter)?.id
                            : undefined;
                        setSelectedMatchForResult(firstMatchForFilter);
                        onAdminPanelChange(isResultFormOpen ? 'none' : 'hasil');
                      }}
                      className={`flex-1 sm:flex-none min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        isResultFormOpen
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                          : activeTab === 'hasil'
                            ? 'bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 text-slate-950 shadow-md hover:shadow-[0_0_20px_rgba(52,211,153,0.35)] active:scale-95'
                            : 'bg-white/10 hover:bg-white/15 text-slate-100 border border-white/15'
                      }`}
                    >
                      <ClipboardEdit className="w-4 h-4" />
                      <span>{isResultFormOpen ? 'Tutup Form' : 'Input Hasil'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onLogoutAdmin}
                      title="Keluar dari akun admin"
                      className="min-h-[44px] px-3 py-2.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/15 hover:border-rose-400/35 text-xs font-semibold text-slate-300 hover:text-rose-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Logout</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* TAB 1 & TAB 2: JADWAL PERTANDINGAN / HASIL PERTANDINGAN */}
          {(activeTab === 'jadwal' || activeTab === 'hasil') && (
            <div>
              {/* Error Feedback Banner */}
              {errorMessage && (
                <div
                  role="alert"
                  className="mb-6 p-4 rounded-2xl bg-rose-500/15 border border-rose-400/35 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
                    <p className="text-xs sm:text-sm font-medium text-rose-100">
                      {errorMessage}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setErrorMessage('')}
                    aria-label="Tutup pesan error"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-white/10 text-rose-200 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Success Feedback Banner */}
              {successMessage && (
                <div className="mb-6 p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <p className="text-xs sm:text-sm font-medium text-emerald-100">
                      {successMessage}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSuccessMessage('')}
                    aria-label="Tutup notifikasi"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-white/10 text-emerald-200 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Collapsible Match Schedule Input Form (Admin Only) */}
              <AnimatePresence initial={false}>
                {isFormOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <MatchScheduleForm
                      mode="create"
                      onAddMatch={handleAddMatch}
                      onClose={() => onAdminPanelChange('none')}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Collapsible Edit Match Schedule Form (Admin Only) */}
              <AnimatePresence initial={false}>
                {isEditFormOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <MatchScheduleForm
                      key={selectedMatchForEdit || 'edit-default'}
                      mode="edit"
                      matches={allMatches}
                      initialMatchId={selectedMatchForEdit}
                      onUpdateMatch={handleUpdateMatch}
                      onClose={() => {
                        onAdminPanelChange('none');
                        setSelectedMatchForEdit(undefined);
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Collapsible Match Result Input Form (Admin Only) */}
              <AnimatePresence initial={false}>
                {isResultFormOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <MatchResultForm
                      key={selectedMatchForResult || 'default'}
                      matches={allMatches}
                      initialMatchId={selectedMatchForResult}
                      onSaveResult={handleSaveResult}
                      onResetResult={handleResetResult}
                      hasOverride={(id) => Boolean(resultOverrides[id])}
                      onClose={() => {
                        onAdminPanelChange('none');
                        setSelectedMatchForResult(undefined);
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Filters Row: Cabor, Kategori Putra/Putri, RW & Tanggal Dropdowns (2x2 compact grid on mobile) */}
              <div className="glass-grid glass-grid-2-4 mb-5 sm:mb-8">
                {/* Cabor Dropdown Filter */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sport-filter-select" className="text-xs text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
                    <Filter className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Cabor:</span>
                  </label>
                  <div className="relative">
                    <select
                      id="sport-filter-select"
                      value={sportFilter}
                      onChange={(e) => {
                        setSportFilter(e.target.value);
                        setCurrentDatePage(1);
                      }}
                      className="w-full min-h-[44px] appearance-none pl-4 pr-10 py-2 text-xs sm:text-sm font-medium rounded-xl glass-input text-slate-100 focus:ring-2 focus:ring-cyan-400 cursor-pointer"
                    >
                      <option value="Semua" className="bg-[#0a0f24] text-white">
                        Semua Cabor
                      </option>
                      {['Bola Voli', 'Bulu Tangkis', 'Tenis Meja', 'Futsal Anak'].map((sport) => (
                        <option key={sport} value={sport} className="bg-[#0a0f24] text-white">
                          {sport}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Kategori Putra / Putri Dropdown Filter */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="category-filter-select" className="text-xs text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
                    <Users className="w-3.5 h-3.5 text-sky-400" />
                    <span>Kategori:</span>
                  </label>
                  <div className="relative">
                    <select
                      id="category-filter-select"
                      value={categoryFilter}
                      onChange={(e) => {
                        setCategoryFilter(e.target.value as 'Semua' | 'Putra' | 'Putri');
                        setCurrentDatePage(1);
                      }}
                      className="w-full min-h-[44px] appearance-none pl-4 pr-10 py-2 text-xs sm:text-sm font-medium rounded-xl glass-input text-slate-100 focus:ring-2 focus:ring-cyan-400 cursor-pointer"
                    >
                      <option value="Semua" className="bg-[#0a0f24] text-white">
                        Semua Kategori
                      </option>
                      <option value="Putra" className="bg-[#0a0f24] text-white">
                        Putra
                      </option>
                      <option value="Putri" className="bg-[#0a0f24] text-white">
                        Putri
                      </option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* RW Dropdown Filter */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rw-filter-select" className="text-xs text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
                    <Shield className="w-3.5 h-3.5 text-cyan-400" />
                    <span>RW:</span>
                  </label>
                  <div className="relative">
                    <select
                      id="rw-filter-select"
                      value={rwFilter}
                      onChange={(e) => {
                        setRwFilter(e.target.value);
                        setCurrentDatePage(1);
                      }}
                      className="w-full min-h-[44px] appearance-none pl-4 pr-10 py-2 text-xs sm:text-sm font-medium rounded-xl glass-input text-slate-100 focus:ring-2 focus:ring-cyan-400 cursor-pointer"
                    >
                      <option value="Semua" className="bg-[#0a0f24] text-white">
                        Semua RW
                      </option>
                      {uniqueRws.map((rwItem) => (
                        <option key={rwItem} value={rwItem} className="bg-[#0a0f24] text-white">
                          {rwItem}
                          {RW_LOGOS[rwItem]?.name ? ` · ${RW_LOGOS[rwItem].name}` : ''}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Date Dropdown Filter */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="date-filter-select" className="text-xs text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
                    <CalendarDays className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Tanggal:</span>
                  </label>
                  <div className="relative">
                    <select
                      id="date-filter-select"
                      value={effectiveDateFilter}
                      onChange={(e) => {
                        setDateFilter(e.target.value);
                        setCurrentDatePage(1);
                      }}
                      className="w-full min-h-[44px] appearance-none pl-4 pr-10 py-2 text-xs sm:text-sm font-medium rounded-xl glass-input text-slate-100 focus:ring-2 focus:ring-cyan-400 cursor-pointer"
                    >
                      <option value="Semua" className="bg-[#0a0f24] text-white">
                        Semua Tanggal
                      </option>
                      {uniqueDates.map((d) => (
                        <option key={d} value={d} className="bg-[#0a0f24] text-white">
                          {d}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Notice Banner when viewing Hasil Pertandingan */}
              {activeTab === 'hasil' && (
                <div className="mb-6 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Award className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-white">
                        Papan Skor & Hasil Pertandingan Resmi
                      </p>
                      <p className="text-xs text-slate-300">
                        Skor akhir dan pemenang diperbarui langsung setelah pertandingan di SOR RW 017 selesai.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setActiveTab('klasemen')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    Lihat Klasemen
                  </button>
                </div>
              )}

              {/* Grouped Matches List */}
              {Object.keys(groupedMatches).length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">
                  Tidak ada jadwal pertandingan yang cocok dengan filter tersebut.
                </div>
              ) : (
                <div className="space-y-8">
                  {Object.entries(groupedMatches).map(([dateHeading, matches]) => (
                    <div key={dateHeading}>
                      <div className="flex items-center gap-3 mb-4 pb-2 border-b border-white/10">
                        <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
                          <CalendarDays className="w-4 h-4" />
                        </div>
                        <h3 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                          {dateHeading}
                        </h3>
                        <span className="text-xs text-slate-400 ml-auto">
                          {matches.length} Pertandingan
                        </span>
                      </div>

                      <div className="glass-grid glass-grid-2">
                        {matches.map((match) => (
                          <div
                            key={match.id}
                            className="p-3.5 sm:p-6 rounded-2xl glass-subcard hover:bg-white/[0.1] hover:border-white/30 transition-all duration-200 flex flex-col justify-between"
                          >
                            <div className="flex items-center justify-between text-xs mb-3 sm:mb-4 pb-2.5 sm:pb-3 border-b border-white/10 gap-2">
                              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0">
                                <span className="font-bold text-cyan-300">{match.sport}</span>
                                <span className="text-slate-500">·</span>
                                <span
                                  className={`font-semibold ${
                                    match.category.toLowerCase().includes('putri')
                                      ? 'text-fuchsia-300'
                                      : match.category.toLowerCase().includes('putra')
                                        ? 'text-sky-300'
                                        : 'text-slate-200'
                                  }`}
                                >
                                  {match.category}
                                </span>
                                <span className="text-slate-500">·</span>
                                <span className="text-amber-300 font-bold">{match.round}</span>
                              </div>
                              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 ${
                                    match.status === 'Selesai'
                                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                      : 'bg-cyan-500/15 text-cyan-200 border-cyan-400/30'
                                  }`}
                                >
                                  {activeTab === 'hasil' && match.status === 'Segera' ? 'Belum Dimulai' : match.status}
                                </span>
                                {isAdmin && match.isCustom && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCustomMatch(match)}
                                    aria-label={`Hapus jadwal ${match.teamA.rw} vs ${match.teamB.rw}`}
                                    title="Hapus jadwal tambahan"
                                    className="min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] flex items-center justify-center rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Teams with RW Logos and Score / VS */}
                            <div className="flex items-stretch justify-between gap-2 sm:gap-4 my-1 sm:my-2">
                              {/* Team A */}
                              <div className={`flex-1 min-w-0 text-center p-2.5 sm:p-4 rounded-2xl bg-white/[0.04] border flex flex-col items-center justify-center ${match.winner === match.teamA.rw ? 'border-amber-400/40 bg-amber-500/10' : 'border-white/10'}`}>
                                {match.teamA.logo ? (
                                  <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl overflow-hidden bg-white p-1 border-2 border-white/25 shadow-lg mb-2 sm:mb-3 flex items-center justify-center">
                                    <RwLogoImage
                                      src={match.teamA.logo}
                                      alt={`Logo ${match.teamA.rw}`}
                                      size={80}
                                    />
                                  </div>
                                ) : (
                                  <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl bg-white/5 border border-white/15 mb-2 sm:mb-3 flex items-center justify-center">
                                    <Shield className="w-6 h-6 sm:w-8 sm:h-8 text-cyan-400" />
                                  </div>
                                )}
                                <p className="text-sm sm:text-xl font-black text-white tracking-tight truncate w-full">{match.teamA.rw}</p>
                                <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-1 w-full">
                                  {match.teamA.name || 'Dusun II Wanajaya'}
                                </p>
                              </div>

                              {/* Center VS / Scoreboard */}
                              <div className="px-0.5 sm:px-2 flex flex-col items-center justify-center shrink-0">
                                {match.status === 'Selesai' || match.status === 'Sedang Berlangsung' ? (
                                  <div className="text-center">
                                    <div className="text-lg sm:text-2xl font-black text-white tabular-nums tracking-wider">
                                      <span className={match.winner === match.teamA.rw ? 'text-amber-400' : ''}>
                                        {match.teamA.score ?? 0}
                                      </span>
                                      <span className="mx-1 sm:mx-1.5 text-slate-500">-</span>
                                      <span className={match.winner === match.teamB.rw ? 'text-amber-400' : ''}>
                                        {match.teamB.score ?? 0}
                                      </span>
                                    </div>
                                    {match.status === 'Sedang Berlangsung' && (
                                      <span className="text-[10px] text-cyan-300 block mt-0.5">Berlangsung</span>
                                    )}
                                  </div>
                                ) : activeTab === 'hasil' ? (
                                  <div className="text-center">
                                    <div className="text-base sm:text-xl font-black text-slate-300 tabular-nums tracking-wider">
                                      0 <span className="text-slate-500">-</span> 0
                                    </div>
                                    <span className="text-[10px] text-slate-400 block mt-0.5">Sementara</span>
                                  </div>
                                ) : (
                                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-400/30 flex items-center justify-center text-xs sm:text-sm font-black text-cyan-300 tracking-wider uppercase shadow-inner">
                                    VS
                                  </div>
                                )}
                              </div>

                              {/* Team B */}
                              <div className={`flex-1 min-w-0 text-center p-2.5 sm:p-4 rounded-2xl bg-white/[0.04] border flex flex-col items-center justify-center ${match.winner === match.teamB.rw ? 'border-amber-400/40 bg-amber-500/10' : 'border-white/10'}`}>
                                {match.teamB.logo ? (
                                  <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl overflow-hidden bg-white p-1 border-2 border-white/25 shadow-lg mb-2 sm:mb-3 flex items-center justify-center">
                                    <RwLogoImage
                                      src={match.teamB.logo}
                                      alt={`Logo ${match.teamB.rw}`}
                                      size={80}
                                    />
                                  </div>
                                ) : (
                                  <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl bg-white/5 border border-white/15 mb-2 sm:mb-3 flex items-center justify-center">
                                    <Shield className="w-6 h-6 sm:w-8 sm:h-8 text-emerald-400" />
                                  </div>
                                )}
                                <p className="text-sm sm:text-xl font-black text-white tracking-tight truncate w-full">{match.teamB.rw}</p>
                                <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-1 w-full">
                                  {match.teamB.name || 'Dusun II Wanajaya'}
                                </p>
                              </div>
                            </div>

                            {/* Set 1, Set 2, Set 3 Breakdown for Bola Voli in Hasil Pertandingan */}
                            {activeTab === 'hasil' && match.sets && match.sets.length > 0 && (
                              <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 mt-3 pt-3 border-t border-white/10">
                                {match.sets.map((s) => (
                                  <div
                                    key={s.set}
                                    className="rounded-xl bg-white/[0.04] border border-white/10 py-2 px-1.5 sm:px-3 text-center"
                                  >
                                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                                      Set {s.set}
                                    </span>
                                    <span className="block text-sm font-black text-white tabular-nums mt-0.5">
                                      {s.scoreA} - {s.scoreB}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Ganda 1, Ganda 2, Ganda 3 Breakdown for Bulu Tangkis */}
                            {match.sport === 'Bulu Tangkis' &&
                              match.badmintonDoubles &&
                              match.badmintonDoubles.length > 0 &&
                              (activeTab === 'hasil' ||
                                match.badmintonDoubles.some(
                                  (d) => Boolean(d.pairA?.trim() || d.pairB?.trim())
                                )) && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3 pt-3 border-t border-white/10">
                                  {match.badmintonDoubles.map((d) => (
                                    <div
                                      key={d.partai}
                                      className="rounded-xl bg-white/[0.04] border border-white/10 py-2 px-3 text-center"
                                    >
                                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                                        {d.label}
                                      </span>
                                      {activeTab === 'hasil' && (
                                        <span className="block text-sm font-black text-white tabular-nums mt-0.5">
                                          {d.scoreA} - {d.scoreB}
                                        </span>
                                      )}
                                      {(d.pairA?.trim() || d.pairB?.trim()) && (
                                        <span className="block text-[10px] text-slate-300 mt-1 truncate">
                                          {d.pairA?.trim() || match.teamA.rw} vs{' '}
                                          {d.pairB?.trim() || match.teamB.rw}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                            {/* Ganda 1, Tunggal 1, Ganda 2, Tunggal 2, Ganda 3 Breakdown for Tenis Meja */}
                            {match.sport === 'Tenis Meja' &&
                              match.tableTennisMatches &&
                              match.tableTennisMatches.length > 0 &&
                              activeTab === 'hasil' && (
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-3 pt-3 border-t border-white/10">
                                  {match.tableTennisMatches.map((p) => (
                                    <div
                                      key={p.partai}
                                      className="last:col-span-2 sm:last:col-span-1 rounded-xl bg-white/[0.04] border border-white/10 py-2 px-2.5 text-center"
                                    >
                                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                                        {p.label}
                                      </span>
                                      <span className="block text-sm font-black text-white tabular-nums mt-0.5">
                                        {p.scoreA} - {p.scoreB}
                                      </span>
                                      {(p.playerA?.trim() || p.playerB?.trim()) && (
                                        <span className="block text-[10px] text-slate-300 mt-1 truncate">
                                          {p.playerA?.trim() || match.teamA.rw} vs{' '}
                                          {p.playerB?.trim() || match.teamB.rw}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                            {/* Goal Scorers List for Futsal Anak */}
                            {match.sport === 'Futsal Anak' &&
                              match.futsalGoalScorers &&
                              match.futsalGoalScorers.length > 0 &&
                              activeTab === 'hasil' && (
                                <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
                                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                                    Pencetak Gol
                                  </span>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                                    <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
                                      <p className="font-bold text-white mb-1">{match.teamA.rw}</p>
                                      {match.futsalGoalScorers.filter((g) => g.team === 'A').length === 0 ? (
                                        <p className="text-slate-500">Belum ada gol</p>
                                      ) : (
                                        <ul className="space-y-0.5 text-slate-300">
                                          {match.futsalGoalScorers
                                            .filter((g) => g.team === 'A')
                                            .map((g) => (
                                              <li key={g.id}>
                                                {g.playerName} ({g.goals} gol{g.minute ? ` · ${g.minute}` : ''})
                                              </li>
                                            ))}
                                        </ul>
                                      )}
                                    </div>
                                    <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
                                      <p className="font-bold text-white mb-1">{match.teamB.rw}</p>
                                      {match.futsalGoalScorers.filter((g) => g.team === 'B').length === 0 ? (
                                        <p className="text-slate-500">Belum ada gol</p>
                                      ) : (
                                        <ul className="space-y-0.5 text-slate-300">
                                          {match.futsalGoalScorers
                                            .filter((g) => g.team === 'B')
                                            .map((g) => (
                                              <li key={g.id}>
                                                {g.playerName} ({g.goals} gol{g.minute ? ` · ${g.minute}` : ''})
                                              </li>
                                            ))}
                                        </ul>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}

                            {/* Meta Footer (Time only, no date next to time + Quick Input Skor in Hasil tab) */}
                            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 mt-3 border-t border-white/10 text-xs text-slate-300">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <div className="flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                  <span className="font-semibold text-white">{match.time}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  <span className="font-semibold text-emerald-300">{match.venue}</span>
                                </div>
                              </div>
                              {isAdmin && (
                                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                                  <button
                                    type="button"
                                    onClick={() => openEditScheduleForMatch(match.id)}
                                    className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-xs font-semibold text-cyan-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                    <span>Edit Jadwal</span>
                                  </button>
                                  {activeTab === 'hasil' && (
                                    <button
                                      type="button"
                                      onClick={() => openResultFormForMatch(match.id)}
                                      className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-xs font-semibold text-emerald-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      <ClipboardEdit className="w-3.5 h-3.5" />
                                      <span>{match.status === 'Segera' ? 'Input Skor' : 'Edit Skor'}</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  {!showAllWithoutDatePagination && totalDatePages > 1 && (
                    <CompactPagination
                      currentPage={safeDatePage}
                      totalPages={totalDatePages}
                      onPageChange={handlePageChange}
                      ariaLabel="Pagination jadwal per tanggal"
                      prevAriaLabel="Tanggal sebelumnya"
                      nextAriaLabel="Tanggal selanjutnya"
                      getPageAriaLabel={(pageNum) => {
                        const dateLabel = dateGroups[pageNum - 1]?.[0];
                        return dateLabel ? `Halaman ${pageNum}: ${dateLabel}` : `Halaman ${pageNum}`;
                      }}
                      getPageTitle={(pageNum) => dateGroups[pageNum - 1]?.[0] || `Halaman ${pageNum}`}
                      info={
                        <>
                          <span className="font-semibold text-slate-200">{safeDatePage}/{totalDatePages}</span>
                          {activeDateGroup && (
                            <>
                              {' · '}
                              <span className="text-cyan-300 font-medium">
                                {activeDateGroup[0]}
                              </span>
                            </>
                          )}
                        </>
                      }
                      className="mt-5"
                    />
                  )}
                </div>
              )}

            </div>
          )}

          {/* TAB 3: KLASEMEN CABOR & MEDALI RW */}
          {activeTab === 'klasemen' && (() => {
            const voliPutraMatches = allMatches.filter(
              (m) => m.sport === 'Bola Voli' && m.category === 'Putra'
            );
            const voliPutriMatches = allMatches.filter(
              (m) => m.sport === 'Bola Voli' && m.category === 'Putri'
            );
            const badmintonMatches = allMatches.filter((m) => m.sport === 'Bulu Tangkis');
            const tenisMejaMatches = allMatches.filter((m) => m.sport === 'Tenis Meja');
            const futsalAnakMatches = allMatches.filter((m) => m.sport === 'Futsal Anak');

            const voliPutraGroups = groupMatchesForStandings(voliPutraMatches, false);
            const badmintonGroups = groupMatchesForStandings(badmintonMatches, true);
            const tenisMejaGroups =
              tenisMejaMatches.length > 0
                ? groupMatchesForStandings(tenisMejaMatches, false)
                : [
                    {
                      label: 'Beregu Putra',
                      rows: buildSportStandings([], true),
                    },
                  ];
            const voliPutriRows = buildSportStandings(voliPutriMatches);
            const futsalRows =
              futsalAnakMatches.length > 0
                ? buildSportStandings(futsalAnakMatches)
                : buildSportStandings([], true);
            const futsalTopScorers = buildFutsalTopScorers(futsalAnakMatches);

            const klasemenFilterOptions = [
              'Semua',
              'Voli Putra',
              'Bulu Tangkis',
              'Tenis Meja',
              'Voli Putri',
              'Futsal Anak',
            ];

            const showSport = (key: string) =>
              klasemenFilter === 'Semua' || klasemenFilter === key;

            return (
              <div className="space-y-10">
                {/* Klasemen Cabang Olahraga */}
                <div className="space-y-6">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <h4 className="text-lg font-bold text-white">
                        Klasemen Cabang Olahraga
                      </h4>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Klasemen otomatis diperbarui saat hasil pertandingan diinput (Menang 3 poin, Seri 1 poin, Kalah 0 poin · Peringkat berdasarkan Poin tertinggi lalu GD tertinggi).
                      </p>
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1.5 sm:pb-0 flex-nowrap sm:flex-wrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                      {klasemenFilterOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setKlasemenFilter(opt)}
                          className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                            klasemenFilter === opt
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm'
                              : 'bg-white/5 text-slate-300 hover:bg-white/10 border border-white/5'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-6">
                    {/* Bola Voli Putra */}
                    {showSport('Voli Putra') && (
                      <div className="p-3.5 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h5 className="text-sm sm:text-base font-bold text-cyan-300">
                            Klasemen Bola Voli Putra
                          </h5>
                          <span className="text-[11px] text-slate-400 font-semibold">
                            Fase Grup · Rally Point
                          </span>
                        </div>
                        {voliPutraGroups.length > 0 ? (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            {voliPutraGroups.map((group) => (
                              <div key={group.label} className="space-y-2.5">
                                <p className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                                  {group.label}
                                </p>
                                <StandingsTable rows={group.rows} accent="cyan" />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <StandingsTable rows={buildSportStandings([], true)} accent="cyan" />
                        )}
                      </div>
                    )}

                    {/* Bulu Tangkis */}
                    {showSport('Bulu Tangkis') && (
                      <div className="p-3.5 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h5 className="text-sm sm:text-base font-bold text-cyan-300">
                            Klasemen Bulu Tangkis
                          </h5>
                          <span className="text-[11px] text-slate-400 font-semibold">
                            Beregu 3 Ganda · Rally 42 Poin
                          </span>
                        </div>
                        {badmintonGroups.length > 0 ? (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            {badmintonGroups.map((group) => (
                              <div key={group.label} className="space-y-2.5">
                                <p className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                                  {group.label}
                                </p>
                                <StandingsTable rows={group.rows} accent="cyan" />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <StandingsTable rows={buildSportStandings([], true)} accent="cyan" />
                        )}
                      </div>
                    )}

                    {/* Tenis Meja */}
                    {showSport('Tenis Meja') && (
                      <div className="p-3.5 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h5 className="text-sm sm:text-base font-bold text-emerald-300">
                            Klasemen Tenis Meja
                          </h5>
                          <span className="text-[11px] text-slate-400 font-semibold">
                            Beregu Putra · 5 Partai
                          </span>
                        </div>
                        <div className={tenisMejaGroups.length > 1 ? 'grid grid-cols-1 lg:grid-cols-2 gap-5' : 'space-y-3'}>
                          {tenisMejaGroups.map((group) => (
                            <div key={group.label} className="space-y-2.5">
                              {tenisMejaGroups.length > 1 && (
                                <p className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                                  {group.label}
                                </p>
                              )}
                              <StandingsTable rows={group.rows} accent="emerald" />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Bola Voli Putri & Futsal Anak */}
                    {(showSport('Voli Putri') || showSport('Futsal Anak')) && (
                      <div
                        className={`grid grid-cols-1 gap-5 sm:gap-6 ${
                          showSport('Voli Putri') && showSport('Futsal Anak')
                            ? 'lg:grid-cols-2'
                            : ''
                        }`}
                      >
                        {showSport('Voli Putri') && (
                          <div className="p-3.5 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h5 className="text-sm sm:text-base font-bold text-cyan-300">
                                Klasemen Bola Voli Putri
                              </h5>
                              <span className="text-[11px] text-amber-300 font-semibold">
                                Sistem Bertemu
                              </span>
                            </div>
                            <StandingsTable rows={voliPutriRows} accent="cyan" />
                          </div>
                        )}

                        {showSport('Futsal Anak') && (
                          <div className="p-3.5 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h5 className="text-sm sm:text-base font-bold text-emerald-300">
                                  Klasemen Futsal Anak
                                </h5>
                                <span className="text-[11px] text-amber-300 font-semibold">
                                  Eksibisi · Sistem Bertemu
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-400">
                                Cabang eksibisi — juara tidak masuk hitungan perolehan medali antar RW.
                              </p>
                            </div>
                            <StandingsTable rows={futsalRows} showDraw accent="emerald" />
                            <FutsalTopScorersCard scorers={futsalTopScorers} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Klasemen Medali RW */}
                <div className="pt-8 border-t border-white/10">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-6">
                    <div>
                      <h4 className="text-lg font-bold text-white">
                        Klasemen Resmi Perolehan Medali Antar RW
                      </h4>
                      <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                        Sistem poin: Emas (5 poin), Perak (3 poin), Perunggu (1 poin) · Dihitung dari cabor resmi (Bulu Tangkis, Bola Voli, Tenis Meja). Juara Futsal Anak bersifat eksibisi dan tidak masuk hitungan medali.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-cyan-300 shrink-0">
                      <Trophy className="w-4 h-4 text-amber-400" />
                      <span>Kontingen Dusun II Wanajaya</span>
                    </div>
                  </div>

                  <p className="sm:hidden text-[11px] text-slate-400 text-right mb-1.5">
                    Geser tabel ke samping →
                  </p>
                  {/* Table Container */}
                  <div className="overflow-x-auto rounded-2xl border border-white/10">
                    <table className="w-full min-w-[540px] text-left text-sm text-slate-300">
                      <thead className="text-xs uppercase bg-white/5 text-slate-300 border-b border-white/10">
                        <tr>
                          <th className="px-3 sm:px-4 py-3.5 text-center font-bold">Peringkat</th>
                          <th className="px-3 sm:px-5 py-3.5 font-bold">Kontingen RW</th>
                          <th className="px-3 sm:px-4 py-3.5 text-center font-bold text-amber-300">🥇 Emas</th>
                          <th className="px-3 sm:px-4 py-3.5 text-center font-bold text-slate-300">🥈 Perak</th>
                          <th className="px-3 sm:px-4 py-3.5 text-center font-bold text-amber-600">🥉 Perunggu</th>
                          <th className="px-3 sm:px-5 py-3.5 text-right font-bold text-cyan-400">Total Poin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-xs sm:text-sm">
                        {standings.map((rw, index) => (
                          <tr
                            key={rw.rw}
                            className={`hover:bg-white/5 transition-colors ${
                              index === 0 ? 'bg-amber-500/[0.07]' : index === 1 ? 'bg-slate-400/[0.04]' : index === 2 ? 'bg-amber-700/[0.04]' : ''
                            }`}
                          >
                            <td className="px-4 py-3.5 text-center font-bold tabular-nums">
                              {index === 0 ? (
                                <span className="w-7 h-7 mx-auto rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 flex items-center justify-center font-extrabold text-xs">
                                  1
                                </span>
                              ) : index === 1 ? (
                                <span className="w-7 h-7 mx-auto rounded-full bg-slate-400/20 text-slate-200 border border-slate-400/40 flex items-center justify-center font-extrabold text-xs">
                                  2
                                </span>
                              ) : index === 2 ? (
                                <span className="w-7 h-7 mx-auto rounded-full bg-amber-700/20 text-amber-500 border border-amber-700/40 flex items-center justify-center font-extrabold text-xs">
                                  3
                                </span>
                              ) : (
                                <span className="text-slate-400">{index + 1}</span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 font-semibold text-white">
                              <div className="flex items-center gap-3">
                                {rw.logo ? (
                                  <div className="w-9 h-9 rounded-lg overflow-hidden bg-white p-0.5 border border-white/20 shrink-0">
                                    <RwLogoImage
                                      src={rw.logo}
                                      alt={`Logo ${rw.rw}`}
                                      size={36}
                                      className="w-full h-full object-contain rounded"
                                    />
                                  </div>
                                ) : (
                                  <div className="w-9 h-9 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                                    <Shield className="w-4 h-4 text-slate-400" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <span className="whitespace-nowrap">{rw.rw}</span>
                                  <span className="text-[11px] sm:text-xs text-slate-400 font-normal block sm:inline sm:ml-2">
                                    ({rw.rwName})
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-center font-bold text-amber-300 tabular-nums">
                              {rw.gold}
                            </td>
                            <td className="px-4 py-3.5 text-center font-medium text-slate-200 tabular-nums">
                              {rw.silver}
                            </td>
                            <td className="px-4 py-3.5 text-center font-medium text-amber-500 tabular-nums">
                              {rw.bronze}
                            </td>
                            <td className="px-5 py-3.5 text-right font-black text-cyan-400 tabular-nums text-base">
                              {rw.points}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB 4: BAGAN TURNAMEN */}
          {activeTab === 'bagan' && (() => {
            const voliPutriMatches = allMatches.filter(
              (m) => m.sport === 'Bola Voli' && m.category === 'Putri'
            );
            const futsalAnakMatches = allMatches.filter((m) => m.sport === 'Futsal Anak');
            const voliPutriStandings = buildSportStandings(voliPutriMatches);
            const futsalStandings = buildSportStandings(futsalAnakMatches);
            const futsalTopScorers = buildFutsalTopScorers(futsalAnakMatches);

            const bracketOptions: (
              | 'Bola Voli Putra'
              | 'Bulu Tangkis Putra'
              | 'Bulu Tangkis Putri'
              | 'Tenis Meja'
            )[] = ['Bola Voli Putra', 'Bulu Tangkis Putra', 'Bulu Tangkis Putri', 'Tenis Meja'];

            const bracketMatches = allMatches.filter((m) => {
              if (bracketSport === 'Bola Voli Putra') {
                return m.sport === 'Bola Voli' && m.category === 'Putra';
              }
              if (bracketSport === 'Bulu Tangkis Putra') {
                return m.sport === 'Bulu Tangkis' && m.category.toLowerCase().includes('putra');
              }
              if (bracketSport === 'Bulu Tangkis Putri') {
                return m.sport === 'Bulu Tangkis' && m.category.toLowerCase().includes('putri');
              }
              return m.sport === 'Tenis Meja';
            });

            const phaseGroupMatches = bracketMatches.filter(
              (m) => !KNOCKOUT_ONLY_ROUNDS.has(m.round)
            );
            const groupAMatches = phaseGroupMatches.filter((m) =>
              m.round.toLowerCase().includes('group a')
            );
            const groupBMatches = phaseGroupMatches.filter((m) =>
              m.round.toLowerCase().includes('group b')
            );
            const groupARows = groupAMatches.some((m) => m.status === 'Selesai')
              ? buildSportStandings(groupAMatches)
              : [];
            const groupBRows = groupBMatches.some((m) => m.status === 'Selesai')
              ? buildSportStandings(groupBMatches)
              : [];
            const isGroupAComplete =
              groupAMatches.length > 0 && groupAMatches.every((m) => m.status === 'Selesai');
            const isGroupBComplete =
              groupBMatches.length > 0 && groupBMatches.every((m) => m.status === 'Selesai');

            const semiFinalMatches = bracketMatches.filter((m) => m.round === 'Semi Final');
            const thirdPlaceMatches = bracketMatches.filter(
              (m) => m.round === 'Perebutan Juara 3'
            );
            const finalMatches = bracketMatches.filter((m) => m.round === 'Final');

            const resolveMatchWinner = (m: MatchItem): string | undefined => {
              if (m.status !== 'Selesai') return undefined;
              const { scoreA, scoreB } = getMatchSetScores(m);
              if (m.winner && m.winner !== 'Seri') return m.winner;
              if (scoreA > scoreB) return m.teamA.rw;
              if (scoreB > scoreA) return m.teamB.rw;
              return undefined;
            };

            const renderTeamRow = (
              team: MatchItem['teamA'],
              scoreDisplay: string,
              isWinner: boolean
            ) => {
              const logo = team.logo || RW_LOGOS[team.rw]?.logo;
              const name = team.name || RW_LOGOS[team.rw]?.name;
              return (
                <div
                  className={`flex items-center justify-between gap-2 text-xs ${
                    isWinner ? 'font-bold text-emerald-300' : 'font-semibold text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {logo ? (
                      <div className="w-6 h-6 rounded bg-white p-0.5 overflow-hidden shrink-0">
                        <RwLogoImage
                          src={logo}
                          alt={team.rw}
                          size={24}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-6 h-6 rounded bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                        <Shield className="w-3.5 h-3.5 text-slate-400" />
                      </div>
                    )}
                    <span className="truncate">
                      {team.rw}
                      {name ? (
                        <span className="text-slate-400 font-normal"> ({name})</span>
                      ) : null}
                    </span>
                  </div>
                  <span
                    className={`tabular-nums shrink-0 ${
                      isWinner ? 'text-emerald-300 font-extrabold' : 'text-slate-300'
                    }`}
                  >
                    {scoreDisplay}
                  </span>
                </div>
              );
            };

            const renderDynamicMatchCard = (m: MatchItem, accentBorder = 'border-white/10') => {
              const { scoreA, scoreB } = getMatchSetScores(m);
              const showScore = m.status === 'Selesai' || m.status === 'Sedang Berlangsung';
              const winnerRw = resolveMatchWinner(m);
              return (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-2xl bg-white/[0.04] border ${accentBorder} space-y-2`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-amber-300 uppercase truncate">
                      {m.round} · {m.date} · {m.time} WIB
                    </span>
                    <span
                      className={`shrink-0 font-semibold ${
                        m.status === 'Selesai'
                          ? 'text-emerald-300'
                          : m.status === 'Sedang Berlangsung'
                            ? 'text-amber-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {m.status === 'Selesai'
                        ? 'Selesai'
                        : m.status === 'Sedang Berlangsung'
                          ? 'Live'
                          : 'Terjadwal'}
                    </span>
                  </div>
                  {renderTeamRow(
                    m.teamA,
                    showScore ? String(scoreA) : '-',
                    winnerRw === m.teamA.rw
                  )}
                  {renderTeamRow(
                    m.teamB,
                    showScore ? String(scoreB) : '-',
                    winnerRw === m.teamB.rw
                  )}
                </div>
              );
            };

            const semiWinner1 = semiFinalMatches[0]
              ? resolveMatchWinner(semiFinalMatches[0])
              : undefined;
            const semiWinner2 = semiFinalMatches[1]
              ? resolveMatchWinner(semiFinalMatches[1])
              : undefined;

            const formatProjectedSlot = (
              row: SportStandingRow | undefined,
              fallback: string,
              isComplete: boolean
            ) => {
              if (!row) return fallback;
              return isComplete
                ? `${row.rw} (${fallback})`
                : `${row.rw} · Sementara (${fallback})`;
            };

            return (
              <div className="space-y-10">
                <div className="space-y-6">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <h4 className="text-lg font-bold text-white">
                        Bagan Fase Grup & Menuju Final
                      </h4>
                      <p className="text-xs text-slate-400 mt-1">
                        Otomatis mengikuti jadwal dan hasil terbaru Bola Voli Putra, Bulu Tangkis, dan Tenis Meja di SOR RW 017.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1.5 sm:pb-0 flex-nowrap sm:flex-wrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                      {bracketOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setBracketSport(opt)}
                          className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                            bracketSport === opt
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm'
                              : 'bg-white/5 text-slate-300 hover:bg-white/10 border border-white/5'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Bracket Visualization */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative items-start">
                    {/* Fase Grup */}
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-cyan-400 uppercase tracking-wider">
                        Fase Grup / Penyisihan ({phaseGroupMatches.length} Laga)
                      </div>
                      {phaseGroupMatches.length > 0 ? (
                        <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                          {phaseGroupMatches.map((m) => renderDynamicMatchCard(m))}
                        </div>
                      ) : (
                        <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 text-xs text-slate-400">
                          Belum ada jadwal fase grup untuk {bracketSport}.
                        </div>
                      )}
                    </div>

                    {/* Semifinals */}
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-teal-400 uppercase tracking-wider">
                        Semi Final
                      </div>
                      {semiFinalMatches.length > 0 ? (
                        <div className="space-y-3">
                          {semiFinalMatches.map((m) =>
                            renderDynamicMatchCard(m, 'border-cyan-500/25 bg-white/[0.06]')
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="p-4 rounded-2xl bg-white/[0.06] border border-cyan-500/20 space-y-2.5">
                            <div className="text-[11px] font-bold text-cyan-300 uppercase">
                              Semi Final 1 · Proyeksi Klasemen
                            </div>
                            <div className="flex justify-between gap-2 text-xs font-bold text-slate-200">
                              <span className="truncate">
                                {formatProjectedSlot(
                                  groupARows[0],
                                  'Juara Group A',
                                  isGroupAComplete
                                )}
                              </span>
                              <span className="text-cyan-400 shrink-0">-</span>
                            </div>
                            <div className="flex justify-between gap-2 text-xs text-slate-300">
                              <span className="truncate">
                                {formatProjectedSlot(
                                  groupBRows[1],
                                  'Runner-up Group B',
                                  isGroupBComplete
                                )}
                              </span>
                              <span className="text-slate-400 shrink-0">-</span>
                            </div>
                          </div>

                          <div className="p-4 rounded-2xl bg-white/[0.06] border border-cyan-500/20 space-y-2.5">
                            <div className="text-[11px] font-bold text-cyan-300 uppercase">
                              Semi Final 2 · Proyeksi Klasemen
                            </div>
                            <div className="flex justify-between gap-2 text-xs font-bold text-slate-200">
                              <span className="truncate">
                                {formatProjectedSlot(
                                  groupBRows[0],
                                  'Juara Group B',
                                  isGroupBComplete
                                )}
                              </span>
                              <span className="text-cyan-400 shrink-0">-</span>
                            </div>
                            <div className="flex justify-between gap-2 text-xs text-slate-300">
                              <span className="truncate">
                                {formatProjectedSlot(
                                  groupARows[1],
                                  'Runner-up Group A',
                                  isGroupAComplete
                                )}
                              </span>
                              <span className="text-slate-400 shrink-0">-</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Grand Final & Juara 3 */}
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                        Partai Final
                      </div>
                      {finalMatches.length > 0 ? (
                        <div className="space-y-3">
                          {finalMatches.map((m) => {
                            const winnerRw = resolveMatchWinner(m);
                            const { scoreA, scoreB } = getMatchSetScores(m);
                            const showScore =
                              m.status === 'Selesai' || m.status === 'Sedang Berlangsung';
                            return (
                              <div
                                key={m.id}
                                className="p-5 rounded-2xl bg-gradient-to-b from-amber-500/10 to-transparent border border-amber-400/30 space-y-3.5 shadow-xl"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-300">
                                  <div className="flex items-center gap-2">
                                    <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                                    <span>Perebutan Juara 1 &amp; Piala Bergilir</span>
                                  </div>
                                  <span className="text-[11px] font-semibold">
                                    {m.date} · {m.time}
                                  </span>
                                </div>
                                <div className="space-y-2">
                                  {renderTeamRow(
                                    m.teamA,
                                    showScore ? String(scoreA) : '-',
                                    winnerRw === m.teamA.rw
                                  )}
                                  {renderTeamRow(
                                    m.teamB,
                                    showScore ? String(scoreB) : '-',
                                    winnerRw === m.teamB.rw
                                  )}
                                </div>
                                <div className="pt-2.5 border-t border-white/10 text-[11px] text-slate-300 flex items-center justify-between gap-2">
                                  <span>Venue: {m.venue}</span>
                                  {winnerRw && (
                                    <span className="text-amber-300 font-bold">
                                      Juara 1: {winnerRw}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-5 rounded-2xl bg-gradient-to-b from-amber-500/10 to-transparent border border-amber-400/30 space-y-4 shadow-xl">
                          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                            <Trophy className="w-4 h-4 text-amber-400" />
                            <span>Perebutan Juara 1 &amp; Piala Bergilir</span>
                          </div>

                          <div className="space-y-2">
                            <div className="flex justify-between text-sm font-bold text-slate-200">
                              <span>{semiWinner1 ?? 'Pemenang Semi Final 1'}</span>
                              <span className="tabular-nums text-amber-300">-</span>
                            </div>
                            <div className="flex justify-between text-sm font-semibold text-slate-300">
                              <span>{semiWinner2 ?? 'Pemenang Semi Final 2'}</span>
                              <span className="tabular-nums text-amber-300">-</span>
                            </div>
                          </div>

                          <div className="pt-3 border-t border-white/10 text-[11px] text-slate-400">
                            Venue: SOR RW 017 · Dusun II Wanajaya Cibitung
                          </div>
                        </div>
                      )}

                      {thirdPlaceMatches.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <div className="text-[11px] font-bold text-amber-500 uppercase tracking-wider">
                            Perebutan Juara 3
                          </div>
                          {thirdPlaceMatches.map((m) =>
                            renderDynamicMatchCard(m, 'border-amber-500/25 bg-white/[0.04]')
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Sistem Bertemu Penuh (Tanpa Babak Final) */}
                <div className="pt-8 border-t border-white/10 space-y-6">
                  <div>
                    <h4 className="text-lg font-bold text-white">
                      Sistem Bertemu Penuh (Tanpa Babak Final)
                    </h4>
                    <p className="text-xs text-slate-400 mt-1">
                      Bola Voli Putri dan Futsal Anak (U-12) tidak mempertandingkan babak final — peringkat juara ditentukan langsung dari klasemen poin akhir. Khusus Futsal Anak bersifat eksibisi dan tidak masuk hitungan perolehan medali antar RW.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Bola Voli Putri */}
                    <div className="p-3.5 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h5 className="text-sm font-bold text-cyan-300">
                          Bola Voli Putri · Klasemen Bertemu
                        </h5>
                        <span className="text-[11px] text-amber-300 font-semibold">Tanpa Final</span>
                      </div>

                      {voliPutriStandings.length > 0 ? (
                        <StandingsTable rows={voliPutriStandings} accent="cyan" />
                      ) : (
                        <p className="text-xs text-slate-400">
                          Belum ada jadwal pertandingan Bola Voli Putri yang tercatat.
                        </p>
                      )}
                    </div>

                    {/* Futsal Anak */}
                    <div className="p-3.5 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h5 className="text-sm font-bold text-emerald-300">
                            Futsal Anak (U-12) · Klasemen Bertemu
                          </h5>
                          <span className="text-[11px] text-amber-300 font-semibold">
                            Eksibisi · Tanpa Medali
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Sifatnya eksibisi sehingga tidak dihitung dalam perolehan medali RW.
                        </p>
                      </div>

                      {futsalStandings.length > 0 ? (
                        <StandingsTable rows={futsalStandings} showDraw accent="emerald" />
                      ) : (
                        <div className="p-4 rounded-xl bg-white/[0.02] border border-white/10 text-xs text-slate-300 leading-relaxed">
                          Belum ada jadwal Futsal Anak yang ditambahkan. Admin dapat menambahkan jadwal pertandingan sistem bertemu melalui menu <span className="text-cyan-300 font-semibold">Input Jadwal</span>.
                        </div>
                      )}
                      <FutsalTopScorersCard scorers={futsalTopScorers} />
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

        </div>

      </div>
    </section>
  );
}
