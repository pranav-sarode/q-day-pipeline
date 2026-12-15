import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BASIS_ANGLE,
  BASIS_SYMBOL,
  BB84_DEFAULTS,
  B92_DEFAULTS,
  E91_DEFAULTS,
  type BasisSource,
  type EveStrategy,
  runB92,
  runBB84,
  runE91,
  theoryBB84,
  theoryBiased,
  theoryS,
} from '../engine/qkd';
import { QISKIT } from '../engine/qiskit';
import { QRNG_DEFAULTS, type QrngSource, generateBits, minEntropy, ones, parseBits, runChecks, toeplitzExtract, vonNeumann } from '../engine/qrng';
import { STUDY_DEFAULTS, type PointSummary, type StudyRow, runPoint, summarise, toCsv } from '../engine/study';
import { Assumptions, Btn, NumberField, Note, Panel, Questions, Select, Slider, Stats, Toggle, Verdict, download, pct, polSymbol, qberTone } from './kit';
import { PhotonScene, type PhotonEvent } from '../three/PhotonScene';
import { E91Scene, type PairEvent } from '../three/E91Scene';
import { QrngScene } from '../three/QrngScene';
import { StudyScene } from '../three/StudyScene';
import { theoryBB84 as theoryCell } from '../engine/qkd';

const N_OPTIONS = [1000, 2000, 10000].map((v) => ({ value: v, label: v.toLocaleString('en') + ' photons' }));
const SOURCES: { value: BasisSource; label: string }[] = [
  { value: 'fair', label: 'Healthy QRNG (50/50 bases)' },
  { value: 'biased', label: 'Biased QRNG (bases lean one way)' },
  { value: 'predictable', label: 'Clock-seeded generator (predictable)' },
];
const STRATEGIES: { value: EveStrategy; label: string }[] = [
  { value: 'random', label: 'Random basis (textbook)' },
  { value: 'likely', label: 'Likely basis (exploits bias)' },
  { value: 'predict', label: 'Predicts the bases (replays the clock seed)' },
];

/* ================================================================== BB84 */

