import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Check, FileUp, Loader2 } from 'lucide-react';
import { api, bisaUbah, type Item } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { BULAN, bacaAngka, rupiah } from '../lib/format';
import { useTahun } from '../components/Tata';
import PohonPok from '../components/PohonPok';
import { Judul, Kartu, Kosong, Memuat, Tombol, cx, useNotif } from '../components/ui';

type Nilai = { item_key: string; bulan: number; rpd: number; realisasi: number };
/** Pemakaian anggaran yang dilaporkan aplikasi terhubung (mis. honor mitra dari Seemitra Lite) */
type Pakai = { item_key: string; bulan: number; jumlah: number; volume: number; sumber: string; diperbarui: string; kegiatan: string[][] };

export default function Realisasi() {
  const { user } = useSesi();
  const { tahun } = useTahun();
  const [bulan, setBulan] = useState(() => new Date().getMonth() + 1);
  const q = useQuery({ queryKey: ['realisasi', tahun], queryFn: () => api<{ versi: { id: number; nama: string } | null; items: Item[]; nilai: Nilai[]; pemakaian?: Pakai[] }>(`/realisasi?tahun=${tahun}`) });
  const boleh = bisaUbah(user?.peran);

  const peta = useMemo(() => {
    const m = new Map<string, Nilai>(); const tot = new Map<string, number>();
    for (const n of q.data?.nilai ?? []) { m.set(`${n.item_key}|${n.bulan}`, n); tot.set(n.item_key, (tot.get(n.item_key) ?? 0) + Number(n.realisasi)); }
    const pakai = new Map<string, Pakai>(); const pakaiTot = new Map<string, number>();
    for (const p of q.data?.pemakaian ?? []) { pakai.set(`${p.item_key}|${p.bulan}`, p); pakaiTot.set(p.item_key, (pakaiTot.get(p.item_key) ?? 0) + Number(p.jumlah)); }
    return { m, tot, pakai, pakaiTot };
  }, [q.data]);

  if (q.isLoading) return <Memuat />;
  if (!q.data?.versi) return (<><Judul judul="RPD & Realisasi" /><Kartu><Kosong ikon={<FileUp className="size-8" />} judul="Belum ada POK yang ditetapkan"
    teks="RPD dan realisasi diisi pada POK yang berlaku. Tetapkan POK terlebih dahulu." aksi={<Link to="/revisi"><Tombol>Ke Revisi & Versi</Tombol></Link>} /></Kartu></>);

  return (
    <>
      <Judul judul="RPD & Realisasi" sub={<>Isi rencana penarikan dana (RPD) dan realisasi per rincian pada <b>{q.data.versi.nama}</b>. Tersimpan otomatis saat Anda pindah kolom.</>} />
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl border border-garis bg-white p-1">
        {BULAN.map((b, i) => (
          <button key={b} onClick={() => setBulan(i + 1)} className="relative shrink-0 rounded-xl px-3.5 py-2 text-sm font-semibold">
            {bulan === i + 1 && <motion.span layoutId="bulan" className="absolute inset-0 rounded-xl bg-hutan" transition={{ type: 'spring', stiffness: 450, damping: 34 }} />}
            <span className={cx('relative', bulan === i + 1 && 'text-kertas')}>{b.slice(0, 3)}</span>
          </button>
        ))}
      </div>
      <PohonPok key={q.data.versi.id} items={q.data.items} awalBuka="detail"
        kolomEkstra={{
          judul: `${BULAN[bulan - 1]}: RPD · Realisasi · Sisa pagu`, lebar: 'w-[380px]',
          isi: (it) => it.level === 'detail'
            ? <div>
                <SelRealisasi key={`${it.item_key}|${bulan}`} it={it} bulan={bulan} tahun={tahun} nilai={peta.m.get(`${it.item_key}|${bulan}`)} totalRealisasi={peta.tot.get(it.item_key) ?? 0} boleh={boleh} />
                <InfoPemakaian p={peta.pakai.get(`${it.item_key}|${bulan}`)} total={peta.pakaiTot.get(it.item_key) ?? 0} pagu={it.jumlah} />
              </div>
            : null,
        }} />
    </>
  );
}

