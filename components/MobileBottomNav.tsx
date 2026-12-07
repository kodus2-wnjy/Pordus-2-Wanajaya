'use client';

import React from 'react';
import { CalendarRange, Award, Trophy, FileCheck2, FolderOpen } from 'lucide-react';
import type { HubTab } from '@/components/HubSection';

const DOKUMENTASI_DRIVE_URL =
  'https://drive.google.com/drive/folders/1MdSuki7QEtMEIV4Ghg6fOc9vMFapsAPE';

interface MobileBottomNavProps {
  activeHubTab: HubTab;
  onSelectHubTab: (tab: HubTab) => void;
  onJumpToSection: (sectionId: string) => void;
}

export default function MobileBottomNav({
  activeHubTab,
  onSelectHubTab,
  onJumpToSection,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navigasi cepat mobile"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 glass-nav border-t border-white/20 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-[60px] px-1.5">
        <button
          type="button"
          onClick={() => onSelectHubTab('jadwal')}
          className={`relative min-h-[48px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-semibold leading-none whitespace-nowrap transition-all active:scale-95 cursor-pointer ${
            activeHubTab === 'jadwal'
              ? 'text-cyan-300'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          {activeHubTab === 'jadwal' && (
            <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-cyan-400" />
          )}
          <CalendarRange className="w-[18px] h-[18px] shrink-0" />
          <span>Jadwal</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectHubTab('hasil')}
          className={`relative min-h-[48px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-semibold leading-none whitespace-nowrap transition-all active:scale-95 cursor-pointer ${
            activeHubTab === 'hasil'
              ? 'text-emerald-300'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          {activeHubTab === 'hasil' && (
            <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-emerald-400" />
          )}
          <Award className="w-[18px] h-[18px] shrink-0" />
          <span>Hasil</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectHubTab('klasemen')}
          className={`relative min-h-[48px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-semibold leading-none whitespace-nowrap transition-all active:scale-95 cursor-pointer ${
            activeHubTab === 'klasemen'
              ? 'text-amber-300'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          {activeHubTab === 'klasemen' && (
            <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-amber-400" />
          )}
          <Trophy className="w-[18px] h-[18px] shrink-0" />
          <span>Klasemen</span>
        </button>

        <button
          type="button"
          onClick={() => onJumpToSection('peraturan')}
          className="min-h-[48px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-semibold leading-none whitespace-nowrap text-slate-300 hover:text-emerald-300 transition-all active:scale-95 cursor-pointer"
        >
          <FileCheck2 className="w-[18px] h-[18px] shrink-0" />
          <span>Aturan</span>
        </button>

        <a
          href={DOKUMENTASI_DRIVE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Dokumentasi"
          title="Dokumentasi"
          className="min-h-[48px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-semibold leading-none whitespace-nowrap text-slate-300 hover:text-cyan-300 transition-all active:scale-95"
        >
          <FolderOpen className="w-[18px] h-[18px] shrink-0" />
          <span>Dokumentasi</span>
        </a>
      </div>
    </nav>
  );
}
