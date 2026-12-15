import { useEffect, useMemo, useRef, useState } from 'react';
import { BB84_DEFAULTS, E91_DEFAULTS, runBB84, runE91, theoryBB84 } from '../engine/qkd';
import { HOPS, cliffKm, formatRate, linkModel } from '../engine/network';
import { type TempSeries, fetchBarmer, sampleSeries } from '../engine/drift';
import { Btn, Panel, Toggle, pct } from './kit';

const rnd = () => Math.floor(Math.random() * 1e6);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const Card = ({ tone, kicker, title, intro, children }: { tone: string; kicker: string; title: string; intro: string; children: React.ReactNode }) => (
  <div className={`rounded-2xl border p-5 ${tone}`}>
    <p className="hud text-text-3">{kicker}</p>
    <h3 className="mt-1 font-display text-3xl tracking-tight">{title}</h3>
    <p className="mt-1 max-w-3xl text-sm text-text-2">{intro}</p>
    <div className="mt-4">{children}</div>
  </div>
);

/* ------------------------------------------------------------------ 1. place the trusted nodes */
const LINE = 591;
export function NodePlacer() {
  const cliff = useMemo(() => cliffKm('BB84'), []);
  const [nodes, setNodes] = useState<number[]>([300]);
  const drag = useRef<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const X0 = 40, X1 = 960;
  const xOf = (km: number) => X0 + (km / LINE) * (X1 - X0);
  const kmOf = (clientX: number) => {
    const r = svg.current!.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * 1000;
    return Math.max(5, Math.min(LINE - 5, ((x - X0) / (X1 - X0)) * LINE));
  };
  const all = [0, ...[...nodes].sort((a, b) => a - b), LINE];
  const spans = all.slice(1).map((km, i) => ({ from: all[i], to: km, L: km - all[i], rate: linkModel('BB84', km - all[i]).rate }));
  const lit = spans.every((s) => s.rate > 0);
  const bottleneck = Math.min(...spans.map((s) => s.rate));
  const best = Math.ceil(LINE / cliff) - 1;
  const twin = Math.min(...HOPS.map((h) => linkModel(h.protocol, h.km).rate));
  return (
    <Card tone="border-amber/40 bg-amber/5" kicker="Mission 1 · design" title="Place the trusted nodes" intro={`One BB84 link goes dark past about ${cliff.toFixed(0)} km. Click the line to add a trusted node, drag to move it, and light all 591 km with as few nodes as you can. Every node is also a place to attack.`}>
      <svg
        ref={svg}
        viewBox="0 0 1000 150"
        className="w-full touch-none select-none"
        onPointerMove={(e) => {
          if (drag.current === null) return;
          const k = kmOf(e.clientX);
          setNodes((n) => n.map((v, i) => (i === drag.current ? k : v)));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerLeave={() => (drag.current = null)}
        role="img"
        aria-label="The line from Barmer to Salaya with your trusted nodes"
      >
        <rect x={X0} y={58} width={X1 - X0} height={34} fill="transparent" className="cursor-copy" onPointerDown={(e) => setNodes((n) => (n.length < 9 ? [...n, kmOf(e.clientX)] : n))} />
        {spans.map((s, i) => (
          <g key={i} pointerEvents="none">
            <line x1={xOf(s.from)} x2={xOf(s.to)} y1={75} y2={75} stroke={s.rate > 0 ? '#5EE3A1' : '#FF6B6B'} strokeWidth={s.rate > 0 ? 6 : 4} strokeDasharray={s.rate > 0 ? undefined : '8 6'} opacity={0.9} />
            <text x={(xOf(s.from) + xOf(s.to)) / 2} y={52} fontSize="13" textAnchor="middle" fill={s.rate > 0 ? '#5EE3A1' : '#FF6B6B'} fontFamily="JetBrains Mono">
              {s.L.toFixed(0)} km
            </text>
            <text x={(xOf(s.from) + xOf(s.to)) / 2} y={108} fontSize="11" textAnchor="middle" fill="#A7AECB" fontFamily="JetBrains Mono">
              {s.rate > 0 ? formatRate(s.rate) : 'dark'}
            </text>
          </g>
        ))}
        {[0, LINE].map((km) => (
          <g key={km} pointerEvents="none">
            <circle cx={xOf(km)} cy={75} r={12} fill="#07080D" stroke="#8B7CFF" strokeWidth={3} />
            <text x={xOf(km)} y={135} fontSize="12" textAnchor="middle" fill="#EDEFF7">
              {km === 0 ? 'Barmer' : 'Salaya'}
            </text>
          </g>
        ))}
        {nodes.map((km, i) => (
          <g key={i} className="cursor-grab" onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = i; }}>
            <circle cx={xOf(km)} cy={75} r={13} fill="#151A2E" stroke="#F5C26B" strokeWidth={3} />
            <text x={xOf(km)} y={79} fontSize="10" textAnchor="middle" fill="#F5C26B" fontFamily="JetBrains Mono" pointerEvents="none">
              T{i + 1}
            </text>
            <text x={xOf(km)} y={135} fontSize="11" textAnchor="middle" fill="#7C84A8" fontFamily="JetBrains Mono" pointerEvents="none">
              {km.toFixed(0)}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Btn tone="plain" onClick={() => setNodes((n) => n.slice(0, -1))} disabled={!nodes.length}>
          Remove last node
        </Btn>
        <Btn tone="plain" onClick={() => setNodes([])}>
          Clear
        </Btn>
        <Btn tone="plain" onClick={() => setNodes([197, 394])}>
          Show the minimum
        </Btn>
      </div>
      <div className={`mt-4 rounded-xl border p-4 ${lit ? 'border-pass/50 bg-pass/10' : 'border-break/50 bg-break/10'}`}>
        <p className={`font-display text-2xl tracking-tight ${lit ? 'text-pass' : 'text-break'}`}>
          {lit ? `Lit with ${nodes.length} trusted node${nodes.length === 1 ? '' : 's'}.` : `${spans.filter((s) => s.rate === 0).length} span${spans.filter((s) => s.rate === 0).length > 1 ? 's' : ''} dark: no key there.`}
        </p>
        <p className="mt-1 text-sm text-text-2">
          {lit
            ? `Slowest span: ${formatRate(bottleneck)}. The fewest possible is ${best}. The twin uses 6, at existing installations about every 90 km: its slowest span makes ${formatRate(twin)}, ${Math.round(twin / Math.max(bottleneck, 1))}× faster, at the price of more nodes to trust.`
            : `Every span must be shorter than about ${cliff.toFixed(0)} km: past that, dark counts swamp the photons and the QBER passes 11%.`}
        </p>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ 2. be Alice */
export function BeAlice() {
  const [word, setWord] = useState('PUMP');
  const [eve, setEve] = useState(false);
  const [nonce, setNonce] = useState(0);
  const res = useMemo(() => {
    const bytes = [...word.slice(0, 8)].map((c) => c.charCodeAt(0) & 0x7f);
    const msg = bytes.flatMap((b) => [...b.toString(2).padStart(8, '0')].map(Number));
    let r = runBB84({ ...BB84_DEFAULTS, n: Math.max(600, msg.length * 7), seed: rnd(), channel: { noise: 0, drift: 0 }, eve: { fraction: eve ? 1 : 0, strategy: 'random' } }, true);
    if (r.aliceKey.length < msg.length) r = runBB84({ ...r.config, n: msg.length * 12 }, true);
    const cipher = msg.map((b, i) => b ^ r.aliceKey[i]);
    const plain = cipher.map((b, i) => b ^ r.bobKey[i]);
    const read = Array.from({ length: bytes.length }, (_, k) => parseInt(plain.slice(8 * k, 8 * k + 8).join(''), 2));
    return { r, msg, cipher, read, bytes };
  }, [word, eve, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const bad = res.read.filter((c, i) => c !== res.bytes[i]).length;
  return (
    <Card tone="border-alice/40 bg-alice/5" kicker="Mission 2 · send" title="Be Alice: send a word" intro="Type a short command. BB84 makes a key, your word is XORed with it (a one-time pad) and sent; Bob decrypts it with his copy of the key. Turn Eve on and watch what reaches the pump station.">
      <div className="flex flex-wrap items-center gap-3">
        <input value={word} maxLength={8} onChange={(e) => setWord(e.target.value.replace(/[^\x20-\x7e]/g, '').toUpperCase())} className="w-40 rounded-lg border border-line bg-ink px-3 py-2 font-mono text-lg uppercase tracking-widest text-alice" aria-label="Your word" />
        <Toggle on={eve} onClick={() => setEve(!eve)}>
          Eve on the line: {eve ? 'yes' : 'no'}
        </Toggle>
        <Btn tone="violet" onClick={() => setNonce((x) => x + 1)}>
          Send again
        </Btn>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-line p-3">
          <p className="text-xs text-text-3">Alice sends</p>
          <p className="mt-1 font-mono text-2xl tracking-widest text-alice">{word || '…'}</p>
          <p className="mt-1 break-all font-mono text-[10px] text-text-3">{res.msg.join('')}</p>
        </div>
        <div className="rounded-xl border border-line p-3">
          <p className="text-xs text-text-3">On the fibre (encrypted)</p>
          <p className="mt-1 break-all font-mono text-[11px] text-quantum">{res.cipher.join('')}</p>
          <p className="mt-1 font-mono text-[10px] text-text-3">
            key from {res.r.sent} photons · QBER {pct(res.r.qber, 1)}
          </p>
        </div>
        <div className={`rounded-xl border p-3 ${bad ? 'border-break/60 bg-break/10' : 'border-pass/50 bg-pass/10'}`}>
          <p className="text-xs text-text-3">Bob reads</p>
          <p className="mt-1 font-mono text-2xl tracking-widest">
            {res.read.map((c, i) => (
              <span key={i} className={c === res.bytes[i] ? 'text-bob' : 'text-break'}>
                {c >= 32 && c < 127 ? String.fromCharCode(c) : '·'}
              </span>
            ))}
          </p>
          <p className={`mt-1 text-xs ${bad ? 'text-break' : 'text-pass'}`}>{bad ? `${bad} letter${bad > 1 ? 's' : ''} garbled` : 'Exactly what Alice sent.'}</p>
        </div>
      </div>
      <p className="mt-3 text-sm text-text-2">
        {res.r.abort
          ? `With Eve on, the QBER is ${pct(res.r.qber, 1)}: Alice and Bob would abort before using this key. Sent anyway, Eve's errors garble the command.`
          : 'No Eve and, in this mission, no channel noise: the two keys match exactly, so the one-time pad decrypts perfectly. Real links add error correction for noise; it is left out here so Eve’s errors stay visible.'}
      </p>
    </Card>
  );
}

/* ------------------------------------------------------------------ 3. Bell's game */
const Eq = (x: number, y: number) => Math.cos((2 * (x - y) * Math.PI) / 180);
const Ec = (x: number, y: number) => 1 - (2 * Math.min(90, Math.abs(x - y))) / 90;
function sampled(a: number, a2: number, b: number, b2: number, n = 1500) {
  const one = (x: number, y: number) => {
    const p = Math.cos(((x - y) * Math.PI) / 180) ** 2;
    let same = 0;
    for (let i = 0; i < n; i++) if (Math.random() < p) same++;
    return (2 * same - n) / n;
  };
  return one(a, b) - one(a, b2) + one(a2, b) + one(a2, b2);
}
export function BellGame() {
  const [ang, setAng] = useState({ a: 0, a2: 30, b: 10, b2: 60 });
  const [shots, setShots] = useState(0);
  const sQ = Eq(ang.a, ang.b) - Eq(ang.a, ang.b2) + Eq(ang.a2, ang.b) + Eq(ang.a2, ang.b2);
  const sC = Ec(ang.a, ang.b) - Ec(ang.a, ang.b2) + Ec(ang.a2, ang.b) + Ec(ang.a2, ang.b2);
  const sS = useMemo(() => sampled(ang.a, ang.a2, ang.b, ang.b2), [ang, shots]); // eslint-disable-line react-hooks/exhaustive-deps
  const x = (s: number) => `${Math.max(0, Math.min(100, ((s + 0.5) / 3.5) * 100))}%`;
  const sliders: [keyof typeof ang, string, string][] = [
    ['a', 'Alice, setting 1', 'accent-[#6CA8FF]'],
    ['a2', 'Alice, setting 2', 'accent-[#6CA8FF]'],
    ['b', 'Bob, setting 1', 'accent-[#5EE3A1]'],
    ['b2', 'Bob, setting 2', 'accent-[#5EE3A1]'],
  ];
  return (
    <Card tone="border-quantum/40 bg-quantum/5" kicker="Mission 3 · beat physics" title="Bell's game: push S past 2" intro="Choose four analyser angles. S = E(a,b) − E(a,b′) + E(a′,b) + E(a′,b′). Anything classical, even with hidden instructions in every pair, stops at 2. Entangled pairs can do better. How far can you push them?">
      <div className="grid gap-4 md:grid-cols-2">
        {sliders.map(([k, label, acc]) => (
          <label key={k} className="block">
            <span className="flex justify-between text-sm text-text-2">
              <span>{label}</span>
              <span className="font-mono">{ang[k]}°</span>
            </span>
            <input type="range" min={0} max={90} step={2.5} value={ang[k]} onChange={(e) => setAng({ ...ang, [k]: Number(e.target.value) })} className={`mt-1 w-full ${acc}`} />
          </label>
        ))}
      </div>
      <div className="relative mt-6 h-12 rounded-lg border border-line bg-ink">
        {[
          [2, 'classical limit 2', '#F5C26B'],
          [2 * Math.SQRT2, '2√2 ≈ 2.83', '#8B7CFF'],
        ].map(([v, l, c]) => (
          <div key={l as string} className="absolute inset-y-0" style={{ left: x(v as number) }}>
            <div className="h-full w-0.5" style={{ background: c as string }} />
            <span className="absolute -top-5 -translate-x-1/2 whitespace-nowrap font-mono text-[10px]" style={{ color: c as string }}>
              {l as string}
            </span>
          </div>
        ))}
        <div className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-quantum shadow-[0_0_20px_rgb(139_124_255)] transition-[left] duration-300" style={{ left: x(sQ) }} title="quantum" />
        <div className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber transition-[left] duration-300" style={{ left: x(sC) }} title="classical" />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {[
          ['Entangled pairs (theory)', sQ, 'text-quantum'],
          ['Entangled, 1,500 pairs per setting', sS, 'text-quantum'],
          ['Best classical model', sC, 'text-amber'],
        ].map(([l, v, c]) => (
          <div key={l as string} className="rounded-lg border border-line p-3">
            <p className="text-xs text-text-3">{l as string}</p>
            <p className={`font-mono text-2xl ${c}`}>S = {(v as number).toFixed(3)}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn tone="plain" onClick={() => setShots((s) => s + 1)}>
          Measure again
        </Btn>
        <Btn tone="violet" onClick={() => setAng({ a: 0, a2: 45, b: 22.5, b2: 67.5 })}>
          Use the E91 angles
        </Btn>
      </div>
      <p className={`mt-3 text-sm ${sQ > 2 ? 'text-pass' : 'text-text-2'}`}>
        {sQ > 2.8
          ? 'Tsirelson’s bound: 2√2 is the most quantum physics allows. These are the angles our E91 span uses; Eve breaks the entanglement and drags S back below 2.'
          : sQ > 2
            ? 'You beat every classical model. Keep going: the maximum is 2√2.'
            : 'Still classical territory. Try spreading the four angles 22.5° apart.'}
      </p>
    </Card>
  );
}

/* ------------------------------------------------------------------ 4. noise or Eve? */
export function NoiseOrEve() {
  const [series, setSeries] = useState<TempSeries>(sampleSeries);
  useEffect(() => {
    fetchBarmer().then(setSeries).catch(() => undefined);
  }, []);
  const make = () => {
    const mean = series.temps.reduce((a, b) => a + b, 0) / series.temps.length;
    const hour = Math.floor(Math.random() * series.temps.length);
    const drift = 1.5 * (series.temps[hour] - mean);
    const eve = pick([0, 0, 0.15, 0.3]);
    const r = runBB84({ ...BB84_DEFAULTS, n: 3000, seed: rnd(), channel: { noise: 0.02, drift }, eve: { fraction: eve, strategy: 'random' } }, false);
    return { hour, temp: series.temps[hour], time: series.times[hour], drift, eve, r, expected: theoryBB84(0, 0.02, drift) };
  };
  const [c, setC] = useState(make);
  const [guess, setGuess] = useState<'noise' | 'eve' | null>(null);
  const [score, setScore] = useState({ right: 0, played: 0 });
  useEffect(() => setC(make()), [series]); // eslint-disable-line react-hooks/exhaustive-deps
  const truth = c.eve > 0 ? 'eve' : 'noise';
  function decide(g: 'noise' | 'eve') {
    if (guess) return;
    setGuess(g);
    setScore((s) => ({ right: s.right + (g === truth ? 1 : 0), played: s.played + 1 }));
  }
  return (
    <Card tone="border-break/40 bg-break/5" kicker="Mission 4 · investigate" title="Noise or Eve?" intro="A desert span reports an odd QBER. Heat twists the fibre's polarisation; so does an eavesdropper. Use the clues to rule.">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['Barmer air temperature', `${c.temp.toFixed(1)} °C`, series.source === 'open-meteo' ? 'real, Open-Meteo' : 'offline sample'],
          ['When', c.time.replace('T', ' '), 'local time'],
          ['Heat alone would give', pct(c.expected, 1), `drift ${c.drift.toFixed(1)}° + 2% noise`],
          ['Observed QBER', pct(c.r.qber, 1), `+ ${pct(c.r.qberZ, 1)} · × ${pct(c.r.qberX, 1)}`],
        ].map(([l, v, n]) => (
          <div key={l} className="rounded-lg border border-line p-3">
            <p className="text-xs text-text-3">{l}</p>
            <p className="mt-1 font-mono text-xl">{v}</p>
            <p className="text-[11px] text-text-3">{n}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Btn tone="violet" onClick={() => decide('noise')} disabled={!!guess}>
          It&apos;s the heat
        </Btn>
        <Btn tone="red" onClick={() => decide('eve')} disabled={!!guess}>
          It&apos;s Eve
        </Btn>
        <span className="self-center font-mono text-xs text-text-3">
          score {score.right} / {score.played}
        </span>
      </div>
      {guess && (
        <div className={`mt-4 rounded-xl border p-4 ${guess === truth ? 'border-pass/50 bg-pass/10' : 'border-break/50 bg-break/10'}`}>
          <p className={`font-display text-2xl ${guess === truth ? 'text-pass' : 'text-break'}`}>{guess === truth ? 'Correct ruling.' : 'Wrong ruling.'}</p>
          <p className="mt-1 text-sm text-text-2">
            {truth === 'eve'
              ? `Eve was on ${pct(c.eve, 0)} of the photons: ${c.r.errEve} errors from her, ${c.r.errNoise} from heat and noise. The observed QBER sat above what the temperature explains.`
              : `Only heat: all ${c.r.errNoise} errors came from drift and noise, close to the ${pct(c.expected, 1)} the temperature predicts.`}{' '}
            A real link can&apos;t see the cause, so it charges everything to Eve and aborts above 11%.
          </p>
          <div className="mt-3">
            <Btn tone="plain" onClick={() => { setC(make()); setGuess(null); }}>
              Next case
            </Btn>
          </div>
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ 5. protect the pipeline campaign */
type Level = { hop: (typeof HOPS)[number]; noise: number; eve: number; qber: number; S: number | null; abort: boolean };
function level(i: number): Level {
  const hop = HOPS[i];
  const noise = pick([0.01, 0.02, 0.04, 0.06]);
  const eve = Math.random() < 0.45 ? pick([0.3, 0.6, 1]) : 0;
  if (hop.protocol === 'E91') {
    const r = runE91({ ...E91_DEFAULTS, n: 6000, seed: rnd(), channel: { noise, drift: 0 }, eveFraction: eve }, false);
    return { hop, noise, eve, qber: r.qber, S: r.S, abort: r.alarm };
  }
  const r = runBB84({ ...BB84_DEFAULTS, n: 3000, seed: rnd(), channel: { noise, drift: 0 }, eve: { fraction: eve, strategy: 'random' } }, false);
  return { hop, noise, eve, qber: r.qber, S: null, abort: r.abort };
}
export function Campaign() {
  const [at, setAt] = useState(0);
  const [lv, setLv] = useState<Level>(() => level(0));
  const [lives, setLives] = useState(3);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [cleared, setCleared] = useState<boolean[]>(HOPS.map(() => false));
  const won = cleared.every(Boolean);
  const over = lives <= 0;
  function choose(c: 'accept' | 'abort') {
    if (msg || won || over) return;
    if (c === 'accept' && !lv.abort) {
      setCleared((x) => x.map((v, i) => (i === at ? true : v)));
      setMsg({ ok: true, text: `Span ${lv.hop.id} secured: keys flow from ${lv.hop.from} to ${lv.hop.to}.${lv.eve ? ` Eve was on ${pct(lv.eve, 0)} of the photons, but under the limit privacy amplification removes what she learned.` : ''}` });
    } else if (c === 'abort' && lv.abort) {
      setMsg({ ok: true, text: `Good abort on ${lv.hop.id}${lv.eve ? `: Eve was on ${pct(lv.eve, 0)} of the photons` : ': only noise this time, but a real link cannot tell'}. The span re-keys.` });
    } else if (c === 'accept') {
      setLives((l) => l - 1);
      setMsg({ ok: false, text: `ALARM: you accepted a key Eve could read. A forged "pump P2: 82% speed" reached Viramgam. ${lives - 1} ${lives - 1 === 1 ? 'life' : 'lives'} left.` });
    } else {
      setMsg({ ok: false, text: `You threw away a safe key on ${lv.hop.id}. The span stays dark this round; try again.` });
    }
  }
  function next() {
    const n = cleared.findIndex((v) => !v);
    const i = n < 0 ? at : n;
    setAt(i);
    setLv(level(i));
    setMsg(null);
  }
  function restart() {
    setCleared(HOPS.map(() => false));
    setLives(3);
    setAt(0);
    setLv(level(0));
    setMsg(null);
  }
  return (
    <Card tone="border-pass/40 bg-pass/5" kicker="Mission 5 · campaign" title="Protect the pipeline" intro="Secure every span from Barmer to Salaya. Each level is one real run on that span: read the report, then accept the key or abort. Accept a key Eve can read and a forged pump command gets through. Three lives.">
      <div className="flex items-center gap-1">
        {HOPS.map((h, i) => (
          <div key={h.id} className="flex-1">
            <div className={`h-2.5 rounded-full transition-colors ${cleared[i] ? 'bg-pass' : i === at && !won ? 'animate-pulse bg-amber' : 'bg-line'}`} />
            <p className={`mt-1 text-center font-mono text-[10px] ${cleared[i] ? 'text-pass' : 'text-text-3'}`}>{h.id}</p>
          </div>
        ))}
        <span className="ml-3 font-mono text-sm text-break">{'♥'.repeat(Math.max(0, lives))}</span>
      </div>
      {!won && !over && (
        <div className="mt-4 rounded-xl border border-line bg-ink/60 p-4">
          <p className="hud text-text-3">
            Level {at + 1} of {HOPS.length} · span {lv.hop.id} · {lv.hop.from} → {lv.hop.to} · {lv.hop.km} km · {lv.hop.protocol}
          </p>
          <p className="mt-2 font-mono text-3xl">
            {lv.S !== null ? `S = ${lv.S.toFixed(2)} · ` : ''}QBER {pct(lv.qber, 1)}
          </p>
          <p className="mt-1 text-xs text-text-3">{lv.S !== null ? 'E91: alarm if S ≤ 2.5 or QBER above 11%.' : 'BB84: abort above 11% (or in either basis).'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn tone="violet" onClick={() => choose('accept')} disabled={!!msg}>
              Accept the key
            </Btn>
            <Btn tone="red" onClick={() => choose('abort')} disabled={!!msg}>
              Abort
            </Btn>
          </div>
        </div>
      )}
      {msg && (
        <div className={`mt-4 rounded-xl border p-4 ${msg.ok ? 'border-pass/50 bg-pass/10' : 'border-break/50 bg-break/10'}`}>
          <p className={`text-sm ${msg.ok ? 'text-pass' : 'text-break'}`}>{msg.text}</p>
          {!won && !over && (
            <div className="mt-3">
              <Btn tone="plain" onClick={next}>
                {cleared.filter(Boolean).length && msg.ok && !lv.abort ? 'Next span' : 'Run the span again'}
              </Btn>
            </div>
          )}
        </div>
      )}
      {(won || over) && (
        <div className={`mt-4 rounded-xl border p-4 ${won ? 'border-pass/60 bg-pass/15' : 'border-break/60 bg-break/15'}`}>
          <p className="font-display text-3xl tracking-tight">{won ? 'Pipeline protected: all 7 spans keyed.' : 'Game over: too many forged commands got through.'}</p>
          <div className="mt-3">
            <Btn tone="violet" onClick={restart}>
              Play the campaign again
            </Btn>
          </div>
        </div>
      )}
    </Card>
  );
}

export function MissionsPage() {
  return (
    <Panel id="missions" kicker="Missions · five challenges on the real line" title="Design it, send on it, test physics, investigate, protect it." tone="text-amber">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <NodePlacer />
        <BeAlice />
        <BellGame />
        <NoiseOrEve />
        <Campaign />
      </div>
      <p className="mt-4 text-xs text-text-3">Every mission runs the same seeded engine as the labs (fresh seeds per round). Bell&apos;s game samples pairs in your browser; Noise or Eve uses real Barmer temperatures when Open-Meteo is reachable. Simulation.</p>
    </Panel>
  );
}