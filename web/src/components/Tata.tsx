import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, FileStack, History, LayoutDashboard, LogOut, Menu, Settings, TableProperties, Wallet, X } from 'lucide-react';
import { api } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { NAMA_PERAN } from '../lib/format';
import { cx } from './ui';

const TahunCtx = createContext<{ tahun: number; setTahun: (t: number) => void }>(null!);
export const useTahun = () => useContext(TahunCtx);

export function PenyediaTahun({ children }: { children: ReactNode }) {
  const q = useQuery({ queryKey: ['pengaturan'], queryFn: () => api<{ tahunAktif: number; satker: any }>('/pengaturan') });
  const [tahun, setTahun] = useState<number | null>(null);
  useEffect(() => { if (q.data && tahun === null) setTahun(q.data.tahunAktif); }, [q.data, tahun]);
  return <TahunCtx.Provider value={{ tahun: tahun ?? q.data?.tahunAktif ?? new Date().getFullYear() + 1, setTahun }}>{children}</TahunCtx.Provider>;
}

const MENU = [
  { ke: '/', label: 'Beranda', ikon: LayoutDashboard },
  { ke: '/pok', label: 'Rincian POK', ikon: TableProperties },
  { ke: '/revisi', label: 'Revisi & Versi', ikon: FileStack },
  { ke: '/realisasi', label: 'RPD & Realisasi', ikon: Wallet },
  { ke: '/riwayat', label: 'Riwayat Aktivitas', ikon: History, peran: ['admin', 'ppk'] },
  { ke: '/pengaturan', label: 'Pengaturan', ikon: Settings },
  { ke: '/panduan', label: 'Panduan', ikon: BookOpen },
];

function Navigasi({ tutup }: { tutup?: () => void }) {
  const { user, keluar } = useSesi();
  const { tahun, setTahun } = useTahun();
  const v = useQuery({ queryKey: ['versi', tahun], queryFn: () => api<{ daftarTahun: number[] }>(`/versi?tahun=${tahun}`) });
  const daftarTahun = Array.from(new Set([...(v.data?.daftarTahun ?? []), tahun])).sort((a, b) => b - a);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 pt-6 pb-5">
        <div className="grid size-10 place-items-center rounded-xl bg-kertas/10 text-kertas">
          <svg viewBox="0 0 64 64" className="size-6"><path d="M18 44V20h18a8 8 0 0 1 0 16H26" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="44" cy="46" r="5" fill="#d9a441" /></svg>
        </div>
        <div className="flex-1">
          <div className="font-display text-xl font-semibold text-kertas leading-none">Auto POK</div>
          <div className="mt-1 text-[11px] text-kertas/60">Tahun anggaran</div>
        </div>
        {tutup && <button onClick={tutup} className="rounded-lg p-2 text-kertas/70 hover:bg-kertas/10" aria-label="Tutup menu"><X className="size-5" /></button>}
      </div>
      <div className="px-5 pb-4">
        <select value={tahun} onChange={(e) => setTahun(Number(e.target.value))} aria-label="Pilih tahun anggaran"
          className="h-10 w-full rounded-xl border border-kertas/15 bg-kertas/10 px-3 text-sm font-semibold text-kertas outline-none [&>option]:text-tinta">
          {daftarTahun.map((t) => <option key={t} value={t}>T.A. {t}</option>)}
        </select>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {MENU.filter((m) => !m.peran || m.peran.includes(user!.peran)).map((m) => (
          <NavLink key={m.ke} to={m.ke} end={m.ke === '/'} onClick={tutup}
            className={({ isActive }) => cx('relative flex h-11 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition-colors',
              isActive ? 'text-hutan' : 'text-kertas/75 hover:bg-kertas/10 hover:text-kertas')}>
            {({ isActive }) => (<>
              {isActive && <motion.span layoutId="menu-aktif" className="absolute inset-0 rounded-xl bg-kertas shadow" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <m.ikon className="relative size-[18px]" />
              <span className="relative">{m.label}</span>
            </>)}
          </NavLink>
        ))}
      </nav>
      <div className="m-3 rounded-2xl bg-kertas/10 p-3">
        <div className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-full bg-kuningan font-bold text-white">{user!.nama.slice(0, 1).toUpperCase()}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-kertas">{user!.nama}</div>
            <div className="text-[11px] text-kertas/60">{NAMA_PERAN[user!.peran]} · {user!.username}</div>
          </div>
          <motion.button whileTap={{ scale: 0.9 }} onClick={() => keluar()} className="rounded-lg p-2 text-kertas/70 hover:bg-kertas/10 hover:text-kertas" title="Keluar" aria-label="Keluar"><LogOut className="size-4" /></motion.button>
        </div>
      </div>
      <div className="px-5 pb-4 text-[10px] text-kertas/40">© {new Date().getFullYear()} Bill Van Ricardo Zalukhu · github.com/bills1912</div>
    </div>
  );
}

export default function Tata() {
  const [buka, setBuka] = useState(false);
  const loc = useLocation();
  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[264px_1fr]">
      <aside className="sticky top-0 hidden h-svh bg-hutan lg:block"><Navigasi /></aside>
      <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-garis bg-kertas/90 px-4 py-3 backdrop-blur lg:hidden no-print">
        <button onClick={() => setBuka(true)} className="rounded-lg p-2 hover:bg-kertas-2" aria-label="Buka menu"><Menu className="size-5" /></button>
        <span className="font-display text-lg font-semibold">Auto POK</span>
      </div>
      <AnimatePresence>
        {buka && (
          <motion.div className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-tinta/40" onClick={() => setBuka(false)} />
            <motion.aside initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }} transition={{ type: 'spring', stiffness: 360, damping: 34 }} className="absolute inset-y-0 left-0 w-[280px] bg-hutan">
              <Navigasi tutup={() => setBuka(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      <main className="min-w-0 tekstur">
        <AnimatePresence mode="wait">
          <motion.div key={loc.pathname} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }} className="mx-auto max-w-[1400px] px-4 py-6 sm:px-8 sm:py-8">
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
