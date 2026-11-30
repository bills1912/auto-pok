import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, setCsrf, type SatkerAktif, type User } from './api';

interface SesiCtx {
  user: User | null;
  /** Satker yang sedang dibuka */
  satker: SatkerAktif | null;
  siap: boolean;
  masuk: (u: User, csrf: string) => void;
  keluar: (pesan?: string) => Promise<void>;
  segarkan: () => Promise<void>;
  pesanKeluar: string;
}
const Ctx = createContext<SesiCtx>(null!);
export const useSesi = () => useContext(Ctx);

export function PenyediaSesi({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [satker, setSatker] = useState<SatkerAktif | null>(null);
  const [siap, setSiap] = useState(false);
  const [pesanKeluar, setPesanKeluar] = useState('');
  const [idleMenit, setIdleMenit] = useState(30);
  const qc = useQueryClient();
  const aktifTerakhir = useRef(Date.now());

  const segarkan = useCallback(async () => {
    try {
      const r = await api<{ user: User; satker: SatkerAktif | null; csrf: string; idleMenit: number }>('/auth/me');
      setCsrf(r.csrf); setUser(r.user); setSatker(r.satker); setIdleMenit(r.idleMenit);
    } catch { setUser(null); }
    setSiap(true);
  }, []);

  useEffect(() => { segarkan(); }, [segarkan]);

  const masuk = (u: User, csrf: string) => { setCsrf(csrf); setUser(u); setPesanKeluar(''); aktifTerakhir.current = Date.now(); segarkan(); };

  const keluar = useCallback(async (pesan = '') => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* abaikan */ }
    setCsrf(''); setUser(null); setPesanKeluar(pesan); qc.clear();
  }, [qc]);

  // Sesi habis dari server
  useEffect(() => {
    const h = () => { setUser(null); setCsrf(''); qc.clear(); setPesanKeluar('Sesi Anda telah berakhir. Silakan masuk kembali.'); };
    const g = () => segarkan();
    window.addEventListener('sesi-habis', h); window.addEventListener('wajib-ganti', g); window.addEventListener('pilih-satker', g);
    return () => { window.removeEventListener('sesi-habis', h); window.removeEventListener('wajib-ganti', g); window.removeEventListener('pilih-satker', g); };
  }, [qc, segarkan]);

  // Keluar otomatis bila tidak ada aktivitas (melindungi data bila komputer ditinggal)
  useEffect(() => {
    if (!user) return;
    const catat = () => { aktifTerakhir.current = Date.now(); };
    const ev = ['mousemove', 'keydown', 'pointerdown', 'scroll', 'touchstart'];
    ev.forEach((e) => window.addEventListener(e, catat, { passive: true }));
    const t = setInterval(() => {
      if (Date.now() - aktifTerakhir.current > idleMenit * 60_000) keluar('Anda otomatis keluar karena tidak ada aktivitas.');
    }, 20_000);
    // jaga sesi server tetap hidup selama pengguna aktif
    const p = setInterval(() => { if (Date.now() - aktifTerakhir.current < 5 * 60_000) api('/auth/me').catch(() => {}); }, 4 * 60_000);
    return () => { ev.forEach((e) => window.removeEventListener(e, catat)); clearInterval(t); clearInterval(p); };
  }, [user, idleMenit, keluar]);

  return <Ctx.Provider value={{ user, satker, siap, masuk, keluar, segarkan, pesanKeluar }}>{children}</Ctx.Provider>;
}
