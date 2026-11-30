import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Download, FileUp, GitCompareArrows, Lock, PencilLine, Printer, Stamp, Trash2, X } from 'lucide-react';
import { api, bisaTetapkan, bisaUbah, unduh, type BarisBanding, type Item, type Versi } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { angkaDes, levelAnak, NAMA_LEVEL, rp, rupiah, tanggal } from '../lib/format';
import { useTahun } from '../components/Tata';
import PohonPok, { type InfoBanding } from '../components/PohonPok';
import { Hitung, Isian, IsianAngka, Jendela, Judul, Kartu, Kosong, Lencana, Memuat, Tombol, cx, useNotif } from '../components/ui';
import { useTetapkan } from './Revisi';

export default function Pok() {
  const { user } = useSesi();
  const { tahun } = useTahun();
  const [sp, setSp] = useSearchParams();
  const qc = useQueryClient();
  const { beri, tanya } = useNotif();
  const daftar = useQuery({ queryKey: ['versi', tahun], queryFn: () => api<{ berlakuId: number | null; versi: Versi[] }>(`/versi?tahun=${tahun}`) });
  const draf = daftar.data?.versi.find((v) => v.status === 'draf');
  const idDipilih = Number(sp.get('v')) || draf?.id || daftar.data?.berlakuId || null;

  const data = useQuery({ queryKey: ['versi-isi', idDipilih], enabled: !!idDipilih, queryFn: () => api<{ versi: Versi; items: Item[] }>(`/versi/${idDipilih}`) });
  const bdg = useQuery({ queryKey: ['banding', idDipilih], enabled: !!idDipilih && !!data.data?.versi.dasar_id,
    queryFn: () => api<{ baris: BarisBanding[]; dasar: { nama: string } | null; total: { semula: number; menjadi: number } }>(`/versi/${idDipilih}/banding`) });
  const [tampilSemula, setTampilSemula] = useState(true);
  const [hanyaBerubah, setHanyaBerubah] = useState(false);
  const [pilih, setPilih] = useState<Item | null>(null);
  const [tambahDi, setTambahDi] = useState<{ induk: Item | null } | null>(null);
  const [kilau, setKilau] = useState<number | null>(null);
  const tetapkan = useTetapkan();

  const v = data.data?.versi;
  const dapatUbah = v?.status === 'draf' && bisaUbah(user?.peran);
  const peta = useMemo(() => {
    if (!bdg.data || !tampilSemula) return null;
    const m = new Map<string, InfoBanding>();
    for (const b of bdg.data.baris) if (b.id !== null) m.set(b.key, { status: b.status, semula: b.semula?.jumlah ?? null, volume: b.semula?.volume ?? null, harga: b.semula?.harga ?? null, uraian: b.semula?.uraian });
    return m;
  }, [bdg.data, tampilSemula]);
  const total = data.data ? data.data.items.filter((i) => i.parent_id === null).reduce((p, i) => p + i.jumlah, 0) : 0;
  const nDihapus = bdg.data?.baris.filter((b) => b.status === 'hapus' && b.level === 'detail').length ?? 0;

  const segarkan = (id?: number) => {
    qc.invalidateQueries({ queryKey: ['versi-isi', idDipilih] });
    qc.invalidateQueries({ queryKey: ['banding', idDipilih] });
    qc.invalidateQueries({ queryKey: ['versi', tahun] });
    if (id) { setKilau(id); setTimeout(() => setKilau(null), 1300); }
  };

  if (daftar.isLoading || (idDipilih && data.isLoading)) return <Memuat teks="Membuka POK…" />;
  if (!idDipilih || !v) {
    return (
      <>
        <Judul judul="Rincian POK" sub={`Tahun anggaran ${tahun}`} />
        <Kartu><Kosong ikon={<FileUp className="size-8" />} judul="Belum ada POK untuk tahun ini"
          teks="Mulailah dengan mengunggah PDF Rincian Kertas Kerja Satker dari SAKTI. Aplikasi akan membaca seluruh rincian secara otomatis."
          aksi={bisaUbah(user?.peran) && <Link to="/revisi?unggah=1"><Tombol ikon={<FileUp className="size-4" />}>Unggah PDF POK</Tombol></Link>} /></Kartu>
      </>
    );
  }

  return (
    <>
      <Judul judul="Rincian POK"
        sub={<span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-tinta">{v.nama}</span>
          {v.status === 'draf' ? <Lencana warna="emas">Draf — dapat diubah</Lencana> : <Lencana warna="hijau"><Lock className="size-3" />Ditetapkan {tanggal(v.ditetapkan_pada)}</Lencana>}
          {bdg.data?.dasar && <span>· dibandingkan dengan <b>{bdg.data.dasar.nama}</b></span>}
        </span>}
        aksi={<>
          <select value={idDipilih} onChange={(e) => { setSp({ v: e.target.value }); setPilih(null); }} aria-label="Pilih versi"
            className="h-10 rounded-xl border border-garis bg-white px-3 text-sm font-semibold outline-none">
            {daftar.data?.versi.map((x) => <option key={x.id} value={x.id}>{x.nama}{x.status === 'draf' ? ' (draf)' : x.id === daftar.data?.berlakuId ? ' (berlaku)' : ''}</option>)}
          </select>
          <Tombol varian="kedua" ikon={<Download className="size-4" />} onClick={() => unduh(`/versi/${v.id}/excel`, `${v.nama}.xlsx`).catch((e) => beri(e.message, 'galat'))}>Excel</Tombol>
          <Tombol varian="hantu" ikon={<Printer className="size-4" />} onClick={() => window.print()} className="hidden sm:inline-flex">Cetak</Tombol>
        </>} />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Kartu className="p-4">
          <div className="text-xs font-semibold text-tinta-2">Total pagu {v.status === 'draf' ? 'draf' : ''}</div>
          <div className="mt-1 font-display text-2xl font-semibold text-hutan">Rp <Hitung nilai={total} /></div>
        </Kartu>
        {bdg.data ? (
          <Kartu className="p-4">
            <div className="text-xs font-semibold text-tinta-2">Selisih terhadap semula</div>
            <div className={cx('mt-1 font-display text-2xl font-semibold', total - bdg.data.total.semula > 0 ? 'text-daun' : total - bdg.data.total.semula < 0 ? 'text-bata' : '')}>
              {total - bdg.data.total.semula > 0 ? '+' : ''}<Hitung nilai={total - bdg.data.total.semula} />
            </div>
          </Kartu>
        ) : <Kartu className="p-4"><div className="text-xs font-semibold text-tinta-2">Jumlah rincian detail</div><div className="mt-1 font-display text-2xl font-semibold"><Hitung nilai={data.data!.items.filter((i) => i.level === 'detail').length} /></div></Kartu>}
        <Kartu className="flex items-center gap-3 p-4">
          {v.status === 'draf' ? (<>
            <div className="flex-1 text-xs text-tinta-2">Selesai menyunting? Periksa perubahan lalu tetapkan agar menjadi POK yang berlaku.</div>
            <div className="flex flex-col gap-2">
              <Link to={`/revisi/${v.id}`}><Tombol kecil varian="kedua" ikon={<GitCompareArrows className="size-3.5" />} className="w-full">Perubahan</Tombol></Link>
              {bisaTetapkan(user?.peran) && <Tombol kecil varian="emas" ikon={<Stamp className="size-3.5" />} onClick={() => tetapkan(v)}>Tetapkan</Tombol>}
            </div>
          </>) : (<>
            <div className="flex-1 text-xs text-tinta-2">Versi ini terkunci. Untuk mengubah, buat revisi baru (manual atau dari PDF).</div>
            {bisaUbah(user?.peran) && !draf && <Link to="/revisi"><Tombol kecil ikon={<PencilLine className="size-3.5" />}>Buat revisi</Tombol></Link>}
            {draf && <Tombol kecil varian="kedua" onClick={() => setSp({ v: String(draf.id) })}>Buka draf</Tombol>}
          </>)}
        </Kartu>
      </div>

      <PohonPok key={v.id} items={data.data!.items} banding={peta} dapatUbah={dapatUbah} pilihId={pilih?.id} kilauId={kilau}
        onPilih={(it) => setPilih(it)} onTambah={dapatUbah ? (induk) => setTambahDi({ induk }) : undefined} hanyaBerubah={hanyaBerubah}
        toolbarKanan={bdg.data && <>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold"><input type="checkbox" checked={tampilSemula} onChange={(e) => setTampilSemula(e.target.checked)} className="size-4 accent-hutan" />Semula</label>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold"><input type="checkbox" checked={hanyaBerubah} onChange={(e) => setHanyaBerubah(e.target.checked)} className="size-4 accent-hutan" disabled={!tampilSemula} />Hanya yang berubah</label>
        </>} />
      {nDihapus > 0 && tampilSemula && <p className="mt-2 text-xs text-tinta-2">{nDihapus} rincian dari versi semula sudah dihapus. Lihat di <Link className="font-semibold text-hutan underline" to={`/revisi/${v.id}`}>halaman perubahan</Link>.</p>}

      <PanelRincian it={pilih} versi={v} dapatUbah={dapatUbah} semula={pilih ? peta?.get(pilih.item_key) : undefined} satuanList={data.data!.items}
        tutup={() => setPilih(null)} tersimpan={(id) => { segarkan(id); }} dihapus={() => { setPilih(null); segarkan(); }} tanya={tanya} beri={beri} />
      <JendelaTambah buka={tambahDi} versi={v} tutup={() => setTambahDi(null)} items={data.data!.items} selesai={(id) => { setTambahDi(null); segarkan(id); beri('Rincian ditambahkan.'); }} />
    </>
  );
}

