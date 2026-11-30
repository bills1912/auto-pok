import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowRight, CheckCircle2, Copy, Download, Eye, FileText, FileUp, GitCompareArrows, Lock, PencilLine, Stamp, Trash2, UploadCloud } from 'lucide-react';
import { api, bisaTetapkan, bisaUbah, unduh, type Versi } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { rp, rupiah, tanggal } from '../lib/format';
import { useTahun } from '../components/Tata';
import { Hitung, Jendela, Judul, Kartu, Kosong, Lencana, Memuat, Tombol, cx, urut, useNotif } from '../components/ui';

/* ---------- Penetapan + animasi cap ---------- */
export function useTetapkan() {
  const qc = useQueryClient();
  const { beri, tanya } = useNotif();
  return async (v: Versi) => {
    const ok = await tanya({ judul: 'Tetapkan versi ini?', ya: 'Ya, tetapkan',
      teks: <>Draf akan ditetapkan menjadi <b>POK yang berlaku</b> dan <b>dikunci</b> (tidak bisa diubah lagi). Pastikan angka sudah sesuai dengan dokumen resmi. Perubahan selanjutnya dilakukan melalui revisi baru.</> });
    if (!ok) return;
    try {
      const r = await api<{ nama: string }>(`/versi/${v.id}/tetapkan`, { method: 'POST' });
      window.dispatchEvent(new CustomEvent('cap', { detail: r.nama }));
      qc.invalidateQueries();
    } catch (e) { beri((e as Error).message, 'galat'); }
  };
}

