/**
 * API MASTER ADMIN — dipanggil HANYA oleh aplikasi "Master Admin" (server ke server).
 *
 * Keamanan: setiap permintaan ditandatangani HMAC-SHA256 dengan rahasia bersama MASTER_API_SECRET
 * (variabel Railway, minimal 32 karakter, sama persis dengan yang disimpan di Master Admin).
 *   X-Master-Waktu : waktu kirim (milidetik)        → ditolak bila selisih > 5 menit
 *   X-Master-Nonce : acak sekali pakai               → ditolak bila dipakai ulang (anti replay)
 *   X-Master-Tanda : hex(HMAC(rahasia, METHOD \n PATH \n WAKTU \n NONCE \n sha256(BODY)))
 * Tanpa MASTER_API_SECRET, seluruh API ini mati (503).
 *
 * Login sekali klik (SSO): Master Admin meminta POST /api/master/sso → aplikasi membuat token sekali pakai
 * (berlaku 60 detik) dan mengembalikan URL /api/sso/<token>. Browser master membuka URL itu dan langsung masuk
 * sebagai akun master (peran "master": bisa membuka satker mana pun).
 *
 * Protokol yang sama dipakai Seemitra Lite, sehingga Master Admin bisa mengelola semua aplikasi dengan cara seragam.
 */
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { one, q } from '../db.js';
import { config } from '../config.js';
import { buatSesi, catatAudit, ipDari } from '../lib/auth.js';

const sha = (s: string | Buffer) => crypto.createHash('sha256').update(s).digest('hex');
const nonceTerpakai = new Map<string, number>();
setInterval(() => { const t = Date.now() - 11 * 60_000; for (const [k, v] of nonceTerpakai) if (v < t) nonceTerpakai.delete(k); }, 60_000).unref();

/** Memeriksa tanda tangan Master Admin. Body mentah disimpan di req.body (sudah di-parse). */
function wajibTandaMaster(req: Request, res: Response, next: NextFunction) {
  const rahasia = config.masterApiSecret;
  if (!rahasia || rahasia.length < 32) return res.status(503).json({ pesan: 'API Master belum diaktifkan (MASTER_API_SECRET belum diatur).' });
  const waktu = Number(req.get('x-master-waktu'));
  const nonce = req.get('x-master-nonce') || '';
  const tanda = req.get('x-master-tanda') || '';
  if (!Number.isFinite(waktu) || Math.abs(Date.now() - waktu) > 5 * 60_000) return res.status(401).json({ pesan: 'Waktu permintaan tidak valid.' });
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(nonce) || nonceTerpakai.has(nonce)) return res.status(401).json({ pesan: 'Permintaan ditolak (nonce).' });
  const mentah: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const pesan = `${req.method}\n${req.originalUrl}\n${waktu}\n${nonce}\n${sha(mentah)}`;
  const harap = crypto.createHmac('sha256', rahasia).update(pesan).digest('hex');
  const a = Buffer.from(harap); const b = Buffer.from(tanda);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ pesan: 'Tanda tangan Master Admin tidak valid.' });
  nonceTerpakai.set(nonce, Date.now());
  try { req.body = mentah.length ? JSON.parse(mentah.toString('utf8')) : {}; } catch { return res.status(400).json({ pesan: 'Format data tidak valid.' }); }
  next();
}

const AKTOR = { id: null as unknown as number, username: 'master-admin' };
const audit = (req: Request, aksi: string, objek: string, detail: unknown, satkerId: number | null) => catatAudit(req, aksi, objek, detail, AKTOR, satkerId);
const PERAN = z.enum(['admin', 'ppk', 'operator', 'pengamat']);
const idP = z.coerce.number().int().positive();
const sandiSementara = () => {
  const huruf = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = ''; for (let i = 0; i < 8; i++) s += huruf[crypto.randomInt(huruf.length)];
  return s + crypto.randomInt(10, 99) + '!';
};

export const rMaster = Router();
rMaster.use(express.raw({ type: '*/*', limit: '200kb' }), wajibTandaMaster);

