import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { migrate } from './migrate.js';
import { pool } from './db.js';
import { pasangKeamanan } from './lib/security.js';
import { cekCsrf, muatSesi, wajibLogin, wajibSatker } from './lib/auth.js';
import { r as rAuth } from './routes/auth.js';
import { r as rVersi, rItem } from './routes/versi.js';
import { rAudit, rPengaturan, rPengguna, rRealisasi, rRingkasan, rSatker } from './routes/lainnya.js';
import { rMaster, rSso } from './routes/master.js';
import { rIntegrasi, rKunci } from './routes/integrasi.js';

export function buatApp() {
  const app = express();
  pasangKeamanan(app);
  app.use(compression());
  app.use(cookieParser());
  const jsonBiasa = express.json({ limit: '200kb', strict: true });
  app.use('/api', (req, res, next) => (req.path.startsWith('/integrasi/') || req.path.startsWith('/master/') ? next() : jsonBiasa(req, res, next)));

  app.get('/api/health', async (_req, res) => {
    try { await pool.query('SELECT 1'); res.json({ ok: true }); } catch { res.status(503).json({ ok: false }); }
  });

  // API untuk aplikasi lain (kunci API, tanpa cookie/login)
  app.use('/api/integrasi', express.json({ limit: '2mb', strict: true }), rIntegrasi);

  // API untuk aplikasi Master Admin (tanda tangan HMAC, tanpa cookie)
  app.use('/api/master', rMaster);

  app.use('/api', muatSesi);
  app.use('/api/auth', rAuth);
  app.use('/api/sso', rSso);

  const api = express.Router();
  api.use(wajibLogin, cekCsrf);
  // tidak butuh satker terpilih
  api.use('/satker', rSatker);
  api.use('/kunci-integrasi', rKunci);
  // semua data di bawah ini milik satu satker
  api.use('/versi', wajibSatker, rVersi);
  api.use('/item', wajibSatker, rItem);
  api.use('/ringkasan', wajibSatker, rRingkasan);
  api.use('/realisasi', wajibSatker, rRealisasi);
  api.use('/pengguna', wajibSatker, rPengguna);
  api.use('/pengaturan', wajibSatker, rPengaturan);
  api.use('/riwayat', wajibSatker, rAudit);
  app.use('/api', api);
  app.use('/api', (_req, res) => { res.status(404).json({ pesan: 'Alamat tidak ditemukan.' }); });

  // Tampilan web (hasil build React)
  const here = path.dirname(fileURLToPath(import.meta.url));
  const webDist = path.resolve(here, '../../web/dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist, {
      index: false, maxAge: '1y', immutable: true,
      setHeaders: (res, p) => { if (p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); },
    }));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  // Penanganan galat: jangan pernah bocorkan detail teknis ke pengguna
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.too.large' || err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ pesan: 'Ukuran data/file terlalu besar (maks. 15 MB).' });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ pesan: 'Format data tidak valid.' });
    if (err?.code?.startsWith?.('LIMIT_')) return res.status(400).json({ pesan: 'Unggahan tidak valid.' });
    console.error('[galat]', err);
    res.status(500).json({ pesan: 'Terjadi kesalahan pada server. Silakan coba lagi.' });
  });
  return app;
}

const langsung = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (langsung) {
  if (!config.databaseUrl) { console.error('DATABASE_URL belum diatur.'); process.exit(1); }
  await migrate();
  setInterval(() => { pool.query('DELETE FROM sessions WHERE kedaluwarsa < now()').catch(() => {}); }, 30 * 60_000).unref();
  buatApp().listen(config.port, () => console.log(`[auto-pok] berjalan di port ${config.port}`));
}
