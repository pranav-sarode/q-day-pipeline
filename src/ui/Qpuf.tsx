import { useMemo, useState } from 'react';
import { QPUF } from '../engine/qpuf';
import { QISKIT } from '../engine/qiskit';
import { Assumptions, Btn, Panel, Questions, download } from './kit';

export type Identity = 'unverified' | 'verified' | 'rejected';
const bc = (p: number[], q: number[]) => p.reduce((s, a, i) => s + Math.sqrt(a * q[i]), 0);

/** Pick 8 of the 16 enrolled challenges for a session, from the Qiskit CCNOT QRNG bits. */
function pickChallenges(session: number) {
  const bits = QISKIT.qrng.bits;
  const order = Array.from({ length: 16 }, (_, k) => k);
  for (let k = 15; k > 0; k--) {
    const at = 400 + session * 60 + k * 4;
    const j = parseInt(bits.slice(at, at + 4), 2) % (k + 1);
    [order[k], order[j]] = [order[j], order[k]];
  }
  return order.slice(0, 8).sort((a, b) => a - b);
}

export function QpufLab({ impostor, setImpostor, identity, setIdentity }: { impostor: boolean; setImpostor: (v: boolean) => void; identity: Identity; setIdentity: (v: Identity) => void }) {
  const [session, setSession] = useState(0);
  const [ran, setRan] = useState(false);
  const device = impostor ? QPUF.fake[session % QPUF.fake.length] : QPUF.genuine[session % QPUF.genuine.length];
  const picked = useMemo(() => pickChallenges(session), [session]);
  const per = picked.map((k) => ({ k, s: bc(QPUF.enrolled[k], device[k]) }));
  const score = per.reduce((a, b) => a + b.s, 0) / per.length;
  const ok = score >= QPUF.threshold;

  function verify() {
    const next = ran ? session + 1 : session;
    setSession(next);
    setRan(true);
    const dev = impostor ? QPUF.fake[next % QPUF.fake.length] : QPUF.genuine[next % QPUF.genuine.length];
    const ks = pickChallenges(next);
    const sc = ks.reduce((a, k) => a + bc(QPUF.enrolled[k], dev[k]), 0) / ks.length;
    setIdentity(sc >= QPUF.threshold ? 'verified' : 'rejected');
  }
  function swap(v: boolean) {
    setImpostor(v);
    setRan(false);
    setIdentity('unverified');
  }

  const lo = 0.88;
  const x = (v: number) => `${Math.max(0, Math.min(100, ((v - lo) / (1 - lo)) * 100))}%`;
  return (
    <Panel id="qpuf" kicker="Lab 07 · device identity at Viramgam (N4) · QPUF" title="Is this really the Viramgam controller?" tone="text-amber">
      <p className="max-w-3xl text-sm leading-relaxed text-text-2">
        QKD assumes every node is who it claims to be. A fake controller swapped into the pump station has a perfectly clean QBER, so QKD cannot see it. A quantum
        physical unclonable function (QPUF) checks the hardware itself: Barmer sends fresh challenges, the device answers with the outcome distribution of its own
        noisy circuit, and the answers must match the fingerprint enrolled at installation.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Btn tone={impostor ? 'plain' : 'red'} onClick={() => swap(!impostor)}>
          {impostor ? 'Put the genuine controller back' : 'Swap in a fake controller'}
        </Btn>
        <Btn tone="violet" onClick={verify}>
          Verify N4: send 8 fresh challenges
        </Btn>
        <Btn
          tone="plain"
          onClick={() =>
            download(
              `qpuf_session${session}_${impostor ? 'fake' : 'genuine'}.csv`,
              ['challenge,bits,outcome,enrolled_p,response_p,bhattacharyya', ...per.flatMap(({ k, s }) => QPUF.enrolled[k].map((p, o) => [k, QPUF.challenges[k], o.toString(2).padStart(4, '0'), p, device[k][o], s.toFixed(5)].join(',')))].join('\n'),
            )
          }
        >
          Export session CSV
        </Btn>
      </div>

      <div className={`mt-5 rounded-xl border p-4 ${!ran ? 'border-line bg-ink/50' : ok ? 'border-pass/50 bg-pass/10' : 'border-break/50 bg-break/10'}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="hud text-text-3">
            Device at N4: {impostor ? 'a fake controller (same firmware, different chip)' : 'the genuine controller'} · session {session + 1}
          </p>
          <p className={`font-display text-3xl tracking-tight ${!ran ? 'text-text-3' : ok ? 'text-pass' : 'text-break'}`}>{!ran ? 'Not verified yet' : ok ? 'ACCEPTED' : 'REJECTED'}</p>
        </div>
        <div className="relative mt-4 h-9 rounded-lg border border-line bg-ink">
          <div className="absolute inset-y-0 w-0.5 bg-amber" style={{ left: x(QPUF.threshold) }} />
          <span className="absolute -top-5 -translate-x-1/2 font-mono text-[10px] text-amber" style={{ left: x(QPUF.threshold) }}>
            threshold {QPUF.threshold.toFixed(3)}
          </span>
          {ran && (
            <div className={`absolute inset-y-1 left-1 rounded ${ok ? 'bg-pass/70' : 'bg-break/70'}`} style={{ width: `calc(${x(score)} - 8px)` }}>
              <span className="absolute right-2 top-1 font-mono text-xs text-ink">{score.toFixed(4)}</span>
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-text-3">Similarity to the enrolled fingerprint (Bhattacharyya coefficient, mean over 8 challenges). Scale 0.88 to 1.</p>
        {ran && impostor && (
          <p className="mt-3 text-sm text-break">The fake controller&apos;s QBER is perfectly clean, so QKD can&apos;t see it. Its quantum fingerprint doesn&apos;t match: commands to N4 are blocked.</p>
        )}
        {ran && !impostor && <p className="mt-3 text-sm text-pass">Fingerprint matches: N4 is the controller enrolled at installation. Identity: QPUF verified.</p>}
      </div>

      {ran && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {per.map(({ k, s }) => (
            <div key={k} className="rounded-lg border border-line bg-ink/50 p-3">
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-[11px] text-text-3">challenge {QPUF.challenges[k]}</span>
                <span className={`font-mono text-xs ${s >= QPUF.threshold ? 'text-pass' : 'text-break'}`}>{s.toFixed(3)}</span>
              </div>
              <svg viewBox="0 0 160 44" className="mt-2 w-full" aria-label={`Enrolled against response for challenge ${QPUF.challenges[k]}`}>
                {QPUF.enrolled[k].map((p, o) => (
                  <g key={o}>
                    <rect x={o * 10 + 1} y={42 - p * 120} width="4" height={p * 120} fill="#5EE7F2" opacity="0.8" />
                    <rect x={o * 10 + 5} y={42 - device[k][o] * 120} width="4" height={device[k][o] * 120} fill={impostor ? '#FF6B6B' : '#5EE3A1'} opacity="0.85" />
                  </g>
                ))}
              </svg>
            </div>
          ))}
        </div>
      )}
      {ran && <p className="mt-2 text-xs text-text-3">Cyan: enrolled fingerprint. {impostor ? 'Red' : 'Green'}: this session&apos;s answer. 16 outcomes per challenge (4 qubits).</p>}

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[
          ['Genuine re-reads', QPUF.scores.genuine.map((v) => v.toFixed(4)).join(' · '), 'text-pass'],
          ['Fake controllers', QPUF.scores.fake.map((v) => v.toFixed(3)).join(' · '), 'text-break'],
          ['Threshold', `${QPUF.threshold.toFixed(4)}: halfway between the two means. Any 8 of the 16 challenges separates them (genuine ≥ 0.9966, fake ≤ 0.9569).`, 'text-amber'],
        ].map(([t, v, c]) => (
          <div key={t} className="rounded-lg border border-line bg-ink/50 p-3">
            <p className="hud text-text-3">{t}</p>
            <p className={`mt-1 font-mono text-xs leading-relaxed ${c}`}>{v}</p>
          </div>
        ))}
      </div>

      <Assumptions
        items={[
          `A model of a physical unclonable function on quantum circuits: ${QPUF.qubits} qubits, three layers of Ry and Rz with a CX ring. Each device's uniqueness comes from secret circuit angles; on real hardware it would come from manufacturing variation and noise.`,
          `Run on ${QPUF.tool}; ${QPUF.backend}. Code: qiskit/qpuf_crps.py; data: public/data/qpuf_crps.json.`,
          'Challenges are 8 bits drawn from the CCNOT QRNG bits: four flip qubits with X, four apply H. Enrolment: 4,096 shots per challenge; each verification: 1,024 shots, fresh seed.',
          'It authenticates the device; it is not a security proof. Physical unclonability is not established: anyone who knows a device’s angles can clone it in simulation.',
        ]}
      />
      <Questions
        items={[
          ['Why can’t QBER catch a fake controller?', 'QBER measures the channel, not the endpoint: the fake controller runs the protocol honestly, so its photons arrive clean.'],
          ['Why does the genuine controller never score exactly 1?', 'Shot noise: 1,024 shots per challenge only estimate the distribution, and the noise model blurs it a little more.'],
          ['What would make this unclonable on real hardware?', 'Uniqueness from the chip’s own fabrication variation and noise, which no one can read out completely. In simulation the angles are just numbers, so a copy is easy.'],
        ]}
      />
    </Panel>
  );
}