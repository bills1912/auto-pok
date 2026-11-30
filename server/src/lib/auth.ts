import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { q, one } from '../db.js';
import { config } from '../config.js';

export type Peran = 'admin' | 'ppk' | 'operator' | 'pengamat';

export interface SesiUser {
  id: number;
  username: string;
  nama: string;
  /** Peran efektif. Akun master bertindak sebagai 'admin' di satker yang sedang dibuka. */
  peran: Peran;
  /** true = akun master (masuk dari Master Admin), boleh berpindah satker */
  master: boolean;
  /** Satker yang sedang dikerjakan (null = master belum memilih satker) */
  satkerId: number | null;
  wajibGantiPassword: boolean;
  csrf: string;
  sessionHash: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: SesiUser }
  }
}

export const COOKIE = config.isProd ? '__Host-autopok' : 'autopok';
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export const ipDari = (req: Request) => (req.ip || '').slice(0, 64);

export async function buatSesi(res: Response, req: Request, userId: number) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(24).toString('base64url');
  const exp = new Date(Date.now() + config.maxSessionHours * 3600_000);
  await q(
    `INSERT INTO sessions (id_hash, user_id, csrf, ip, user_agent, kedaluwarsa) VALUES ($1,$2,$3,$4,$5,$6)`,
    [sha(token), userId, csrf, ipDari(req), String(req.get('user-agent') || '').slice(0, 300), exp],
  );
  // Batasi maksimum 3 sesi aktif per pengguna
  await q(`DELETE FROM sessions WHERE user_id = $1 AND id_hash NOT IN (
    SELECT id_hash FROM sessions WHERE user_id = $1 ORDER BY aktif_terakhir DESC LIMIT 3)`, [userId]);
  res.cookie(COOKIE, token, {
    httpOnly: true, secure: config.isProd, sameSite: 'strict', path: '/', maxAge: config.maxSessionHours * 3600_000,
  });
  return csrf;
}

export async function hapusSesi(req: Request, res: Response) {
  const token = req.cookies?.[COOKIE];
  if (token) await q('DELETE FROM sessions WHERE id_hash = $1', [sha(String(token))]);
  res.clearCookie(COOKIE, { path: '/', httpOnly: true, secure: config.isProd, sameSite: 'strict' });
}

/** Membaca sesi dari cookie (jika ada). Tidak menolak permintaan. */
export async function muatSesi(req: Request, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE];
    if (typeof token === 'string' && token.length >= 20 && token.length <= 100) {
      const h = sha(token);
      const s = await one<any>(
        `SELECT s.csrf, s.aktif_terakhir, s.kedaluwarsa, s.satker_aktif, u.id, u.username, u.nama, u.peran, u.aktif, u.wajib_ganti_password,
                u.satker_id, sk.aktif AS satker_aktif_status
         FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN satker sk ON sk.id = u.satker_id WHERE s.id_hash = $1`, [h]);
      const idleBatas = Date.now() - config.idleMinutes * 60_000;
      const isMaster = s?.peran === 'master';
      const satkerOk = isMaster || s?.satker_aktif_status === true;
      if (s && s.aktif && satkerOk && new Date(s.kedaluwarsa).getTime() > Date.now() && new Date(s.aktif_terakhir).getTime() > idleBatas) {
        req.user = {
          id: s.id, username: s.username, nama: s.nama, peran: isMaster ? 'admin' : s.peran, master: isMaster,
          satkerId: isMaster ? s.satker_aktif ?? null : s.satker_id,
          wajibGantiPassword: isMaster ? false : s.wajib_ganti_password, csrf: s.csrf, sessionHash: h,
        };
        // perbarui waktu aktif paling sering tiap 1 menit
        if (Date.now() - new Date(s.aktif_terakhir).getTime() > 60_000) {
          await q('UPDATE sessions SET aktif_terakhir = now() WHERE id_hash = $1', [h]);
        }
      } else if (s) {
        await q('DELETE FROM sessions WHERE id_hash = $1', [h]);
        res.clearCookie(COOKIE, { path: '/' });
      }
    }
    next();
  } catch (e) { next(e); }
}

export function wajibLogin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ pesan: 'Sesi berakhir. Silakan masuk kembali.' });
  if (req.user.wajibGantiPassword) {
    return res.status(403).json({ pesan: 'Silakan ganti password terlebih dahulu.', kode: 'GANTI_PASSWORD' });
  }
  next();
}

/** Sudah login (boleh walau belum ganti password) — hanya untuk logout & ganti password. */
export function wajibSesi(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ pesan: 'Sesi berakhir. Silakan masuk kembali.' });
  next();
}

/** Wajib sudah berada di satker tertentu (master harus memilih satker dulu). */
export function wajibSatker(req: Request, res: Response, next: NextFunction) {
  if (!req.user?.satkerId) return res.status(409).json({ pesan: 'Pilih satker terlebih dahulu.', kode: 'PILIH_SATKER' });
  next();
}
/** Hanya akun master. */
export function wajibMaster(req: Request, res: Response, next: NextFunction) {
  if (!req.user?.master) return res.status(403).json({ pesan: 'Hanya akun master yang dapat melakukan ini.' });
  next();
}
/** Id satker permintaan ini (sudah dipastikan ada oleh wajibSatker). */
export const sid = (req: Request) => req.user!.satkerId as number;

export const bolehUbah = (p: Peran) => p === 'admin' || p === 'ppk' || p === 'operator';

export function wajibPeran(...peran: Peran[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !peran.includes(req.user.peran)) {
      return res.status(403).json({ pesan: 'Anda tidak memiliki hak untuk tindakan ini.' });
    }
    next();
  };
}

/** Perlindungan CSRF: setiap permintaan yang mengubah data wajib membawa token sesi. */
export function cekCsrf(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.user) return next(); // login/captcha ditangani terpisah
  const t = req.get('x-csrf-token') || '';
  const a = Buffer.from(t);
  const b = Buffer.from(req.user.csrf);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ pesan: 'Permintaan ditolak (token keamanan tidak valid). Muat ulang halaman.' });
  }
  next();
}

export async function catatAudit(req: Request, aksi: string, objek: string, detail: unknown = null, user?: { id: number; username: string }, satkerId?: number | null) {
  const u = user ?? req.user;
  const nama = req.user?.master && !user ? `${req.user.username} (master)` : u?.username ?? null;
  await q(`INSERT INTO audit_log (user_id, username, aksi, objek, detail, ip, satker_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [u?.id ?? null, nama, aksi, objek, detail === null ? null : JSON.stringify(detail), ipDari(req),
      satkerId !== undefined ? satkerId : req.user?.satkerId ?? req.kunci?.satker?.id ?? null]);
}