rMaster.get('/info', async (_req, res) => {
  const n = await one<any>(`SELECT (SELECT count(*)::int FROM satker) satker, (SELECT count(*)::int FROM satker WHERE aktif) satker_aktif,
    (SELECT count(*)::int FROM users WHERE peran <> 'master') pengguna,
    (SELECT max(waktu) FROM audit_log) aktivitas_terakhir`);
  res.json({
    aplikasi: 'auto-pok', nama: 'Auto POK', protokol: 1,
    keterangan: 'Pengelolaan POK: impor PDF SAKTI, revisi, penetapan, RPD & realisasi',
    peran: [
      { kode: 'admin', nama: 'Admin satker', keterangan: 'Semua akses di satkernya + kelola pengguna' },
      { kode: 'ppk', nama: 'PPK', keterangan: 'Ubah draf + menetapkan versi' },
      { kode: 'operator', nama: 'Operator', keterangan: 'Unggah PDF, ubah draf, isi realisasi' },
      { kode: 'pengamat', nama: 'Pengamat', keterangan: 'Hanya melihat' },
    ],
    jumlahSatker: n.satker, jumlahSatkerAktif: n.satker_aktif, jumlahPengguna: n.pengguna, aktivitasTerakhir: n.aktivitas_terakhir,
    kolomSatker: { kode: 'Kode satker (6 angka SAKTI)', kodeBps: 'Kode BPS (4 angka)' },
  });
});

rMaster.get('/satker', async (_req, res) => {
  const rows = await q(`SELECT s.id, s.kode, s.kode_bps AS "kodeBps", s.nama, s.aktif, s.dibuat_pada AS "dibuatPada",
      (SELECT count(*)::int FROM users u WHERE u.satker_id = s.id) AS "jumlahPengguna",
      (SELECT v.nama FROM versions v WHERE v.satker_id = s.id AND v.status = 'final' ORDER BY v.ditetapkan_pada DESC LIMIT 1) AS "versiBerlaku",
      (SELECT max(a.waktu) FROM audit_log a WHERE a.satker_id = s.id) AS "aktivitasTerakhir"
    FROM satker s ORDER BY s.aktif DESC, s.kode`);
  res.json(rows);
});

const SatkerBaru = z.object({
  kode: z.string().trim().regex(/^\d{6}$/, 'Kode satker berupa 6 angka (kode SAKTI).'),
  kodeBps: z.string().trim().regex(/^\d{0,4}$/, 'Kode BPS berupa 4 angka.').default(''),
  nama: z.string().trim().min(3).max(150),
  kota: z.string().trim().max(60).default(''),
}).strict();

rMaster.post('/satker', async (req, res) => {
  const p = SatkerBaru.safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: p.error.issues[0]?.message || 'Data tidak valid.' });
  if (await one('SELECT 1 FROM satker WHERE kode = $1', [p.data.kode])) return res.status(409).json({ pesan: `Kode satker ${p.data.kode} sudah terdaftar.` });
  const r = await one<{ id: number }>(`INSERT INTO satker (kode, kode_bps, nama, kota) VALUES ($1,$2,$3,$4) RETURNING id`,
    [p.data.kode, p.data.kodeBps, p.data.nama, p.data.kota]);
  await audit(req, 'master_tambah_satker', 'satker:' + r!.id, p.data, r!.id);
  res.json({ id: r!.id });
});

