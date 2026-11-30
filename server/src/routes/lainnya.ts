import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { one, q } from '../db.js';
import { catatAudit, sid, wajibMaster, wajibPeran } from '../lib/auth.js';
import { tahunAktif, versiBerlaku } from './versi.js';
import { urutPohon, type ItemRow } from '../lib/tree.js';

// ================= Ringkasan (Beranda) =================
export const rRingkasan = Router();

rRingkasan.get('/', async (req, res) => {
  const tq = z.coerce.number().int().min(2000).max(2100).safeParse(req.query.tahun);
  const satkerId = sid(req);
  const tahun = tq.success ? tq.data : await tahunAktif(satkerId);
  const berlaku = await versiBerlaku(satkerId, tahun);
  const draf = await one<any>(`SELECT id, nama, dibuat_pada FROM versions WHERE satker_id = $1 AND tahun = $2 AND status = 'draf' LIMIT 1`, [satkerId, tahun]);
  const jumlahVersi = await one<{ n: number }>(`SELECT count(*)::int n FROM versions WHERE satker_id = $1 AND tahun = $2 AND status = 'final'`, [satkerId, tahun]);
  const satker = await one<any>('SELECT kode, nama FROM satker WHERE id = $1', [satkerId]);
  if (!berlaku) return res.json({ tahun, berlaku: null, draf, jumlahVersi: jumlahVersi?.n ?? 0, satker });

  const items = await q<ItemRow>('SELECT * FROM items WHERE version_id = $1', [berlaku.id]);
  const pagu = items.filter((i) => i.parent_id === null).reduce((p, i) => p + Number(i.jumlah), 0);
  const blokir = items.filter((i) => i.level === 'detail' && i.blokir).reduce((p, i) => p + Number(i.jumlah), 0);
  const kegiatan = urutPohon(items).filter((i) => i.level === 'kegiatan').map((i) => ({ kode: i.kode, uraian: i.uraian, jumlah: Number(i.jumlah) }));
  const jenisBelanja: Record<string, number> = {};
  const NAMA_JENIS: Record<string, string> = { '51': 'Belanja Pegawai', '52': 'Belanja Barang', '53': 'Belanja Modal' };
  for (const i of items) if (i.level === 'akun') {
    const k = NAMA_JENIS[i.kode.slice(0, 2)] || 'Lainnya';
    jenisBelanja[k] = (jenisBelanja[k] || 0) + Number(i.jumlah);
  }
  const keys = items.filter((i) => i.level === 'detail').map((i) => i.item_key);
  const bulanan = await q<{ bulan: number; rpd: number; realisasi: number }>(
    `SELECT bulan, sum(rpd) rpd, sum(realisasi) realisasi FROM realisasi WHERE satker_id = $3 AND tahun = $1 AND item_key = ANY($2) GROUP BY bulan ORDER BY bulan`, [tahun, keys, satkerId]);
  const bulan = Array.from({ length: 12 }, (_, i) => {
    const b = bulanan.find((x) => x.bulan === i + 1);
    return { bulan: i + 1, rpd: Number(b?.rpd ?? 0), realisasi: Number(b?.realisasi ?? 0) };
  });
  const aktivitas = await q(`SELECT waktu, username, aksi, objek FROM audit_log WHERE satker_id = $1 AND aksi NOT IN ('login','logout','login_gagal','unduh_excel') ORDER BY waktu DESC LIMIT 8`, [satkerId]);
  res.json({
    tahun, satker, draf, jumlahVersi: jumlahVersi?.n ?? 0,
    berlaku: { id: berlaku.id, nama: berlaku.nama, ditetapkan_pada: berlaku.ditetapkan_pada },
    pagu, blokir, kegiatan, jenisBelanja: Object.entries(jenisBelanja).map(([nama, jumlah]) => ({ nama, jumlah })),
    bulan, totalRealisasi: bulan.reduce((p, b) => p + b.realisasi, 0), totalRpd: bulan.reduce((p, b) => p + b.rpd, 0),
    jumlahDetail: keys.length, aktivitas,
  });
});

// ================= RPD & Realisasi =================
export const rRealisasi = Router();

