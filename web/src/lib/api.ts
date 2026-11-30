/** Penghubung ke server. Semua permintaan lewat fungsi `api`. */
let csrf = '';
export const setCsrf = (t: string) => { csrf = t; };

export class ApiError extends Error {
  status: number;
  kode?: string;
  constructor(pesan: string, status: number, kode?: string) { super(pesan); this.status = status; this.kode = kode; }
}

type Opsi = { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal };

export async function api<T = any>(path: string, o: Opsi = {}): Promise<T> {
  const method = o.method ?? (o.body || o.form ? 'POST' : 'GET');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf;
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method, headers, credentials: 'same-origin', signal: o.signal,
      body: o.form ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined),
    });
  } catch {
    throw new ApiError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.', 0);
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json().catch(() => ({})) : null;
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('sesi-habis'));
    if (data?.kode === 'GANTI_PASSWORD') window.dispatchEvent(new Event('wajib-ganti'));
    if (data?.kode === 'PILIH_SATKER') window.dispatchEvent(new Event('pilih-satker'));
    throw new ApiError(data?.pesan || `Terjadi kesalahan (${res.status}).`, res.status, data?.kode);
  }
  return data as T;
}

/** Unduh file (misal Excel) dengan sesi yang sedang aktif. */
export async function unduh(path: string, namaFile: string) {
  const res = await fetch('/api' + path, { credentials: 'same-origin' });
  if (!res.ok) throw new ApiError('Gagal mengunduh file.', res.status);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = namaFile; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export type Peran = 'admin' | 'ppk' | 'operator' | 'pengamat';
export interface User { id: number; username: string; nama: string; peran: Peran; wajibGantiPassword: boolean; master: boolean; satkerId: number | null }
export interface SatkerAktif { id: number; kode: string; nama: string }
export type Level = 'program' | 'kegiatan' | 'kro' | 'ro' | 'komponen' | 'subkomponen' | 'akun' | 'detail';

export interface Item {
  id: number; parent_id: number | null; urutan: number; depth: number; level: Level; kode: string; uraian: string;
  volume: number | null; satuan: string; harga: number | null; jumlah: number; sumber_dana: string; sifat: string;
  keterangan: string; blokir: boolean; item_key: string;
}
export interface Versi {
  id: number; tahun: number; nama: string; jenis: 'penetapan' | 'revisi'; nomor: number | null; status: 'draf' | 'final';
  dasar_id: number | null; sumber: string; nama_file: string | null; catatan: string; dibuat_pada: string; ditetapkan_pada: string | null;
  dibuat_oleh: string | null; ditetapkan_oleh: string | null; total: number; jumlah_detail: number; peringatan: string[] | null;
}
export interface BarisBanding {
  key: string; id: number | null; depth: number; level: Level; kode: string; uraian: string; status: 'tetap' | 'ubah' | 'baru' | 'hapus';
  semula: { volume: number | null; satuan: string; harga: number | null; jumlah: number; uraian: string } | null;
  menjadi: { volume: number | null; satuan: string; harga: number | null; jumlah: number; blokir: boolean } | null;
  selisih: number;
}

export const bisaUbah = (p?: Peran) => p === 'admin' || p === 'ppk' || p === 'operator';
export const bisaTetapkan = (p?: Peran) => p === 'admin' || p === 'ppk';
