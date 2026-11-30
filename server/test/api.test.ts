/**
 * Uji fungsi + uji keamanan (simulasi serangan) untuk API Auto POK.
 * Jalankan:  npm test   (butuh DATABASE_URL ke database uji yang kosong)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import request from 'supertest';
import crypto from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'AdminAwal123';
process.env.LOGIN_RATE_LIMIT = '50';
process.env.MASTER_API_SECRET = 'rahasia-uji-master-admin-minimal-32-karakter!';
const { buatApp } = await import('../src/index.js');
const { migrate } = await import('../src/migrate.js');
const { pool } = await import('../src/db.js');
const { __jawabanUji } = await import('../src/lib/captcha.js');

await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
await migrate();
const app = buatApp();
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const ORIGIN = 'http://127.0.0.1';
const PDF = process.env.POK_PDF || ''; // jalur ke contoh PDF POK (tidak disimpan di repo)
if (!PDF) throw new Error('Isi POK_PDF dengan jalur file PDF POK contoh.');

const ag = () => request.agent(app).set('User-Agent', UA).set('Host', '127.0.0.1').set('Origin', ORIGIN);

async function captcha(a: ReturnType<typeof ag>) {
  const r = await a.get('/api/auth/captcha').expect(200);
  return { captchaId: r.body.id as string, captchaJawaban: __jawabanUji(r.body.id) as string, svg: r.body.svg as string };
}
async function masuk(username: string, password: string) {
  const a = ag();
  const c = await captcha(a);
  const r = await a.post('/api/auth/login').send({ username, password, captchaId: c.captchaId, captchaJawaban: c.captchaJawaban });
  return { a, r, csrf: r.body.csrf as string };
}

let admin: { a: ReturnType<typeof ag>; csrf: string };

test('health & header keamanan', async () => {
  const r = await ag().get('/api/health').expect(200);
  assert.equal(r.body.ok, true);
  assert.match(r.headers['content-security-policy'], /default-src 'self'/);
  assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.match(r.headers['x-robots-tag'], /noindex/);
  assert.equal(r.headers['x-powered-by'], undefined);
  assert.equal(r.headers['cache-control'], 'no-store');
  const rb = await ag().get('/robots.txt').expect(200);
  assert.match(rb.text, /Disallow: \//);
});

test('anti-bot: crawler, curl, python, tanpa UA ditolak', async () => {
  for (const ua of ['curl/8.5.0', 'python-requests/2.31', 'Googlebot/2.1 (+http://www.google.com/bot.html)', 'Scrapy/2.11 (+https://scrapy.org)', '']) {
    await request(app).get('/api/auth/captcha').set('User-Agent', ua).expect(403);
  }
});

test('CAPTCHA wajib & sekali pakai', async () => {
  const a = ag();
  const c = await captcha(a);
  assert.match(c.svg, /^<svg/);
  // tanpa captcha
  let r = await a.post('/api/auth/login').send({ username: 'admin', password: 'AdminAwal123' });
  assert.equal(r.status, 400);
  // captcha salah
  r = await a.post('/api/auth/login').send({ username: 'admin', password: 'AdminAwal123', captchaId: c.captchaId, captchaJawaban: 'zzzzz' });
  assert.equal(r.body.kode, 'CAPTCHA');
  // id yang sama tidak bisa dipakai ulang walau jawaban benar
  r = await a.post('/api/auth/login').send({ username: 'admin', password: 'AdminAwal123', captchaId: c.captchaId, captchaJawaban: c.captchaJawaban });
  assert.equal(r.body.kode, 'CAPTCHA');
});

test('anti-spoofing: login dari origin lain / tanpa origin ditolak', async () => {
  const a = request.agent(app).set('User-Agent', UA).set('Host', '127.0.0.1');
  await a.post('/api/auth/login').set('Origin', 'https://jahat.example').send({}).expect(403);
  await a.post('/api/auth/login').send({}).expect(403);
  await a.post('/api/auth/login').set('Origin', ORIGIN).set('Sec-Fetch-Site', 'cross-site').send({}).expect(403);
});

test('SQL injection pada login tidak tembus', async () => {
  const { r } = await masuk("admin' OR '1'='1' --", 'x');
  assert.equal(r.status, 401);
  const { r: r2 } = await masuk('admin', "' OR '1'='1");
  assert.equal(r2.status, 401);
});

test('login admin pertama wajib ganti password', async () => {
  const { a, r, csrf } = await masuk('admin', 'AdminAwal123');
  assert.equal(r.status, 200);
  const cookie = String(r.headers['set-cookie']);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.equal(r.body.user.wajibGantiPassword, true);
  assert.equal(r.body.user.password_hash, undefined);
  await a.get('/api/versi').expect(403);
  // password lemah ditolak
  await a.post('/api/auth/ganti-password').set('X-CSRF-Token', csrf).send({ passwordLama: 'AdminAwal123', passwordBaru: 'pendek' }).expect(400);
  // tanpa token CSRF ditolak
  await a.post('/api/auth/ganti-password').send({ passwordLama: 'AdminAwal123', passwordBaru: 'RahasiaKuat2027' }).expect(403);
  await a.post('/api/auth/ganti-password').set('X-CSRF-Token', csrf).send({ passwordLama: 'AdminAwal123', passwordBaru: 'RahasiaKuat2027' }).expect(200);
  await a.get('/api/versi').expect(200);
  admin = { a, csrf };
});

test('tanpa login semua data tertutup (anti crawling)', async () => {
  for (const p of ['/api/versi', '/api/versi/1', '/api/ringkasan', '/api/realisasi', '/api/pengguna', '/api/riwayat', '/api/versi/1/excel']) {
    await ag().get(p).expect(401);
  }
  // cookie palsu
  await ag().get('/api/versi').set('Cookie', 'autopok=' + 'A'.repeat(43)).expect(401);
});

let versiId = 0;
test('impor PDF POK: periksa → simpan → tetapkan', async () => {
  const { a, csrf } = admin;
  // bukan PDF
  await a.post('/api/versi/impor/periksa').set('X-CSRF-Token', csrf).attach('file', Buffer.from('<script>alert(1)</script>'), 'x.pdf').expect(400);
  const r = await a.post('/api/versi/impor/periksa').set('X-CSRF-Token', csrf).attach('file', fs.readFileSync(PDF), 'POK.pdf').expect(200);
  const s = r.body.ringkasan;
  assert.equal(s.tahun, 2027);
  assert.match(s.kodeSatker, /^\d{6}$/);
  assert.ok(s.alokasi > 0);
  assert.equal(s.totalDetail, s.alokasi);
  assert.equal(s.peringatan.length, 0);
  assert.equal(s.jenis, 'penetapan');
  const sv = await a.post('/api/versi/impor/simpan').set('X-CSRF-Token', csrf).send({ token: r.body.token, catatan: 'POK awal' }).expect(200);
  versiId = sv.body.id;
  // token tidak bisa dipakai dua kali
  await a.post('/api/versi/impor/simpan').set('X-CSRF-Token', csrf).send({ token: r.body.token }).expect(410);
  const v = await a.get(`/api/versi/${versiId}`).expect(200);
  assert.equal(v.body.items.length, s.jumlahBaris);
  await a.post(`/api/versi/${versiId}/tetapkan`).set('X-CSRF-Token', csrf).expect(200);
  const l = await a.get('/api/versi?tahun=2027').expect(200);
  assert.equal(l.body.berlakuId, versiId);
  assert.equal(Number(l.body.versi[0].total), s.alokasi);
});

test('versi final terkunci; revisi manual + perbandingan', async () => {
  const { a, csrf } = admin;
  const v = await a.get(`/api/versi/${versiId}`).expect(200);
  const detail = v.body.items.find((i: any) => i.level === 'detail');
  await a.patch(`/api/item/${detail.id}`).set('X-CSRF-Token', csrf).send({ volume: 10 }).expect(409);
  const rv = await a.post('/api/versi/revisi').set('X-CSRF-Token', csrf).send({ catatan: 'Revisi uji', tahun: 2027 }).expect(200);
  // tidak boleh dua draf
  await a.post('/api/versi/revisi').set('X-CSRF-Token', csrf).send({ tahun: 2027 }).expect(409);
  const d = await a.get(`/api/versi/${rv.body.id}`).expect(200);
  const det = d.body.items.find((i: any) => i.item_key === detail.item_key);
  // mass assignment / field tak dikenal ditolak
  await a.patch(`/api/item/${det.id}`).set('X-CSRF-Token', csrf).send({ volume: 5, version_id: 1, jumlah: 1 }).expect(400);
  // nilai negatif ditolak
  await a.patch(`/api/item/${det.id}`).set('X-CSRF-Token', csrf).send({ volume: -5 }).expect(400);
  const u = await a.patch(`/api/item/${det.id}`).set('X-CSRF-Token', csrf).send({ volume: Number(det.volume) + 1 }).expect(200);
  assert.equal(u.body.jumlah, (Number(det.volume) + 1) * Number(det.harga));
  const akun = d.body.items.find((i: any) => i.level === 'akun');
  await a.post('/api/item').set('X-CSRF-Token', csrf).send({ versionId: rv.body.id, parentId: akun.id, uraian: '<img src=x onerror=alert(1)>', volume: 2, satuan: 'OK', harga: 100000 }).expect(200);
  const b = await a.get(`/api/versi/${rv.body.id}/banding`).expect(200);
  assert.equal(b.body.total.menjadi - b.body.total.semula, Number(det.harga) + 200000);
  assert.ok(b.body.baris.some((x: any) => x.status === 'baru' && x.level === 'detail'));
  assert.ok(b.body.baris.some((x: any) => x.status === 'ubah' && x.level === 'detail'));
  const x = await a.get(`/api/versi/${rv.body.id}/excel`).buffer(true).parse((res, cb) => { const ch: Buffer[] = []; res.on('data', (c: Buffer) => ch.push(c)); res.on('end', () => cb(null, Buffer.concat(ch))); }).expect(200);
  assert.equal((x.body as Buffer).subarray(0, 2).toString(), 'PK');
  // formula injection: uraian berbahaya tidak boleh menjadi rumus di Excel
  await a.post('/api/item').set('X-CSRF-Token', csrf).send({ versionId: rv.body.id, parentId: akun.id, uraian: '=HYPERLINK("http://jahat","klik")', volume: 1, satuan: 'OK', harga: 1 }).expect(200);
  const x2 = await a.get(`/api/versi/${rv.body.id}/excel`).buffer(true).parse((res, cb) => { const ch: Buffer[] = []; res.on('data', (c: Buffer) => ch.push(c)); res.on('end', () => cb(null, Buffer.concat(ch))); }).expect(200);
  const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook(); await wb.xlsx.load(x2.body as any);
  let adaRumus = false; wb.worksheets[0].eachRow((r) => r.eachCell((c) => { if (c.type === ExcelJS.ValueType.Formula) adaRumus = true; }));
  assert.equal(adaRumus, false);
  const v2 = await a.get(`/api/versi/${rv.body.id}`).expect(200);
  await a.delete(`/api/item/${v2.body.items.find((i: any) => i.uraian.startsWith('=HYPERLINK')).id}`).set('X-CSRF-Token', csrf).expect(200);
  await a.post(`/api/versi/${rv.body.id}/tetapkan`).set('X-CSRF-Token', csrf).expect(200);
});

test('impor PDF sebagai revisi mencocokkan baris dengan versi sebelumnya', async () => {
  const { a, csrf } = admin;
  const r = await a.post('/api/versi/impor/periksa').set('X-CSRF-Token', csrf).attach('file', fs.readFileSync(PDF), 'POK.pdf').expect(200);
  const p = r.body.ringkasan.perubahan;
  assert.equal(r.body.ringkasan.jenis, 'revisi');
  // PDF asli vs revisi ke-1 (1 diubah, 1 ditambah) → 1 ubah, 1 hapus, sisanya sama
  assert.equal(p.detailUbah, 1);
  assert.equal(p.detailHapus, 1);
  assert.equal(p.detailBaru, 0);
});

test('peran: operator & pengamat dibatasi; IDOR pengguna', async () => {
  const { a, csrf } = admin;
  const op = await a.post('/api/pengguna').set('X-CSRF-Token', csrf).send({ username: 'operator1', nama: 'Operator Satu', peran: 'operator' }).expect(200);
  const pg = await a.post('/api/pengguna').set('X-CSRF-Token', csrf).send({ username: 'pengamat1', nama: 'Pengamat', peran: 'pengamat' }).expect(200);
  // injeksi peran lewat field lain ditolak
  await a.post('/api/pengguna').set('X-CSRF-Token', csrf).send({ username: 'x1x', nama: 'X', peran: 'superadmin' }).expect(400);

  const o = await masuk('operator1', op.body.passwordSementara);
  await o.a.post('/api/auth/ganti-password').set('X-CSRF-Token', o.csrf).send({ passwordLama: op.body.passwordSementara, passwordBaru: 'OperatorKuat99' }).expect(200);
  await o.a.get('/api/pengguna').expect(403);
  await o.a.patch('/api/pengguna/1').set('X-CSRF-Token', o.csrf).send({ peran: 'operator' }).expect(403);
  await o.a.get('/api/riwayat').expect(403);
  const rv = await o.a.post('/api/versi/revisi').set('X-CSRF-Token', o.csrf).send({ tahun: 2027 }).expect(200);
  await o.a.post(`/api/versi/${rv.body.id}/tetapkan`).set('X-CSRF-Token', o.csrf).expect(403);
  await o.a.delete(`/api/versi/${rv.body.id}`).set('X-CSRF-Token', o.csrf).expect(200);

  const g = await masuk('pengamat1', pg.body.passwordSementara);
  await g.a.post('/api/auth/ganti-password').set('X-CSRF-Token', g.csrf).send({ passwordLama: pg.body.passwordSementara, passwordBaru: 'PengamatKuat99' }).expect(200);
  await g.a.get('/api/versi').expect(200);
  await g.a.post('/api/versi/revisi').set('X-CSRF-Token', g.csrf).send({}).expect(403);
  await g.a.put('/api/realisasi').set('X-CSRF-Token', g.csrf).send({ tahun: 2027, itemKey: 'x', bulan: 1, rpd: 0, realisasi: 0 }).expect(403);
});

test('realisasi: validasi & peringatan melebihi pagu', async () => {
  const { a, csrf } = admin;
  const r = await a.get('/api/realisasi?tahun=2027').expect(200);
  const d = r.body.items.find((i: any) => i.level === 'detail');
  await a.put('/api/realisasi').set('X-CSRF-Token', csrf).send({ tahun: 2027, itemKey: d.item_key, bulan: 13, rpd: 0, realisasi: 0 }).expect(400);
  await a.put('/api/realisasi').set('X-CSRF-Token', csrf).send({ tahun: 2027, itemKey: "' OR 1=1 --", bulan: 1, rpd: 0, realisasi: 0 }).expect(404);
  const ok = await a.put('/api/realisasi').set('X-CSRF-Token', csrf).send({ tahun: 2027, itemKey: d.item_key, bulan: 2, rpd: 1000, realisasi: Number(d.jumlah) + 1 }).expect(200);
  assert.equal(ok.body.melebihiPagu, true);
  const s = await a.get('/api/ringkasan?tahun=2027').expect(200);
  assert.equal(s.body.bulan[1].realisasi, Number(d.jumlah) + 1);
});

test('riwayat audit mencatat aksi & aman dari injeksi pencarian', async () => {
  const { a } = admin;
  const r = await a.get("/api/riwayat?cari=%27%3B%20DROP%20TABLE%20users%3B--").expect(200);
  assert.ok(Array.isArray(r.body.baris));
  const all = await a.get('/api/riwayat').expect(200);
  const aksi = all.body.baris.map((b: any) => b.aksi);
  for (const x of ['impor_pdf', 'tetapkan_versi', 'ubah_baris', 'login_gagal']) assert.ok(aksi.includes(x), x);
});


/* ===================== MULTI-SATKER & MASTER ADMIN ===================== */
const RAHASIA = process.env.MASTER_API_SECRET!;
function master(method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown, rahasia = RAHASIA) {
  const teks = body === undefined ? '' : JSON.stringify(body);
  const waktu = Date.now(); const nonce = crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHash('sha256').update(teks).digest('hex');
  const tanda = crypto.createHmac('sha256', rahasia).update(`${method}\n${url}\n${waktu}\n${nonce}\n${hash}`).digest('hex');
  let r = request(app)[method.toLowerCase() as 'get'](url).set('X-Master-Waktu', String(waktu)).set('X-Master-Nonce', nonce).set('X-Master-Tanda', tanda);
  if (body !== undefined) r = r.set('Content-Type', 'application/json').send(teks);
  return r;
}
let satkerB = 0; let adminB: { a: ReturnType<typeof ag>; csrf: string };

