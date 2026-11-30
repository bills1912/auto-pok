import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowRight, FileUp, Lock, PencilLine, Stamp, TableProperties, Wallet } from 'lucide-react';
import { api, bisaUbah } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { BULAN, NAMA_AKSI, rp, rupiah, ringkas, tanggal } from '../lib/format';
import { useTahun } from '../components/Tata';
import { Hitung, Judul, Kartu, Kosong, Lencana, Memuat, Tombol, cx, urut } from '../components/ui';

// Warna grafik (lolos uji buta warna & kontras)
const W_REALISASI = '#1f7a56';
const W_RPD = '#b07a1f';

interface Ringkasan {
  tahun: number; satker: any; draf: { id: number; nama: string } | null; jumlahVersi: number;
  berlaku: { id: number; nama: string; ditetapkan_pada: string } | null;
  pagu?: number; blokir?: number; kegiatan?: { kode: string; uraian: string; jumlah: number }[]; jenisBelanja?: { nama: string; jumlah: number }[];
  bulan?: { bulan: number; rpd: number; realisasi: number }[]; totalRealisasi?: number; totalRpd?: number; jumlahDetail?: number;
  aktivitas?: { waktu: string; username: string; aksi: string; objek: string }[];
}

const salam = () => { const h = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Jakarta' })); return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam'; };

export default function Beranda() {
  const { user } = useSesi();
  const { tahun } = useTahun();
  const q = useQuery({ queryKey: ['ringkasan', tahun], queryFn: () => api<Ringkasan>(`/ringkasan?tahun=${tahun}`) });
  const d = q.data;
  return (
    <>
      <Judul judul={`${salam()}, ${user!.nama.split(' ')[0]}`} sub={d?.satker?.nama ? `${d.satker.kode} · ${d.satker.nama} · T.A. ${tahun}` : `Tahun anggaran ${tahun}`}
        aksi={bisaUbah(user?.peran) && <Link to="/revisi?unggah=1"><Tombol ikon={<FileUp className="size-4" />}>Unggah PDF POK</Tombol></Link>} />
      {q.isLoading ? <Memuat /> : !d?.berlaku ? (
        <Kartu><Kosong ikon={<FileUp className="size-8" />} judul={d?.draf ? 'Ada draf yang menunggu penetapan' : 'Mari mulai'}
          teks={d?.draf ? `“${d.draf.nama}” belum ditetapkan. Setelah ditetapkan, ringkasan anggaran akan muncul di sini.` : 'Unggah PDF Rincian Kertas Kerja Satker dari SAKTI untuk membuat POK penetapan tahun ini.'}
          aksi={d?.draf ? <Link to={`/revisi/${d.draf.id}`}><Tombol ikon={<Stamp className="size-4" />}>Periksa draf</Tombol></Link>
            : bisaUbah(user?.peran) && <Link to="/revisi?unggah=1"><Tombol ikon={<FileUp className="size-4" />}>Unggah PDF POK</Tombol></Link>} /></Kartu>
      ) : <Isi d={d} />}
    </>
  );
}

