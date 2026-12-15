import { useEffect, useMemo, useState } from 'react';
import { BB84_DEFAULTS, runBB84 } from '../engine/qkd';
import { runChecks } from '../engine/qrng';
import { QISKIT } from '../engine/qiskit';
import { Btn, Toggle, pct, polSymbol } from './kit';

type Bit = 0 | 1;
export type LogRow = { t: string; game: string; detail: string; result: string };
const now = () => new Date().toLocaleTimeString('en-IN', { hour12: false });
const coin = (): Bit => (crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 1 : 0);
const angleOf = (bit: Bit, basis: Bit) => (basis === 0 ? 90 * bit : 45 + 90 * bit);
const B = ['+', '×'] as const;

/* ------------------------------------------------------------------ Be Bob: measure, then sift against the clock */
type Row = { aBit: Bit; aBasis: Bit; bBasis: Bit | null; bBit: Bit | null; tapped: boolean };
function newRows(n: number, eve: boolean): Row[] {
  return Array.from({ length: n }, () => ({ aBit: coin(), aBasis: coin(), bBasis: null, bBit: null, tapped: eve }));
}
function measureRow(r: Row, basis: Bit): Row {
  let bit = r.aBit;
  let pol = r.aBasis;
  if (r.tapped) {
    // Eve measures in a random basis and resends what she saw.
    const eB = coin();
    const eBit = eB === r.aBasis ? r.aBit : coin();
    bit = eBit;
    pol = eB;
  }
  return { ...r, bBasis: basis, bBit: basis === pol ? bit : coin() };
}