export function BB84Lab() {
  const [n, setN] = useState(2000);
  const [seed, setSeed] = useState(42);
  const [noise, setNoise] = useState(0);
  const [drift, setDrift] = useState(0);
  const [eve, setEve] = useState(0);
  const [strategy, setStrategy] = useState<EveStrategy>('random');
  const [source, setSource] = useState<BasisSource>('fair');
  const [bias, setBias] = useState(0.8);
  const [perBasis, setPerBasis] = useState(true);
  const [shown, setShown] = useState(12);
  const [stepI, setStepI] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);

  const cfg = { ...BB84_DEFAULTS, n, seed, channel: { noise, drift }, eve: { fraction: eve, strategy }, source, bias, perBasis };
  const r = useMemo(() => runBB84(cfg), [n, seed, noise, drift, eve, strategy, source, bias, perBasis]); // eslint-disable-line react-hooks/exhaustive-deps
  const expected = source === 'biased' && strategy === 'likely' && eve === 1 ? theoryBiased(bias).qber : strategy === 'random' ? theoryBB84(eve, noise, drift) : null;

  function moment(kind: 'clean' | 'eve' | 'biased' | 'predict') {
    setShown(12);
    setStepI(null);
    if (kind === 'clean') {
      setNoise(0); setDrift(0); setEve(0); setStrategy('random'); setSource('fair');
    } else if (kind === 'eve') {
      setNoise(0); setDrift(0); setEve(1); setStrategy('random'); setSource('fair');
    } else if (kind === 'biased') {
      setNoise(0); setDrift(0); setEve(1); setStrategy('likely'); setSource('biased'); setBias(0.8); setN(10000);
    } else {
      setNoise(0); setDrift(0); setEve(1); setStrategy('predict'); setSource('predictable'); setN(10000);
    }
  }

  const rows = r.photons.slice(0, shown);
  const winStart = Math.max(0, shown - 12);
  const events = useMemo<PhotonEvent[]>(
    () =>
      r.photons.slice(winStart, shown).map((p) => ({
        i: p.i,
        sent: p.sent,
        tapped: p.tapped,
        eveAngle: p.tapped && p.eBasis !== -1 ? BASIS_ANGLE[p.eBasis] : null,
        resent: p.tapped && p.eBasis !== -1 && p.eBit !== -1 ? BASIS_ANGLE[p.eBasis] + 90 * p.eBit : null,
        bobAngle: BASIS_ANGLE[p.bBasis],
        outcome: p.bBit,
        kept: p.sifted,
        error: p.error,
        tile: p.sifted ? String(p.bBit) : '',
        caption: `photon ${p.i + 1}: Alice bit ${p.aBit}, basis ${BASIS_SYMBOL[p.aBasis]}, sends ${polSymbol(p.sent)} → Bob basis ${BASIS_SYMBOL[p.bBasis]}`,
      })),
    [r, winStart, shown],
  );
  return (
    <Panel id="lab-bb84" kicker="Lab 01 · hop H1, Barmer to installation A · BB84" title="BB84: bits, bases, photons, sifting, key">
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => moment('clean')}>Clean line</Btn>
        <Btn tone="red" onClick={() => moment('eve')}>Eve taps every photon</Btn>
        <Btn tone="violet" onClick={() => moment('biased')}>Moment: biased QRNG hides Eve</Btn>
        <Btn tone="violet" onClick={() => moment('predict')}>Predictable bases</Btn>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="Photons sent" value={n} options={N_OPTIONS} onChange={setN} />
        <NumberField label="Seed" value={seed} onChange={setSeed} />
        <Slider label="Channel noise p (depolarising)" value={noise} min={0} max={0.2} step={0.01} onChange={setNoise} show={(v) => pct(v, 0)} />
        <Slider label="Polarisation drift" value={drift} min={0} max={30} step={1} onChange={setDrift} show={(v) => `${v}°`} />
        <Slider label="Eve intercepts" value={eve} min={0} max={1} step={0.05} onChange={setEve} show={(v) => pct(v, 0)} />
        <Select label="Eve's basis choice" value={strategy} options={STRATEGIES} onChange={setStrategy} />
        <Select label="Where the bases come from" value={source} options={SOURCES} onChange={setSource} />
        {source === 'biased' ? (
          <Slider label="Bias towards the rectilinear basis" value={bias} min={0.5} max={0.95} step={0.05} onChange={setBias} show={(v) => pct(v, 0)} />
        ) : (
          <div className="flex items-end">
            <Toggle on={perBasis} onClick={() => setPerBasis(!perBasis)}>
              Per-basis QBER check {perBasis ? 'on' : 'off'}
            </Toggle>
          </div>
        )}
      </div>
      {source === 'biased' && (
        <div className="mt-3">
          <Toggle on={perBasis} onClick={() => setPerBasis(!perBasis)}>
            Per-basis QBER check {perBasis ? 'on' : 'off'}
          </Toggle>
        </div>
      )}

      <div className="mt-6">
        <PhotonScene events={events} mode="bb84" focus={stepI === null ? null : stepI - winStart} onIndex={(k) => setActive(winStart + k)} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Btn tone="violet" onClick={() => { const next = Math.min(r.photons.length, shown + 1); setShown(next); setStepI(next - 1); }}>
            Step: next photon
          </Btn>
          {stepI !== null && (
            <Btn tone="plain" onClick={() => setStepI(null)}>
              Auto-play
            </Btn>
          )}
          <p className="text-xs text-text-3">
            {stepI === null ? 'Playing the photons in the table on a loop; the row in flight is highlighted.' : `Step mode: photon ${stepI + 1} only, highlighted in the table. Step again for the next, or Auto-play to loop.`}
          </p>
        </div>
      </div>
      <div className="mt-6 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-elevated/60 text-[11px] text-text-3">
            <tr>
              {['#', 'Alice bit', 'Alice basis', 'Photon', 'Eve', 'Bob basis', 'Bob bit', 'Kept?', 'Result'].map((h) => (
                <th key={h} className="px-3 py-2 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono">
            {rows.map((p) => (
              <tr key={p.i} className={`border-t border-line/70 transition-colors duration-300 ${p.i === active ? (p.sifted && p.error ? 'bg-break/25' : 'bg-quantum/20') : ''}`}>
                <td className="px-3 py-1.5 text-text-3">{p.i === active ? '▶ ' : ''}{p.i + 1}</td>
                <td className="px-3 py-1.5 text-alice">{p.aBit}</td>
                <td className="px-3 py-1.5 text-alice">{BASIS_SYMBOL[p.aBasis]}</td>
                <td className="px-3 py-1.5 text-lg leading-none text-alice" title={`${p.sent}°`}>
                  {polSymbol(p.sent)}
                </td>
                <td className="px-3 py-1.5 text-eve">{p.tapped ? `Eve: ${BASIS_SYMBOL[p.eBasis as 0 | 1]} read ${p.eBit}` : '—'}</td>
                <td className="px-3 py-1.5 text-bob">{BASIS_SYMBOL[p.bBasis]}</td>
                <td className="px-3 py-1.5 text-bob">{p.bBit}</td>
                <td className="px-3 py-1.5">{p.sifted ? (p.revealed ? 'kept, revealed' : 'kept') : <span className="text-text-3">bases differ</span>}</td>
                <td className="px-3 py-1.5">{!p.sifted ? '' : p.error ? <span className="text-break">error ({p.cause === 'eve' ? 'Eve' : 'noise'})</span> : <span className="text-pass">match</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn tone="plain" onClick={() => { setShown(Math.min(r.photons.length, shown + 12)); setStepI(null); }}>
          Show 12 more
        </Btn>
        <Btn tone="plain" onClick={() => { setShown(12); setStepI(null); }}>
          Back to 12
        </Btn>
        <Btn
          onClick={() =>
            download(
              `bb84_seed${seed}_n${n}.csv`,
              ['photon,alice_bit,alice_basis,sent_deg,eve_tapped,eve_basis,eve_bit,depolarised,bob_basis,bob_bit,kept,revealed,error,cause', ...r.photons.map((p) => [p.i + 1, p.aBit, BASIS_SYMBOL[p.aBasis] === '+' ? 'rect' : 'diag', p.sent, p.tapped ? 1 : 0, p.eBasis === -1 ? '' : p.eBasis === 0 ? 'rect' : 'diag', p.eBit === -1 ? '' : p.eBit, p.scrambled ? 1 : 0, p.bBasis === 0 ? 'rect' : 'diag', p.bBit, p.sifted ? 1 : 0, p.revealed ? 1 : 0, p.error ? 1 : 0, p.cause].join(','))].join('\n'),
            )
          }
        >
          Export CSV
        </Btn>
      </div>

      <div className="mt-6">
        <Stats
          items={[
            ['Seed · photons sent', `${seed} · ${r.sent.toLocaleString('en')}`],
            ['Sifted (bases matched)', `${r.sifted.toLocaleString('en')} (${pct(r.sifted / r.sent)})`],
            ['Public sample', `${r.revealed} bits, ${r.revealedErrors} errors`],
            ['QBER (sample)', pct(r.qber, 2), qberTone(r.qber)],
            ['QBER rectilinear +', `${pct(r.qberZ, 2)} (${r.zRevealed})`, qberTone(r.qberZ)],
            ['QBER diagonal ×', `${pct(r.qberX, 2)} (${r.xRevealed})`, qberTone(r.qberX)],
            ['Errors by cause (ground truth)', `Eve ${r.errEve} · noise ${r.errNoise}`],
            ['Expected QBER (model)', expected === null ? 'n/a for this strategy' : pct(expected, 2)],
            ['Raw key bits kept', r.keyLength.toLocaleString('en')],
            ['Eve knows of those', r.keyLength ? pct(r.eveKnows / r.keyLength) : '0%', r.eveKnows > 0 ? 'text-eve' : 'text-pass'],
            ['Secret fraction', `${pct(r.secretFraction)} (pooled formula ${pct(r.naiveFraction)})`],
            ['Final key bits', r.finalLength.toLocaleString('en'), r.finalLength > 0 ? 'text-pass' : 'text-break'],
          ]}
        />
      </div>
      <Verdict ok={!r.abort}>
        {r.abort
          ? `Abort: ${r.reason}. Alice and Bob throw this key away.`
          : r.eveKnows / Math.max(1, r.keyLength) > 0.5
            ? `Accepted, and that is the danger: Eve knows ${pct(r.eveKnows / Math.max(1, r.keyLength), 0)} of the raw key. ${perBasis ? '' : 'Switch the per-basis check on.'}`
            : `Accepted: ${r.finalLength} secret bits after privacy amplification.`}
      </Verdict>
      <KeyStrip alice={r.aliceKey} bob={r.bobKey} />
      <Assumptions
        items={[
          'Ideal single photons; Malus’s law (the Born rule for polarisation) decides every measurement.',
          'Depolarising noise p scrambles a photon with probability p, so the QBER from noise is p/2. Drift d adds sin²(d).',
          'Eve: intercept-resend near Alice on a chosen fraction of photons. She resends exactly what she measured.',
          'Alice and Bob reveal 20% of the sifted bits to estimate the QBER, overall and for each basis. Abort above 11%.',
          'Error correction is treated as ideal (Shannon limit). Secret fraction 1 − h(Q+) − h(Q×), which equals 1 − 2h(Q) when both bases agree.',
          'The classical channel is assumed authenticated. The random generator behind the simulation is seeded (mulberry32), so a seed reproduces a run exactly.',
        ]}
      />
      <Questions
        items={[
          ['Why do about half the photons survive sifting?', 'Alice and Bob pick bases independently, so they match half the time.'],
          ['Why is full intercept-resend 25%?', 'Eve guesses the wrong basis half the time; then Bob reads a random bit, wrong half the time: ½ × ½.'],
          ['With the biased QRNG, why does the pooled QBER look safe?', 'Most sifted bits are rectilinear, where Eve guessed right. All her damage sits in the few diagonal bits, which the pooled average hides; the per-basis check shows 50% there.'],
          ['Why can’t any QBER check catch the predictable generator?', 'Eve measures in exactly Alice’s basis every time, so she causes no errors at all. Only the randomness source itself can be checked: see the QRNG lab.'],
        ]}
      />
    </Panel>
  );
}

function KeyStrip({ alice, bob }: { alice: number[]; bob: number[] }) {
  const n = Math.min(64, alice.length);
  if (!n) return null;
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-ink/60 p-3 font-mono text-xs">
      <p className="hud text-text-3">First {n} raw key bits</p>
      <p className="mt-2 whitespace-nowrap text-alice">Alice {alice.slice(0, n).join('')}</p>
      <p className="mt-1 whitespace-nowrap text-bob">
        Bob&nbsp;&nbsp;&nbsp;
        {bob.slice(0, n).map((b, i) => (
          <span key={i} className={b !== alice[i] ? 'bg-break/30 text-break' : ''}>
            {b}
          </span>
        ))}
      </p>
    </div>
  );
}

/* ================================================================== Eve and the QBER study */

const EVE_COLOURS = ['#5EE3A1', '#F5C26B', '#FF9F6B', '#FF6B6B'];

export function StudyLab() {
  const [trials, setTrials] = useState(100);
  const [seed, setSeed] = useState(42);
  const [rows, setRows] = useState<StudyRow[]>([]);
  const [summary, setSummary] = useState<PointSummary[]>([]);
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const cancel = useRef(false);
  const [noise, setNoise] = useState(0.04);
  const [eve, setEve] = useState(0.5);
  const live = useMemo(() => runBB84({ ...BB84_DEFAULTS, n: 10000, seed, channel: { noise, drift: 0 }, eve: { fraction: eve, strategy: 'random' } }, false), [noise, eve, seed]);

  useEffect(() => () => void (cancel.current = true), []);

  async function run() {
    const cfg = { ...STUDY_DEFAULTS, trials, seed };
    setRunning(true);
    cancel.current = false;
    const all: StudyRow[] = [];
    const sums: PointSummary[] = [];
    const total = cfg.noises.length * cfg.eves.length;
    let done = 0;
    for (const f of cfg.eves)
      for (const p of cfg.noises) {
        if (cancel.current) return;
        const pts = runPoint(cfg, p, f);
        all.push(...pts);
        sums.push(summarise(pts));
        done++;
        setProgress(done / total);
        await new Promise((res) => setTimeout(res, 0));
      }
    setRows(all);
    setSummary(sums);
    setRunning(false);
  }

  const total = live.errEve + live.errNoise;
  return (
    <Panel id="lab-eve" kicker="Lab 02 · Eve and the QBER study" title="Noise or Eve? Separate them, then repeat 100 times" tone="text-eve">
      <div className="grid gap-4 sm:grid-cols-3">
        <Slider label="Channel noise p" value={noise} min={0} max={0.2} step={0.01} onChange={setNoise} show={(v) => pct(v, 0)} />
        <Slider label="Eve intercepts" value={eve} min={0} max={1} step={0.05} onChange={setEve} show={(v) => pct(v, 0)} />
        <NumberField label="Seed" value={seed} onChange={setSeed} />
      </div>
      <div className="mt-5">
        <div className="relative h-9 overflow-hidden rounded-lg border border-line bg-ink">
          <div className="absolute inset-y-0 left-0 bg-eve/70" style={{ width: `${Math.min(100, (live.qberTrue / 0.35) * 100 * (total ? live.errEve / total : 0))}%` }} />
          <div
            className="absolute inset-y-0 bg-amber/70"
            style={{ left: `${Math.min(100, (live.qberTrue / 0.35) * 100 * (total ? live.errEve / total : 0))}%`, width: `${Math.min(100, (live.qberTrue / 0.35) * 100 * (total ? live.errNoise / total : 0))}%` }}
          />
          <div className="absolute inset-y-0 w-0.5 bg-text" style={{ left: `${(0.11 / 0.35) * 100}%` }} title="11% abort line" />
          <span className="absolute inset-y-0 right-2 flex items-center font-mono text-xs text-text">QBER {pct(live.qberTrue, 2)}</span>
        </div>
        <p className="mt-2 text-xs text-text-3">
          <span className="text-eve">Red: errors Eve caused ({live.errEve})</span> · <span className="text-amber">amber: errors the channel caused ({live.errNoise})</span> · white line: the 11% abort limit. Model: {pct(theoryBB84(eve, noise), 2)}. 10,000 photons.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Select label="Runs per point" value={trials} options={[20, 50, 100, 200].map((v) => ({ value: v, label: `${v} runs` }))} onChange={setTrials} />
        </div>
        <Btn onClick={run} disabled={running}>
          {running ? `Running ${pct(progress, 0)}` : 'Run the study (noise 0–20% × Eve 0/25/50/100%)'}
        </Btn>
        {rows.length > 0 && (
          <>
            <Btn tone="plain" onClick={() => download(`qber_study_seed${seed}_${trials}runs.csv`, toCsv(rows))}>
              Export raw CSV ({rows.length.toLocaleString('en')} runs)
            </Btn>
            <Btn
              tone="plain"
              onClick={() =>
                download(
                  'config.json',
                  JSON.stringify({ study: { ...STUDY_DEFAULTS, trials, seed }, photonsPerRun: STUDY_DEFAULTS.n, model: 'depolarising p -> QBER p/2; intercept-resend f -> f/4; seeds = FNV-1a(seed|p|f|trial)', engine: 'Q-Day Pipeline engine 1.0.0 (TypeScript, in browser)' }, null, 2),
                  'application/json',
                )
              }
            >
              Export config.json
            </Btn>
          </>
        )}
      </div>
      <StudyScene
        measured={summary.length > 0}
        cells={summary.length ? summary.map((x) => ({ noise: x.noise, eve: x.eve, qber: x.mean })) : STUDY_DEFAULTS.eves.flatMap((f) => STUDY_DEFAULTS.noises.map((p) => ({ noise: p, eve: f, qber: theoryCell(f, p) })))}
      />
      {summary.length > 0 && <StudyChart summary={summary} />}
      {summary.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[640px] text-left font-mono text-xs">
            <thead className="bg-elevated/60 text-text-3">
              <tr>
                {['Eve', 'noise p', 'mean QBER', '± sd', 'model', 'share from Eve', 'aborted'].map((h) => (
                  <th key={h} className="px-3 py-2 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.filter((s) => [0, 0.04, 0.1, 0.2].includes(s.noise)).map((s) => (
                <tr key={`${s.eve}-${s.noise}`} className="border-t border-line/70">
                  <td className="px-3 py-1.5">{pct(s.eve, 0)}</td>
                  <td className="px-3 py-1.5">{pct(s.noise, 0)}</td>
                  <td className={`px-3 py-1.5 ${qberTone(s.mean)}`}>{pct(s.mean, 2)}</td>
                  <td className="px-3 py-1.5">{pct(s.sd, 2)}</td>
                  <td className="px-3 py-1.5">{pct(s.theory, 2)}</td>
                  <td className="px-3 py-1.5">{pct(s.eveShare, 0)}</td>
                  <td className="px-3 py-1.5">{pct(s.abortRate, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Note>
        Noise and eavesdropping look alike to Alice and Bob: both are just errors. In the twin every error carries its cause, so the study shows how much
        of each line is Eve. A real link cannot tell them apart, so every error is charged to Eve: above 11% the key is thrown away. That is why a noisy
        span needs a shorter hop, not a higher threshold.
      </Note>
      <Assumptions items={['Each point: the chosen number of independent runs of 2,000 photons, each with its own seed derived from the base seed, p, f and the run number.', 'QBER shown is the ground truth over all sifted bits; the run also records the 20% public-sample estimate and the per-basis values (in the CSV).', 'Line = mean, bar = ± 1 standard deviation, dashed = the model f/4 + (1 − f/2) p/2.']} />
    </Panel>
  );
}

function StudyChart({ summary }: { summary: PointSummary[] }) {
  const W = 640, H = 300, L = 46, B = 34, T = 12, R = 12;
  const x = (p: number) => L + (p / 0.2) * (W - L - R);
  const y = (q: number) => T + (1 - q / 0.32) * (H - T - B);
  const eves = [0, 0.25, 0.5, 1];
  return (
    <figure className="mt-5 rounded-xl border border-line bg-ink/60 p-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Mean QBER against channel noise, one line per Eve level, with the 11% abort line">
        {[0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3].map((q) => (
          <g key={q}>
            <line x1={L} x2={W - R} y1={y(q)} y2={y(q)} stroke="#232A45" />
            <text x={L - 6} y={y(q) + 4} textAnchor="end" fontSize="10" fill="#7C84A8">
              {(q * 100).toFixed(0)}%
            </text>
          </g>
        ))}
        {[0, 0.05, 0.1, 0.15, 0.2].map((p) => (
          <text key={p} x={x(p)} y={H - 14} textAnchor="middle" fontSize="10" fill="#7C84A8">
            {(p * 100).toFixed(0)}%
          </text>
        ))}
        <text x={(L + W) / 2} y={H - 1} textAnchor="middle" fontSize="10" fill="#A7AECB">
          channel noise p
        </text>
        <line x1={L} x2={W - R} y1={y(0.11)} y2={y(0.11)} stroke="#EDEFF7" strokeDasharray="5 4" />
        <text x={W - R} y={y(0.11) - 4} textAnchor="end" fontSize="10" fill="#EDEFF7">
          abort above 11%
        </text>
        {eves.map((f, k) => {
          const pts = summary.filter((s) => s.eve === f).sort((a, b) => a.noise - b.noise);
          const c = EVE_COLOURS[k];
          return (
            <g key={f}>
              <polyline fill="none" stroke={c} strokeOpacity="0.45" strokeDasharray="3 3" points={pts.map((s) => `${x(s.noise)},${y(s.theory)}`).join(' ')} />
              <polyline fill="none" stroke={c} strokeWidth="2" points={pts.map((s) => `${x(s.noise)},${y(s.mean)}`).join(' ')} />
              {pts.map((s) => (
                <g key={s.noise}>
                  <line x1={x(s.noise)} x2={x(s.noise)} y1={y(s.mean - s.sd)} y2={y(s.mean + s.sd)} stroke={c} />
                  <circle cx={x(s.noise)} cy={y(s.mean)} r="2.6" fill={c} />
                </g>
              ))}
              <text x={x(0.2) - 4} y={y(pts[pts.length - 1].mean) - 6} textAnchor="end" fontSize="10" fill={c}>
                Eve {(f * 100).toFixed(0)}%
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 text-xs text-text-3">Mean QBER (line) ± 1 sd (bars) against the model (dashed), for Eve on 0, 25, 50 and 100% of photons.</figcaption>
    </figure>
  );
}

/* ================================================================== B92 */

export function B92Lab() {
  const [n, setN] = useState(4000);
  const [seed, setSeed] = useState(42);
  const [noise, setNoise] = useState(0);
  const [eve, setEve] = useState(0);
  const r = useMemo(() => runB92({ ...B92_DEFAULTS, n, seed, channel: { noise, drift: 0 }, eveFraction: eve }), [n, seed, noise, eve]);
  const bb = useMemo(() => runBB84({ ...BB84_DEFAULTS, n, seed, channel: { noise, drift: 0 }, eve: { fraction: eve, strategy: 'random' } }, false), [n, seed, noise, eve]);
  const b92Events = useMemo<PhotonEvent[]>(
    () =>
      r.records.slice(0, 12).map((p) => ({
        i: p.i,
        sent: p.sent,
        tapped: p.tapped,
        eveAngle: null,
        resent: null,
        bobAngle: BASIS_ANGLE[p.bBasis],
        outcome: p.outcome,
        kept: p.conclusive,
        error: p.error,
        tile: p.conclusive ? String(p.bBit) : '',
        caption: `photon ${p.i + 1}: bit ${p.aBit} sent as ${polSymbol(p.sent)} → Bob basis ${BASIS_SYMBOL[p.bBasis]}`,
      })),
    [r],
  );
  return (
    <Panel id="lab-b92" kicker="Lab 03 · branch line at Viramgam · B92" title="B92: two states, and a cheaper sender" tone="text-amber">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="Photons sent" value={n} options={[2000, 4000, 20000].map((v) => ({ value: v, label: v.toLocaleString('en') + ' photons' }))} onChange={setN} />
        <NumberField label="Seed" value={seed} onChange={setSeed} />
        <Slider label="Channel noise p" value={noise} min={0} max={0.2} step={0.01} onChange={setNoise} show={(v) => pct(v, 0)} />
        <Slider label="Eve intercepts" value={eve} min={0} max={1} step={0.05} onChange={setEve} show={(v) => pct(v, 0)} />
      </div>
      <Note>
        Alice sends bit 0 as {polSymbol(0)} (horizontal) and bit 1 as {polSymbol(45)} (diagonal), never anything else. Bob measures in a random basis and keeps a result only when it rules one state out:
        {' '}{polSymbol(90)} in the rectilinear basis is impossible for {polSymbol(0)}, so the bit was 1; {polSymbol(135)} in the diagonal basis is impossible for {polSymbol(45)}, so the bit was 0.
      </Note>
      <div className="mt-4">
        <PhotonScene events={b92Events} mode="b92" height="h-[340px]" />
      </div>
      <div className="mt-4 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="bg-elevated/60 text-[11px] text-text-3">
            <tr>
              {['#', 'Alice bit', 'Photon', 'Eve', 'Bob basis', 'Bob saw', 'Result'].map((h) => (
                <th key={h} className="px-3 py-2 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono">
            {r.records.slice(0, 10).map((p) => (
              <tr key={p.i} className="border-t border-line/70">
                <td className="px-3 py-1.5 text-text-3">{p.i + 1}</td>
                <td className="px-3 py-1.5 text-alice">{p.aBit}</td>
                <td className="px-3 py-1.5 text-lg leading-none text-alice">{polSymbol(p.sent)}</td>
                <td className="px-3 py-1.5 text-eve">{p.tapped ? 'tapped' : '—'}</td>
                <td className="px-3 py-1.5 text-bob">{BASIS_SYMBOL[p.bBasis]}</td>
                <td className="px-3 py-1.5 text-lg leading-none text-bob">{polSymbol(BASIS_SYMBOL[p.bBasis] === '+' ? p.outcome * 90 : 45 + p.outcome * 90)}</td>
                <td className="px-3 py-1.5">{p.conclusive ? p.error ? <span className="text-break">bit {p.bBit}: error ({p.cause})</span> : <span className="text-pass">bit {p.bBit}: conclusive</span> : <span className="text-text-3">inconclusive</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-5">
        <Stats
          items={[
            ['Seed · photons sent', `${seed} · ${r.sent.toLocaleString('en')}`],
            ['Conclusive (kept)', `${r.conclusive.toLocaleString('en')} (${pct(r.conclusiveRate)})`],
            ['QBER (20% sample)', pct(r.qber, 2), qberTone(r.qber, 0.05)],
            ['QBER (ground truth)', pct(r.qberTrue, 2)],
            ['Errors by cause', `Eve ${r.errEve} · noise ${r.errNoise}`],
            ['Final key bits', r.finalLength.toLocaleString('en'), r.finalLength ? 'text-pass' : 'text-break'],
          ]}
        />
      </div>
      <Verdict ok={!r.abort}>{r.abort ? `Abort: QBER ${pct(r.qber, 1)} is above B92's 5% limit.` : `Accepted: ${r.finalLength} secret bits.`}</Verdict>
      <div className="mt-5 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="bg-elevated/60 text-[11px] text-text-3">
            <tr>
              <th className="px-3 py-2 font-normal">Same photons, same line</th>
              <th className="px-3 py-2 font-normal">BB84</th>
              <th className="px-3 py-2 font-normal">B92</th>
            </tr>
          </thead>
          <tbody>
            {[
              ['States Alice must prepare', '4', '2 (cheaper sender)'],
              ['Bits kept (clean line)', 'about 50%', 'about 25%'],
              ['Kept here', pct(bb.sifted / bb.sent), pct(r.conclusiveRate)],
              ['QBER here (ground truth)', pct(bb.qberTrue, 2), pct(r.qberTrue, 2)],
              ['From noise p alone', 'p/2', 'p/(1+p), about twice BB84'],
              ['Under full intercept-resend', 'QBER 25%', 'QBER 33%, and more results look conclusive (37.5%)'],
              ['Abort limit we use', '11%', '5% (our conservative choice)'],
              ['Best use on this pipeline', 'Backbone hops', 'Short branch lines'],
            ].map(([k, a, b]) => (
              <tr key={k} className="border-t border-line/70">
                <td className="px-3 py-1.5 text-text-2">{k}</td>
                <td className="px-3 py-1.5 font-mono">{a}</td>
                <td className="px-3 py-1.5 font-mono">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Assumptions items={['Same channel and Eve model as BB84. Eve measures in a random basis and resends her result.', 'B92 tolerates much less error than BB84 and is weak against loss-based attacks; we use it only on short spurs with a 5% abort limit.', 'Ideal single photons: with real lasers, unambiguous state discrimination makes B92 unsafe over lossy links.']} />
    </Panel>
  );
}

/* ================================================================== E91 */

export function E91Lab() {
  const [n, setN] = useState(9000);
  const [seed, setSeed] = useState(42);
  const [noise, setNoise] = useState(0);
  const [eve, setEve] = useState(0);
  const r = useMemo(() => runE91({ ...E91_DEFAULTS, n, seed, channel: { noise, drift: 0 }, eveFraction: eve }), [n, seed, noise, eve]);
  const ideal = (a: number, b: number) => Math.cos((2 * (a - b) * Math.PI) / 180);
  const pairEvents = useMemo<PairEvent[]>(() => r.records.slice(0, 10).map((x) => ({ a: x.a, b: x.b, aOut: x.aOut, bOut: x.bOut, tapped: x.tapped, use: x.use })), [r]);
  const sx = (v: number) => `${Math.max(0, Math.min(100, (v / 3) * 100))}%`;
  return (
    <Panel id="lab-e91" kicker="Lab 04 · hop H2, the unmanned desert span · E91" title="E91: entangled pairs, and Bell's test as the alarm" tone="text-quantum">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="Pairs" value={n} options={[3000, 9000, 30000].map((v) => ({ value: v, label: v.toLocaleString('en') + ' pairs' }))} onChange={setN} />
        <NumberField label="Seed" value={seed} onChange={setSeed} />
        <Slider label="Channel noise p" value={noise} min={0} max={0.3} step={0.01} onChange={setNoise} show={(v) => pct(v, 0)} />
        <Slider label="Eve intercepts Bob's photon" value={eve} min={0} max={1} step={0.05} onChange={setEve} show={(v) => pct(v, 0)} />
      </div>
      <Note>
        A sealed hut mid-span emits polarisation-entangled pairs. Alice sets her analyser to 0°, 22.5° or 45° and Bob to 22.5°, 45° or 67.5°. Matching
        angles make the key; four other combinations measure the CHSH value S. Quantum pairs reach 2√2 ≈ 2.83. Anything classical, including a photon Eve measured
        and resent, can never exceed 2.
      </Note>
      <div className="mt-5">
        <E91Scene events={pairEvents} S={r.S} alarm={r.alarm} />
      </div>
      <div className="mt-8">
        <div className="relative h-10 rounded-lg border border-line bg-ink">
          <div className="absolute inset-y-0 left-0 rounded-l-lg" style={{ width: sx(Math.max(0, r.S)), background: r.alarm ? '#FF6B6B88' : '#8B7CFF99' }} />
          {[
            [2, 'classical limit 2'],
            [2.5, 'alarm 2.5'],
            [2 * Math.SQRT2, '2√2'],
          ].map(([v, l]) => (
            <div key={l as string} className="absolute inset-y-0 border-l border-text/70" style={{ left: sx(v as number) }}>
              <span className="absolute -top-5 -translate-x-1/2 whitespace-nowrap font-mono text-[10px] text-text-2">{l}</span>
            </div>
          ))}
          <span className="absolute inset-y-0 right-2 flex items-center font-mono text-sm">S = {r.S.toFixed(3)}</span>
        </div>
        <p className="mt-2 text-xs text-text-3">Model: S = {theoryS(eve, noise).toFixed(3)} for these settings.</p>
      </div>
      <div className="mt-4 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[480px] text-left font-mono text-xs">
          <thead className="bg-elevated/60 text-text-3">
            <tr>
              {['Alice', 'Bob', 'pairs', 'E measured', 'E ideal cos 2(a−b)'].map((h) => (
                <th key={h} className="px-3 py-2 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.correlations.map((c) => (
              <tr key={`${c.a}-${c.b}`} className="border-t border-line/70">
                <td className="px-3 py-1.5 text-alice">{c.a}°</td>
                <td className="px-3 py-1.5 text-bob">{c.b}°</td>
                <td className="px-3 py-1.5">{c.n}</td>
                <td className="px-3 py-1.5">{c.e.toFixed(3)}</td>
                <td className="px-3 py-1.5 text-text-3">{ideal(c.a, c.b).toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-5">
        <Stats
          items={[
            ['Seed · pairs', `${seed} · ${r.pairs.toLocaleString('en')}`],
            ['Key pairs (matching angles)', `${r.keyPairs.toLocaleString('en')} (${pct(r.keyPairs / r.pairs)})`],
            ['Key QBER (sample)', pct(r.qber, 2), qberTone(r.qber)],
            ['Errors by cause', `Eve ${r.errEve} · noise ${r.errNoise}`],
            ['CHSH S', r.S.toFixed(3), r.alarm ? 'text-break' : 'text-quantum'],
            ['Final key bits', r.finalLength.toLocaleString('en'), r.finalLength ? 'text-pass' : 'text-break'],
          ]}
        />
      </div>
      <Verdict ok={!r.alarm}>{r.alarm ? `Alarm: ${r.reason}. The span stops making key.` : `Entanglement verified (S = ${r.S.toFixed(2)}): ${r.finalLength} secret bits.`}</Verdict>
      <Assumptions items={['Source: |Φ+⟩ = (|HH⟩ + |VV⟩)/√2 in a sealed mid-span hut; analyser settings chosen uniformly at random.', 'Noise p on Bob’s photon scales every correlation by (1 − p), so S = 2√2(1 − p).', 'Eve measures Bob’s photon at 0° or 45° and resends it: that turns the pair into classical correlations, S ≈ 1.41.', 'Alarm below S = 2.5, our margin above the classical limit of 2. No loophole-free claims: this is a simulation of the test, not a Bell experiment.']} />
    </Panel>
  );
}

/* ================================================================== QRNG */

export function QrngLab() {
  const [source, setSource] = useState<QrngSource>('qiskit');
  const [n, setN] = useState(20000);
  const [seed, setSeed] = useState(42);
  const [reflect, setReflect] = useState(0.5);
  const [sticky, setSticky] = useState(0.5);
  const [extract, setExtract] = useState<'none' | 'vn' | 'toeplitz'>('none');
  const [fileBits, setFileBits] = useState<Uint8Array | null>(null);
  const [fileName, setFileName] = useState('');
  const [nonce, setNonce] = useState(0);
  const raw = useMemo(
    () => generateBits({ ...QRNG_DEFAULTS, source, n, seed, reflectivity: reflect, stickiness: sticky, fileBits: fileBits ?? undefined }),
    [source, n, seed, reflect, sticky, fileBits, nonce], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const h = useMemo(() => minEntropy(raw), [raw]);
  const bits = useMemo(() => (extract === 'vn' ? vonNeumann(raw) : extract === 'toeplitz' ? toeplitzExtract(raw, Math.min(h.h, source === 'sticky' ? h.h * 0.6 : h.h), seed) : raw), [raw, extract, h, seed, source]);
  const checks = useMemo(() => (bits.length >= 100 ? runChecks(bits) : []), [bits]);
  const label =
    source === 'qiskit'
      ? `Qiskit Aer, CCNOT circuit: H on three qubits, a CCNOT (Toffoli), measure all three, so 3 bits per shot. The Hadamards make the randomness; the Toffoli only permutes outcomes, so the bits stay uniform. First ${Math.min(n, QISKIT.qrng.bits.length).toLocaleString('en')} of ${QISKIT.qrng.bits_total.toLocaleString('en')} bits (qiskit/qiskit_crosscheck.py). A simulator: Aer's seeded sampler, not quantum hardware.`
      : source === 'beamsplitter'
      ? 'Simulated beam splitter: Born-rule sampling driven by a seeded generator. Shows how the checks behave; not physical quantum randomness.'
      : source === 'csprng'
        ? 'Your browser’s crypto.getRandomValues: unpredictable, but not quantum.'
        : source === 'clock'
          ? 'A clock-seeded linear congruential generator. It passes every statistical test, yet anyone who guesses the seed replays every bit.'
          : source === 'sticky'
            ? 'A detector with afterpulsing: each bit repeats the last one more often than it should.'
            : `Bits from your file${fileName ? ` (${fileName})` : ''}, for example a Qiskit run.`;
  return (
    <Panel id="lab-qrng" kicker="Lab 05 · the random numbers behind every basis choice" title="QRNG: make bits, then refuse to trust them blindly" tone="text-pass">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label="Source"
          value={source}
          options={[
            { value: 'qiskit', label: 'Qiskit Aer · CCNOT circuit' },
            { value: 'beamsplitter', label: 'Beam splitter (simulated)' },
            { value: 'csprng', label: 'Browser CSPRNG' },
            { value: 'clock', label: 'Clock-seeded generator' },
            { value: 'sticky', label: 'Sticky detector' },
            { value: 'file', label: 'Upload a .txt of 0s and 1s' },
          ]}
          onChange={setSource}
        />
        <Select label="Bits" value={n} options={[10000, 20000, 100000].map((v) => ({ value: v, label: v.toLocaleString('en') + ' bits' }))} onChange={setN} />
        <NumberField label="Seed" value={seed} onChange={setSeed} />
        <Select
          label="Extractor"
          value={extract}
          options={[
            { value: 'none', label: 'None (raw bits)' },
            { value: 'vn', label: 'Von Neumann' },
            { value: 'toeplitz', label: 'Toeplitz hashing' },
          ]}
          onChange={setExtract}
        />
        {source === 'beamsplitter' && <Slider label="Beam splitter: chance of a 1" value={reflect} min={0.4} max={0.6} step={0.01} onChange={setReflect} show={(v) => pct(v, 0)} />}
        {source === 'sticky' && <Slider label="Chance a bit repeats the last" value={sticky} min={0.5} max={0.75} step={0.01} onChange={setSticky} show={(v) => pct(v, 0)} />}
        {source === 'file' && (
          <label className="text-xs text-text-2">
            Bits file
            <input
              className="mt-1.5 block w-full text-xs text-text-2 file:mr-3 file:rounded-full file:border-0 file:bg-cyan/15 file:px-3 file:py-1.5 file:text-cyan"
              type="file"
              accept=".txt,.csv"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setFileName(f.name);
                setFileBits(parseBits(await f.text()));
              }}
            />
          </label>
        )}
        {source === 'csprng' && (
          <div className="flex items-end">
            <Btn tone="plain" onClick={() => setNonce(nonce + 1)}>
              Draw again
            </Btn>
          </div>
        )}
      </div>
      <Note>{label}</Note>
      <div className="mt-4">
        <QrngScene bits={bits} label={`${({ qiskit: 'Qiskit Aer · CCNOT circuit, 3 bits per shot', beamsplitter: 'beam splitter (simulated)', csprng: 'browser CSPRNG', lcg: 'clock-seeded LCG', sticky: 'sticky detector', file: 'your file' } as Record<string, string>)[source] ?? source}${source === 'beamsplitter' ? `, chance of a 1 = ${pct(reflect, 0)}` : ''}${extract !== 'none' ? `, after ${extract === 'vn' ? 'von Neumann' : 'Toeplitz'}` : ''}`} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[auto_1fr]">
        <div className="grid w-fit grid-cols-[repeat(32,8px)] gap-px rounded-lg border border-line bg-line p-px" aria-label="The first 512 bits, filled squares are ones">
          {Array.from(bits.subarray(0, 512)).map((b, i) => (
            <span key={i} className={`size-2 ${b ? 'bg-pass' : 'bg-ink'}`} />
          ))}
        </div>
        <Stats
          items={[
            ['Bits tested', bits.length.toLocaleString('en')],
            ['Ones', bits.length ? pct(ones(bits) / bits.length, 2) : '—'],
            ['Min-entropy (raw, SP 800-90B MCV)', `${h.h.toFixed(3)} bits per bit`],
            ['Checks passed', `${checks.filter((c) => c.pass).length} of ${checks.length}`, checks.every((c) => c.pass) ? 'text-pass' : 'text-break'],
          ]}
        />
      </div>
      <div className="mt-4 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-elevated/60 text-[11px] text-text-3">
            <tr>
              {['Check', 'Reference', 'Statistic', 'p-value', 'Result'].map((x) => (
                <th key={x} className="px-3 py-2 font-normal">
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {checks.map((c) => (
              <tr key={c.id} className="border-t border-line/70" title={c.note}>
                <td className="px-3 py-1.5">{c.name}</td>
                <td className="px-3 py-1.5 text-text-3">{c.ref}</td>
                <td className="px-3 py-1.5 font-mono text-xs">{c.statistic}</td>
                <td className="px-3 py-1.5 font-mono text-xs">{c.p === undefined ? '—' : c.p.toFixed(4)}</td>
                <td className={`px-3 py-1.5 ${c.pass ? 'text-pass' : 'text-break'}`}>{c.pass ? 'pass' : 'FAIL'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn tone="plain" onClick={() => download(`qrng_${source}_seed${seed}.txt`, Array.from(bits).join(''), 'text/plain')}>
          Export bits (.txt)
        </Btn>
      </div>
      {source === 'clock' && <Verdict ok={false}>Every statistical check passes, and the bits are still useless for QKD: Eve replays the seed. Tests catch bias and stuck detectors; they can never prove unpredictability. That is why the source must be physical, and why BB84 needs it.</Verdict>}
      <Assumptions items={['Checks use α = 0.01 as in NIST SP 800-22; health tests use the SP 800-90B cutoffs for 1 bit of entropy per bit (21 repeats; 589 of 1024).', 'Von Neumann removes bias from independent bits but not correlations; Toeplitz hashing compresses to 90% of the measured min-entropy and removes both.', 'This lab demonstrates the checks. No physical quantum source runs in a browser; we say so on every label.']} />
    </Panel>
  );
}