/* ---------- Panel samping: lihat / ubah satu baris ---------- */
function PanelRincian({ it, versi, dapatUbah, semula, satuanList, tutup, tersimpan, dihapus, tanya, beri }: {
  it: Item | null; versi: Versi; dapatUbah: boolean; semula?: InfoBanding; satuanList: Item[]; tutup: () => void;
  tersimpan: (id: number) => void; dihapus: () => void; tanya: ReturnType<typeof useNotif>['tanya']; beri: ReturnType<typeof useNotif>['beri'];
}) {
  const [f, setF] = useState({ kode: '', uraian: '', volume: null as number | null, satuan: '', harga: null as number | null, blokir: false });
  useEffect(() => { if (it) setF({ kode: it.kode, uraian: it.uraian, volume: it.volume, satuan: it.satuan, harga: it.harga, blokir: it.blokir }); }, [it]);
  const satuan = useMemo(() => Array.from(new Set(satuanList.filter((i) => i.level === 'detail' && i.satuan).map((i) => i.satuan))).sort(), [satuanList]);
  const simpan = useMutation({
    mutationFn: () => api(`/item/${it!.id}`, { method: 'PATCH', body: it!.level === 'detail'
      ? { uraian: f.uraian, volume: f.volume, satuan: f.satuan, harga: f.harga, blokir: f.blokir }
      : { kode: f.kode, uraian: f.uraian, blokir: f.blokir } }),
    onSuccess: () => { beri('Perubahan tersimpan.'); tersimpan(it!.id); tutup(); },
    onError: (e: Error) => beri(e.message, 'galat'),
  });
  const hapus = async () => {
    const ok = await tanya({ judul: 'Hapus baris ini?', bahaya: true, ya: 'Hapus',
      teks: <>“{it!.uraian}” {it!.level !== 'detail' && <b>beserta seluruh rincian di bawahnya</b>} akan dihapus dari draf. Tindakan ini tercatat di riwayat.</> });
    if (!ok) return;
    try { await api(`/item/${it!.id}`, { method: 'DELETE' }); beri('Baris dihapus.'); dihapus(); } catch (e) { beri((e as Error).message, 'galat'); }
  };
  const detail = it?.level === 'detail';
  const jumlahBaru = Math.round((f.volume ?? 0) * (f.harga ?? 0));
  const ubahan = it && (f.uraian !== it.uraian || f.volume !== it.volume || f.satuan !== it.satuan || f.harga !== it.harga || f.blokir !== it.blokir || f.kode !== it.kode);

  return (
    <AnimatePresence>
      {it && (
        <motion.div className="fixed inset-0 z-40 no-print" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-tinta/20" onClick={tutup} />
          <motion.aside initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 340, damping: 36 }}
            className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-kartu shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-garis px-6 py-5">
              <div>
                <div className="text-xs font-semibold text-tinta-2">{NAMA_LEVEL[it.level]}{!detail && ` · ${it.kode}`}</div>
                <h2 className="mt-0.5 font-display text-xl font-semibold leading-snug">{dapatUbah ? 'Ubah rincian' : 'Detail rincian'}</h2>
              </div>
              <button onClick={tutup} className="grid size-9 place-items-center rounded-full hover:bg-kertas-2" aria-label="Tutup"><X className="size-5" /></button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {!detail && <Isian label="Kode" value={f.kode} onChange={(e) => setF({ ...f, kode: e.target.value })} disabled={!dapatUbah} maxLength={40} />}
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold">Uraian</span>
                <textarea value={f.uraian} onChange={(e) => setF({ ...f, uraian: e.target.value })} disabled={!dapatUbah} rows={3} maxLength={500}
                  className="w-full rounded-xl border border-garis bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-hutan focus:ring-4 focus:ring-hutan/10 disabled:bg-kertas-2" />
              </label>
              {detail && (<>
                <div className="grid grid-cols-2 gap-3">
                  <IsianAngka label="Volume" desimal nilai={f.volume} ubah={(n) => setF({ ...f, volume: n })} disabled={!dapatUbah}
                    bantuan={semula?.volume != null && semula.volume !== f.volume ? `Semula: ${angkaDes(semula.volume)}` : undefined} />
                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-semibold">Satuan</span>
                    <input list="daftar-satuan" value={f.satuan} onChange={(e) => setF({ ...f, satuan: e.target.value })} disabled={!dapatUbah} maxLength={40}
                      className="h-11 w-full rounded-xl border border-garis bg-white px-3.5 text-[15px] outline-none focus:border-hutan focus:ring-4 focus:ring-hutan/10 disabled:bg-kertas-2" />
                    <datalist id="daftar-satuan">{satuan.map((s) => <option key={s} value={s} />)}</datalist>
                  </label>
                </div>
                <IsianAngka label="Harga satuan" awalan="Rp" nilai={f.harga} ubah={(n) => setF({ ...f, harga: n })} disabled={!dapatUbah}
                  bantuan={semula?.harga != null && semula.harga !== f.harga ? `Semula: ${rp(semula.harga)}` : undefined} />
                <motion.div layout className="rounded-2xl bg-hutan p-4 text-kertas">
                  <div className="text-xs text-kertas/70">Jumlah biaya (volume × harga)</div>
                  <div className="mt-1 font-display text-2xl font-semibold">Rp <Hitung nilai={jumlahBaru} /></div>
                  {semula?.semula != null && <div className="mt-1 text-xs text-kertas/70">Semula {rp(semula.semula)} · selisih <b className="text-kertas">{jumlahBaru - semula.semula >= 0 ? '+' : ''}{rupiah(jumlahBaru - semula.semula)}</b></div>}
                </motion.div>
              </>)}
              {!detail && <div className="rounded-2xl bg-kertas-2 p-4"><div className="text-xs text-tinta-2">Jumlah (otomatis dari rincian di bawahnya)</div><div className="mt-1 font-display text-xl font-semibold">{rp(it.jumlah)}</div></div>}
              <label className={cx('flex items-center justify-between gap-3 rounded-2xl border border-garis p-4', dapatUbah && 'cursor-pointer')}>
                <span><span className="block text-sm font-semibold">Blokir anggaran</span><span className="text-xs text-tinta-2">Tandai bila pagu ini diblokir (tanda * di SAKTI).</span></span>
                <input type="checkbox" checked={f.blokir} onChange={(e) => setF({ ...f, blokir: e.target.checked })} disabled={!dapatUbah} className="size-5 accent-ungu" />
              </label>
              {it.keterangan && <p className="text-xs text-tinta-2">{it.keterangan}</p>}
              {!dapatUbah && versi.status === 'final' && <p className="rounded-xl bg-kertas-2 p-3 text-xs text-tinta-2">Versi ini sudah ditetapkan. Buat revisi baru untuk mengubah angka.</p>}
            </div>
            {dapatUbah && (
              <div className="flex items-center gap-2 border-t border-garis px-6 py-4">
                <Tombol varian="hantu" ikon={<Trash2 className="size-4" />} onClick={hapus} className="text-bata hover:bg-bata-muda hover:text-bata">Hapus</Tombol>
                <div className="flex-1" />
                <Tombol varian="kedua" onClick={tutup}>Batal</Tombol>
                <Tombol memuat={simpan.isPending} disabled={!ubahan || !f.uraian.trim()} onClick={() => simpan.mutate()}>Simpan</Tombol>
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- Tambah baris baru ---------- */
function JendelaTambah({ buka, versi, tutup, items, selesai }: { buka: { induk: Item | null } | null; versi: Versi; tutup: () => void; items: Item[]; selesai: (id: number) => void }) {
  const { beri } = useNotif();
  const [f, setF] = useState({ kode: '', uraian: '', volume: null as number | null, satuan: '', harga: null as number | null, sumberDana: 'RM' });
  useEffect(() => { if (buka) setF({ kode: '', uraian: '', volume: 1, satuan: '', harga: null, sumberDana: 'RM' }); }, [buka]);
  const level = buka ? levelAnak(buka.induk?.level ?? null) : null;
  const satuan = useMemo(() => Array.from(new Set(items.filter((i) => i.level === 'detail' && i.satuan).map((i) => i.satuan))).sort(), [items]);
  const m = useMutation({
    mutationFn: () => api<{ id: number }>('/item', { body: { versionId: versi.id, parentId: buka?.induk?.id ?? null, kode: f.kode, uraian: f.uraian,
      volume: level === 'detail' ? f.volume : null, satuan: f.satuan, harga: level === 'detail' ? f.harga : null, sumberDana: level === 'akun' ? f.sumberDana : '' } }),
    onSuccess: (r) => selesai(r.id), onError: (e: Error) => beri(e.message, 'galat'),
  });
  if (!level) return null;
  const contohKode: Record<string, string> = { program: '054.01.GG', kegiatan: '2896', kro: '2896.BMA', ro: '2896.BMA.004', komponen: '051', subkomponen: 'A', akun: '521211' };
  return (
    <Jendela buka={!!buka} tutup={tutup} judul={`Tambah ${NAMA_LEVEL[level]}`}
      kaki={<><Tombol varian="kedua" onClick={tutup}>Batal</Tombol><Tombol memuat={m.isPending} onClick={() => m.mutate()} disabled={!f.uraian.trim() || (level !== 'detail' && !f.kode.trim())}>Tambahkan</Tombol></>}>
      <div className="space-y-4">
        {buka?.induk && <div className="rounded-xl bg-kertas-2 px-3.5 py-2.5 text-[13px]"><span className="text-tinta-2">Di bawah {NAMA_LEVEL[buka.induk.level]}:</span> <b>{buka.induk.kode}</b> {buka.induk.uraian}</div>}
        {level !== 'detail' && <Isian label="Kode" placeholder={`contoh: ${contohKode[level]}`} value={f.kode} onChange={(e) => setF({ ...f, kode: e.target.value })} maxLength={40} autoFocus />}
        <Isian label="Uraian" value={f.uraian} onChange={(e) => setF({ ...f, uraian: e.target.value })} maxLength={500} autoFocus={level === 'detail'} placeholder={level === 'detail' ? 'contoh: Honor petugas pendataan lapangan' : ''} />
        {level === 'akun' && <Isian label="Sumber dana" value={f.sumberDana} onChange={(e) => setF({ ...f, sumberDana: e.target.value })} maxLength={20} bantuan="RM = Rupiah Murni" />}
        {level === 'detail' && (<>
          <div className="grid grid-cols-2 gap-3">
            <IsianAngka label="Volume" desimal nilai={f.volume} ubah={(n) => setF({ ...f, volume: n })} />
            <label className="block"><span className="mb-1.5 block text-[13px] font-semibold">Satuan</span>
              <input list="daftar-satuan-baru" value={f.satuan} onChange={(e) => setF({ ...f, satuan: e.target.value })} maxLength={40} placeholder="OK, O-B, Paket…"
                className="h-11 w-full rounded-xl border border-garis bg-white px-3.5 text-[15px] outline-none focus:border-hutan focus:ring-4 focus:ring-hutan/10" />
              <datalist id="daftar-satuan-baru">{satuan.map((s) => <option key={s} value={s} />)}</datalist></label>
          </div>
          <IsianAngka label="Harga satuan" awalan="Rp" nilai={f.harga} ubah={(n) => setF({ ...f, harga: n })} />
          <div className="rounded-xl bg-hutan-muda px-4 py-3 text-sm">Jumlah: <b className="angka">{rp(Math.round((f.volume ?? 0) * (f.harga ?? 0)))}</b></div>
        </>)}
      </div>
    </Jendela>
  );
}
