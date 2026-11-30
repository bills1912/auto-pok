/** Layar khusus akun master: memilih satker yang akan dibuka. */
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Building2, ChevronRight, Search, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { Kartu, Memuat, cx, useNotif } from '../components/ui';
import { LatarBuku } from './Masuk';
import { Kredit } from '../components/Kredit';

export interface SatkerRingkas { id: number; kode: string; kode_bps: string; nama: string; aktif: boolean; jumlah_pengguna: number; jumlah_versi: number }

export async function bukaSatker(id: number) {
  await api('/satker/pilih', { body: { id } });
}

export default function PilihSatker() {
  const { user, keluar, segarkan } = useSesi();
  const qc = useQueryClient();
  const { beri } = useNotif();
  const [cari, setCari] = useState('');
  const [memilih, setMemilih] = useState<number | null>(null);
  const q = useQuery({ queryKey: ['daftar-satker'], queryFn: () => api<SatkerRingkas[]>('/satker') });
  const daftar = useMemo(() => {
    const k = cari.trim().toLowerCase();
    return (q.data ?? []).filter((s) => !k || s.nama.toLowerCase().includes(k) || s.kode.includes(k) || s.kode_bps.includes(k));
  }, [q.data, cari]);
  const pilih = async (id: number) => {
    setMemilih(id);
    try { await bukaSatker(id); qc.clear(); await segarkan(); } catch (e) { beri((e as Error).message, 'galat'); setMemilih(null); }
  };
  return (
    <div className="relative min-h-svh overflow-hidden bg-hutan p-5">
      <LatarBuku />
      <div className="relative mx-auto max-w-2xl py-10">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mb-6 text-center text-kertas">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-kertas/10"><ShieldCheck className="size-6" /></span>
          <h1 className="font-display text-3xl font-semibold">Halo, {user?.nama}</h1>
          <p className="mt-1 text-sm text-kertas/70">Anda masuk sebagai master. Pilih satker yang ingin dibuka.</p>
        </motion.div>
        <Kartu className="p-4 sm:p-5">
          <div className="mb-3 flex h-11 items-center gap-2 rounded-xl border border-garis bg-white px-3 focus-within:border-hutan focus-within:ring-4 focus-within:ring-hutan/10">
            <Search className="size-4 text-tinta-2" />
            <input autoFocus value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama atau kode satker…" className="h-full w-full bg-transparent text-sm outline-none" />
          </div>
          {q.isLoading ? <Memuat /> : (
            <div className="max-h-[60vh] space-y-1.5 overflow-y-auto">
              {daftar.map((s, i) => (
                <motion.button key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }}
                  onClick={() => pilih(s.id)} disabled={memilih !== null}
                  className={cx('group flex w-full items-center gap-3 rounded-2xl border border-transparent px-3 py-3 text-left transition hover:border-garis hover:bg-kertas', !s.aktif && 'opacity-60')}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-hutan-muda text-hutan"><Building2 className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{s.nama}</span>
                    <span className="block text-xs text-tinta-2">{s.kode}{s.kode_bps && ` · BPS ${s.kode_bps}`} · {s.jumlah_pengguna} pengguna · {s.jumlah_versi} versi ditetapkan{!s.aktif && ' · nonaktif'}</span>
                  </span>
                  {memilih === s.id ? <span className="text-xs font-semibold text-hutan">Membuka…</span> : <ChevronRight className="size-5 text-tinta-2 transition group-hover:translate-x-1" />}
                </motion.button>
              ))}
              {!daftar.length && <p className="py-8 text-center text-sm text-tinta-2">Tidak ada satker. Tambahkan satker dari Master Admin.</p>}
            </div>
          )}
        </Kartu>
        <button onClick={() => keluar()} className="mx-auto mt-5 block text-sm text-kertas/70 underline hover:text-kertas">Keluar</button>
        <Kredit gelap className="mt-6" />
      </div>
    </div>
  );
}