export function CapPenetapan() {
  const [nama, setNama] = useState<string | null>(null);
  useEffect(() => {
    const h = (e: Event) => { setNama((e as CustomEvent).detail); setTimeout(() => setNama(null), 2400); };
    window.addEventListener('cap', h); return () => window.removeEventListener('cap', h);
  }, []);
  return (
    <AnimatePresence>
      {nama && (
        <motion.div className="pointer-events-none fixed inset-0 z-[70] grid place-items-center bg-kertas/60 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div initial={{ scale: 3.2, rotate: -28, opacity: 0 }} animate={{ scale: 1, rotate: -12, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 14 }} className="relative">
            <motion.div className="absolute inset-0 rounded-3xl border-4 border-bata" initial={{ scale: 1, opacity: 0.7 }} animate={{ scale: 1.8, opacity: 0 }} transition={{ delay: 0.12, duration: 0.7 }} />
            {Array.from({ length: 10 }).map((_, i) => (
              <motion.span key={i} className="absolute top-1/2 left-1/2 size-2 rounded-full bg-kuningan"
                initial={{ x: 0, y: 0, opacity: 1 }} animate={{ x: Math.cos((i / 10) * Math.PI * 2) * 180, y: Math.sin((i / 10) * Math.PI * 2) * 120, opacity: 0 }}
                transition={{ delay: 0.12, duration: 0.8, ease: 'easeOut' }} />
            ))}
            <div className="rounded-3xl border-[5px] border-bata bg-kartu/70 px-10 py-5 text-center text-bata">
              <div className="font-display text-5xl font-bold tracking-[0.14em]">DITETAPKAN</div>
              <div className="mt-1 text-sm font-semibold">{nama}</div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- Halaman Revisi & Versi ---------- */
export default function Revisi() {
  const { user } = useSesi();
  const { tahun } = useTahun();
  const [sp, setSp] = useSearchParams();
  const [unggahBuka, setUnggahBuka] = useState(sp.get('unggah') === '1');
  const [manualBuka, setManualBuka] = useState(false);
  const q = useQuery({ queryKey: ['versi', tahun], queryFn: () => api<{ berlakuId: number | null; versi: Versi[] }>(`/versi?tahun=${tahun}`) });
  const tetapkan = useTetapkan();
  const qc = useQueryClient();
  const { beri, tanya } = useNotif();
  const nav = useNavigate();
  const draf = q.data?.versi.find((v) => v.status === 'draf');
  const final = q.data?.versi.filter((v) => v.status === 'final') ?? [];
  const boleh = bisaUbah(user?.peran);

  const hapusDraf = async (v: Versi) => {
    if (!(await tanya({ judul: 'Hapus draf?', bahaya: true, ya: 'Hapus draf', teks: <>Draf <b>{v.nama}</b> beserta semua perubahannya akan dihapus permanen.</> }))) return;
    try { await api(`/versi/${v.id}`, { method: 'DELETE' }); beri('Draf dihapus.'); qc.invalidateQueries(); } catch (e) { beri((e as Error).message, 'galat'); }
  };

  return (
    <>
      <Judul judul="Revisi & Versi" sub={`Riwayat penetapan dan revisi POK tahun ${tahun}`}
        aksi={boleh && !draf && <>
          <Tombol varian="kedua" ikon={<PencilLine className="size-4" />} onClick={() => setManualBuka(true)}>Revisi manual</Tombol>
          <Tombol ikon={<FileUp className="size-4" />} onClick={() => setUnggahBuka(true)}>Unggah PDF POK</Tombol>
        </>} />

      {q.isLoading ? <Memuat /> : (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            {draf && (
              <motion.div {...urut(0)}>
                <Kartu className="relative overflow-hidden border-kuningan/50 p-5">
                  <motion.div className="absolute inset-y-0 left-0 w-1.5 bg-kuningan" initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} />
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <Lencana warna="emas">Draf sedang dikerjakan</Lencana>
                      <h3 className="mt-2 font-display text-xl font-semibold">{draf.nama}</h3>
                      <p className="mt-1 text-sm text-tinta-2">Dibuat {tanggal(draf.dibuat_pada, true)} oleh {draf.dibuat_oleh ?? '-'} · {draf.sumber === 'impor-pdf' ? `dari PDF ${draf.nama_file ?? ''}` : draf.sumber === 'salin' ? 'disalin dari versi berlaku' : 'kosong'}</p>
                      {draf.catatan && <p className="mt-2 text-sm">“{draf.catatan}”</p>}
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-tinta-2">Total pagu</div>
                      <div className="font-display text-2xl font-semibold text-hutan angka">{rp(draf.total)}</div>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link to={`/pok?v=${draf.id}`}><Tombol varian="kedua" kecil ikon={<PencilLine className="size-3.5" />}>Sunting rincian</Tombol></Link>
                    <Link to={`/revisi/${draf.id}`}><Tombol varian="kedua" kecil ikon={<GitCompareArrows className="size-3.5" />}>Lihat perubahan</Tombol></Link>
                    {bisaTetapkan(user?.peran) && <Tombol kecil varian="emas" ikon={<Stamp className="size-3.5" />} onClick={() => tetapkan(draf)}>Tetapkan</Tombol>}
                    {boleh && <Tombol kecil varian="hantu" ikon={<Trash2 className="size-3.5" />} onClick={() => hapusDraf(draf)} className="text-bata hover:bg-bata-muda hover:text-bata">Hapus draf</Tombol>}
                  </div>
                  {!bisaTetapkan(user?.peran) && <p className="mt-3 text-xs text-tinta-2">Penetapan dilakukan oleh PPK atau admin.</p>}
                </Kartu>
              </motion.div>
            )}

            {final.length === 0 && !draf && (
              <Kartu><Kosong ikon={<UploadCloud className="size-8" />} judul="Belum ada POK"
                teks="Unggah PDF Rincian Kertas Kerja Satker (cetakan SAKTI) untuk membuat POK penetapan."
                aksi={boleh && <Tombol ikon={<FileUp className="size-4" />} onClick={() => setUnggahBuka(true)}>Unggah PDF POK</Tombol>} /></Kartu>
            )}

            <div className="relative space-y-3 pl-6">
              {final.length > 0 && <div className="absolute top-3 bottom-3 left-[9px] w-0.5 rounded bg-garis" />}
              {final.map((v, i) => (
                <motion.div key={v.id} {...urut(i + 1)} className="relative">
                  <span className={cx('absolute top-6 -left-[21px] size-3.5 rounded-full border-[3px] border-kertas', v.id === q.data?.berlakuId ? 'bg-hutan ring-4 ring-hutan/20' : 'bg-tinta-2/40')} />
                  <Kartu className="p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg font-semibold">{v.nama}</h3>
                          {v.id === q.data?.berlakuId && <Lencana warna="hijau"><CheckCircle2 className="size-3" />Berlaku</Lencana>}
                          <Lencana><Lock className="size-3" />Terkunci</Lencana>
                        </div>
                        <p className="mt-0.5 text-xs text-tinta-2">Ditetapkan {tanggal(v.ditetapkan_pada, true)} oleh {v.ditetapkan_oleh ?? '-'} · {v.jumlah_detail} rincian{v.sumber === 'impor-pdf' ? ' · dari PDF' : ''}</p>
                        {v.catatan && <p className="mt-1 truncate text-sm text-tinta-2">“{v.catatan}”</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right font-semibold angka">{rp(v.total)}</div>
                        <Link to={`/pok?v=${v.id}`} title="Lihat rincian"><Tombol kecil varian="hantu" ikon={<Eye className="size-4" />} aria-label="Lihat" /></Link>
                        {v.dasar_id && <Link to={`/revisi/${v.id}`} title="Lihat perubahan"><Tombol kecil varian="hantu" ikon={<GitCompareArrows className="size-4" />} aria-label="Perubahan" /></Link>}
                        <Tombol kecil varian="hantu" ikon={<Download className="size-4" />} title="Unduh Excel" aria-label="Unduh Excel" onClick={() => unduh(`/versi/${v.id}/excel`, `${v.nama}.xlsx`).catch((e) => beri(e.message, 'galat'))} />
                      </div>
                    </div>
                  </Kartu>
                </motion.div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <Kartu className="p-5">
              <h3 className="font-display text-lg font-semibold">Alur revisi</h3>
              <ol className="mt-3 space-y-3 text-sm">
                {[
                  ['Unggah PDF', 'Cetak "Rincian Kertas Kerja Satker" dari SAKTI, lalu unggah. Atau buat revisi manual.'],
                  ['Periksa perubahan', 'Aplikasi menandai rincian yang baru, berubah, dan dihapus.'],
                  ['Sunting bila perlu', 'Ubah volume, harga, atau tambah rincian pada draf.'],
                  ['Tetapkan', 'PPK menetapkan draf menjadi POK yang berlaku.'],
                ].map(([j, t], i) => (
                  <li key={j} className="flex gap-3">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-hutan text-xs font-bold text-kertas">{i + 1}</span>
                    <span><b>{j}</b><br /><span className="text-tinta-2">{t}</span></span>
                  </li>
                ))}
              </ol>
            </Kartu>
          </div>
        </div>
      )}

      <JendelaUnggah buka={unggahBuka} tutup={() => { setUnggahBuka(false); if (sp.get('unggah')) setSp({}); }} selesai={(id) => { setUnggahBuka(false); qc.invalidateQueries(); nav(`/revisi/${id}`); }} />
      <JendelaManual buka={manualBuka} tutup={() => setManualBuka(false)} tahun={tahun} selesai={(id) => { setManualBuka(false); qc.invalidateQueries(); nav(`/pok?v=${id}`); beri('Draf revisi dibuat. Silakan sunting rinciannya.'); }} />
    </>
  );
}

function JendelaManual({ buka, tutup, tahun, selesai }: { buka: boolean; tutup: () => void; tahun: number; selesai: (id: number) => void }) {
  const [catatan, setCatatan] = useState('');
  const { beri } = useNotif();
  const m = useMutation({ mutationFn: () => api<{ id: number }>('/versi/revisi', { body: { catatan, tahun } }), onSuccess: (r) => selesai(r.id), onError: (e: Error) => beri(e.message, 'galat') });
  return (
    <Jendela buka={buka} tutup={tutup} judul="Buat revisi manual" kaki={<><Tombol varian="kedua" onClick={tutup}>Batal</Tombol><Tombol memuat={m.isPending} ikon={<Copy className="size-4" />} onClick={() => m.mutate()}>Buat draf</Tombol></>}>
      <p className="text-sm text-tinta-2">Seluruh rincian dari POK yang berlaku akan disalin menjadi draf baru. Anda bisa mengubah volume, harga, menambah atau menghapus rincian, lalu menetapkannya.</p>
      <label className="mt-4 block"><span className="mb-1.5 block text-[13px] font-semibold">Catatan / alasan revisi (opsional)</span>
        <textarea value={catatan} onChange={(e) => setCatatan(e.target.value)} rows={3} maxLength={1000} placeholder="contoh: Pergeseran anggaran antar akun untuk kegiatan SE2026"
          className="w-full rounded-xl border border-garis bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-hutan focus:ring-4 focus:ring-hutan/10" /></label>
    </Jendela>
  );
}

/* ---------- Unggah PDF: pilih → baca → ringkasan → simpan ---------- */
interface Ringkasan {
  tahun: number; kodeSatker: string; namaSatker: string; alokasi: number | null; tanggalCetak: string; jumlahBaris: number; totalDetail: number;
  peringatan: string[]; jenis: 'penetapan' | 'revisi'; namaUsulan: string; dasar: { id: number; nama: string } | null; adaDraf: { id: number; nama: string } | null;
  perubahan: { detailBaru: number; detailUbah: number; detailHapus: number; totalSemula: number; totalMenjadi: number }; tahunAktif: number;
}

function JendelaUnggah({ buka, tutup, selesai }: { buka: boolean; tutup: () => void; selesai: (id: number) => void }) {
  const [tahap, setTahap] = useState<'pilih' | 'baca' | 'ringkas'>('pilih');
  const [file, setFile] = useState<File | null>(null);
  const [hasil, setHasil] = useState<{ token: string; ringkasan: Ringkasan } | null>(null);
  const [galat, setGalat] = useState('');
  const [seret, setSeret] = useState(false);
  const [catatan, setCatatan] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const { beri } = useNotif();

  useEffect(() => { if (buka) { setTahap('pilih'); setFile(null); setHasil(null); setGalat(''); setCatatan(''); } }, [buka]);

  const baca = async (f: File) => {
    setGalat('');
    if (!/\.pdf$/i.test(f.name)) { setGalat('File harus berformat PDF.'); return; }
    if (f.size > 15 * 1024 * 1024) { setGalat('Ukuran file maksimal 15 MB.'); return; }
    setFile(f); setTahap('baca');
    const fd = new FormData(); fd.append('file', f);
    try {
      const [r] = await Promise.all([api<{ token: string; ringkasan: Ringkasan }>('/versi/impor/periksa', { form: fd }), new Promise((s) => setTimeout(s, 1400))]);
      setHasil(r); setTahap('ringkas');
    } catch (e) { setGalat((e as Error).message); setTahap('pilih'); }
  };
  const simpan = useMutation({
    mutationFn: () => api<{ id: number }>('/versi/impor/simpan', { body: { token: hasil!.token, catatan } }),
    onSuccess: (r) => { beri('PDF berhasil diimpor sebagai draf.'); selesai(r.id); }, onError: (e: Error) => beri(e.message, 'galat'),
  });
  const s = hasil?.ringkasan;
  const cocokAlokasi = s && s.alokasi !== null && Math.abs(s.alokasi - s.totalDetail) < 1;

  return (
    <Jendela buka={buka} tutup={tutup} judul="Unggah PDF POK" lebar="max-w-2xl"
      kaki={tahap === 'ringkas' && s && <>
        <Tombol varian="kedua" onClick={() => setTahap('pilih')}>Ganti file</Tombol>
        <Tombol memuat={simpan.isPending} disabled={!!s.adaDraf} onClick={() => simpan.mutate()} ikon={<ArrowRight className="size-4" />}>Simpan sebagai draf</Tombol>
      </>}>
      <AnimatePresence mode="popLayout">
        {tahap === 'pilih' && (
          <motion.div key="pilih" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
            <motion.button type="button" onClick={() => input.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setSeret(true); }} onDragLeave={() => setSeret(false)}
              onDrop={(e) => { e.preventDefault(); setSeret(false); const f = e.dataTransfer.files[0]; if (f) baca(f); }}
              animate={{ scale: seret ? 1.02 : 1, borderColor: seret ? 'var(--color-hutan)' : 'var(--color-garis)' }}
              className="flex w-full flex-col items-center rounded-3xl border-2 border-dashed bg-kertas/60 px-6 py-12 text-center">
              <motion.div animate={{ y: seret ? -8 : [0, -6, 0] }} transition={seret ? {} : { duration: 2.2, repeat: Infinity }} className="mb-4 grid size-16 place-items-center rounded-2xl bg-hutan text-kertas">
                <UploadCloud className="size-8" />
              </motion.div>
              <div className="font-display text-xl font-semibold">Seret PDF ke sini atau klik untuk memilih</div>
              <div className="mt-1 max-w-md text-sm text-tinta-2">Gunakan cetakan <b>“Rincian Kertas Kerja Satker”</b> dari SAKTI (format PDF, maks. 15 MB). Rincian, volume, harga, dan jumlah akan dibaca otomatis.</div>
            </motion.button>
            <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) baca(f); e.target.value = ''; }} />
            {galat && <div className="mt-4 flex items-start gap-2 rounded-xl bg-bata-muda px-4 py-3 text-sm text-bata"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{galat}</div>}
          </motion.div>
        )}
        {tahap === 'baca' && (
          <motion.div key="baca" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center py-8">
            <div className="relative h-48 w-36 overflow-hidden rounded-xl border border-garis bg-white p-3 shadow-lg">
              {Array.from({ length: 14 }).map((_, i) => (
                <motion.div key={i} className="mb-2 h-1.5 rounded-full bg-tinta/10" style={{ width: `${40 + ((i * 37) % 55)}%`, marginLeft: (i % 4) * 6 }}
                  initial={{ opacity: 0.3 }} animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.08 }} />
              ))}
              <div className="absolute inset-x-0 top-0 h-6 animate-pindai bg-gradient-to-b from-transparent via-kuningan/50 to-transparent" />
            </div>
            <div className="mt-5 flex items-center gap-2 font-semibold"><FileText className="size-4 text-hutan" />Membaca {file?.name}</div>
            <div className="mt-1 text-sm text-tinta-2">Mengenali program, kegiatan, KRO, RO, komponen, akun, dan detail…</div>
          </motion.div>
        )}
        {tahap === 'ringkas' && s && (
          <motion.div key="ringkas" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl bg-hutan p-4 text-kertas">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.1 }}><CheckCircle2 className="size-6" /></motion.div>
              <div>
                <div className="font-semibold">PDF terbaca: {s.jumlahBaris.toLocaleString('id-ID')} baris</div>
                <div className="text-sm text-kertas/75">{s.kodeSatker} · {s.namaSatker} · T.A. {s.tahun}{s.tanggalCetak && ` · dicetak ${s.tanggalCetak}`}</div>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-garis p-4"><div className="text-xs text-tinta-2">Total rincian terbaca</div><div className="mt-1 font-display text-xl font-semibold">Rp <Hitung nilai={s.totalDetail} /></div></div>
              <div className={cx('rounded-2xl border p-4', cocokAlokasi ? 'border-daun/40 bg-daun-muda/40' : 'border-bata/40 bg-bata-muda/40')}>
                <div className="text-xs text-tinta-2">Alokasi di kop PDF</div>
                <div className="mt-1 font-display text-xl font-semibold">{s.alokasi !== null ? rp(s.alokasi) : '–'}</div>
                <div className={cx('mt-1 text-xs font-semibold', cocokAlokasi ? 'text-daun' : 'text-bata')}>{cocokAlokasi ? '✓ Cocok dengan total rincian' : 'Tidak sama dengan total rincian'}</div>
              </div>
            </div>
            {s.dasar ? (
              <div className="rounded-2xl border border-garis p-4">
                <div className="text-sm">Akan menjadi <b>{s.namaUsulan}</b>, dibandingkan dengan <b>{s.dasar.nama}</b>:</div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {[['Detail baru', s.perubahan.detailBaru, 'text-daun bg-daun-muda'], ['Detail berubah', s.perubahan.detailUbah, 'text-[#8a6320] bg-kuningan-muda'], ['Detail dihapus', s.perubahan.detailHapus, 'text-bata bg-bata-muda']].map(([l, n, g], i) => (
                    <motion.div key={l as string} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.08 }} className={cx('rounded-xl p-3', g as string)}>
                      <div className="font-display text-2xl font-semibold"><Hitung nilai={n as number} /></div><div className="text-xs font-semibold">{l}</div>
                    </motion.div>
                  ))}
                </div>
                <div className="mt-3 text-sm text-tinta-2">Total semula {rp(s.perubahan.totalSemula)} → menjadi {rp(s.perubahan.totalMenjadi)}
                  {' '}(<b className={s.perubahan.totalMenjadi - s.perubahan.totalSemula >= 0 ? 'text-daun' : 'text-bata'}>{s.perubahan.totalMenjadi - s.perubahan.totalSemula >= 0 ? '+' : ''}{rupiah(s.perubahan.totalMenjadi - s.perubahan.totalSemula)}</b>)</div>
              </div>
            ) : <div className="rounded-2xl border border-garis p-4 text-sm">Belum ada POK berlaku untuk T.A. {s.tahun}, jadi file ini akan menjadi <b>{s.namaUsulan}</b>.</div>}
            {s.tahun !== s.tahunAktif && <div className="flex gap-2 rounded-xl bg-kuningan-muda px-4 py-3 text-sm text-[#8a6320]"><AlertTriangle className="mt-0.5 size-4 shrink-0" />PDF ini untuk T.A. {s.tahun}, sedangkan tahun aktif di pengaturan adalah {s.tahunAktif}. Data akan disimpan pada T.A. {s.tahun}.</div>}
            {s.adaDraf && <div className="flex gap-2 rounded-xl bg-bata-muda px-4 py-3 text-sm text-bata"><AlertTriangle className="mt-0.5 size-4 shrink-0" />Masih ada draf “{s.adaDraf.nama}”. Tetapkan atau hapus draf tersebut terlebih dahulu.</div>}
            {s.peringatan.length > 0 && (
              <details className="rounded-xl bg-kuningan-muda/60 px-4 py-3 text-sm">
                <summary className="cursor-pointer font-semibold text-[#8a6320]">{s.peringatan.length} catatan pemeriksaan angka</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-tinta-2">{s.peringatan.map((p, i) => <li key={i}>{p}</li>)}</ul>
              </details>
            )}
            <label className="block"><span className="mb-1.5 block text-[13px] font-semibold">Catatan (opsional)</span>
              <input value={catatan} onChange={(e) => setCatatan(e.target.value)} maxLength={1000} placeholder="contoh: Revisi DIPA ke-1 sesuai surat …"
                className="h-11 w-full rounded-xl border border-garis bg-white px-3.5 text-[15px] outline-none focus:border-hutan focus:ring-4 focus:ring-hutan/10" /></label>
          </motion.div>
        )}
      </AnimatePresence>
    </Jendela>
  );
}
