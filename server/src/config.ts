/**
 * Semua pengaturan aplikasi dibaca dari "Variables" di Railway.
 * Tidak perlu mengubah kode untuk mengganti pengaturan ini.
 */
const env = process.env;

export const config = {
  port: Number(env.PORT || 3000),
  isProd: env.NODE_ENV === 'production',
  databaseUrl: env.DATABASE_URL || '',
  /** Akun admin pertama. Hanya dipakai saat database masih kosong. */
  adminUsername: (env.ADMIN_USERNAME || 'admin').toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  /**
   * Reset darurat password admin (bila lupa). Isi dengan password sementara baru,
   * aplikasi akan memulai ulang dan menerapkannya SATU KALI. Hapus lagi setelah berhasil masuk.
   */
  resetAdminPassword: env.RESET_ADMIN_PASSWORD || '',
  /** Rahasia bersama dengan aplikasi Master Admin (minimal 32 karakter). Kosong = API Master mati. */
  masterApiSecret: env.MASTER_API_SECRET || '',
  /** Alamat publik aplikasi (untuk tautan masuk dari Master Admin). Otomatis dari Railway bila kosong. */
  publicUrl: env.PUBLIC_URL || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : ''),
  /** Opsional: Cloudflare Turnstile. Jika kosong, dipakai CAPTCHA gambar bawaan. */
  turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
  turnstileSecret: env.TURNSTILE_SECRET_KEY || '',
  /** Domain yang diizinkan (dipisah koma). Kosong = domain tempat aplikasi berjalan. */
  allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  /** Lama sesi tanpa aktivitas sebelum otomatis keluar (menit). */
  idleMinutes: Number(env.SESSION_IDLE_MINUTES || 30),
  /** Lama maksimum satu sesi login (jam). */
  maxSessionHours: Number(env.SESSION_MAX_HOURS || 10),
  maxLoginFailures: 5,
  lockMinutes: 15,
};

export const turnstileEnabled = () => Boolean(config.turnstileSiteKey && config.turnstileSecret);
