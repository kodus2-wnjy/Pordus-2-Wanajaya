'use client';

import React, { useEffect, useState } from 'react';
import {
  Lock,
  LogIn,
  Eye,
  EyeOff,
  AlertCircle,
  X,
  ShieldCheck,
  Loader2,
  Cloud,
  ExternalLink,
} from 'lucide-react';
import type { GoogleAdminSignInResult } from '@/lib/adminAuth';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogin: (username: string, password: string) => boolean;
  onGoogleLogin?: () => Promise<GoogleAdminSignInResult>;
  onGoogleRedirectLogin?: () => Promise<GoogleAdminSignInResult>;
  externalError?: string;
  onSuccess?: () => void;
  subtitle?: string;
}

export default function AdminLoginModal({
  isOpen,
  onClose,
  onLogin,
  onGoogleLogin,
  onGoogleRedirectLogin,
  externalError,
  onSuccess,
  subtitle = 'Masuk sebagai panitia admin untuk mengelola input & edit jadwal, hasil pertandingan, dan foto tim.',
}: AdminLoginModalProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isRedirectLoading, setIsRedirectLoading] = useState(false);
  const [showRedirectFallback, setShowRedirectFallback] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleClose = () => {
    setErrorMessage('');
    setShowRedirectFallback(false);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setErrorMessage('');
        setShowRedirectFallback(false);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isInAppBrowser =
    typeof navigator !== 'undefined' &&
    /FBAN|FBAV|Instagram|Line\/|MicroMessenger|WhatsApp|TikTok|wv\)/i.test(
      navigator.userAgent || ''
    );
  const isEmbedded =
    typeof window !== 'undefined' && window.self !== window.top;
  const currentUrl =
    typeof window !== 'undefined' ? window.location.href : '';
  const activeError = errorMessage || externalError || '';

  const handleGoogleSignIn = async () => {
    if (!onGoogleLogin || isGoogleLoading || isRedirectLoading) return;
    setErrorMessage('');
    setShowRedirectFallback(false);
    setIsGoogleLoading(true);
    const res = await onGoogleLogin();
    setIsGoogleLoading(false);
    if (!res.ok) {
      setErrorMessage(
        res.errorMessage || 'Gagal login menggunakan akun Google Panitia.'
      );
      setShowRedirectFallback(Boolean(res.suggestRedirect && onGoogleRedirectLogin));
      return;
    }
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setShowRedirectFallback(false);
    onClose();
    onSuccess?.();
  };

  const handleGoogleRedirect = async () => {
    if (!onGoogleRedirectLogin || isRedirectLoading || isGoogleLoading) return;
    setErrorMessage('');
    setIsRedirectLoading(true);
    const res = await onGoogleRedirectLogin();
    setIsRedirectLoading(false);
    if (!res.ok) {
      setErrorMessage(
        res.errorMessage || 'Gagal mengalihkan ke halaman login Google.'
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setShowRedirectFallback(false);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setErrorMessage('Username dan password wajib diisi.');
      return;
    }

    if (trimmedUser.includes('@')) {
      setErrorMessage(
        `Untuk masuk memakai email Google (${trimmedUser}), klik tombol "Masuk dengan Google Panitia" di bagian atas.`
      );
      return;
    }

    const ok = onLogin(trimmedUser, password);
    if (!ok) {
      setErrorMessage('Username atau password admin tidak sesuai.');
      return;
    }

    setUsername('');
    setPassword('');
    setShowPassword(false);
    onClose();
    onSuccess?.();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="relative w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-3xl p-5 sm:p-8 max-h-[92vh] overflow-y-auto overscroll-contain">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Tutup jendela login admin"
          className="absolute top-4 right-4 sm:top-5 sm:right-5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-4 pr-12">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold text-cyan-400 tracking-wide">
              Akses Panitia Turnamen
            </span>
            <h3
              id="admin-login-title"
              className="text-xl font-extrabold text-white tracking-tight"
            >
              Login Admin
            </h3>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-5">
          {subtitle}
        </p>

        {isInAppBrowser && (
          <div className="mb-4 p-3 rounded-xl bg-amber-500/15 border border-amber-400/35 text-xs text-amber-100 leading-relaxed">
            Terdeteksi dibuka dari browser bawaan aplikasi (WhatsApp/Instagram). Google biasanya menolak login di sini — ketuk menu titik tiga lalu pilih <strong>Buka di Chrome / Safari</strong>.
          </div>
        )}

        {activeError && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/35 space-y-2.5 text-xs sm:text-sm text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{activeError}</span>
            </div>
            {showRedirectFallback && onGoogleRedirectLogin && (
              <button
                type="button"
                onClick={handleGoogleRedirect}
                disabled={isRedirectLoading}
                className="w-full min-h-[40px] px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isRedirectLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Mengalihkan ke Google...</span>
                  </>
                ) : (
                  <>
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Login via Halaman Penuh (Redirect)</span>
                  </>
                )}
              </button>
            )}
            {isEmbedded && !showRedirectFallback && currentUrl && (
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[40px] px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka Web di Tab Baru</span>
              </a>
            )}
          </div>
        )}

        {onGoogleLogin && (
          <div className="mb-5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isGoogleLoading || isRedirectLoading}
              className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 text-slate-950 font-bold text-xs sm:text-sm shadow-lg hover:shadow-[0_0_24px_rgba(34,211,238,0.35)] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isGoogleLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menghubungkan Google Panitia...</span>
                </>
              ) : (
                <>
                  <Cloud className="w-4 h-4" />
                  <span>Masuk dengan Google Panitia</span>
                </>
              )}
            </button>
            <p className="mt-2 text-[11px] text-cyan-200/80 leading-relaxed text-center">
              Gunakan akun Google panitia terdaftar (utama: dusun2.wanajaya@gmail.com) agar input langsung tersinkron ke semua perangkat.
            </p>

            <div className="relative my-5 flex items-center">
              <div className="flex-grow border-t border-white/10" />
              <span className="mx-3 text-[11px] font-medium text-slate-400">
                atau login manual panitia
              </span>
              <div className="flex-grow border-t border-white/10" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-username"
              className="block text-xs font-semibold text-slate-200 mb-2"
            >
              Username
            </label>
            <input
              id="admin-username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username admin"
              className="w-full min-h-[44px] px-4 py-2.5 text-sm rounded-xl glass-input text-white placeholder-slate-400 focus:ring-2 focus:ring-cyan-400"
              required
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-semibold text-slate-200 mb-2"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full min-h-[44px] pl-4 pr-12 py-2.5 text-sm rounded-xl glass-input text-white placeholder-slate-400 focus:ring-2 focus:ring-cyan-400"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-cyan-400" />
              <span>Masuk Admin</span>
            </button>
          </div>
        </form>

        <div className="mt-5 pt-4 border-t border-white/10 flex items-start gap-2 text-[11px] text-slate-400 leading-relaxed">
          <Lock className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
          <span>
            Semua jadwal, hasil skor, dan foto tim tersinkron secara real-time melalui Firebase Cloud ke seluruh perangkat pengunjung.
          </span>
        </div>
      </div>
    </div>
  );
}
