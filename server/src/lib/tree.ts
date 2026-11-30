/**
 * Pengolahan pohon anggaran: menyimpan hasil impor, menghitung ulang jumlah,
 * dan membandingkan dua versi (semula vs menjadi).
 */
import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { LEVEL_ORDER, type Level, type ParsedItem } from '../pdf/parsePok.js';

export interface ItemRow {
  id: number;
  version_id: number;
  parent_id: number | null;
  urutan: number;
  level: Level;
  kode: string;
  uraian: string;
  volume: number | null;
  satuan: string;
  harga: number | null;
  jumlah: number;
  sumber_dana: string;
  sifat: string;
  keterangan: string;
  blokir: boolean;
  item_key: string;
}

export const slug = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);

export const kunciAnak = (parentKey: string, level: Level, kode: string, uraian: string) =>
  level === 'detail' ? `${parentKey}|${slug(uraian)}` : `${parentKey ? parentKey + '/' : ''}${level}:${kode.toUpperCase()}`;

export const kunciAcak = (parentKey: string) => `${parentKey}|baru-${crypto.randomBytes(5).toString('hex')}`;

export const levelAnak = (level: Level | null): Level | null => {
  if (level === null) return 'program';
  const i = LEVEL_ORDER.indexOf(level);
  return i >= 0 && i < LEVEL_ORDER.length - 1 ? LEVEL_ORDER[i + 1] : null;
};

const kataKata = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1));
const kemiripan = (a: string, b: string) => {
  const A = kataKata(a), B = kataKata(b);
  if (!A.size || !B.size) return 0;
  let sama = 0; for (const w of A) if (B.has(w)) sama++;
  return sama / (A.size + B.size - sama);
};

/**
 * Simpan pohon hasil impor PDF ke database.
 * Jika ada versi dasar, kunci (item_key) dicocokkan agar data realisasi tetap terhubung
 * meskipun uraian detail sedikit berubah.
 */
export async function simpanPohonImpor(c: PoolClient, versionId: number, akar: ParsedItem[], dasar: ItemRow[] = []) {
  const kunciDasar = new Set(dasar.map((d) => d.item_key));
  const detailDasarPerInduk = new Map<string, ItemRow[]>();
  for (const d of dasar) {
    if (d.level !== 'detail') continue;
    const induk = d.item_key.split('|')[0];
    if (!detailDasarPerInduk.has(induk)) detailDasarPerInduk.set(induk, []);
    detailDasarPerInduk.get(induk)!.push(d);
  }
  const terpakai = new Set<string>();
  const rows: { tmp: number; parentTmp: number | null; urutan: number; it: ParsedItem; key: string }[] = [];
  let tmp = 0;

  const jalan = (items: ParsedItem[], parentKey: string, parentTmp: number | null) => {
    const hitungKembar = new Map<string, number>();
    // Langkah 1: kunci persis
    const kunci = items.map((it) => {
      let k = kunciAnak(parentKey, it.level, it.kode, it.uraian);
      const n = (hitungKembar.get(k) || 0) + 1; hitungKembar.set(k, n);
      if (n > 1) k = `${k}#${n}`;
      return k;
    });
    // Langkah 2: detail yang tidak ditemukan → cari yang paling mirip di akun yang sama
    items.forEach((it, i) => {
      if (it.level !== 'detail') return;
      if (kunciDasar.has(kunci[i]) && !terpakai.has(kunci[i])) { terpakai.add(kunci[i]); return; }
      const calon = (detailDasarPerInduk.get(parentKey) || []).filter((d) => !terpakai.has(d.item_key) && !kunci.includes(d.item_key));
      let best: ItemRow | null = null; let bestS = 0.5;
      for (const d of calon) { const s = kemiripan(d.uraian, it.uraian) + (d.harga === it.harga ? 0.1 : 0); if (s > bestS) { bestS = s; best = d; } }
      if (best) { kunci[i] = best.item_key; terpakai.add(best.item_key); }
    });
    items.forEach((it, i) => {
      const id = ++tmp;
      rows.push({ tmp: id, parentTmp, urutan: i, it, key: kunci[i] });
      jalan(it.children, kunci[i], id);
    });
  };
  jalan(akar, '', null);

  const idAsli = new Map<number, number>();
  // Sisipkan berurutan (induk selalu lebih dulu); dikelompokkan per 200 baris agar cepat
  const BATCH = 200;
  for (let i = 0; i < rows.length; i += BATCH) {
    const potong = rows.slice(i, i + BATCH);
    // Baris dalam satu batch mungkin saling bergantung (induk-anak) → sisipkan per kedalaman
    const sisa = [...potong];
    while (sisa.length) {
      const siap = sisa.filter((r) => r.parentTmp === null || idAsli.has(r.parentTmp));
      const vals: unknown[] = [];
      const ph = siap.map((r, j) => {
        const b = j * 15;
        vals.push(versionId, r.parentTmp === null ? null : idAsli.get(r.parentTmp), r.urutan, r.it.level, r.it.kode, r.it.uraian,
          r.it.volume, r.it.satuan, r.it.harga, r.it.jumlah, r.it.sumberDana, r.it.sifat, r.it.keterangan, r.it.blokir, r.key);
        return `(${Array.from({ length: 15 }, (_, k) => `$${b + k + 1}`).join(',')})`;
      });
      const res = await c.query(
        `INSERT INTO items (version_id,parent_id,urutan,level,kode,uraian,volume,satuan,harga,jumlah,sumber_dana,sifat,keterangan,blokir,item_key)
         VALUES ${ph.join(',')} RETURNING id`, vals);
      siap.forEach((r, j) => idAsli.set(r.tmp, res.rows[j].id));
      for (const r of siap) sisa.splice(sisa.indexOf(r), 1);
    }
  }
  return rows.length;
}

