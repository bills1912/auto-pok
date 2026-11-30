import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Cable, Copy, KeyRound, Search, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import { api, type Peran } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { NAMA_AKSI, NAMA_PERAN, tanggal } from '../lib/format';
import { LatarBuku } from './Masuk';
import { Pilih, PilihTahun } from '../components/Masukan';
import { Isian, Jendela, Judul, Kartu, Lencana, Memuat, Tombol, cx, urut, useNotif } from '../components/ui';
import { Kredit } from '../components/Kredit';

/* ================= Riwayat ================= */
export function Riwayat() {
  const [hal, setHal] = useState(1);
  const [cari, setCari] = useState('');
  const [cariAktif, setCariAktif] = useState('');
  useEffect(() => { const t = setTimeout(() => { setCariAktif(cari); setHal(1); }, 350); return () => clearTimeout(t); }, [cari]);
  const q = useQuery({ queryKey: ['riwayat', hal, cariAktif], placeholderData: keepPreviousData,
    queryFn: () => api<{ baris: any[] }>(`/riwayat?hal=${hal}&cari=${encodeURIComponent(cariAktif)}`) });
  const ringkasDetail = (a: string, d: any) => {
    if (!d) return '';
    if (a === 'ubah_baris') return `${d.sebelum?.uraian ?? ''}: ${(d.sebelum?.jumlah ?? 0).toLocaleString('id-ID')} → ${(d.sesudah?.jumlah ?? 0).toLocaleString('id-ID')}`;
    if (a === 'isi_realisasi') return `${d.uraian} · bulan ${d.bulan}: RPD ${Number(d.rpd).toLocaleString('id-ID')}, realisasi ${Number(d.realisasi).toLocaleString('id-ID')}`;
    if (a === 'impor_pdf') return `${d.file} · ${d.baris} baris · Rp ${Number(d.total).toLocaleString('id-ID')}`;
    if (d.uraian) return d.uraian; if (d.nama) return d.nama; if (d.username) return d.username;
    return '';
  };
  return (
    <>
      <Judul judul="Riwayat Aktivitas" sub="Setiap perubahan, login, dan unduhan tercatat dan tidak dapat diubah." />
      <div className="mb-3 flex h-10 max-w-sm items-center gap-2 rounded-xl border border-garis bg-white px-3">
        <Search className="size-4 text-tinta-2" /><input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari pengguna, aksi, atau isi…" className="h-full w-full bg-transparent text-sm outline-none" />
      </div>
      <Kartu className="overflow-x-auto">
        {q.isLoading ? <Memuat /> : (
          <table className="w-full min-w-[760px] text-[13px]">
            <thead><tr className="border-b border-garis text-left text-xs text-tinta-2"><th className="px-4 py-3">Waktu</th><th className="px-4 py-3">Pengguna</th><th className="px-4 py-3">Aksi</th><th className="px-4 py-3">Keterangan</th><th className="px-4 py-3">IP</th></tr></thead>
            <tbody>{q.data?.baris.map((b, i) => (
              <motion.tr key={b.id} {...urut(i)} className="border-b border-garis/60">
                <td className="px-4 py-2.5 whitespace-nowrap text-tinta-2">{tanggal(b.waktu, true)}</td>
                <td className="px-4 py-2.5 font-semibold">{b.username ?? '-'}</td>
                <td className="px-4 py-2.5"><Lencana warna={/gagal|kunci|ditolak/.test(b.aksi) ? 'merah' : /tetapkan/.test(b.aksi) ? 'hijau' : /hapus/.test(b.aksi) ? 'emas' : 'abu'}>{NAMA_AKSI[b.aksi] ?? b.aksi}</Lencana></td>
                <td className="max-w-[420px] truncate px-4 py-2.5 text-tinta-2" title={ringkasDetail(b.aksi, b.detail)}>{ringkasDetail(b.aksi, b.detail)}</td>
                <td className="px-4 py-2.5 text-xs text-tinta-2">{b.ip}</td>
              </motion.tr>
            ))}</tbody>
          </table>
        )}
      </Kartu>
      <div className="mt-3 flex items-center gap-2">
        <Tombol kecil varian="kedua" disabled={hal <= 1} onClick={() => setHal(hal - 1)}>Sebelumnya</Tombol>
        <span className="text-sm text-tinta-2">Halaman {hal}</span>
        <Tombol kecil varian="kedua" disabled={(q.data?.baris.length ?? 0) < 50} onClick={() => setHal(hal + 1)}>Berikutnya</Tombol>
      </div>
    </>
  );
}

