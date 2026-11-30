import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { Eye, EyeOff, KeyRound, Loader2, RefreshCw, ShieldCheck, User as UserIcon } from 'lucide-react';
import { api, ApiError, type User } from '../lib/api';
import { useSesi } from '../lib/sesi';
import { Tombol, cx } from '../components/ui';
import { Kredit } from '../components/Kredit';

/* ------------------------------------------------------------------ */
/* Animasi: lembar kertas kerja yang terisi sendiri lalu "dicap"       */
/* ------------------------------------------------------------------ */
// Angka & kode di animasi ini ACAK (bukan data POK asli) dan berganti tiap siklus.
const POLA_BARIS = [
  { d: 0, w: 72 }, { d: 1, w: 58 }, { d: 2, w: 50 }, { d: 3, w: 44 }, { d: 4, w: 54 },
  { d: 5, w: 62 }, { d: 5, w: 48 }, { d: 1, w: 66 }, { d: 2, w: 52 }, { d: 4, w: 40 },
];
const acak = (min: number, max: number) => Math.floor(min + Math.random() * (max - min));
const ribuan = (n: number) => n.toLocaleString('id-ID');
const KODE_SAMARAN = ['XXX.XX.XX', 'XXXX', 'XXXX.XXX', 'XXX', 'XXXXXX', '—', '—', 'XXXX', 'XXXX.XXX', 'XXXXXX'];
function buatBarisAcak() {
  return POLA_BARIS.map((p, i) => ({ ...p, k: KODE_SAMARAN[i], n: ribuan(acak(1, 999) * (p.d < 2 ? 1_000_000 : 1_000)) }));
}

function AngkaBergulir({ teks, mulai }: { teks: string; mulai: number }) {
  return (
    <span className="inline-flex overflow-hidden angka">
      {teks.split('').map((c, i) => (
        <motion.span key={i} className="inline-block"
          initial={{ y: '110%', opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          transition={{ delay: mulai + i * 0.035, type: 'spring', stiffness: 260, damping: 20 }}>{c}</motion.span>
      ))}
    </span>
  );
}

function LembarKerja({ siklus }: { siklus: number }) {
  const BARIS_CONTOH = useMemo(() => buatBarisAcak(), [siklus]);
  const total = useMemo(() => ribuan(acak(1, 99) * 100_000_000 + acak(0, 999) * 1_000), [siklus]);
  const mx = useMotionValue(0); const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-1, 1], [7, -7]), { stiffness: 80, damping: 18 });
  const ry = useSpring(useTransform(mx, [-1, 1], [-9, 9]), { stiffness: 80, damping: 18 });
  useEffect(() => {
    const h = (e: PointerEvent) => { mx.set((e.clientX / window.innerWidth) * 2 - 1); my.set((e.clientY / window.innerHeight) * 2 - 1); };
    window.addEventListener('pointermove', h); return () => window.removeEventListener('pointermove', h);
  }, [mx, my]);
  const akhir = 0.4 + POLA_BARIS.length * 0.32;
  return (
    <motion.div style={{ rotateX: rx, rotateY: ry, transformPerspective: 1200 }} className="relative w-full max-w-[440px]">
      {/* lembar di belakang */}
      <div className="absolute inset-0 translate-x-4 translate-y-4 rotate-3 rounded-[22px] bg-[#e9e1cf] shadow-xl" />
      <div className="absolute inset-0 translate-x-2 translate-y-2 rotate-[1.5deg] rounded-[22px] bg-[#f1ead9] shadow-lg" />
      <div key={siklus} className="relative overflow-hidden rounded-[22px] bg-[#fbf8f0] p-6 shadow-2xl tekstur">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="text-[10px] font-bold tracking-[0.2em] text-tinta-2">RINCIAN KERTAS KERJA SATKER</div>
            <div className="font-display text-lg font-semibold text-tinta">Petunjuk Operasional Kegiatan</div>
          </div>
          <motion.div initial={{ rotate: -40, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} transition={{ delay: 0.2 }}
            className="rounded-md border border-dashed border-tinta-2/40 px-2 py-1 text-[10px] font-semibold text-tinta-2">T.A. {new Date().getFullYear() + 1}</motion.div>
        </div>
        {/* garis kolom */}
        <div className="mb-2 grid grid-cols-[78px_1fr_92px] gap-2 border-b border-tinta/15 pb-1.5 text-[9px] font-bold tracking-wider text-tinta-2">
          <span>KODE</span><span>URAIAN</span><span className="text-right">JUMLAH</span>
        </div>
        <div className="space-y-[7px]">
          {BARIS_CONTOH.map((b, i) => {
            const t = 0.4 + i * 0.32;
            return (
              <div key={i} className="grid grid-cols-[78px_1fr_92px] items-center gap-2 text-[11px]">
                <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: t }}
                  className={cx('angka font-semibold', b.d < 2 ? 'text-hutan' : 'text-tinta-2')}>{b.k}</motion.span>
                <div style={{ paddingLeft: b.d * 6 }}>
                  <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: t + 0.05, duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
                    style={{ width: `${b.w}%`, transformOrigin: 'left' }} className={cx('h-[7px] rounded-full', b.d < 2 ? 'bg-hutan/70' : 'bg-tinta/15')} />
                </div>
                <span className={cx('text-right text-[11px]', b.d < 2 ? 'font-bold text-tinta' : 'text-tinta-2')}><AngkaBergulir teks={b.n} mulai={t + 0.15} /></span>
              </div>
            );
          })}
        </div>
        {/* garis total digores pena */}
        <svg className="mt-3 h-4 w-full" viewBox="0 0 400 16" preserveAspectRatio="none">
          <motion.path d="M4 6 C 120 2, 260 10, 396 5 M8 12 C 140 9, 280 14, 392 11" fill="none" stroke="var(--color-hutan)" strokeWidth="1.6" strokeLinecap="round"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: akhir, duration: 0.8, ease: 'easeInOut' }} />
        </svg>
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-[0.18em] text-tinta-2">ALOKASI</span>
          <motion.span initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: akhir + 0.5 }}
            className="font-display text-xl font-semibold text-hutan angka">Rp {total}</motion.span>
        </div>
        {/* cap "DITETAPKAN" */}
        <motion.div className="pointer-events-none absolute bottom-[68px] left-[34%]"
          initial={{ scale: 2.6, opacity: 0, rotate: -24 }} animate={{ scale: 1, opacity: 0.92, rotate: -14 }}
          transition={{ delay: akhir + 1, type: 'spring', stiffness: 520, damping: 16 }}>
          <motion.span className="absolute inset-0 rounded-xl border-2 border-bata/40" initial={{ scale: 1, opacity: 0.8 }} animate={{ scale: 1.6, opacity: 0 }}
            transition={{ delay: akhir + 1.08, duration: 0.6 }} />
          <div className="rounded-xl border-[3px] border-bata px-3 py-1.5 font-display text-[19px] font-bold tracking-[0.12em] text-bata [mask-image:radial-gradient(circle_at_30%_40%,black_60%,rgb(0_0_0/0.65))]">
            DITETAPKAN
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}

