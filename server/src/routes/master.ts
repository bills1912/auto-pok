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
 * Login sekali klik (SSO): Master Admin meminta POST /api/master/sso {satkerId, penggunaId?} → token sekali pakai
 * (berlaku 60 detik) → browser membuka /api/sso/<token> dan masuk sebagai SATU akun nyata di satker itu
 * (bawaan: admin aktif pertama). Tidak ada akun master di aplikasi ini; tindakan tercatat "<username> (via Master Admin)".
 *
 * Protokol yang sama dipakai Seemitra Lite, sehingga Master Admin bisa mengelola semua aplikasi dengan cara seragam.
 */
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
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


/** Versi aplikasi (dari "version" di package.json) + kode commit build Railway — ditampilkan sebagai chip di Master Admin. */
const VERSI = (() => {
  for (const p of ['../../../web/dist/versi.json', '../../../package.json']) {
    try { const v = JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8')); if (v.versi || v.version) return String(v.versi ?? v.version); } catch { /* coba berikutnya */ }
  }
  return null;
})();
const KOMIT = (process.env.RAILWAY_GIT_COMMIT_SHA ?? '').slice(0, 7) || null;

rMaster.get('/info', async (_req, res) => {
  const n = await one<any>(`SELECT (SELECT count(*)::int FROM satker) satker, (SELECT count(*)::int FROM satker WHERE aktif) satker_aktif,
    (SELECT count(*)::int FROM users) pengguna,
    (SELECT max(waktu) FROM audit_log) aktivitas_terakhir`);
  res.json({
    versi: VERSI, komit: KOMIT,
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
    caraBuatPengguna: 'sandi',
    multiSatker: true,
    fitur: ['statistik', 'riwayat', 'log-masuk', 'sesi', 'kunci-integrasi', 'sso-pengguna', 'hapus-pengguna'],
  });
});

rMaster.get('/satker', async (_req, res) => {
  const rows = await q(`SELECT s.id, s.kode, s.kode_bps AS "kodeBps", s.nama, s.aktif, s.dibuat_pada AS "dibuatPada",
      (SELECT count(*)::int FROM users u WHERE u.satker_id = s.id) AS "jumlahPengguna",
      (SELECT v.nama FROM versions v WHERE v.satker_id = s.id AND v.status = 'final' ORDER BY v.ditetapkan_pada DESC LIMIT 1) AS "versiBerlaku",
      (SELECT max(a.waktu) FROM audit_log a WHERE a.satker_id = s.id) AS "aktivitasTerakhir",
      (SELECT count(*)::int FROM users u WHERE u.satker_id = s.id AND u.aktif AND u.peran = 'admin') AS admin,
      (SELECT count(*)::int FROM users u WHERE u.satker_id = s.id AND u.terkunci_sampai > now()) AS terkunci,
      (SELECT count(*)::int FROM versions v WHERE v.satker_id = s.id AND v.status = 'final') AS versi,
      (SELECT count(*)::int FROM versions v WHERE v.satker_id = s.id AND v.status <> 'final') AS draf,
      (SELECT count(*)::int FROM sessions x JOIN users u ON u.id = x.user_id WHERE u.satker_id = s.id AND x.kedaluwarsa > now()
         AND x.aktif_terakhir > now() - make_interval(mins => $1)) AS sesi,
      (SELECT t.tahun_aktif FROM satker t WHERE t.id = s.id) AS tahun
    FROM satker s ORDER BY s.aktif DESC, s.kode`, [config.idleMinutes]);
  res.json(rows.map((x: any) => {
    const { admin, terkunci, versi, draf, sesi, tahun, ...dasar } = x;
    return { ...dasar, angka: [
      { label: 'Admin', nilai: admin, peringatan: admin === 0 && x.aktif },
      { label: 'Akun terkunci', nilai: terkunci, peringatan: terkunci > 0 },
      { label: 'Versi ditetapkan', nilai: versi }, { label: 'Draf', nilai: draf },
      { label: 'Tahun aktif', nilai: tahun ?? '—' }, { label: 'Sedang masuk', nilai: sesi },
    ] };
  }));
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
  const u = await one<any>('SELECT * FROM users WHERE id = $1', [id.data]);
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

/** Hapus akun permanen. Sesi ikut terhapus; data POK yang pernah dibuat/diubah tetap ada (kolom pembuatnya jadi kosong,
 *  nama tetap tercatat di riwayat). Master Admin wajib mengirim username sebagai konfirmasi. */
rMaster.post('/pengguna/:id/hapus', async (req, res) => {
  const id = idP.safeParse(req.params.id);
  const p = z.object({ konfirmasi: z.string().trim().max(60) }).strict().safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  const u = await one<any>('SELECT id, username, satker_id FROM users WHERE id = $1', [id.data]);
  if (!u) return res.status(404).json({ pesan: 'Pengguna tidak ditemukan.' });
  if (p.data.konfirmasi.toLowerCase() !== String(u.username).toLowerCase()) return res.status(400).json({ pesan: 'Konfirmasi username tidak cocok.' });
  await q('DELETE FROM sessions WHERE user_id = $1', [u.id]);
  await q('DELETE FROM users WHERE id = $1', [u.id]);
  await audit(req, 'master_hapus_pengguna', 'user:' + u.id, { username: u.username }, u.satker_id);
  res.json({ ok: true });
});

rMaster.get('/riwayat', async (req, res) => {
  const satker = idP.safeParse(req.query.satker);
  const batas = z.coerce.number().int().min(1).max(200).catch(50).parse(req.query.batas);
  res.json(await q(`SELECT a.id, a.waktu, a.username, a.aksi, a.objek, a.ip, s.kode AS "satkerKode", s.nama AS "satkerNama"
    FROM audit_log a LEFT JOIN satker s ON s.id = a.satker_id
    WHERE ($1::int IS NULL OR a.satker_id = $1) ORDER BY a.waktu DESC LIMIT $2`, [satker.success ? satker.data : null, batas]));
});

/* ---------- Catatan masuk ---------- */
const AKSI_MASUK = ['login', 'login_gagal', 'akun_dikunci', 'login_ditolak_terkunci', 'masuk_lewat_master_admin'];
rMaster.get('/log-masuk', async (req, res) => {
  const satker = idP.safeParse(req.query.satker);
  const batas = z.coerce.number().int().min(1).max(300).catch(150).parse(req.query.batas);
  const rows = await q<any>(`SELECT a.id, a.waktu, a.username, a.aksi, a.ip, a.detail, s.kode, s.nama FROM audit_log a LEFT JOIN satker s ON s.id = a.satker_id
    WHERE a.aksi = ANY($1) AND ($2::int IS NULL OR a.satker_id = $2) ORDER BY a.waktu DESC LIMIT $3`, [AKSI_MASUK, satker.success ? satker.data : null, batas]);
  const label: Record<string, string> = { login: 'berhasil', login_gagal: 'gagal: sandi/username salah', akun_dikunci: 'gagal: akun dikunci 15 menit',
    login_ditolak_terkunci: 'ditolak: akun sedang terkunci', masuk_lewat_master_admin: 'berhasil (via Master Admin)' };
  res.json(rows.map((r) => ({ id: r.id, waktu: r.waktu, username: r.username, ip: r.ip, hasil: label[r.aksi] ?? r.aksi,
    berhasil: r.aksi === 'login' || r.aksi === 'masuk_lewat_master_admin', satkerKode: r.kode, satkerNama: r.nama })));
});

/* ---------- Sesi aktif ---------- */
rMaster.get('/sesi', async (req, res) => {
  const satker = idP.safeParse(req.query.satker);
  const rows = await q<any>(`SELECT left(x.id_hash, 16) AS id, x.dibuat_pada, x.aktif_terakhir, x.ip, x.user_agent, x.lewat, u.username, s.kode, s.nama
    FROM sessions x JOIN users u ON u.id = x.user_id LEFT JOIN satker s ON s.id = u.satker_id
    WHERE x.kedaluwarsa > now() AND x.aktif_terakhir > now() - make_interval(mins => $1) AND ($2::int IS NULL OR u.satker_id = $2)
    ORDER BY x.aktif_terakhir DESC LIMIT 300`, [config.idleMinutes, satker.success ? satker.data : null]);
  res.json(rows.map((r) => ({ id: r.id, username: r.username, satkerKode: r.kode, satkerNama: r.nama, ip: r.ip, perangkat: r.user_agent,
    dibuat: r.dibuat_pada, terakhirAktif: r.aktif_terakhir, lewatMasterAdmin: Boolean(r.lewat) })));
});
rMaster.post('/sesi/cabut', async (req, res) => {
  const p = z.object({ id: z.string().regex(/^[0-9a-f]{16}$/).optional(), semuaSatker: z.number().int().positive().optional() }).strict().safeParse(req.body);
  if (!p.success || (!p.data.id && !p.data.semuaSatker)) return res.status(400).json({ pesan: 'Data tidak valid.' });
  if (p.data.semuaSatker) {
    const r = await q('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE satker_id = $1) RETURNING 1', [p.data.semuaSatker]);
    await audit(req, 'master_akhiri_semua_sesi', 'satker:' + p.data.semuaSatker, { jumlah: r.length }, p.data.semuaSatker);
    return res.json({ ok: true });
  }
  const r = await one<{ satker_id: number | null }>(`DELETE FROM sessions x USING users u WHERE u.id = x.user_id AND left(x.id_hash, 16) = $1 RETURNING u.satker_id`, [p.data.id]);
  if (!r) return res.status(404).json({ pesan: 'Sesi tidak ditemukan.' });
  await audit(req, 'master_akhiri_sesi', 'sesi', null, r.satker_id);
  res.json({ ok: true });
});

/* ---------- Kunci integrasi (satu kunci dipakai aplikasi lain, mis. Seemitra Lite, untuk semua satker) ---------- */
const Izin = z.enum(['baca', 'unggah', 'tetapkan']);
rMaster.get('/kunci-integrasi', async (_req, res) => {
  res.json(await q(`SELECT id, nama, awalan, izin, dibuat_pada AS "dibuatPada", dipakai_pada AS "dipakaiPada", dipakai_ip AS "dipakaiIp", dicabut_pada AS "dicabutPada"
    FROM kunci_integrasi ORDER BY dicabut_pada NULLS FIRST, id DESC LIMIT 100`));
});
rMaster.post('/kunci-integrasi', async (req, res) => {
  const p = z.object({ nama: z.string().trim().min(3, 'Nama minimal 3 karakter.').max(80), izin: Izin }).strict().safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: p.error.issues[0]?.message || 'Data tidak valid.' });
  const n = await one<{ n: number }>('SELECT count(*)::int n FROM kunci_integrasi WHERE dicabut_pada IS NULL');
  if ((n?.n ?? 0) >= 20) return res.status(400).json({ pesan: 'Maksimal 20 kunci aktif. Cabut kunci yang tidak dipakai.' });
  const awalan = crypto.randomBytes(6).toString('hex').slice(0, 8);
  const kunci = `apok_${awalan}_${crypto.randomBytes(32).toString('base64url')}`;
  const r = await one<{ id: number }>(`INSERT INTO kunci_integrasi (nama, awalan, hash, izin, dibuat_oleh) VALUES ($1,$2,$3,$4,NULL) RETURNING id`,
    [p.data.nama, awalan, sha(kunci), p.data.izin]);
  await audit(req, 'buat_kunci_integrasi', 'kunci:' + r!.id, { nama: p.data.nama, izin: p.data.izin }, null);
  res.json({ id: r!.id, kunci }); // hanya dikembalikan SEKALI
});
rMaster.patch('/kunci-integrasi/:id', async (req, res) => {
  const id = idP.safeParse(req.params.id);
  const p = z.object({ izin: Izin.optional(), cabut: z.literal(true).optional() }).strict().safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  const k = await one<any>('SELECT nama FROM kunci_integrasi WHERE id = $1 AND dicabut_pada IS NULL', [id.data]);
  if (!k) return res.status(404).json({ pesan: 'Kunci tidak ditemukan atau sudah dicabut.' });
  if (p.data.cabut) {
    await q('UPDATE kunci_integrasi SET dicabut_pada = now() WHERE id = $1', [id.data]);
    await audit(req, 'cabut_kunci_integrasi', 'kunci:' + id.data, { nama: k.nama }, null);
  } else if (p.data.izin) {
    await q('UPDATE kunci_integrasi SET izin = $2 WHERE id = $1', [id.data, p.data.izin]);
    await audit(req, 'ubah_kunci_integrasi', 'kunci:' + id.data, { nama: k.nama, izin: p.data.izin }, null);
  }
  res.json({ ok: true });
});

/* ---------- Login sekali klik (SSO) ke satu akun nyata ---------- */
interface TokenSso { nama: string; userId: number; satkerId: number; kedaluwarsa: number }
const tokenSso = new Map<string, TokenSso>();
setInterval(() => { const t = Date.now(); for (const [k, v] of tokenSso) if (v.kedaluwarsa < t) tokenSso.delete(k); }, 30_000).unref();

rMaster.post('/sso', async (req, res) => {
  const p = z.object({ nama: z.string().trim().min(1).max(80).default('Master'), satkerId: z.number().int().positive(), penggunaId: z.number().int().positive().nullable().default(null) })
    .strict().safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: 'Pilih satker yang akan dibuka.' });
  const sk = await one<any>('SELECT id, aktif FROM satker WHERE id = $1', [p.data.satkerId]);
  if (!sk) return res.status(404).json({ pesan: 'Satker tidak ditemukan.' });
  if (!sk.aktif) return res.status(409).json({ pesan: 'Satker ini sedang nonaktif. Aktifkan dulu untuk membukanya.' });
  const u = p.data.penggunaId
    ? await one<any>('SELECT id, username, nama FROM users WHERE id = $1 AND satker_id = $2 AND aktif', [p.data.penggunaId, sk.id])
    : await one<any>(`SELECT id, username, nama FROM users WHERE satker_id = $1 AND aktif ORDER BY peran = 'admin' DESC, id LIMIT 1`, [sk.id]);
  if (!u) return res.status(p.data.penggunaId ? 404 : 409).json({ pesan: p.data.penggunaId ? 'Akun tidak ditemukan atau nonaktif.' : 'Satker ini belum punya akun aktif. Tambahkan admin satker terlebih dahulu.' });
  const token = crypto.randomBytes(32).toString('base64url');
  tokenSso.set(sha(token), { nama: p.data.nama, userId: u.id, satkerId: sk.id, kedaluwarsa: Date.now() + 60_000 });
  const host = config.publicUrl || `https://${req.get('host')}`;
  res.json({ url: `${host.replace(/\/$/, '')}/api/sso/${token}`, berlakuDetik: 60, akun: { username: u.username, nama: u.nama } });
});

/** Dibuka browser pengelola (GET biasa). Token sekali pakai → sesi akun itu (ditandai lewat Master Admin) → beranda. */
export const rSso = Router();
rSso.get('/:token', async (req, res) => {
  const kunci = sha(String(req.params.token || ''));
  const t = tokenSso.get(kunci);
  tokenSso.delete(kunci);
  if (!t || t.kedaluwarsa < Date.now()) return res.status(410).type('text/plain').send('Tautan masuk sudah kedaluwarsa. Buka lagi dari Master Admin.');
  const u = await one<any>('SELECT u.id, u.username FROM users u JOIN satker s ON s.id = u.satker_id WHERE u.id = $1 AND u.aktif AND s.aktif', [t.userId]);
  if (!u) return res.status(404).type('text/plain').send('Akun tidak lagi aktif.');
  await buatSesi(res, req, u.id, t.nama);
  await catatAudit(req, 'masuk_lewat_master_admin', 'user:' + u.id, { oleh: t.nama }, { id: u.id, username: `${u.username} (via Master Admin)` }, t.satkerId);
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(303, '/');
});
