/**
 * Pembaca PDF "RINCIAN KERTAS KERJA SATKER" (POK) hasil cetak SAKTI.
 *
 * Cara kerja singkat (untuk yang ingin memperbaiki):
 * 1. Setiap teks di PDF punya posisi (x, y). Kolom-kolom tabel POK selalu
 *    di posisi x yang sama, lihat konstanta KOLOM di bawah.
 * 2. Setiap baris tabel punya satu "jangkar": KODE (kolom 1) atau tanda "-"
 *    untuk baris detail. Teks lain (uraian, volume, harga, jumlah) ditempelkan
 *    ke jangkar yang posisinya paling dekat secara vertikal.
 * 3. Tingkat (program, kegiatan, KRO, ...) ditentukan dari pola kodenya.
 * 4. Hasil dicek ulang: jumlah anak harus sama dengan jumlah induk.
 *
 * Jika format cetakan SAKTI berubah, biasanya cukup menyesuaikan KOLOM.
 */
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export type Level =
  | 'program' | 'kegiatan' | 'kro' | 'ro' | 'komponen' | 'subkomponen' | 'akun' | 'detail';

export const LEVEL_ORDER: Level[] = ['program', 'kegiatan', 'kro', 'ro', 'komponen', 'subkomponen', 'akun', 'detail'];

export interface ParsedItem {
  level: Level;
  kode: string;
  uraian: string;
  volume: number | null;
  satuan: string;
  harga: number | null;
  jumlah: number;
  sumberDana: string; // RM, PNBP, dst (akun)
  keterangan: string; // lokasi / KPPN
  sifat: string; // U / P (komponen)
  blokir: boolean;
  children: ParsedItem[];
}

export interface ParsedPok {
  tahun: number | null;
  kodeSatker: string;
  namaSatker: string;
  alokasi: number | null;
  tanggalCetak: string;
  items: ParsedItem[];
  jumlahBaris: number;
  totalDetail: number;
  peringatan: string[];
}

// Batas kolom (dalam satuan point PDF, lebar halaman A4 = 595)
const KOLOM = {
  kodeMaks: 80, // kode berada di x < 80
  strip: [86, 95] as [number, number], // tanda "-" detail
  uraianUmum: [80, 95] as [number, number], // uraian non-detail mulai x≈83
  uraianDetail: [95, 110] as [number, number], // uraian detail selalu mulai di x≈101
  volume: [110, 340] as [number, number], // teks volume/satuan (rata tengah, x≈285-330)
  harga: [340, 430] as [number, number],
  jumlah: [430, 528] as [number, number],
  sifat: [528, 548] as [number, number], // U / P
  sumberDana: [548, 595] as [number, number],
  batasAtasTabel: 700, // di atas ini adalah kop halaman
};

interface Txt { x: number; y: number; w: number; s: string; page: number }

const POLA: [Level, RegExp][] = [
  ['program', /^\d{3}\.\d{2}\.[A-Z]{2}$/],
  ['kegiatan', /^\d{4}$/],
  ['kro', /^\d{4}\.[A-Z]{3}$/],
  ['ro', /^\d{4}\.[A-Z]{3}\.\d{3}$/],
  ['akun', /^\d{6}$/],
  ['komponen', /^\d{3}$/],
  ['subkomponen', /^[A-Z]{1,2}$|^[A-Z]?\d{0,2}[A-Z]$/],
];

const levelDariKode = (kode: string): Level | null => {
  for (const [lv, re] of POLA) if (re.test(kode)) return lv;
  return null;
};

