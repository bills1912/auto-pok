/** Tabel pohon POK (Program → Kegiatan → … → Detail) yang bisa dibuka-tutup dan dicari. */
import { memo, useMemo, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Lock, Plus, Search, X } from 'lucide-react';
import type { Item, Level } from '../lib/api';
import { angkaDes, NAMA_LEVEL, rupiah, URUTAN_LEVEL } from '../lib/format';
import { cx, Lencana } from './ui';

export interface InfoBanding { status: 'tetap' | 'ubah' | 'baru' | 'hapus'; semula: number | null; volume: number | null; harga: number | null; uraian?: string }

const GAYA_LEVEL: Record<Level, string> = {
  program: 'bg-hutan-muda/70 font-bold text-hutan',
  kegiatan: 'bg-kertas-2/70 font-bold',
  kro: 'font-semibold',
  ro: 'font-semibold',
  komponen: 'font-semibold text-tinta/90',
  subkomponen: 'text-tinta-2',
  akun: 'font-semibold text-hutan-2',
  detail: '',
};

const TANDA_STATUS: Record<string, { warna: 'hijau' | 'emas' | 'merah'; teks: string }> = {
  baru: { warna: 'hijau', teks: 'Baru' }, ubah: { warna: 'emas', teks: 'Berubah' }, hapus: { warna: 'merah', teks: 'Dihapus' },
};

interface Props {
  items: Item[];
  banding?: Map<string, InfoBanding> | null;
  dapatUbah?: boolean;
  pilihId?: number | null;
  kilauId?: number | null;
  onPilih?: (it: Item) => void;
  onTambah?: (induk: Item | null) => void;
  kolomEkstra?: { judul: string; lebar: string; isi: (it: Item) => ReactNode };
  awalBuka?: Level;
  hanyaBerubah?: boolean;
  toolbarKanan?: ReactNode;
}

