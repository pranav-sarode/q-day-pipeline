import { useEffect, useRef, useState } from 'react';
import { CountUp, ICONS, PhotonField, type Toast, Toasts, TryThis } from './ui/Chrome';
import { type PumpStatus, RelayLab, ScadaConsole, type Requested, useKeys, useRuns } from './ui/Console';
import { BB84Lab, B92Lab, E91Lab, QrngLab, StudyLab } from './ui/Labs';
import { DriftLab } from './ui/DriftLab';
import { type NetState, TwinMap } from './ui/Map';
import { Method } from './ui/Method';
import { Twin3D } from './ui/Twin3D';
import { TrenchScene } from './three/TrenchScene';
import { SimBadge } from './ui/kit';
import { NistBadge, QiskitPanel } from './ui/Qiskit';
import { Journey } from './ui/Journey';
import { PlayLab } from './ui/Games';
import { MissionsPage } from './ui/Missions';
import { type Identity, QpufLab } from './ui/Qpuf';

const PAGES = [
  { id: 'home', label: 'Overview', blurb: 'The problem, the four layers, and where to start.' },
  { id: 'journey', label: 'Journey', blurb: 'Break the pipeline on Q-Day, then defend it: six steps, about two minutes.' },
  { id: 'twin', label: 'Twin', blurb: 'The whole line in 3D and 2D: tap a span, hack a node, watch the keys.' },
  { id: 'trench', label: 'Trench', blurb: 'A cutaway of the buried line: pipe, heat tube, the fibre that carries the keys.' },
  { id: 'console', label: 'Console', blurb: 'Send sealed commands to the line; tamper with, replay and forge them.' },
  { id: 'lab-bb84', label: 'BB84', blurb: 'Photon by photon: bases, sifting, errors and the key.' },
  { id: 'play', label: 'Play', blurb: 'Six games: measure a photon, be Bob, spot the spy, abort or accept, be Eve, beat the QRNG.' },
  { id: 'missions', label: 'Missions', blurb: 'Place the trusted nodes, be Alice, Bell’s game, noise or Eve, and the protect-the-pipeline campaign.' },
  { id: 'lab-eve', label: 'Eve & QBER', blurb: 'Noise against eavesdropping, 100 seeded runs per point.' },
  { id: 'lab-drift', label: 'Desert drift', blurb: 'Real Barmer temperatures drive polarisation drift.' },
  { id: 'lab-b92', label: 'B92', blurb: 'Two states on the branch line and conclusive clicks.' },
  { id: 'lab-e91', label: 'E91', blurb: 'Entangled pairs and Bell’s test on the unmanned span.' },
  { id: 'lab-qrng', label: 'QRNG', blurb: 'A Qiskit CCNOT circuit, NIST checks, health tests, extractors.' },
  { id: 'lab-relay', label: 'Relay', blurb: 'Trusted nodes relay keys hop by hop, and what a hacked node sees.' },
  { id: 'qpuf', label: 'QPUF', blurb: 'Is this really the Viramgam controller? A quantum fingerprint check on Qiskit Aer.' },
  { id: 'method', label: 'Method', blurb: 'Qiskit cross-check, reference checks, assumptions and sources.' },
] as const;
type PageId = (typeof PAGES)[number]['id'];