rMaster.patch('/satker/:id', async (req, res) => {
  const id = idP.safeParse(req.params.id);
  const p = SatkerBaru.partial().extend({ aktif: z.boolean().optional() }).strict().safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ pesan: p.success ? 'ID tidak valid.' : p.error.issues[0]?.message || 'Data tidak valid.' });
  const sk = await one<any>('SELECT * FROM satker WHERE id = $1', [id.data]);
  if (!sk) return res.status(404).json({ pesan: 'Satker tidak ditemukan.' });
  if (p.data.kode && p.data.kode !== sk.kode && await one('SELECT 1 FROM satker WHERE kode = $1', [p.data.kode])) {
    return res.status(409).json({ pesan: `Kode satker ${p.data.kode} sudah dipakai.` });
  }
  await q(`UPDATE satker SET kode = COALESCE($2, kode), kode_bps = COALESCE($3, kode_bps), nama = COALESCE($4, nama),
    kota = COALESCE($5, kota), aktif = COALESCE($6, aktif) WHERE id = $1`,
    [sk.id, p.data.kode ?? null, p.data.kodeBps ?? null, p.data.nama ?? null, p.data.kota ?? null, p.data.aktif ?? null]);
  if (p.data.aktif === false) await q('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE satker_id = $1)', [sk.id]);
  await audit(req, 'master_ubah_satker', 'satker:' + sk.id, p.data, sk.id);
  res.json({ ok: true });
});

rMaster.get('/satker/:id/pengguna', async (req, res) => {
  const id = idP.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ pesan: 'ID tidak valid.' });
  res.json(await q(`SELECT id, username, nama, peran, aktif, login_terakhir AS "loginTerakhir", dibuat_pada AS "dibuatPada",
      (terkunci_sampai > now()) AS terkunci FROM users WHERE satker_id = $1 ORDER BY peran = 'admin' DESC, id`, [id.data]));
});

rMaster.post('/satker/:id/pengguna', async (req, res) => {
  const id = idP.safeParse(req.params.id);
  const p = z.object({
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, 'Username 3–30 karakter: huruf kecil, angka, titik, strip.'),
    nama: z.string().trim().min(2).max(100), peran: PERAN,
  }).strict().safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ pesan: p.success ? 'ID tidak valid.' : p.error.issues[0]?.message || 'Data tidak valid.' });
  const sk = await one<any>('SELECT id FROM satker WHERE id = $1', [id.data]);
  if (!sk) return res.status(404).json({ pesan: 'Satker tidak ditemukan.' });
  if (await one('SELECT 1 FROM users WHERE username = $1', [p.data.username])) return res.status(409).json({ pesan: 'Username sudah dipakai (username berlaku untuk semua satker).' });
  const pw = sandiSementara();
  const u = await one<{ id: number }>(`INSERT INTO users (username, nama, peran, password_hash, satker_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [p.data.username, p.data.nama, p.data.peran, await bcrypt.hash(pw, 12), sk.id]);
  await audit(req, 'master_tambah_pengguna', 'user:' + u!.id, { username: p.data.username, peran: p.data.peran }, sk.id);
  res.json({ id: u!.id, passwordSementara: pw });
});

rMaster.patch('/pengguna/:id', async (req, res) => {
  const id = idP.safeParse(req.params.id);
  const p = z.object({ nama: z.string().trim().min(2).max(100).optional(), peran: PERAN.optional(), aktif: z.boolean().optional(),
    resetPassword: z.boolean().optional(), bukaKunci: z.boolean().optional() }).strict().safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  const u = await one<any>(`SELECT * FROM users WHERE id = $1 AND peran <> 'master'`, [id.data]);
  if (!u) return res.status(404).json({ pesan: 'Pengguna tidak ditemukan.' });
  const pw = p.data.resetPassword ? sandiSementara() : null;
  await q(`UPDATE users SET nama = COALESCE($2, nama), peran = COALESCE($3, peran), aktif = COALESCE($4, aktif),
      password_hash = COALESCE($5, password_hash), wajib_ganti_password = CASE WHEN $5::text IS NOT NULL THEN TRUE ELSE wajib_ganti_password END,
      gagal_login = CASE WHEN $6 THEN 0 ELSE gagal_login END, terkunci_sampai = CASE WHEN $6 THEN NULL ELSE terkunci_sampai END
    WHERE id = $1`,
    [u.id, p.data.nama ?? null, p.data.peran ?? null, p.data.aktif ?? null, pw ? await bcrypt.hash(pw, 12) : null, Boolean(p.data.bukaKunci || pw)]);
  if (pw || p.data.aktif === false || p.data.peran) await q('DELETE FROM sessions WHERE user_id = $1', [u.id]);
  await audit(req, 'master_ubah_pengguna', 'user:' + u.id, { ...p.data, resetPassword: Boolean(pw), username: u.username }, u.satker_id);
  res.json({ ok: true, passwordSementara: pw });
});

rMaster.get('/riwayat', async (req, res) => {
  const satker = idP.safeParse(req.query.satker);
  const batas = z.coerce.number().int().min(1).max(200).catch(50).parse(req.query.batas);
  res.json(await q(`SELECT a.id, a.waktu, a.username, a.aksi, a.objek, a.ip, s.kode AS "satkerKode", s.nama AS "satkerNama"
    FROM audit_log a LEFT JOIN satker s ON s.id = a.satker_id
    WHERE ($1::int IS NULL OR a.satker_id = $1) ORDER BY a.waktu DESC LIMIT $2`, [satker.success ? satker.data : null, batas]));
});

/* ---------- Login sekali klik (SSO) ---------- */
interface TokenSso { nama: string; satkerId: number | null; kedaluwarsa: number }
const tokenSso = new Map<string, TokenSso>();
setInterval(() => { const t = Date.now(); for (const [k, v] of tokenSso) if (v.kedaluwarsa < t) tokenSso.delete(k); }, 30_000).unref();

rMaster.post('/sso', async (req, res) => {
  const p = z.object({ nama: z.string().trim().min(1).max(80).default('Master'), satkerId: z.number().int().positive().nullable().default(null) }).strict().safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  if (p.data.satkerId && !(await one('SELECT 1 FROM satker WHERE id = $1', [p.data.satkerId]))) return res.status(404).json({ pesan: 'Satker tidak ditemukan.' });
  const token = crypto.randomBytes(32).toString('base64url');
  tokenSso.set(sha(token), { nama: p.data.nama, satkerId: p.data.satkerId, kedaluwarsa: Date.now() + 60_000 });
  const host = config.publicUrl || `https://${req.get('host')}`;
  res.json({ url: `${host.replace(/\/$/, '')}/api/sso/${token}`, berlakuDetik: 60 });
});