test('API master: tanpa/ salah tanda tangan ditolak, replay ditolak', async () => {
  await request(app).get('/api/master/info').expect(401);
  await master('GET', '/api/master/info', undefined, 'rahasia-palsu-rahasia-palsu-rahasia-palsu!!').expect(401);
  const r = await master('GET', '/api/master/info').expect(200);
  assert.equal(r.body.aplikasi, 'auto-pok');
  // replay: kirim ulang header yang sama persis
  const waktu = Date.now(); const nonce = crypto.randomBytes(16).toString('hex');
  const tanda = crypto.createHmac('sha256', RAHASIA).update(`GET\n/api/master/satker\n${waktu}\n${nonce}\n${crypto.createHash('sha256').update('').digest('hex')}`).digest('hex');
  await request(app).get('/api/master/satker').set('X-Master-Waktu', String(waktu)).set('X-Master-Nonce', nonce).set('X-Master-Tanda', tanda).expect(200);
  await request(app).get('/api/master/satker').set('X-Master-Waktu', String(waktu)).set('X-Master-Nonce', nonce).set('X-Master-Tanda', tanda).expect(401);
  // tanda tangan untuk path lain tidak berlaku
  const w2 = Date.now(); const n2 = crypto.randomBytes(16).toString('hex');
  const t2 = crypto.createHmac('sha256', RAHASIA).update(`GET\n/api/master/info\n${w2}\n${n2}\n${crypto.createHash('sha256').update('').digest('hex')}`).digest('hex');
  await request(app).get('/api/master/satker').set('X-Master-Waktu', String(w2)).set('X-Master-Nonce', n2).set('X-Master-Tanda', t2).expect(401);
});

