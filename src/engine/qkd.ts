import { mulberry32, seedOf, streams } from './rng';

/**
 * The quantum engine: BB84, B92 and E91 over one fibre span, with channel noise and an intercept-resend eavesdropper.
 *
 * Model (stated once, used everywhere):
 * - Photons are ideal single photons carrying a polarisation angle. Measuring with a polariser at angle t gives
 *   "pass" (bit 0) with probability cos^2(pol - t) (Malus's law, which is the Born rule for polarisation qubits).
 * - Bases: rectilinear "+" measures at 0 degrees (H = 0, V = 1); diagonal "x" measures at 45 degrees (D = 0, A = 1).
 * - Channel noise is depolarising: with probability p the photon's polarisation is scrambled, so a measurement in
 *   the matching basis is wrong half the time. QBER from noise alone = p/2.
 * - Polarisation drift rotates every photon by a fixed angle d in the fibre. QBER from drift alone = sin^2(d).
 * - Eve taps a fraction f of photons near the sender, measures each in a basis of her choice and resends what she saw.
 * - Every error is tagged with its cause from the simulator's ground truth: a sifted photon that Eve measured in
 *   the wrong basis counts as Eve's, every other error counts as the channel's. Real Alice and Bob cannot see these
 *   tags; the twin shows them so noise and eavesdropping can be separated in the analysis.
 */

export type Bit = 0 | 1;
/** 0 = rectilinear (+), 1 = diagonal (x). */
export type Basis = 0 | 1;
export const BASIS_ANGLE = [0, 45] as const;
export const BASIS_SYMBOL = ['+', '×'] as const;

export interface Channel {
  /** Depolarising probability p (0..1). */
  noise: number;
  /** Polarisation drift, degrees. */
  drift: number;
}

export type EveStrategy = 'random' | 'likely' | 'predict';
export interface Eve {
  /** Fraction of photons Eve intercepts (0..1). */
  fraction: number;
  /** random: a fair coin per photon; likely: always the basis a biased source favours; predict: replay a predictable source. */
  strategy: EveStrategy;
}

/** Where Alice's and Bob's basis choices come from. */
export type BasisSource = 'fair' | 'biased' | 'predictable';

const DEG = Math.PI / 180;
/** Probability that a photon polarised at `pol` passes a polariser at `angle`. */
export const passProbability = (pol: number, angle: number) => Math.cos((pol - angle) * DEG) ** 2;
const prepare = (bit: Bit, basis: Basis) => BASIS_ANGLE[basis] + 90 * bit;
function measure(pol: number, scrambled: boolean, angle: number, r: number): Bit {
  const p0 = scrambled ? 0.5 : passProbability(pol, angle);
  return r < p0 ? 0 : 1;
}

/** Binary entropy h(p) in bits. */
export function h2(p: number): number {
  if (p <= 0 || p >= 1) return 0;
  return -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);
}

export type Cause = 'none' | 'eve' | 'noise';

/* ------------------------------------------------------------------ BB84 */

export interface BB84Config {
  n: number;
  seed: number;
  channel: Channel;
  eve: Eve;
  source: BasisSource;
  /** Probability of the rectilinear basis when the source is biased. */
  bias: number;
  /** Fraction of sifted bits Alice and Bob reveal publicly to estimate the QBER. */
  sampleFraction: number;
  /** Abort above this estimated QBER. */
  threshold: number;
  /** Also check each basis on its own (the defence against biased bases). */
  perBasis: boolean;
}

export const BB84_DEFAULTS: BB84Config = {
  n: 2000,
  seed: 42,
  channel: { noise: 0, drift: 0 },
  eve: { fraction: 0, strategy: 'random' },
  source: 'fair',
  bias: 0.8,
  sampleFraction: 0.2,
  threshold: 0.11,
  perBasis: true,
};

