/**
 * Lapisan keamanan umum: header keamanan, anti-bot/crawler, pembatas laju,
 * dan pemeriksaan asal permintaan (anti-spoofing / CSRF lintas situs).
 */
import type { Request, Response, NextFunction, Express } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

const BOT_UA = /(bot|crawl|spider|slurp|scrapy|python-requests|python-urllib|aiohttp|httpx|curl\/|wget|go-http-client|java\/|okhttp|libwww|httpclient|headlesschrome|phantomjs|selenium|puppeteer|playwright|postman|insomnia|nikto|sqlmap|nmap|masscan|zgrab|semrush|ahrefs|gptbot|ccbot|bytespider|claudebot|perplexity)/i;

export function pasangKeamanan(app: Express) {
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Railway berada di belakang 1 proxy

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'", 'https://challenges.cloudflare.com'],
        'frame-src': ['https://challenges.cloudflare.com'],
        'connect-src': ["'self'", 'https://challenges.cloudflare.com'],
        'img-src': ["'self'", 'data:'],
        'style-src': ["'self'", "'unsafe-inline'"],
        'font-src': ["'self'", 'data:'],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': config.isProd ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'no-referrer' },
    hsts: config.isProd ? { maxAge: 31536000, includeSubDomains: true, preload: false } : false,
  }));

  app.use((req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet, noimageindex');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    next();
  });

  app.get('/robots.txt', (_req, res) => { res.type('text/plain').send('User-agent: *\nDisallow: /\n'); });

  // Tolak bot, crawler, dan alat otomatis pada API
  app.use('/api', (req, res, next) => {
    // API integrasi memakai kunci API (bukan browser) → diperiksa terpisah di routes/integrasi.ts
    // API master ditandatangani HMAC oleh server Master Admin → diperiksa di routes/master.ts
    if (req.path === '/health' || req.path.startsWith('/integrasi/') || req.path.startsWith('/master/')) return next();
    const ua = req.get('user-agent') || '';
    if (!ua || ua.length < 20 || BOT_UA.test(ua)) return res.status(403).json({ pesan: 'Akses ditolak.' });
    next();
  });

  // Tolak permintaan pengubah data yang datang dari situs lain (anti CSRF/spoofing)
  app.use('/api', cekAsal);

  // Batas laju umum untuk API
  app.use('/api', rateLimit({
    windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { pesan: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.' },
  }));

  // API tidak boleh disimpan di cache peramban/proxy
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
}

export function cekAsal(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  // API integrasi tidak memakai cookie (kunci API di header), jadi tidak bisa disalahgunakan lintas situs
  if ((req.path.startsWith('/integrasi/') || req.path.startsWith('/master/')) && !req.get('cookie')) return next();
  const origin = req.get('origin');
  const host = req.get('host');
  const diizinkan = new Set(config.allowedOrigins);
  if (host) { diizinkan.add(`https://${host}`); if (!config.isProd) diizinkan.add(`http://${host}`); }
  if (!config.isProd) { diizinkan.add('http://localhost:5173'); diizinkan.add('http://127.0.0.1:5173'); }
  if (!origin || !diizinkan.has(origin)) {
    return res.status(403).json({ pesan: 'Permintaan ditolak (asal tidak dikenal).' });
  }
  const fetchSite = req.get('sec-fetch-site');
  if (fetchSite && !['same-origin', 'none'].includes(fetchSite) && !(!config.isProd && fetchSite === 'same-site')) {
    return res.status(403).json({ pesan: 'Permintaan ditolak (lintas situs).' });
  }
  next();
}

export const batasLogin = rateLimit({
  windowMs: 15 * 60_000, limit: Number(process.env.LOGIN_RATE_LIMIT || 10), standardHeaders: 'draft-8', legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { pesan: 'Terlalu banyak percobaan masuk. Tunggu 15 menit.' },
});

export const batasCaptcha = rateLimit({
  windowMs: 15 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { pesan: 'Terlalu banyak permintaan CAPTCHA. Tunggu sebentar.' },
});

export const batasUnggah = rateLimit({
  windowMs: 60 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { pesan: 'Terlalu banyak unggahan. Coba lagi nanti.' },
});