test('API master: tambah satker B + admin B', async () => {
  await master('POST', '/api/master/satker', { kode: '12', nama: 'X' }).expect(400);
  const s = await master('POST', '/api/master/satker', { kode: '999999', kodeBps: '9999', nama: 'BPS Kabupaten Uji' }).expect(200);
  satkerB = s.body.id;
  await master('POST', '/api/master/satker', { kode: '999999', nama: 'Dobel' }).expect(409);
  // username global unik: 'admin' sudah dipakai satker A
  await master('POST', `/api/master/satker/${satkerB}/pengguna`, { username: 'admin', nama: 'Admin Lain', peran: 'admin' }).expect(409);
  const u = await master('POST', `/api/master/satker/${satkerB}/pengguna`, { username: 'adminb', nama: 'Admin B', peran: 'admin' }).expect(200);
  const m = await masuk('adminb', u.body.passwordSementara);
  await m.a.post('/api/auth/ganti-password').set('X-CSRF-Token', m.csrf).send({ passwordLama: u.body.passwordSementara, passwordBaru: 'KuatSekali2027' }).expect(200);
  adminB = { a: m.a, csrf: m.csrf };
  const daftar = await master('GET', '/api/master/satker').expect(200);
  assert.equal(daftar.body.length, 2);
});

