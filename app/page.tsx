'use client';

import React, { useState } from 'react';
import Navbar, { AdminMenuAction } from '@/components/Navbar';
import Hero from '@/components/Hero';
import About from '@/components/About';
import SportsCategories from '@/components/SportsCategories';
import TeamPhotosSection from '@/components/TeamPhotosSection';
import HubSection, { HubTab } from '@/components/HubSection';
import ChampionsSection from '@/components/ChampionsSection';
import RulesSection from '@/components/RulesSection';
import VenueAndContact from '@/components/VenueAndContact';
import CommentSection from '@/components/CommentSection';
import CommitteeStructure from '@/components/CommitteeStructure';
import SponsorSection from '@/components/SponsorSection';
import Footer from '@/components/Footer';
import AdminLoginModal from '@/components/AdminLoginModal';
import AdminUsersModal from '@/components/AdminUsersModal';
import TeamPhotoEditModal, { TeamPhotoEditTarget } from '@/components/TeamPhotoEditModal';
import ChampionEditModal, { ChampionEditTarget } from '@/components/ChampionEditModal';
import MobileBottomNav from '@/components/MobileBottomNav';
import AdminDataProvider from '@/components/AdminDataProvider';
import FirestoreErrorBoundary from '@/components/FirestoreErrorBoundary';
import { useAdminAuth } from '@/lib/adminAuth';

