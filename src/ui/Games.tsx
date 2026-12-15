import { useMemo, useState } from 'react';
import { BB84_DEFAULTS, runBB84 } from '../engine/qkd';
import { Btn, Panel, Toggle, download, pct, polSymbol } from './kit';
import { BeBobGame, HumanRngGame, SpotSpyGame } from './Games2';

type Bit = 0 | 1;
type LogRow = { t: string; game: string; detail: string; result: string };
const now = () => new Date().toLocaleTimeString('en-IN', { hour12: false });
const coin = (): Bit => (crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 1 : 0);
const angleOf = (bit: Bit, basis: Bit) => (basis === 0 ? 90 * bit : 45 + 90 * bit);
const BASIS = ['+', '×'] as const;

function Badge({ on, label, hint }: { on: boolean; label: string; hint: string }) {
  return (
    <div className={`rounded-xl border px-3 py-2 transition-all ${on ? 'border-pass/60 bg-pass/15 shadow-[0_0_24px_-8px_rgb(94_227_161/0.8)]' : 'border-line bg-ink/40 opacity-60'}`}>
      <p className={`hud ${on ? 'text-pass' : 'text-text-3'}`}>
        {on ? '✓ ' : '○ '}
        {label}
      </p>
      <p className="mt-0.5 text-[11px] text-text-3">{hint}</p>
    </div>
  );
}