/* ================= Ganti password ================= */
export function FormGantiPassword({ wajib }: { wajib?: boolean }) {
  const { segarkan } = useSesi();
  const { beri } = useNotif();
  const [f, setF] = useState({ lama: '', baru: '', ulang: '' });
  const kuat = f.baru.length >= 10 && /[A-Za-z]/.test(f.baru) && /\d/.test(f.baru);
  const m = useMutation({
    mutationFn: () => api('/auth/ganti-password', { body: { passwordLama: f.lama, passwordBaru: f.baru } }),
    onSuccess: async () => { beri('Password berhasil diganti.'); setF({ lama: '', baru: '', ulang: '' }); await segarkan(); },
    onError: (e: Error) => beri(e.message, 'galat'),
  });
  const syarat = [['Minimal 10 karakter', f.baru.length >= 10], ['Mengandung huruf', /[A-Za-z]/.test(f.baru)], ['Mengandung angka', /\d/.test(f.baru)], ['Kedua isian sama', f.baru !== '' && f.baru === f.ulang]] as const;
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {wajib && <p className="rounded-xl bg-kuningan-muda px-4 py-3 text-sm text-[#8a6320]">Demi keamanan, silakan ganti password sementara Anda sebelum mulai menggunakan aplikasi.</p>}
      <Isian label="Password saat ini" sandi autoComplete="current-password" value={f.lama} onChange={(e) => setF({ ...f, lama: e.target.value })} />
      <Isian label="Password baru" sandi autoComplete="new-password" value={f.baru} onChange={(e) => setF({ ...f, baru: e.target.value })} />
      <Isian label="Ulangi password baru" sandi autoComplete="new-password" value={f.ulang} onChange={(e) => setF({ ...f, ulang: e.target.value })} />
      <ul className="grid grid-cols-2 gap-1.5 text-xs">{syarat.map(([t, ok]) => (
        <li key={t} className={cx('flex items-center gap-1.5 transition-colors', ok ? 'text-daun' : 'text-tinta-2')}>
          <motion.span animate={{ scale: ok ? [1, 1.4, 1] : 1 }} className={cx('grid size-4 place-items-center rounded-full text-[9px] font-bold', ok ? 'bg-daun text-white' : 'bg-kertas-2')}>{ok ? '✓' : ''}</motion.span>{t}</li>))}</ul>
      <Tombol type="submit" memuat={m.isPending} disabled={!kuat || f.baru !== f.ulang || !f.lama} ikon={<KeyRound className="size-4" />}>Ganti password</Tombol>
    </form>
  );
}

export function WajibGanti() {
  const { user, keluar } = useSesi();
  return (
    <div className="relative grid min-h-svh place-items-center overflow-hidden bg-hutan p-5">
      <LatarBuku />
      {/* gembok & kunci melayang sebagai hiasan */}
      <motion.div aria-hidden className="pointer-events-none absolute top-[12%] left-[8%] hidden text-kertas/10 lg:block"
        animate={{ y: [0, -18, 0], rotate: [-8, 4, -8] }} transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}>
        <ShieldCheck className="size-44" strokeWidth={1} />
      </motion.div>
      <motion.div aria-hidden className="pointer-events-none absolute right-[9%] bottom-[12%] hidden text-kuningan/20 lg:block"
        animate={{ y: [0, 16, 0], rotate: [12, -6, 12] }} transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}>
        <KeyRound className="size-36" strokeWidth={1} />
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 24, rotate: -1 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 20 }} className="relative w-full max-w-md">
        <Kartu className="p-7 shadow-[0_40px_80px_-30px_rgb(0_0_0/0.55)] sm:p-8">
          <div className="mb-5 flex items-center gap-3">
            <motion.span initial={{ scale: 0, rotate: -120 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', delay: 0.15 }}
              className="grid size-11 place-items-center rounded-2xl bg-hutan-muda text-hutan"><ShieldCheck className="size-6" /></motion.span>
            <div><h1 className="font-display text-2xl font-semibold">Halo, {user?.nama}</h1><p className="text-sm text-tinta-2">Satu langkah lagi sebelum mulai.</p></div></div>
          <FormGantiPassword wajib />
          <button onClick={() => keluar()} className="mt-4 text-sm text-tinta-2 underline hover:text-tinta">Keluar</button>
        </Kartu>
        <p className="mt-5 text-center text-[11px] text-kertas/60">Gunakan password yang hanya Anda ketahui. Jangan bagikan ke siapa pun.</p>
        <Kredit gelap className="mt-4" />
      </motion.div>
    </div>
  );
}