test('isolasi satker: satker B tidak bisa melihat / mengubah data satker A', async () => {
  const { a, csrf } = adminB;
  const l = await a.get('/api/versi?tahun=2027').expect(200);
  assert.equal(l.body.versi.length, 0);
  assert.equal(l.body.berlakuId, null);
  // IDOR: akses langsung id versi & baris milik satker A
  await a.get(`/api/versi/${versiId}`).expect(404);
  await a.get(`/api/versi/${versiId}/banding`).expect(404);
  await a.get(`/api/versi/${versiId}/excel`).expect(404);
  await a.post(`/api/versi/${versiId}/tetapkan`).set('X-CSRF-Token', csrf).expect(404);
  const vA = await admin.a.get(`/api/versi/${versiId}`);
  const itemA = (vA.body.items ?? []).find((i: any) => i.level === 'detail');
  if (itemA) await a.patch(`/api/item/${itemA.id}`).set('X-CSRF-Token', csrf).send({ volume: 1 }).expect(404);
  // pengguna satker A tidak terlihat & tidak bisa diubah
  const pg = await a.get('/api/pengguna').expect(200);
  assert.deepEqual(pg.body.map((x: any) => x.username), ['adminb']);
  await a.patch('/api/pengguna/1').set('X-CSRF-Token', csrf).send({ resetPassword: true }).expect(404);
  // realisasi & ringkasan kosong
  const rz = await a.get('/api/realisasi?tahun=2027').expect(200);
  assert.equal(rz.body.items.length, 0);
  // PDF milik satker A ditolak di satker B
  const r = await a.post('/api/versi/impor/periksa').set('X-CSRF-Token', csrf).attach('file', fs.readFileSync(PDF), 'POK.pdf');
  assert.equal(r.status, 400);
  assert.match(r.body.pesan, /milik satker/);
  // admin satker tidak boleh mengubah kode satker (identitas) & tidak boleh kelola kunci integrasi
  await a.put('/api/pengaturan').set('X-CSRF-Token', csrf).send({ tahunAktif: 2027, satker: { kode: '673517', nama: 'Coba Rebut', kota: '', namaPpk: '', nipPpk: '', kodeBps: '' } }).expect(200);
  const pgt = await a.get('/api/pengaturan').expect(200);
  assert.equal(pgt.body.satker.kode, '999999');
  await a.get('/api/kunci-integrasi').expect(404); // kunci integrasi hanya lewat Master Admin
  // riwayat hanya milik satker B
  const rw = await a.get('/api/riwayat').expect(200);
  assert.ok(rw.body.baris.every((b: any) => !String(b.username ?? '').startsWith('admin') || b.username === 'adminb' || b.username === null));
});

