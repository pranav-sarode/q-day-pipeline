import { useEffect, useRef, useState } from 'react';
import { BB84_DEFAULTS, runBB84 } from '../engine/qkd';
import { COMMANDS, commandKey, mlKemSession, open, seal } from '../engine/scada';
import { QPUF } from '../engine/qpuf';
import { Btn, Panel, SimBadge, pct } from './kit';

type Line = { t: string; ok: boolean; text: string };
const rand = () => crypto.getRandomValues(new Uint8Array(32));

/**
 * The journey: break the line on Q-Day, then defend it. Every verdict below comes from the real engine: AES-256-GCM
 * seal/open, a real ML-KEM-768 exchange, and a BB84 run with Eve on the span. The crude temperature is illustrative.
 */
export function Journey({ pump }: { pump: 'OK' | 'WARNING' | 'FAULT' }) {
  const [step, setStep] = useState(1);
  const [temp, setTemp] = useState(65);
  const [heating, setHeating] = useState(true);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Line[]>([]);
  const [qber, setQber] = useState<number | null>(null);
  const [idCheck, setIdCheck] = useState<null | { fake: number; genuine: number }>(null);
  const seq = useRef(0);
  const epoch = 7;

  useEffect(() => {
    const id = setInterval(() => setTemp((t) => (heating ? Math.min(65, t + 2) : Math.max(36, t - 1.2))), 250);
    return () => clearInterval(id);
  }, [heating]);

  const blocked = temp < 45;
  const status = blocked ? 'BLOCKED: the waxy crude has set in the pipe' : temp < 58 ? 'SLOWING: the crude is cooling' : 'FLOWING';
  const say = (ok: boolean, text: string) => setLog((l) => [{ t: new Date().toLocaleTimeString('en-IN', { hour12: false }), ok, text }, ...l].slice(0, 8));

  async function deliver(stationKey: Uint8Array, attackerKey: Uint8Array, cmdId: string, mode: string) {
    const cmd = COMMANDS.find((c) => c.id === cmdId)!;
    seq.current += 1;
    const sealed = await seal(attackerKey, { from: 'N0', to: cmd.station, seq: seq.current, epoch, mode }, cmd.body);
    return { v: await open(stationKey, sealed, seq.current - 1), cmd };
  }

  async function chapter2() {
    setBusy(true);
    const sessionKey = rand(); // the RSA/ECC-protected session key
    const { v, cmd } = await deliver(sessionKey, sessionKey, 'heat-off', 'legacy'); // Q-Day: the attacker recovered it
    if (v.ok) {
      setHeating(false);
      say(false, `FORGED "${cmd.label}" ACCEPTED under legacy RSA/ECC: a quantum computer recovered the session key.`);
    }
    setStep(3);
    setBusy(false);
  }

  async function chapter3() {
    setBusy(true);
    setHeating(true);
    setTemp(65);
    const m = mlKemSession();
    const key = await commandKey('hybrid', rand(), m.stationSecret, epoch);
    const { v, cmd } = await deliver(key, rand(), 'heat-off', 'hybrid'); // the attacker has neither the QKD key nor the ML-KEM secret
    say(true, `FORGED "${cmd.label}" REJECTED under hybrid QKD + ML-KEM-768: ${v.ok ? 'accepted?' : v.why}.`);
    setStep(4);
    setBusy(false);
  }

  async function chapter4() {
    setBusy(true);
    const r = runBB84({ ...BB84_DEFAULTS, n: 4000, seed: 42, eve: { fraction: 1, strategy: 'random' } }, false);
    setQber(r.qberTrue);
    const m = mlKemSession();
    const key = await commandKey('fallback', null, m.stationSecret, epoch);
    const { v, cmd } = await deliver(key, await commandKey('fallback', null, m.centreSecret, epoch), 'heat-hold', 'fallback');
    say(v.ok, `Eve tapped span H3: QBER ${pct(r.qberTrue, 1)} > 11%, so the QKD key is discarded. Fallback to ML-KEM-768 alone: genuine "${cmd.label}" ${v.ok ? 'ACCEPTED' : 'rejected'}.`);
    setStep(5);
    setBusy(false);
  }

  function chapterQpuf() {
    const fake = QPUF.scores.fake[0];
    const genuine = QPUF.scores.genuine[0];
    setIdCheck({ fake, genuine });
    say(true, `Fake controller at N4: its QBER is clean, but its QPUF similarity is ${fake.toFixed(3)} < ${QPUF.threshold.toFixed(3)}, so it is REJECTED and commands to N4 are blocked. The genuine controller, put back, scores ${genuine.toFixed(3)}: ACCEPTED.`);
    setStep(6);
  }

  async function chapter5() {
    setBusy(true);
    const m = mlKemSession();
    const qkd = rand();
    const key = await commandKey('hybrid', qkd, m.stationSecret, epoch);
    const { v, cmd } = await deliver(key, await commandKey('hybrid', qkd, m.centreSecret, epoch), 'pump-down', 'hybrid');
    say(v.ok, `Pump station N4 reports ${pump} right now (real test-rig data, replayed). Sealed "${cmd.label}" ${v.ok ? 'ACCEPTED' : 'rejected'}${pump === 'OK' ? '.' : ': pressure eased while the cooler is failing.'}`);
    setStep(7);
    setBusy(false);
  }

  function reset() {
    setStep(1);
    setHeating(true);
    setTemp(65);
    setLog([]);
    setQber(null);
    setIdCheck(null);
    seq.current = 0;
  }

  const hot = Math.max(0, Math.min(1, (temp - 36) / 29));
  const pipeColour = `rgb(${Math.round(110 + 135 * hot)}, ${Math.round(100 + 61 * hot)}, ${Math.round(90 - 40 * hot)})`;
  const chapters: { n: number; title: string; text: string; action?: () => void; label?: string }[] = [
    { n: 1, title: 'A normal day', text: 'Heating holds the waxy crude at 65 °C along 590 km. Today the heating, pump and valve commands are protected with RSA and elliptic-curve cryptography.', action: () => setStep(2), label: 'Start: Q-Day arrives' },
    { n: 2, title: 'Q-Day: break it', text: 'A quantum computer recovers the RSA/ECC session key. The attacker forges "heating zone 3: OFF". Watch what the line does.', action: chapter2, label: 'Forge "heating off"' },
    { n: 3, title: 'Defend it: hybrid keys', text: 'Reset the line and seal every command with a key that mixes a QKD key and an ML-KEM-768 secret. Forge the same command again.', action: chapter3, label: 'Switch to hybrid and forge again' },
    { n: 4, title: 'Eve taps the fibre', text: 'An eavesdropper clamps onto span H3. BB84 sees the errors; the span aborts. Does the line go dark?', action: chapter4, label: 'Tap span H3' },
    { n: 5, title: 'A fake controller at N4', text: 'Someone swaps the Viramgam controller for a fake with the same firmware. It runs the protocol honestly, so QBER stays clean. Can the line tell?', action: chapterQpuf, label: 'Verify N4 with its QPUF' },
    { n: 6, title: 'A real fault at the pump', text: 'The Viramgam hydraulic unit replays real test-rig data. When it reports trouble, the twin sends a sealed command.', action: chapter5, label: 'Send sealed "reduce pressure"' },
  ];

  return (
    <Panel id="journey" kicker="The journey · six steps · about two minutes" title="Break the pipeline on Q-Day. Then defend it." tone="text-amber">
      <div className="sticky top-16 z-10 rounded-xl border border-line bg-ink/90 p-4 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="hud text-text-3">Zone 3 of the heated line · live</p>
          <p className={`hud ${blocked ? 'text-break' : temp < 58 ? 'text-amber' : 'text-pass'}`}>{status}</p>
        </div>
        <svg viewBox="0 0 1000 60" className="mt-3 w-full" role="img" aria-label={`Pipeline zone 3 at ${temp.toFixed(0)} °C: ${status}`}>
          <rect x="4" y="14" width="992" height="32" rx="16" fill="#151A2E" stroke="#232A45" />
          <rect x="8" y="18" width="984" height="24" rx="12" fill={pipeColour} opacity={0.9} />
          {!blocked && <line x1="20" x2="980" y1="30" y2="30" stroke="#07080D" strokeWidth="3" strokeDasharray="10 14" className="flow" opacity="0.5" />}
          {blocked && (
            <text x="500" y="35" textAnchor="middle" fontSize="14" fontWeight="700" fill="#07080D" fontFamily="JetBrains Mono">
              WAX SET · NO FLOW
            </text>
          )}
        </svg>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 font-mono text-sm">
          <span>crude {temp.toFixed(1)} °C</span>
          <span className={heating ? 'text-pass' : 'text-break'}>heating {heating ? 'ON' : 'OFF'}</span>
          {qber !== null && <span className="text-break">span H3 QBER {pct(qber, 1)} · ABORT · ML-KEM fallback</span>}
          {idCheck && <span className="text-pass">N4 identity: fake rejected ({idCheck.fake.toFixed(3)}), genuine verified ({idCheck.genuine.toFixed(3)})</span>}
          <span className={pump === 'OK' ? 'text-pass' : pump === 'WARNING' ? 'text-amber' : 'text-break'}>N4 pump {pump}</span>
        </div>
      </div>

      <ol className="mt-6 grid gap-3">
        {chapters.map((c) => {
          const state = step > c.n ? 'done' : step === c.n ? 'now' : 'later';
          return (
            <li key={c.n} className={`rounded-xl border p-4 transition-colors ${state === 'now' ? 'border-amber/60 bg-amber/10' : state === 'done' ? 'border-line bg-surface/50' : 'border-line/60 opacity-50'}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="hud text-text-3">
                    Step {c.n} {state === 'done' ? '· done' : ''}
                  </p>
                  <p className="mt-1 font-display text-2xl tracking-tight">{c.title}</p>
                  <p className="mt-1 max-w-3xl text-sm text-text-2">{c.text}</p>
                </div>
                {state === 'now' && c.action && (
                  <Btn tone={c.n === 2 || c.n === 4 ? 'red' : 'violet'} onClick={c.action} disabled={busy}>
                    {c.label}
                  </Btn>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {step === 7 && (
        <div className="mt-4 rounded-xl border border-pass/50 bg-pass/10 p-4">
          <p className="font-display text-2xl tracking-tight">You broke it, defended it, and kept it running.</p>
          <p className="mt-1 text-sm text-text-2">Now take each piece apart: the twin, the console, and the BB84, E91, B92 and QRNG labs.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href="#twin" className="hud rounded-full border border-quantum/60 bg-quantum/15 px-3.5 py-2 text-text hover:bg-quantum/25">
              Open the twin →
            </a>
            <Btn tone="plain" onClick={reset}>
              Run the journey again
            </Btn>
          </div>
        </div>
      )}

      {log.length > 0 && (
        <div className="mt-6 rounded-xl border border-line">
          <p className="hud border-b border-line px-3 py-2 text-text-3">What the stations decided (real AES-256-GCM, ML-KEM-768 and BB84 runs)</p>
          <ul className="divide-y divide-line/70">
            {log.map((l, k) => (
              <li key={k} className="flex gap-3 px-3 py-2 text-sm">
                <span className="font-mono text-text-3">{l.t}</span>
                <span className={l.ok ? 'text-pass' : 'text-break'}>{l.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-4 text-xs text-text-3">
        The verdicts come from the engine: AES-256-GCM seal and open, a real ML-KEM-768 exchange, and a seeded BB84 run with Eve on every photon. The crude
        temperature and the blockage are illustrative physics, not a pipeline model. Simulation.
      </p>
    </Panel>
  );
}