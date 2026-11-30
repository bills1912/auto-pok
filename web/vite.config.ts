import { defineConfig, type Plugin } from 'vite';
import pkg from '../package.json' with { type: 'json' };
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Nomor versi = "version" di ../package.json (satu-satunya tempat mengubah versi). */
const VERSI: string = pkg.version;
/** Tulis dist/versi.json agar server bisa membaca versi yang sama (dipakai /api/master/info). */
const tulisVersi = (): Plugin => ({ name: 'tulis-versi', generateBundle() { this.emitFile({ type: 'asset', fileName: 'versi.json', source: JSON.stringify({ versi: VERSI }) }); } });

export default defineConfig({
  plugins: [react(), tailwindcss(), tulisVersi()],
  define: { __VERSI__: JSON.stringify(VERSI) },
  server: { proxy: { '/api': { target: 'http://127.0.0.1:3000', changeOrigin: false } } },
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
});
