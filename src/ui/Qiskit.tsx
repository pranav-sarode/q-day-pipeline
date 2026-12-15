import { useMemo } from 'react';
import { BB84_DEFAULTS, E91_DEFAULTS, runBB84, runE91 } from '../engine/qkd';
import { QRNG_DEFAULTS, generateBits, runChecks } from '../engine/qrng';
import { QISKIT } from '../engine/qiskit';
import { Panel, pct } from './kit';

/** One line for the QRNG page: what the Qiskit CCNOT bits pass, measured live with the lab's own checks. */
export function NistBadge() {
  const checks = useMemo(() => runChecks(generateBits({ ...QRNG_DEFAULTS, source: 'qiskit', n: 20000 })), []);
  const passed = checks.filter((c) => c.pass).length;
  const all = passed === checks.length;
  return (
    <div className={`rounded-2xl border p-4 sm:p-5 ${all ? 'border-pass/50 bg-pass/10' : 'border-amber/50 bg-amber/10'}`}>
      <p className={`hud ${all ? 'text-pass' : 'text-amber'}`}>Qiskit QRNG · CCNOT circuit · checked live below</p>
      <p className="mt-1 font-display text-2xl tracking-tight sm:text-3xl">
        Passes {passed} of {checks.length} randomness checks
      </p>
      <p className="mt-1 text-sm text-text-2">
        Three NIST SP 800-22 tests (frequency, block frequency, runs), two NIST SP 800-90B health tests and a pair test, on the first 20,000 of{' '}
        {QISKIT.qrng.bits_total.toLocaleString('en')} bits from H on three qubits, a CCNOT (Toffoli), measure all three, run on {QISKIT.tool.split(',')[1]?.trim() ?? 'Qiskit Aer'}.
        Simulator output, not quantum hardware. The full 15-test SP 800-22 suite is not run here.
      </p>
    </div>
  );
}

/** Our browser engine side by side with real Qiskit circuits on the Aer simulator, plus the NIST table. */
export function QiskitPanel() {
  const ours = useMemo(() => {
    const base = { ...BB84_DEFAULTS, n: 10000, seed: 42 };
    const clean = runBB84(base, false);
    const eve = runBB84({ ...base, eve: { fraction: 1, strategy: 'random' } }, false);
    const e = runE91({ ...E91_DEFAULTS, n: 30000, seed: 42 }, false);
    const ee = runE91({ ...E91_DEFAULTS, n: 30000, seed: 42, eveFraction: 1 }, false);
    const bs = generateBits({ ...QRNG_DEFAULTS, source: 'beamsplitter', n: 20000, seed: 42 });
    let ones = 0;
    for (const b of bs) ones += b;
    return { clean: clean.qberTrue, eve: eve.qberTrue, S: e.S, Se: ee.S, ones: ones / bs.length };
  }, []);
  const rows: [string, string, string, string][] = [
    ['QRNG: share of 1s', `${pct(ours.ones, 2)} (beam-splitter model)`, `${pct(QISKIT.qrng.ones, 2)} (CCNOT circuit, ${QISKIT.qrng.bits_total.toLocaleString('en')} bits)`, '50%'],
    ['BB84 QBER, clean line', pct(ours.clean, 2), pct(QISKIT.bb84.clean.qber, 2), '0%'],
    ['BB84 QBER, Eve on every photon', pct(ours.eve, 2), pct(QISKIT.bb84.eve_all.qber, 2), '25%'],
    ['E91 CHSH S, clean pairs', ours.S.toFixed(3), QISKIT.e91.clean.S.toFixed(3), '2√2 ≈ 2.828'],
    ['E91 CHSH S, Eve on every pair', ours.Se.toFixed(3), QISKIT.e91.eve_all.S.toFixed(3), '√2 ≈ 1.414'],
  ];
  return (
    <Panel id="qiskit" kicker="Cross-check · Qiskit circuits on the Aer simulator" title="Our engine against Qiskit, side by side" tone="text-quantum">
      <p className="max-w-3xl text-sm leading-relaxed text-text-2">
        The labs run a TypeScript engine in your browser. To check it, we ran the same protocols as real Qiskit circuits on the Aer simulator: BB84 with Eve&apos;s
        mid-circuit measurement, the E91 Bell pair |Φ+⟩ with polariser angles as Ry rotations, and a CCNOT (Toffoli) QRNG: H on three qubits, CCNOT, measure all
        three. {QISKIT.tool}; {QISKIT.backend}. Code and raw bits: qiskit/qiskit_crosscheck.py and qiskit/qrng_ccnot_bits.txt in the repository.
      </p>
      <div className="mt-5 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-elevated/60 text-[11px] text-text-3">
            <tr>
              {['Quantity', 'Our engine (seed 42)', 'Qiskit Aer', 'Theory'].map((h) => (
                <th key={h} className="px-3 py-2 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono">
            {rows.map(([q, a, b, t]) => (
              <tr key={q} className="border-t border-line/70">
                <td className="px-3 py-2 font-sans text-text-2">{q}</td>
                <td className="px-3 py-2 text-cyan">{a}</td>
                <td className="px-3 py-2 text-quantum">{b}</td>
                <td className="px-3 py-2 text-text-3">{t}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}