function Isi({ d }: { d: Ringkasan }) {
  const pagu = d.pagu ?? 0;
  const persen = pagu ? ((d.totalRealisasi ?? 0) / pagu) * 100 : 0;
  const maksKeg = Math.max(...(d.kegiatan ?? []).map((k) => k.jumlah), 1);
  return (
    <div className="space-y-5">
      {d.draf && (
        <motion.div {...urut(0)}>
          <Link to={`/revisi/${d.draf.id}`} className="flex items-center gap-3 rounded-2xl border border-kuningan/40 bg-kuningan-muda/60 px-4 py-3 text-sm transition hover:bg-kuningan-muda">
            <PencilLine className="size-4 text-kuningan" /><span className="flex-1">Ada draf <b>{d.draf.nama}</b> yang belum ditetapkan.</span><ArrowRight className="size-4" />
          </Link>
        </motion.div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <motion.div {...urut(1)}><Kartu className="relative overflow-hidden bg-hutan p-5 text-kertas">
          <div className="absolute -right-6 -bottom-8 size-32 rounded-full bg-kertas/5" />
          <div className="text-xs font-semibold text-kertas/70">Pagu POK berlaku</div>
          <div className="mt-2 font-display text-[28px] leading-none font-semibold">Rp <Hitung nilai={pagu} format={ringkas} /></div>
          <div className="mt-2 text-xs text-kertas/70 angka">{rp(pagu)}</div>
          <div className="mt-3 text-xs"><Lock className="mr-1 inline size-3" />{d.berlaku!.nama}</div>
        </Kartu></motion.div>
        <motion.div {...urut(2)}><Kartu className="p-5">
          <div className="text-xs font-semibold text-tinta-2">Realisasi s.d. saat ini</div>
          <div className="mt-2 font-display text-[28px] leading-none font-semibold">Rp <Hitung nilai={d.totalRealisasi ?? 0} format={ringkas} /></div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-kertas-2" role="progressbar" aria-valuenow={Math.round(persen)} aria-valuemin={0} aria-valuemax={100}>
            <motion.div className="h-full rounded-full" style={{ background: W_REALISASI }} initial={{ width: 0 }} animate={{ width: `${Math.min(persen, 100)}%` }} transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1] }} />
          </div>
          <div className="mt-1.5 text-xs text-tinta-2"><b className="text-tinta"><Hitung nilai={persen} format={(n) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 })} />%</b> dari pagu</div>
        </Kartu></motion.div>
        <motion.div {...urut(3)}><Kartu className="p-5">
          <div className="text-xs font-semibold text-tinta-2">Rencana penarikan (RPD)</div>
          <div className="mt-2 font-display text-[28px] leading-none font-semibold">Rp <Hitung nilai={d.totalRpd ?? 0} format={ringkas} /></div>
          <div className="mt-3 text-xs text-tinta-2">{d.jumlahDetail} rincian detail · {d.jumlahVersi} versi ditetapkan</div>
        </Kartu></motion.div>
        <motion.div {...urut(4)}><Kartu className="p-5">
          <div className="text-xs font-semibold text-tinta-2">Pagu diblokir</div>
          <div className="mt-2 font-display text-[28px] leading-none font-semibold">Rp <Hitung nilai={d.blokir ?? 0} format={ringkas} /></div>
          <div className="mt-3 text-xs text-tinta-2">{d.blokir ? <Lencana warna="ungu">Perlu perhatian</Lencana> : 'Tidak ada blokir'}</div>
        </Kartu></motion.div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <motion.div {...urut(5)}><Kartu className="p-5">
          <div className="mb-1 flex items-center justify-between"><h3 className="font-display text-lg font-semibold">Pagu per kegiatan</h3><Link to="/pok" className="text-xs font-semibold text-hutan hover:underline">Lihat rincian →</Link></div>
          <div className="mt-3 space-y-2.5">
            {(d.kegiatan ?? []).slice().sort((a, b) => b.jumlah - a.jumlah).map((k, i) => (
              <div key={k.kode + i} className="group grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1" title={`${k.kode} ${k.uraian}: ${rp(k.jumlah)}`}>
                <div className="truncate text-[13px]"><span className="mr-1.5 font-semibold text-tinta-2 angka">{k.kode}</span>{k.uraian}</div>
                <div className="text-right text-[13px] font-semibold angka">{ringkas(k.jumlah)}</div>
                <div className="col-span-2 h-2 rounded-full bg-kertas-2">
                  <motion.div className="h-full rounded-full group-hover:brightness-110" style={{ background: W_REALISASI }} initial={{ width: 0 }}
                    animate={{ width: `${(k.jumlah / maksKeg) * 100}%` }} transition={{ delay: 0.1 + i * 0.04, duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }} />
                </div>
              </div>
            ))}
          </div>
        </Kartu></motion.div>
        <div className="space-y-5">
          <motion.div {...urut(6)}><Kartu className="p-5">
            <h3 className="font-display text-lg font-semibold">Jenis belanja</h3>
            <div className="mt-3 space-y-3">
              {(d.jenisBelanja ?? []).sort((a, b) => b.jumlah - a.jumlah).map((j) => (
                <div key={j.nama}>
                  <div className="flex justify-between text-[13px]"><span>{j.nama}</span><span className="font-semibold angka">{rp(j.jumlah)} <span className="font-normal text-tinta-2">· {pagu ? Math.round((j.jumlah / pagu) * 100) : 0}%</span></span></div>
                  <div className="mt-1 h-2 rounded-full bg-kertas-2"><motion.div className="h-full rounded-full" style={{ background: W_REALISASI }} initial={{ width: 0 }} animate={{ width: `${pagu ? (j.jumlah / pagu) * 100 : 0}%` }} transition={{ duration: 0.8 }} /></div>
                </div>
              ))}
            </div>
          </Kartu></motion.div>
          <motion.div {...urut(7)}><Kartu className="p-5">
            <h3 className="font-display text-lg font-semibold">Aktivitas terbaru</h3>
            <ul className="mt-3 space-y-2.5">
              {(d.aktivitas ?? []).map((a, i) => (
                <li key={i} className="flex gap-3 text-[13px]"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-kuningan" />
                  <span><b>{a.username ?? 'sistem'}</b> · {NAMA_AKSI[a.aksi] ?? a.aksi}<br /><span className="text-xs text-tinta-2">{tanggal(a.waktu, true)}</span></span></li>
              ))}
              {!d.aktivitas?.length && <li className="text-sm text-tinta-2">Belum ada aktivitas.</li>}
            </ul>
          </Kartu></motion.div>
        </div>
      </div>
      <motion.div {...urut(8)}><GrafikBulanan bulan={d.bulan ?? []} /></motion.div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[['/pok', 'Lihat rincian POK', TableProperties], ['/realisasi', 'Isi RPD & realisasi', Wallet], ['/revisi', 'Kelola revisi', Stamp]].map(([ke, l, I]: any, i) => (
          <motion.div key={ke} {...urut(9 + i)}><Link to={ke} className="group flex items-center gap-3 rounded-2xl border border-garis bg-kartu p-4 font-semibold transition hover:border-hutan/40 hover:shadow-md">
            <span className="grid size-10 place-items-center rounded-xl bg-hutan-muda text-hutan transition group-hover:scale-110 group-hover:rotate-[-6deg]"><I className="size-5" /></span>{l}
            <ArrowRight className="ml-auto size-4 transition group-hover:translate-x-1" /></Link></motion.div>
        ))}
      </div>
    </div>
  );
}

