import { Router, type Request } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import { z } from 'zod';
import { one, q, tx } from '../db.js';
import { parsePokPdf, type ParsedPok, type ParsedItem } from '../pdf/parsePok.js';
import { bandingkan, hitungUlang, kunciAcak, kunciAnak, levelAnak, salinVersi, simpanPohonImpor, urutPohon, type ItemRow } from '../lib/tree.js';
import { catatAudit, sid, wajibPeran } from '../lib/auth.js';
import { batasUnggah } from '../lib/security.js';
import { buatExcelVersi } from '../lib/excel.js';

export const r = Router();
const editor = wajibPeran('admin', 'ppk', 'operator');
const penetap = wajibPeran('admin', 'ppk');

const unggah = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 5 },
  fileFilter: (_req, file, cb) => cb(null, /pdf$/i.test(file.mimetype) || /\.pdf$/i.test(file.originalname)),
});

const idParam = z.coerce.number().int().positive();
const tahunQ = z.coerce.number().int().min(2000).max(2100);

/** Tahun anggaran aktif satker (diatur di Pengaturan). */
export async function tahunAktif(satkerId: number): Promise<number> {
  const s = await one<{ tahun_aktif: number | null }>('SELECT tahun_aktif FROM satker WHERE id = $1', [satkerId]);
  return Number(s?.tahun_aktif) || new Date().getFullYear() + 1;
}

export async function versiBerlaku(satkerId: number, tahun: number) {
  return one<any>(`SELECT * FROM versions WHERE satker_id = $1 AND tahun = $2 AND status = 'final' ORDER BY ditetapkan_pada DESC, id DESC LIMIT 1`, [satkerId, tahun]);
}
export async function drafTahun(satkerId: number, tahun: number) {
  return one<any>(`SELECT * FROM versions WHERE satker_id = $1 AND tahun = $2 AND status = 'draf' LIMIT 1`, [satkerId, tahun]);
}
/** Versi milik satker (null bila tidak ada / milik satker lain → mencegah akses silang satker). */
export async function versiMilik(satkerId: number, id: number) {
  return one<any>('SELECT * FROM versions WHERE id = $1 AND satker_id = $2', [id, satkerId]);
}
export const itemsVersi = (id: number) => q<ItemRow>('SELECT * FROM items WHERE version_id = $1', [id]);

async function namaUntukBaru(satkerId: number, tahun: number) {
  const fin = await one<{ n: number; maks: number | null }>(
    `SELECT count(*)::int n, max(nomor) maks FROM versions WHERE satker_id = $1 AND tahun = $2 AND status = 'final'`, [satkerId, tahun]);
  if (!fin || fin.n === 0) return { jenis: 'penetapan' as const, nomor: 0, nama: `POK Penetapan ${tahun}` };
  const nomor = (fin.maks ?? 0) + 1;
  return { jenis: 'revisi' as const, nomor, nama: `POK Revisi ke-${nomor} ${tahun}` };
}

const totalAkar = (rows: ItemRow[]) => rows.filter((x) => x.parent_id === null).reduce((p, x) => p + Number(x.jumlah), 0);

