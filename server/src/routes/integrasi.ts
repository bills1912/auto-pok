/**
 * INTEGRASI DENGAN APLIKASI LAIN (mis. Seemitra Lite)
 *
 * Aplikasi lain tidak memakai login/cookie, tetapi KUNCI API yang dibuat admin di menu Pengaturan → Integrasi.
 * Format kunci: "apok_<awalan>_<rahasia>". Yang disimpan di database hanya sidik SHA-256-nya, jadi kunci
 * tidak bisa dibaca ulang — bila hilang, cabut lalu buat yang baru.
 *
 * Izin kunci:
 *  - baca     : membaca POK yang berlaku (kode MAK, volume, satuan, harga, jumlah) & melaporkan pemakaian anggaran
 *  - unggah   : + mengunggah PDF POK sebagai DRAF revisi (tetap harus ditetapkan PPK/admin di Auto POK)
 *  - tetapkan : + boleh langsung menetapkan PDF yang diunggah menjadi POK berlaku
 *
 * Satu kunci dipakai untuk SEMUA satker aplikasi pemanggil. Setiap permintaan membawa identitas satker:
 *   X-Satker-Kode: 1220                       (kode BPS 4 angka)
 *   X-Satker-Nama: BPS%20Kabupaten%20...      (nama, URL-encoded)
 * Auto POK mengenali satkernya otomatis: cocok bila kode sama dengan "Kode satker" atau "Kode BPS" di profil,
 * atau nama satkernya sama. Satker yang tidak dikenali tidak mendapat data apa pun.
 * Auto POK multi-satker: satker dicari di tabel `satker` (diatur dari Master Admin).
 *
 * Semua akses tercatat di Riwayat dengan nama "integrasi: <nama kunci>".
 */
import { Router, type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { one, q, tx } from '../db.js';
import { catatAudit, ipDari, wajibMaster } from '../lib/auth.js';
import { urutPohon, type ItemRow } from '../lib/tree.js';
import { bacaPdfPok, drafTahun, GalatVersi, itemsVersi, simpanImporPdf, tahunAktif, tetapkanDraf, versiBerlaku } from './versi.js';

export type IzinKunci = 'baca' | 'unggah' | 'tetapkan';
const URUTAN_IZIN: IzinKunci[] = ['baca', 'unggah', 'tetapkan'];
interface KunciAktif { id: number; nama: string; izin: IzinKunci; satker?: { id: number; kode: string; nama: string } }
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { kunci?: KunciAktif } }
}

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const POLA_KUNCI = /^apok_([a-z0-9]{8})_([A-Za-z0-9_-]{32,64})$/;
const auditKunci = (req: Request, aksi: string, objek: string, detail: unknown = null) =>
  catatAudit(req, aksi, objek, detail, { id: null as unknown as number, username: `integrasi: ${req.kunci!.nama}` });

/** Membaca kunci dari header "Authorization: Bearer apok_…" */
function wajibKunci(izinMinimal: IzinKunci) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const h = req.get('authorization') || '';
      const m = /^Bearer\s+(\S+)$/i.exec(h);
      const cocok = m ? POLA_KUNCI.exec(m[1]) : null;
      if (!cocok) return res.status(401).json({ pesan: 'Kunci API tidak ada atau formatnya salah.' });
      const k = await one<{ id: number; nama: string; izin: IzinKunci; dipakai_pada: Date | null }>(
        'SELECT id, nama, izin, dipakai_pada FROM kunci_integrasi WHERE hash = $1 AND dicabut_pada IS NULL', [sha(m![1])]);
      if (!k) return res.status(401).json({ pesan: 'Kunci API tidak dikenal atau sudah dicabut.' });
      if (URUTAN_IZIN.indexOf(k.izin) < URUTAN_IZIN.indexOf(izinMinimal)) {
        return res.status(403).json({ pesan: `Kunci API ini tidak punya izin "${izinMinimal}". Minta admin Auto POK mengubah izinnya.` });
      }
      req.kunci = { id: k.id, nama: k.nama, izin: k.izin };
      if (!k.dipakai_pada || Date.now() - new Date(k.dipakai_pada).getTime() > 60_000) {
        await q('UPDATE kunci_integrasi SET dipakai_pada = now(), dipakai_ip = $2 WHERE id = $1', [k.id, ipDari(req)]);
      }
      next();
    } catch (e) { next(e); }
  };
}

