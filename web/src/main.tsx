import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/fraunces';
import './index.css';
import { ApiError } from './lib/api';
import { PenyediaSesi, useSesi } from './lib/sesi';
import { PenyediaNotif, Memuat } from './components/ui';
import Tata, { PenyediaTahun } from './components/Tata';
import Masuk from './pages/Masuk';
import Beranda from './pages/Beranda';
import Pok from './pages/Pok';
import Revisi, { CapPenetapan } from './pages/Revisi';
import Banding from './pages/Banding';
import Realisasi from './pages/Realisasi';
import Panduan from './pages/Panduan';
import { Pengaturan, Riwayat, WajibGanti } from './pages/Lainnya';

const qc = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 },
  },
});

function Aplikasi() {
  const { user, siap } = useSesi();
  if (!siap) return <div className="grid min-h-svh place-items-center"><Memuat teks="Menyiapkan…" /></div>;
  return (
    <AnimatePresence mode="wait">
      {!user ? (
        <motion.div key="masuk" exit={{ opacity: 0 }}><Masuk /></motion.div>
      ) : user.wajibGantiPassword ? (
        <motion.div key="ganti" initial={{ opacity: 0 }} animate={{ opacity: 1 }}><WajibGanti /></motion.div>
      ) : (
        <motion.div key="app" initial={{ opacity: 0, scale: 0.99 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}>
          <PenyediaTahun>
            <Routes>
              <Route element={<Tata />}>
                <Route index element={<Beranda />} />
                <Route path="pok" element={<Pok />} />
                <Route path="revisi" element={<Revisi />} />
                <Route path="revisi/:id" element={<Banding />} />
                <Route path="realisasi" element={<Realisasi />} />
                <Route path="riwayat" element={user.peran === 'admin' || user.peran === 'ppk' ? <Riwayat /> : <Navigate to="/" />} />
                <Route path="pengaturan" element={<Pengaturan />} />
                <Route path="panduan" element={<Panduan />} />
                <Route path="*" element={<Navigate to="/" />} />
              </Route>
            </Routes>
            <CapPenetapan />
          </PenyediaTahun>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <PenyediaNotif>
          <PenyediaSesi>
            <Aplikasi />
          </PenyediaSesi>
        </PenyediaNotif>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