// ---------- Daftar versi ----------
r.get('/', async (req, res) => {
  const tahun = tahunQ.safeParse(req.query.tahun).success ? Number(req.query.tahun) : await tahunAktif(sid(req));
  const rows = await q(`
    SELECT v.id, v.tahun, v.nama, v.jenis, v.nomor, v.status, v.dasar_id, v.sumber, v.nama_file, v.catatan,
      v.dibuat_pada, v.ditetapkan_pada, u1.nama AS dibuat_oleh, u2.nama AS ditetapkan_oleh,
      COALESCE((SELECT sum(jumlah) FROM items i WHERE i.version_id = v.id AND i.parent_id IS NULL), 0) AS total,
      (SELECT count(*)::int FROM items i WHERE i.version_id = v.id AND i.level = 'detail') AS jumlah_detail,
      v.info_pdf->'peringatan' AS peringatan
    FROM versions v LEFT JOIN users u1 ON u1.id = v.dibuat_oleh LEFT JOIN users u2 ON u2.id = v.ditetapkan_oleh
    WHERE v.satker_id = $2 AND v.tahun = $1 ORDER BY (v.status = 'draf') DESC, v.ditetapkan_pada DESC NULLS LAST, v.id DESC`, [tahun, sid(req)]);
  const berlaku = await versiBerlaku(sid(req), tahun);
  const tahunAda = await q<{ tahun: number }>('SELECT DISTINCT tahun FROM versions WHERE satker_id = $1 ORDER BY tahun DESC', [sid(req)]);
  res.json({ tahun, berlakuId: berlaku?.id ?? null, versi: rows, daftarTahun: tahunAda.map((t) => t.tahun) });
});

// ---------- Detail satu versi (baris pohon) ----------
r.get('/:id', async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ pesan: 'ID tidak valid.' });
  const v = await versiMilik(sid(req), id.data);
  if (!v) return res.status(404).json({ pesan: 'Versi tidak ditemukan.' });
  const rows = urutPohon(await itemsVersi(v.id));
  res.json({ versi: v, items: rows });
});

// ---------- Impor PDF: tahap 1 periksa ----------
interface Pratinjau { userId: number; satkerId: number; dibuat: number; hasil: ParsedPok; namaFile: string }
const pratinjau = new Map<string, Pratinjau>();
setInterval(() => { const t = Date.now() - 20 * 60_000; for (const [k, v] of pratinjau) if (v.dibuat < t) pratinjau.delete(k); }, 60_000).unref();

function hitungPerubahan(hasil: ParsedPok, dasar: ItemRow[]) {
  // Ubah pohon impor menjadi baris sementara agar bisa dibandingkan
  const rows: ItemRow[] = []; let id = 0;
  const kunciDasar = new Map(dasar.map((d) => [d.item_key, d]));
  const jalan = (items: ParsedItem[], pk: string, pid: number | null) => {
    const kembar = new Map<string, number>();
    items.forEach((it, i) => {
      let k = kunciAnak(pk, it.level, it.kode, it.uraian);
      const n = (kembar.get(k) || 0) + 1; kembar.set(k, n); if (n > 1) k += `#${n}`;
      const my = ++id;
      rows.push({ id: my, version_id: 0, parent_id: pid, urutan: i, level: it.level, kode: it.kode, uraian: it.uraian, volume: it.volume,
        satuan: it.satuan, harga: it.harga, jumlah: it.jumlah, sumber_dana: it.sumberDana, sifat: it.sifat, keterangan: it.keterangan, blokir: it.blokir, item_key: k });
      jalan(it.children, k, my);
    });
  };
  jalan(hasil.items, '', null);
  const b = bandingkan(dasar, rows);
  const detail = b.filter((x) => x.level === 'detail');
  return {
    detailBaru: detail.filter((x) => x.status === 'baru').length,
    detailUbah: detail.filter((x) => x.status === 'ubah').length,
    detailHapus: detail.filter((x) => x.status === 'hapus').length,
    totalSemula: totalAkar(dasar),
    totalMenjadi: hasil.items.reduce((p, x) => p + x.jumlah, 0),
    _kunciDasar: kunciDasar.size,
  };
}

