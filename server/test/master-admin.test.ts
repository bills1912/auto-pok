/**
 * Uji alur Master Admin (tanpa contoh PDF POK): API master, login sekali klik ke akun nyata,
 * catatan masuk, sesi aktif, kunci integrasi, dan tidak adanya akun/rute master di aplikasi.
 * Jalankan:  DATABASE_URL=... npx tsx --test test/master-admin.test.ts   (database uji yang kosong)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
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
// akun master lama (sebelum dipindah ke Master Admin) harus terhapus saat aplikasi menyala
await pool.query(`ALTER TABLE users DROP CONSTRAINT users_peran_check`);
await pool.query(`INSERT INTO users (username, nama, peran, password_hash, satker_id) VALUES ('#master', 'Master Lama', 'master', 'x', NULL)`);
await migrate();
const app = buatApp();
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const ag = () => request.agent(app).set('User-Agent', UA).set('Host', '127.0.0.1').set('Origin', 'http://127.0.0.1');
async function masuk(username: string, password: string) {
  const a = ag();
  const c = await a.get('/api/auth/captcha').expect(200);
  const r = await a.post('/api/auth/login').send({ username, password, captchaId: c.body.id, captchaJawaban: __jawabanUji(c.body.id) });
  return { a, r, csrf: r.body.csrf as string };
}
const RAHASIA = process.env.MASTER_API_SECRET!;
function master(method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown) {
  const teks = body === undefined ? '' : JSON.stringify(body);
  const waktu = Date.now(); const nonce = crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHash('sha256').update(teks).digest('hex');
  const tanda = crypto.createHmac('sha256', RAHASIA).update(`${method}\n${url}\n${waktu}\n${nonce}\n${hash}`).digest('hex');
  let r = request(app)[method.toLowerCase() as 'get'](url).set('X-Master-Waktu', String(waktu)).set('X-Master-Nonce', nonce).set('X-Master-Tanda', tanda);
  if (body !== undefined) r = r.set('Content-Type', 'application/json').send(teks);
  return r;
}

let satkerB = 0; let penggunaB = 0;

test('akun master lama terhapus; info memuat daftar fitur', async () => {
  const n = await pool.query(`SELECT count(*)::int n FROM users WHERE peran = 'master'`);
  assert.equal(n.rows[0].n, 0);
  const r = await master('GET', '/api/master/info').expect(200);
  assert.equal(r.body.multiSatker, true);
  for (const f of ['statistik', 'riwayat', 'log-masuk', 'sesi', 'kunci-integrasi', 'sso-pengguna']) assert.ok(r.body.fitur.includes(f), f);
});

test('satker baru + admin + statistik per satker', async () => {
  const s = await master('POST', '/api/master/satker', { kode: '999999', kodeBps: '9999', nama: 'BPS Kabupaten Uji' }).expect(200);
  satkerB = s.body.id;
  const u = await master('POST', `/api/master/satker/${satkerB}/pengguna`, { username: 'adminb', nama: 'Admin B', peran: 'admin' }).expect(200);
  penggunaB = u.body.id;
  const lb = await masuk('adminb', u.body.passwordSementara);
  assert.equal(lb.r.status, 200);
  const daftar = await master('GET', '/api/master/satker').expect(200);
  const b = daftar.body.find((x: any) => x.id === satkerB);
  assert.ok(Array.isArray(b.angka) && b.angka.some((x: any) => x.label === 'Admin' && x.nilai === 1));
});

test('SSO ke akun nyata, tercatat via Master Admin, tidak mengeluarkan pemilik akun', async () => {
  await master('POST', '/api/master/sso', { nama: 'Bill' }).expect(400);
  const pemilik = await masuk('admin', 'AdminAwal123');
  const s = await master('POST', '/api/master/sso', { nama: 'Bill', satkerId: 1 }).expect(200);
  assert.equal(s.body.akun.username, 'admin');
  const jalur = new URL(s.body.url).pathname;
  const b = ag();
  await b.get(jalur).expect(303);
  await ag().get(jalur).expect(410);
  const me = await b.get('/api/auth/me').expect(200);
  assert.equal(me.body.user.username, 'admin');
  assert.equal(me.body.user.lewat, 'Bill');
  assert.equal(me.body.user.wajibGantiPassword, false); // admin awal wajib ganti sandi, tapi sesi Master Admin tidak dipaksa
  assert.equal(me.body.satker.id, 1);
  await b.get('/api/satker').expect(404);
  await b.post('/api/auth/ganti-password').set('X-CSRF-Token', me.body.csrf).send({ passwordLama: 'AdminAwal123', passwordBaru: 'AbcdefghijK1' }).expect(403);
  // sesi pemilik akun tetap berlaku
  await pemilik.a.get('/api/auth/me').expect(200);
  // pilih akun tertentu; akun satker lain ditolak
  await master('POST', '/api/master/sso', { nama: 'Bill', satkerId: satkerB, penggunaId: penggunaB }).expect(200);
  await master('POST', '/api/master/sso', { nama: 'Bill', satkerId: 1, penggunaId: penggunaB }).expect(404);
  const rw = await master('GET', '/api/master/riwayat?satker=1').expect(200);
  assert.ok(rw.body.some((x: any) => x.aksi === 'masuk_lewat_master_admin' && /via Master Admin/.test(x.username)));
  // satker nonaktif tidak bisa dibuka
  await master('PATCH', `/api/master/satker/${satkerB}`, { aktif: false }).expect(200);
  await master('POST', '/api/master/sso', { nama: 'Bill', satkerId: satkerB }).expect(409);
  await master('PATCH', `/api/master/satker/${satkerB}`, { aktif: true }).expect(200);
});

test('catatan masuk & sesi aktif: lihat dan akhiri', async () => {
  const lm = await master('GET', '/api/master/log-masuk').expect(200);
  assert.ok(lm.body.some((x: any) => x.berhasil && x.username === 'adminb'));
  const s = await master('POST', '/api/master/sso', { nama: 'Bill', satkerId: satkerB }).expect(200);
  const b = ag(); await b.get(new URL(s.body.url).pathname).expect(303);
  const sesi = await master('GET', `/api/master/sesi?satker=${satkerB}`).expect(200);
  const milikMa = sesi.body.find((x: any) => x.lewatMasterAdmin);
  assert.ok(milikMa && /^[0-9a-f]{16}$/.test(milikMa.id));
  await master('POST', '/api/master/sesi/cabut', { id: milikMa.id }).expect(200);
  await b.get('/api/auth/me').expect(401);
  await master('POST', '/api/master/sesi/cabut', { semuaSatker: satkerB }).expect(200);
  const sisa = await master('GET', `/api/master/sesi?satker=${satkerB}`).expect(200);
  assert.equal(sisa.body.length, 0);
});

test('kunci integrasi hanya lewat Master Admin', async () => {
  const k = await master('POST', '/api/master/kunci-integrasi', { nama: 'Seemitra Lite', izin: 'baca' }).expect(200);
  assert.match(k.body.kunci, /^apok_/);
  const info = await request(app).get('/api/integrasi/info').set('Authorization', `Bearer ${k.body.kunci}`).set('User-Agent', 'SeemitraLite/1.0 (server)');
  assert.equal(info.status, 200);
  const dk = await master('GET', '/api/master/kunci-integrasi').expect(200);
  assert.ok(dk.body.some((x: any) => x.id === k.body.id && !('hash' in x)));
  await master('PATCH', `/api/master/kunci-integrasi/${k.body.id}`, { izin: 'unggah' }).expect(200);
  await master('PATCH', `/api/master/kunci-integrasi/${k.body.id}`, { cabut: true }).expect(200);
  const info2 = await request(app).get('/api/integrasi/info').set('Authorization', `Bearer ${k.body.kunci}`).set('User-Agent', 'SeemitraLite/1.0 (server)');
  assert.equal(info2.status, 401);
  const { a } = await masuk('adminb', 'x'.repeat(3)); // gagal masuk pun tidak memberi akses
  await a.get('/api/kunci-integrasi').expect(401);
});

test.after(async () => { await pool.end(); });
