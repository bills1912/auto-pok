import fs from 'node:fs';
import { parsePokPdf, ParsedItem } from './parsePok.js';
const buf = new Uint8Array(fs.readFileSync(process.argv[2]));
const r = await parsePokPdf(buf);
const count: Record<string, number> = {};
const walk = (it: ParsedItem, d: number) => { count[it.level] = (count[it.level]||0)+1; if (process.argv[3]==='v' ) console.log('  '.repeat(d)+`[${it.level}] ${it.kode} ${it.uraian.slice(0,70)} | ${it.volume??''} ${it.satuan} | ${it.harga??''} | ${it.jumlah} ${it.sumberDana} ${it.sifat}${it.blokir?' BLOKIR':''}`); it.children.forEach(c=>walk(c,d+1)); };
r.items.forEach(i=>walk(i,0));
console.log({ tahun: r.tahun, kode: r.kodeSatker, nama: r.namaSatker, alokasi: r.alokasi, tgl: r.tanggalCetak, baris: r.jumlahBaris, totalDetail: r.totalDetail, count });
console.log('PERINGATAN', r.peringatan.length); r.peringatan.slice(0,40).forEach(p=>console.log(' -', p));