const ALIAS: Record<string, PageId> = { '': 'home', top: 'home', twin3d: 'twin', pipe: 'twin' };
function pageOf(hash: string): PageId {
  const id = hash.replace(/^#\/?/, '');
  const p = ALIAS[id] ?? id;
  return (PAGES.some((x) => x.id === p) ? p : 'home') as PageId;
}

export default function App() {
  const [net, setNet] = useState<NetState>({ seed: 42, noise: 0.02, eveHop: null, hacked: null, biased: false, perBasis: true });
  const [epoch, setEpoch] = useState(1);
  const [mode, setMode] = useState<Requested>('hybrid');
  const [pump, setPump] = useState<PumpStatus>('OK');
  const [impostor, setImpostor] = useState(false);
  const [identity, setIdentity] = useState<Identity>('unverified');
  const [page, setPage] = useState<PageId>(() => pageOf(window.location.hash));
  const { runs, branch } = useRuns(net, epoch);
  const keys = useKeys(net, epoch, mode, runs);

  useEffect(() => {
    const on = () => {
      setPage(pageOf(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    document.querySelector(`[data-tab="${page}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [page]);

  const index = PAGES.findIndex((p) => p.id === page);
  const show = (id: PageId) => (page === id ? 'page-enter' : 'hidden');

  // Keyboard: left and right arrows move between pages.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable) return;
      const i = PAGES.findIndex((p) => p.id === pageOf(window.location.hash));
      if (e.key === 'ArrowRight' && i < PAGES.length - 1) window.location.hash = PAGES[i + 1].id;
      if (e.key === 'ArrowLeft' && i > 0) window.location.hash = PAGES[i - 1].id;
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // Toasts for the moments that matter, wherever you are on the site.
  const [toasts, setToasts] = useState<Toast[]>([]);
  const tid = useRef(0);
  const toast = (t: Omit<Toast, 'id'>) => {
    const id = ++tid.current;
    setToasts((x) => [...x.slice(-2), { ...t, id }]);
    window.setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 5200);
  };
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return;
    if (pump !== 'OK') toast({ tone: pump === 'FAULT' ? 'red' : 'amber', text: `N4 Viramgam pump ${pump} (real test-rig data, replayed).`, href: '#console' });
  }, [pump]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (identity === 'rejected') toast({ tone: 'red', text: 'Impostor at N4: QPUF fingerprint mismatch. Commands to N4 are blocked.', href: '#twin' });
    if (identity === 'verified') toast({ tone: 'green', text: 'N4 controller verified by its QPUF fingerprint.' });
  }, [identity]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (first.current) return;
    const r = runs.find((x) => x.hop.id === net.eveHop);
    if (net.eveHop && r) toast({ tone: 'red', text: `Eve on span ${net.eveHop}: ${r.hop.protocol === 'E91' ? 'Bell test fails' : `QBER ${(r.qber * 100).toFixed(1)}%`}${r.abort ? ', the span aborts and keys fall back to ML-KEM' : ''}.`, href: '#twin' });
  }, [net.eveHop]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    first.current = false;
  }, []);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-50 border-b border-line bg-ink/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2 sm:px-6">
          <a href="#home" className="shrink-0 font-display text-2xl leading-none tracking-tight">
            Q-Day <em className="text-amber">Pipeline</em>
          </a>
          <nav className="flex min-w-0 gap-1 overflow-x-auto py-1" aria-label="Pages">
            {PAGES.map((p) => (
              <a
                key={p.id}
                data-tab={p.id}
                href={`#${p.id}`}
                title={p.label}
                aria-current={page === p.id ? 'page' : undefined}
                className={`hud relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 transition-all duration-300 ${page === p.id ? 'bg-quantum/15 text-text ring-1 ring-quantum/50 shadow-[0_0_20px_-6px_rgb(139_124_255/0.9)]' : 'text-text-3 hover:bg-elevated/60 hover:text-text'}`}
              >
                {(() => {
                  const I = ICONS[p.id];
                  return I ? <I size={14} strokeWidth={2} aria-hidden="true" /> : null;
                })()}
                <span className={page === p.id ? '' : 'sr-only'}>{p.label}</span>
              </a>
            ))}
          </nav>
          {pump !== 'OK' && (
            <a href="#twin" className={`hud ml-auto hidden shrink-0 rounded-full px-3 py-1.5 text-ink sm:block ${pump === 'FAULT' ? 'bg-break' : 'bg-amber'}`}>
              N4 pump {pump}
            </a>
          )}
        </div>
        <div className="h-0.5 bg-line/60">
          <div className="h-full bg-quantum transition-[width] duration-500" style={{ width: `${(index / (PAGES.length - 1)) * 100}%` }} />
        </div>
      </header>

      <main id="top" className="relative mx-auto max-w-7xl px-4 pb-24 sm:px-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] grid-bg [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden="true" />

        <div className={show('home')}>
          <section className="relative isolate pt-14 pb-8">
            <PhotonField />
            <div className="flex flex-wrap items-center gap-3">
              <SimBadge />
              <span className="hud text-text-3">Quantum Learn-a-thon 2026 · final round · Team Q-Day</span>
            </div>
            <h1 className="mt-5 max-w-5xl font-display text-5xl leading-[1.02] tracking-tight sm:text-7xl">
              700 km of heated crude. <em className="text-gradient">One forged command</em> could stop it.
            </h1>
            <p className="mt-6 max-w-3xl text-lg leading-relaxed text-text-2">
              India&apos;s Mangala pipeline carries crude so waxy that it sets solid when it cools, so the whole line is heated. Its heating, pumps and valves obey
              commands sent over fibre laid beside the pipe. On Q-Day a quantum computer breaks the RSA and elliptic-curve cryptography that authenticates those
              commands. Q-Day Pipeline is a digital twin that designs, attacks and stress-tests a quantum-safe control network for the line, before anyone touches the
              real one.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a href="#journey" className="rounded-full border border-amber/60 bg-amber/15 px-5 py-3 font-display text-xl tracking-tight text-text transition-colors hover:bg-amber/25">
                Start the journey: break it, then defend it →
              </a>
              <a href="#twin" className="hud rounded-full border border-line px-4 py-2.5 text-text-2 hover:text-text">
                Or open the twin
              </a>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {(
                [
                  [591, '', 'km of line in the twin'],
                  [8, '', 'nodes, 8 spans'],
                  [3, '', 'QKD protocols'],
                  [28, '', 'engine tests passing'],
                  [1.05, 'M', 'Qiskit QRNG bits'],
                  [2.83, '', 'CHSH S on clean pairs'],
                ] as [number, string, string][]
              ).map(([n, suf, label]) => (
                <div key={label} className="rounded-xl border border-line bg-ink/60 p-3 backdrop-blur">
                  <p className="font-display text-3xl tracking-tight text-text">
                    <CountUp to={n} decimals={n % 1 ? 2 : 0} suffix={suf} />
                  </p>
                  <p className="mt-0.5 text-xs text-text-3">{label}</p>
                </div>
              ))}
            </div>
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ['Quantum layer', 'BB84 on the backbone, E91 on the unmanned desert span, B92 on a branch line, a QRNG behind every basis choice.'],
                ['Key layer', 'Trusted nodes relay keys hop by hop; each final key mixes QKD with ML-KEM-768, and falls back to ML-KEM if a span alarms. A QPUF check proves the pump station is the real hardware.'],
                ['Control layer', 'Heating, pump and valve commands sealed with AES-256-GCM; tampered, replayed and forged commands are rejected.'],
                ['The twin', 'Tap a span, hack a node, bias a QRNG: watch QBER, Bell’s test and the key pools react. Every run is seeded and exportable.'],
              ].map(([t, d]) => (
                <div key={t} className="rounded-xl border border-line bg-surface/70 p-4">
                  <p className="hud text-cyan">{t}</p>
                  <p className="mt-2 text-sm leading-relaxed text-text-2">{d}</p>
                </div>
              ))}
            </div>
            <p className="mt-6 text-xs text-text-3">
              Illustrative scenario built from public facts; no claim of operator involvement. Every quantum and network number on this site is a seeded simulation in
              your browser, not a hardware result. Two inputs are real data: the Barmer temperatures in Desert drift (weather) and the Viramgam hydraulic readings in the Console (a test rig, UCI dataset, Helwig et al. 2015, replayed). Pranav Sarode, Abhi Abothula, Priyanka · 15 December
              2026.
            </p>
          </section>
          <section aria-label="Explore" className="pb-6">
            <p className="hud text-amber">Explore the twin</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {PAGES.slice(1).map((p, k) => (
                <a
                  key={p.id}
                  href={`#${p.id}`}
                  className="group rounded-xl border border-line bg-surface/70 p-4 transition-all hover:-translate-y-0.5 hover:border-quantum/60 hover:bg-elevated/70"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2.5 font-display text-2xl tracking-tight">
                      {(() => {
                        const I = ICONS[p.id];
                        return I ? (
                          <span className="grid h-9 w-9 place-items-center rounded-lg border border-quantum/40 bg-quantum/10 text-quantum transition-colors group-hover:bg-quantum/25">
                            <I size={17} aria-hidden="true" />
                          </span>
                        ) : null;
                      })()}
                      {p.label}
                    </span>
                    <span className="hud text-text-3">{String(k + 1).padStart(2, '0')}</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-text-2">{p.blurb}</p>
                  <p className="hud mt-3 text-quantum opacity-70 transition-opacity group-hover:opacity-100">Open →</p>
                </a>
              ))}
            </div>
          </section>
        </div>

        <div className="pt-8">
          <div className={show('journey')}>
            <Journey pump={pump} />
          </div>
          <div className={show('twin')}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
              <Twin3D net={net} runs={runs} branch={branch} pump={pump} />
              <TwinMap net={net} setNet={setNet} runs={runs} branch={branch} pump={pump} impostor={impostor} identity={identity} onSwap={(v) => { setImpostor(v); setIdentity('unverified'); }} />
            </div>
          </div>
          <div className={show('trench')}>
            <TrenchScene />
          </div>
          <div className={show('console')}>
            <ScadaConsole keys={keys} mode={mode} setMode={setMode} epoch={epoch} setEpoch={setEpoch} net={net} onPumpStatus={setPump} impostor={impostor} identity={identity} />
          </div>
          <div className={show('lab-bb84')}>
            <BB84Lab />
          </div>
          <div className={show('play')}>
            <PlayLab />
          </div>
          <div className={show('missions')}>
            <MissionsPage />
          </div>
          <div className={show('lab-eve')}>
            <StudyLab />
          </div>
          <div className={show('lab-drift')}>
            <DriftLab />
          </div>
          <div className={show('lab-b92')}>
            <B92Lab />
          </div>
          <div className={show('lab-e91')}>
            <E91Lab />
          </div>
          <div className={show('lab-qrng')}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
              <NistBadge />
              <QrngLab />
            </div>
          </div>
          <div className={show('lab-relay')}>
            <RelayLab keys={keys} net={net} />
          </div>
          <div className={show('qpuf')}>
            <QpufLab impostor={impostor} setImpostor={setImpostor} identity={identity} setIdentity={setIdentity} />
          </div>
          <div className={show('method')}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
              <QiskitPanel />
              <Method />
            </div>
          </div>
        </div>

        <nav aria-label="Page navigation" className="mt-10 grid gap-3 sm:grid-cols-2">
          {index > 0 ? (
            <a href={`#${PAGES[index - 1].id}`} className="rounded-xl border border-line bg-surface/70 p-4 transition-colors hover:border-quantum/60">
              <span className="hud text-text-3">← Back</span>
              <span className="mt-1 block font-display text-2xl tracking-tight">{PAGES[index - 1].label}</span>
            </a>
          ) : (
            <span />
          )}
          {index < PAGES.length - 1 && (
            <a href={`#${PAGES[index + 1].id}`} className="rounded-xl border border-quantum/40 bg-quantum/10 p-4 text-right transition-colors hover:bg-quantum/20">
              <span className="hud text-quantum">
                Next · {String(index + 1).padStart(2, '0')} / {String(PAGES.length - 1).padStart(2, '0')} →
              </span>
              <span className="mt-1 block font-display text-2xl tracking-tight">{PAGES[index + 1].label}</span>
              <span className="mt-1 block text-sm text-text-2">{PAGES[index + 1].blurb}</span>
            </a>
          )}
        </nav>
      </main>

      <Toasts items={toasts} dismiss={(id) => setToasts((x) => x.filter((y) => y.id !== id))} />
      <TryThis page={page} />
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-text-3 sm:px-6">
          <span>Q-Day Pipeline · Team Q-Day: Pranav Sarode, Abhi Abothula, Priyanka</span>
          <span>
            <a className="hover:text-text" href="https://github.com/pranav-sarode/q-day-pipeline" target="_blank" rel="noreferrer">
              Code on GitHub
            </a>{' '}
            · ← → to move between pages · Simulation only · illustrative scenario · 15 December 2026
          </span>
        </div>
      </footer>
    </div>
  );
}