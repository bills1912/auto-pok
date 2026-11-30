/**
 * Pengaman halaman: bila satu halaman gagal ditampilkan (galat program),
 * pengguna melihat pesan dan tombol muat ulang, bukan halaman kosong.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props { children: ReactNode; kunci?: string }
interface State { galat: Error | null }

export default class Pengaman extends Component<Props, State> {
  state: State = { galat: null };
  static getDerivedStateFromError(galat: Error): State { return { galat }; }
  componentDidCatch(galat: Error, info: ErrorInfo) { console.error('[Pengaman]', galat, info.componentStack); }
  componentDidUpdate(prev: Props) { if (prev.kunci !== this.props.kunci && this.state.galat) this.setState({ galat: null }); }
  render() {
    if (!this.state.galat) return this.props.children;
    const versiBaru = /Loading chunk|dynamically imported module|Failed to fetch/i.test(this.state.galat.message);
    return (
      <div className="mx-auto mt-16 max-w-md rounded-3xl border border-garis bg-kartu p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-kuningan-muda text-2xl">⚠️</div>
        <h2 className="font-display text-xl font-semibold">{versiBaru ? 'Aplikasi baru saja diperbarui' : 'Halaman ini gagal ditampilkan'}</h2>
        <p className="mt-2 text-sm text-tinta-2">{versiBaru ? 'Muat ulang untuk memakai versi terbaru.' : 'Data Anda aman. Silakan muat ulang halaman. Bila terus terjadi, beri tahu admin.'}</p>
        <div className="mt-5 flex justify-center gap-2">
          <button onClick={() => window.location.reload()} className="h-10 rounded-xl bg-hutan px-4 text-sm font-semibold text-kertas hover:bg-hutan-2">Muat ulang</button>
          <button onClick={() => { this.setState({ galat: null }); window.location.assign('/'); }} className="h-10 rounded-xl border border-garis px-4 text-sm font-semibold hover:bg-kertas-2">Ke Beranda</button>
        </div>
      </div>
    );
  }
}