r.post('/impor/periksa', editor, batasUnggah, unggah.single('file'), async (req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ pesan: 'Pilih file PDF POK terlebih dahulu.' });
  let hasil: ParsedPok;
  const satkerId = sid(req);
  try {
    hasil = await bacaPdfPok(f.buffer);
    await pastikanPdfMilikSatker(satkerId, hasil);
  } catch (e) {
    if (e instanceof GalatVersi) return res.status(e.status).json({ pesan: e.message });
    throw e;
  }
  const tahun = hasil.tahun ?? (await tahunAktif(satkerId));
  const berlaku = await versiBerlaku(satkerId, tahun);
  const draf = await drafTahun(satkerId, tahun);
  const dasar = berlaku ? await itemsVersi(berlaku.id) : [];
  const perubahan = hitungPerubahan(hasil, dasar);
  const usulan = await namaUntukBaru(satkerId, tahun);
  const token = crypto.randomBytes(18).toString('base64url');
  const namaFile = f.originalname.replace(/[^\w.\- ]+/g, '_').slice(0, 120);
  pratinjau.set(token, { userId: req.user!.id, satkerId, dibuat: Date.now(), hasil, namaFile });
  res.json({
    token,
    ringkasan: {
      tahun, kodeSatker: hasil.kodeSatker, namaSatker: hasil.namaSatker, alokasi: hasil.alokasi, tanggalCetak: hasil.tanggalCetak,
      jumlahBaris: hasil.jumlahBaris, totalDetail: hasil.totalDetail, peringatan: hasil.peringatan.slice(0, 100),
      jenis: usulan.jenis, namaUsulan: usulan.nama, dasar: berlaku ? { id: berlaku.id, nama: berlaku.nama } : null,
      adaDraf: draf ? { id: draf.id, nama: draf.nama } : null,
      perubahan: { ...perubahan, _kunciDasar: undefined },
      tahunAktif: await tahunAktif(satkerId),
    },
  });
});

const SimpanImpor = z.object({ token: z.string().min(10).max(64), catatan: z.string().max(1000).default('') });

/**
 * Simpan hasil baca PDF sebagai versi DRAF baru (dipakai menu Revisi & API integrasi).
 * Melempar GalatVersi bila masih ada draf di tahun yang sama.
 */
export class GalatVersi extends Error { status: number; constructor(pesan: string, status = 409) { super(pesan); this.status = status; } }
/** PDF harus milik satker ini (kode satker di kop PDF sama dengan kode satker di Auto POK). */
export async function pastikanPdfMilikSatker(satkerId: number, h: ParsedPok) {
  const sk = await one<{ kode: string; nama: string }>('SELECT kode, nama FROM satker WHERE id = $1', [satkerId]);
  const rapi = (x: string) => x.replace(/\D/g, '');
  if (sk && h.kodeSatker && rapi(sk.kode) && sk.kode !== '000000' && rapi(h.kodeSatker) !== rapi(sk.kode)) {
    throw new GalatVersi(`PDF ini milik satker ${h.kodeSatker} ${h.namaSatker}, bukan ${sk.kode} ${sk.nama}.`, 400);
  }
}

