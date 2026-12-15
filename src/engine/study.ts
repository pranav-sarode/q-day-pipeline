import { BB84_DEFAULTS, runBB84, theoryBB84 } from './qkd';
import { seedOf } from './rng';

/**
 * The systematic QBER study: depolarising noise against intercept-resend, many seeded runs per point. Each run uses
 * its own seed (base seed, noise, Eve, trial), so any single row can be reproduced on its own.
 */
export interface StudyConfig {
  noises: number[];
  eves: number[];
  trials: number;
  n: number;
  seed: number;
}

export const STUDY_DEFAULTS: StudyConfig = {
  noises: [0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.14, 0.16, 0.18, 0.2],
  eves: [0, 0.25, 0.5, 1],
  trials: 100,
  n: 2000,
  seed: 42,
};

export interface StudyRow {
  noise: number;
  eve: number;
  trial: number;
  seed: number;
  sent: number;
  sifted: number;
  errors: number;
  errEve: number;
  errNoise: number;
  qberTrue: number;
  qber: number;
  qberZ: number;
  qberX: number;
  abort: boolean;
}

export function runPoint(cfg: StudyConfig, noise: number, eve: number): StudyRow[] {
  const rows: StudyRow[] = [];
  for (let t = 0; t < cfg.trials; t++) {
    const seed = seedOf(cfg.seed, noise, eve, t);
    const r = runBB84({ ...BB84_DEFAULTS, n: cfg.n, seed, channel: { noise, drift: 0 }, eve: { fraction: eve, strategy: 'random' } }, false);
    rows.push({
      noise, eve, trial: t, seed, sent: r.sent, sifted: r.sifted, errors: r.errors, errEve: r.errEve, errNoise: r.errNoise,
      qberTrue: r.qberTrue, qber: r.qber, qberZ: r.qberZ, qberX: r.qberX, abort: r.abort,
    });
  }
  return rows;
}

export interface PointSummary {
  noise: number;
  eve: number;
  mean: number;
  sd: number;
  min: number;
  max: number;
  theory: number;
  eveShare: number;
  abortRate: number;
}

export function summarise(rows: StudyRow[]): PointSummary {
  const q = rows.map((r) => r.qberTrue);
  const mean = q.reduce((a, b) => a + b, 0) / q.length;
  const sd = Math.sqrt(q.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, q.length - 1));
  const errors = rows.reduce((a, r) => a + r.errors, 0);
  const eveErr = rows.reduce((a, r) => a + r.errEve, 0);
  return {
    noise: rows[0].noise,
    eve: rows[0].eve,
    mean,
    sd,
    min: Math.min(...q),
    max: Math.max(...q),
    theory: theoryBB84(rows[0].eve, rows[0].noise),
    eveShare: errors ? eveErr / errors : 0,
    abortRate: rows.filter((r) => r.abort).length / rows.length,
  };
}

export function toCsv(rows: StudyRow[]): string {
  const head = 'noise_p,eve_fraction,trial,seed,photons_sent,sifted,errors,errors_eve,errors_noise,qber_true,qber_sample,qber_rect,qber_diag,abort';
  const body = rows.map((r) =>
    [r.noise, r.eve, r.trial, r.seed, r.sent, r.sifted, r.errors, r.errEve, r.errNoise, r.qberTrue.toFixed(5), r.qber.toFixed(5), r.qberZ.toFixed(5), r.qberX.toFixed(5), r.abort ? 1 : 0].join(','),
  );
  return [head, ...body].join('\n');
}