function Meter({ label, value, scale = 1, limit, limitLabel, tone }: { label: string; value: number; scale?: number; limit: number; limitLabel: string; tone: string }) {
  const at = `${Math.min(100, (limit / scale) * 100)}%`;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-text-2">{label}</span>
        <span className={`font-mono text-lg ${tone}`}>{pct(value, 1)}</span>
      </div>
      <div className="relative mt-1.5 h-4 overflow-hidden rounded-full border border-line bg-ink">
        <div className={`h-full rounded-full transition-[width] duration-500 ${tone.replace('text-', 'bg-')}`} style={{ width: `${Math.min(100, (value / scale) * 100)}%` }} />
        <div className="absolute inset-y-0 w-0.5 bg-amber" style={{ left: at }} />
      </div>
      <div className="relative h-4">
        <span className="absolute -translate-x-1/2 whitespace-nowrap font-mono text-[10px] text-amber" style={{ left: at }}>
          {limitLabel}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ game 1: measure the photon */
function MeasureGame({ onLog }: { onLog: (r: LogRow) => void }) {
  const [photon, setPhoton] = useState<{ bit: Bit; basis: Bit }>(() => ({ bit: coin(), basis: coin() }));
  const [shot, setShot] = useState<{ basis: Bit; got: Bit } | null>(null);
  const [tally, setTally] = useState({ rightN: 0, rightOk: 0, wrongN: 0, wrongOk: 0 });
  function measure(basis: Bit) {
    if (shot) return;
    const got: Bit = basis === photon.basis ? photon.bit : coin();
    setShot({ basis, got });
    const same = basis === photon.basis;
    setTally((t) => (same ? { ...t, rightN: t.rightN + 1, rightOk: t.rightOk + (got === photon.bit ? 1 : 0) } : { ...t, wrongN: t.wrongN + 1, wrongOk: t.wrongOk + (got === photon.bit ? 1 : 0) }));
    onLog({ t: now(), game: 'measure', detail: `Alice ${BASIS[photon.basis]}${photon.bit}, player ${BASIS[basis]}`, result: got === photon.bit ? 'correct bit' : 'wrong bit' });
  }
  const total = tally.rightN + tally.wrongN;
  return (
    <div className="rounded-2xl border border-line bg-ink/50 p-5">
      <p className="hud text-alice">Game 1 · warm-up</p>
      <h3 className="mt-1 font-display text-3xl tracking-tight">Measure the photon</h3>
      <p className="mt-1 text-sm text-text-2">Alice sends one photon. You don&apos;t know her basis. Pick yours and read the bit. Do it ten times.</p>
      <div className="mt-5 flex flex-wrap items-center gap-6">
        <div className="grid h-28 w-28 place-items-center rounded-full border-2 border-alice/60 bg-alice/10 shadow-[0_0_40px_-10px_rgb(108_168_255/0.9)]">
          <span className="text-5xl leading-none text-alice">{shot ? polSymbol(angleOf(photon.bit, photon.basis)) : '?'}</span>
        </div>
        <div className="flex flex-col gap-2">
          <Btn tone="violet" onClick={() => measure(0)} disabled={!!shot}>
            Measure in + (↔ ↕)
          </Btn>
          <Btn tone="violet" onClick={() => measure(1)} disabled={!!shot}>
            Measure in × (⤢ ⤡)
          </Btn>
        </div>
        {shot && (
          <div className="min-w-0 flex-1 text-sm">
            <p>
              Alice sent bit <b>{photon.bit}</b> in <b>{BASIS[photon.basis]}</b>. You measured in <b>{BASIS[shot.basis]}</b> and read <b>{shot.got}</b>.
            </p>
            <p className={shot.basis === photon.basis ? 'mt-1 text-pass' : 'mt-1 text-amber'}>
              {shot.basis === photon.basis ? 'Same basis: the bit is always right.' : `Wrong basis: a coin flip (${shot.got === photon.bit ? 'lucky this time' : 'wrong this time'}). Bob throws these away when the bases are compared.`}
            </p>
            <Btn tone="plain" onClick={() => { setPhoton({ bit: coin(), basis: coin() }); setShot(null); }}>
              Next photon
            </Btn>
          </div>
        )}
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {[
          ['Your basis matched Alice', tally.rightOk, tally.rightN, 'text-pass'],
          ['Your basis did not match', tally.wrongOk, tally.wrongN, 'text-amber'],
        ].map(([l, ok, n, c]) => (
          <div key={l as string} className="rounded-lg border border-line p-3">
            <p className="text-xs text-text-3">{l}</p>
            <p className={`font-mono text-xl ${c}`}>
              {n ? pct((ok as number) / (n as number), 0) : '—'} <span className="text-xs text-text-3">correct ({ok} of {n})</span>
            </p>
          </div>
        ))}
      </div>
      {total >= 10 && <p className="mt-3 text-sm text-pass">Ten photons in: matching bases are always right, mismatched ones hover around 50%. That is why BB84 keeps only the rows where the bases agree.</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ game 2: abort or accept */
function scenario() {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  const noise = pick([0, 0.02, 0.04, 0.08, 0.12, 0.16]);
  const eve = pick([0, 0, 0.2, 0.3, 0.5, 1]);
  const seed = Math.floor(Math.random() * 1e6);
  const r = runBB84({ ...BB84_DEFAULTS, n: 3000, seed, channel: { noise, drift: 0 }, eve: { fraction: eve, strategy: 'random' }, perBasis: true }, false);
  return { noise, eve, seed, r };
}
function AbortGame({ onLog, onCorrect }: { onLog: (r: LogRow) => void; onCorrect: () => void }) {
  const [s, setS] = useState(scenario);
  const [choice, setChoice] = useState<'use' | 'abort' | null>(null);
  const [score, setScore] = useState({ right: 0, played: 0 });
  const truthAbort = s.r.abort;
  function decide(c: 'use' | 'abort') {
    if (choice) return;
    setChoice(c);
    const ok = (c === 'abort') === truthAbort;
    setScore((x) => ({ right: x.right + (ok ? 1 : 0), played: x.played + 1 }));
    if (ok) onCorrect();
    onLog({ t: now(), game: 'abort-or-accept', detail: `QBER ${pct(s.r.qber, 1)} (noise ${pct(s.noise, 0)}, Eve ${pct(s.eve, 0)})`, result: `${c}: ${ok ? 'right' : 'wrong'}` });
  }
  const right = choice !== null && (choice === 'abort') === truthAbort;
  return (
    <div className="rounded-2xl border border-line bg-ink/50 p-5">
      <p className="hud text-amber">Game 4 · decide</p>
      <h3 className="mt-1 font-display text-3xl tracking-tight">Abort or accept?</h3>
      <p className="mt-1 text-sm text-text-2">A run just finished on span H1. This is what Alice and Bob see after comparing a public sample. Would you use this key for SCADA commands?</p>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          <Meter label="Estimated QBER (public sample)" value={s.r.qber} scale={0.4} limit={0.11} limitLabel="11% abort line" tone={s.r.qber > 0.11 ? 'text-break' : s.r.qber > 0.05 ? 'text-amber' : 'text-pass'} />
          <p className="font-mono text-xs text-text-3">
            sample {s.r.revealed} bits · + basis {pct(s.r.qberZ, 1)} · × basis {pct(s.r.qberX, 1)} · scale: bar full = 40%
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2 lg:flex-col">
          <Btn tone="violet" onClick={() => decide('use')} disabled={!!choice}>
            Use the key
          </Btn>
          <Btn tone="red" onClick={() => decide('abort')} disabled={!!choice}>
            Abort
          </Btn>
        </div>
      </div>
      {choice && (
        <div className={`mt-4 rounded-xl border p-4 ${right ? 'border-pass/50 bg-pass/10' : 'border-break/50 bg-break/10'}`}>
          <p className={`font-display text-2xl tracking-tight ${right ? 'text-pass' : 'text-break'}`}>{right ? 'Right call.' : 'Wrong call.'}</p>
          <p className="mt-1 text-sm text-text-2">
            {truthAbort
              ? choice === 'use'
                ? `The QBER is above the limit, so no secret key can be distilled. ${s.eve > 0 ? `Eve was on ${pct(s.eve, 0)} of the photons` : 'It was the channel noise'}, and an attacker could know enough of the key to forge a pump command.`
                : `Above the limit (${s.r.reason || 'QBER too high'}): aborting protects the line. ${s.eve > 0 ? `Eve was on ${pct(s.eve, 0)} of the photons.` : 'This time it was only noise, but a real link cannot tell.'}`
              : choice === 'abort'
                ? `Under 11%, error correction and privacy amplification still leave ${s.r.finalLength} secret bits that Eve knows nothing about. You threw away a safe key.`
                : `Under 11%: privacy amplification leaves ${s.r.finalLength} secret bits${s.eve > 0 ? `, even though Eve was on ${pct(s.eve, 0)} of the photons` : ''}.`}
          </p>
          <p className="mt-2 font-mono text-xs text-text-3">
            truth: noise {pct(s.noise, 0)} · Eve {pct(s.eve, 0)} · errors from Eve {s.r.errEve}, from noise {s.r.errNoise} · seed {s.seed}
          </p>
          <div className="mt-3">
            <Btn tone="plain" onClick={() => { setS(scenario()); setChoice(null); }}>
              Next run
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

/* ------------------------------------------------------------------ game 3: be Eve */
function EveGame({ onLog, onTried, onHeist }: { onLog: (r: LogRow) => void; onTried: (f: number) => void; onHeist: () => void }) {
  const [f, setF] = useState(0.3);
  const [biased, setBiased] = useState(false);
  const [perBasis, setPerBasis] = useState(true);
  const r = useMemo(
    () => runBB84({ ...BB84_DEFAULTS, n: 6000, seed: 7, eve: { fraction: f, strategy: biased ? 'likely' : 'random' }, source: biased ? 'biased' : 'fair', bias: 0.8, perBasis }, false),
    [f, biased, perBasis],
  );
  const share = r.keyLength ? r.eveKnows / r.keyLength : 0;
  const caught = r.abort;
  const win = share > 0.5 && !caught;
  function attack() {
    onTried(f);
    if (win) onHeist();
    onLog({ t: now(), game: 'be-eve', detail: `intercept ${pct(f, 0)}, ${biased ? 'biased QRNG' : 'healthy QRNG'}, per-basis ${perBasis ? 'on' : 'off'}`, result: `${pct(share, 0)} of key, QBER ${pct(r.qber, 1)}, ${win ? 'WIN' : caught ? 'caught' : 'undetected but under 50%'}` });
  }
  const W = 480, H = 210;
  const X = (v: number) => 30 + v * (W - 40);
  const Y = (v: number) => H - 20 - v * (H - 30);
  return (
    <div className="rounded-2xl border border-eve/40 bg-eve/5 p-5">
      <p className="hud text-eve">Game 5 · attack</p>
      <h3 className="mt-1 font-display text-3xl tracking-tight">Be Eve</h3>
      <p className="mt-1 text-sm text-text-2">
        Your goal: hold more than half of the key without pushing the QBER over 11%. Choose how many photons to intercept, then attack.
      </p>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <label className="block">
            <span className="flex justify-between text-sm text-text-2">
              <span>Photons you intercept</span>
              <span className="font-mono text-eve">{pct(f, 0)}</span>
            </span>
            <input type="range" min={0} max={1} step={0.05} value={f} onChange={(e) => setF(Number(e.target.value))} className="mt-2 w-full accent-[#FF6B6B]" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Toggle on={biased} onClick={() => setBiased(!biased)}>
              Alice&apos;s QRNG: {biased ? 'biased 80/20' : 'healthy 50/50'}
            </Toggle>
            <Toggle on={perBasis} onClick={() => setPerBasis(!perBasis)}>
              Bob checks each basis: {perBasis ? 'on' : 'off'}
            </Toggle>
          </div>
          <Meter label="Key you hold" value={share} limit={0.5} limitLabel="goal 50%" tone={share > 0.5 ? 'text-eve' : 'text-alice'} />
          <Meter label="QBER you cause (what Alice and Bob see)" value={r.qber} scale={0.4} limit={0.11} limitLabel="11% abort line" tone={caught ? 'text-break' : 'text-pass'} />
          <p className="font-mono text-[11px] text-text-3">QBER bar full = 40% · + basis {pct(r.qberZ, 1)} · × basis {pct(r.qberX, 1)} · 6,000 photons, seed 7</p>
          <Btn tone="red" onClick={attack}>
            Attack
          </Btn>
        </div>
        <div>
          <div className={`rounded-xl border p-4 ${win ? 'border-eve/60 bg-eve/15' : caught ? 'border-pass/50 bg-pass/10' : 'border-line bg-ink/50'}`}>
            <p className={`font-display text-2xl tracking-tight ${win ? 'text-eve' : caught ? 'text-pass' : 'text-text'}`}>
              {win ? 'You win: the key is yours.' : caught ? 'Caught: Alice and Bob abort.' : 'Undetected, but you hold too little.'}
            </p>
            <p className="mt-1 text-sm text-text-2">
              {win
                ? 'A biased QRNG lets you guess the basis, and nobody checks each basis on its own. Turn the per-basis check on, or fix the QRNG, and the heist dies.'
                : biased && caught
                  ? 'The per-basis check sees 0% in one basis and about 50% in the other. Your heist is visible even though the pooled QBER looks small.'
                  : 'Every photon you read in the wrong basis adds errors: on a healthy QRNG you learn about f/2 of the key while causing f/4 QBER. Above 22% of the key, you cross 11%.'}
            </p>
          </div>
          {!biased && (
            <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full" role="img" aria-label="Trade-off: key Eve holds against QBER she causes">
              <line x1={X(0)} x2={X(1)} y1={Y(0)} y2={Y(0)} stroke="#232A45" />
              <line x1={X(0)} x2={X(0)} y1={Y(0)} y2={Y(1)} stroke="#232A45" />
              <line x1={X(0)} x2={X(1)} y1={Y(0.11)} y2={Y(0.11)} stroke="#F5C26B" strokeDasharray="4 4" />
              <text x={X(1)} y={Y(0.11) - 4} fontSize="9" fill="#F5C26B" textAnchor="end" fontFamily="JetBrains Mono">11% QBER</text>
              <line x1={X(0)} x2={X(1)} y1={Y(0.5)} y2={Y(0.5)} stroke="#FF6B6B" strokeDasharray="4 4" opacity="0.6" />
              <text x={X(1)} y={Y(0.5) - 4} fontSize="9" fill="#FF6B6B" textAnchor="end" fontFamily="JetBrains Mono">goal: 50% of key</text>
              <polyline points={[0, 1].map((v) => `${X(v)},${Y(v / 2)}`).join(' ')} fill="none" stroke="#FF6B6B" strokeWidth="2" />
              <polyline points={[0, 1].map((v) => `${X(v)},${Y(v / 4)}`).join(' ')} fill="none" stroke="#5EE7F2" strokeWidth="2" />
              <circle cx={X(f)} cy={Y(share)} r="5" fill="#FF6B6B" />
              <circle cx={X(f)} cy={Y(r.qber)} r="5" fill="#5EE7F2" />
              <text x={X(0.02)} y={14} fontSize="9" fill="#A7AECB" fontFamily="JetBrains Mono">red: key you hold (≈ f/2) · cyan: QBER (≈ f/4)</text>
              <text x={X(0.5)} y={H - 4} fontSize="9" fill="#7C84A8" textAnchor="middle" fontFamily="JetBrains Mono">photons intercepted f</text>
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ the page */
export function PlayLab() {
  const [log, setLog] = useState<LogRow[]>([]);
  const [correct, setCorrect] = useState(0);
  const [tried, setTried] = useState<Set<number>>(new Set());
  const [heist, setHeist] = useState(false);
  const [sifter, setSifter] = useState(false);
  const [spotted, setSpotted] = useState(0);
  const [humanDone, setHumanDone] = useState(false);
  const add = (r: LogRow) => setLog((l) => [r, ...l]);
  const measured = log.filter((l) => l.game === 'measure').length;
  return (
    <Panel id="play" kicker="Play · six games · learn, detect, attack, test" title="Try to be Eve. You can’t steal the key without getting caught." tone="text-eve">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <Badge on={measured >= 10} label="Measurer" hint="10 photons measured" />
        <Badge on={sifter} label="Sifter" hint="a perfect sift as Bob" />
        <Badge on={spotted >= 3} label="Spy-spotter" hint="3 spies spotted" />
        <Badge on={correct >= 5} label="Spy-catcher" hint="5 right abort/accept calls" />
        <Badge on={tried.size >= 4} label="Failed Eve" hint="4 different attacks tried" />
        <Badge on={heist} label="Found the heist" hint="win with a biased QRNG" />
        <Badge on={humanDone} label="Out-randomed" hint="you against the QRNG" />
      </div>
      <p className="mt-3 text-xs text-text-3">Learn (1, 2), detect (3, 4), attack (5), then test your own randomness (6). Every badge you earn is logged for the CSV below.</p>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6">
        <MeasureGame onLog={add} />
        <BeBobGame onLog={add} onSifter={() => setSifter(true)} />
        <SpotSpyGame onLog={add} onSpotted={() => setSpotted((x) => x + 1)} />
        <AbortGame onLog={add} onCorrect={() => setCorrect((c) => c + 1)} />
        <EveGame onLog={add} onTried={(f) => setTried((s) => new Set(s).add(f))} onHeist={() => setHeist(true)} />
        <HumanRngGame onLog={add} onBeaten={() => setHumanDone(true)} />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Btn
          tone="plain"
          onClick={() => download(`qday_player_results_${Date.now()}.csv`, ['time,game,detail,result', ...log.map((l) => [l.t, l.game, `"${l.detail}"`, `"${l.result}"`].join(','))].join('\n'))}
          disabled={!log.length}
        >
          Export your results (CSV)
        </Btn>
        <p className="text-xs text-text-3">{log.length} moves logged. The CSV is our outside-user test data: ask a player, then export.</p>
      </div>
      <p className="mt-3 text-xs text-text-3">
        Game 1 uses your browser&apos;s random numbers; games 2 and 3 run the same seeded BB84 engine as Lab 01. Simulation.
      </p>
    </Panel>
  );
}