export interface PhotonRecord {
  i: number;
  aBit: Bit;
  aBasis: Basis;
  /** Polarisation Alice sent, degrees. */
  sent: number;
  tapped: boolean;
  eBasis: Basis | -1;
  eBit: Bit | -1;
  scrambled: boolean;
  bBasis: Basis;
  bBit: Bit;
  sifted: boolean;
  revealed: boolean;
  error: boolean;
  cause: Cause;
}

export interface KeyStats {
  sent: number;
  sifted: number;
  /** Ground truth over every sifted bit. */
  errors: number;
  errEve: number;
  errNoise: number;
  qberTrue: number;
  /** What Alice and Bob see: the publicly revealed sample. */
  revealed: number;
  revealedErrors: number;
  qber: number;
  zRevealed: number;
  zErrors: number;
  qberZ: number;
  xRevealed: number;
  xErrors: number;
  qberX: number;
  abort: boolean;
  reason: string;
  /** Sifted bits kept for the key (not revealed). */
  keyLength: number;
  /** Kept bits whose value Eve knows exactly. */
  eveKnows: number;
  /** Secret-key fraction after error correction and privacy amplification (asymptotic). */
  secretFraction: number;
  /** The same formula on the pooled QBER only: what a check that ignores bases would believe. */
  naiveFraction: number;
  finalLength: number;
}

export interface BB84Result extends KeyStats {
  config: BB84Config;
  photons: PhotonRecord[];
  aliceKey: Bit[];
  bobKey: Bit[];
}

function eveBasis(cfg: BB84Config, aBasis: Basis, r: number): Basis {
  if (cfg.eve.strategy === 'predict' && cfg.source === 'predictable') return aBasis;
  if (cfg.eve.strategy === 'likely' && cfg.source === 'biased') return cfg.bias >= 0.5 ? 0 : 1;
  return r < 0.5 ? 0 : 1;
}

/** Run BB84. With keep = false the per-photon records and keys are skipped (for large studies). */
export function runBB84(cfg: BB84Config, keep = true): BB84Result {
  const s = streams(cfg.seed);
  // A predictable source: a clock-seeded generator. Eve guesses the seed and replays it (modelled as knowing aBasis).
  const weak = mulberry32(seedOf(cfg.seed, 'clock'));
  const pRect = cfg.source === 'biased' ? cfg.bias : 0.5;
  const photons: PhotonRecord[] = [];
  const aliceKey: Bit[] = [];
  const bobKey: Bit[] = [];
  let sifted = 0, errors = 0, errEve = 0, errNoise = 0, revealed = 0, revealedErrors = 0;
  let zRev = 0, zErr = 0, xRev = 0, xErr = 0, keyLength = 0, eveKnows = 0;
  for (let i = 0; i < cfg.n; i++) {
    const aBit: Bit = s.aliceBits() < 0.5 ? 0 : 1;
    const ra = s.aliceBases();
    const rb = s.bobBases();
    const rw = weak();
    const aBasis: Basis = cfg.source === 'predictable' ? (rw < 0.5 ? 0 : 1) : ra < pRect ? 0 : 1;
    const bBasis: Basis = rb < pRect ? 0 : 1;
    let pol = prepare(aBit, aBasis);
    const sent = pol;
    const rTap = s.eve(), rEb = s.eve(), rEm = s.eve();
    let tapped = false;
    let eB: Basis | -1 = -1;
    let eBit: Bit | -1 = -1;
    if (rTap < cfg.eve.fraction) {
      tapped = true;
      const b = eveBasis(cfg, aBasis, rEb);
      const bit = measure(pol, false, BASIS_ANGLE[b], rEm);
      eB = b;
      eBit = bit;
      pol = prepare(bit, b);
    }
    pol += cfg.channel.drift;
    const scrambled = s.channel() < cfg.channel.noise;
    const bBit = measure(pol, scrambled, BASIS_ANGLE[bBasis], s.measure());
    const isSifted = aBasis === bBasis;
    const error = isSifted && bBit !== aBit;
    const mismatch = tapped && eB !== aBasis;
    const cause: Cause = !error ? 'none' : mismatch ? 'eve' : 'noise';
    let isRevealed = false;
    const rs = s.sample();
    if (isSifted) {
      sifted++;
      if (error) {
        errors++;
        if (cause === 'eve') errEve++;
        else errNoise++;
      }
      isRevealed = rs < cfg.sampleFraction;
      if (isRevealed) {
        revealed++;
        if (error) revealedErrors++;
        if (aBasis === 0) {
          zRev++;
          if (error) zErr++;
        } else {
          xRev++;
          if (error) xErr++;
        }
      } else {
        keyLength++;
        if (tapped && eB === aBasis) eveKnows++;
        if (keep) {
          aliceKey.push(aBit);
          bobKey.push(bBit);
        }
      }
    }
    if (keep)
      photons.push({ i, aBit, aBasis, sent, tapped, eBasis: eB, eBit, scrambled, bBasis, bBit, sifted: isSifted, revealed: isRevealed, error, cause });
  }
  const stats = finishStats(cfg, {
    sent: cfg.n, sifted, errors, errEve, errNoise, revealed, revealedErrors, zRev, zErr, xRev, xErr, keyLength, eveKnows,
  });
  return { ...stats, config: cfg, photons, aliceKey, bobKey };
}