/** Latar hijau dengan garis buku besar yang bergerak pelan (dipakai di halaman login & ganti password). */
export function LatarBuku() {
  return (<>
    <div className="absolute inset-0 opacity-[0.13]" aria-hidden>
      <motion.div className="absolute inset-[-10%]" animate={{ y: [0, 32] }} transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
        style={{ backgroundImage: 'repeating-linear-gradient(0deg, #f5f1e8 0 1px, transparent 1px 32px), repeating-linear-gradient(90deg, #f5f1e8 0 1px, transparent 1px 160px)' }} />
    </div>
    <motion.div className="absolute -top-40 -left-40 size-[520px] rounded-full bg-kuningan/25 blur-3xl" animate={{ scale: [1, 1.15, 1], x: [0, 40, 0] }} transition={{ duration: 14, repeat: Infinity }} />
    <motion.div className="absolute -right-32 -bottom-48 size-[560px] rounded-full bg-[#3c7a63]/50 blur-3xl" animate={{ scale: [1.1, 1, 1.1], y: [0, -40, 0] }} transition={{ duration: 16, repeat: Infinity }} />
  </>);
}

/* ------------------------------------------------------------------ */
declare global { interface Window { turnstile?: any } }

type Captcha = { mode: 'gambar'; id: string; svg: string } | { mode: 'turnstile'; siteKey: string };