/** Keterangan kecil: honor yang sudah direncanakan di Seemitra untuk rincian ini */
function InfoPemakaian({ p, total, pagu }: { p?: Pakai; total: number; pagu: number }) {
  if (!p && !total) return null;
  const nama = [...new Set((p?.kegiatan ?? []).flat())].slice(0, 4).join(', ');
  return (
    <div className={cx('mt-1 truncate text-[11px]', total > pagu ? 'font-semibold text-bata' : 'text-tinta-2')}
      title={`${p?.sumber ?? 'Aplikasi terhubung'}${nama ? ` · ${nama}` : ''}${p?.diperbarui ? ` · diperbarui ${new Date(p.diperbarui).toLocaleString('id-ID')}` : ''}`}>
      Seemitra: {p ? `${rupiah(Number(p.jumlah))} bulan ini` : '—'} · total {rupiah(total)}{total > pagu ? ' (melebihi pagu!)' : ''}{nama ? ` · ${nama}` : ''}
    </div>
  );
}

function SelRealisasi({ it, bulan, tahun, nilai, totalRealisasi, boleh }: { it: Item; bulan: number; tahun: number; nilai?: Nilai; totalRealisasi: number; boleh: boolean }) {
  const qc = useQueryClient();
  const { beri } = useNotif();
  const [rpd, setRpd] = useState(nilai ? rupiah(nilai.rpd) : '');
  const [real, setReal] = useState(nilai ? rupiah(nilai.realisasi) : '');
  const [status, setStatus] = useState<'diam' | 'simpan' | 'ok'>('diam');
  const sisa = it.jumlah - totalRealisasi;

  const simpan = async () => {
    const r1 = bacaAngka(rpd) ?? 0; const r2 = bacaAngka(real) ?? 0;
    if (r1 === Number(nilai?.rpd ?? 0) && r2 === Number(nilai?.realisasi ?? 0)) return;
    setStatus('simpan');
    try {
      const r = await api<{ melebihiPagu: boolean }>('/realisasi', { method: 'PUT', body: { tahun, itemKey: it.item_key, bulan, rpd: r1, realisasi: r2 } });
      setStatus('ok'); setTimeout(() => setStatus('diam'), 1500);
      if (r.melebihiPagu) beri(`Perhatian: total realisasi “${it.uraian.slice(0, 40)}” melebihi pagu.`, 'galat');
      qc.invalidateQueries({ queryKey: ['realisasi', tahun] }); qc.invalidateQueries({ queryKey: ['ringkasan', tahun] });
    } catch (e) { setStatus('diam'); beri((e as Error).message, 'galat'); }
  };
  const kotak = 'h-8 w-full min-w-0 rounded-lg border border-garis bg-white px-2 text-right text-[12px] angka outline-none focus:border-hutan focus:ring-2 focus:ring-hutan/15 disabled:bg-transparent disabled:border-transparent';
  const fmt = (s: string) => { const n = bacaAngka(s); return n === null ? '' : rupiah(n); };
  return (
    <div className="grid grid-cols-[1fr_1fr_92px_16px] items-center gap-1.5">
      <input aria-label="RPD" placeholder="RPD" value={rpd} disabled={!boleh} inputMode="numeric" onChange={(e) => setRpd(fmt(e.target.value))} onBlur={simpan} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className={kotak} />
      <input aria-label="Realisasi" placeholder="Realisasi" value={real} disabled={!boleh} inputMode="numeric" onChange={(e) => setReal(fmt(e.target.value))} onBlur={simpan} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className={kotak} />
      <span className={cx('text-right text-[12px] angka', sisa < 0 ? 'font-bold text-bata' : 'text-tinta-2')} title="Sisa pagu setelah seluruh realisasi">{rupiah(sisa)}</span>
      <AnimatePresence mode="popLayout">
        {status === 'simpan' && <motion.span key="s" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Loader2 className="size-3.5 animate-spin text-tinta-2" /></motion.span>}
        {status === 'ok' && <motion.span key="o" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ opacity: 0 }}><Check className="size-4 text-daun" /></motion.span>}
        {status === 'diam' && <span key="d" />}
      </AnimatePresence>
    </div>
  );
}