/** Salin seluruh isi satu versi ke versi lain (untuk membuat revisi manual). */
export async function salinVersi(c: PoolClient, dariId: number, keId: number) {
  const src = (await c.query<ItemRow>('SELECT * FROM items WHERE version_id = $1 ORDER BY id', [dariId])).rows;
  const peta = new Map<number, number>();
  for (const r of src) {
    const res = await c.query(
      `INSERT INTO items (version_id,parent_id,urutan,level,kode,uraian,volume,satuan,harga,jumlah,sumber_dana,sifat,keterangan,blokir,item_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [keId, r.parent_id === null ? null : peta.get(r.parent_id), r.urutan, r.level, r.kode, r.uraian, r.volume, r.satuan, r.harga,
        r.jumlah, r.sumber_dana, r.sifat, r.keterangan, r.blokir, r.item_key]);
    peta.set(r.id, res.rows[0].id);
  }
}

/** Hitung ulang jumlah semua induk dari jumlah detail di bawahnya. */
export async function hitungUlang(c: PoolClient, versionId: number) {
  const rows = (await c.query<ItemRow>('SELECT id, parent_id, level, jumlah FROM items WHERE version_id = $1', [versionId])).rows;
  const anak = new Map<number, ItemRow[]>();
  for (const r of rows) if (r.parent_id !== null) { if (!anak.has(r.parent_id)) anak.set(r.parent_id, []); anak.get(r.parent_id)!.push(r); }
  const berubah: [number, number][] = [];
  const total = (r: ItemRow): number => {
    if (r.level === 'detail') return Number(r.jumlah) || 0;
    const ch = anak.get(r.id) || [];
    const s = ch.reduce((p, x) => p + total(x), 0);
    if (Math.abs(s - Number(r.jumlah)) > 0.001) berubah.push([r.id, s]);
    return s;
  };
  rows.filter((r) => r.parent_id === null).forEach(total);
  for (let i = 0; i < berubah.length; i += 500) {
    const pot = berubah.slice(i, i + 500);
    await c.query(`UPDATE items i SET jumlah = v.j FROM (SELECT unnest($1::bigint[]) id, unnest($2::numeric[]) j) v WHERE i.id = v.id`,
      [pot.map((x) => x[0]), pot.map((x) => x[1])]);
  }
}

/** Urutkan baris datar sesuai urutan pohon (induk lalu anak-anaknya) + kedalaman. */
export function urutPohon<T extends { id: number; parent_id: number | null; urutan: number }>(rows: T[]) {
  const anak = new Map<number | null, T[]>();
  for (const r of rows) { const k = r.parent_id; if (!anak.has(k)) anak.set(k, []); anak.get(k)!.push(r); }
  for (const v of anak.values()) v.sort((a, b) => a.urutan - b.urutan || a.id - b.id);
  const out: (T & { depth: number })[] = [];
  const jalan = (pid: number | null, d: number) => { for (const r of anak.get(pid) || []) { out.push({ ...r, depth: d }); jalan(r.id, d + 1); } };
  jalan(null, 0);
  return out;
}

export type StatusBanding = 'tetap' | 'ubah' | 'baru' | 'hapus';

export interface BarisBanding {
  key: string;
  id: number | null; // id di versi "menjadi" (null jika dihapus)
  depth: number;
  level: Level;
  kode: string;
  uraian: string;
  status: StatusBanding;
  semula: { volume: number | null; satuan: string; harga: number | null; jumlah: number; uraian: string } | null;
  menjadi: { volume: number | null; satuan: string; harga: number | null; jumlah: number; blokir: boolean } | null;
  selisih: number;
}

/** Bandingkan versi dasar (semula) dengan versi baru (menjadi). */
export function bandingkan(semula: ItemRow[], menjadi: ItemRow[]): BarisBanding[] {
  const petaSemula = new Map(semula.map((r) => [r.item_key, r]));
  const kunciMenjadi = new Set(menjadi.map((r) => r.item_key));
  const kelompok = (rows: ItemRow[]) => {
    const m = new Map<number | null, ItemRow[]>();
    for (const r of rows) { if (!m.has(r.parent_id)) m.set(r.parent_id, []); m.get(r.parent_id)!.push(r); }
    for (const v of m.values()) v.sort((a, b) => a.urutan - b.urutan || a.id - b.id);
    return m;
  };
  const anakSemula = kelompok(semula);
  const anakMenjadi = kelompok(menjadi);
  const out: BarisBanding[] = [];

  const tulisHapus = (r: ItemRow, depth: number) => {
    out.push({
      key: r.item_key, id: null, depth, level: r.level, kode: r.kode, uraian: r.uraian, status: 'hapus',
      semula: { volume: r.volume, satuan: r.satuan, harga: r.harga, jumlah: Number(r.jumlah), uraian: r.uraian },
      menjadi: null, selisih: -Number(r.jumlah),
    });
    for (const a of anakSemula.get(r.id) || []) tulisHapus(a, depth + 1);
  };
  const tulis = (r: ItemRow, depth: number) => {
    const s = petaSemula.get(r.item_key) || null;
    let status: StatusBanding = 'tetap';
    if (!s) status = 'baru';
    else if (Number(s.jumlah) !== Number(r.jumlah) || s.volume !== r.volume || s.harga !== r.harga || s.satuan !== r.satuan ||
      s.uraian !== r.uraian || s.blokir !== r.blokir) status = 'ubah';
    out.push({
      key: r.item_key, id: r.id, depth, level: r.level, kode: r.kode, uraian: r.uraian, status,
      semula: s ? { volume: s.volume, satuan: s.satuan, harga: s.harga, jumlah: Number(s.jumlah), uraian: s.uraian } : null,
      menjadi: { volume: r.volume, satuan: r.satuan, harga: r.harga, jumlah: Number(r.jumlah), blokir: r.blokir },
      selisih: Number(r.jumlah) - (s ? Number(s.jumlah) : 0),
    });
    for (const a of anakMenjadi.get(r.id) || []) tulis(a, depth + 1);
    if (s) for (const a of anakSemula.get(s.id) || []) if (!kunciMenjadi.has(a.item_key)) tulisHapus(a, depth + 1);
  };
  for (const r of anakMenjadi.get(null) || []) tulis(r, 0);
  for (const r of anakSemula.get(null) || []) if (!kunciMenjadi.has(r.item_key)) tulisHapus(r, 0);
  return out;
}
