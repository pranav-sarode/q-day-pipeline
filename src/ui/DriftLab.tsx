import { useEffect, useMemo, useState } from 'react';
import { type TempSeries, driftCurve, fetchBarmer } from '../engine/drift';
import { Assumptions, Btn, Note, Panel, Slider, download, pct } from './kit';

/** Real Barmer temperatures drive the fibre's drift: slow, smooth noise. Eve arrives as a step. */
export function DriftLab() {
  const [series, setSeries] = useState<TempSeries | null>(null);
  const [coupling, setCoupling] = useState(1.5);
  const [eveFrom, setEveFrom] = useState(36);
  const [eveFraction, setEveFraction] = useState(0.3);
  useEffect(() => {
    fetchBarmer().then(setSeries);
  }, []);
  const pts = useMemo(() => (series ? driftCurve(series, { coupling, noise: 0.02, eveFrom, eveFraction, seed: 42, n: 4000 }) : []), [series, coupling, eveFrom, eveFraction]);
  const W = 720, H = 280, L = 48, R = 52, T = 14, B = 36;
  const n = pts.length;
  const x = (i: number) => L + (i / Math.max(1, n - 1)) * (W - L - R);
  const tMin = pts.length ? Math.min(...pts.map((p) => p.temp)) - 2 : 0;
  const tMax = pts.length ? Math.max(...pts.map((p) => p.temp)) + 2 : 1;
  const yT = (t: number) => T + (1 - (t - tMin) / (tMax - tMin)) * (H - T - B);
  const yQ = (q: number) => T + (1 - q / 0.2) * (H - T - B);
  return (
    <Panel id="lab-drift" kicker="Lab 02b · real desert temperature, simulated fibre" title="The desert breathes. Eve steps." tone="text-amber">
      <Note>
        Fibre in a shallow desert trench twists the photons&apos; polarisation a little more as it warms and a little less as it cools. That drift is channel noise:
        slow, smooth, and the same in both bases. An eavesdropper is different: her errors start the moment she clamps on. Below, real hourly temperatures from
        Barmer drive the drift on a desert span, and Eve taps from the hour you choose.
      </Note>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Slider label="Drift per °C away from the mean (illustrative)" value={coupling} min={0.5} max={3} step={0.1} onChange={setCoupling} show={(v) => `${v.toFixed(1)}°/°C`} />
        <Slider label="Eve taps from hour" value={eveFrom} min={1} max={47} step={1} onChange={setEveFrom} show={(v) => `${v}`} />
        <Slider label="Share of photons Eve taps" value={eveFraction} min={0.1} max={1} step={0.05} onChange={setEveFraction} show={(v) => pct(v, 0)} />
      </div>
      {!series ? (
        <p className="mt-4 text-sm text-text-3">Fetching Barmer temperatures…</p>
      ) : (
        <>
          <p className={`mt-4 text-xs ${series.source === 'open-meteo' ? 'text-pass' : 'text-amber'}`}>{series.note}</p>
          <figure className="mt-3 rounded-xl border border-line bg-ink/60 p-3">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Barmer temperature over 48 hours and the span's QBER each hour, with the step where Eve starts tapping">
              <rect x={x(eveFrom)} y={T} width={W - R - x(eveFrom)} height={H - T - B} fill="#FF6B6B" opacity="0.08" />
              {[0, 0.05, 0.1, 0.15, 0.2].map((q) => (
                <g key={q}>
                  <line x1={L} x2={W - R} y1={yQ(q)} y2={yQ(q)} stroke="#232A45" />
                  <text x={W - R + 6} y={yQ(q) + 4} fontSize="10" fill="#5EE7F2">
                    {(q * 100).toFixed(0)}%
                  </text>
                </g>
              ))}
              <line x1={L} x2={W - R} y1={yQ(0.11)} y2={yQ(0.11)} stroke="#EDEFF7" strokeDasharray="5 4" />
              <text x={L + 4} y={yQ(0.11) - 4} fontSize="10" fill="#EDEFF7">
                abort above 11%
              </text>
              {[tMin + 2, (tMin + tMax) / 2, tMax - 2].map((t) => (
                <text key={t} x={L - 6} y={yT(t) + 4} fontSize="10" fill="#F5C26B" textAnchor="end">
                  {t.toFixed(0)}°
                </text>
              ))}
              <polyline fill="none" stroke="#F5C26B" strokeWidth="2" points={pts.map((p, i) => `${x(i)},${yT(p.temp)}`).join(' ')} />
              <polyline fill="none" stroke="#5EE7F2" strokeOpacity="0.4" strokeDasharray="3 3" points={pts.map((p, i) => `${x(i)},${yQ(p.model)}`).join(' ')} />
              {pts.map((p, i) => (
                <circle key={i} cx={x(i)} cy={yQ(p.qber)} r="3" fill={p.eve ? '#FF6B6B' : '#5EE7F2'} />
              ))}
              <text x={x(eveFrom) + 4} y={T + 12} fontSize="10" fill="#FF6B6B">
                Eve clamps on
              </text>
              {[0, 12, 24, 36, 47].map((i) =>
                i < n ? (
                  <text key={i} x={x(i)} y={H - 16} fontSize="10" fill="#7C84A8" textAnchor="middle">
                    {series.source === 'open-meteo' ? pts[i].time.slice(5, 13).replace('T', ' ') : `h${i}`}
                  </text>
                ) : null,
              )}
            </svg>
            <figcaption className="mt-1 text-xs text-text-3">
              Amber line: air temperature (°C, left). Dots: the span&apos;s QBER each hour (right; cyan before Eve, red after), 4,000 photons per hour. Dashed: model
              p/2 + sin²(drift) plus Eve&apos;s f/4.
            </figcaption>
          </figure>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn
              tone="plain"
              onClick={() =>
                download(
                  'drift_vs_eve.csv',
                  ['hour,time,temperature_c,drift_deg,eve_fraction,qber,model,errors_eve,errors_noise', ...pts.map((p) => [p.hour, p.time, p.temp.toFixed(1), p.drift.toFixed(2), p.eve, p.qber.toFixed(5), p.model.toFixed(5), p.errEve, p.errNoise].join(','))].join('\n'),
                )
              }
            >
              Export CSV
            </Btn>
          </div>
        </>
      )}
      <Assumptions
        items={[
          'Temperature: real hourly air temperature at Barmer from Open-Meteo, fetched in your browser (a sample curve if offline, and labelled so).',
          'Drift = coupling × (T − mean T). The coupling is illustrative: real buried fibre drifts less and is usually corrected by active polarisation tracking.',
          'Base channel noise 2% (QBER 1%). Eve: intercept-resend on the chosen share of photons from the chosen hour.',
        ]}
      />
    </Panel>
  );
}