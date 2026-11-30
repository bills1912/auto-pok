import type { Level } from './api';

const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const fmtDes = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export const rupiah = (n: number | null | undefined) => (n === null || n === undefined ? '' : fmt.format(Math.round(n)));
export const rp = (n: number | null | undefined) => (n === null || n === undefined ? '' : 'Rp ' + fmt.format(Math.round(n)));
export const angkaDes = (n: number | null | undefined) => (n === null || n === undefined ? '' : fmtDes.format(n));

/** Ringkas: 7,26 M / 382,4 jt */
export const ringkas = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e12) return fmtDes.format(n / 1e12) + ' T';
  if (a >= 1e9) return fmtDes.format(n / 1e9) + ' M';
  if (a >= 1e6) return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(n / 1e6) + ' jt';
  return fmt.format(n);
};

/** Ubah teks "1.234.567,5" menjadi angka. */
export const bacaAngka = (s: string): number | null => {
  const t = s.replace(/\s|Rp/gi, '').replace(/\./g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export const tanggal = (s: string | null | undefined, jam = false) => {
  if (!s) return '-';
  return new Date(s).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', ...(jam ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
};

export const NAMA_LEVEL: Record<Level, string> = {
  program: 'Program', kegiatan: 'Kegiatan', kro: 'KRO', ro: 'RO', komponen: 'Komponen', subkomponen: 'Sub Komponen', akun: 'Akun', detail: 'Detail',
};
export const URUTAN_LEVEL: Level[] = ['program', 'kegiatan', 'kro', 'ro', 'komponen', 'subkomponen', 'akun', 'detail'];
export const levelAnak = (l: Level | null): Level | null => {
  if (l === null) return 'program';
  const i = URUTAN_LEVEL.indexOf(l);
  return i < URUTAN_LEVEL.length - 1 ? URUTAN_LEVEL[i + 1] : null;
};

export const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const NAMA_PERAN = { admin: 'Admin', ppk: 'PPK', operator: 'Operator', pengamat: 'Pengamat' } as const;

export const NAMA_AKSI: Record<string, string> = {
  login: 'Masuk', logout: 'Keluar', login_gagal: 'Gagal masuk', akun_dikunci: 'Akun dikunci', login_ditolak_terkunci: 'Masuk ditolak (terkunci)',
  ganti_password: 'Ganti password', impor_pdf: 'Impor PDF POK', buat_revisi: 'Buat revisi', tetapkan_versi: 'Menetapkan versi',
  hapus_draf: 'Hapus draf', ubah_baris: 'Ubah rincian', tambah_baris: 'Tambah rincian', hapus_baris: 'Hapus rincian',
  isi_realisasi: 'Isi RPD/realisasi', tambah_pengguna: 'Tambah pengguna', ubah_pengguna: 'Ubah pengguna', ubah_pengaturan: 'Ubah pengaturan',
  unduh_excel: 'Unduh Excel',
  reset_darurat_admin: 'Reset darurat password admin',
  buat_kunci_integrasi: 'Buat kunci integrasi', ubah_kunci_integrasi: 'Ubah izin kunci integrasi', cabut_kunci_integrasi: 'Cabut kunci integrasi',
};
