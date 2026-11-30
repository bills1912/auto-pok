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
  const adaUser = await one<{ n: number }>('SELECT count(*)::int AS n FROM users');
  if (!adaUser || adaUser.n === 0) {
    let pw = config.adminPassword;
    let dibuatAcak = false;
    if (!pw) { pw = crypto.randomBytes(12).toString('base64url'); dibuatAcak = true; }
    await pool.query(
      `INSERT INTO users (username, nama, peran, password_hash, wajib_ganti_password) VALUES ($1,$2,'admin',$3,TRUE)`,
      [config.adminUsername, 'Administrator', await bcrypt.hash(pw, 12)],
    );
    console.log(`[auto-pok] Akun admin pertama dibuat: "${config.adminUsername}".` +
      (dibuatAcak ? ` Password sementara: ${pw}  (segera ganti setelah login)` : ' Password dari variabel ADMIN_PASSWORD.'));
  }
  const tahun = await one('SELECT 1 FROM settings WHERE key = $1', ['tahun_aktif']);
  if (!tahun) await pool.query(`INSERT INTO settings (key, value) VALUES ('tahun_aktif', $1)`, [JSON.stringify(new Date().getFullYear() + 1)]);
}
