import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { Judul, Kartu, cx } from '../components/ui';

/** Panduan pemakaian. Tambah/ubah pertanyaan cukup dengan mengedit daftar di bawah. */
const BAGIAN: { judul: string; isi: string[] }[] = [
  { judul: 'Memasukkan POK pertama kali (penetapan)', isi: [
    'Di SAKTI, cetak laporan "Rincian Kertas Kerja Satker" lalu simpan sebagai PDF.',
    'Buka menu Revisi & Versi → Unggah PDF POK. Seret file ke kotak atau klik untuk memilih.',
    'Periksa ringkasan: total rincian harus sama dengan alokasi di kop PDF (tanda ✓ hijau).',
    'Klik "Simpan sebagai draf". PPK lalu menekan "Tetapkan" agar menjadi POK yang berlaku.',
  ] },
  { judul: 'Melakukan revisi dengan PDF (disarankan)', isi: [
    'Setelah revisi disetujui di SAKTI, cetak ulang "Rincian Kertas Kerja Satker" dan unggah seperti biasa.',
    'Aplikasi otomatis membandingkan dengan POK yang berlaku: rincian baru, berubah, dan dihapus ditandai warna.',
    'Buka "Lihat perubahan" untuk memeriksa semula vs menjadi per rincian, lalu tetapkan.',
    'RPD dan realisasi yang sudah diisi tetap terhubung ke rincian yang sama walau uraiannya sedikit berubah.',
  ] },
  { judul: 'Melakukan revisi manual', isi: [
    'Revisi & Versi → Revisi manual. Seluruh rincian POK berlaku disalin menjadi draf.',
    'Di Rincian POK, klik baris detail untuk mengubah volume, satuan, atau harga. Jumlah dihitung otomatis.',
    'Arahkan kursor ke baris induk lalu klik tombol + untuk menambah rincian di bawahnya.',
    'Kolom "Semula" dan "Selisih" menunjukkan dampak setiap perubahan.',
  ] },
  { judul: 'Mengisi RPD dan realisasi', isi: [
    'Buka menu RPD & Realisasi lalu pilih bulan.',
    'Isi angka pada kolom RPD (rencana) dan Realisasi di setiap rincian. Data tersimpan otomatis saat pindah kolom (tanda ✓).',
    'Kolom "Sisa pagu" berwarna merah bila realisasi melebihi pagu.',
  ] },
  { judul: 'Peran pengguna', isi: [
    'Admin: semua akses, termasuk menambah pengguna dan mengatur ulang password.',
    'PPK: mengubah draf dan menetapkan versi.',
    'Operator: mengunggah PDF, mengubah draf, dan mengisi realisasi. Tidak dapat menetapkan.',
    'Pengamat: hanya melihat dan mengunduh.',
  ] },
  { judul: 'Keamanan', isi: [
    'Jangan berbagi akun. Setiap tindakan tercatat di Riwayat Aktivitas beserta nama dan alamat IP.',
    'Akun terkunci 15 menit setelah 5 kali salah password. Admin dapat membuka kunci lebih cepat.',
    'Aplikasi otomatis keluar setelah 30 menit tanpa aktivitas.',
    'Versi yang sudah ditetapkan terkunci dan tidak dapat diubah oleh siapa pun.',
  ] },
  { judul: 'Jika PDF tidak terbaca', isi: [
    'Pastikan yang diunggah adalah PDF asli hasil cetak SAKTI (bukan hasil scan/foto).',
    'Jika ringkasan menampilkan "catatan pemeriksaan angka", buka daftar catatan untuk melihat baris yang perlu dicek, lalu perbaiki di draf.',
    'Untuk pemeliharaan teknis, lihat file PANDUAN-PEMELIHARAAN.md di repositori.',
  ] },
];

export default function Panduan() {
  const [buka, setBuka] = useState<number | null>(0);
  return (
    <>
      <Judul judul="Panduan" sub="Langkah-langkah singkat menggunakan Auto POK." />
      <div className="max-w-3xl space-y-3">
        {BAGIAN.map((b, i) => (
          <Kartu key={b.judul} className="overflow-hidden">
            <button onClick={() => setBuka(buka === i ? null : i)} className="flex w-full items-center gap-3 px-5 py-4 text-left">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-hutan-muda text-sm font-bold text-hutan">{i + 1}</span>
              <span className="flex-1 font-semibold">{b.judul}</span>
              <motion.span animate={{ rotate: buka === i ? 180 : 0 }}><ChevronDown className="size-5 text-tinta-2" /></motion.span>
            </button>
            <AnimatePresence initial={false}>
              {buka === i && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 32 }}>
                  <ol className="space-y-2 px-5 pb-5 pl-16 text-[15px] leading-relaxed text-tinta-2">
                    {b.isi.map((t, j) => <li key={j} className={cx('list-decimal')}>{t}</li>)}
                  </ol>
                </motion.div>
              )}
            </AnimatePresence>
          </Kartu>
        ))}
      </div>
    </>
  );
}