rRealisasi.get('/', async (req, res) => {
  const tq = z.coerce.number().int().min(2000).max(2100).safeParse(req.query.tahun);
  const satkerId = sid(req);
  const tahun = tq.success ? tq.data : await tahunAktif(satkerId);
  const berlaku = await versiBerlaku(satkerId, tahun);
  if (!berlaku) return res.json({ tahun, versi: null, items: [], nilai: [] });
  const items = urutPohon(await q<ItemRow>('SELECT * FROM items WHERE version_id = $1', [berlaku.id]));
  const nilai = await q(`SELECT item_key, bulan, rpd, realisasi FROM realisasi WHERE satker_id = $1 AND tahun = $2`, [satkerId, tahun]);
  // pemakaian yang dilaporkan aplikasi terhubung (mis. honor mitra dari Seemitra Lite)
  const pemakaian = await q(`SELECT item_key, bulan, sum(jumlah) AS jumlah, sum(volume) AS volume, string_agg(DISTINCT label, ', ') AS sumber,
      max(diperbarui) AS diperbarui, jsonb_agg(kegiatan) AS kegiatan
    FROM penggunaan_luar WHERE satker_id = $2 AND tahun = $1 GROUP BY item_key, bulan`, [tahun, satkerId]);
  res.json({ tahun, versi: { id: berlaku.id, nama: berlaku.nama }, items, nilai, pemakaian });
});

const IsiRealisasi = z.object({
  tahun: z.number().int().min(2000).max(2100),
  itemKey: z.string().min(1).max(400),
  bulan: z.number().int().min(1).max(12),
  rpd: z.number().min(0).max(1e13),
  realisasi: z.number().min(0).max(1e13),
}).strict();

rRealisasi.put('/', wajibPeran('admin', 'ppk', 'operator'), async (req, res) => {
  const p = IsiRealisasi.safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: p.error.issues[0]?.message || 'Data tidak valid.' });
  const b = p.data;
  const satkerId = sid(req);
  const berlaku = await versiBerlaku(satkerId, b.tahun);
  if (!berlaku) return res.status(400).json({ pesan: 'Belum ada POK yang ditetapkan untuk tahun ini.' });
  const it = await one<ItemRow>(`SELECT * FROM items WHERE version_id = $1 AND item_key = $2 AND level = 'detail'`, [berlaku.id, b.itemKey]);
  if (!it) return res.status(404).json({ pesan: 'Rincian tidak ditemukan pada POK yang berlaku.' });
  const lain = await one<{ s: number }>(`SELECT COALESCE(sum(realisasi),0) s FROM realisasi WHERE satker_id=$4 AND tahun=$1 AND item_key=$2 AND bulan<>$3`, [b.tahun, b.itemKey, b.bulan, satkerId]);
  const total = Number(lain?.s ?? 0) + b.realisasi;
  await q(`INSERT INTO realisasi (satker_id, tahun, item_key, bulan, rpd, realisasi, diubah_oleh, diubah_pada) VALUES ($7,$1,$2,$3,$4,$5,$6,now())
    ON CONFLICT (satker_id, tahun, item_key, bulan) DO UPDATE SET rpd = EXCLUDED.rpd, realisasi = EXCLUDED.realisasi, diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()`,
    [b.tahun, b.itemKey, b.bulan, b.rpd, b.realisasi, req.user!.master ? null : req.user!.id, satkerId]);
  await catatAudit(req, 'isi_realisasi', 'item:' + it.id, { uraian: it.uraian, bulan: b.bulan, rpd: b.rpd, realisasi: b.realisasi });
  res.json({ ok: true, melebihiPagu: total > Number(it.jumlah), totalRealisasi: total, pagu: Number(it.jumlah) });
});

// ================= Pengguna =================
export const rPengguna = Router();
const PERAN = z.enum(['admin', 'ppk', 'operator', 'pengamat']);
const sandiSementara = () => {
  const huruf = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = ''; for (let i = 0; i < 8; i++) s += huruf[crypto.randomInt(huruf.length)];
  return s + crypto.randomInt(10, 99) + '!';
};

