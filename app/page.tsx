'use client';

import React, { useState } from 'react';
import Navbar, { AdminMenuAction } from '@/components/Navbar';
import Hero from '@/components/Hero';
import About from '@/components/About';
import SportsCategories from '@/components/SportsCategories';
import TeamPhotosSection from '@/components/TeamPhotosSection';
import HubSection, { HubTab } from '@/components/HubSection';
import RulesSection from '@/components/RulesSection';
import VenueAndContact from '@/components/VenueAndContact';
import CommentSection from '@/components/CommentSection';
import CommitteeStructure from '@/components/CommitteeStructure';
import SponsorSection from '@/components/SponsorSection';
import Footer from '@/components/Footer';
import AdminLoginModal from '@/components/AdminLoginModal';
import TeamPhotoEditModal, { TeamPhotoEditTarget } from '@/components/TeamPhotoEditModal';
import MobileBottomNav from '@/components/MobileBottomNav';
import AdminDataProvider from '@/components/AdminDataProvider';
import FirestoreErrorBoundary from '@/components/FirestoreErrorBoundary';
import { useAdminAuth } from '@/lib/adminAuth';

function HomePageContent() {
  const [activeHubTab, setActiveHubTab] = useState<HubTab>('jadwal');
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [pendingAdminAction, setPendingAdminAction] = useState<AdminMenuAction | null>(null);
  const [adminPanel, setAdminPanel] = useState<'none' | 'jadwal' | 'edit-jadwal' | 'hasil'>('none');
  const [photoEditModalOpen, setPhotoEditModalOpen] = useState(false);
  const [photoEditTarget, setPhotoEditTarget] = useState<TeamPhotoEditTarget | null>(null);
  const [cloudAuthNotice, setCloudAuthNotice] = useState('');
  const {
    isAdmin,
    isCloudAdmin,
    authReady,
    signInWithGoogleAdmin,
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
    }
  };

  const handleOpenTeamPhotoEdit = (target: TeamPhotoEditTarget) => {
    setPhotoEditTarget(target);
    setPhotoEditModalOpen(true);
  };

  const handleLoginSuccess = () => {
    setCloudAuthNotice('');
    if (pendingAdminAction) {
      handleOpenAdminAction(pendingAdminAction);
    }
    setPendingAdminAction(null);
  };

  const handleConnectGoogleAdmin = async () => {
    setCloudAuthNotice('');
    const res = await signInWithGoogleAdmin();
    if (!res.ok && res.errorMessage) {
      setCloudAuthNotice(res.errorMessage);
    }
  };

  const handleLogoutAdmin = () => {
    setAdminPanel('none');
    setPhotoEditModalOpen(false);
    setCloudAuthNotice('');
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
            : 'Masuk sebagai panitia admin untuk mengelola input & edit jadwal, hasil pertandingan, dan foto tim.';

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
        onOpenLoginModal={() => handleRequestAdminLogin()}
        onOpenAdminAction={handleOpenAdminAction}
        onLogoutAdmin={handleLogoutAdmin}
      />

      {authReady && isAdmin && !isCloudAdmin && (
        <div className="bg-amber-500/15 border-b border-amber-400/30 px-3.5 sm:px-6 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-100">
            <span>
              {cloudAuthNotice ||
                'Hubungkan akun Google Panitia (dusun2.wanajaya@gmail.com) agar input Anda tersimpan ke Firebase Cloud dan langsung terlihat di semua perangkat.'}
            </span>
            <button
              type="button"
              onClick={handleConnectGoogleAdmin}
              className="shrink-0 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Hubungkan Google Panitia
            </button>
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
