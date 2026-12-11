'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MailPlus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isPermissionDeniedError,
} from '@/lib/firebase';

const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

interface AdminEmailEntry {
  email: string;
  label?: string;
}

interface AdminUsersModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function AdminUsersModal({ isOpen, onClose }: AdminUsersModalProps) {
  const [entries, setEntries] = useState<AdminEmailEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [removingEmail, setRemovingEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadEntries = useCallback(async () => {
    setIsLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'adminEmails'), limit(100)));
      const list: AdminEmailEntry[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as { email?: string; label?: string };
        const email = (data.email || docSnap.id || '').trim().toLowerCase();
        if (email) {
          list.push({ email, ...(data.label ? { label: data.label } : {}) });
        }
      });
      list.sort((a, b) => a.email.localeCompare(b.email));
      setEntries(list);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        setNotice({
          type: 'error',
          text: `Hanya admin utama (${BOOTSTRAP_ADMIN_EMAIL}) yang dapat melihat daftar akun panitia.`,
        });
      } else {
        try {
          handleFirestoreError(error, OperationType.LIST, 'adminEmails');
        } catch {
          setNotice({
            type: 'error',
            text: 'Gagal memuat daftar akun panitia dari database.',
          });
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setNotice(null);
      void loadEntries();
    });
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, loadEntries, onClose]);

  if (!isOpen) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setNotice(null);

    const normalized = emailInput.trim().toLowerCase().slice(0, 160);
    const label = labelInput.trim().slice(0, 80);

    if (!EMAIL_PATTERN.test(normalized)) {
      setNotice({
        type: 'error',
        text: 'Masukkan alamat email Google yang valid (contoh: panitia@gmail.com).',
      });
      return;
    }
    if (normalized === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      setNotice({
        type: 'error',
        text: `${BOOTSTRAP_ADMIN_EMAIL} sudah menjadi admin utama secara permanen.`,
      });
      return;
    }
    if (entries.some((item) => item.email === normalized)) {
      setNotice({
        type: 'error',
        text: `Email ${normalized} sudah terdaftar sebagai akun panitia.`,
      });
      return;
    }

    const uid = auth.currentUser?.uid;
    if (!uid) {
      setNotice({
        type: 'error',
        text: 'Sesi Google admin tidak aktif. Silakan login ulang.',
      });
      return;
    }

    setIsSaving(true);
    try {
      await setDoc(doc(db, 'adminEmails', normalized), {
        email: normalized,
        ...(label ? { label } : {}),
        role: 'admin',
        addedBy: uid,
        createdAt: serverTimestamp(),
      });
      setEntries((prev) =>
        [...prev, { email: normalized, ...(label ? { label } : {}) }].sort((a, b) =>
          a.email.localeCompare(b.email)
        )
      );
      setEmailInput('');
      setLabelInput('');
      setNotice({
        type: 'success',
        text: `${normalized} berhasil ditambahkan dan kini bisa login menggunakan tombol "Masuk dengan Google Panitia".`,
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, `adminEmails/${normalized}`);
      } catch {
        setNotice({
          type: 'error',
          text: 'Gagal menambahkan akun panitia. Pastikan Anda login sebagai admin utama.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async (email: string) => {
    if (removingEmail) return;
    setNotice(null);
    setRemovingEmail(email);
    try {
      await deleteDoc(doc(db, 'adminEmails', email));
      setEntries((prev) => prev.filter((item) => item.email !== email));
      setNotice({
        type: 'success',
        text: `Akses panitia untuk ${email} telah dicabut.`,
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `adminEmails/${email}`);
      } catch {
        setNotice({
          type: 'error',
          text: `Gagal menghapus ${email} dari daftar panitia.`,
        });
      }
    } finally {
      setRemovingEmail(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-users-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full sm:max-w-lg glass-modal rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 max-h-[92dvh] overflow-y-auto overscroll-contain">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup kelola akun panitia"
          className="absolute top-4 right-4 sm:top-5 sm:right-5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-4 pr-12">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold text-cyan-400 tracking-wide">
              Admin Utama
            </span>
            <h3
              id="admin-users-title"
              className="text-lg sm:text-xl font-extrabold text-white tracking-tight"
            >
              Kelola Akun Panitia
            </h3>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
          Tambahkan alamat Gmail panitia lain agar mereka bisa login lewat tombol Google Panitia dan ikut memperbarui jadwal, skor, serta foto tim dari perangkat masing-masing.
        </p>

        {notice && (
          <div
            role="status"
            className={`mb-4 p-3 rounded-xl border flex items-start gap-2 text-xs leading-relaxed ${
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

        <form onSubmit={handleAdd} className="glass-subcard rounded-2xl p-3.5 space-y-3 mb-5">
          <div>
            <label
              htmlFor="committee-email-input"
              className="block text-xs font-semibold text-slate-200 mb-1.5"
            >
              Email Google Panitia
            </label>
            <input
              id="committee-email-input"
              type="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={160}
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="nama.panitia@gmail.com"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl glass-input text-white placeholder-slate-400"
              required
            />
          </div>
          <div>
            <label
              htmlFor="committee-label-input"
              className="block text-xs font-semibold text-slate-200 mb-1.5"
            >
              Nama / Jabatan (Opsional)
            </label>
            <input
              id="committee-label-input"
              type="text"
              maxLength={80}
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="Contoh: Koordinator Voli RW 017"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-xl glass-input text-white placeholder-slate-400"
            />
          </div>
          <button
            type="submit"
            disabled={isSaving}
            className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menambahkan...</span>
              </>
            ) : (
              <>
                <MailPlus className="w-4 h-4" />
                <span>Tambah Akun Panitia</span>
              </>
            )}
          </button>
        </form>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-300">Daftar Akun Terdaftar</p>

          <div className="glass-subcard rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 border border-emerald-400/25">
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">
                {BOOTSTRAP_ADMIN_EMAIL}
              </p>
              <p className="text-[11px] text-emerald-300 flex items-center gap-1 mt-0.5">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span>Admin Utama</span>
              </p>
            </div>
          </div>

          {isLoading ? (
            <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              <span>Memuat daftar panitia...</span>
            </div>
          ) : entries.length === 0 ? (
            <p className="text-xs text-slate-400 py-3 text-center">
              Belum ada email panitia tambahan.
            </p>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.email}
                className="glass-subcard rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {entry.email}
                  </p>
                  {entry.label && (
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {entry.label}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(entry.email)}
                  disabled={removingEmail === entry.email}
                  aria-label={`Hapus akses ${entry.email}`}
                  className="min-w-[38px] min-h-[38px] rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-300 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {removingEmail === entry.email ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