/* ---------- pengenalan satker pemanggil ---------- */
const rapiNama = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').replace(/\bKAB\b/g, 'KABUPATEN').replace(/\s+/g, ' ').trim();
const rapiKode = (s: string) => s.replace(/\D/g, '');
type ProfilSatker = { id: number; kode: string; nama: string; kodeBps: string };
async function daftarSatkerAktif(): Promise<ProfilSatker[]> {
  return q<ProfilSatker>(`SELECT id, kode, nama, kode_bps AS "kodeBps" FROM satker WHERE aktif ORDER BY kode`);
}
/** Satker Auto POK yang cocok dengan identitas pemanggil: kode satker / kode BPS sama, atau namanya sama (null = tidak dikenal) */
export async function cariSatkerPemanggil(kode: string, nama: string): Promise<ProfilSatker | null> {
  const semua = await daftarSatkerAktif();
  const k = rapiKode(kode);
  if (k) { const c = semua.find((p) => [p.kode, p.kodeBps].some((x) => x && rapiKode(x) === k)); if (c) return c; }
  if (nama) { const n = rapiNama(nama); const c = semua.find((p) => p.nama && rapiNama(p.nama) === n); if (c) return c; }
  return null;
}
const identitas = (req: Request) => {
  let nama = '';
  try { nama = decodeURIComponent(req.get('x-satker-nama') || '').slice(0, 150); } catch { /* abaikan */ }
  return { kode: (req.get('x-satker-kode') || '').slice(0, 12), nama };
};
/** Wajib: permintaan membawa satker yang dikenali Auto POK ini */
async function wajibSatker(req: Request, res: Response, next: NextFunction) {
  try {
    const { kode, nama } = identitas(req);
    if (!kode && !nama) return res.status(400).json({ pesan: 'Identitas satker (X-Satker-Kode) tidak dikirim.' });
    const p = await cariSatkerPemanggil(kode, nama);
    if (!p) return res.status(404).json({ kode: 'SATKER_TIDAK_ADA', pesan: `POK untuk satker ${kode}${nama ? ` (${nama})` : ''} belum ada di Auto POK ini.` });
    req.kunci!.satker = { id: p.id, kode: p.kode, nama: p.nama };
    next();
  } catch (e) { next(e); }
}

const tahunQ = z.coerce.number().int().min(2000).max(2100);
const ambilTahun = async (v: unknown, satkerId: number) => (tahunQ.safeParse(v).success ? Number(v) : await tahunAktif(satkerId));