const MIN_BASIS_SAMPLE = 20;

function finishStats(
  cfg: { threshold: number; perBasis: boolean },
  c: { sent: number; sifted: number; errors: number; errEve: number; errNoise: number; revealed: number; revealedErrors: number; zRev: number; zErr: number; xRev: number; xErr: number; keyLength: number; eveKnows: number },
): KeyStats {
  const qber = c.revealed ? c.revealedErrors / c.revealed : 0;
  const qberZ = c.zRev ? c.zErr / c.zRev : 0;
  const qberX = c.xRev ? c.xErr / c.xRev : 0;
  const th = cfg.threshold;
  const zBad = c.zRev >= MIN_BASIS_SAMPLE && qberZ > th;
  const xBad = c.xRev >= MIN_BASIS_SAMPLE && qberX > th;
  let reason = '';
  if (qber > th) reason = `QBER ${(qber * 100).toFixed(1)}% is above the ${(th * 100).toFixed(0)}% limit`;
  else if (cfg.perBasis && (zBad || xBad))
    reason = `the ${zBad ? 'rectilinear' : 'diagonal'} basis shows ${((zBad ? qberZ : qberX) * 100).toFixed(1)}% errors (limit ${(th * 100).toFixed(0)}%)`;
  const abort = reason !== '';
  const naiveFraction = Math.max(0, 1 - 2 * h2(qber));
  const perBasisFraction = Math.max(0, 1 - h2(qberZ) - h2(qberX));
  const secretFraction = abort ? 0 : cfg.perBasis ? perBasisFraction : naiveFraction;
  return {
    sent: c.sent,
    sifted: c.sifted,
    errors: c.errors,
    errEve: c.errEve,
    errNoise: c.errNoise,
    qberTrue: c.sifted ? c.errors / c.sifted : 0,
    revealed: c.revealed,
    revealedErrors: c.revealedErrors,
    qber,
    zRevealed: c.zRev,
    zErrors: c.zErr,
    qberZ,
    xRevealed: c.xRev,
    xErrors: c.xErr,
    qberX,
    abort,
    reason,
    keyLength: c.keyLength,
    eveKnows: c.eveKnows,
    secretFraction,
    naiveFraction,
    finalLength: Math.floor(secretFraction * c.keyLength),
  };
}

/** Expected BB84 QBER for random-basis intercept-resend on a fraction f, depolarising p and drift d degrees. */
export function theoryBB84(f: number, p: number, driftDeg = 0): number {
  const channelError = p / 2 + (1 - p) * Math.sin(driftDeg * DEG) ** 2;
  return (f / 2) * 0.5 + (1 - f / 2) * channelError;
}

