# Auto POK

Aplikasi web untuk mengelola **POK (Petunjuk Operasional Kegiatan)** satker BPS:

- **Impor PDF otomatis** — unggah cetakan *Rincian Kertas Kerja Satker* dari SAKTI; seluruh program, kegiatan, KRO, RO, komponen, akun, dan detail (volume, satuan, harga, jumlah) dibaca otomatis dan dicek ulang terhadap alokasi.
- **Revisi & penetapan** — setiap revisi (dari PDF atau manual) menjadi draf, dibandingkan *semula vs menjadi*, lalu ditetapkan oleh PPK. Versi yang sudah ditetapkan terkunci.
- **RPD & realisasi** per rincian per bulan, tetap terhubung walau ada revisi.
- **Ekspor Excel**, riwayat aktivitas (audit), pengelolaan pengguna dengan 4 peran.

> Pengguna sehari-hari cukup membaca menu **Panduan** di dalam aplikasi.
> Untuk perawatan teknis (tanpa harus paham pemrograman), baca **[PANDUAN-PEMELIHARAAN.md](PANDUAN-PEMELIHARAAN.md)**.

## Multi-satker & Master Admin

- Setiap satker punya POK, pengguna, realisasi, dan riwayat sendiri. Data antar satker tidak bisa saling dilihat (diuji otomatis).
- Satker baru, admin satker, reset password, dan nonaktif satker dikelola dari aplikasi **Master Admin** (repo `bills1912/master-admin-apps`).
- **Tidak ada akun master di aplikasi ini.** Dari Master Admin, tombol *Buka* / *Masuk sebagai* langsung membuka satu akun nyata di satker tertentu (login sekali klik). Semua tindakannya tercatat `<username> (via Master Admin)`, sesi pemilik akun tidak terganggu, dan password pemilik akun tidak bisa diganti dari sesi itu.
- Kunci integrasi (untuk Seemitra Lite), sesi aktif, catatan masuk, serta kode satker/kode BPS dikelola dari Master Admin (satu kunci untuk semua satker; satker dikenali dari kode).
- Uji alur Master Admin: `DATABASE_URL=... npx tsx --test test/master-admin.test.ts` (di folder `server`).
- Sambungan Master Admin memakai `MASTER_API_SECRET` (tanda tangan HMAC + anti-replay). Kosong = API master mati.

## Keamanan

- Login dengan CAPTCHA (gambar bawaan, atau Cloudflare Turnstile bila diaktifkan), akun terkunci 15 menit setelah 5 kali gagal, pembatas laju percobaan.
- Sesi disimpan di server (cookie `HttpOnly`, `Secure`, `SameSite=Strict`), keluar otomatis setelah 30 menit tanpa aktivitas.
- Token CSRF + pemeriksaan asal (*Origin*) di setiap perubahan data → anti *spoofing* / permintaan palsu dari situs lain.
- Anti-bot & anti-crawling: semua data wajib login, `robots.txt` menolak semua, header `noindex`, alat otomatis (curl, python, scrapy, headless browser, dsb.) ditolak.
- Header keamanan ketat (CSP, HSTS, `frame-ancestors 'none'`, `no-referrer`), input divalidasi ketat, query database berparameter, ekspor Excel aman dari *formula injection*.
- Setiap login, perubahan angka, penetapan, dan unduhan tercatat di Riwayat Aktivitas.

Uji keamanan otomatis ada di `server/test/api.test.ts` (16 skenario: CAPTCHA, CSRF, anti-bot, SQL injection, penguncian akun, pembatasan peran, *mass assignment*, kunci versi final, payload besar, dll).

## Struktur

```
server/   API (Node.js + Express + PostgreSQL)
  src/pdf/parsePok.ts    pembaca PDF POK SAKTI
  src/routes/            alamat-alamat API
  src/migrate.ts         struktur database (dibuat otomatis)
web/      tampilan (React + TypeScript + Tailwind + Motion)
  src/pages/             halaman-halaman
  src/index.css          warna & huruf
```

## Menjalankan di komputer sendiri

```bash
npm run pasang
# siapkan PostgreSQL, lalu:
DATABASE_URL=postgres://user:pass@localhost:5432/autopok ADMIN_PASSWORD=GantiSaya123 npm run dev:server
npm run dev:web     # buka http://localhost:5173
```

Uji: `DATABASE_URL=<database-uji-kosong> npm test`

## Variabel (Railway → Variables)

| Nama | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | ya | Otomatis dari layanan PostgreSQL Railway |
| `NODE_ENV` | ya | `production` |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | tidak | Akun admin pertama (hanya saat database kosong). Jika password kosong, dibuat acak dan ditulis di log |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | tidak | Aktifkan Cloudflare Turnstile menggantikan CAPTCHA gambar |
| `MASTER_API_SECRET` | ya (untuk Master Admin) | Rahasia bersama dengan Master Admin, minimal 32 karakter |
| `RESET_ADMIN_PASSWORD` | tidak | Reset darurat password akun admin (sekali pakai). Hapus setelah berhasil masuk |
| `SESSION_IDLE_MINUTES` | tidak | Default 30 |
| `ALLOWED_ORIGINS` | tidak | Domain tambahan (mis. domain kustom), dipisah koma |

---
© 2026 Bill Van Ricardo Zalukhu · github.com/bills1912

## Versi
Nomor versi ada di `package.json` (akar repo) → chip di kaki halaman, `web/dist/versi.json`, dan `versi` di `/api/master/info` (tampil di Master Admin). Naikkan juga di `web/package.json` dan `server/package.json` agar seragam.