function GrafikBulanan({ bulan }: { bulan: { bulan: number; rpd: number; realisasi: number }[] }) {
  const [aktif, setAktif] = useState<number | null>(null);
  const [tabel, setTabel] = useState(false);
  const maks = Math.max(...bulan.flatMap((b) => [b.rpd, b.realisasi]), 1);
  const ada = bulan.some((b) => b.rpd || b.realisasi);
  return (
    <Kartu className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-lg font-semibold">RPD dan realisasi per bulan</h3>
        <div className="flex items-center gap-4 text-xs">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: W_RPD }} />RPD (rencana)</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: W_REALISASI }} />Realisasi</span>
          <button onClick={() => setTabel(!tabel)} className="rounded-lg border border-garis px-2 py-1 font-semibold hover:bg-kertas-2">{tabel ? 'Grafik' : 'Tabel'}</button>
        </div>
      </div>
      {!ada && <p className="mt-6 text-center text-sm text-tinta-2">Belum ada RPD/realisasi yang diisi. Isi melalui menu <Link className="font-semibold text-hutan underline" to="/realisasi">RPD & Realisasi</Link>.</p>}
      {ada && !tabel && (
        <div className="relative mt-5 grid h-56 grid-cols-12 items-end gap-1.5 border-b border-garis sm:gap-3">
          {bulan.map((b, i) => (
            <div key={b.bulan} className="relative flex h-full items-end justify-center gap-[2px]" onPointerEnter={() => setAktif(i)} onPointerLeave={() => setAktif(null)}>
              {aktif === i && <div className="absolute inset-x-[-4px] inset-y-0 rounded-lg bg-kertas-2/70" />}
              {[[b.rpd, W_RPD], [b.realisasi, W_REALISASI]].map(([n, w], j) => (
                <motion.div key={j} className="relative w-[42%] max-w-4 rounded-t-[4px]" style={{ background: w as string }}
                  initial={{ height: 0 }} animate={{ height: `${((n as number) / maks) * 100}%` }} transition={{ delay: i * 0.04, duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }} />
              ))}
              <span className="absolute -bottom-6 text-[10px] text-tinta-2">{BULAN[i].slice(0, 3)}</span>
              {aktif === i && (
                <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                  className={cx('absolute bottom-full z-10 mb-2 w-44 rounded-xl bg-tinta p-2.5 text-[11px] text-kertas shadow-xl', i > 8 ? 'right-0' : i < 3 ? 'left-0' : '')}>
                  <div className="font-semibold">{BULAN[i]}</div>
                  <div className="mt-1 flex justify-between"><span>RPD</span><span className="angka">{rupiah(b.rpd)}</span></div>
                  <div className="flex justify-between"><span>Realisasi</span><span className="angka">{rupiah(b.realisasi)}</span></div>
                </motion.div>
              )}
            </div>
          ))}
        </div>
      )}
      {ada && tabel && (
        <table className="mt-4 w-full text-[13px]"><thead><tr className="border-b border-garis text-left text-xs text-tinta-2"><th className="py-2">Bulan</th><th className="text-right">RPD</th><th className="text-right">Realisasi</th></tr></thead>
          <tbody>{bulan.map((b, i) => <tr key={i} className="border-b border-garis/60"><td className="py-1.5">{BULAN[i]}</td><td className="text-right angka">{rupiah(b.rpd)}</td><td className="text-right angka">{rupiah(b.realisasi)}</td></tr>)}</tbody></table>
      )}
      {ada && !tabel && <div className="h-6" />}
    </Kartu>
  );
}
