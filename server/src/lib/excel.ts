import ExcelJS from 'exceljs';
import type { BarisBanding } from './tree.js';

const LABEL: Record<string, string> = {
  program: 'Program', kegiatan: 'Kegiatan', kro: 'KRO', ro: 'RO', komponen: 'Komponen', subkomponen: 'Sub Komponen', akun: 'Akun', detail: 'Detail',
};
const WARNA_LEVEL: Record<string, string> = {
  program: 'FFE8E1D3', kegiatan: 'FFEFE9DD', kro: 'FFF4EFE6', ro: 'FFF7F4EE', komponen: 'FFFAF8F4', subkomponen: 'FFFFFFFF', akun: 'FFFFFFFF', detail: 'FFFFFFFF',
};
const WARNA_STATUS: Record<string, string> = { baru: 'FFD9F2E6', ubah: 'FFFFF1D6', hapus: 'FFFBE0E0' };

/** Excel berisi POK satu versi, lengkap dengan kolom semula/menjadi/selisih bila ada versi dasar. */
export async function buatExcelVersi(o: { versi: any; dasarNama: string | null; baris: BarisBanding[]; satker: any }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Auto POK';
  wb.created = new Date();
  const ws = wb.addWorksheet('POK', { views: [{ state: 'frozen', ySplit: 6, xSplit: 2 }] });
  const adaSemula = Boolean(o.dasarNama);

  ws.mergeCells('A1:L1');
  ws.getCell('A1').value = `RINCIAN KERTAS KERJA SATKER — ${o.versi.nama}${o.versi.status === 'draf' ? ' (DRAF)' : ''}`;
  ws.getCell('A1').font = { bold: true, size: 13 };
  ws.getCell('A2').value = String(`Satker: ${o.satker?.kode ?? ''} ${o.satker?.nama ?? ''}`);
  ws.getCell('A3').value = adaSemula ? `Semula: ${o.dasarNama}   →   Menjadi: ${o.versi.nama}` : `Versi: ${o.versi.nama}`;
  ws.getCell('A4').value = `Diunduh: ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}`;

  const kolom = adaSemula
    ? ['Kode', 'Uraian', 'Vol Semula', 'Sat', 'Harga Semula', 'Jumlah Semula', 'Vol Menjadi', 'Sat', 'Harga Menjadi', 'Jumlah Menjadi', 'Selisih', 'Status']
    : ['Kode', 'Uraian', 'Volume', 'Satuan', 'Harga Satuan', 'Jumlah Biaya', 'Blokir', 'Tingkat'];
  const h = ws.getRow(6);
  kolom.forEach((k, i) => { const c = h.getCell(i + 1); c.value = k; c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F4A3A' } }; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });
  h.height = 30;
  ws.columns = adaSemula
    ? [{ width: 16 }, { width: 60 }, { width: 9 }, { width: 10 }, { width: 14 }, { width: 17 }, { width: 9 }, { width: 10 }, { width: 14 }, { width: 17 }, { width: 16 }, { width: 10 }]
    : [{ width: 16 }, { width: 64 }, { width: 10 }, { width: 12 }, { width: 15 }, { width: 18 }, { width: 8 }, { width: 13 }];

  const rp = '#,##0;[Red]-#,##0';
  // Cegah "formula injection": teks yang diawali = + - @ tidak boleh dijalankan sebagai rumus oleh Excel
  const aman = (v: unknown) => (typeof v === 'string' && /^[\s]*[=+\-@\t\r]/.test(v) ? "'" + v : v);
  let n = 7;
  for (const b of o.baris) {
    if (!adaSemula && b.status === 'hapus') continue;
    const row = ws.getRow(n++);
    const indent = '   '.repeat(b.depth);
    const vals = adaSemula
      ? [b.kode, indent + (b.level === 'detail' ? '– ' : '') + b.uraian,
        b.level === 'detail' ? b.semula?.volume ?? null : null, b.level === 'detail' ? b.semula?.satuan ?? '' : '',
        b.level === 'detail' ? b.semula?.harga ?? null : null, b.semula?.jumlah ?? null,
        b.level === 'detail' ? b.menjadi?.volume ?? null : null, b.level === 'detail' ? b.menjadi?.satuan ?? '' : '',
        b.level === 'detail' ? b.menjadi?.harga ?? null : null, b.menjadi?.jumlah ?? null, b.selisih,
        { tetap: '', ubah: 'Berubah', baru: 'Baru', hapus: 'Dihapus' }[b.status]]
      : [b.kode, indent + (b.level === 'detail' ? '– ' : '') + b.uraian,
        b.level === 'detail' ? b.menjadi?.volume ?? null : null, b.level === 'detail' ? b.menjadi?.satuan ?? '' : '',
        b.level === 'detail' ? b.menjadi?.harga ?? null : null, b.menjadi?.jumlah ?? 0, b.menjadi?.blokir ? 'Ya' : '', LABEL[b.level]];
    row.values = vals.map(aman) as any;
    const fill = WARNA_STATUS[b.status] && adaSemula ? WARNA_STATUS[b.status] : WARNA_LEVEL[b.level];
    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
      c.border = { bottom: { style: 'hair', color: { argb: 'FFDDD6C8' } } };
      if (col >= 3 && kolom[col - 1] && /Vol|Harga|Jumlah|Selisih|Volume/.test(kolom[col - 1])) c.numFmt = rp;
      if (col === 2) c.alignment = { wrapText: true, vertical: 'top' };
    });
    if (b.level !== 'detail') row.font = { bold: b.level !== 'akun' };
  }
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf as ArrayBuffer);
}
