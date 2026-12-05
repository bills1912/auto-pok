/** Komponen tampilan dasar yang dipakai di seluruh aplikasi. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes } from 'react';
import { useKunciGulir } from '../lib/kunciGulir';
import { AnimatePresence, motion, animate } from 'motion/react';
import { AlertTriangle, Check, Eye, EyeOff, Info, Loader2, X } from 'lucide-react';
import { bacaAngka, angkaDes, rupiah } from '../lib/format';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------- Tombol ----------
type Varian = 'utama' | 'kedua' | 'hantu' | 'bahaya' | 'emas';
const GAYA: Record<Varian, string> = {
  utama: 'bg-hutan text-kertas hover:bg-hutan-2 shadow-[0_1px_0_rgb(255_255_255/0.15)_inset,0_6px_16px_-8px_rgb(34_71_58/0.7)]',
  kedua: 'bg-kartu text-tinta border border-garis hover:border-tinta-2/40 hover:bg-white',
  hantu: 'text-tinta-2 hover:bg-kertas-2 hover:text-tinta',
  bahaya: 'bg-bata text-white hover:brightness-110',
  emas: 'bg-kuningan text-white hover:brightness-110 shadow-[0_6px_16px_-8px_rgb(184_134_47/0.8)]',
};
export function Tombol({ varian = 'utama', memuat, ikon, className, children, kecil, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { varian?: Varian; memuat?: boolean; ikon?: ReactNode; kecil?: boolean }) {
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      whileHover={{ y: -1 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      className={cx('inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none select-none',
        kecil ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm', GAYA[varian], className)}
      disabled={memuat || p.disabled}
      {...(p as any)}
    >
      {memuat ? <Loader2 className="size-4 animate-spin" /> : ikon}
      {children}
    </motion.button>
  );
}

export function Kartu({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  const adaLatar = /(^|\s)bg-/.test(className ?? '');
  return <div className={cx('rounded-2xl border border-garis shadow-[0_1px_2px_rgb(29_43_36/0.04),0_12px_32px_-24px_rgb(29_43_36/0.25)]', !adaLatar && 'bg-kartu', className)} {...p}>{children}</div>;
}

export function Lencana({ warna = 'abu', children, className }: { warna?: 'abu' | 'hijau' | 'emas' | 'merah' | 'ungu' | 'biru'; children: ReactNode; className?: string }) {
  const g = { abu: 'bg-kertas-2 text-tinta-2', hijau: 'bg-daun-muda text-daun', emas: 'bg-kuningan-muda text-[#8a6320]', merah: 'bg-bata-muda text-bata', ungu: 'bg-ungu-muda text-ungu', biru: 'bg-hutan-muda text-hutan' }[warna];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', g, className)}>{children}</span>;
}

export function Judul({ judul, sub, aksi }: { judul: string; sub?: ReactNode; aksi?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <motion.h1 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="font-display text-[30px] leading-tight font-semibold tracking-tight">{judul}</motion.h1>
        {sub && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.08 }} className="mt-1 text-sm text-tinta-2">{sub}</motion.div>}
      </div>
      {aksi && <motion.div initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} className="flex flex-wrap items-center gap-2">{aksi}</motion.div>}
    </div>
  );
}

export function Memuat({ teks = 'Memuat…' }: { teks?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-tinta-2">
      <div className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <motion.span key={i} className="block size-2.5 rounded-full bg-hutan"
            animate={{ y: [0, -8, 0], opacity: [0.4, 1, 0.4] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />
        ))}
      </div>
      <span className="text-sm">{teks}</span>
    </div>
  );
}

export function Kosong({ ikon, judul, teks, aksi }: { ikon: ReactNode; judul: string; teks?: ReactNode; aksi?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center text-center py-16 px-6">
      <motion.div animate={{ rotate: [0, -6, 6, 0] }} transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 2 }}
        className="mb-4 grid size-16 place-items-center rounded-2xl bg-kertas-2 text-hutan">{ikon}</motion.div>
      <h3 className="font-display text-xl font-semibold">{judul}</h3>
      {teks && <p className="mt-1 max-w-md text-sm text-tinta-2">{teks}</p>}
      {aksi && <div className="mt-5 flex flex-wrap justify-center gap-2">{aksi}</div>}
    </motion.div>
  );
}

// ---------- Angka yang "berhitung" ----------
export function Hitung({ nilai, format = rupiah, className }: { nilai: number; format?: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const lalu = useRef(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const c = animate(lalu.current, nilai, { duration: 0.9, ease: [0.2, 0.8, 0.2, 1], onUpdate: (v) => { el.textContent = format(v); } });
    lalu.current = nilai;
    return () => c.stop();
  }, [nilai, format]);
  return <span ref={ref} className={cx('angka', className)}>{format(0)}</span>;
}

// ---------- Input ----------
export function Isian({ label, bantuan, className, sandi, ...p }: InputHTMLAttributes<HTMLInputElement> & { label?: string; bantuan?: ReactNode; sandi?: boolean }) {
  const [lihat, setLihat] = useState(false);
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1.5 block text-[13px] font-semibold text-tinta">{label}</span>}
      <div className="relative">
        <input {...p} type={sandi ? (lihat ? 'text' : 'password') : p.type}
          className={cx('h-11 w-full rounded-xl border border-garis bg-white px-3.5 text-[15px] outline-none transition focus:border-hutan focus:ring-4 focus:ring-hutan/10 disabled:bg-kertas-2', sandi && 'pr-11')} />
        {sandi && (
          <motion.button type="button" whileTap={{ scale: 0.85 }} onClick={() => setLihat(!lihat)}
            className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-tinta-2 hover:bg-kertas-2 hover:text-tinta"
            aria-label={lihat ? 'Sembunyikan password' : 'Tampilkan password'} title={lihat ? 'Sembunyikan' : 'Tampilkan'}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={lihat ? 'a' : 'b'} initial={{ opacity: 0, rotate: -45, scale: 0.6 }} animate={{ opacity: 1, rotate: 0, scale: 1 }} exit={{ opacity: 0, rotate: 45, scale: 0.6 }} transition={{ duration: 0.15 }}>
                {lihat ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        )}
      </div>
      {bantuan && <span className="mt-1 block text-xs text-tinta-2">{bantuan}</span>}
    </label>
  );
}

/** Isian angka dengan pemisah ribuan otomatis (1.234.567). */
export function IsianAngka({ label, nilai, ubah, desimal, bantuan, className, autoFocus, disabled, awalan }:
  { label?: string; nilai: number | null; ubah: (n: number | null) => void; desimal?: boolean; bantuan?: ReactNode; className?: string; autoFocus?: boolean; disabled?: boolean; awalan?: string }) {
  const [teks, setTeks] = useState(nilai === null ? '' : desimal ? angkaDes(nilai) : rupiah(nilai));
  const fokus = useRef(false);
  useEffect(() => { if (!fokus.current) setTeks(nilai === null ? '' : desimal ? angkaDes(nilai) : rupiah(nilai)); }, [nilai, desimal]);
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1.5 block text-[13px] font-semibold">{label}</span>}
      <div className="flex h-11 items-center rounded-xl border border-garis bg-white transition focus-within:border-hutan focus-within:ring-4 focus-within:ring-hutan/10">
        {awalan && <span className="pl-3.5 text-sm text-tinta-2">{awalan}</span>}
        <input
          inputMode="decimal" autoFocus={autoFocus} disabled={disabled} value={teks}
          onFocus={() => { fokus.current = true; }}
          onBlur={() => { fokus.current = false; const n = bacaAngka(teks); setTeks(n === null ? '' : desimal ? angkaDes(n) : rupiah(n)); }}
          onChange={(e) => {
            const v = e.target.value.replace(desimal ? /[^\d.,]/g : /[^\d.]/g, '');
            const n = bacaAngka(v);
            if (!desimal && n !== null) setTeks(rupiah(n)); else setTeks(v);
            ubah(n);
          }}
          className="angka h-full w-full min-w-0 rounded-xl bg-transparent px-3.5 text-right text-[15px] outline-none"
        />
      </div>
      {bantuan && <span className="mt-1 block text-xs text-tinta-2">{bantuan}</span>}
    </label>
  );
}