export async function simpanImporPdf(satkerId: number, h: ParsedPok, opsi: { namaFile: string; catatan: string; userId: number | null; sumber?: string }) {
  await pastikanPdfMilikSatker(satkerId, h);
  const tahun = h.tahun ?? (await tahunAktif(satkerId));
  if (await drafTahun(satkerId, tahun)) throw new GalatVersi('Masih ada draf untuk tahun ini. Tetapkan atau hapus draf tersebut dulu di Auto POK.');
  const berlaku = await versiBerlaku(satkerId, tahun);
  const dasar = berlaku ? await itemsVersi(berlaku.id) : [];
  const usulan = await namaUntukBaru(satkerId, tahun);
  const perubahan = hitungPerubahan(h, dasar);
  const vid = await tx(async (c) => {
    const v = await c.query(
      `INSERT INTO versions (tahun, nama, jenis, nomor, status, dasar_id, sumber, nama_file, info_pdf, catatan, dibuat_oleh, satker_id)
       VALUES ($1,$2,$3,$4,'draf',$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [tahun, usulan.nama, usulan.jenis, usulan.nomor, berlaku?.id ?? null, opsi.sumber ?? 'impor-pdf', opsi.namaFile,
        JSON.stringify({ kodeSatker: h.kodeSatker, namaSatker: h.namaSatker, alokasi: h.alokasi, tanggalCetak: h.tanggalCetak, peringatan: h.peringatan }),
        opsi.catatan, opsi.userId, satkerId]);
    const id = v.rows[0].id as number;
    await simpanPohonImpor(c, id, h.items, dasar);
    return id;
  });
  // Lengkapi kode satker dari PDF bila satker belum punya kode resmi (000000)
  if (h.kodeSatker) await q(`UPDATE satker SET kode = $2 WHERE id = $1 AND kode = '000000' AND NOT EXISTS (SELECT 1 FROM satker WHERE kode = $2)`, [satkerId, h.kodeSatker]);
  return { id: vid, tahun, nama: usulan.nama, jenis: usulan.jenis, dasar: berlaku ? { id: berlaku.id, nama: berlaku.nama } : null, perubahan: { ...perubahan, _kunciDasar: undefined } };
}

/** Tetapkan draf menjadi versi final (berlaku). userId null = lewat API integrasi. */
export async function tetapkanDraf(satkerId: number, id: number, userId: number | null) {
  const v = await versiMilik(satkerId, id);
  if (!v) throw new GalatVersi('Versi tidak ditemukan.', 404);
  if (v.status !== 'draf') throw new GalatVersi('Versi ini sudah ditetapkan dan tidak bisa diubah. Buat revisi baru.');
  const n = await one<{ n: number }>(`SELECT count(*)::int n FROM items WHERE version_id = $1 AND level = 'detail'`, [id]);
  if (!n || n.n === 0) throw new GalatVersi('Versi masih kosong. Tambahkan rincian terlebih dahulu.', 400);
  const usulan = await namaUntukBaru(satkerId, v.tahun);
  await q(`UPDATE versions SET status = 'final', jenis = $2, nomor = $3, nama = $4, ditetapkan_oleh = $5, ditetapkan_pada = now() WHERE id = $1`,
    [id, usulan.jenis, usulan.nomor, usulan.nama, userId]);
  return usulan.nama;
}

/** Baca PDF POK dengan batas waktu; pesan galat ramah. */
export async function bacaPdfPok(buf: Buffer): Promise<ParsedPok> {
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new GalatVersi('File bukan PDF yang valid.', 400);
  try {
    return await Promise.race([
      parsePokPdf(new Uint8Array(buf)),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Waktu membaca PDF habis.')), 60_000)),
    ]);
  } catch (e: any) {
    throw new GalatVersi(e?.message?.startsWith('File ini') || e?.message?.startsWith('Tidak ada') || e?.message?.startsWith('Waktu')
      ? e.message : 'PDF tidak dapat dibaca. Pastikan file adalah cetakan "Rincian Kertas Kerja Satker" dari SAKTI.', 422);
  }
}

r.post('/impor/simpan', editor, async (req, res) => {
  const p = SimpanImpor.safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  const pv = pratinjau.get(p.data.token);
  if (!pv || pv.userId !== req.user!.id || pv.satkerId !== sid(req)) return res.status(410).json({ pesan: 'Pratinjau sudah kedaluwarsa. Unggah ulang file PDF.' });
  const h = pv.hasil;
  try {
    const hasil = await simpanImporPdf(sid(req), h, { namaFile: pv.namaFile, catatan: p.data.catatan, userId: req.user!.id });
    pratinjau.delete(p.data.token);
    await catatAudit(req, 'impor_pdf', 'versi:' + hasil.id, { file: pv.namaFile, baris: h.jumlahBaris, total: h.totalDetail });
    res.json({ id: hasil.id });
  } catch (e) {
    if (e instanceof GalatVersi) return res.status(e.status).json({ pesan: e.message });
    throw e;
  }
});

// ---------- Revisi manual (salin dari versi berlaku) ----------
r.post('/revisi', editor, async (req, res) => {
  const p = z.object({ catatan: z.string().max(1000).default(''), tahun: tahunQ.optional() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  const satkerId = sid(req);
  const tahun = p.data.tahun ?? (await tahunAktif(satkerId));
  if (await drafTahun(satkerId, tahun)) return res.status(409).json({ pesan: 'Masih ada draf untuk tahun ini. Lanjutkan draf tersebut.' });
  const berlaku = await versiBerlaku(satkerId, tahun);
  const usulan = await namaUntukBaru(satkerId, tahun);
  const vid = await tx(async (c) => {
    const v = await c.query(
      `INSERT INTO versions (tahun, nama, jenis, nomor, status, dasar_id, sumber, catatan, dibuat_oleh, satker_id)
       VALUES ($1,$2,$3,$4,'draf',$5,$6,$7,$8,$9) RETURNING id`,
      [tahun, usulan.nama, usulan.jenis, usulan.nomor, berlaku?.id ?? null, berlaku ? 'salin' : 'kosong', p.data.catatan, req.user!.id, satkerId]);
    const id = v.rows[0].id as number;
    if (berlaku) await salinVersi(c, berlaku.id, id);
    return id;
  });
  await catatAudit(req, 'buat_revisi', 'versi:' + vid, { dasar: berlaku?.id ?? null });
  res.json({ id: vid });
});

async function ambilDraf(req: Request, id: number) {
  const v = await versiMilik(sid(req), id);
  if (!v) return { err: [404, 'Versi tidak ditemukan.'] as const };
  if (v.status !== 'draf') return { err: [409, 'Versi ini sudah ditetapkan dan tidak bisa diubah. Buat revisi baru.'] as const };
  return { v };
}

r.patch('/:id', editor, async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  const p = z.object({ catatan: z.string().max(1000) }).safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ pesan: 'Data tidak valid.' });
  const d = await ambilDraf(req, id.data); if (d.err) return res.status(d.err[0]).json({ pesan: d.err[1] });
  await q('UPDATE versions SET catatan = $2 WHERE id = $1', [id.data, p.data.catatan]);
  res.json({ ok: true });
});

r.post('/:id/tetapkan', penetap, async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ pesan: 'ID tidak valid.' });
  try {
    const nama = await tetapkanDraf(sid(req), id.data, req.user!.id);
    await catatAudit(req, 'tetapkan_versi', 'versi:' + id.data, { nama });
    res.json({ ok: true, nama });
  } catch (e) {
    if (e instanceof GalatVersi) return res.status(e.status).json({ pesan: e.message });
    throw e;
  }
});

r.delete('/:id', editor, async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ pesan: 'ID tidak valid.' });
  const d = await ambilDraf(req, id.data); if (d.err) return res.status(d.err[0]).json({ pesan: d.err[1] });
  if (req.user!.peran === 'operator' && d.v.dibuat_oleh !== req.user!.id) {
    return res.status(403).json({ pesan: 'Hanya pembuat draf, PPK, atau admin yang dapat menghapus draf ini.' });
  }
  await q('DELETE FROM versions WHERE id = $1', [id.data]);
  await catatAudit(req, 'hapus_draf', 'versi:' + id.data, { nama: d.v.nama });
  res.json({ ok: true });
});

// ---------- Perbandingan semula vs menjadi ----------
r.get('/:id/banding', async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ pesan: 'ID tidak valid.' });
  const v = await versiMilik(sid(req), id.data);
  if (!v) return res.status(404).json({ pesan: 'Versi tidak ditemukan.' });
  const dg = idParam.safeParse(req.query.dengan);
  const dasarId = dg.success ? dg.data : v.dasar_id;
  const dasar = dasarId ? await one<any>('SELECT id, nama, tahun FROM versions WHERE id = $1 AND satker_id = $2', [dasarId, sid(req)]) : null;
  const semula = dasar ? await itemsVersi(dasar.id) : [];
  const menjadi = await itemsVersi(v.id);
  const baris = bandingkan(semula, menjadi);
  res.json({ versi: { id: v.id, nama: v.nama, status: v.status }, dasar, baris, total: { semula: totalAkar(semula), menjadi: totalAkar(menjadi) } });
});

r.get('/:id/excel', async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ pesan: 'ID tidak valid.' });
  const v = await versiMilik(sid(req), id.data);
  if (!v) return res.status(404).json({ pesan: 'Versi tidak ditemukan.' });
  const semula = v.dasar_id ? await itemsVersi(v.dasar_id) : [];
  const dasar = v.dasar_id ? await one<any>('SELECT nama FROM versions WHERE id = $1', [v.dasar_id]) : null;
  const baris = bandingkan(semula, await itemsVersi(v.id));
  const satker = (await one<any>('SELECT kode, nama FROM satker WHERE id = $1', [sid(req)])) ?? {};
  const buf = await buatExcelVersi({ versi: v, dasarNama: dasar?.nama ?? null, baris, satker });
  await catatAudit(req, 'unduh_excel', 'versi:' + v.id);
  const nama = `${v.nama}.xlsx`.replace(/[^\w.\- ]+/g, '_');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${nama}"`);
  res.send(buf);
});

// ---------- Ubah baris (hanya pada draf) ----------
export const rItem = Router();

const UbahItem = z.object({
  kode: z.string().trim().max(40).optional(),
  uraian: z.string().trim().min(1).max(500).optional(),
  volume: z.number().min(0).max(1e9).nullable().optional(),
  satuan: z.string().trim().max(40).optional(),
  harga: z.number().min(0).max(1e13).nullable().optional(),
  blokir: z.boolean().optional(),
  sumberDana: z.string().trim().max(20).optional(),
}).strict();

async function itemDiDraf(satkerId: number, id: number) {
  const it = await one<ItemRow & { status: string }>(
    'SELECT i.*, v.status FROM items i JOIN versions v ON v.id = i.version_id WHERE i.id = $1 AND v.satker_id = $2', [id, satkerId]);
  if (!it) return { err: [404, 'Baris tidak ditemukan.'] as const };
  if (it.status !== 'draf') return { err: [409, 'Versi ini sudah ditetapkan. Buat revisi untuk mengubah.'] as const };
  return { it };
}

rItem.patch('/:id', editor, async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  const p = UbahItem.safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ pesan: p.success ? 'ID tidak valid.' : (p.error.issues[0]?.message || 'Data tidak valid.') });
  const d = await itemDiDraf(sid(req), id.data); if (d.err) return res.status(d.err[0]).json({ pesan: d.err[1] });
  const it = d.it;
  const b = p.data;
  const sebelum = { kode: it.kode, uraian: it.uraian, volume: it.volume, satuan: it.satuan, harga: it.harga, jumlah: it.jumlah, blokir: it.blokir };
  const baru = {
    kode: it.level === 'detail' ? '' : (b.kode ?? it.kode),
    uraian: b.uraian ?? it.uraian,
    volume: it.level === 'detail' ? (b.volume !== undefined ? b.volume : it.volume) : it.volume,
    satuan: b.satuan ?? it.satuan,
    harga: it.level === 'detail' ? (b.harga !== undefined ? b.harga : it.harga) : null,
    blokir: b.blokir ?? it.blokir,
    sumber_dana: b.sumberDana ?? it.sumber_dana,
  };
  const jumlah = it.level === 'detail' ? Math.round((baru.volume ?? 0) * (baru.harga ?? 0)) : it.jumlah;
  await tx(async (c) => {
    await c.query(`UPDATE items SET kode=$2, uraian=$3, volume=$4, satuan=$5, harga=$6, jumlah=$7, blokir=$8, sumber_dana=$9 WHERE id=$1`,
      [it.id, baru.kode, baru.uraian, baru.volume, baru.satuan, baru.harga, jumlah, baru.blokir, baru.sumber_dana]);
    if (it.level === 'detail') await hitungUlang(c, it.version_id);
  });
  await catatAudit(req, 'ubah_baris', 'versi:' + it.version_id, { id: it.id, sebelum, sesudah: { ...baru, jumlah } });
  res.json({ ok: true, jumlah });
});