export function BeBobGame({ onLog, onSifter }: { onLog: (r: LogRow) => void; onSifter: () => void }) {
  const [n, setN] = useState(10);
  const [eve, setEve] = useState(false);
  const [rows, setRows] = useState<Row[]>(() => newRows(10, false));
  const [phase, setPhase] = useState<'measure' | 'sift' | 'done'>('measure');
  const [keep, setKeep] = useState<boolean[]>([]);
  const [t0, setT0] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const at = rows.findIndex((r) => r.bBasis === null);

  useEffect(() => {
    if (phase !== 'sift') return;
    const id = setInterval(() => setElapsed((performance.now() - t0) / 1000), 100);
    return () => clearInterval(id);
  }, [phase, t0]);

  function restart(nn = n, ee = eve) {
    setRows(newRows(nn, ee));
    setPhase('measure');
    setKeep([]);
    setElapsed(0);
  }
  function measure(basis: Bit) {
    if (at < 0) return;
    const next = rows.map((r, i) => (i === at ? measureRow(r, basis) : r));
    setRows(next);
    if (next.every((r) => r.bBasis !== null)) {
      setPhase('sift');
      setKeep(next.map(() => false));
      setT0(performance.now());
    }
  }
  const match = rows.map((r) => r.bBasis === r.aBasis);
  const wrongTicks = keep.filter((k, i) => k !== match[i]).length;
  function submit() {
    const secs = (performance.now() - t0) / 1000;
    setElapsed(secs);
    setPhase('done');
    if (wrongTicks === 0) onSifter();
    onLog({ t: now(), game: 'be-bob', detail: `${n} photons, Eve ${eve ? 'on' : 'off'}, ${secs.toFixed(1)} s`, result: wrongTicks === 0 ? 'sifted correctly' : `${wrongTicks} wrong ticks` });
  }
  const kept = rows.map((r, i) => ({ r, i })).filter(({ i }) => match[i]);
  const errors = kept.filter(({ r }) => r.bBit !== r.aBit).length;
  const qber = kept.length ? errors / kept.length : 0;

  return (
    <div className="rounded-2xl border border-bob/40 bg-bob/5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="hud text-bob">Game 2 · be Bob</p>
          <h3 className="mt-1 font-display text-3xl tracking-tight">Be Bob: measure, then sift against the clock</h3>
          <p className="mt-1 max-w-3xl text-sm text-text-2">
            Alice is sending you photons. For each one, pick a basis. You won&apos;t know hers until afterwards. Then she announces her bases: tick every row to keep
            as fast as you can. Can you build a shared key?
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Photons"
            value={n}
            onChange={(e) => {
              const v = Number(e.target.value);
              setN(v);
              restart(v, eve);
            }}
            className="rounded-lg border border-line bg-ink px-2 py-1.5 text-sm"
          >
            {[8, 10, 16].map((v) => (
              <option key={v} value={v}>
                {v} photons
              </option>
            ))}
          </select>
          <Toggle on={eve} onClick={() => { setEve(!eve); restart(n, !eve); }}>
            Eve on the line: {eve ? 'yes' : 'no'}
          </Toggle>
          <Btn tone="plain" onClick={() => restart()}>
            Restart
          </Btn>
        </div>
      </div>

      {/* the photon row */}
      <div className="mt-5 flex flex-wrap gap-2">
        {rows.map((r, i) => (
          <div
            key={i}
            className={`grid h-14 w-14 place-items-center rounded-xl border text-center transition-all ${
              i === at ? 'scale-110 border-alice bg-alice/15 shadow-[0_0_24px_-6px_rgb(108_168_255/0.9)]' : r.bBasis === null ? 'border-line bg-ink/40 opacity-60' : phase === 'measure' ? 'border-bob/50 bg-bob/10' : match[i] ? 'border-pass/60 bg-pass/10' : 'border-line bg-ink/40 opacity-50'
            }`}
          >
            <span className="font-mono text-[10px] text-text-3">#{i + 1}</span>
            <span className="font-mono text-sm">{r.bBasis === null ? '?' : `${B[r.bBasis]} ${r.bBit}`}</span>
          </div>
        ))}
      </div>

      {phase === 'measure' && at >= 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-5">
          <div className="grid h-24 w-24 place-items-center rounded-full border-2 border-alice/60 bg-alice/10 text-4xl text-alice shadow-[0_0_40px_-10px_rgb(108_168_255/0.9)]">?</div>
          <div>
            <p className="text-sm text-text-2">
              Photon {at + 1} of {rows.length}: choose your measurement basis
            </p>
            <div className="mt-2 flex gap-2">
              <Btn tone="violet" onClick={() => measure(0)}>
                + rectilinear
              </Btn>
              <Btn tone="violet" onClick={() => measure(1)}>
                × diagonal
              </Btn>
            </div>
          </div>
        </div>
      )}

      {phase !== 'measure' && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-text-2">
              {phase === 'sift' ? 'Alice announces her bases. Tick the rows where her basis matches yours, then press Done.' : 'Sifting done. Here is your key.'}
            </p>
            <p className={`font-mono text-2xl ${phase === 'sift' ? 'text-amber' : 'text-pass'}`}>{elapsed.toFixed(1)} s</p>
          </div>
          <div className="mt-3 overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-elevated/60 text-[11px] text-text-3">
                <tr>
                  {['#', 'Alice’s basis', 'Your basis', 'Your bit', 'Keep?', ...(phase === 'done' ? ['Alice’s bit', ''] : [])].map((h) => (
                    <th key={h} className="px-3 py-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="font-mono">
                {rows.map((r, i) => {
                  const bad = phase === 'done' && keep[i] !== match[i];
                  return (
                    <tr key={i} className={`border-t border-line/70 ${bad ? 'bg-break/15' : phase === 'done' && match[i] ? 'bg-pass/10' : ''}`}>
                      <td className="px-3 py-1.5 text-text-3">{i + 1}</td>
                      <td className="px-3 py-1.5 text-alice">{B[r.aBasis]}</td>
                      <td className="px-3 py-1.5 text-bob">{B[r.bBasis ?? 0]}</td>
                      <td className="px-3 py-1.5 text-bob">{r.bBit}</td>
                      <td className="px-3 py-1.5">
                        <input
                          type="checkbox"
                          aria-label={`Keep row ${i + 1}`}
                          checked={keep[i] ?? false}
                          disabled={phase === 'done'}
                          onChange={() => setKeep((k) => k.map((v, j) => (j === i ? !v : v)))}
                          className="h-4 w-4 accent-[#5EE3A1]"
                        />
                      </td>
                      {phase === 'done' && (
                        <>
                          <td className="px-3 py-1.5 text-alice">
                            {r.aBit} <span className="text-text-3">{polSymbol(angleOf(r.aBit, r.aBasis))}</span>
                          </td>
                          <td className="px-3 py-1.5 text-xs">{bad ? (keep[i] ? 'bases differ: drop it' : 'bases match: keep it') : match[i] ? (r.bBit === r.aBit ? 'shared bit ✓' : 'error ✗') : ''}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {phase === 'sift' && (
            <div className="mt-3">
              <Btn tone="violet" onClick={submit}>
                Done
              </Btn>
            </div>
          )}
          {phase === 'done' && (
            <div className={`mt-4 rounded-xl border p-4 ${wrongTicks === 0 && errors === 0 ? 'border-pass/50 bg-pass/10' : 'border-amber/50 bg-amber/10'}`}>
              <p className="font-display text-2xl tracking-tight">
                {wrongTicks === 0 ? `Perfect sift in ${elapsed.toFixed(1)} s.` : `${wrongTicks} row${wrongTicks > 1 ? 's' : ''} ticked wrong.`}
              </p>
              <p className="mt-1 text-sm text-text-2">
                Your key: <span className="font-mono text-bob">{kept.map(({ r }) => r.bBit).join('') || '(empty)'}</span> · Alice&apos;s:{' '}
                <span className="font-mono text-alice">{kept.map(({ r }) => r.aBit).join('') || '(empty)'}</span> · {kept.length} of {rows.length} photons kept (about half,
                as BB84 predicts).
              </p>
              <p className={`mt-1 text-sm ${errors ? 'text-break' : 'text-pass'}`}>
                {errors
                  ? `${errors} mismatched bit${errors > 1 ? 's' : ''} in the kept rows: QBER ${pct(qber, 0)}. ${eve ? 'That is Eve: measuring in the wrong basis disturbs about a quarter of the kept bits.' : 'Unexpected on a clean line.'} Abort above 11%.`
                  : eve
                    ? 'No errors this time: with so few photons Eve can get lucky. Play 16 photons to catch her.'
                    : 'Every kept bit agrees: a shared secret key.'}
              </p>
              <div className="mt-3">
                <Btn tone="plain" onClick={() => restart()}>
                  Play again
                </Btn>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Spot the spy */
function spyRound() {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  const noise = pick([0, 0.02, 0.04, 0.08]);
  const eve = pick([0.25, 0.5, 1]);
  const tapped = coin();
  const mk = (f: number) => runBB84({ ...BB84_DEFAULTS, n: 1200, seed: Math.floor(Math.random() * 1e6), channel: { noise: f ? noise : pick([0, 0.02, 0.04, 0.08, 0.12]), drift: 0 }, eve: { fraction: f, strategy: 'random' } }, true);
  const ch = [tapped === 0 ? mk(eve) : mk(0), tapped === 1 ? mk(eve) : mk(0)];
  return { tapped, eve, ch };
}
export function SpotSpyGame({ onLog, onSpotted }: { onLog: (r: LogRow) => void; onSpotted: () => void }) {
  const [s, setS] = useState(spyRound);
  const [guess, setGuess] = useState<0 | 1 | null>(null);
  const [score, setScore] = useState({ right: 0, played: 0 });
  function choose(g: 0 | 1) {
    if (guess !== null) return;
    setGuess(g);
    const ok = g === s.tapped;
    setScore((x) => ({ right: x.right + (ok ? 1 : 0), played: x.played + 1 }));
    if (ok) onSpotted();
    onLog({ t: now(), game: 'spot-the-spy', detail: `A ${pct(s.ch[0].qber, 1)}, B ${pct(s.ch[1].qber, 1)}`, result: ok ? 'right' : 'wrong' });
  }
  const fooled = s.ch[1 - s.tapped].qber >= s.ch[s.tapped].qber;
  return (
    <div className="rounded-2xl border border-line bg-ink/50 p-5">
      <p className="hud text-cyan">Game 3 · detect</p>
      <h3 className="mt-1 font-display text-3xl tracking-tight">Spot the spy</h3>
      <p className="mt-1 text-sm text-text-2">Two spans, two public samples. Eve sits on exactly one. Which one?</p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {s.ch.map((r, k) => {
          const sample = r.photons.filter((p) => p.revealed).slice(0, 10);
          const reveal = guess !== null;
          return (
            <div key={k} className={`rounded-xl border p-4 ${reveal ? (k === s.tapped ? 'border-eve/60 bg-eve/10' : 'border-pass/50 bg-pass/5') : 'border-line'}`}>
              <div className="flex items-baseline justify-between">
                <p className="font-display text-2xl">Span {k === 0 ? 'A' : 'B'}</p>
                <p className={`font-mono text-xl ${r.qber > 0.11 ? 'text-break' : r.qber > 0.05 ? 'text-amber' : 'text-pass'}`}>QBER {pct(r.qber, 1)}</p>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {sample.map((p) => (
                  <span key={p.i} className={`grid h-7 w-7 place-items-center rounded font-mono text-xs ${p.error ? 'bg-break/30 text-break' : 'bg-pass/15 text-pass'}`}>
                    {p.error ? '✗' : '✓'}
                  </span>
                ))}
              </div>
              <p className="mt-2 font-mono text-[11px] text-text-3">
                sample {r.revealed} bits · + {pct(r.qberZ, 1)} · × {pct(r.qberX, 1)}
              </p>
              {reveal && (
                <p className="mt-2 text-sm text-text-2">
                  {k === s.tapped ? `Eve was here on ${pct(s.eve, 0)} of the photons: ${r.errEve} errors from her, ${r.errNoise} from noise.` : `Clean of Eve: all ${r.errNoise} errors are channel noise.`}
                </p>
              )}
              <div className="mt-3">
                <Btn tone="red" onClick={() => choose(k as 0 | 1)} disabled={guess !== null}>
                  Eve is on span {k === 0 ? 'A' : 'B'}
                </Btn>
              </div>
            </div>
          );
        })}
      </div>
      {guess !== null && (
        <div className={`mt-4 rounded-xl border p-4 ${guess === s.tapped ? 'border-pass/50 bg-pass/10' : 'border-break/50 bg-break/10'}`}>
          <p className={`font-display text-2xl ${guess === s.tapped ? 'text-pass' : 'text-break'}`}>{guess === s.tapped ? 'Spotted.' : 'She got past you.'}</p>
          <p className="mt-1 text-sm text-text-2">
            {fooled
              ? 'Here the noisy clean span looked worse than the tapped one. Noise and Eve look alike in a sample, which is exactly why BB84 charges every error to Eve and aborts above 11%.'
              : 'The tapped span shows more errors. In a real link you never learn which errors were noise, so every error counts against the key.'}
          </p>
          <div className="mt-3">
            <Btn tone="plain" onClick={() => { setS(spyRound()); setGuess(null); }}>
              Next pair
            </Btn>
          </div>
        </div>
      )}
      <p className="mt-3 font-mono text-xs text-text-3">
        score {score.right} / {score.played}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ Human vs QRNG */
export function HumanRngGame({ onLog, onBeaten }: { onLog: (r: LogRow) => void; onBeaten: () => void }) {
  const [bits, setBits] = useState('');
  const N = 100;
  const done = bits.length >= N;
  const yours = useMemo(() => (done ? runChecks(Uint8Array.from(bits.slice(0, N), (c) => (c === '1' ? 1 : 0))) : []), [bits, done]);
  const q = useMemo(() => runChecks(Uint8Array.from(QISKIT.qrng.bits.slice(5000, 5000 + N), (c) => (c === '1' ? 1 : 0))), []);
  const switches = done ? [...bits.slice(0, N)].reduce((s, c, i, a) => s + (i && c !== a[i - 1] ? 1 : 0), 0) : 0;
  useEffect(() => {
    if (!done) return;
    onBeaten();
    onLog({ t: now(), game: 'human-vs-qrng', detail: `${switches} switches in ${N} bits`, result: `${yours.filter((c) => c.pass).length}/${yours.length} checks passed` });
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="rounded-2xl border border-pass/40 bg-pass/5 p-5">
      <p className="hud text-pass">Game 6 · randomness</p>
      <h3 className="mt-1 font-display text-3xl tracking-tight">You against the quantum RNG</h3>
      <p className="mt-1 text-sm text-text-2">Press 0 and 1 a hundred times, as randomly as you can. Then we run the same checks as the QRNG lab on your bits and on 100 bits from the Qiskit CCNOT circuit.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Btn tone="violet" onClick={() => !done && setBits((b) => b + '0')} disabled={done}>
          0
        </Btn>
        <Btn tone="violet" onClick={() => !done && setBits((b) => b + '1')} disabled={done}>
          1
        </Btn>
        <Btn tone="plain" onClick={() => setBits('')}>
          Start over
        </Btn>
        <span className="font-mono text-sm text-text-3">
          {Math.min(bits.length, N)} / {N}
        </span>
      </div>
      <p className="mt-3 break-all font-mono text-xs leading-relaxed text-text-2">{bits.slice(0, N) || 'your bits appear here'}</p>
      {done && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {[
            ['You', yours, `${switches} switches between 0 and 1 (a random sequence averages about 50)`],
            ['Qiskit CCNOT QRNG', q, 'H on three qubits, CCNOT, measure, on Qiskit Aer'],
          ].map(([who, checks, note]) => {
            const cs = checks as ReturnType<typeof runChecks>;
            const passed = cs.filter((c) => c.pass).length;
            return (
              <div key={who as string} className="rounded-xl border border-line p-4">
                <div className="flex items-baseline justify-between">
                  <p className="font-display text-2xl">{who as string}</p>
                  <p className={`font-mono text-lg ${passed === cs.length ? 'text-pass' : 'text-break'}`}>
                    {passed} / {cs.length} checks
                  </p>
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {cs.map((c) => (
                    <li key={c.name} className="flex justify-between gap-3">
                      <span className="text-text-2">{c.name}</span>
                      <span className={`font-mono text-xs ${c.pass ? 'text-pass' : 'text-break'}`}>{c.pass ? 'pass' : 'FAIL'}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-text-3">{note as string}</p>
              </div>
            );
          })}
        </div>
      )}
      {done && <p className="mt-3 text-sm text-text-2">People switch between 0 and 1 too often and avoid long runs. That is why BB84 takes its bases from a QRNG, never from a person or a clock.</p>}
    </div>
  );
}