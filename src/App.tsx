import { useState } from 'react';
import { RelayLab, ScadaConsole, type Requested, useKeys, useRuns } from './ui/Console';
import { BB84Lab, B92Lab, E91Lab, QrngLab, StudyLab } from './ui/Labs';
import { DriftLab } from './ui/DriftLab';
import { type NetState, TwinMap } from './ui/Map';
import { Method } from './ui/Method';
import { Twin3D } from './ui/Twin3D';
import { TrenchScene } from './three/TrenchScene';
import { SimBadge } from './ui/kit';

const NAV = [
  ['#twin3d', '3D twin'],
  ['#trench', 'Trench'],
  ['#twin', 'Twin map'],
  ['#console', 'Console'],
  ['#lab-bb84', 'BB84'],
  ['#lab-eve', 'Eve & QBER'],
  ['#lab-drift', 'Desert drift'],
  ['#lab-b92', 'B92'],
  ['#lab-e91', 'E91'],
  ['#lab-qrng', 'QRNG'],
  ['#lab-relay', 'Relay'],
  ['#method', 'Method'],
];

export default function App() {
  const [net, setNet] = useState<NetState>({ seed: 42, noise: 0.02, eveHop: null, hacked: null, biased: false, perBasis: true });
  const [epoch, setEpoch] = useState(1);
  const [mode, setMode] = useState<Requested>('hybrid');
  const { runs, branch } = useRuns(net, epoch);
  const keys = useKeys(net, epoch, mode, runs);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-50 border-b border-line bg-ink/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-2.5 sm:px-6">
          <a href="#top" className="shrink-0 font-display text-2xl leading-none tracking-tight">
            Q-Day <em className="text-amber">Pipeline</em>
          </a>
          <nav className="flex min-w-0 gap-4 overflow-x-auto" aria-label="Sections">
            {NAV.map(([href, label]) => (
              <a key={href} href={href} className="hud shrink-0 whitespace-nowrap text-text-3 transition-colors hover:text-text">
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main id="top" className="relative mx-auto max-w-7xl px-4 pb-24 sm:px-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] grid-bg [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden="true" />
        <section className="pt-14 pb-10">
          <div className="flex flex-wrap items-center gap-3">
            <SimBadge />
            <span className="hud text-text-3">Quantum Learn-a-thon 2026 · final round · Team Q-Day</span>
          </div>
          <h1 className="mt-5 max-w-5xl font-display text-5xl leading-[1.02] tracking-tight sm:text-7xl">
            700 km of heated crude. <em className="text-amber">One forged command</em> could stop it.
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-relaxed text-text-2">
            India&apos;s Mangala pipeline carries crude so waxy that it sets solid when it cools, so the whole line is heated. Its heating, pumps and valves obey
            commands sent over fibre laid beside the pipe. On Q-Day a quantum computer breaks the RSA and elliptic-curve cryptography that authenticates those
            commands. Q-Day Pipeline is a digital twin that designs, attacks and stress-tests a quantum-safe control network for the line, before anyone touches the
            real one.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Quantum layer', 'BB84 on the backbone, E91 on the unmanned desert span, B92 on a branch line, a QRNG behind every basis choice.'],
              ['Key layer', 'Trusted nodes relay keys hop by hop; each final key mixes QKD with ML-KEM-768, and falls back to ML-KEM if a span alarms.'],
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
            Illustrative scenario built from public facts; no claim of operator involvement. Every quantum and network number on this page is a seeded simulation in
            your browser, not a hardware result; the Barmer temperatures in Lab 02b are real weather data. Pranav Sarode, Abhi Abothula, Priyanka · 15 December 2026.
          </p>
        </section>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
          <Twin3D net={net} runs={runs} branch={branch} />
          <TrenchScene />
          <TwinMap net={net} setNet={setNet} runs={runs} branch={branch} />
          <ScadaConsole keys={keys} mode={mode} setMode={setMode} epoch={epoch} setEpoch={setEpoch} net={net} />
          <BB84Lab />
          <StudyLab />
          <DriftLab />
          <B92Lab />
          <E91Lab />
          <QrngLab />
          <RelayLab keys={keys} net={net} />
          <Method />
        </div>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-text-3 sm:px-6">
          <span>Q-Day Pipeline · Team Q-Day: Pranav Sarode, Abhi Abothula, Priyanka</span>
          <span>Simulation only · illustrative scenario · 15 December 2026</span>
        </div>
      </footer>
    </div>
  );
}