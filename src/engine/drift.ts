import { BB84_DEFAULTS, runBB84, theoryBB84 } from './qkd';
import { seedOf } from './rng';

/**
 * Real desert temperature drives the fibre's polarisation drift, so channel noise rises and falls with the day,
 * while Eve shows up as a sudden step. Temperature is real (Open-Meteo, Barmer, the last 48 hours); the coupling from
 * temperature to drift and everything after it are simulated.
 */
export const BARMER = { lat: 25.75, lon: 71.39 };

export interface TempSeries {
  times: string[];
  temps: number[];
  source: 'open-meteo' | 'offline-sample';
  note: string;
}

export function sampleSeries(): TempSeries {
  const times: string[] = [];
  const temps: number[] = [];
  for (let h = 0; h < 48; h++) {
    times.push(`hour ${h}`);
    temps.push(20 + 8 * Math.sin(((h - 9) / 24) * 2 * Math.PI));
  }
  return { times, temps, source: 'offline-sample', note: 'Offline: a sample day-night curve (20 ± 8 °C), not measured data.' };
}

export async function fetchBarmer(): Promise<TempSeries> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${BARMER.lat}&longitude=${BARMER.lon}&hourly=temperature_2m&past_days=2&forecast_days=1&timezone=Asia%2FKolkata`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error(String(res.status));
    const j = (await res.json()) as { hourly?: { time?: string[]; temperature_2m?: (number | null)[] } };
    const times = j.hourly?.time ?? [];
    const raw = j.hourly?.temperature_2m ?? [];
    // Keep only hours up to now (India time), the last 48 of them: measured and analysed values, no forecast.
    const now = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 13);
    const keep = times.map((tm, i) => [tm, raw[i]] as const).filter(([tm, v]) => typeof v === 'number' && tm.slice(0, 13) <= now).slice(-48);
    if (keep.length < 24) throw new Error('too few points');
    return {
      times: keep.map(([tm]) => tm),
      temps: keep.map(([, v]) => v as number),
      source: 'open-meteo',
      note: `Real data: hourly air temperature at Barmer (${BARMER.lat}° N, ${BARMER.lon}° E), ${keep[0][0].replace('T', ' ')} to ${keep[keep.length - 1][0].replace('T', ' ')} India time, from Open-Meteo, fetched ${new Date().toLocaleString('en-GB')}.`,
    };
  } catch {
    return sampleSeries();
  }
}

export interface DriftPoint {
  hour: number;
  time: string;
  temp: number;
  drift: number;
  eve: number;
  qber: number;
  model: number;
  errEve: number;
  errNoise: number;
}

/** Drift = coupling x (T - mean T). Eve taps a fraction of photons from `eveFrom` onwards. One seeded BB84 run per hour. */
export function driftCurve(series: TempSeries, opts: { coupling: number; noise: number; eveFrom: number; eveFraction: number; seed: number; n: number }): DriftPoint[] {
  const mean = series.temps.reduce((a, b) => a + b, 0) / series.temps.length;
  return series.temps.map((temp, hour) => {
    const drift = opts.coupling * (temp - mean);
    const eve = hour >= opts.eveFrom ? opts.eveFraction : 0;
    const r = runBB84({ ...BB84_DEFAULTS, n: opts.n, seed: seedOf(opts.seed, 'drift', hour), channel: { noise: opts.noise, drift }, eve: { fraction: eve, strategy: 'random' } }, false);
    return { hour, time: series.times[hour], temp, drift, eve, qber: r.qberTrue, model: theoryBB84(eve, opts.noise, drift), errEve: r.errEve, errNoise: r.errNoise };
  });
}