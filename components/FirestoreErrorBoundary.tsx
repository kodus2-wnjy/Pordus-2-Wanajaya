'use client';

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { getFirebaseUpgradeUrl } from '@/lib/firebase';

interface FirestoreErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
}

export default class FirestoreErrorBoundary extends React.Component<
  { children: React.ReactNode },
  FirestoreErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): FirestoreErrorBoundaryState {
    const raw = error?.message || '';
    let parsedError = raw;
    try {
      const json = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (json && typeof json.error === 'string') {
        parsedError = json.error;
      }
    } catch {
      // Plain error message
    }
    const lower = parsedError.toLowerCase();
    const isQuotaError =
      lower.includes('quota exceeded') || lower.includes('resource-exhausted');

    return {
      hasError: true,
      errorMessage: parsedError || 'Terjadi gangguan sinkronisasi database.',
      isQuotaError,
    };
  }

  componentDidCatch(error: Error) {
    console.error('FirestoreErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#060a17] text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full glass-modal rounded-3xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-300 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-white">
            {this.state.isQuotaError
              ? 'Kuota Harian Database Tercapai'
              : 'Gangguan Koneksi Database'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {this.state.isQuotaError
              ? 'Batas harian gratis Firestore hari ini telah tercapai dan akan reset otomatis keesokan harinya.'
              : 'Aplikasi mengalami kendala izin atau koneksi saat mengakses database cloud.'}
          </p>
          {this.state.isQuotaError && (
            <p className="text-[11px] text-cyan-300 break-all">
              Console Firebase: {getFirebaseUpgradeUrl()}
            </p>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Muat Ulang Halaman</span>
          </button>
        </div>
      </div>
    );
  }
}