/* ================= Pengaturan ================= */
export function Pengaturan() {
  const { user } = useSesi();
  const { beri } = useNotif();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pengaturan'], queryFn: () => api<{ tahunAktif: number; bolehUbahKode?: boolean; satker: { kode: string; nama: string; kota: string; namaPpk: string; nipPpk: string; kodeBps: string } }>('/pengaturan') });
  const [f, setF] = useState<{ tahunAktif: number; satker: { kode: string; nama: string; kota: string; namaPpk: string; nipPpk: string; kodeBps: string } } | null>(null);
  useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  const bolehAtur = user?.peran === 'admin' || user?.peran === 'ppk';
  const bolehKode = Boolean(q.data?.bolehUbahKode);
  const m = useMutation({ mutationFn: () => api('/pengaturan', { method: 'PUT', body: { tahunAktif: f!.tahunAktif, satker: f!.satker } }), onSuccess: () => { beri('Pengaturan disimpan.'); qc.invalidateQueries(); }, onError: (e: Error) => beri(e.message, 'galat') });
  if (!f) return <Memuat />;
  const s = f.satker;
  return (
    <>
      <Judul judul="Pengaturan" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Kartu className="p-6">
          <h3 className="mb-4 font-display text-lg font-semibold">Profil satker</h3>
          <div className="space-y-4">
            <div className="grid grid-cols-[120px_1fr] gap-3">
              <Isian label="Kode satker" value={s.kode} disabled={!bolehKode} maxLength={6} title={bolehKode ? undefined : 'Kode satker diatur dari Master Admin'} onChange={(e) => setF({ ...f, satker: { ...s, kode: e.target.value } })} />
              <Isian label="Nama satker" value={s.nama} disabled={!bolehAtur} maxLength={150} onChange={(e) => setF({ ...f, satker: { ...s, nama: e.target.value } })} />
            </div>
            <Isian label="Kode BPS (4 angka, untuk Seemitra Lite)" value={s.kodeBps ?? ''} disabled={!bolehKode} maxLength={4} inputMode="numeric"
              onChange={(e) => setF({ ...f, satker: { ...s, kodeBps: e.target.value.replace(/\D/g, '') } })}
              bantuan={bolehKode ? 'Mis. 1220. Seemitra mengenali satker otomatis dari kode ini (atau dari nama satker yang sama).' : 'Kode satker & kode BPS diatur oleh pengelola pusat (Master Admin).'} />
            <Isian label="Kota (untuk tanda tangan)" value={s.kota} disabled={!bolehAtur} maxLength={60} onChange={(e) => setF({ ...f, satker: { ...s, kota: e.target.value } })} />
            <div className="grid grid-cols-2 gap-3">
              <Isian label="Nama PPK" value={s.namaPpk} disabled={!bolehAtur} maxLength={100} onChange={(e) => setF({ ...f, satker: { ...s, namaPpk: e.target.value } })} />
              <Isian label="NIP PPK" value={s.nipPpk} disabled={!bolehAtur} maxLength={25} onChange={(e) => setF({ ...f, satker: { ...s, nipPpk: e.target.value } })} />
            </div>
            <PilihTahun label="Tahun anggaran aktif" nilai={f.tahunAktif} ubah={(n) => setF({ ...f, tahunAktif: n })} disabled={!bolehAtur} bantuan="Tahun yang dibuka pertama kali saat masuk aplikasi." />
            {bolehAtur && <Tombol memuat={m.isPending} onClick={() => m.mutate()}>Simpan pengaturan</Tombol>}
          </div>
        </Kartu>
        {!user?.master && <Kartu className="p-6"><h3 className="mb-4 font-display text-lg font-semibold">Ganti password</h3><FormGantiPassword /></Kartu>}
      </div>
      {user?.peran === 'admin' && <KelolaPengguna />}
      {user?.master && <KelolaIntegrasi />}
    </>
  );
}