/** Biased-basis attack: Eve always measures in the favoured basis. Expected pooled QBER and Eve's share of the key. */
export function theoryBiased(bias: number) {
  const same = bias * bias + (1 - bias) * (1 - bias);
  return { qber: ((1 - bias) * (1 - bias) * 0.5) / same, eveShare: (bias * bias) / same, qberZ: 0, qberX: 0.5 };
}

/* ------------------------------------------------------------------ B92 */

export interface B92Config {
  n: number;
  seed: number;
  channel: Channel;
  eveFraction: number;
  sampleFraction: number;
  threshold: number;
}

export const B92_DEFAULTS: B92Config = { n: 4000, seed: 42, channel: { noise: 0, drift: 0 }, eveFraction: 0, sampleFraction: 0.2, threshold: 0.05 };

export interface B92Record {
  i: number;
  aBit: Bit;
  sent: number;
  tapped: boolean;
  bBasis: Basis;
  outcome: Bit;
  conclusive: boolean;
  bBit: Bit | -1;
  error: boolean;
  cause: Cause;
}

export interface B92Result {
  config: B92Config;
  records: B92Record[];
  sent: number;
  conclusive: number;
  conclusiveRate: number;
  errors: number;
  errEve: number;
  errNoise: number;
  qberTrue: number;
  revealed: number;
  revealedErrors: number;
  qber: number;
  abort: boolean;
  keyLength: number;
  secretFraction: number;
  finalLength: number;
}

/**
 * B92: two non-orthogonal states. Bit 0 is sent as H (0 degrees), bit 1 as D (45 degrees). Bob measures in a random
 * basis and keeps only conclusive results: V in the rectilinear basis rules out H, so the bit was 1; A in the
 * diagonal basis rules out D, so the bit was 0.
 */
export function runB92(cfg: B92Config, keep = true): B92Result {
  const s = streams(cfg.seed);
  const records: B92Record[] = [];
  let conclusive = 0, errors = 0, errEve = 0, errNoise = 0, revealed = 0, revealedErrors = 0, keyLength = 0;
  for (let i = 0; i < cfg.n; i++) {
    const aBit: Bit = s.aliceBits() < 0.5 ? 0 : 1;
    let pol = aBit === 0 ? 0 : 45;
    const sent = pol;
    const bBasis: Basis = s.bobBases() < 0.5 ? 0 : 1;
    const rTap = s.eve(), rEb = s.eve(), rEm = s.eve();
    let tapped = false;
    let disturbed = false;
    if (rTap < cfg.eveFraction) {
      tapped = true;
      const eB: Basis = rEb < 0.5 ? 0 : 1;
      const eBit = measure(pol, false, BASIS_ANGLE[eB], rEm);
      // Eve leaves the state untouched only when she measured in the basis it belongs to (H in +, D in x).
      disturbed = eB !== (aBit === 0 ? 0 : 1);
      pol = prepare(eBit, eB);
    }
    pol += cfg.channel.drift;
    const scrambled = s.channel() < cfg.channel.noise;
    const outcome = measure(pol, scrambled, BASIS_ANGLE[bBasis], s.measure());
    const isConclusive = outcome === 1;
    const bBit: Bit | -1 = isConclusive ? (bBasis === 0 ? 1 : 0) : -1;
    const error = isConclusive && bBit !== aBit;
    const cause: Cause = !error ? 'none' : disturbed ? 'eve' : 'noise';
    const rs = s.sample();
    if (isConclusive) {
      conclusive++;
      if (error) {
        errors++;
        if (cause === 'eve') errEve++;
        else errNoise++;
      }
      if (rs < cfg.sampleFraction) {
        revealed++;
        if (error) revealedErrors++;
      } else keyLength++;
    }
    if (keep) records.push({ i, aBit, sent, tapped, bBasis, outcome, conclusive: isConclusive, bBit, error, cause });
  }
  const qber = revealed ? revealedErrors / revealed : 0;
  const abort = qber > cfg.threshold;
  // B92 tolerates far less noise than BB84; we use a conservative 1 - 2h(Q) only below its own threshold.
  const secretFraction = abort ? 0 : Math.max(0, 1 - 2 * h2(qber));
  return {
    config: cfg,
    records,
    sent: cfg.n,
    conclusive,
    conclusiveRate: conclusive / cfg.n,
    errors,
    errEve,
    errNoise,
    qberTrue: conclusive ? errors / conclusive : 0,
    revealed,
    revealedErrors,
    qber,
    abort,
    keyLength,
    secretFraction,
    finalLength: Math.floor(secretFraction * keyLength),
  };
}

