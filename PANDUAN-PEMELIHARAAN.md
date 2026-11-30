# Panduan Pemeliharaan Auto POK

Panduan ini untuk siapa pun yang merawat aplikasi, **tidak perlu latar belakang IT**.
Hampir semua hal dilakukan lewat dasbor Railway (railway.com) dan GitHub.

## 1. Hal yang TIDAK perlu dilakukan

- Tidak perlu membuat tabel database — dibuat otomatis saat aplikasi menyala.
- Tidak perlu mengubah kode untuk: menambah pengguna, mengganti tahun anggaran, mengganti nama satker/PPK, memasukkan revisi. Semua lewat menu aplikasi.
- Tidak perlu memperbarui aplikasi setiap tahun. Tahun baru cukup unggah PDF POK tahun baru (tahun dibaca otomatis dari PDF).

## 2. Multi-satker

Satker dan admin satker dibuat dari **Master Admin**, bukan dari aplikasi ini. Admin satker lalu menambah pegawai satkernya sendiri di Pengaturan → Pengguna.
Kode satker (6 angka SAKTI) dan kode BPS (4 angka) hanya bisa diubah dari aplikasi Master Admin (halaman satker), karena dipakai untuk mencocokkan PDF POK dan sambungan Seemitra Lite.
PDF POK yang kode satkernya berbeda dengan satker yang sedang dibuka akan ditolak.

## 2a. Tugas rutin

| Situasi | Yang dilakukan |
|---|---|
| Pegawai baru | Admin → Pengaturan → Tambah pengguna. Berikan password sementara secara langsung. |
| Pegawai pindah | Admin → Pengaturan → Nonaktifkan (jangan dihapus, agar riwayat tetap utuh). |
| Lupa password | Admin → Pengaturan → Reset password. |
| Akun terkunci | Tunggu 15 menit, atau Admin → Buka kunci. |
| Admin lupa password & tidak ada admin lain | Lihat bagian 5. |

## 3. Cadangan (backup) data

Railway → proyek **auto-pok** → layanan **Postgres** → tab **Backups** → aktifkan backup terjadwal (disarankan harian).
Sebagai cadangan tambahan, unduh Excel setiap versi yang ditetapkan (tombol Excel di menu Revisi & Versi).

## 4. Jika aplikasi tidak bisa dibuka

1. Buka Railway → proyek **auto-pok** → layanan **auto-pok** → tab **Deployments**.
2. Jika status merah (*Failed/Crashed*), klik deployment terakhir yang hijau → **Redeploy**.
3. Lihat tab **Logs** untuk pesan berbahasa Indonesia yang diawali `[auto-pok]` atau `[galat]`.
4. Pastikan layanan **Postgres** berstatus aktif.

## 5. Lupa password admin (reset darurat)

Jika masih ada admin lain: minta admin tersebut menekan **Reset password** di Pengaturan → Pengguna.

Jika tidak ada admin lain yang bisa masuk:
1. Railway → proyek **auto-pok** → layanan **auto-pok** → **Variables** → **New Variable**.
2. Nama: `RESET_ADMIN_PASSWORD`, nilai: password sementara baru (minimal 10 karakter, mis. `Sementara2027`). Simpan / klik **Deploy** bila diminta.
3. Tunggu ±2 menit sampai aplikasi menyala ulang, lalu masuk dengan username `admin` dan password sementara tadi.
4. Aplikasi meminta Anda membuat password baru.
5. **Hapus** variabel `RESET_ADMIN_PASSWORD` dari Railway.

Catatan: reset hanya diterapkan sekali untuk setiap nilai (aman bila lupa dihapus), kunci akun ikut dibuka, semua sesi lama diakhiri, dan kejadian ini tercatat di Riwayat Aktivitas. Untuk mereset lagi di kemudian hari, gunakan nilai yang berbeda.

## 6. Mengaktifkan Cloudflare Turnstile (opsional)

1. Buat *site* Turnstile di dasbor Cloudflare dengan domain aplikasi.
2. Railway → layanan **auto-pok** → **Variables** → tambahkan `TURNSTILE_SITE_KEY` dan `TURNSTILE_SECRET_KEY`.
3. Aplikasi akan memulai ulang otomatis dan CAPTCHA gambar diganti Turnstile.

## 7. Mengganti warna/tampilan

File `web/src/index.css`, bagian `@theme`. Ganti kode warna (mis. `--color-hutan: #22473a;`) langsung di GitHub (ikon pensil → *Commit changes*). Railway akan memperbarui aplikasi otomatis dalam beberapa menit.

## 8. Mengubah teks Panduan di aplikasi

File `web/src/pages/Panduan.tsx`, daftar `BAGIAN`. Setiap bagian berisi `judul` dan daftar langkah `isi`. Edit teksnya saja (biarkan tanda kutip dan koma).

## 9. Jika format PDF SAKTI berubah

Gejala: ringkasan impor menampilkan banyak "catatan pemeriksaan angka" atau total tidak cocok dengan alokasi.
Penyesuaian ada di `server/src/pdf/parsePok.ts`, konstanta `KOLOM` (posisi kolom pada halaman). Mintalah bantuan pembuat/pengembang dengan melampirkan contoh PDF terbaru.

## 10. Cara aplikasi diperbarui

Setiap perubahan yang di-*commit* ke cabang `main` di GitHub `bills1912/auto-pok` otomatis dibangun ulang dan dipasang oleh Railway. Bila pembaruan bermasalah, gunakan **Redeploy** pada deployment sebelumnya (bagian 4).

## 11. Integrasi dengan Seemitra Lite

Seemitra Lite bisa membaca POK yang berlaku langsung dari Auto POK (kode MAK, volume, satuan, jumlah anggaran) dan melaporkan balik honor mitra per rincian.

1. Di **Master Admin** → aplikasi **Seemitra Lite** → tab **Integrasi Auto POK** → **Sambungkan otomatis** (kunci dibuat di Auto POK dan langsung dipasang di Seemitra). Cara manual: Master Admin → aplikasi **Auto POK** → tab **Kunci integrasi** → **Buat kunci**. Pilih izin:
   - *Baca saja* — Seemitra hanya membaca POK & melaporkan pemakaian honor.
   - *Baca + unggah draf* — Seemitra boleh mengunggah PDF POK; hasilnya menjadi **draf** yang tetap ditetapkan PPK/admin di Auto POK.
   - *Baca + unggah + tetapkan* — PDF yang diunggah dari Seemitra boleh langsung ditetapkan.
2. (Cara manual) Salin kunci (hanya tampil sekali) → Master Admin → aplikasi **Seemitra Lite** → tab **Integrasi Auto POK** → isi alamat Auto POK dan kunci → **Simpan**. Cukup sekali untuk semua satker; admin satker di Seemitra tidak bisa mengubahnya.
   Satker dikenali otomatis: Seemitra mengirim kode BPS satker (mis. 1220) dan namanya; Auto POK mencocokkannya dengan **Kode satker**, **Kode BPS**, atau **Nama satker** di Pengaturan → Profil satker. Bila nama di PDF berbeda penulisan, isi kolom **Kode BPS**.
3. Kunci bocor atau tidak dipakai lagi → **Cabut**. Seemitra langsung tidak bisa membaca POK.
4. Honor dari Seemitra tampil sebagai keterangan kecil "Seemitra: …" di menu **RPD & Realisasi** (tidak mengubah angka realisasi).
5. Setiap akses lewat kunci tercatat di **Riwayat** dengan nama `integrasi: <nama kunci>`.