/** MAK lengkap: program.RO.komponen.subkomponen.akun, mis. 054.01.GG.2896.BMA.004.005.A.521213 */
function hitungMak(items: (ItemRow & { depth: number })[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const jalur = (it: ItemRow) => {
    const out: Record<string, ItemRow> = {};
    let cur: ItemRow | undefined = it;
    while (cur) { out[cur.level] = cur; cur = cur.parent_id === null ? undefined : byId.get(cur.parent_id); }
    return out;
  };
  return (it: ItemRow) => {
    const j = jalur(it);
    if (!j.akun || !j.program || !j.ro) return null;
    return [j.program.kode, j.ro.kode, j.komponen?.kode, j.subkomponen?.kode, j.akun.kode].filter(Boolean).join('.');
  };
}

/* ================= API untuk aplikasi lain ================= */
export const rIntegrasi = Router();
rIntegrasi.use(rateLimit({
  windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (req) => sha(req.get('authorization') || ipDari(req)).slice(0, 24),
  message: { pesan: 'Terlalu banyak permintaan dari aplikasi terhubung. Coba lagi sebentar lagi.' },
}));

/**
 * Info singkat. Tanpa identitas satker: info aplikasi + daftar satker yang ada (untuk uji sambungan).
 * Dengan identitas satker: tahun, versi berlaku & draf satker itu (404 bila satker tidak dikenali).
 */
rIntegrasi.get('/info', wajibKunci('baca'), async (req, res) => {
  const { kode, nama } = identitas(req);
  const daftarSatker = (await daftarSatkerAktif()).map((p) => ({ kode: p.kode, kodeBps: p.kodeBps, nama: p.nama }));
  if (!kode && !nama) {
    return res.json({ aplikasi: 'auto-pok', versiApi: 3, izin: req.kunci!.izin, namaKunci: req.kunci!.nama, multiSatker: true, daftarSatker });
  }
  const satker = await cariSatkerPemanggil(kode, nama);
  if (!satker) return res.status(404).json({ kode: 'SATKER_TIDAK_ADA', pesan: `POK untuk satker ${kode}${nama ? ` (${nama})` : ''} belum ada di Auto POK ini.` });
  const tahun = await ambilTahun(req.query.tahun, satker.id);
  const berlaku = await versiBerlaku(satker.id, tahun);
  const draf = await drafTahun(satker.id, tahun);
  const daftarTahun = (await q<{ tahun: number }>(`SELECT DISTINCT tahun FROM versions WHERE satker_id = $1 AND status = 'final' ORDER BY tahun DESC`, [satker.id])).map((t) => t.tahun);
  res.json({
    aplikasi: 'auto-pok', versiApi: 3, izin: req.kunci!.izin, namaKunci: req.kunci!.nama, multiSatker: true,
    satker: { kode: satker.kode, nama: satker.nama },
    tahun, tahunAktif: await tahunAktif(satker.id), daftarTahun,
    berlaku: berlaku ? { id: berlaku.id, nama: berlaku.nama, ditetapkan_pada: berlaku.ditetapkan_pada } : null,
    draf: draf ? { id: draf.id, nama: draf.nama, dibuat_pada: draf.dibuat_pada } : null,
  });
});

/**
 * Rincian POK yang BERLAKU (versi final terakhir) untuk satu tahun.
 * Baris tingkat RO ke bawah, lengkap dengan kunci tetap (item_key) yang tidak berubah antar revisi,
 * sehingga aplikasi lain cukup menyimpan item_key dan selalu mendapat angka terbaru.
 */
rIntegrasi.get('/anggaran', wajibKunci('baca'), wajibSatker, async (req, res) => {
  const satkerId = req.kunci!.satker!.id;
  const tahun = await ambilTahun(req.query.tahun, satkerId);
  const berlaku = await versiBerlaku(satkerId, tahun);
  if (!berlaku) return res.json({ tahun, versi: null, baris: [] });
  const items = urutPohon(await itemsVersi(berlaku.id));
  const mak = hitungMak(items);
  const byId = new Map(items.map((i) => [i.id, i]));
  const tampil = new Set(['ro', 'komponen', 'subkomponen', 'akun', 'detail']);
  const baris = items.filter((i) => tampil.has(i.level)).map((i) => ({
    key: i.item_key,
    induk: i.parent_id !== null ? byId.get(i.parent_id)?.item_key ?? null : null,
    level: i.level, kode: i.kode, uraian: i.uraian,
    volume: i.volume, satuan: i.satuan, harga: i.harga, jumlah: Number(i.jumlah), blokir: i.blokir,
    mak: i.level === 'akun' || i.level === 'detail' ? mak(i) : null,
  }));
  res.json({ tahun, versi: { id: berlaku.id, nama: berlaku.nama, ditetapkan_pada: berlaku.ditetapkan_pada }, baris });
});

/** Unggah PDF POK → draf revisi baru (opsional langsung ditetapkan bila izin kunci "tetapkan"). */
const unggah = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 5 },
  fileFilter: (_req, file, cb) => cb(null, /pdf$/i.test(file.mimetype) || /\.pdf$/i.test(file.originalname)),
});
const batasUnggahIntegrasi = rateLimit({
  windowMs: 60 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (req) => sha(req.get('authorization') || ipDari(req)).slice(0, 24),
  message: { pesan: 'Terlalu banyak unggahan POK. Coba lagi nanti.' },
});
rIntegrasi.post('/impor', wajibKunci('unggah'), wajibSatker, batasUnggahIntegrasi, unggah.single('file'), async (req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ pesan: 'File PDF POK belum dipilih.' });
  const catatan = z.string().max(500).catch('').parse(req.body?.catatan ?? '');
  const oleh = z.string().max(150).catch('').parse(req.body?.oleh ?? '');
  const mintaTetapkan = req.body?.tetapkan === 'ya';
  if (mintaTetapkan && req.kunci!.izin !== 'tetapkan') return res.status(403).json({ pesan: 'Kunci API ini tidak boleh langsung menetapkan POK. Draf tetap bisa diunggah tanpa centang "langsung tetapkan".' });
  try {
    const h = await bacaPdfPok(f.buffer);
    // PDF harus milik satker pemanggil (dicek dari kop PDF)
    const pemilikPdf = await cariSatkerPemanggil(h.kodeSatker, h.namaSatker);
    const sk = req.kunci!.satker!;
    if (h.kodeSatker && (!pemilikPdf || pemilikPdf.id !== sk.id)) {
      return res.status(400).json({ pesan: `PDF ini milik satker ${h.kodeSatker} ${h.namaSatker}, bukan ${sk.nama}.` });
    }
    const namaFile = f.originalname.replace(/[^\w.\- ]+/g, '_').slice(0, 120);
    const hasil = await simpanImporPdf(sk.id, h, {
      namaFile, userId: null, sumber: 'integrasi',
      catatan: [`Diunggah lewat ${req.kunci!.nama}${oleh ? ` oleh ${oleh}` : ''}.`, catatan].filter(Boolean).join(' '),
    });
    await auditKunci(req, 'impor_pdf', 'versi:' + hasil.id, { file: namaFile, baris: h.jumlahBaris, total: h.totalDetail, oleh });
    let ditetapkan: string | null = null;
    if (mintaTetapkan) {
      ditetapkan = await tetapkanDraf(sk.id, hasil.id, null);
      await auditKunci(req, 'tetapkan_versi', 'versi:' + hasil.id, { nama: ditetapkan, oleh });
    }
    res.json({ ...hasil, ditetapkan, nama: ditetapkan ?? hasil.nama, peringatan: h.peringatan.slice(0, 20), jumlahBaris: h.jumlahBaris });
  } catch (e) {
    if (e instanceof GalatVersi) return res.status(e.status).json({ pesan: e.message });
    throw e;
  }
});