test('SSO: masuk sekali klik sebagai akun nyata, token sekali pakai, tercatat via Master Admin', async () => {
  await master('POST', '/api/master/sso', { nama: 'Bill' }).expect(400); // wajib pilih satker
  const s = await master('POST', '/api/master/sso', { nama: 'Bill', satkerId: satkerB }).expect(200);
  assert.equal(s.body.akun.username, 'adminb'); // bawaan: admin aktif pertama
  const jalur = new URL(s.body.url).pathname;
  const b = ag();
  const r = await b.get(jalur).expect(303);
  assert.match(String(r.headers['set-cookie']), /HttpOnly/i);
  await ag().get(jalur).expect(410); // token tidak bisa dipakai ulang
  const me = await b.get('/api/auth/me').expect(200);
  assert.equal(me.body.user.username, 'adminb');
  assert.equal(me.body.user.lewat, 'Bill');
  assert.equal(me.body.user.wajibGantiPassword, false);
  assert.equal(me.body.satker.id, satkerB);
  const csrf = me.body.csrf;
  await b.get('/api/versi?tahun=2027').expect(200);
  // tidak bisa pindah satker & tidak bisa ganti password pemilik akun
  await b.get('/api/satker').expect(404);
  await b.post('/api/auth/ganti-password').set('X-CSRF-Token', csrf).send({ passwordLama: 'x', passwordBaru: 'AbcdefghijK1' }).expect(403);
  // sesi pemilik akun tetap jalan
  await adminB.a.get('/api/versi?tahun=2027').expect(200);
  // akun tertentu
  const u = await master('GET', `/api/master/satker/${satkerB}/pengguna`).expect(200);
  const s2 = await master('POST', '/api/master/sso', { nama: 'Bill', satkerId: satkerB, penggunaId: u.body[0].id }).expect(200);
  assert.ok(s2.body.url);
  // akun dari satker lain ditolak
  await master('POST', '/api/master/sso', { nama: 'Bill', satkerId: satkerB, penggunaId: 999999 }).expect(404);
  // riwayat & catatan masuk & sesi
  const rw = await master('GET', `/api/master/riwayat?satker=${satkerB}`).expect(200);
  assert.ok(rw.body.some((x: any) => x.aksi === 'masuk_lewat_master_admin' && /via Master Admin/.test(x.username)));
  const lm = await master('GET', `/api/master/log-masuk?satker=${satkerB}`).expect(200);
  assert.ok(lm.body.some((x: any) => x.berhasil));
  const sesi = await master('GET', `/api/master/sesi?satker=${satkerB}`).expect(200);
  assert.ok(sesi.body.some((x: any) => x.lewatMasterAdmin));
  await master('POST', '/api/master/sesi/cabut', { id: sesi.body.find((x: any) => x.lewatMasterAdmin).id }).expect(200);
  await b.get('/api/auth/me').expect(401);
  // kunci integrasi lewat Master Admin
  const k = await master('POST', '/api/master/kunci-integrasi', { nama: 'Seemitra Lite', izin: 'baca' }).expect(200);
  assert.match(k.body.kunci, /^apok_/);
  const dk = await master('GET', '/api/master/kunci-integrasi').expect(200);
  assert.ok(dk.body.some((x: any) => x.id === k.body.id && !('hash' in x)));
  await master('PATCH', `/api/master/kunci-integrasi/${k.body.id}`, { cabut: true }).expect(200);
});