rPengguna.get('/', wajibPeran('admin'), async (req, res) => {
  res.json(await q(`SELECT id, username, nama, peran, aktif, login_terakhir, dibuat_pada, (terkunci_sampai > now()) AS terkunci FROM users WHERE satker_id = $1 ORDER BY id`, [sid(req)]));
});

rPengguna.post('/', wajibPeran('admin'), async (req, res) => {
  const p = z.object({
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, 'Username 3–30 karakter: huruf kecil, angka, titik, strip.'),
    nama: z.string().trim().min(2).max(100), peran: PERAN,
  }).strict().safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: p.error.issues[0]?.message || 'Data tidak valid.' });
  if (await one('SELECT 1 FROM users WHERE username = $1', [p.data.username])) return res.status(409).json({ pesan: 'Username sudah dipakai.' });
  const pw = sandiSementara();
  const u = await one<any>(`INSERT INTO users (username, nama, peran, password_hash, satker_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [p.data.username, p.data.nama, p.data.peran, await bcrypt.hash(pw, 12), sid(req)]);
  await catatAudit(req, 'tambah_pengguna', 'user:' + u.id, { username: p.data.username, peran: p.data.peran });
  res.json({ id: u.id, passwordSementara: pw });
});

rPengguna.patch('/:id', wajibPeran('admin'), async (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  const p = z.object({ nama: z.string().trim().min(2).max(100).optional(), peran: PERAN.optional(), aktif: z.boolean().optional(),
    resetPassword: z.boolean().optional(), bukaKunci: z.boolean().optional() }).strict().safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  const u = await one<any>('SELECT * FROM users WHERE id = $1 AND satker_id = $2', [id.data, sid(req)]);
  if (!u) return res.status(404).json({ pesan: 'Pengguna tidak ditemukan.' });
  if (u.id === req.user!.id && (p.data.aktif === false || (p.data.peran && p.data.peran !== 'admin'))) {
    return res.status(400).json({ pesan: 'Anda tidak dapat menonaktifkan atau menurunkan peran akun sendiri.' });
  }
  if (u.peran === 'admin' && (p.data.aktif === false || (p.data.peran && p.data.peran !== 'admin'))) {
    const n = await one<{ n: number }>(`SELECT count(*)::int n FROM users WHERE satker_id = $2 AND peran = 'admin' AND aktif AND id <> $1`, [u.id, sid(req)]);
    if (!n || n.n === 0) return res.status(400).json({ pesan: 'Harus ada minimal satu admin aktif.' });
  }
  let pw: string | null = null;
  if (p.data.resetPassword) pw = sandiSementara();
  await q(`UPDATE users SET nama = COALESCE($2, nama), peran = COALESCE($3, peran), aktif = COALESCE($4, aktif),
      password_hash = COALESCE($5, password_hash), wajib_ganti_password = CASE WHEN $5::text IS NOT NULL THEN TRUE ELSE wajib_ganti_password END,
      gagal_login = CASE WHEN $6 THEN 0 ELSE gagal_login END, terkunci_sampai = CASE WHEN $6 THEN NULL ELSE terkunci_sampai END
    WHERE id = $1`,
    [u.id, p.data.nama ?? null, p.data.peran ?? null, p.data.aktif ?? null, pw ? await bcrypt.hash(pw, 12) : null, Boolean(p.data.bukaKunci || pw)]);
  if (pw || p.data.aktif === false || p.data.peran) await q('DELETE FROM sessions WHERE user_id = $1', [u.id]);
  await catatAudit(req, 'ubah_pengguna', 'user:' + u.id, { ...p.data, resetPassword: Boolean(pw) });
  res.json({ ok: true, passwordSementara: pw });
});

// ================= Pengaturan (profil satker yang sedang dibuka) =================
export const rPengaturan = Router();

rPengaturan.get('/', async (req, res) => {
  const sk = await one<any>('SELECT * FROM satker WHERE id = $1', [sid(req)]);
  res.json({
    tahunAktif: Number(sk?.tahun_aktif) || new Date().getFullYear() + 1,
    satker: { kode: sk?.kode ?? '', nama: sk?.nama ?? '', kota: sk?.kota ?? '', namaPpk: sk?.nama_ppk ?? '', nipPpk: sk?.nip_ppk ?? '', kodeBps: sk?.kode_bps ?? '' },
    // kode satker & kode BPS adalah identitas satker → hanya akun master yang boleh mengubah
    bolehUbahKode: Boolean(req.user!.master),
  });
});

rPengaturan.put('/', wajibPeran('admin', 'ppk'), async (req, res) => {
  const p = z.object({
    tahunAktif: z.number().int().min(2000).max(2100),
    satker: z.object({ kode: z.string().trim().regex(/^\d{6}$/, 'Kode satker berupa 6 angka.'), nama: z.string().trim().min(3).max(150), kota: z.string().trim().max(60),
      namaPpk: z.string().trim().max(100), nipPpk: z.string().trim().max(25),
      // kode BPS 4 angka (mis. 1220) — dipakai aplikasi terhubung (Seemitra) untuk mengenali satker otomatis
      kodeBps: z.string().trim().regex(/^\d{0,4}$/, 'Kode BPS berupa 4 angka.').default('') }).strict(),
  }).strict().safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: p.error.issues[0]?.message || 'Data tidak valid.' });
  const satkerId = sid(req);
  const lama = await one<any>('SELECT * FROM satker WHERE id = $1', [satkerId]);
  const s = p.data.satker;
  const kode = req.user!.master ? s.kode : lama.kode;
  const kodeBps = req.user!.master ? s.kodeBps : lama.kode_bps;
  if (kode !== lama.kode && await one('SELECT 1 FROM satker WHERE kode = $1 AND id <> $2', [kode, satkerId])) {
    return res.status(409).json({ pesan: `Kode satker ${kode} sudah dipakai satker lain.` });
  }
  await q(`UPDATE satker SET kode=$2, kode_bps=$3, nama=$4, kota=$5, nama_ppk=$6, nip_ppk=$7, tahun_aktif=$8 WHERE id=$1`,
    [satkerId, kode, kodeBps, s.nama, s.kota, s.namaPpk, s.nipPpk, p.data.tahunAktif]);
  await catatAudit(req, 'ubah_pengaturan', 'pengaturan', p.data);
  res.json({ ok: true });
});

// ================= Satker (khusus akun master: daftar & pindah satker) =================
export const rSatker = Router();

rSatker.get('/', wajibMaster, async (_req, res) => {
  res.json(await q(`SELECT s.id, s.kode, s.kode_bps, s.nama, s.aktif,
      (SELECT count(*)::int FROM users u WHERE u.satker_id = s.id) AS jumlah_pengguna,
      (SELECT count(*)::int FROM versions v WHERE v.satker_id = s.id AND v.status = 'final') AS jumlah_versi
    FROM satker s ORDER BY s.aktif DESC, s.kode`));
});

rSatker.post('/pilih', wajibMaster, async (req, res) => {
  const p = z.object({ id: z.number().int().positive() }).strict().safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  const sk = await one<any>('SELECT id, kode, nama FROM satker WHERE id = $1', [p.data.id]);
  if (!sk) return res.status(404).json({ pesan: 'Satker tidak ditemukan.' });
  await q('UPDATE sessions SET satker_aktif = $2 WHERE id_hash = $1', [req.user!.sessionHash, sk.id]);
  await catatAudit(req, 'master_buka_satker', 'satker:' + sk.id, { kode: sk.kode, nama: sk.nama }, undefined, sk.id);
  res.json({ ok: true });
});

// ================= Riwayat aktivitas (satker yang sedang dibuka) =================
export const rAudit = Router();

rAudit.get('/', wajibPeran('admin', 'ppk'), async (req, res) => {
  const hal = z.coerce.number().int().min(1).max(10000).catch(1).parse(req.query.hal);
  const cari = z.string().max(60).catch('').parse(req.query.cari ?? '');
  const rows = await q(
    `SELECT id, waktu, username, aksi, objek, detail, ip FROM audit_log
     WHERE satker_id = $3 AND ($1 = '' OR username ILIKE '%' || $1 || '%' OR aksi ILIKE '%' || $1 || '%' OR detail::text ILIKE '%' || $1 || '%')
     ORDER BY waktu DESC LIMIT 50 OFFSET $2`, [cari, (hal - 1) * 50, sid(req)]);
  res.json({ hal, baris: rows });
});