export default function Masuk() {
  const { masuk, pesanKeluar } = useSesi();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [lihat, setLihat] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [jawaban, setJawaban] = useState('');
  const [tsToken, setTsToken] = useState('');
  const [galat, setGalat] = useState(pesanKeluar);
  const [proses, setProses] = useState(false);
  const [sukses, setSukses] = useState<{ u: User; csrf: string } | null>(null);
  const [goyang, setGoyang] = useState(0);
  const [siklus, setSiklus] = useState(0);
  const tsRef = useRef<HTMLDivElement>(null);
  const tsWidget = useRef<string | null>(null);

  useEffect(() => { const t = setInterval(() => setSiklus((s) => s + 1), 9000); return () => clearInterval(t); }, []);

  const muatCaptcha = async () => {
    setJawaban('');
    try { setCaptcha(await api<Captcha>('/auth/captcha')); } catch (e) { setGalat((e as Error).message); }
  };
  useEffect(() => { muatCaptcha(); }, []);

  // Cloudflare Turnstile (bila diaktifkan admin)
  useEffect(() => {
    if (captcha?.mode !== 'turnstile') return;
    const render = () => {
      if (!tsRef.current || !window.turnstile) return;
      if (tsWidget.current) window.turnstile.remove(tsWidget.current);
      tsWidget.current = window.turnstile.render(tsRef.current, {
        sitekey: captcha.siteKey, theme: 'light', language: 'id',
        callback: (t: string) => setTsToken(t), 'expired-callback': () => setTsToken(''),
      });
    };
    if (window.turnstile) { render(); return; }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.onload = render; document.head.appendChild(s);
  }, [captcha]);

  const kirim = async (e: React.FormEvent) => {
    e.preventDefault();
    setGalat('');
    if (!username || !password) { setGalat('Isi username dan password.'); setGoyang((g) => g + 1); return; }
    if (captcha?.mode === 'gambar' && jawaban.length < 4) { setGalat('Ketik huruf/angka pada gambar CAPTCHA.'); setGoyang((g) => g + 1); return; }
    setProses(true);
    try {
      const r = await api<{ user: User; csrf: string }>('/auth/login', {
        body: { username, password, ...(captcha?.mode === 'gambar' ? { captchaId: captcha.id, captchaJawaban: jawaban } : { turnstileToken: tsToken }) },
      });
      setSukses({ u: r.user, csrf: r.csrf });
      setTimeout(() => masuk(r.user, r.csrf), 1250);
    } catch (err) {
      setGalat((err as ApiError).message); setGoyang((g) => g + 1); setPassword('');
      muatCaptcha();
      if (tsWidget.current && window.turnstile) window.turnstile.reset(tsWidget.current);
    } finally { setProses(false); }
  };

  return (
    <div className="relative min-h-svh overflow-hidden bg-hutan">
      <LatarBuku />

      <div className="relative mx-auto grid min-h-svh max-w-6xl items-center gap-10 px-5 py-10 lg:grid-cols-[1.05fr_1fr] lg:px-10">
        <div className="hidden flex-col items-center gap-10 lg:flex">
          <LembarKerja siklus={siklus} />
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="max-w-sm text-center text-sm leading-relaxed text-kertas/75">
            Unggah PDF POK dari SAKTI, aplikasi membaca dan membandingkan setiap rinciannya untuk Anda.
          </motion.p>
        </div>

        <motion.div key={goyang} animate={goyang ? { x: [0, -12, 10, -6, 4, 0] } : {}} transition={{ duration: 0.45 }} className="mx-auto w-full max-w-[420px]">
          <motion.div initial={{ opacity: 0, y: 30, rotate: -1.5 }} animate={sukses ? { y: -30, opacity: 0, scale: 0.94, transition: { delay: 0.85, duration: 0.4 } } : { opacity: 1, y: 0, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 160, damping: 20 }}
            className="relative overflow-hidden rounded-[28px] bg-kartu p-7 shadow-[0_40px_80px_-30px_rgb(0_0_0/0.55)] sm:p-9">
            <div className="mb-7 flex items-center gap-3">
              <motion.div initial={{ rotate: -180, scale: 0 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', delay: 0.15 }}
                className="grid size-12 place-items-center rounded-2xl bg-hutan text-kertas">
                <svg viewBox="0 0 64 64" className="size-7"><path d="M18 44V20h18a8 8 0 0 1 0 16H26" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="44" cy="46" r="5" fill="#d9a441" /></svg>
              </motion.div>
              <div>
                <div className="font-display text-2xl font-semibold leading-none">Auto POK</div>
                <div className="mt-1 text-[13px] text-tinta-2">Pengelolaan POK & revisi anggaran</div>
              </div>
            </div>

            <form onSubmit={kirim} className="space-y-4" autoComplete="on">
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold">Username</span>
                <div className="flex h-12 items-center gap-2 rounded-xl border border-garis bg-white px-3.5 transition focus-within:border-hutan focus-within:ring-4 focus-within:ring-hutan/10">
                  <UserIcon className="size-4 text-tinta-2" />
                  <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={50}
                    className="h-full w-full bg-transparent text-[15px] outline-none" placeholder="contoh: operator1" autoFocus />
                </div>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold">Password</span>
                <div className="flex h-12 items-center gap-2 rounded-xl border border-garis bg-white px-3.5 transition focus-within:border-hutan focus-within:ring-4 focus-within:ring-hutan/10">
                  <KeyRound className="size-4 text-tinta-2" />
                  <input type={lihat ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={128}
                    onKeyUp={(e) => setCapsLock(e.getModifierState?.('CapsLock'))} className="h-full w-full bg-transparent text-[15px] outline-none" placeholder="••••••••••" />
                  <button type="button" onClick={() => setLihat(!lihat)} className="rounded-lg p-1 text-tinta-2 hover:text-tinta" aria-label={lihat ? 'Sembunyikan password' : 'Tampilkan password'}>
                    {lihat ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                <AnimatePresence>{capsLock && <motion.span initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-1 block text-xs font-medium text-kuningan">Caps Lock sedang menyala</motion.span>}</AnimatePresence>
              </label>

              <div>
                <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold"><ShieldCheck className="size-4 text-hutan" /> Verifikasi bukan robot</span>
                {captcha?.mode === 'turnstile' ? (
                  <div ref={tsRef} className="min-h-[65px]" />
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="relative h-14 w-[170px] shrink-0 overflow-hidden rounded-xl border border-garis bg-[#f4f1ea]">
                      <AnimatePresence mode="popLayout">
                        {captcha?.mode === 'gambar' ? (
                          <motion.img key={captcha.id} initial={{ opacity: 0, rotateX: 90 }} animate={{ opacity: 1, rotateX: 0 }} exit={{ opacity: 0, rotateX: -90 }}
                            src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(captcha.svg)} alt="Kode CAPTCHA" className="h-full w-full select-none" draggable={false} />
                        ) : <div className="grid h-full place-items-center"><Loader2 className="size-5 animate-spin text-tinta-2" /></div>}
                      </AnimatePresence>
                    </div>
                    <motion.button type="button" whileTap={{ rotate: 180 }} onClick={muatCaptcha} className="grid size-10 shrink-0 place-items-center rounded-xl border border-garis text-tinta-2 hover:text-hutan" aria-label="Ganti gambar CAPTCHA" title="Ganti gambar">
                      <RefreshCw className="size-4" />
                    </motion.button>
                    <input value={jawaban} onChange={(e) => setJawaban(e.target.value.replace(/\s/g, '').slice(0, 8))} placeholder="Ketik kode"
                      autoComplete="off" autoCapitalize="none" spellCheck={false}
                      className="h-14 w-full min-w-0 rounded-xl border border-garis bg-white px-3 text-center text-lg font-semibold tracking-[0.2em] outline-none placeholder:text-sm placeholder:font-normal placeholder:tracking-normal focus:border-hutan focus:ring-4 focus:ring-hutan/10" />
                  </div>
                )}
              </div>

              <AnimatePresence>
                {galat && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                    className="rounded-xl bg-bata-muda px-3.5 py-2.5 text-[13px] font-medium text-bata">{galat}</motion.div>
                )}
              </AnimatePresence>

              <Tombol type="submit" memuat={proses} className="h-12 w-full text-[15px]">Masuk</Tombol>
            </form>
            <p className="mt-6 text-center text-xs text-tinta-2">Lupa password? Hubungi admin satker Anda untuk mengatur ulang.</p>

            {/* cap sukses */}
            <AnimatePresence>
              {sukses && (
                <motion.div className="absolute inset-0 grid place-items-center bg-kartu/80 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <motion.div initial={{ scale: 3, rotate: -30, opacity: 0 }} animate={{ scale: 1, rotate: -10, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 15 }}
                    className="rounded-2xl border-4 border-hutan px-6 py-3 text-center text-hutan">
                    <div className="font-display text-3xl font-bold tracking-[0.15em]">SAH</div>
                    <div className="text-xs font-semibold">Selamat datang, {sukses.u.nama.split(' ')[0]}</div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
          <p className="mt-5 text-center text-[11px] text-kertas/60">Akses dibatasi untuk pegawai berwenang. Setiap aktivitas tercatat.</p>
          <Kredit gelap className="mt-4" />
        </motion.div>
      </div>
    </div>
  );
}
