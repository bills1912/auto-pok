/**
 * Struktur database. Dijalankan otomatis setiap aplikasi menyala,
 * aman dijalankan berulang (hanya membuat yang belum ada).
 */
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { pool, one } from './db.js';
import { config } from './config.js';

const SQL = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  nama TEXT NOT NULL,
  peran TEXT NOT NULL CHECK (peran IN ('admin','ppk','operator','pengamat')),
  password_hash TEXT NOT NULL,
  wajib_ganti_password BOOLEAN NOT NULL DEFAULT TRUE,
  aktif BOOLEAN NOT NULL DEFAULT TRUE,
  gagal_login INT NOT NULL DEFAULT 0,
  terkunci_sampai TIMESTAMPTZ,
  login_terakhir TIMESTAMPTZ,
  dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  aktif_terakhir TIMESTAMPTZ NOT NULL DEFAULT now(),
  kedaluwarsa TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS versions (
  id SERIAL PRIMARY KEY,
  tahun INT NOT NULL,
  nama TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('penetapan','revisi')),
  nomor INT,
  status TEXT NOT NULL CHECK (status IN ('draf','final')) DEFAULT 'draf',
  dasar_id INT REFERENCES versions(id) ON DELETE SET NULL,
  sumber TEXT NOT NULL DEFAULT 'manual',
  nama_file TEXT,
  info_pdf JSONB,
  catatan TEXT NOT NULL DEFAULT '',
  dibuat_oleh INT REFERENCES users(id) ON DELETE SET NULL,
  dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  ditetapkan_oleh INT REFERENCES users(id) ON DELETE SET NULL,
  ditetapkan_pada TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS versions_tahun_idx ON versions(tahun);

CREATE TABLE IF NOT EXISTS items (
  id BIGSERIAL PRIMARY KEY,
  version_id INT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  parent_id BIGINT REFERENCES items(id) ON DELETE CASCADE,
  urutan INT NOT NULL DEFAULT 0,
  level TEXT NOT NULL,
  kode TEXT NOT NULL DEFAULT '',
  uraian TEXT NOT NULL DEFAULT '',
  volume NUMERIC,
  satuan TEXT NOT NULL DEFAULT '',
  harga NUMERIC,
  jumlah NUMERIC NOT NULL DEFAULT 0,
  sumber_dana TEXT NOT NULL DEFAULT '',
  sifat TEXT NOT NULL DEFAULT '',
  keterangan TEXT NOT NULL DEFAULT '',
  blokir BOOLEAN NOT NULL DEFAULT FALSE,
  item_key TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS items_version_idx ON items(version_id);
CREATE UNIQUE INDEX IF NOT EXISTS items_version_key_idx ON items(version_id, item_key);

CREATE TABLE IF NOT EXISTS realisasi (
  tahun INT NOT NULL,
  item_key TEXT NOT NULL,
  bulan SMALLINT NOT NULL CHECK (bulan BETWEEN 1 AND 12),
  rpd NUMERIC NOT NULL DEFAULT 0,
  realisasi NUMERIC NOT NULL DEFAULT 0,
  diubah_oleh INT REFERENCES users(id) ON DELETE SET NULL,
  diubah_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tahun, item_key, bulan)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  waktu TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  username TEXT,
  aksi TEXT NOT NULL,
  objek TEXT,
  detail JSONB,
  ip TEXT
);
CREATE INDEX IF NOT EXISTS audit_waktu_idx ON audit_log(waktu DESC);

-- Integrasi aplikasi lain (mis. Seemitra Lite): kunci API (hanya sidik SHA-256 yang disimpan)
CREATE TABLE IF NOT EXISTS kunci_integrasi (
  id SERIAL PRIMARY KEY,
  nama TEXT NOT NULL,
  awalan TEXT NOT NULL,
  hash TEXT UNIQUE NOT NULL,
  izin TEXT NOT NULL DEFAULT 'baca' CHECK (izin IN ('baca','unggah','tetapkan')),
  dibuat_oleh INT REFERENCES users(id) ON DELETE SET NULL,
  dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  dipakai_pada TIMESTAMPTZ,
  dipakai_ip TEXT,
  dicabut_pada TIMESTAMPTZ
);

