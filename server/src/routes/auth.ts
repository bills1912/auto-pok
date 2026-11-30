import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, q } from '../db.js';
import { config } from '../config.js';
import { buatCaptcha, cekCaptcha } from '../lib/captcha.js';
import { batasCaptcha, batasLogin } from '../lib/security.js';
import { buatSesi, catatAudit, hapusSesi, ipDari, wajibSesi, cekCsrf } from '../lib/auth.js';

export const r = Router();

// Hash palsu agar waktu respons sama untuk username yang tidak ada (anti user-enumeration)
const HASH_PALSU = bcrypt.hashSync('tidak-dipakai-' + Math.random(), 12);

export const aturanPassword = z.string()
  .min(10, 'Password minimal 10 karakter.')
  .max(128, 'Password terlalu panjang.')
  .regex(/[A-Za-z]/, 'Password harus mengandung huruf.')
  .regex(/\d/, 'Password harus mengandung angka.');

r.get('/captcha', batasCaptcha, (_req, res) => { res.json(buatCaptcha()); });

const LoginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(50),
  password: z.string().min(1).max(128),
  captchaId: z.string().max(64).optional(),
  captchaJawaban: z.string().max(12).optional(),
  turnstileToken: z.string().max(4096).optional(),
});

const GAGAL = 'Username, password, atau CAPTCHA salah.';

r.post('/login', batasLogin, async (req, res) => {
  const p = LoginSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: 'Data login tidak lengkap.' });
  const { username, password } = p.data;

  if (!(await cekCaptcha(p.data, ipDari(req)))) {
    return res.status(400).json({ pesan: 'CAPTCHA salah atau kedaluwarsa. Silakan coba lagi.', kode: 'CAPTCHA' });
  }

  const u = await one<any>(`SELECT u.*, s.aktif AS satker_aktif FROM users u LEFT JOIN satker s ON s.id = u.satker_id WHERE u.username = $1`, [username]);
  const cocok = await bcrypt.compare(password, u?.password_hash ?? HASH_PALSU);

  if (u && u.terkunci_sampai && new Date(u.terkunci_sampai).getTime() > Date.now()) {
    await catatAudit(req, 'login_ditolak_terkunci', 'user:' + u.id, null, { id: u.id, username: u.username }, u.satker_id);
    const menit = Math.ceil((new Date(u.terkunci_sampai).getTime() - Date.now()) / 60_000);
    return res.status(423).json({ pesan: `Akun dikunci sementara karena terlalu banyak percobaan. Coba lagi dalam ${menit} menit.` });
  }
  if (u && cocok && u.aktif && u.satker_aktif === false) {
    return res.status(403).json({ pesan: 'Satker Anda sedang dinonaktifkan. Hubungi pengelola aplikasi.' });
  }
  if (!u || !cocok || !u.aktif) {
    if (u) {
      const gagal = u.gagal_login + 1;
      const kunci = gagal >= config.maxLoginFailures;
      await q(`UPDATE users SET gagal_login = $2, terkunci_sampai = $3 WHERE id = $1`,
        [u.id, kunci ? 0 : gagal, kunci ? new Date(Date.now() + config.lockMinutes * 60_000) : null]);
      await catatAudit(req, kunci ? 'akun_dikunci' : 'login_gagal', 'user:' + u.id, null, { id: u.id, username: u.username }, u.satker_id);
    } else {
      await catatAudit(req, 'login_gagal', 'username:' + username.slice(0, 50));
    }
    return res.status(401).json({ pesan: GAGAL });
  }

  await q(`UPDATE users SET gagal_login = 0, terkunci_sampai = NULL, login_terakhir = now() WHERE id = $1`, [u.id]);
  const csrf = await buatSesi(res, req, u.id);
  await catatAudit(req, 'login', 'user:' + u.id, null, { id: u.id, username: u.username }, u.satker_id);
  res.json({
    user: { id: u.id, username: u.username, nama: u.nama, peran: u.peran, wajibGantiPassword: u.wajib_ganti_password, lewat: null, satkerId: u.satker_id },
    csrf,
  });
});

r.get('/me', async (req, res) => {
  if (!req.user) return res.status(401).json({ pesan: 'Belum masuk.' });
  const { id, username, nama, peran, wajibGantiPassword, csrf, lewat, satkerId } = req.user;
  const satker = satkerId ? await one<any>('SELECT id, kode, nama FROM satker WHERE id = $1', [satkerId]) : null;
  res.json({ user: { id, username, nama, peran, wajibGantiPassword, lewat, satkerId }, satker, csrf, idleMenit: config.idleMinutes });
});

r.post('/logout', wajibSesi, cekCsrf, async (req, res) => {
  await catatAudit(req, 'logout', 'user:' + req.user!.id);
  await hapusSesi(req, res);
  res.json({ ok: true });
});

const GantiSchema = z.object({ passwordLama: z.string().min(1).max(128), passwordBaru: aturanPassword });

r.post('/ganti-password', wajibSesi, cekCsrf, async (req, res) => {
  if (req.user!.lewat) return res.status(403).json({ pesan: 'Sesi ini dibuka dari Master Admin. Password hanya bisa diganti oleh pemilik akun.' });
  const p = GantiSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: p.error.issues[0]?.message || 'Data tidak valid.' });
  const u = await one<any>('SELECT * FROM users WHERE id = $1', [req.user!.id]);
  if (!u || !(await bcrypt.compare(p.data.passwordLama, u.password_hash))) {
    return res.status(400).json({ pesan: 'Password lama salah.' });
  }
  if (p.data.passwordBaru.toLowerCase().includes(u.username)) {
    return res.status(400).json({ pesan: 'Password tidak boleh memuat username.' });
  }
  if (await bcrypt.compare(p.data.passwordBaru, u.password_hash)) {
    return res.status(400).json({ pesan: 'Password baru harus berbeda dari password lama.' });
  }
  await q('UPDATE users SET password_hash = $2, wajib_ganti_password = FALSE WHERE id = $1', [u.id, await bcrypt.hash(p.data.passwordBaru, 12)]);
  // keluarkan sesi lain
  await q('DELETE FROM sessions WHERE user_id = $1 AND id_hash <> $2', [u.id, req.user!.sessionHash]);
  await catatAudit(req, 'ganti_password', 'user:' + u.id);
  res.json({ ok: true });
});