// ---------- Jendela (modal) ----------
export function Jendela({ buka, tutup, judul, children, lebar = 'max-w-lg', kaki }:
  { buka: boolean; tutup: () => void; judul?: ReactNode; children: ReactNode; lebar?: string; kaki?: ReactNode }) {
  useKunciGulir(buka);
  useEffect(() => {
    if (!buka) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') tutup(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [buka, tutup]);
  return (
    <AnimatePresence>
      {buka && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }}>
          <motion.div className="absolute inset-0 bg-tinta/35 backdrop-blur-[3px]" onClick={tutup} />
          <motion.div role="dialog" aria-modal="true"
            initial={{ opacity: 0, y: 40, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className={cx('relative flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-kartu shadow-2xl sm:rounded-3xl', lebar)}>
            {judul && (
              <div className="flex items-center justify-between gap-4 border-b border-garis px-6 py-4">
                <h2 className="font-display text-xl font-semibold">{judul}</h2>
                <button onClick={tutup} className="grid size-9 place-items-center rounded-full text-tinta-2 hover:bg-kertas-2" aria-label="Tutup"><X className="size-5" /></button>
              </div>
            )}
            <div className="overflow-y-auto px-6 py-5">{children}</div>
            {kaki && <div className="flex flex-wrap justify-end gap-2 border-t border-garis px-6 py-4">{kaki}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---------- Notifikasi & konfirmasi ----------
type Notif = { id: number; jenis: 'ok' | 'galat' | 'info'; teks: string };
type KonfirmasiOpsi = { judul: string; teks: ReactNode; ya?: string; bahaya?: boolean };
const Ctx = createContext<{ beri: (t: string, j?: Notif['jenis']) => void; tanya: (o: KonfirmasiOpsi) => Promise<boolean> }>(null!);
export const useNotif = () => useContext(Ctx);

export function PenyediaNotif({ children }: { children: ReactNode }) {
  const [daftar, setDaftar] = useState<Notif[]>([]);
  const [konf, setKonf] = useState<(KonfirmasiOpsi & { jawab: (b: boolean) => void }) | null>(null);
  const beri = useCallback((teks: string, jenis: Notif['jenis'] = 'ok') => {
    const id = Date.now() + Math.random();
    setDaftar((d) => [...d.slice(-3), { id, jenis, teks }]);
    setTimeout(() => setDaftar((d) => d.filter((x) => x.id !== id)), jenis === 'galat' ? 6500 : 3800);
  }, []);
  const tanya = useCallback((o: KonfirmasiOpsi) => new Promise<boolean>((res) => setKonf({ ...o, jawab: res })), []);
  const jawab = (b: boolean) => { konf?.jawab(b); setKonf(null); };
  return (
    <Ctx.Provider value={{ beri, tanya }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:right-6 sm:left-auto sm:items-end">
        <AnimatePresence>
          {daftar.map((n) => (
            <motion.div key={n.id} layout initial={{ opacity: 0, y: 24, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className={cx('pointer-events-auto flex max-w-sm items-start gap-3 rounded-2xl px-4 py-3 text-sm font-medium shadow-xl',
                n.jenis === 'ok' && 'bg-hutan text-kertas', n.jenis === 'galat' && 'bg-bata text-white', n.jenis === 'info' && 'bg-tinta text-kertas')}>
              <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.1, type: 'spring' }} className="mt-0.5">
                {n.jenis === 'ok' ? <Check className="size-4" /> : n.jenis === 'galat' ? <AlertTriangle className="size-4" /> : <Info className="size-4" />}
              </motion.span>
              <span>{n.teks}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Jendela buka={!!konf} tutup={() => jawab(false)} judul={konf?.judul} lebar="max-w-md"
        kaki={<><Tombol varian="kedua" onClick={() => jawab(false)}>Batal</Tombol><Tombol varian={konf?.bahaya ? 'bahaya' : 'utama'} onClick={() => jawab(true)} autoFocus>{konf?.ya ?? 'Ya, lanjutkan'}</Tombol></>}>
        <div className="text-[15px] leading-relaxed text-tinta-2">{konf?.teks}</div>
      </Jendela>
    </Ctx.Provider>
  );
}

/** Animasi masuk berurutan untuk daftar */
export const urut = (i: number) => ({ initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: Math.min(i, 12) * 0.04, type: 'spring' as const, stiffness: 300, damping: 28 } });