test('API master: nonaktifkan satker B → penggunanya keluar & tidak bisa masuk', async () => {
  await master('PATCH', `/api/master/satker/${satkerB}`, { aktif: false }).expect(200);
  await adminB.a.get('/api/versi').expect(401);
  const { r } = await masuk('adminb', 'KuatSekali2027');
  assert.equal(r.status, 403);
  await master('PATCH', `/api/master/satker/${satkerB}`, { aktif: true }).expect(200);
  const rw = await master('GET', `/api/master/riwayat?satker=${satkerB}`).expect(200);
  assert.ok(rw.body.some((x: any) => x.aksi === 'master_ubah_satker'));
});

test('penguncian akun setelah 5 kali gagal', async () => {
  for (let i = 0; i < 5; i++) await masuk('pengamat1', 'salah-' + i);
  const { r } = await masuk('pengamat1', 'PengamatKuat99');
  assert.equal(r.status, 423);
});

test('logout mematikan sesi di server', async () => {
  const { a, csrf } = admin;
  await a.post('/api/auth/logout').set('X-CSRF-Token', csrf).expect(200);
  await a.get('/api/versi').expect(401);
});

test('payload terlalu besar & JSON rusak ditolak rapi', async () => {
  const a = ag();
  await a.post('/api/auth/login').set('Content-Type', 'application/json').send('{"a":' + '1'.repeat(300_000) + '}').expect(413);
  const r = await a.post('/api/auth/login').set('Content-Type', 'application/json').send('{rusak');
  assert.equal(r.status, 400);
  assert.doesNotMatch(JSON.stringify(r.body), /stack|at \//);
});

test.after(async () => { await pool.end(); });
