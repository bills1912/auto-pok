/**
 * CAPTCHA login.
 * - Jika TURNSTILE_SITE_KEY & TURNSTILE_SECRET_KEY diisi → pakai Cloudflare Turnstile.
 * - Jika tidak → pakai CAPTCHA gambar bawaan (huruf/angka yang diacak).
 */
import crypto from 'node:crypto';
import svgCaptcha from 'svg-captcha';
import { config, turnstileEnabled } from '../config.js';

interface Tantangan { hash: string; kedaluwarsa: number }
const simpanan = new Map<string, Tantangan>();
const BATAS = 5000;
// Khusus pengujian otomatis (NODE_ENV=test). Tidak aktif di produksi.
const UJI = process.env.NODE_ENV === 'test' && !config.isProd;
const jawabanUji = new Map<string, string>();
export const __jawabanUji = (id: string) => (UJI ? jawabanUji.get(id) : undefined);

const hashJawaban = (id: string, jawaban: string) =>
  crypto.createHash('sha256').update(id + ':' + jawaban.trim().toLowerCase()).digest('hex');

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of simpanan) if (v.kedaluwarsa < now) simpanan.delete(k);
}, 60_000).unref();

export function buatCaptcha() {
  if (turnstileEnabled()) return { mode: 'turnstile' as const, siteKey: config.turnstileSiteKey };
  if (simpanan.size > BATAS) {
    const tertua = simpanan.keys().next().value; if (tertua) simpanan.delete(tertua);
  }
  const c = svgCaptcha.create({
    size: 5, noise: 3, color: true, background: '#f4f1ea',
    ignoreChars: '0oO1ilI5sS2zZ8B', width: 170, height: 56, fontSize: 52,
  });
  const id = crypto.randomBytes(16).toString('hex');
  simpanan.set(id, { hash: hashJawaban(id, c.text), kedaluwarsa: Date.now() + 3 * 60_000 });
  if (UJI) jawabanUji.set(id, c.text);
  return { mode: 'gambar' as const, id, svg: c.data };
}

export async function cekCaptcha(input: { captchaId?: string; captchaJawaban?: string; turnstileToken?: string }, ip: string): Promise<boolean> {
  if (turnstileEnabled()) {
    if (!input.turnstileToken) return false;
    try {
      const body = new URLSearchParams({ secret: config.turnstileSecret, response: input.turnstileToken, remoteip: ip });
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(8000) });
      const j = (await r.json()) as { success?: boolean };
      return j.success === true;
    } catch {
      return false;
    }
  }
  const { captchaId, captchaJawaban } = input;
  if (!captchaId || !captchaJawaban) return false;
  const t = simpanan.get(captchaId);
  simpanan.delete(captchaId); // sekali pakai
  if (!t || t.kedaluwarsa < Date.now()) return false;
  const a = Buffer.from(t.hash, 'hex');
  const b = Buffer.from(hashJawaban(captchaId, captchaJawaban), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