/**
 * Laporan pemakaian anggaran dari aplikasi lain (mis. honor mitra Seemitra per rincian per bulan).
 * Isi lama dari kunci yang sama untuk tahun itu DIGANTI seluruhnya (bukan ditambah) — aman dikirim berulang.
 */
const LaporPemakaian = z.object({
  tahun: z.number().int().min(2000).max(2100),
  sumber: z.string().trim().max(80).default(''),
  baris: z.array(z.object({
    key: z.string().min(1).max(400),
    bulan: z.number().int().min(1).max(12),
    jumlah: z.number().finite().min(0).max(1e13),
    volume: z.number().finite().min(0).max(1e9).default(0),
    kegiatan: z.array(z.string().max(150)).max(50).default([]),
  }).strict()).max(5000),
}).strict();
rIntegrasi.put('/pemakaian', wajibKunci('baca'), wajibSatker, async (req, res) => {
  const p = LaporPemakaian.safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: p.error.issues[0]?.message || 'Data tidak valid.' });
  const { tahun } = p.data;
  // gabungkan baris kembar (rincian + bulan sama) sebelum disimpan
  const gabung = new Map<string, { key: string; bulan: number; jumlah: number; volume: number; kegiatan: string[] }>();
  for (const b of p.data.baris) {
    const k = `${b.key}\u0000${b.bulan}`;
    const g = gabung.get(k);
    if (g) { g.jumlah += b.jumlah; g.volume += b.volume; g.kegiatan = [...new Set([...g.kegiatan, ...b.kegiatan])].slice(0, 50); }
    else gabung.set(k, { ...b, kegiatan: [...b.kegiatan] });
  }
  const baris = [...gabung.values()];
  // satu kunci dipakai banyak satker → sumber dibedakan per satker pemanggil (tidak saling menimpa)
  const satkerId = req.kunci!.satker!.id;
  const sumber = `kunci:${req.kunci!.id}`;
  const label = p.data.sumber || req.kunci!.nama;
  await tx(async (c) => {
    await c.query('DELETE FROM penggunaan_luar WHERE satker_id = $1 AND tahun = $2 AND (sumber = $3 OR sumber LIKE $4)', [satkerId, tahun, sumber, `${sumber}:%`]);
    for (let i = 0; i < baris.length; i += 500) {
      const pot = baris.slice(i, i + 500);
      await c.query(
        `INSERT INTO penggunaan_luar (sumber, label, tahun, item_key, bulan, jumlah, volume, kegiatan, satker_id)
         SELECT $1, $2, $3, k, b, j, v, g::jsonb, $9 FROM unnest($4::text[], $5::int[], $6::numeric[], $7::numeric[], $8::text[]) AS t(k, b, j, v, g)`,
        [sumber, label, tahun, pot.map((x) => x.key), pot.map((x) => x.bulan), pot.map((x) => x.jumlah), pot.map((x) => x.volume), pot.map((x) => JSON.stringify(x.kegiatan)), satkerId]);
    }
  });
  res.json({ ok: true, baris: baris.length });
});