/* ------------------------------------------------------------------ E91 */

/** Analyser angles (polariser degrees). Matching pairs (22.5, 22.5) and (45, 45) make the key; four pairs make CHSH. */
export const E91_ALICE = [0, 22.5, 45] as const;
export const E91_BOB = [22.5, 45, 67.5] as const;

export interface E91Config {
  n: number;
  seed: number;
  channel: Channel;
  eveFraction: number;
  sampleFraction: number;
  /** Raise the alarm when the measured CHSH S falls to this or below: our margin above the classical limit of 2. */
  alarmS: number;
  threshold: number;
}

export const E91_DEFAULTS: E91Config = { n: 6000, seed: 42, channel: { noise: 0, drift: 0 }, eveFraction: 0, sampleFraction: 0.2, alarmS: 2.5, threshold: 0.11 };

export interface E91Record {
  i: number;
  a: number;
  b: number;
  aOut: Bit;
  bOut: Bit;
  tapped: boolean;
  use: 'key' | 'chsh' | 'discard';
}

export interface E91Result {
  config: E91Config;
  records: E91Record[];
  pairs: number;
  /** Correlation E(a, b) = P(same) - P(different) for the four CHSH settings. */
  correlations: { a: number; b: number; e: number; n: number }[];
  S: number;
  keyPairs: number;
  errors: number;
  errEve: number;
  errNoise: number;
  qberTrue: number;
  revealed: number;
  revealedErrors: number;
  qber: number;
  alarm: boolean;
  reason: string;
  keyLength: number;
  secretFraction: number;
  finalLength: number;
}

/**
 * E91 with a source of |Phi+> = (|HH> + |VV>)/sqrt2 pairs in a sealed hut mid-span. Without Eve, Alice's outcome is
 * random and Bob's photon collapses to the polarisation Alice found. Eve intercepts Bob's photon, measures it at 0 or
 * 45 degrees and resends it: that breaks the entanglement, so both photons now carry Eve's classical polarisation.
 */
