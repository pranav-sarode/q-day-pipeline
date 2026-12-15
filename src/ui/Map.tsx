import { BRANCH, HOPS, NODES, type HopRun, formatRate, linkModel } from '../engine/network';
import { Btn, Select, Slider, SimBadge, Toggle, pct, qberStroke } from './kit';

export interface NetState {
  seed: number;
  noise: number;
  eveHop: string | null;
  hacked: string | null;
  biased: boolean;
  perBasis: boolean;
}

const X0 = 70, X1 = 930;
const xOf = (km: number) => X0 + (km / 591) * (X1 - X0);

export function TwinMap({ net, setNet, runs, branch, pump = 'OK', impostor = false, identity = 'unverified', onSwap }: { net: NetState; setNet: (n: NetState) => void; runs: HopRun[]; branch: HopRun; pump?: 'OK' | 'WARNING' | 'FAULT'; impostor?: boolean; identity?: 'unverified' | 'verified' | 'rejected'; onSwap?: (v: boolean) => void }) {
  const pool = (id: string) => {
    const touching = runs.filter((r) => r.hop.from === id || r.hop.to === id);
    if (!touching.length) return 0;
    return Math.min(...touching.map((r) => (r.key ? Math.min(1, r.finalLength / 900) : 0)));
  };
  const labFor = (protocol: string) => (protocol === 'E91' ? '#lab-e91' : protocol === 'B92' ? '#lab-b92' : '#lab-bb84');
  const vir = NODES.find((n) => n.id === 'N4')!;
  return (
    <section id="twin" className="scroll-mt-24 rounded-2xl border border-line bg-surface/80 p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="hud text-amber">The twin · Barmer to Salaya · distances approximate</p>
          <h2 className="mt-2 font-display text-3xl tracking-tight sm:text-4xl">Every span makes its own key. Tap one and watch.</h2>
        </div>
        <SimBadge />
      </div>
      <div className="mt-4 overflow-x-auto">
        <svg viewBox="0 0 1000 300" className="min-w-[760px]" role="img" aria-label="The pipeline from Barmer to Salaya: eight nodes, seven fibre hops coloured by QBER, and a branch line at Viramgam">
          <defs>
            <linearGradient id="pipe" x1="0" x2="1">
              <stop offset="0" stopColor="#F5C26B" />
              <stop offset="1" stopColor="#FF9F6B" />
            </linearGradient>
          </defs>
          <text x={X0} y={28} fontSize="12" fill="#7C84A8" fontFamily="JetBrains Mono">Thar desert</text>
          <text x={X1} y={28} fontSize="12" fill="#7C84A8" textAnchor="end" fontFamily="JetBrains Mono">Gujarat coast</text>
          <line x1={X0} x2={X1} y1={176} y2={176} stroke="url(#pipe)" strokeWidth="10" strokeLinecap="round" opacity="0.85" />
          <text x={xOf(140)} y={204} fontSize="11" fill="#F5C26B" textAnchor="middle" fontFamily="JetBrains Mono">
            heated crude line, about 590 km shown
          </text>
          {runs.map((r) => {
            const a = xOf(NODES.find((n) => n.id === r.hop.from)!.km);
            const b = xOf(NODES.find((n) => n.id === r.hop.to)!.km);
            const tapped = net.eveHop === r.hop.id;
            const colour = r.abort ? '#FF6B6B' : qberStroke(r.qber);
            return (
              <g key={r.hop.id} className="cursor-pointer" onClick={() => document.querySelector(labFor(r.hop.protocol))?.scrollIntoView({ behavior: 'smooth' })}>
                <line x1={a + 12} x2={b - 12} y1={140} y2={140} stroke={colour} strokeWidth="3" className="flow" />
                <text x={(a + b) / 2} y={124} fontSize="12" fill={colour} textAnchor="middle" fontFamily="JetBrains Mono">
                  {r.hop.protocol} · {r.hop.km} km
                </text>
                <text x={(a + b) / 2} y={160} fontSize="11" fill="#A7AECB" textAnchor="middle" fontFamily="JetBrains Mono">
                  {r.hop.protocol === 'E91' ? `S ${r.S?.toFixed(2)}` : `QBER ${pct(r.qber, 1)}`}
                </text>
                {r.hop.protocol === 'E91' && <rect x={(a + b) / 2 - 6} y={134} width="12" height="12" fill="#8B7CFF" rx="2" />}
                {tapped && (
                  <g>
                    <circle cx={(a + b) / 2} cy={96} r="13" fill="#FF6B6B" />
                    <text x={(a + b) / 2} y={100} fontSize="10" fill="#07080D" textAnchor="middle" fontWeight="700">EVE</text>
                  </g>
                )}
                {r.abort && (
                  <text x={(a + b) / 2} y={74} fontSize="10" fill="#FF6B6B" textAnchor="middle" fontFamily="JetBrains Mono">
                    ABORT → ML-KEM fallback
                  </text>
                )}
              </g>
            );
          })}
          {/* branch line */}
          <line x1={xOf(vir.km)} x2={xOf(vir.km) + 40} y1={176} y2={252} stroke="#F5C26B" strokeWidth="6" strokeLinecap="round" opacity="0.7" />
          <line x1={xOf(vir.km) + 14} x2={xOf(vir.km) + 54} y1={176} y2={252} stroke={branch.abort ? '#FF6B6B' : qberStroke(branch.qber, 0.05)} strokeWidth="2.5" className="flow" />
          <text x={xOf(vir.km) + 62} y={258} fontSize="11" fill="#A7AECB" fontFamily="JetBrains Mono">
            branch spur · B92 · {BRANCH.km} km · QBER {pct(branch.qber, 1)}
          </text>
          {NODES.map((n) => {
            const x = xOf(n.km);
            const hacked = net.hacked === n.id;
            const fill = n.kind === 'control' ? '#8B7CFF' : n.kind === 'pump' ? '#5EE7F2' : n.kind === 'terminal' ? '#F5C26B' : '#A7AECB';
            const p = pool(n.id);
            return (
              <g key={n.id}>
                <rect x={x - 4} y={186 - 4 - 34} width="8" height="34" rx="2" fill="#151A2E" stroke="#232A45" />
                <rect x={x - 4} y={186 - 4 - 34 * p} width="8" height={34 * p} rx="2" fill="#5EE3A1" opacity="0.9" />
                {n.id === 'N4' && pump !== 'OK' && (
                  <g>
                    <circle cx={x} cy={176} r="17" fill="none" stroke={pump === 'FAULT' ? '#FF6B6B' : '#F5C26B'} strokeWidth="2" opacity="0.8">
                      <animate attributeName="r" values="13;20;13" dur="1.4s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.9;0.2;0.9" dur="1.4s" repeatCount="indefinite" />
                    </circle>
                    <rect x={x - 44} y={124} width="88" height="16" rx="4" fill={pump === 'FAULT' ? '#FF6B6B' : '#F5C26B'} />
                    <text x={x} y={136} fontSize="10" fill="#07080D" textAnchor="middle" fontWeight="700" fontFamily="JetBrains Mono">
                      PUMP {pump}
                    </text>
                  </g>
                )}
                <circle cx={x} cy={176} r="11" fill={n.id === 'N4' && pump !== 'OK' ? (pump === 'FAULT' ? '#3A1218' : '#3A2C10') : '#07080D'} stroke={hacked ? '#FF6B6B' : n.id === 'N4' && pump !== 'OK' ? (pump === 'FAULT' ? '#FF6B6B' : '#F5C26B') : fill} strokeWidth={hacked || (n.id === 'N4' && pump !== 'OK') ? 4 : 3} />
                <text x={x} y={180} fontSize="9" fill={fill} textAnchor="middle" fontFamily="JetBrains Mono">
                  {n.id}
                </text>
                <text x={x} y={226} fontSize="11" fill="#EDEFF7" textAnchor="middle">
                  {n.short}
                </text>
                <text x={x} y={240} fontSize="10" fill="#7C84A8" textAnchor="middle" fontFamily="JetBrains Mono">
                  {n.km} km
                </text>
                {hacked && (
                  <text x={x} y={110} fontSize="10" fill="#FF6B6B" textAnchor="middle" fontFamily="JetBrains Mono">
                    HACKED
                  </text>
                )}
                {n.id === 'N4' && (impostor || identity === 'verified') && (
                  <text x={x} y={pump !== 'OK' ? 118 : 136} fontSize="10" fontWeight="700" fill={identity === 'verified' ? '#5EE3A1' : '#FF6B6B'} textAnchor="middle" fontFamily="JetBrains Mono">
                    {identity === 'verified' ? 'QPUF VERIFIED ✓' : identity === 'rejected' ? 'IMPOSTOR · QPUF ✗' : 'FAKE CONTROLLER?'}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="mt-2 text-xs text-text-3">
        Green under 5% QBER, amber to 11%, red above (B92: above 5%). Green bars: each node&apos;s key pool. Click a span to open its lab.
      </p>
      <div className="mt-5 grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="hud text-text-3">Tap a span (Eve intercepts every photon there)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {HOPS.map((h) => (
              <Toggle key={h.id} on={net.eveHop === h.id} onClick={() => setNet({ ...net, eveHop: net.eveHop === h.id ? null : h.id })}>
                {h.id} {h.protocol}
              </Toggle>
            ))}
            <Toggle on={net.eveHop === BRANCH.id} onClick={() => setNet({ ...net, eveHop: net.eveHop === BRANCH.id ? null : BRANCH.id })}>
              Branch B92
            </Toggle>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Toggle on={net.biased} onClick={() => setNet({ ...net, biased: !net.biased })}>
              Biased QRNG on BB84 spans
            </Toggle>
            <Toggle on={net.perBasis} onClick={() => setNet({ ...net, perBasis: !net.perBasis })}>
              Per-basis check {net.perBasis ? 'on' : 'off'}
            </Toggle>
            <Btn tone="plain" onClick={() => setNet({ ...net, eveHop: null, hacked: null, biased: false, perBasis: true, noise: 0.02 })}>
              Reset
            </Btn>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1">
          <Slider label="Fibre noise on every span (p)" value={net.noise} min={0} max={0.2} step={0.01} onChange={(v) => setNet({ ...net, noise: v })} show={(v) => pct(v, 0)} />
          <Select
            label="Hack a trusted node"
            value={net.hacked ?? 'none'}
            options={[{ value: 'none', label: 'No node hacked' }, ...NODES.filter((n) => n.kind === 'trusted' || n.kind === 'pump').map((n) => ({ value: n.id, label: `${n.id} ${n.name}` }))]}
            onChange={(v) => setNet({ ...net, hacked: v === 'none' ? null : v })}
          />
          {onSwap && (
            <div className="flex flex-wrap items-center gap-2">
              <Btn tone={impostor ? 'plain' : 'red'} onClick={() => onSwap(!impostor)}>
                {impostor ? 'Put the genuine N4 controller back' : 'Swap in a fake controller at N4'}
              </Btn>
              <a href="#qpuf" className="hud text-quantum hover:underline">
                Verify with the QPUF →
              </a>
            </div>
          )}
        </div>
      </div>
      <div className="mt-5 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-elevated/60 text-[11px] text-text-3">
            <tr>
              {['Span', 'From → to', 'Fibre', 'Protocol', 'Model key rate', 'QBER / S', 'Errors: Eve · noise', 'Status'].map((h) => (
                <th key={h} className="px-3 py-2 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...runs, branch].map((r) => (
              <tr key={r.hop.id} className="border-t border-line/70">
                <td className="px-3 py-1.5 font-mono">{r.hop.id}</td>
                <td className="px-3 py-1.5 text-text-2">
                  {r.hop.from} → {r.hop.to === 'BR' ? 'branch' : r.hop.to}
                </td>
                <td className="px-3 py-1.5 font-mono">
                  {r.hop.km} km · {linkModel(r.hop.protocol, r.hop.km).lossDb.toFixed(0)} dB
                </td>
                <td className="px-3 py-1.5">{r.hop.protocol}</td>
                <td className="px-3 py-1.5 font-mono">{formatRate(linkModel(r.hop.protocol, r.hop.km).rate)}</td>
                <td className="px-3 py-1.5 font-mono">{r.hop.protocol === 'E91' ? `S ${r.S?.toFixed(2)} · ${pct(r.qber, 1)}` : r.qberZ !== undefined ? `${pct(r.qber, 1)} (+ ${pct(r.qberZ, 0)} / × ${pct(r.qberX ?? 0, 0)})` : pct(r.qber, 1)}</td>
                <td className="px-3 py-1.5 font-mono">
                  {r.eveErrors} · {r.noiseErrors}
                </td>
                <td className={`px-3 py-1.5 ${r.abort ? 'text-break' : 'text-pass'}`}>{r.abort ? `abort: ${r.reason}` : `key ready (${r.finalLength} secret bits)`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}