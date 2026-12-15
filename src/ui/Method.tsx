import { QPUF } from '../engine/qpuf';
import { useState } from 'react';
import { BB84_DEFAULTS, B92_DEFAULTS, E91_DEFAULTS, runB92, runBB84, runE91, theoryBiased } from '../engine/qkd';
import { QRNG_DEFAULTS, generateBits, monobit, vonNeumann } from '../engine/qrng';
import { cliffKm } from '../engine/network';
import { COMMANDS, commandKey, joukowskyBar, mlKemSession, open, seal, tamper } from '../engine/scada';
import { Btn, Panel, download, pct } from './kit';

interface Row {
  test: string;
  expected: string;
  measured: string;
  ok: boolean;
  config: string;
}

async function referenceRows(): Promise<Row[]> {
  const n = 40000;
  const base = { ...BB84_DEFAULTS, n, seed: 42, sampleFraction: 0.5 };
  const rows: Row[] = [];
  const near = (x: number, t: number, tol: number) => Math.abs(x - t) <= tol;
  const clean = runBB84(base, false);
  rows.push({ test: 'BB84 sift rate', expected: 'about 50%', measured: pct(clean.sifted / clean.sent, 2), ok: near(clean.sifted / clean.sent, 0.5, 0.02), config: `seed 42, n ${n}` });
  rows.push({ test: 'BB84 QBER, clean line', expected: '0%', measured: pct(clean.qberTrue, 2), ok: clean.errors === 0, config: `seed 42, n ${n}` });
  const eve = runBB84({ ...base, eve: { fraction: 1, strategy: 'random' } }, false);
  rows.push({ test: 'BB84 QBER, full intercept-resend', expected: 'about 25%', measured: pct(eve.qberTrue, 2), ok: near(eve.qberTrue, 0.25, 0.01), config: 'seed 42, Eve 100%' });
  const half = runBB84({ ...base, eve: { fraction: 0.5, strategy: 'random' } }, false);
  rows.push({ test: 'BB84 QBER, Eve on half the photons', expected: 'about 12.5% (f/4)', measured: pct(half.qberTrue, 2), ok: near(half.qberTrue, 0.125, 0.01), config: 'seed 42, Eve 50%' });
  const noisy = runBB84({ ...base, channel: { noise: 0.1, drift: 0 } }, false);
  rows.push({ test: 'Depolarising noise p = 10%', expected: 'about 5% (p/2)', measured: pct(noisy.qberTrue, 2), ok: near(noisy.qberTrue, 0.05, 0.008), config: 'seed 42, p 0.10' });
  const at11 = runBB84({ ...base, channel: { noise: 0.24, drift: 0 }, perBasis: false, threshold: 1 }, false);
  rows.push({ test: 'Key fraction 1 − 2h(Q) near 12% QBER', expected: '0', measured: pct(at11.naiveFraction, 1), ok: at11.naiveFraction === 0, config: 'seed 42, p 0.24' });
  const biased = runBB84({ ...base, source: 'biased', bias: 0.8, eve: { fraction: 1, strategy: 'likely' }, perBasis: false }, false);
  const t = theoryBiased(0.8);
  rows.push({
    test: 'Biased QRNG 80/20, Eve in the likely basis',
    expected: `overall ${pct(t.qber)}, Eve holds ${pct(t.eveShare, 0)}, per basis 0% / 50%`,
    measured: `overall ${pct(biased.qberTrue)}, Eve holds ${pct(biased.eveKnows / biased.keyLength, 0)}, per basis ${pct(biased.qberZ, 0)} / ${pct(biased.qberX, 0)}`,
    ok: near(biased.qberTrue, t.qber, 0.006) && near(biased.qberX, 0.5, 0.05),
    config: 'seed 42, bias 0.8',
  });
  const b = runB92({ ...B92_DEFAULTS, n: 60000, seed: 42 }, false);
  rows.push({ test: 'B92 conclusive rate, clean', expected: 'about 25%', measured: pct(b.conclusiveRate, 2), ok: near(b.conclusiveRate, 0.25, 0.01), config: 'seed 42, n 60,000' });
  const be = runB92({ ...B92_DEFAULTS, n: 60000, seed: 42, eveFraction: 1 }, false);
  rows.push({ test: 'B92 under full intercept-resend', expected: 'conclusive about 37.5%, QBER about 33%', measured: `conclusive ${pct(be.conclusiveRate)}, QBER ${pct(be.qberTrue)}`, ok: near(be.conclusiveRate, 0.375, 0.01) && near(be.qberTrue, 1 / 3, 0.015), config: 'seed 42, Eve 100%' });
  const e = runE91({ ...E91_DEFAULTS, n: 90000, seed: 42 }, false);
  rows.push({ test: 'E91 CHSH S, clean', expected: 'about 2.83 (2√2)', measured: e.S.toFixed(3), ok: near(e.S, 2 * Math.SQRT2, 0.06), config: 'seed 42, 90,000 pairs' });
  const ee = runE91({ ...E91_DEFAULTS, n: 90000, seed: 42, eveFraction: 1 }, false);
  rows.push({ test: 'E91 CHSH S, tapped', expected: '2 or below (about 1.41)', measured: ee.S.toFixed(3), ok: ee.S < 2, config: 'seed 42, Eve 100%' });
  const fair = generateBits({ ...QRNG_DEFAULTS, n: 40000 });
  const bent = generateBits({ ...QRNG_DEFAULTS, n: 40000, reflectivity: 0.55 });
  rows.push({ test: 'QRNG monobit: fair / 55-45 / after von Neumann', expected: 'pass / fail / pass', measured: `${monobit(fair).pass ? 'pass' : 'fail'} / ${monobit(bent).pass ? 'pass' : 'fail'} / ${monobit(vonNeumann(bent)).pass ? 'pass' : 'fail'}`, ok: monobit(fair).pass && !monobit(bent).pass && monobit(vonNeumann(bent)).pass, config: 'seed 42, 40,000 bits' });
  const s = mlKemSession();
  const qkd = crypto.getRandomValues(new Uint8Array(32));
  const k1 = await commandKey('hybrid', qkd, s.centreSecret, 1);
  const k2 = await commandKey('hybrid', qkd, s.stationSecret, 1);
  const pkt = await seal(k1, { from: 'N0', to: 'N2', seq: 1, epoch: 1, mode: 'hybrid' }, COMMANDS[0].body);
  const good = (await open(k2, pkt, 0)).ok;
  const tam = (await open(k2, tamper(pkt), 0)).ok;
  const rep = (await open(k2, pkt, 1)).ok;
  rows.push({ test: 'Console: genuine / tampered / replayed', expected: 'accept / reject / reject', measured: `${good ? 'accept' : 'reject'} / ${tam ? 'accept' : 'reject'} / ${rep ? 'accept' : 'reject'}`, ok: good && !tam && !rep, config: 'ML-KEM-768 + AES-256-GCM' });
  rows.push({ test: 'Joukowsky surge, fast valve closure', expected: 'about 14 bar', measured: `${joukowskyBar().toFixed(1)} bar`, ok: Math.round(joukowskyBar()) === 14, config: '850 × 1,100 × 1.5 Pa' });
  rows.push({ test: 'BB84 key-rate cliff (link model)', expected: 'past 150 km', measured: `${cliffKm('BB84').toFixed(0)} km`, ok: cliffKm('BB84') > 150, config: '0.2 dB/km, 20% detectors' });
  const gMin = Math.min(...QPUF.scores.genuine);
  const fMax = Math.max(...QPUF.scores.fake);
  rows.push({ test: 'QPUF: genuine accepted, fake rejected', expected: `genuine ≥ ${QPUF.threshold.toFixed(3)} > fake`, measured: `genuine min ${gMin.toFixed(4)}, fake max ${fMax.toFixed(4)}`, ok: gMin >= QPUF.threshold && fMax < QPUF.threshold, config: 'Qiskit Aer, 6 + 6 sessions' });
  return rows;
}

