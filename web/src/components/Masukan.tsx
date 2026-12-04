/**
 * Komponen isian custom yang mengikuti tema aplikasi (pengganti select, checkbox,
 * isian angka tahun, dan datalist bawaan browser).
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Minus, Plus } from 'lucide-react';
import { cx } from './ui';

/* ---------- Posisi melayang (tidak terpotong tabel/kontainer) ---------- */
function usePosisi(buka: boolean, ref: React.RefObject<HTMLElement | null>, tinggiMaks: number, lebarDiminta?: number) {
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number; maxH: number } | null>(null);
  useLayoutEffect(() => {
    if (!buka || !ref.current) return;
    const hitung = () => {
      const r = ref.current!.getBoundingClientRect();
      const bawah = window.innerHeight - r.bottom - 8;
      const atas = r.top - 8;
      const keAtas = bawah < Math.min(tinggiMaks, 220) && atas > bawah;
      // Lebar menu tidak boleh melebihi layar, dan menu selalu digeser agar utuh di dalam layar
      // (termasuk saat lebarMenu lebih lebar dari tombolnya, mis. di panel samping kanan).
      const width = Math.min(Math.max(r.width, lebarDiminta ?? 0, 180), window.innerWidth - 16);
      // Tombol di sisi kanan layar: rata kanan dengan tombol, bukan menempel ke tepi layar
      const awal = r.left + width > window.innerWidth - 8 ? r.right - width : r.left;
      const left = Math.max(8, Math.min(awal, window.innerWidth - width - 8));
      setPos(keAtas
        ? { left, bottom: window.innerHeight - r.top + 6, width, maxH: Math.min(tinggiMaks, atas) }
        : { left, top: r.bottom + 6, width, maxH: Math.min(tinggiMaks, bawah) });
    };
    hitung();
    window.addEventListener('resize', hitung);
    window.addEventListener('scroll', hitung, true);
    return () => { window.removeEventListener('resize', hitung); window.removeEventListener('scroll', hitung, true); };
  }, [buka, ref, tinggiMaks, lebarDiminta]);
  return pos;
}