export default function PohonPok({ items, banding, dapatUbah, pilihId, kilauId, onPilih, onTambah, kolomEkstra, awalBuka = 'komponen', hanyaBerubah, toolbarKanan }: Props) {
  const [tutup, setTutup] = useState<Set<number>>(() => new Set(items.filter((i) => URUTAN_LEVEL.indexOf(i.level) >= URUTAN_LEVEL.indexOf(awalBuka)).map((i) => i.id)));
  const [cari, setCari] = useState('');

  const induk = useMemo(() => new Map(items.map((i) => [i.id, i.parent_id])), [items]);
  const punyaAnak = useMemo(() => { const s = new Set<number>(); for (const i of items) if (i.parent_id !== null) s.add(i.parent_id); return s; }, [items]);

  const terlihat = useMemo(() => {
    const q = cari.trim().toLowerCase();
    let cocok: Set<number> | null = null;
    const tandai = (s: Set<number>, id: number) => { let p = induk.get(id) ?? null; while (p !== null) { s.add(p); p = induk.get(p) ?? null; } s.add(id); };
    if (q) {
      cocok = new Set<number>();
      for (const i of items) if (i.uraian.toLowerCase().includes(q) || i.kode.toLowerCase().includes(q)) tandai(cocok, i.id);
    }
    if (hanyaBerubah && banding) {
      const s = new Set<number>();
      for (const i of items) { const b = banding.get(i.item_key); if (b && b.status !== 'tetap') tandai(s, i.id); }
      cocok = cocok ? new Set([...cocok].filter((x) => s.has(x))) : s;
    }
    const out: Item[] = [];
    let lewatiSampai = -1;
    for (const it of items) {
      if (lewatiSampai >= 0) { if (it.depth > lewatiSampai) continue; lewatiSampai = -1; }
      if (cocok && !cocok.has(it.id)) continue;
      out.push(it);
      if (!cocok && tutup.has(it.id)) lewatiSampai = it.depth;
    }
    return out;
  }, [items, tutup, cari, induk, hanyaBerubah, banding]);

  const bukaSampai = (lv: Level | 'semua' | 'tutup') => {
    if (lv === 'semua') return setTutup(new Set());
    if (lv === 'tutup') return setTutup(new Set(items.filter((i) => i.level === 'program').map((i) => i.id)));
    const idx = URUTAN_LEVEL.indexOf(lv);
    setTutup(new Set(items.filter((i) => URUTAN_LEVEL.indexOf(i.level) >= idx).map((i) => i.id)));
  };
  const alih = (id: number) => setTutup((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const adaBanding = !!banding;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 no-print">
        <div className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-garis bg-white px-3 focus-within:border-hutan focus-within:ring-4 focus-within:ring-hutan/10 sm:max-w-sm">
          <Search className="size-4 text-tinta-2" />
          <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari kode atau uraian…" className="h-full w-full bg-transparent text-sm outline-none" />
          {cari && <button onClick={() => setCari('')} aria-label="Hapus pencarian"><X className="size-4 text-tinta-2" /></button>}
        </div>
        <div className="flex items-center rounded-xl border border-garis bg-white p-1 text-[12px] font-semibold">
          <span className="px-2 text-tinta-2">Buka s.d.</span>
          {(['kegiatan', 'ro', 'komponen', 'akun'] as Level[]).map((lv) => (
            <button key={lv} onClick={() => bukaSampai(lv)} className="rounded-lg px-2.5 py-1.5 hover:bg-kertas-2">{NAMA_LEVEL[lv]}</button>
          ))}
          <button onClick={() => bukaSampai('semua')} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-kertas-2" title="Buka semua"><ChevronsUpDown className="size-3.5" />Semua</button>
          <button onClick={() => bukaSampai('tutup')} className="rounded-lg px-2 py-1.5 hover:bg-kertas-2" title="Tutup semua" aria-label="Tutup semua"><ChevronsDownUp className="size-3.5" /></button>
        </div>
        <div className="ml-auto flex items-center gap-2">{toolbarKanan}</div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-garis bg-kartu">
        <table className={cx('w-full border-collapse text-[13px]', kolomEkstra ? 'min-w-[1320px]' : 'min-w-[980px]')}>
          <thead className="sticky top-0 z-10">
            <tr className="bg-hutan text-left text-[11px] font-bold tracking-wide text-kertas uppercase">
              <th className="w-[150px] px-3 py-3">Kode</th>
              <th className="px-3 py-3">Uraian</th>
              <th className="w-[80px] px-3 py-3 text-right">Volume</th>
              <th className="w-[80px] px-3 py-3">Satuan</th>
              <th className="w-[120px] px-3 py-3 text-right">Harga Satuan</th>
              {adaBanding && <th className="w-[130px] px-3 py-3 text-right text-kertas/70">Semula</th>}
              <th className="w-[140px] px-3 py-3 text-right">{adaBanding ? 'Menjadi' : 'Jumlah Biaya'}</th>
              {adaBanding && <th className="w-[120px] px-3 py-3 text-right">Selisih</th>}
              {kolomEkstra && <th className={cx('px-3 py-3', kolomEkstra.lebar)}>{kolomEkstra.judul}</th>}
              {dapatUbah && <th className="w-[44px]" />}
            </tr>
          </thead>
          <tbody>
            {terlihat.map((it, i) => (
              <Baris key={it.id} it={it} i={i} b={banding?.get(it.item_key)} adaBanding={adaBanding} dapatUbah={dapatUbah}
                terbuka={!tutup.has(it.id) || !!cari} punyaAnak={punyaAnak.has(it.id)} dipilih={pilihId === it.id} kilau={kilauId === it.id}
                alih={alih} onPilih={onPilih} onTambah={onTambah} kolomEkstra={kolomEkstra} />
            ))}
            {!terlihat.length && (
              <tr><td colSpan={10} className="px-4 py-12 text-center text-tinta-2">{cari ? `Tidak ada baris yang cocok dengan “${cari}”.` : 'Belum ada rincian.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {dapatUbah && onTambah && (
        <button onClick={() => onTambah(null)} className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-hutan hover:bg-hutan-muda no-print">
          <Plus className="size-4" /> Tambah Program
        </button>
      )}
    </div>
  );
}

const Baris = memo(function Baris({ it, i, b, adaBanding, dapatUbah, terbuka, punyaAnak, dipilih, kilau, alih, onPilih, onTambah, kolomEkstra }: {
  it: Item; i: number; b?: InfoBanding; adaBanding: boolean; dapatUbah?: boolean; terbuka: boolean; punyaAnak: boolean; dipilih: boolean; kilau: boolean;
  alih: (id: number) => void; onPilih?: (it: Item) => void; onTambah?: (it: Item) => void; kolomEkstra?: Props['kolomEkstra'];
}) {
  const detail = it.level === 'detail';
  const selisih = b ? it.jumlah - (b.semula ?? 0) : 0;
  const tanda = b && b.status !== 'tetap' ? TANDA_STATUS[b.status] : null;
  return (
    <tr onClick={() => (detail || dapatUbah ? onPilih?.(it) : punyaAnak && alih(it.id))}
      style={{ animationDelay: `${Math.min(i, 30) * 12}ms` }}
      className={cx('group animate-masuk border-b border-garis/70 transition-colors', GAYA_LEVEL[it.level],
        (onPilih && (detail || dapatUbah)) || punyaAnak ? 'cursor-pointer' : '', dipilih ? '!bg-kuningan-muda' : 'hover:bg-kuningan-muda/40', kilau && 'animate-kilau',
        b?.status === 'baru' && 'shadow-[inset_3px_0_0_var(--color-daun)]', b?.status === 'ubah' && 'shadow-[inset_3px_0_0_var(--color-kuningan)]')}>
      <td className="px-3 py-2 align-top whitespace-nowrap">
        <div className="flex items-center" style={{ paddingLeft: it.depth * 12 }}>
          {punyaAnak ? (
            <button onClick={(e) => { e.stopPropagation(); alih(it.id); }} className="-ml-1 mr-1 grid size-5 place-items-center rounded hover:bg-tinta/10" aria-label={terbuka ? 'Tutup' : 'Buka'}>
              <motion.span animate={{ rotate: terbuka ? 90 : 0 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }}><ChevronRight className="size-3.5" /></motion.span>
            </button>
          ) : <span className="mr-1 w-4" />}
          <span className="angka">{detail ? '–' : it.kode}</span>
        </div>
      </td>
      <td className="px-3 py-2 align-top">
        <div className="flex flex-wrap items-start gap-1.5">
          <span className={cx(detail && 'text-tinta')}>{it.uraian}</span>
          {it.blokir && <Lencana warna="ungu"><Lock className="size-3" />Blokir</Lencana>}
          {it.sifat && it.level === 'komponen' && <Lencana>{it.sifat === 'U' ? 'Utama' : it.sifat === 'P' ? 'Penunjang' : it.sifat}</Lencana>}
          {tanda && <Lencana warna={tanda.warna}>{tanda.teks}</Lencana>}
        </div>
        {it.keterangan && !detail && <div className="mt-0.5 text-[11px] font-normal text-tinta-2">{it.keterangan}{it.sumber_dana ? ` · ${it.sumber_dana}` : ''}</div>}
        {b?.status === 'ubah' && detail && b.uraian && b.uraian !== it.uraian && <div className="mt-0.5 text-[11px] font-normal text-tinta-2 line-through">{b.uraian}</div>}
      </td>
      <td className="px-3 py-2 text-right align-top angka">
        {detail ? <>{b?.status === 'ubah' && b.volume !== it.volume && <div className="text-[11px] text-tinta-2 line-through">{angkaDes(b.volume)}</div>}{angkaDes(it.volume)}</> : (it.level === 'kro' || it.level === 'ro') ? angkaDes(it.volume) : ''}
      </td>
      <td className="px-3 py-2 align-top text-tinta-2">{detail || it.level === 'kro' || it.level === 'ro' ? it.satuan : ''}</td>
      <td className="px-3 py-2 text-right align-top angka">
        {detail && <>{b?.status === 'ubah' && b.harga !== it.harga && <div className="text-[11px] text-tinta-2 line-through">{rupiah(b.harga)}</div>}{rupiah(it.harga)}</>}
      </td>
      {adaBanding && <td className="px-3 py-2 text-right align-top text-tinta-2 angka">{b?.semula != null ? rupiah(b.semula) : '–'}</td>}
      <td className="px-3 py-2 text-right align-top angka">{rupiah(it.jumlah)}</td>
      {adaBanding && <td className={cx('px-3 py-2 text-right align-top angka', selisih > 0 && 'text-daun', selisih < 0 && 'text-bata')}>{selisih ? (selisih > 0 ? '+' : '') + rupiah(selisih) : ''}</td>}
      {kolomEkstra && <td className="px-3 py-2 align-top" onClick={(e) => e.stopPropagation()}>{kolomEkstra.isi(it)}</td>}
      {dapatUbah && (
        <td className="px-1 py-1.5 align-top">
          {!detail && onTambah && (
            <motion.button whileTap={{ scale: 0.85 }} onClick={(e) => { e.stopPropagation(); onTambah(it); }}
              title={`Tambah ${NAMA_LEVEL[URUTAN_LEVEL[URUTAN_LEVEL.indexOf(it.level) + 1]]}`}
              className="grid size-7 place-items-center rounded-lg text-hutan opacity-0 transition group-hover:opacity-100 hover:bg-hutan-muda focus:opacity-100">
              <Plus className="size-4" />
            </motion.button>
          )}
        </td>
      )}
    </tr>
  );
});
