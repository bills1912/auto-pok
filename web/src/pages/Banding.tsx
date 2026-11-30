import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowLeft, Download, PencilLine, Stamp } from 'lucide-react';
import { api, bisaTetapkan, bisaUbah, unduh, type BarisBanding, type Versi } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { angkaDes, rp, rupiah } from '../lib/format';
import { useTahun } from '../components/Tata';
import { Hitung, Judul, Kartu, Lencana, Memuat, Tombol, cx, useNotif } from '../components/ui';
import { useTetapkan } from './Revisi';

type Saring = 'semua' | 'ubah' | 'baru' | 'hapus';

export default function Banding() {
  const { id } = useParams();
  const { user } = useSesi();
  const { tahun } = useTahun();
  const { beri } = useNotif();
  const [dengan, setDengan] = useState<number | null>(null);
  const [saring, setSaring] = useState<Saring>('semua');
  const tetapkan = useTetapkan();
  const daftar = useQuery({ queryKey: ['versi', tahun], queryFn: () => api<{ versi: Versi[] }>(`/versi?tahun=${tahun}`) });
  const q = useQuery({
    queryKey: ['banding', Number(id), dengan],
    queryFn: () => api<{ versi: { id: number; nama: string; status: string }; dasar: { id: number; nama: string } | null; baris: BarisBanding[]; total: { semula: number; menjadi: number } }>(
      `/versi/${id}/banding${dengan ? `?dengan=${dengan}` : ''}`),
  });
  const detail = useMemo(() => q.data?.baris.filter((b) => b.level === 'detail') ?? [], [q.data]);
  const n = { ubah: detail.filter((b) => b.status === 'ubah').length, baru: detail.filter((b) => b.status === 'baru').length, hapus: detail.filter((b) => b.status === 'hapus').length };
  const baris = useMemo(() => {
    if (!q.data) return [];
    if (saring === 'semua') return q.data.baris.filter((b) => b.status !== 'tetap' || b.level !== 'detail');
    // tampilkan detail yang cocok + akun induknya
    const out: BarisBanding[] = []; let akun: BarisBanding | null = null; let akunDitulis = false;
    for (const b of q.data.baris) {
      if (b.level === 'akun') { akun = b; akunDitulis = false; continue; }
      if (b.level === 'detail' && b.status === saring) { if (akun && !akunDitulis) { out.push(akun); akunDitulis = true; } out.push(b); }
    }
    return out;
  }, [q.data, saring]);
  const v = daftar.data?.versi.find((x) => x.id === Number(id));

  if (q.isLoading) return <Memuat teks="Membandingkan versi…" />;
  if (!q.data) return <Kartu className="p-8 text-center text-tinta-2">Versi tidak ditemukan.</Kartu>;
  const selisih = q.data.total.menjadi - q.data.total.semula;

  return (
    <>
      <Link to="/revisi" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-tinta-2 hover:text-hutan"><ArrowLeft className="size-4" />Revisi & Versi</Link>
      <Judul judul="Perubahan Anggaran"
        sub={<span>Semula <b>{q.data.dasar?.nama ?? '(kosong)'}</b> → Menjadi <b>{q.data.versi.nama}</b> {q.data.versi.status === 'draf' && <Lencana warna="emas">Draf</Lencana>}</span>}
        aksi={<>
          <select value={dengan ?? q.data.dasar?.id ?? ''} onChange={(e) => setDengan(Number(e.target.value) || null)} aria-label="Bandingkan dengan"
            className="h-10 rounded-xl border border-garis bg-white px-3 text-sm font-semibold outline-none">
            {!q.data.dasar && <option value="">Pilih pembanding…</option>}
            {daftar.data?.versi.filter((x) => x.id !== Number(id)).map((x) => <option key={x.id} value={x.id}>Bandingkan dengan: {x.nama}</option>)}
          </select>
          <Tombol varian="kedua" ikon={<Download className="size-4" />} onClick={() => unduh(`/versi/${id}/excel`, `${q.data!.versi.nama}.xlsx`).catch((e) => beri(e.message, 'galat'))}>Excel</Tombol>
          {q.data.versi.status === 'draf' && bisaUbah(user?.peran) && <Link to={`/pok?v=${id}`}><Tombol varian="kedua" ikon={<PencilLine className="size-4" />}>Sunting</Tombol></Link>}
          {q.data.versi.status === 'draf' && bisaTetapkan(user?.peran) && v && <Tombol varian="emas" ikon={<Stamp className="size-4" />} onClick={() => tetapkan(v)}>Tetapkan</Tombol>}
        </>} />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kartu className="p-4"><div className="text-xs font-semibold text-tinta-2">Pagu semula</div><div className="mt-1 font-display text-xl font-semibold angka">{rp(q.data.total.semula)}</div></Kartu>
        <Kartu className="p-4"><div className="text-xs font-semibold text-tinta-2">Pagu menjadi</div><div className="mt-1 font-display text-xl font-semibold text-hutan angka">{rp(q.data.total.menjadi)}</div></Kartu>
        <Kartu className="p-4"><div className="text-xs font-semibold text-tinta-2">Selisih</div><div className={cx('mt-1 font-display text-xl font-semibold', selisih > 0 ? 'text-daun' : selisih < 0 ? 'text-bata' : '')}>{selisih > 0 ? '+' : ''}<Hitung nilai={selisih} /></div></Kartu>
        <Kartu className="p-4"><div className="text-xs font-semibold text-tinta-2">Rincian terdampak</div><div className="mt-1 font-display text-xl font-semibold"><Hitung nilai={n.ubah + n.baru + n.hapus} /> <span className="text-sm font-normal text-tinta-2">dari {detail.length}</span></div></Kartu>
      </div>

      <div className="mb-3 flex flex-wrap gap-1 rounded-2xl border border-garis bg-white p-1 text-sm font-semibold w-fit">
        {([['semua', 'Ringkasan', null], ['ubah', 'Berubah', n.ubah], ['baru', 'Baru', n.baru], ['hapus', 'Dihapus', n.hapus]] as [Saring, string, number | null][]).map(([k, l, c]) => (
          <button key={k} onClick={() => setSaring(k)} className="relative rounded-xl px-4 py-2">
            {saring === k && <motion.span layoutId="saring" className="absolute inset-0 rounded-xl bg-hutan" transition={{ type: 'spring', stiffness: 450, damping: 34 }} />}
            <span className={cx('relative', saring === k && 'text-kertas')}>{l}{c !== null && <span className="ml-1.5 opacity-70">{c}</span>}</span>
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-garis bg-kartu">
        <table className="w-full min-w-[1000px] text-[13px]">
          <thead><tr className="bg-hutan text-left text-[11px] font-bold tracking-wide text-kertas uppercase">
            <th className="w-[140px] px-3 py-3">Kode</th><th className="px-3 py-3">Uraian</th>
            <th className="w-[150px] px-3 py-3 text-right">Semula</th><th className="w-[150px] px-3 py-3 text-right">Menjadi</th>
            <th className="w-[120px] px-3 py-3 text-right">Selisih</th><th className="w-[90px] px-3 py-3">Status</th>
          </tr></thead>
          <tbody>
            {baris.map((b, i) => {
              const d = b.level === 'detail';
              return (
                <tr key={b.key + i} style={{ animationDelay: `${Math.min(i, 30) * 12}ms` }}
                  className={cx('animate-masuk border-b border-garis/70', !d && 'bg-kertas-2/40 font-semibold', b.status === 'hapus' && 'text-tinta-2')}>
                  <td className="px-3 py-2 align-top angka" style={{ paddingLeft: 12 + (saring === 'semua' ? b.depth * 10 : d ? 14 : 0) }}>{d ? '–' : b.kode}</td>
                  <td className={cx('px-3 py-2 align-top', b.status === 'hapus' && 'line-through decoration-bata/50')}>{b.uraian}
                    {d && b.status === 'ubah' && b.semula && b.semula.uraian !== b.uraian && <div className="text-[11px] text-tinta-2 line-through">{b.semula.uraian}</div>}</td>
                  <td className="px-3 py-2 text-right align-top angka text-tinta-2">
                    {d && b.semula && <div className="text-[11px]">{angkaDes(b.semula.volume)} {b.semula.satuan} × {rupiah(b.semula.harga)}</div>}
                    {b.semula ? rupiah(b.semula.jumlah) : '–'}</td>
                  <td className="px-3 py-2 text-right align-top angka">
                    {d && b.menjadi && <div className="text-[11px] text-tinta-2">{angkaDes(b.menjadi.volume)} {b.menjadi.satuan} × {rupiah(b.menjadi.harga)}</div>}
                    {b.menjadi ? rupiah(b.menjadi.jumlah) : '–'}</td>
                  <td className={cx('px-3 py-2 text-right align-top angka', b.selisih > 0 && 'text-daun', b.selisih < 0 && 'text-bata')}>{b.selisih ? (b.selisih > 0 ? '+' : '') + rupiah(b.selisih) : ''}</td>
                  <td className="px-3 py-2 align-top">{b.status === 'baru' ? <Lencana warna="hijau">Baru</Lencana> : b.status === 'ubah' ? <Lencana warna="emas">Berubah</Lencana> : b.status === 'hapus' ? <Lencana warna="merah">Dihapus</Lencana> : null}</td>
                </tr>
              );
            })}
            {!baris.length && <tr><td colSpan={6} className="px-4 py-12 text-center text-tinta-2">Tidak ada perubahan pada kategori ini.</td></tr>}
          </tbody>
        </table>
      </div>
      {saring === 'semua' && <p className="mt-2 text-xs text-tinta-2">Tampilan ringkasan menyembunyikan detail yang tidak berubah. Buka tab Berubah/Baru/Dihapus untuk daftar per rincian.</p>}
    </>
  );
}