const TambahItem = z.object({
  versionId: z.number().int().positive(),
  parentId: z.number().int().positive().nullable(),
  kode: z.string().trim().max(40).default(''),
  uraian: z.string().trim().min(1, 'Uraian wajib diisi.').max(500),
  volume: z.number().min(0).max(1e9).nullable().default(null),
  satuan: z.string().trim().max(40).default(''),
  harga: z.number().min(0).max(1e13).nullable().default(null),
  sumberDana: z.string().trim().max(20).default(''),
}).strict();

rItem.post('/', editor, async (req, res) => {
  const p = TambahItem.safeParse(req.body);
  if (!p.success) return res.status(400).json({ pesan: p.error.issues[0]?.message || 'Data tidak valid.' });
  const b = p.data;
  const d = await ambilDraf(req, b.versionId); if (d.err) return res.status(d.err[0]).json({ pesan: d.err[1] });
  let induk: ItemRow | null = null;
  if (b.parentId !== null) {
    induk = await one<ItemRow>('SELECT * FROM items WHERE id = $1 AND version_id = $2', [b.parentId, b.versionId]);
    if (!induk) return res.status(404).json({ pesan: 'Baris induk tidak ditemukan.' });
  }
  const level = levelAnak(induk ? induk.level : null);
  if (!level) return res.status(400).json({ pesan: 'Baris detail tidak dapat memiliki sub-baris.' });
  if (level !== 'detail' && !b.kode) return res.status(400).json({ pesan: 'Kode wajib diisi.' });
  const pk = induk?.item_key ?? '';
  const key = level === 'detail' ? kunciAcak(pk) : kunciAnak(pk, level, b.kode, b.uraian);
  const ada = await one('SELECT 1 FROM items WHERE version_id = $1 AND item_key = $2', [b.versionId, key]);
  if (ada) return res.status(409).json({ pesan: `Kode ${b.kode} sudah ada di bawah induk yang sama.` });
  const jumlah = level === 'detail' ? Math.round((b.volume ?? 0) * (b.harga ?? 0)) : 0;
  const idBaru = await tx(async (c) => {
    const u = await c.query(`SELECT COALESCE(max(urutan), -1) + 1 AS u FROM items WHERE version_id = $1 AND parent_id IS NOT DISTINCT FROM $2`, [b.versionId, b.parentId]);
    const ins = await c.query(
      `INSERT INTO items (version_id,parent_id,urutan,level,kode,uraian,volume,satuan,harga,jumlah,sumber_dana,item_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [b.versionId, b.parentId, u.rows[0].u, level, level === 'detail' ? '' : b.kode, b.uraian,
        level === 'detail' ? b.volume : null, b.satuan, level === 'detail' ? b.harga : null, jumlah, b.sumberDana, key]);
    await hitungUlang(c, b.versionId);
    return ins.rows[0].id as number;
  });
  await catatAudit(req, 'tambah_baris', 'versi:' + b.versionId, { id: idBaru, level, kode: b.kode, uraian: b.uraian, jumlah });
  res.json({ id: idBaru });
});

rItem.delete('/:id', editor, async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ pesan: 'ID tidak valid.' });
  const d = await itemDiDraf(sid(req), id.data); if (d.err) return res.status(d.err[0]).json({ pesan: d.err[1] });
  await tx(async (c) => {
    await c.query('DELETE FROM items WHERE id = $1', [id.data]);
    await hitungUlang(c, d.it.version_id);
  });
  await catatAudit(req, 'hapus_baris', 'versi:' + d.it.version_id, { id: d.it.id, level: d.it.level, kode: d.it.kode, uraian: d.it.uraian, jumlah: d.it.jumlah });
  res.json({ ok: true });
});