/* ================= Integrasi aplikasi lain (Seemitra Lite, dll.) ================= */
type Izin = 'baca' | 'unggah' | 'tetapkan';
const OPSI_IZIN: { nilai: Izin; label: string; keterangan: string }[] = [
  { nilai: 'baca', label: 'Baca saja', keterangan: 'Membaca POK berlaku (MAK, volume, satuan, jumlah) & melaporkan pemakaian' },
  { nilai: 'unggah', label: 'Baca + unggah draf', keterangan: 'Boleh mengunggah PDF POK sebagai draf (PPK tetap menetapkan di sini)' },
  { nilai: 'tetapkan', label: 'Baca + unggah + tetapkan', keterangan: 'Boleh langsung menetapkan PDF yang diunggah menjadi POK berlaku' },
];
type Kunci = { id: number; nama: string; awalan: string; izin: Izin; dibuat_pada: string; dipakai_pada: string | null; dipakai_ip: string | null; dicabut_pada: string | null; dibuat_oleh: string | null };

function KelolaIntegrasi() {
  const { beri, tanya } = useNotif();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['kunci-integrasi'], queryFn: () => api<Kunci[]>('/kunci-integrasi') });
  const [buka, setBuka] = useState(false);
  const [baru, setBaru] = useState<{ nama: string; izin: Izin }>({ nama: 'Seemitra Lite', izin: 'unggah' });
  const [kunci, setKunci] = useState<string | null>(null);
  const segar = () => qc.invalidateQueries({ queryKey: ['kunci-integrasi'] });
  const buat = useMutation({
    mutationFn: () => api<{ kunci: string }>('/kunci-integrasi', { body: baru }),
    onSuccess: (r) => { setBuka(false); setKunci(r.kunci); segar(); },
    onError: (e: Error) => beri(e.message, 'galat'),
  });
  const ubahIzin = async (k: Kunci, izin: Izin) => {
    try { await api(`/kunci-integrasi/${k.id}`, { method: 'PATCH', body: { izin } }); beri('Izin kunci diperbarui.'); segar(); }
    catch (e) { beri((e as Error).message, 'galat'); }
  };
  const cabut = async (k: Kunci) => {
    if (!(await tanya({ judul: 'Cabut kunci?', teks: `Aplikasi yang memakai kunci "${k.nama}" langsung tidak bisa membaca POK lagi. Lanjutkan?` }))) return;
    try { await api(`/kunci-integrasi/${k.id}`, { method: 'DELETE' }); beri('Kunci dicabut.'); segar(); }
    catch (e) { beri((e as Error).message, 'galat'); }
  };
  const aktif = q.data?.filter((k) => !k.dicabut_pada) ?? [];
  const dicabut = q.data?.filter((k) => k.dicabut_pada) ?? [];
  return (
    <Kartu className="mt-5 p-6">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-display text-lg font-semibold"><Cable className="size-5" />Integrasi aplikasi</h3>
        <Tombol kecil ikon={<KeyRound className="size-4" />} onClick={() => setBuka(true)}>Buat kunci API</Tombol>
      </div>
      <p className="mb-4 text-sm text-tinta-2">
        Hubungkan Auto POK dengan <b>Seemitra Lite</b>: kode beban anggaran (MAK), volume, satuan, dan jumlah anggaran di Seemitra selalu mengikuti POK yang berlaku di sini — termasuk setiap revisi.
        Buat kunci, lalu berikan kepada pengelola Seemitra (akun <b>Master</b>) untuk ditempel di konsol Master → tab <b>Auto POK</b> bersama alamat <code className="rounded bg-kertas-2 px-1">{window.location.origin}</code>.
      </p>
      {q.isLoading ? <Memuat /> : !aktif.length ? (
        <p className="rounded-xl bg-kertas-2 p-4 text-sm text-tinta-2">Belum ada kunci aktif.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-[13px]">
            <thead><tr className="border-b border-garis text-left text-xs text-tinta-2"><th className="py-2">Nama</th><th>Kunci</th><th>Izin</th><th>Terakhir dipakai</th><th /></tr></thead>
            <tbody>{aktif.map((k) => (
              <tr key={k.id} className="border-b border-garis/60">
                <td className="py-2.5 font-semibold">{k.nama}<div className="text-xs font-normal text-tinta-2">dibuat {tanggal(k.dibuat_pada)}{k.dibuat_oleh ? ` oleh ${k.dibuat_oleh}` : ''}</div></td>
                <td><code className="text-xs text-tinta-2">apok_{k.awalan}_••••</code></td>
                <td><Pilih kecil className="w-[200px]" nilai={k.izin} ubah={(v) => ubahIzin(k, v)} ariaLabel={`Izin ${k.nama}`} opsi={OPSI_IZIN} lebarMenu={300} /></td>
                <td className="text-tinta-2">{k.dipakai_pada ? tanggal(k.dipakai_pada, true) : 'belum pernah'}</td>
                <td className="text-right"><Tombol kecil varian="hantu" ikon={<Trash2 className="size-3.5" />} onClick={() => cabut(k)}>Cabut</Tombol></td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
      {dicabut.length > 0 && <p className="mt-3 text-xs text-tinta-2">{dicabut.length} kunci sudah dicabut (tetap tercatat di Riwayat).</p>}
      <Jendela buka={buka} tutup={() => setBuka(false)} judul="Buat kunci API" kaki={<><Tombol varian="kedua" onClick={() => setBuka(false)}>Batal</Tombol><Tombol memuat={buat.isPending} onClick={() => buat.mutate()}>Buat kunci</Tombol></>}>
        <div className="space-y-4">
          <Isian label="Nama (untuk dikenali di Riwayat)" value={baru.nama} maxLength={80} onChange={(e) => setBaru({ ...baru, nama: e.target.value })} bantuan="Contoh: Seemitra Lite – BPS Padang Lawas Utara" />
          <Pilih label="Izin" nilai={baru.izin} ubah={(v) => setBaru({ ...baru, izin: v })} opsi={OPSI_IZIN} lebarMenu={340} />
        </div>
      </Jendela>
      <Jendela buka={!!kunci} tutup={() => setKunci(null)} judul="Kunci API baru" kaki={<Tombol onClick={() => setKunci(null)}>Sudah saya salin</Tombol>}>
        <p className="text-sm text-tinta-2">Salin kunci ini sekarang dan tempel di Seemitra Lite. Kunci <b>hanya ditampilkan sekali</b>; bila hilang, cabut lalu buat yang baru. Perlakukan seperti password.</p>
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-hutan p-4 text-kertas">
          <code className="flex-1 break-all text-sm font-bold">{kunci}</code>
          <Tombol kecil varian="emas" ikon={<Copy className="size-3.5" />} onClick={() => { navigator.clipboard?.writeText(kunci!); beri('Disalin.'); }}>Salin</Tombol>
        </div>
      </Jendela>
    </Kartu>
  );
}

const OPSI_PERAN: { nilai: Peran; label: string; keterangan: string }[] = [
  { nilai: 'admin', label: NAMA_PERAN.admin, keterangan: 'Semua akses + kelola pengguna' },
  { nilai: 'ppk', label: NAMA_PERAN.ppk, keterangan: 'Ubah draf + menetapkan versi' },
  { nilai: 'operator', label: NAMA_PERAN.operator, keterangan: 'Unggah PDF, ubah draf, isi realisasi' },
  { nilai: 'pengamat', label: NAMA_PERAN.pengamat, keterangan: 'Hanya melihat' },
];

function KelolaPengguna() {
  const { user } = useSesi();
  const { beri, tanya } = useNotif();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pengguna'], queryFn: () => api<any[]>('/pengguna') });
  const [buka, setBuka] = useState(false);
  const [baru, setBaru] = useState({ username: '', nama: '', peran: 'operator' as Peran });
  const [sandi, setSandi] = useState<{ username: string; pw: string } | null>(null);
  const tambah = useMutation({
    mutationFn: () => api<{ passwordSementara: string }>('/pengguna', { body: baru }),
    onSuccess: (r) => { setBuka(false); setSandi({ username: baru.username, pw: r.passwordSementara }); setBaru({ username: '', nama: '', peran: 'operator' }); qc.invalidateQueries({ queryKey: ['pengguna'] }); },
    onError: (e: Error) => beri(e.message, 'galat'),
  });
  const ubah = async (u: any, body: any, konfirmasi?: string) => {
    if (konfirmasi && !(await tanya({ judul: 'Konfirmasi', teks: konfirmasi }))) return;
    try { const r = await api<{ passwordSementara: string | null }>(`/pengguna/${u.id}`, { method: 'PATCH', body });
      if (r.passwordSementara) setSandi({ username: u.username, pw: r.passwordSementara }); else beri('Pengguna diperbarui.');
      qc.invalidateQueries({ queryKey: ['pengguna'] });
    } catch (e) { beri((e as Error).message, 'galat'); }
  };
  return (
    <Kartu className="mt-5 p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-display text-lg font-semibold"><Users className="size-5" />Pengguna</h3>
        <Tombol kecil ikon={<UserPlus className="size-4" />} onClick={() => setBuka(true)}>Tambah pengguna</Tombol>
      </div>
      <div className="mb-4 grid gap-2 text-xs text-tinta-2 sm:grid-cols-4">
        {[['Admin', 'Semua akses + kelola pengguna'], ['PPK', 'Ubah draf + menetapkan versi'], ['Operator', 'Unggah PDF, ubah draf, isi realisasi'], ['Pengamat', 'Hanya melihat']].map(([a, b]) => <div key={a} className="rounded-xl bg-kertas-2 p-2.5"><b className="text-tinta">{a}</b><br />{b}</div>)}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-[13px]">
          <thead><tr className="border-b border-garis text-left text-xs text-tinta-2"><th className="py-2">Nama</th><th>Username</th><th>Peran</th><th>Login terakhir</th><th>Status</th><th /></tr></thead>
          <tbody>{q.data?.map((u) => (
            <tr key={u.id} className="border-b border-garis/60">
              <td className="py-2.5 font-semibold">{u.nama}</td><td>{u.username}</td>
              <td><Pilih kecil className="w-[130px]" nilai={u.peran as Peran} disabled={u.id === user?.id} ubah={(v) => ubah(u, { peran: v })} ariaLabel={`Peran ${u.nama}`} opsi={OPSI_PERAN} lebarMenu={240} /></td>
              <td className="text-tinta-2">{tanggal(u.login_terakhir, true)}</td>
              <td>{!u.aktif ? <Lencana warna="merah">Nonaktif</Lencana> : u.terkunci ? <Lencana warna="emas">Terkunci</Lencana> : <Lencana warna="hijau">Aktif</Lencana>}</td>
              <td className="space-x-1 text-right whitespace-nowrap">
                {u.terkunci && <Tombol kecil varian="hantu" onClick={() => ubah(u, { bukaKunci: true })}>Buka kunci</Tombol>}
                <Tombol kecil varian="hantu" onClick={() => ubah(u, { resetPassword: true }, `Atur ulang password ${u.nama}? Password sementara baru akan dibuat dan sesinya diakhiri.`)}>Reset password</Tombol>
                {u.id !== user?.id && <Tombol kecil varian="hantu" onClick={() => ubah(u, { aktif: !u.aktif }, `${u.aktif ? 'Nonaktifkan' : 'Aktifkan'} akun ${u.nama}?`)}>{u.aktif ? 'Nonaktifkan' : 'Aktifkan'}</Tombol>}
              </td>
            </tr>))}</tbody>
        </table>
      </div>
      <Jendela buka={buka} tutup={() => setBuka(false)} judul="Tambah pengguna" kaki={<><Tombol varian="kedua" onClick={() => setBuka(false)}>Batal</Tombol><Tombol memuat={tambah.isPending} onClick={() => tambah.mutate()}>Tambahkan</Tombol></>}>
        <div className="space-y-4">
          <Isian label="Nama lengkap" value={baru.nama} onChange={(e) => setBaru({ ...baru, nama: e.target.value })} maxLength={100} />
          <Isian label="Username" value={baru.username} onChange={(e) => setBaru({ ...baru, username: e.target.value.toLowerCase() })} maxLength={30} bantuan="Huruf kecil, angka, titik, atau strip. Contoh: budi.s" />
          <Pilih label="Peran" nilai={baru.peran} ubah={(v) => setBaru({ ...baru, peran: v })} opsi={OPSI_PERAN} />
        </div>
      </Jendela>
      <Jendela buka={!!sandi} tutup={() => setSandi(null)} judul="Password sementara" kaki={<Tombol onClick={() => setSandi(null)}>Sudah saya catat</Tombol>}>
        <p className="text-sm text-tinta-2">Berikan password ini kepada <b>{sandi?.username}</b> secara langsung (jangan lewat grup). Password hanya ditampilkan sekali dan wajib diganti saat login pertama.</p>
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-hutan p-4 text-kertas">
          <code className="flex-1 text-xl font-bold tracking-wider">{sandi?.pw}</code>
          <Tombol kecil varian="emas" ikon={<Copy className="size-3.5" />} onClick={() => { navigator.clipboard?.writeText(sandi!.pw); beri('Disalin.'); }}>Salin</Tombol>
        </div>
      </Jendela>
    </Kartu>
  );
}
