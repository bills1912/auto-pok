// Server khusus uji tampilan (BUKAN untuk produksi): menambah rute pembaca jawaban CAPTCHA.
process.env.NODE_ENV = 'test';
const { buatApp } = await import('../src/index.js');
const { migrate } = await import('../src/migrate.js');
const { __jawabanUji } = await import('../src/lib/captcha.js');
await migrate();
const express = (await import('express')).default;
const luar = express();
luar.get('/__uji/captcha/:id', (req, res) => { res.json({ j: __jawabanUji(req.params.id) }); });
luar.use(buatApp());
luar.listen(3000, () => console.log('uji siap'));