-- Pemakaian anggaran yang dilaporkan aplikasi lain (mis. honor mitra dari Seemitra), per rincian per bulan
CREATE TABLE IF NOT EXISTS penggunaan_luar (
  sumber TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  tahun INT NOT NULL,
  item_key TEXT NOT NULL,
  bulan SMALLINT NOT NULL CHECK (bulan BETWEEN 1 AND 12),
  jumlah NUMERIC NOT NULL DEFAULT 0,
  volume NUMERIC NOT NULL DEFAULT 0,
  kegiatan JSONB NOT NULL DEFAULT '[]',
  diperbarui TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (sumber, tahun, item_key, bulan)
);
`;

export async function migrate() {
  await pool.query(SQL);
  await migrasiMultiSatker();
  const adaUser = await one<{ n: number }>('SELECT count(*)::int AS n FROM users');
  if (!adaUser || adaUser.n === 0) {
    let pw = config.adminPassword;
    let dibuatAcak = false;
    if (!pw) { pw = crypto.randomBytes(12).toString('base64url'); dibuatAcak = true; }
    const sk = await one<{ id: number }>('SELECT id FROM satker ORDER BY id LIMIT 1');
    await pool.query(
      `INSERT INTO users (username, nama, peran, password_hash, wajib_ganti_password, satker_id) VALUES ($1,$2,'admin',$3,TRUE,$4)`,
      [config.adminUsername, 'Administrator', await bcrypt.hash(pw, 12), sk?.id ?? null],
    );
    console.log(`[auto-pok] Akun admin pertama dibuat: "${config.adminUsername}".` +
      (dibuatAcak ? ` Password sementara: ${pw}  (segera ganti setelah login)` : ' Password dari variabel ADMIN_PASSWORD.'));
  }
  await resetDarurat();
  const tahun = await one('SELECT 1 FROM settings WHERE key = $1', ['tahun_aktif']);
  if (!tahun) await pool.query(`INSERT INTO settings (key, value) VALUES ('tahun_aktif', $1)`, [JSON.stringify(new Date().getFullYear() + 1)]);
}

/**
 * Reset darurat password admin lewat variabel RESET_ADMIN_PASSWORD.
 * Hanya diterapkan sekali untuk setiap nilai yang berbeda (aman bila variabel lupa dihapus),
 * akun dibuka kuncinya, wajib ganti password saat masuk, semua sesinya diakhiri, dan dicatat di riwayat.
 */
async function resetDarurat() {
  const pw = config.resetAdminPassword;
  if (!pw) return;
  if (pw.length < 10) { console.log('[auto-pok] RESET_ADMIN_PASSWORD diabaikan: minimal 10 karakter.'); return; }
  const sidik = crypto.createHash('sha256').update('reset:' + pw).digest('hex');
  const lalu = await one<{ value: string }>(`SELECT value FROM settings WHERE key = 'reset_admin_terakhir'`);
  if (lalu?.value === sidik) {
    console.log('[auto-pok] RESET_ADMIN_PASSWORD sudah pernah diterapkan. Hapus variabel ini dari Railway.');
    return;
  }
  const u = await one<{ id: number }>('SELECT id FROM users WHERE username = $1', [config.adminUsername]);
  if (!u) { console.log(`[auto-pok] RESET_ADMIN_PASSWORD: akun "${config.adminUsername}" tidak ditemukan.`); return; }
  await pool.query(
    `UPDATE users SET password_hash = $2, wajib_ganti_password = TRUE, aktif = TRUE, peran = 'admin', gagal_login = 0, terkunci_sampai = NULL WHERE id = $1`,
    [u.id, await bcrypt.hash(pw, 12)]);
  await pool.query('DELETE FROM sessions WHERE user_id = $1', [u.id]);
  await pool.query(`INSERT INTO settings (key, value) VALUES ('reset_admin_terakhir', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(sidik)]);
  await pool.query(`INSERT INTO audit_log (user_id, username, aksi, objek, detail) VALUES ($1, $2, 'reset_darurat_admin', $3, NULL)`,
    [u.id, config.adminUsername, 'user:' + u.id]);
  console.log(`[auto-pok] Password akun "${config.adminUsername}" telah direset lewat RESET_ADMIN_PASSWORD. Masuk, ganti password, lalu HAPUS variabel ini.`);
}

/**
 * MULTI-SATKER
 * Setiap satker punya POK, pengguna, realisasi, dan riwayat sendiri (kolom satker_id).
 * Data lama (sebelum multi-satker) otomatis menjadi milik satker pertama, yang dibuat dari profil satker lama.
 * Tidak ada akun master di aplikasi ini: Master Admin membuka satu akun nyata lewat login sekali klik
 * (sessions.lewat = nama pengelola), sehingga setiap tindakan tercatat "<username> (via Master Admin)".
 */