export const angka = (s: string): number | null => {
  const t = s.replace(/\s/g, '');
  if (!/^-?[\d,]+(\.\d+)?$/.test(t)) return null;
  const n = Number(t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

const dalam = (x: number, [a, b]: [number, number]) => x >= a && x < b;

interface Anchor {
  page: number;
  y: number;
  jenis: 'kode' | 'strip';
  kode: string;
  level: Level;
  uraian: { y: number; s: string }[];
  volume: { y: number; s: string }[];
  harga: number | null;
  jumlah: number | null;
  sifat: string;
  sumberDana: string;
  keterangan: string[];
  blokir: boolean;
}

export async function parsePokPdf(buffer: Uint8Array): Promise<ParsedPok> {
  const task = getDocument({ data: buffer, useSystemFonts: false, verbosity: 0, isOffscreenCanvasSupported: false } as any);
  const doc = await task.promise;
  const semua: Txt[] = [];
  let tahun: number | null = null;
  let kodeSatker = '';
  let namaSatker = '';
  let alokasi: number | null = null;
  let tanggalCetak = '';
  const peringatan: string[] = [];

  if (doc.numPages > 400) { await task.destroy(); throw new Error('File ini terlalu banyak halaman (maks. 400) untuk sebuah POK.'); }
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    for (const it of tc.items as any[]) {
      const s = String(it.str ?? '').trim();
      if (!s) continue;
      semua.push({ x: it.transform[4], y: it.transform[5], w: it.width, s, page: p });
    }
  }
  await task.destroy();

  // Kop dokumen (halaman 1)
  const kop = semua.filter((t) => t.page === 1 && t.y > KOLOM.batasAtasTabel);
  for (const t of kop) {
    const m = t.s.match(/T\.A\.\s*(\d{4})/);
    if (m) tahun = Number(m[1]);
  }
  const barisKop = (label: string) => {
    const l = kop.find((t) => t.s.toUpperCase() === label);
    if (!l) return [] as Txt[];
    return kop.filter((t) => Math.abs(t.y - l.y) < 2 && t.x > l.x + 1).sort((a, b) => a.x - b.x);
  };
  const uk = barisKop('UNIT KERJA');
  if (uk.length) {
    kodeSatker = (uk[0].s.match(/\d+/) || [''])[0];
    namaSatker = uk.slice(1).map((t) => t.s).join(' ');
  }
  const al = barisKop('ALOKASI');
  for (const t of al) { const n = angka(t.s); if (n !== null && n > 0) alokasi = n; }

  if (!/RINCIAN KERTAS KERJA/i.test(kop.map((t) => t.s).join(' '))) {
    throw new Error('File ini sepertinya bukan PDF "Rincian Kertas Kerja Satker" (POK) dari SAKTI.');
  }

  // Bagian tabel; berhenti saat bertemu "Catatan :" di halaman terakhir
  const tabel: Txt[] = [];
  let berhentiPage = Infinity;
  let berhentiY = -Infinity;
  for (const t of semua) {
    if (/^Catatan\s*:/.test(t.s)) { berhentiPage = t.page; berhentiY = t.y; }
  }
  for (const t of semua) {
    if (t.y > KOLOM.batasAtasTabel) continue;
    if (t.page === berhentiPage && t.y <= berhentiY + 30) {
      const m = t.s.match(/,\s*(\d{1,2}\s+\w+\s+\d{4})$/);
      if (m) tanggalCetak = m[1];
      continue;
    }
    if (t.page > berhentiPage) continue;
    if (/^\(\d\)$/.test(t.s)) continue; // nomor kolom (1)..(6)
    tabel.push(t);
  }

  // 1. Kumpulkan jangkar per halaman
  const anchors: Anchor[] = [];
  const sisa: Txt[] = [];
  for (const t of tabel) {
    const baru = (jenis: 'kode' | 'strip', kode: string, level: Level): Anchor => ({
      page: t.page, y: t.y, jenis, kode, level, uraian: [], volume: [], harga: null, jumlah: null,
      sifat: '', sumberDana: '', keterangan: [], blokir: false,
    });
    if (t.x < KOLOM.kodeMaks) {
      const kode = t.s.replace(/\*/g, '').trim();
      const lv = levelDariKode(kode);
      if (lv) { const a = baru('kode', kode, lv); a.blokir = t.s.includes('*'); anchors.push(a); continue; }
    }
    if (dalam(t.x, KOLOM.strip) && /^-\s*\*?$/.test(t.s)) {
      const a = baru('strip', '', 'detail'); a.blokir = t.s.includes('*'); anchors.push(a); continue;
    }
    // "-" kadang menyatu dengan uraian detail, contoh "- Translok IKG ..."
    if (dalam(t.x, KOLOM.strip) && /^-\s+\S/.test(t.s)) {
      const a = baru('strip', '', 'detail');
      anchors.push(a);
      sisa.push({ ...t, x: KOLOM.uraianDetail[0] + 1, s: t.s.replace(/^-\s+/, '') });
      continue;
    }
    sisa.push(t);
  }

  const terdekat = (t: Txt, filter: (a: Anchor) => boolean, hanyaDiAtas = false): Anchor | null => {
    let best: Anchor | null = null;
    let bestD = Infinity;
    for (const a of anchors) {
      if (a.page !== t.page || !filter(a)) continue;
      if (hanyaDiAtas && a.y < t.y - 0.5) continue;
      const d = Math.abs(a.y - t.y) + (a.y >= t.y ? 0 : 0.01); // seri: pilih yang di atas
      if (d < bestD) { bestD = d; best = a; }
    }
    return best;
  };

  // 2. Tempelkan teks ke jangkar terdekat
  for (const t of sisa) {
    if (/^\(KPPN/i.test(t.s)) {
      const a = terdekat(t, (a) => a.level === 'akun', true);
      if (a) a.keterangan.push(t.s.replace(/[()]/g, '').trim());
      continue;
    }
    if (/^Lokasi\s*:/i.test(t.s)) {
      const a = terdekat(t, (a) => a.jenis === 'kode', true);
      if (a) a.keterangan.push(t.s.trim());
      continue;
    }
    if (dalam(t.x, KOLOM.uraianUmum)) {
      const a = terdekat(t, (a) => a.jenis === 'kode');
      if (a) a.uraian.push({ y: t.y, s: t.s });
      continue;
    }
    if (dalam(t.x, KOLOM.uraianDetail)) {
      const a = terdekat(t, (a) => a.jenis === 'strip');
      if (a) a.uraian.push({ y: t.y, s: t.s });
      continue;
    }
    if (dalam(t.x, KOLOM.volume)) {
      const a = terdekat(t, () => true);
      if (a) a.volume.push({ y: t.y, s: t.s });
      continue;
    }
    if (dalam(t.x, KOLOM.harga)) {
      const n = angka(t.s); const a = terdekat(t, () => true);
      if (a && n !== null) a.harga = n;
      continue;
    }
    if (dalam(t.x, KOLOM.jumlah)) {
      const n = angka(t.s.replace('*', '')); const a = terdekat(t, () => true);
      if (a && n !== null) { a.jumlah = n; if (t.s.includes('*')) a.blokir = true; }
      continue;
    }
    if (dalam(t.x, KOLOM.sifat)) {
      const a = terdekat(t, (a) => a.jenis === 'kode');
      if (a) { if (t.s.includes('*')) a.blokir = true; a.sifat = t.s.replace('*', '').trim(); }
      continue;
    }
    if (dalam(t.x, KOLOM.sumberDana)) {
      const a = terdekat(t, () => true);
      if (a) { if (t.s.includes('*')) a.blokir = true; a.sumberDana = t.s.replace('*', '').trim(); }
      continue;
    }
  }

  // Urutkan jangkar sesuai urutan baca (halaman, lalu dari atas ke bawah)
  anchors.sort((a, b) => a.page - b.page || b.y - a.y);

  // 3. Susun pohon
  const akar: ParsedItem[] = [];
  const tumpukan: Partial<Record<Level, ParsedItem>> = {};
  let terakhir: { a: Anchor; item: ParsedItem } | null = null;
  let jumlahBaris = 0;

  const gabungUraian = (a: Anchor) => a.uraian.sort((p, q) => q.y - p.y).map((u) => u.s).join(' ').replace(/\s+/g, ' ').trim();
  const pecahVolume = (a: Anchor): { volume: number | null; satuan: string } => {
    const teks = a.volume.sort((p, q) => q.y - p.y).map((v) => v.s).join(' ').replace(/\s+/g, ' ').trim();
    const m = teks.match(/^(-?[\d,]+(?:\.\d+)?)\s*(.*)$/);
    if (!m) return { volume: null, satuan: teks };
    return { volume: Number(m[1].replace(/,/g, '')), satuan: m[2].replace(/,\s*$/, '').trim() };
  };

  for (const a of anchors) {
    const uraian = gabungUraian(a);
    // Baris yang terpotong pindah halaman: kode sama & tanpa jumlah → sambungkan
    if (terakhir && a.page !== terakhir.a.page && a.jumlah === null &&
      ((a.jenis === 'kode' && a.kode === terakhir.item.kode) || (a.jenis === 'strip' && terakhir.item.level === 'detail' && a.harga === null))) {
      if (uraian) terakhir.item.uraian = (terakhir.item.uraian + ' ' + uraian).trim();
      continue;
    }
    const { volume, satuan } = pecahVolume(a);
    const item: ParsedItem = {
      level: a.level, kode: a.kode, uraian, volume, satuan,
      harga: a.level === 'detail' ? a.harga : null,
      jumlah: a.jumlah ?? 0,
      sumberDana: a.sumberDana, keterangan: a.keterangan.join(' · '), sifat: a.sifat,
      blokir: a.blokir, children: [],
    };
    const idx = LEVEL_ORDER.indexOf(a.level);
    let induk: ParsedItem | undefined;
    for (let i = idx - 1; i >= 0; i--) { const c = tumpukan[LEVEL_ORDER[i]]; if (c) { induk = c; break; } }
    // Bersihkan tumpukan level di bawahnya
    for (let i = idx; i < LEVEL_ORDER.length; i++) delete tumpukan[LEVEL_ORDER[i]];
    tumpukan[a.level] = item;
    if (induk) induk.children.push(item); else akar.push(item);
    if (a.level === 'detail' && !induk) peringatan.push(`Detail "${uraian}" tidak memiliki akun induk.`);
    terakhir = { a, item };
    jumlahBaris++;
  }

  // 4. Validasi jumlah
  let totalDetail = 0;
  const cek = (it: ParsedItem, jalur: string) => {
    if (it.level === 'detail') {
      totalDetail += it.jumlah;
      if (it.volume !== null && it.harga !== null) {
        const hitung = it.volume * it.harga;
        if (Math.abs(hitung - it.jumlah) > Math.max(1000, it.jumlah * 0.001)) {
          peringatan.push(`${jalur} › "${it.uraian}": volume × harga (${hitung.toLocaleString('id-ID')}) ≠ jumlah (${it.jumlah.toLocaleString('id-ID')}).`);
        }
      }
      return;
    }
    it.children.forEach((c) => cek(c, `${jalur} ${c.kode || ''}`.trim()));
    if (it.children.length) {
      const s = it.children.reduce((p, c) => p + c.jumlah, 0);
      if (Math.abs(s - it.jumlah) > 0.5) {
        peringatan.push(`${jalur || it.kode} (${it.level}): jumlah rincian ${s.toLocaleString('id-ID')} berbeda dengan tertulis ${it.jumlah.toLocaleString('id-ID')}.`);
      }
    }
  };
  akar.forEach((r) => cek(r, r.kode));
  const totalProgram = akar.reduce((p, c) => p + c.jumlah, 0);
  if (alokasi !== null && Math.abs(totalProgram - alokasi) > 0.5) {
    peringatan.push(`Total program ${totalProgram.toLocaleString('id-ID')} berbeda dengan alokasi ${alokasi.toLocaleString('id-ID')}.`);
  }
  if (!jumlahBaris) throw new Error('Tidak ada baris anggaran yang terbaca dari PDF ini.');

  return { tahun, kodeSatker, namaSatker, alokasi, tanggalCetak, items: akar, jumlahBaris, totalDetail, peringatan };
}