export function Method() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    setRows(await referenceRows());
    setBusy(false);
  }
  return (
    <Panel id="method" kicker="Method · validation · sources" title="Expected against measured, in your browser" tone="text-text-2">
      <div className="flex flex-wrap gap-2">
        <Btn onClick={run} disabled={busy}>
          {busy ? 'Running…' : 'Run every reference check (seed 42)'}
        </Btn>
        {rows && (
          <Btn tone="plain" onClick={() => download('reference_checks.csv', ['test,expected,measured,pass,configuration', ...rows.map((r) => [r.test, r.expected, r.measured, r.ok ? 1 : 0, r.config].map((v) => `"${String(v).replace(/"/g, "'")}"`).join(','))].join('\n'))}>
            Export CSV
          </Btn>
        )}
      </div>
      {rows && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-elevated/60 text-[11px] text-text-3">
              <tr>
                {['Check', 'Expected', 'Measured', 'Configuration', ''].map((h) => (
                  <th key={h} className="px-3 py-2 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.test} className="border-t border-line/70">
                  <td className="px-3 py-1.5">{r.test}</td>
                  <td className="px-3 py-1.5 text-text-2">{r.expected}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">{r.measured}</td>
                  <td className="px-3 py-1.5 text-xs text-text-3">{r.config}</td>
                  <td className={`px-3 py-1.5 ${r.ok ? 'text-pass' : 'text-break'}`}>{r.ok ? 'match' : 'MISMATCH'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <div>
          <p className="hud text-text-3">What runs where</p>
          <ul className="mt-2 space-y-1.5 text-sm text-text-2">
            <li>Output type: simulation. No quantum hardware and no optics; every number comes from a seeded engine in your browser.</li>
            <li>Engine: Q-Day Pipeline 1.0.0, TypeScript. Seeded generator: mulberry32; per-role streams from FNV-1a seeds.</li>
            <li>ML-KEM-768: the team&apos;s Round 1 FIPS 203 implementation (SHA-3 from @noble/hashes 2.5.0).</li>
            <li>AES-256-GCM and HKDF-SHA-256: the browser&apos;s Web Crypto.</li>
            <li>UI: React 19.3.1, Vite 8.4.2, Tailwind 4.3.5. Tests: Vitest 5.1.2.</li>
          </ul>
        </div>
        <div>
          <p className="hud text-text-3">Stated assumptions</p>
          <ul className="mt-2 space-y-1.5 text-sm text-text-2">
            <li>Ideal single photons; no decoy states or photon-number splitting.</li>
            <li>Depolarising noise p gives QBER p/2; drift d gives sin² d.</li>
            <li>Eve: intercept-resend. Abort: BB84 above 11%, B92 above 5%, E91 when S ≤ 2.5.</li>
            <li>Error correction ideal; asymptotic key fraction; Toeplitz privacy amplification.</li>
            <li>Classical channel assumed authenticated; trusted nodes trusted except in the drill.</li>
            <li>Viramgam hydraulic readings in the console are real test-rig data (UCI dataset, Helwig et al. 2015) replayed one reading per second; the status is the dataset&apos;s own cooler label. Not live pipeline data.</li>
            <li>Device identity at N4 is checked with a QPUF model on Qiskit Aer (Lab 07): secret circuit angles stand in for manufacturing variation, so physical unclonability is not established.</li>
            <li>Pipeline physics and node distances illustrative; no operator involvement.</li>
          </ul>
        </div>
        <div>
          <p className="hud text-text-3">Public facts we used</p>
          <ul className="mt-2 space-y-1.5 text-sm text-text-2">
            <li>
              <a className="text-cyan underline-offset-2 hover:underline" href="https://doi.org/10.24432/C5CW21" target="_blank" rel="noreferrer">Viramgam hydraulic readings: real test-rig data, UCI "Condition monitoring of hydraulic systems" (Helwig, Pignanelli &amp; Schütze 2015), replayed</a>
            </li>
            <li>
              <a className="text-cyan underline-offset-2 hover:underline" href="https://cairnindia.com/?p=487" target="_blank" rel="noreferrer">Mangala pipeline, about 705 km, continuously heated (Cairn)</a>
            </li>
            <li>
              <a className="text-cyan underline-offset-2 hover:underline" href="https://www.domain-b.com/companies/companies_l/Larsen/20080221_pipeline.html" target="_blank" rel="noreferrer">Viramgam pump station about 330 km in; Salaya 261 km further</a>
            </li>
            <li>
              <a className="text-cyan underline-offset-2 hover:underline" href="https://www.outlookbusiness.com/amp/story/news/cairn-oil-gas-to-convert-mangala-pipeline-to-solar-power-by-2025-news-200370" target="_blank" rel="noreferrer">36 above-ground installations along the line</a>
            </li>
            <li>
              <a className="text-cyan underline-offset-2 hover:underline" href="https://arxiv.org/pdf/2405.04415" target="_blank" rel="noreferrer">JPMorgan QKD link: AES-256-GCM, key refresh every 120 s</a>
            </li>
            <li>
              <a className="text-cyan underline-offset-2 hover:underline" href="https://www.nsa.gov/Cybersecurity/Post-Quantum-Cybersecurity-Resources/" target="_blank" rel="noreferrer">NSA on QKD: trusted relays, denial of service</a>
            </li>
            <li>
              <a className="text-cyan underline-offset-2 hover:underline" href="https://gailonline.com/gailtel.html" target="_blank" rel="noreferrer">About 11,000 km of fibre along GAIL&apos;s pipelines</a>
            </li>
          </ul>
        </div>
      </div>
    </Panel>
  );
}