async function migrasiMultiSatker() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS satker (
      id SERIAL PRIMARY KEY,
      kode TEXT UNIQUE NOT NULL,
      kode_bps TEXT NOT NULL DEFAULT '',
      nama TEXT NOT NULL,
      kota TEXT NOT NULL DEFAULT '',
      nama_ppk TEXT NOT NULL DEFAULT '',
      nip_ppk TEXT NOT NULL DEFAULT '',
      tahun_aktif INT,
      aktif BOOLEAN NOT NULL DEFAULT TRUE,
      dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS satker_id INT REFERENCES satker(id) ON DELETE CASCADE;
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_peran_check;
    DELETE FROM users WHERE peran = 'master';
    ALTER TABLE users ADD CONSTRAINT users_peran_check CHECK (peran IN ('admin','ppk','operator','pengamat'));
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS lewat TEXT;
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS satker_aktif INT REFERENCES satker(id) ON DELETE SET NULL;
    ALTER TABLE versions ADD COLUMN IF NOT EXISTS satker_id INT REFERENCES satker(id) ON DELETE CASCADE;
    ALTER TABLE realisasi ADD COLUMN IF NOT EXISTS satker_id INT REFERENCES satker(id) ON DELETE CASCADE;
    ALTER TABLE penggunaan_luar ADD COLUMN IF NOT EXISTS satker_id INT REFERENCES satker(id) ON DELETE CASCADE;
    ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS satker_id INT REFERENCES satker(id) ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS versions_satker_idx ON versions(satker_id, tahun);
    CREATE INDEX IF NOT EXISTS audit_satker_idx ON audit_log(satker_id, waktu DESC);
    CREATE INDEX IF NOT EXISTS users_satker_idx ON users(satker_id);
  `);

  // Satker pertama dari data lama
  const ada = await one<{ n: number }>('SELECT count(*)::int n FROM satker');
  if (!ada || ada.n === 0) {
    const lama = (await one<{ value: any }>(`SELECT value FROM settings WHERE key = 'satker'`))?.value ?? null;
    const tahun = Number((await one<{ value: any }>(`SELECT value FROM settings WHERE key = 'tahun_aktif'`))?.value) || null;
    {
      // selalu ada minimal satu satker; nama/kode dapat diubah dari Master Admin
      await pool.query(
        `INSERT INTO satker (kode, kode_bps, nama, kota, nama_ppk, nip_ppk, tahun_aktif) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [String(lama?.kode || '000000'), String(lama?.kodeBps || ''), String(lama?.nama || 'Satker Utama'), String(lama?.kota || ''),
          String(lama?.namaPpk || ''), String(lama?.nipPpk || ''), tahun]);
    }
  }
  const pertama = await one<{ id: number }>('SELECT id FROM satker ORDER BY id LIMIT 1');
  if (pertama) {
    await pool.query(`UPDATE users SET satker_id = $1 WHERE satker_id IS NULL`, [pertama.id]);
    await pool.query('UPDATE versions SET satker_id = $1 WHERE satker_id IS NULL', [pertama.id]);
    await pool.query('UPDATE realisasi SET satker_id = $1 WHERE satker_id IS NULL', [pertama.id]);
    await pool.query('UPDATE penggunaan_luar SET satker_id = $1 WHERE satker_id IS NULL', [pertama.id]);
    await pool.query('UPDATE audit_log SET satker_id = $1 WHERE satker_id IS NULL AND (username IS NULL OR username NOT LIKE $2)', [pertama.id, 'master:%']);
  }

  // Kunci utama realisasi & penggunaan_luar sekarang menyertakan satker (item_key bisa sama antar satker)
  const pkRealisasi = await one<{ def: string }>(`SELECT pg_get_constraintdef(oid) def FROM pg_constraint WHERE conrelid = 'realisasi'::regclass AND contype = 'p'`);
  if (pkRealisasi && !pkRealisasi.def.includes('satker_id')) {
    await pool.query(`DELETE FROM realisasi WHERE satker_id IS NULL`);
    await pool.query(`ALTER TABLE realisasi ALTER COLUMN satker_id SET NOT NULL`);
    await pool.query(`ALTER TABLE realisasi DROP CONSTRAINT realisasi_pkey, ADD PRIMARY KEY (satker_id, tahun, item_key, bulan)`);
  }
  const pkLuar = await one<{ def: string }>(`SELECT pg_get_constraintdef(oid) def FROM pg_constraint WHERE conrelid = 'penggunaan_luar'::regclass AND contype = 'p'`);
  if (pkLuar && !pkLuar.def.includes('satker_id')) {
    await pool.query(`DELETE FROM penggunaan_luar WHERE satker_id IS NULL`);
    await pool.query(`ALTER TABLE penggunaan_luar ALTER COLUMN satker_id SET NOT NULL`);
    await pool.query(`ALTER TABLE penggunaan_luar DROP CONSTRAINT penggunaan_luar_pkey, ADD PRIMARY KEY (satker_id, sumber, tahun, item_key, bulan)`);
  }
}