function useKlikLuar(aktif: boolean, refs: React.RefObject<HTMLElement | null>[], tutup: () => void) {
  useEffect(() => {
    if (!aktif) return;
    const h = (e: PointerEvent) => { if (!refs.some((r) => r.current?.contains(e.target as Node))) tutup(); };
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, [aktif, refs, tutup]);
}

/* ---------- Pilih (pengganti <select>) ---------- */
export interface OpsiPilih<T extends string | number> { nilai: T; label: ReactNode; teks?: string; keterangan?: ReactNode; lencana?: ReactNode }

export function Pilih<T extends string | number>({ nilai, ubah, opsi, label, placeholder = 'Pilih…', disabled, gelap, kecil, className, lebarMenu, ariaLabel }: {
  nilai: T | null; ubah: (v: T) => void; opsi: OpsiPilih<T>[]; label?: string; placeholder?: string; disabled?: boolean;
  gelap?: boolean; kecil?: boolean; className?: string; lebarMenu?: number; ariaLabel?: string;
}) {
  const [buka, setBuka] = useState(false);
  const [sorot, setSorot] = useState(0);
  const tombol = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const pos = usePosisi(buka, tombol, 320, lebarMenu);
  const dipilih = opsi.find((o) => o.nilai === nilai);
  const ketikan = useRef({ teks: '', waktu: 0 });
  useKlikLuar(buka, [tombol, menu], () => setBuka(false));

  useEffect(() => { if (buka) setSorot(Math.max(0, opsi.findIndex((o) => o.nilai === nilai))); }, [buka, opsi, nilai]);
  useEffect(() => { if (buka) menu.current?.querySelector<HTMLElement>(`[data-i="${sorot}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sorot, buka]);

  const pilih = (v: T) => { ubah(v); setBuka(false); tombol.current?.focus(); };
  const tombolKey = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key) && !buka) { e.preventDefault(); setBuka(true); return; }
    if (!buka) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSorot((s) => Math.min(opsi.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSorot((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setSorot(0); }
    else if (e.key === 'End') { e.preventDefault(); setSorot(opsi.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (opsi[sorot]) pilih(opsi[sorot].nilai); }
    else if (e.key === 'Escape') { e.stopPropagation(); setBuka(false); }
    else if (e.key === 'Tab') setBuka(false);
    else if (e.key.length === 1) {
      const k = ketikan.current; const now = Date.now();
      k.teks = (now - k.waktu > 700 ? '' : k.teks) + e.key.toLowerCase(); k.waktu = now;
      const i = opsi.findIndex((o) => String(o.teks ?? o.label).toLowerCase().startsWith(k.teks));
      if (i >= 0) setSorot(i);
    }
  };

  return (
    <div className={cx('block', className)}>
      {label && <span className="mb-1.5 block text-[13px] font-semibold">{label}</span>}
      <button ref={tombol} type="button" disabled={disabled} onClick={() => setBuka(!buka)} onKeyDown={tombolKey}
        aria-haspopup="listbox" aria-expanded={buka} aria-controls={id} aria-label={ariaLabel ?? label}
        className={cx('group flex w-full items-center gap-2 rounded-xl border text-left font-semibold transition outline-none disabled:cursor-not-allowed disabled:opacity-60',
          kecil ? 'h-8 px-2.5 text-[13px]' : 'h-10 px-3 text-sm',
          gelap ? 'border-kertas/15 bg-kertas/10 text-kertas hover:bg-kertas/15 focus-visible:ring-2 focus-visible:ring-kuningan'
            : cx('border-garis bg-white text-tinta hover:border-tinta-2/40 focus-visible:border-hutan focus-visible:ring-4 focus-visible:ring-hutan/10', buka && 'border-hutan ring-4 ring-hutan/10'))}>
        <span className={cx('min-w-0 flex-1 truncate', !dipilih && (gelap ? 'text-kertas/60' : 'font-normal text-tinta-2'))}>{dipilih ? dipilih.label : placeholder}</span>
        <motion.span animate={{ rotate: buka ? 180 : 0 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }}>
          <ChevronDown className={cx('size-4', gelap ? 'text-kertas/70' : 'text-tinta-2')} />
        </motion.span>
      </button>
      {createPortal(
        <AnimatePresence>
          {buka && pos && (
            <motion.div ref={menu} id={id} role="listbox" aria-activedescendant={`${id}-${sorot}`}
              initial={{ opacity: 0, y: pos.top !== undefined ? -6 : 6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: pos.top !== undefined ? -4 : 4, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 520, damping: 34 }}
              style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: pos.maxH, transformOrigin: pos.top !== undefined ? 'top' : 'bottom' }}
              className="z-[80] overflow-y-auto rounded-2xl border border-garis bg-kartu p-1.5 shadow-[0_20px_50px_-20px_rgb(29_43_36/0.45)]">
              {opsi.map((o, i) => {
                const aktif = o.nilai === nilai;
                return (
                  <motion.button type="button" key={String(o.nilai)} id={`${id}-${i}`} data-i={i} role="option" aria-selected={aktif}
                    initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 10) * 0.015 }}
                    onPointerEnter={() => setSorot(i)} onClick={() => pilih(o.nilai)}
                    className={cx('relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors', sorot === i ? 'bg-kertas-2' : '', aktif && 'font-semibold text-hutan')}>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">{o.label}{o.lencana}</span>
                      {o.keterangan && <span className="mt-0.5 block text-xs font-normal text-tinta-2">{o.keterangan}</span>}
                    </span>
                    <AnimatePresence>{aktif && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Check className="size-4 text-hutan" /></motion.span>}</AnimatePresence>
                  </motion.button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

/* ---------- Kotak centang ---------- */
export function Centang({ nilai, ubah, label, disabled, className }: { nilai: boolean; ubah: (b: boolean) => void; label?: ReactNode; disabled?: boolean; className?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={nilai} disabled={disabled} onClick={() => ubah(!nilai)}
      className={cx('group inline-flex items-center gap-2 text-[13px] font-semibold select-none disabled:cursor-not-allowed disabled:opacity-50', className)}>
      <motion.span animate={{ backgroundColor: nilai ? 'var(--color-hutan)' : '#ffffff', borderColor: nilai ? 'var(--color-hutan)' : 'var(--color-garis)' }}
        whileTap={{ scale: 0.85 }} className="grid size-[18px] place-items-center rounded-[6px] border-[1.5px] group-hover:border-tinta-2/50">
        <svg viewBox="0 0 16 16" className="size-3"><motion.path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="white" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
          initial={false} animate={{ pathLength: nilai ? 1 : 0 }} transition={{ duration: 0.2 }} /></svg>
      </motion.span>
      {label}
    </button>
  );
}

/* ---------- Sakelar (untuk ya/tidak) ---------- */
export function Sakelar({ nilai, ubah, disabled, warna = 'hutan', ariaLabel }: { nilai: boolean; ubah: (b: boolean) => void; disabled?: boolean; warna?: 'hutan' | 'ungu'; ariaLabel?: string }) {
  return (
    <button type="button" role="switch" aria-checked={nilai} aria-label={ariaLabel} disabled={disabled} onClick={() => ubah(!nilai)}
      className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        nilai ? (warna === 'ungu' ? 'bg-ungu' : 'bg-hutan') : 'bg-garis')}>
      <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 32 }}
        className={cx('absolute top-1 size-5 rounded-full bg-white shadow', nilai ? 'right-1' : 'left-1')} />
    </button>
  );
}

/* ---------- Pemilih tahun (pengganti input number) ---------- */
export function PilihTahun({ nilai, ubah, label, bantuan, disabled, min = 2000, max = 2100 }: { nilai: number; ubah: (n: number) => void; label?: string; bantuan?: ReactNode; disabled?: boolean; min?: number; max?: number }) {
  const [arah, setArah] = useState(1);
  const geser = (d: number) => { const n = Math.min(max, Math.max(min, nilai + d)); if (n !== nilai) { setArah(d); ubah(n); } };
  return (
    <div>
      {label && <span className="mb-1.5 block text-[13px] font-semibold">{label}</span>}
      <div className={cx('flex h-11 items-center rounded-xl border border-garis bg-white', disabled && 'bg-kertas-2 opacity-70')}>
        <motion.button type="button" whileTap={{ scale: 0.85 }} disabled={disabled || nilai <= min} onClick={() => geser(-1)} aria-label="Tahun sebelumnya"
          className="grid h-full w-11 place-items-center rounded-l-xl text-tinta-2 hover:bg-kertas-2 hover:text-tinta disabled:opacity-40"><Minus className="size-4" /></motion.button>
        <div className="relative h-full flex-1 overflow-hidden text-center">
          <AnimatePresence initial={false} custom={arah} mode="popLayout">
            <motion.span key={nilai} custom={arah} initial={{ y: arah * 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: arah * -24, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 34 }} className="absolute inset-0 grid place-items-center text-[15px] font-semibold angka">T.A. {nilai}</motion.span>
          </AnimatePresence>
        </div>
        <motion.button type="button" whileTap={{ scale: 0.85 }} disabled={disabled || nilai >= max} onClick={() => geser(1)} aria-label="Tahun berikutnya"
          className="grid h-full w-11 place-items-center rounded-r-xl text-tinta-2 hover:bg-kertas-2 hover:text-tinta disabled:opacity-40"><Plus className="size-4" /></motion.button>
      </div>
      {bantuan && <span className="mt-1 block text-xs text-tinta-2">{bantuan}</span>}
    </div>
  );
}

/* ---------- Isian dengan saran (pengganti datalist) ---------- */
export function IsianSaran({ label, nilai, ubah, saran, placeholder, disabled, maxLength }: {
  label?: string; nilai: string; ubah: (s: string) => void; saran: string[]; placeholder?: string; disabled?: boolean; maxLength?: number;
}) {
  const [buka, setBuka] = useState(false);
  const [sorot, setSorot] = useState(-1);
  const kotak = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const pos = usePosisi(buka, kotak, 240);
  useKlikLuar(buka, [kotak, menu], () => setBuka(false));
  const cocok = useMemo(() => {
    const q = nilai.trim().toLowerCase();
    return saran.filter((s) => s.toLowerCase().includes(q) && s !== nilai).slice(0, 30);
  }, [nilai, saran]);
  const pilih = (s: string) => { ubah(s); setBuka(false); setSorot(-1); };
  return (
    <div className="block">
      {label && <span className="mb-1.5 block text-[13px] font-semibold">{label}</span>}
      <div ref={kotak}>
        <input value={nilai} disabled={disabled} maxLength={maxLength} placeholder={placeholder} autoComplete="off"
          onFocus={() => setBuka(true)} onChange={(e) => { ubah(e.target.value); setBuka(true); setSorot(-1); }}
          onKeyDown={(e) => {
            if (!buka || !cocok.length) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setSorot((s) => Math.min(cocok.length - 1, s + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSorot((s) => Math.max(0, s - 1)); }
            else if (e.key === 'Enter' && sorot >= 0) { e.preventDefault(); pilih(cocok[sorot]); }
            else if (e.key === 'Escape') { e.stopPropagation(); setBuka(false); }
          }}
          className="h-11 w-full rounded-xl border border-garis bg-white px-3.5 text-[15px] outline-none transition focus:border-hutan focus:ring-4 focus:ring-hutan/10 disabled:bg-kertas-2" />
      </div>
      {createPortal(
        <AnimatePresence>
          {buka && pos && cocok.length > 0 && !disabled && (
            <motion.div ref={menu} initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 520, damping: 34 }}
              style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: pos.maxH }}
              className="z-[80] overflow-y-auto rounded-2xl border border-garis bg-kartu p-1.5 shadow-[0_20px_50px_-20px_rgb(29_43_36/0.45)]">
              <div className="px-3 pt-1 pb-1.5 text-[11px] font-semibold text-tinta-2">Satuan yang sudah dipakai</div>
              {cocok.map((s, i) => (
                <button type="button" key={s} onPointerDown={(e) => e.preventDefault()} onClick={() => pilih(s)} onPointerEnter={() => setSorot(i)}
                  className={cx('block w-full rounded-xl px-3 py-1.5 text-left text-sm', sorot === i && 'bg-kertas-2')}>{s}</button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
