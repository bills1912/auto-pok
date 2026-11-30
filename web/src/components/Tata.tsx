import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Outlet, useLocation } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { bukaSatker, type SatkerRingkas } from '../pages/PilihSatker';
import { Building2, BookOpen, FileStack, History, LayoutDashboard, LogOut, Menu, PanelLeftClose, Settings, TableProperties, Wallet, X } from 'lucide-react';
import { api } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { NAMA_PERAN } from '../lib/format';
import { cx } from './ui';
import { Pilih } from './Masukan';
import Pengaman from './Pengaman';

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

/** Teks yang hilang dengan halus saat menu samping diciutkan */
function Teks({ ciut, children, className }: { ciut?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {!ciut && (
        <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0, transition: { delay: 0.08 } }} exit={{ opacity: 0, x: -6, transition: { duration: 0.08 } }}
          className={cx('whitespace-nowrap', className)}>{children}</motion.span>
      )}
    </AnimatePresence>
  );
}

/** Keterangan kecil yang muncul di sebelah ikon saat menu diciutkan */
function Tip({ teks, aktif, children }: { teks: string; aktif: boolean; children: React.ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const tampilkan = () => { const r = ref.current?.getBoundingClientRect(); if (r) setPos({ x: r.right + 12, y: r.top + r.height / 2 }); };
  return (
    <div ref={ref} onPointerEnter={tampilkan} onPointerLeave={() => setPos(null)} onFocus={tampilkan} onBlur={() => setPos(null)}>
      {children}
      {createPortal(
        <AnimatePresence>
          {aktif && pos && (
            <motion.div initial={{ opacity: 0, x: -6, scale: 0.95 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: -4 }} transition={{ duration: 0.12 }}
              style={{ position: 'fixed', left: pos.x, top: pos.y, translateY: '-50%' }}
              className="pointer-events-none z-[90] rounded-lg bg-tinta px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-kertas shadow-lg">
              {teks}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

function Navigasi({ tutup, ciut, alihCiut }: { tutup?: () => void; ciut?: boolean; alihCiut?: () => void }) {
  const { user, keluar } = useSesi();
  const { tahun, setTahun } = useTahun();
  const v = useQuery({ queryKey: ['versi', tahun], queryFn: () => api<{ daftarTahun: number[] }>(`/versi?tahun=${tahun}`) });
  const daftarTahun = Array.from(new Set([...(v.data?.daftarTahun ?? []), tahun])).sort((a, b) => b - a);
  return (
    <div className="flex h-full flex-col overflow-x-hidden">
      <div className={cx('flex items-center gap-3 pt-6 pb-5 transition-[padding]', ciut ? 'px-[18px]' : 'px-5')}>
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-kertas/10 text-kertas">
          <svg viewBox="0 0 64 64" className="size-6"><path d="M18 44V20h18a8 8 0 0 1 0 16H26" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="44" cy="46" r="5" fill="#d9a441" /></svg>
        </div>
        <Teks ciut={ciut} className="flex-1">
          <span className="block font-display text-xl font-semibold text-kertas leading-none">Auto POK</span>
          <span className="mt-1 block text-[11px] text-kertas/60">Tahun anggaran</span>
        </Teks>
        {tutup && <button onClick={tutup} className="rounded-lg p-2 text-kertas/70 hover:bg-kertas/10" aria-label="Tutup menu"><X className="size-5" /></button>}
      </div>
      <KartuSatker ciut={ciut} alihCiut={alihCiut} />
      <div className={cx('pb-4', ciut ? 'px-3' : 'px-5')}>
        {ciut ? (
          <Tip teks={`Tahun anggaran ${tahun} — klik untuk mengganti`} aktif>
            <button onClick={alihCiut} className="h-10 w-full rounded-xl border border-kertas/15 bg-kertas/10 text-xs font-bold text-kertas hover:bg-kertas/15">{tahun}</button>
          </Tip>
        ) : (
          <Pilih gelap nilai={tahun} ubah={setTahun} ariaLabel="Pilih tahun anggaran" opsi={daftarTahun.map((t) => ({ nilai: t, label: `T.A. ${t}`, teks: String(t) }))} />
        )}
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {MENU.filter((m) => !m.peran || m.peran.includes(user!.peran)).map((m) => (
          <Tip key={m.ke} teks={m.label} aktif={!!ciut}>
            <NavLink to={m.ke} end={m.ke === '/'} onClick={tutup} aria-label={m.label}
              className={({ isActive }) => cx('relative flex h-11 items-center gap-3 rounded-xl px-[15px] text-[14px] font-medium transition-colors',
                isActive ? 'text-hutan' : 'text-kertas/75 hover:bg-kertas/10 hover:text-kertas')}>
              {({ isActive }) => (<>
                {isActive && <motion.span layoutId="menu-aktif" className="absolute inset-0 rounded-xl bg-kertas shadow" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <m.ikon className="relative size-[18px] shrink-0" />
                <Teks ciut={ciut} className="relative">{m.label}</Teks>
              </>)}
            </NavLink>
          </Tip>
        ))}
      </nav>
      {alihCiut && (
        <div className="px-3 pb-2">
          <Tip teks="Lebarkan menu" aktif={!!ciut}>
            <button onClick={alihCiut} aria-label={ciut ? 'Lebarkan menu' : 'Ciutkan menu'} aria-expanded={!ciut}
              className="flex h-10 w-full items-center gap-3 rounded-xl px-[15px] text-[13px] font-medium text-kertas/60 transition-colors hover:bg-kertas/10 hover:text-kertas">
              <motion.span animate={{ rotate: ciut ? 180 : 0 }} transition={{ type: 'spring', stiffness: 400, damping: 28 }} className="shrink-0"><PanelLeftClose className="size-[18px]" /></motion.span>
              <Teks ciut={ciut}>Ciutkan menu</Teks>
            </button>
          </Tip>
        </div>
      )}
      <div className={cx('m-3 mt-1 rounded-2xl bg-kertas/10', ciut ? 'p-1.5' : 'p-3')}>
        <div className={cx('flex items-center gap-3', ciut && 'flex-col gap-1.5')}>
          <Tip teks={`${user!.nama} · ${NAMA_PERAN[user!.peran]}`} aktif={!!ciut}>
            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-kuningan font-bold text-white">{user!.nama.slice(0, 1).toUpperCase()}</div>
          </Tip>
          {!ciut && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-kertas">{user!.nama}</div>
              <div className="truncate text-[11px] text-kertas/60">{NAMA_PERAN[user!.peran]} · {user!.username}</div>
            </div>
          )}
          <Tip teks="Keluar" aktif={!!ciut}>
            <motion.button whileTap={{ scale: 0.9 }} onClick={() => keluar()} className="rounded-lg p-2 text-kertas/70 hover:bg-kertas/10 hover:text-kertas" title={ciut ? undefined : 'Keluar'} aria-label="Keluar"><LogOut className="size-4" /></motion.button>
          </Tip>
        </div>
      </div>
      <div className={cx('pb-4 text-[10px] text-kertas/40', ciut ? 'px-0 text-center' : 'px-5')} title="Bill Van Ricardo Zalukhu · github.com/bills1912">
        {ciut ? '©' : <>© {new Date().getFullYear()} Bill Van Ricardo Zalukhu · github.com/bills1912</>}
      </div>
    </div>
  );
}

/** Nama satker yang sedang dibuka. Akun master dapat berpindah satker dari sini. */
function KartuSatker({ ciut, alihCiut }: { ciut?: boolean; alihCiut?: () => void }) {
  const { user, satker, segarkan } = useSesi();
  const qc = useQueryClient();
  const daftar = useQuery({ queryKey: ['daftar-satker'], enabled: !!user?.master, queryFn: () => api<SatkerRingkas[]>('/satker') });
  if (!satker) return null;
  const ganti = async (id: number) => { if (id === satker.id) return; await bukaSatker(id); qc.clear(); await segarkan(); };
  if (ciut) {
    return (
      <div className="px-3 pb-3">
        <Tip teks={`${satker.kode} · ${satker.nama}`} aktif>
          <button onClick={user?.master ? alihCiut : undefined} className="grid h-10 w-full place-items-center rounded-xl bg-kertas/10 text-kertas" aria-label={satker.nama}><Building2 className="size-[18px]" /></button>
        </Tip>
      </div>
    );
  }
  return (
    <div className="px-5 pb-3">
      {user?.master ? (
        <Pilih gelap nilai={satker.id} ubah={ganti} ariaLabel="Ganti satker" lebarMenu={320}
          opsi={(daftar.data ?? [{ id: satker.id, kode: satker.kode, nama: satker.nama, kode_bps: '', aktif: true, jumlah_pengguna: 0, jumlah_versi: 0 }])
            .map((x) => ({ nilai: x.id, teks: x.nama, label: <span className="flex items-center gap-2 truncate"><Building2 className="size-4 shrink-0 opacity-70" /><span className="truncate">{x.nama}</span></span>, keterangan: `${x.kode}${x.kode_bps ? ' · BPS ' + x.kode_bps : ''}` }))} />
      ) : (
        <div className="flex items-center gap-2 rounded-xl bg-kertas/10 px-3 py-2 text-kertas">
          <Building2 className="size-4 shrink-0 opacity-70" />
          <div className="min-w-0"><div className="truncate text-[13px] font-semibold">{satker.nama}</div><div className="text-[10px] text-kertas/60">{satker.kode}</div></div>
        </div>
      )}
      {user?.master && <div className="mt-1.5 px-1 text-[10px] font-semibold tracking-wider text-kuningan uppercase">Mode master</div>}
    </div>
  );
}

const KUNCI_CIUT = 'autopok-menu-ciut';
const bacaCiut = () => { try { return localStorage.getItem(KUNCI_CIUT) === '1'; } catch { return false; } };

export default function Tata() {
  const [buka, setBuka] = useState(false);
  const [ciut, setCiut] = useState(bacaCiut);
  const loc = useLocation();
  const alihCiut = () => setCiut((c) => { try { localStorage.setItem(KUNCI_CIUT, c ? '0' : '1'); } catch { /* abaikan */ } return !c; });
  return (
    <div className="min-h-svh lg:flex">
      <motion.aside initial={false} animate={{ width: ciut ? 76 : 264 }} transition={{ type: 'spring', stiffness: 320, damping: 34 }}
        className="sticky top-0 z-20 hidden h-svh shrink-0 bg-hutan lg:block">
        <Navigasi ciut={ciut} alihCiut={alihCiut} />
      </motion.aside>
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
      <main className="min-w-0 flex-1 tekstur">
        {/* Animasi masuk halaman memakai CSS: selalu selesai, tidak menunggu halaman sebelumnya (mencegah halaman kosong) */}
        <div key={loc.pathname} className="animate-halaman mx-auto max-w-[1400px] px-4 py-6 sm:px-8 sm:py-8">
          <Pengaman kunci={loc.pathname}><Outlet /></Pengaman>
        </div>
      </main>
    </div>
  );
}