/** Dibuka browser master (GET biasa). Token sekali pakai → sesi master → kembali ke beranda. */
export const rSso = Router();
rSso.get('/:token', async (req, res) => {
  const kunci = sha(String(req.params.token || ''));
  const t = tokenSso.get(kunci);
  tokenSso.delete(kunci);
  if (!t || t.kedaluwarsa < Date.now()) return res.status(410).type('text/plain').send('Tautan masuk sudah kedaluwarsa. Buka lagi dari Master Admin.');
  let m = await one<{ id: number }>(`SELECT id FROM users WHERE peran = 'master' ORDER BY id LIMIT 1`);
  if (!m) {
    m = await one<{ id: number }>(`INSERT INTO users (username, nama, peran, password_hash, wajib_ganti_password, satker_id)
      VALUES ('#master', $1, 'master', $2, FALSE, NULL) RETURNING id`, [t.nama, await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)]);
  } else {
    await q('UPDATE users SET nama = $2, aktif = TRUE, login_terakhir = now() WHERE id = $1', [m.id, t.nama]);
  }
  await buatSesi(res, req, m!.id);
  // satker yang langsung dibuka (bila dipilih di Master Admin)
  if (t.satkerId) {
    await q(`UPDATE sessions SET satker_aktif = $2 WHERE user_id = $1 AND id_hash = (SELECT id_hash FROM sessions WHERE user_id = $1 ORDER BY dibuat_pada DESC LIMIT 1)`, [m!.id, t.satkerId]);
  }
  await catatAudit(req, 'master_masuk_sso', 'user:' + m!.id, { ip: ipDari(req) }, { id: m!.id, username: `${t.nama} (master)` }, t.satkerId);
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(303, '/');
});