/* ================= Pengelolaan kunci — HANYA akun master (satu kunci untuk semua satker) ================= */
export const rKunci = Router();
rKunci.use(wajibMaster);

rKunci.get('/', async (_req, res) => {
  res.json(await q(`SELECT k.id, k.nama, k.awalan, k.izin, k.dibuat_pada, k.dipakai_pada, k.dipakai_ip, k.dicabut_pada, u.nama AS dibuat_oleh
    FROM kunci_integrasi k LEFT JOIN users u ON u.id = k.dibuat_oleh ORDER BY k.dicabut_pada NULLS FIRST, k.id DESC`));
});

rKunci.post('/', async (req, res) => {
  const p = z.object({ nama: z.string().trim().min(3, 'Nama minimal 3 karakter.').max(80), izin: z.enum(['baca', 'unggah', 'tetapkan']) }).strict().safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: p.error.issues[0]?.message || 'Data tidak valid.' });
  const n = await one<{ n: number }>('SELECT count(*)::int n FROM kunci_integrasi WHERE dicabut_pada IS NULL');
  if ((n?.n ?? 0) >= 20) return res.status(400).json({ pesan: 'Maksimal 20 kunci aktif. Cabut kunci yang tidak dipakai.' });
  const awalan = crypto.randomBytes(6).toString('hex').slice(0, 8);
  const kunci = `apok_${awalan}_${crypto.randomBytes(32).toString('base64url')}`;
  const r = await one<{ id: number }>(`INSERT INTO kunci_integrasi (nama, awalan, hash, izin, dibuat_oleh) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [p.data.nama, awalan, sha(kunci), p.data.izin, req.user!.id]);
  await catatAudit(req, 'buat_kunci_integrasi', 'kunci:' + r!.id, { nama: p.data.nama, izin: p.data.izin });
  res.json({ id: r!.id, kunci }); // ditampilkan SEKALI saja
});

rKunci.patch('/:id', async (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  const p = z.object({ izin: z.enum(['baca', 'unggah', 'tetapkan']) }).strict().safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  const k = await one<any>('SELECT nama FROM kunci_integrasi WHERE id = $1 AND dicabut_pada IS NULL', [id.data]);
  if (!k) return res.status(404).json({ pesan: 'Kunci tidak ditemukan.' });
  await q('UPDATE kunci_integrasi SET izin = $2 WHERE id = $1', [id.data, p.data.izin]);
  await catatAudit(req, 'ubah_kunci_integrasi', 'kunci:' + id.data, { nama: k.nama, izin: p.data.izin });
  res.json({ ok: true });
});

rKunci.delete('/:id', async (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ pesan: 'ID tidak valid.' });
  const k = await one<any>('SELECT nama FROM kunci_integrasi WHERE id = $1 AND dicabut_pada IS NULL', [id.data]);
  if (!k) return res.status(404).json({ pesan: 'Kunci tidak ditemukan.' });
  await q('UPDATE kunci_integrasi SET dicabut_pada = now() WHERE id = $1', [id.data]);
  await catatAudit(req, 'cabut_kunci_integrasi', 'kunci:' + id.data, { nama: k.nama });
  res.json({ ok: true });
});