function HomePageContent() {
  const [activeHubTab, setActiveHubTab] = useState<HubTab>('jadwal');
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [adminUsersModalOpen, setAdminUsersModalOpen] = useState(false);
  const [pendingAdminAction, setPendingAdminAction] = useState<AdminMenuAction | null>(null);
  const [adminPanel, setAdminPanel] = useState<'none' | 'jadwal' | 'edit-jadwal' | 'hasil'>('none');
  const [photoEditModalOpen, setPhotoEditModalOpen] = useState(false);
  const [photoEditTarget, setPhotoEditTarget] = useState<TeamPhotoEditTarget | null>(null);
  const [championEditModalOpen, setChampionEditModalOpen] = useState(false);
  const [championEditTarget, setChampionEditTarget] = useState<ChampionEditTarget | null>(null);
  const [cloudAuthNotice, setCloudAuthNotice] = useState('');
  const [showBannerRedirect, setShowBannerRedirect] = useState(false);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const {
    isAdmin,
    isCloudAdmin,
    isBootstrapAdmin,
    authReady,
    redirectAuthError,
    clearRedirectAuthError,
    signInWithGoogleAdmin,
    signInWithGoogleAdminRedirect,
    login,
    logout,
  } = useAdminAuth();

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const scrollToRules = () => {
    scrollToSection('peraturan');
  };

  const scrollToHubTab = (tab: HubTab) => {
    setActiveHubTab(tab);
    scrollToSection('hub-content-view');
  };

  const handleRequestAdminLogin = (intent?: AdminMenuAction) => {
    setPendingAdminAction(intent ?? null);
    setLoginModalOpen(true);
  };

  const handleOpenAdminAction = (action: AdminMenuAction) => {
    if (action === 'jadwal') {
      setAdminPanel('jadwal');
      scrollToHubTab('jadwal');
    } else if (action === 'edit-jadwal') {
      setAdminPanel('edit-jadwal');
      scrollToHubTab('jadwal');
    } else if (action === 'hasil') {
      setAdminPanel('hasil');
      scrollToHubTab('hasil');
    } else if (action === 'foto-tim') {
      setPhotoEditTarget(null);
      setPhotoEditModalOpen(true);
    } else if (action === 'juara') {
      setChampionEditTarget(null);
      setChampionEditModalOpen(true);
    } else if (action === 'kelola-admin') {
      setAdminUsersModalOpen(true);
    }
  };

  const handleOpenTeamPhotoEdit = (target: TeamPhotoEditTarget) => {
    setPhotoEditTarget(target);
    setPhotoEditModalOpen(true);
  };

  const handleOpenChampionEdit = (target: ChampionEditTarget) => {
    setChampionEditTarget(target);
    setChampionEditModalOpen(true);
  };

  const handleLoginSuccess = () => {
    setCloudAuthNotice('');
    setShowBannerRedirect(false);
    clearRedirectAuthError();
    if (pendingAdminAction) {
      handleOpenAdminAction(pendingAdminAction);
    }
    setPendingAdminAction(null);
  };

  const handleConnectGoogleAdmin = async () => {
    if (isConnectingGoogle) return;
    setCloudAuthNotice('');
    setShowBannerRedirect(false);
    clearRedirectAuthError();
    setIsConnectingGoogle(true);
    const res = await signInWithGoogleAdmin();
    setIsConnectingGoogle(false);
    if (!res.ok && res.errorMessage) {
      setCloudAuthNotice(res.errorMessage);
      setShowBannerRedirect(Boolean(res.suggestRedirect));
    }
  };

  const handleConnectGoogleRedirect = async () => {
    if (isConnectingGoogle) return;
    setIsConnectingGoogle(true);
    const res = await signInWithGoogleAdminRedirect();
    setIsConnectingGoogle(false);
    if (!res.ok && res.errorMessage) {
      setCloudAuthNotice(res.errorMessage);
    }
  };

  const handleLogoutAdmin = () => {
    setAdminPanel('none');
    setPhotoEditModalOpen(false);
    setChampionEditModalOpen(false);
    setAdminUsersModalOpen(false);
    setCloudAuthNotice('');
    setShowBannerRedirect(false);
    void logout();
  };

  const loginModalSubtitle =
    pendingAdminAction === 'jadwal'
      ? 'Masuk sebagai admin untuk membuka Form Input Jadwal Pertandingan.'
      : pendingAdminAction === 'edit-jadwal'
        ? 'Masuk sebagai admin untuk mengedit Jadwal Pertandingan.'
        : pendingAdminAction === 'hasil'
          ? 'Masuk sebagai admin untuk membuka Form Input Hasil Pertandingan.'
          : pendingAdminAction === 'foto-tim'
            ? 'Masuk sebagai admin untuk mengedit Foto Tim Peserta.'
            : pendingAdminAction === 'juara'
              ? 'Masuk sebagai admin untuk mengelola Foto Juara 1–3 per cabang olahraga.'
              : 'Masuk sebagai panitia admin untuk mengelola input & edit jadwal, hasil pertandingan, foto tim, dan foto juara.';

  return (
    <div className="relative isolate min-h-screen bg-[#060a17] text-slate-100 flex flex-col pb-20 md:pb-0 selection:bg-cyan-500/30 selection:text-cyan-200">
      {/* Ambient Atmospheric Canvas for Glassmorphism Refraction */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 14% 12%, rgba(34, 211, 238, 0.16), transparent 42%), radial-gradient(circle at 86% 18%, rgba(16, 185, 129, 0.14), transparent 40%), radial-gradient(circle at 52% 55%, rgba(37, 99, 235, 0.14), transparent 48%), radial-gradient(circle at 18% 85%, rgba(20, 184, 166, 0.13), transparent 42%), radial-gradient(circle at 84% 88%, rgba(56, 189, 248, 0.12), transparent 44%)',
          }}
        />
      </div>

      {/* Top Navbar */}
      <Navbar 
        onOpenScheduleModal={() => scrollToHubTab('jadwal')}
        onOpenRulesModal={scrollToRules}
        isAdmin={isAdmin}
        isBootstrapAdmin={isBootstrapAdmin}
        onOpenLoginModal={() => {
          clearRedirectAuthError();
          handleRequestAdminLogin();
        }}
        onOpenAdminAction={handleOpenAdminAction}
        onLogoutAdmin={handleLogoutAdmin}
      />

      {authReady && ((isAdmin && !isCloudAdmin) || Boolean(redirectAuthError)) && (
        <div
          className={`${
            cloudAuthNotice || redirectAuthError
              ? 'bg-rose-500/15 border-b border-rose-400/35 text-rose-100'
              : 'bg-amber-500/15 border-b border-amber-400/30 text-amber-100'
          } px-3.5 sm:px-6 py-2.5`}
        >
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
            <span className="leading-relaxed">
              {cloudAuthNotice ||
                redirectAuthError ||
                'Hubungkan akun Google Panitia (dusun2.wanajaya@gmail.com atau email panitia terdaftar) agar input Anda tersimpan ke Firebase Cloud dan langsung terlihat di semua perangkat.'}
            </span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {showBannerRedirect && (
                <button
                  type="button"
                  onClick={handleConnectGoogleRedirect}
                  disabled={isConnectingGoogle}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs cursor-pointer disabled:opacity-60"
                >
                  Login via Redirect
                </button>
              )}
              <button
                type="button"
                onClick={handleConnectGoogleAdmin}
                disabled={isConnectingGoogle}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-60"
              >
                {isConnectingGoogle ? 'Menghubungkan...' : 'Hubungkan Google Panitia'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {/* Hero Section */}
        <Hero 
          onOpenSchedule={() => scrollToHubTab('jadwal')}
          onOpenResults={() => scrollToHubTab('hasil')}
        />

        {/* Section 1: Tentang Acara */}
        <About />

        {/* Section 2: Cabang Lomba */}
        <SportsCategories 
          onViewSchedule={() => scrollToHubTab('jadwal')}
        />

        {/* Section 2B: Foto Tim Peserta per Cabang Olahraga */}
        <TeamPhotosSection
          isAdmin={isAdmin}
          onEditTeamPhoto={handleOpenTeamPhotoEdit}
        />

        {/* Section 3: Jadwal, Hasil, & Peraturan Hub */}
        <HubSection 
          activeTab={activeHubTab}
          onTabChange={setActiveHubTab}
          onOpenRules={scrollToRules}
          isAdmin={isAdmin}
          adminPanel={adminPanel}
          onAdminPanelChange={setAdminPanel}
          onRequestAdminLogin={handleRequestAdminLogin}
          onLogoutAdmin={handleLogoutAdmin}
        />

        {/* Section 3B: Juara 1–3 per Cabang Olahraga */}
        <ChampionsSection
          isAdmin={isAdmin}
          onEditChampion={handleOpenChampionEdit}
        />

        {/* Section 4: Peraturan Pertandingan */}
        <RulesSection />

        {/* Section 5: Gelanggang & Kontak Panitia */}
        <VenueAndContact />

        {/* Section 7: Komentar & Dukungan Warga */}
        <CommentSection isAdmin={isAdmin} />

        {/* Section 8: Struktur Pengurus Komite Olahraga Dusun II */}
        <CommitteeStructure />

        {/* Section 9: Sponsor Resmi */}
        <SponsorSection />
      </main>

      {/* Footer */}
      <Footer />

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <MobileBottomNav
        activeHubTab={activeHubTab}
        onSelectHubTab={scrollToHubTab}
        onJumpToSection={scrollToSection}
      />

      {/* Admin Login Modal */}
      <AdminLoginModal
        isOpen={loginModalOpen}
        onClose={() => {
          setLoginModalOpen(false);
          setPendingAdminAction(null);
        }}
        onLogin={login}
        onGoogleLogin={signInWithGoogleAdmin}
        onGoogleRedirectLogin={signInWithGoogleAdminRedirect}
        externalError={redirectAuthError}
        onSuccess={handleLoginSuccess}
        subtitle={loginModalSubtitle}
      />

      {/* Admin Team Photo Edit Modal */}
      {isAdmin && (
        <TeamPhotoEditModal
          isOpen={photoEditModalOpen}
          onClose={() => {
            setPhotoEditModalOpen(false);
            setPhotoEditTarget(null);
          }}
          initialSelection={photoEditTarget}
        />
      )}

      {/* Admin Champion Photo Edit Modal */}
      {isAdmin && (
        <ChampionEditModal
          isOpen={championEditModalOpen}
          onClose={() => {
            setChampionEditModalOpen(false);
            setChampionEditTarget(null);
          }}
          initialSelection={championEditTarget}
        />
      )}

      {/* Manage Committee Admin Accounts Modal */}
      {isBootstrapAdmin && (
        <AdminUsersModal
          isOpen={adminUsersModalOpen}
          onClose={() => setAdminUsersModalOpen(false)}
        />
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <FirestoreErrorBoundary>
      <AdminDataProvider>
        <HomePageContent />
      </AdminDataProvider>
    </FirestoreErrorBoundary>
  );
}