export function runE91(cfg: E91Config, keep = true): E91Result {
  const s = streams(cfg.seed);
  const records: E91Record[] = [];
  const same = [0, 0, 0, 0];
  const total = [0, 0, 0, 0];
  const chshIndex = (ai: number, bi: number) => (ai === 0 && bi === 0 ? 0 : ai === 0 && bi === 2 ? 1 : ai === 2 && bi === 0 ? 2 : ai === 2 && bi === 2 ? 3 : -1);
  let keyPairs = 0, errors = 0, errEve = 0, errNoise = 0, revealed = 0, revealedErrors = 0, keyLength = 0;
  for (let i = 0; i < cfg.n; i++) {
    const ai = Math.min(2, Math.floor(s.aliceBases() * 3));
    const bi = Math.min(2, Math.floor(s.bobBases() * 3));
    const a = E91_ALICE[ai];
    const b = E91_BOB[bi];
    const rTap = s.eve(), rEa = s.eve(), rEbit = s.eve();
    const r1 = s.measure(), r2 = s.measure();
    const scrambled = s.channel() < cfg.channel.noise;
    let aOut: Bit;
    let bOut: Bit;
    const tapped = rTap < cfg.eveFraction;
    if (tapped) {
      const pol = (rEa < 0.5 ? 0 : 45) + (rEbit < 0.5 ? 0 : 90);
      aOut = measure(pol, false, a, r1);
      bOut = measure(pol + cfg.channel.drift, scrambled, b, r2);
    } else {
      aOut = r1 < 0.5 ? 0 : 1;
      const pol = a + 90 * aOut;
      bOut = measure(pol + cfg.channel.drift, scrambled, b, r2);
    }
    const isKey = (ai === 1 && bi === 0) || (ai === 2 && bi === 1);
    const ci = chshIndex(ai, bi);
    const rs = s.sample();
    if (isKey) {
      keyPairs++;
      const error = aOut !== bOut;
      if (error) {
        errors++;
        if (tapped) errEve++;
        else errNoise++;
      }
      if (rs < cfg.sampleFraction) {
        revealed++;
        if (error) revealedErrors++;
      } else keyLength++;
    } else if (ci >= 0) {
      total[ci]++;
      if (aOut === bOut) same[ci]++;
    }
    if (keep) records.push({ i, a, b, aOut, bOut, tapped, use: isKey ? 'key' : ci >= 0 ? 'chsh' : 'discard' });
  }
  const settings: [number, number][] = [
    [0, 22.5],
    [0, 67.5],
    [45, 22.5],
    [45, 67.5],
  ];
  const correlations = settings.map(([a, b], k) => ({ a, b, n: total[k], e: total[k] ? (2 * same[k] - total[k]) / total[k] : 0 }));
  const S = correlations[0].e - correlations[1].e + correlations[2].e + correlations[3].e;
  const qber = revealed ? revealedErrors / revealed : 0;
  let reason = '';
  if (S <= cfg.alarmS) reason = `CHSH S = ${S.toFixed(2)} is at or below ${cfg.alarmS} (no entanglement left to trust)`;
  else if (qber > cfg.threshold) reason = `key QBER ${(qber * 100).toFixed(1)}% is above the ${(cfg.threshold * 100).toFixed(0)}% limit`;
  const alarm = reason !== '';
  const secretFraction = alarm ? 0 : Math.max(0, 1 - 2 * h2(qber));
  return {
    config: cfg,
    records,
    pairs: cfg.n,
    correlations,
    S,
    keyPairs,
    errors,
    errEve,
    errNoise,
    qberTrue: keyPairs ? errors / keyPairs : 0,
    revealed,
    revealedErrors,
    qber,
    alarm,
    reason,
    keyLength,
    secretFraction,
    finalLength: Math.floor(secretFraction * keyLength),
  };
}

/** Expected CHSH S: 2 sqrt2 (1 - p) for the clean pairs, sqrt2 (1 - p) for the pairs Eve broke. */
export function theoryS(f: number, p: number): number {
  return (1 - p) * ((1 - f) * 2 * Math.SQRT2 + f * Math.SQRT2);
}

/* ------------------------------------------------------------------ privacy amplification */

/**
 * Toeplitz hashing, the 2-universal hash that real QKD post-processing uses for privacy amplification: compresses
 * n key bits to m bits so that Eve's partial knowledge is squeezed out. The matrix comes from a public seed.
 */
export function toeplitz(bits: ArrayLike<number>, m: number, seed: number): Uint8Array {
  const n = bits.length;
  const r = mulberry32(seedOf(seed, 'toeplitz'));
  const diag = new Uint8Array(n + m - 1);
  for (let i = 0; i < diag.length; i++) diag[i] = r() < 0.5 ? 0 : 1;
  const out = new Uint8Array(m);
  for (let i = 0; i < m; i++) {
    let acc = 0;
    for (let j = 0; j < n; j++) if (bits[j]) acc ^= diag[i - j + n - 1];
    out[i] = acc;
  }
  return out;
}

export function bitsToBytes(bits: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let k = 0; k < 8; k++) v = (v << 1) | (bits[i * 8 + k] & 1);
    out[i] = v;
  }
  return out;
}

export const hex = (b: Uint8Array, max = 64) =>
  Array.from(b.subarray(0, max), (x) => x.toString(16).padStart(2, '0')).join('') + (b.length > max ? '…' : '');