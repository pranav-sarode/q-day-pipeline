import { QISKIT } from './qiskit';
import { mulberry32, seedOf, weakLcg } from './rng';

/**
 * The quantum random number generator every node uses, and the checks that guard it.
 *
 * Honest labels: in this browser, "Beam splitter" is a simulation. A photon hits a 50:50 beam splitter and the Born
 * rule picks the detector; the coin behind the Born rule is a seeded pseudo-random generator, so the output shows how
 * the checks behave, it is not physical quantum randomness. "Browser CSPRNG" is crypto.getRandomValues: unpredictable,
 * but not quantum. "File" tests bits from elsewhere, for example a Qiskit run.
 */
export type QrngSource = 'qiskit' | 'beamsplitter' | 'csprng' | 'clock' | 'sticky' | 'file';

export interface QrngConfig {
  source: QrngSource;
  n: number;
  seed: number;
  /** Probability that the photon reaches detector 1 (0.5 for an ideal splitter). */
  reflectivity: number;
  /** Detector afterpulsing: probability that a bit repeats the previous one (0.5 = none). */
  stickiness: number;
  fileBits?: Uint8Array;
}

export const QRNG_DEFAULTS: QrngConfig = { source: 'beamsplitter', n: 20000, seed: 42, reflectivity: 0.5, stickiness: 0.5 };

export function generateBits(cfg: QrngConfig): Uint8Array {
  if (cfg.source === 'file') return cfg.fileBits ?? new Uint8Array(0);
  if (cfg.source === 'qiskit') {
    const s = QISKIT.qrng.bits.slice(0, Math.min(cfg.n, QISKIT.qrng.bits.length));
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) === 49 ? 1 : 0;
    return b;
  }
  const out = new Uint8Array(cfg.n);
  if (cfg.source === 'csprng') {
    const bytes = new Uint8Array(Math.ceil(cfg.n / 8));
    for (let i = 0; i < bytes.length; i += 65536) crypto.getRandomValues(bytes.subarray(i, Math.min(bytes.length, i + 65536)));
    for (let i = 0; i < cfg.n; i++) out[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
    return out;
  }
  if (cfg.source === 'clock') {
    const r = weakLcg(seedOf(cfg.seed, 'clock'));
    for (let i = 0; i < cfg.n; i++) out[i] = r() < 0.5 ? 0 : 1;
    return out;
  }
  const r = mulberry32(seedOf(cfg.seed, 'beam-splitter'));
  if (cfg.source === 'sticky') {
    out[0] = r() < 0.5 ? 0 : 1;
    for (let i = 1; i < cfg.n; i++) out[i] = r() < cfg.stickiness ? out[i - 1] : 1 - out[i - 1];
    return out;
  }
  for (let i = 0; i < cfg.n; i++) out[i] = r() < cfg.reflectivity ? 1 : 0;
  return out;
}

/* ------------------------------------------------------------------ special functions */

/** Complementary error function (Numerical Recipes erfcc, relative error below 1.2e-7). */
export function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z - 1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}

function gammaln(xx: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = xx;
  let tmp = xx + 5.5;
  tmp -= (xx + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const v of c) ser += v / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / xx);
}

/** Regularised upper incomplete gamma Q(a, x), as NIST SP 800-22 uses for its p-values. */
export function igamc(a: number, x: number): number {
  if (x <= 0 || a <= 0) return 1;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 0; n < 1000; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-15) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - gammaln(a));
  }
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.exp(-x + a * Math.log(x) - gammaln(a)) * h;
}

/* ------------------------------------------------------------------ the checks */

export interface CheckResult {
  id: string;
  name: string;
  /** Where the check comes from. */
  ref: string;
  statistic: string;
  p?: number;
  pass: boolean;
  note: string;
}

const ALPHA = 0.01;

export function ones(bits: Uint8Array) {
  let k = 0;
  for (const b of bits) k += b;
  return k;
}

/** NIST SP 800-22, 2.1: is the share of ones close to one half? */
export function monobit(bits: Uint8Array): CheckResult {
  const n = bits.length;
  const s = 2 * ones(bits) - n;
  const sObs = Math.abs(s) / Math.sqrt(n);
  const p = erfc(sObs / Math.SQRT2);
  return { id: 'monobit', name: 'Monobit (frequency)', ref: 'NIST SP 800-22 §2.1', statistic: `ones ${((100 * ones(bits)) / n).toFixed(2)}%`, p, pass: p >= ALPHA, note: 'Is the share of ones close to one half?' };
}

/** NIST SP 800-22, 2.2: the same, inside blocks of 128 bits. */
export function blockFrequency(bits: Uint8Array, M = 128): CheckResult {
  const N = Math.floor(bits.length / M);
  let chi = 0;
  for (let i = 0; i < N; i++) {
    let k = 0;
    for (let j = 0; j < M; j++) k += bits[i * M + j];
    chi += (k / M - 0.5) ** 2;
  }
  chi *= 4 * M;
  const p = igamc(N / 2, chi / 2);
  return { id: 'block', name: 'Block frequency', ref: 'NIST SP 800-22 §2.2', statistic: `χ² = ${chi.toFixed(1)} over ${N} blocks of ${M}`, p, pass: p >= ALPHA, note: 'Is every block of 128 bits balanced too?' };
}

/** NIST SP 800-22, 2.3: do the bits switch between 0 and 1 as often as a fair coin would? */
export function runs(bits: Uint8Array): CheckResult {
  const n = bits.length;
  const pi = ones(bits) / n;
  if (Math.abs(pi - 0.5) >= 2 / Math.sqrt(n))
    return { id: 'runs', name: 'Runs', ref: 'NIST SP 800-22 §2.3', statistic: 'not applicable', p: 0, pass: false, note: 'Skipped: the monobit share is already too far from one half.' };
  let v = 1;
  for (let i = 1; i < n; i++) if (bits[i] !== bits[i - 1]) v++;
  const p = erfc(Math.abs(v - 2 * n * pi * (1 - pi)) / (2 * Math.sqrt(2 * n) * pi * (1 - pi)));
  return { id: 'runs', name: 'Runs', ref: 'NIST SP 800-22 §2.3', statistic: `${v} runs (expected ${Math.round(2 * n * pi * (1 - pi))})`, p, pass: p >= ALPHA, note: 'Do the bits switch between 0 and 1 as often as a fair coin?' };
}

/** A chi-square test on the four 2-bit patterns 00, 01, 10, 11 (non-overlapping pairs). */
export function pairs(bits: Uint8Array): CheckResult {
  const m = Math.floor(bits.length / 2);
  const c = [0, 0, 0, 0];
  for (let i = 0; i < m; i++) c[bits[2 * i] * 2 + bits[2 * i + 1]]++;
  const e = m / 4;
  const chi = c.reduce((acc, o) => acc + (o - e) ** 2 / e, 0);
  const p = igamc(1.5, chi / 2);
  return { id: 'pairs', name: 'Chi-square on bit pairs', ref: 'Pearson χ², 3 degrees of freedom', statistic: `00 ${c[0]} · 01 ${c[1]} · 10 ${c[2]} · 11 ${c[3]}`, p, pass: p >= ALPHA, note: 'Are 00, 01, 10 and 11 equally common?' };
}

/** NIST SP 800-90B 4.4.1, Repetition Count Test: cutoff 1 + ceil(20 / H) = 21 for H = 1 bit per sample. */
export function repetitionCount(bits: Uint8Array): CheckResult {
  const C = 21;
  let longest = 1;
  let run = 1;
  for (let i = 1; i < bits.length; i++) {
    run = bits[i] === bits[i - 1] ? run + 1 : 1;
    if (run > longest) longest = run;
  }
  return { id: 'rct', name: 'Repetition count (health test)', ref: 'NIST SP 800-90B §4.4.1', statistic: `longest run ${longest}, cutoff ${C}`, pass: longest < C, note: 'Catches a stuck detector: the same bit 21 times in a row.' };
}

/** NIST SP 800-90B 4.4.2, Adaptive Proportion Test: windows of 1024 samples, cutoff 589 for binary data with H = 1. */
export function adaptiveProportion(bits: Uint8Array): CheckResult {
  const W = 1024;
  const C = 589;
  let failed = 0;
  let windows = 0;
  let worst = 0;
  for (let start = 0; start + W <= bits.length; start += W) {
    windows++;
    const first = bits[start];
    let count = 0;
    for (let j = start; j < start + W; j++) if (bits[j] === first) count++;
    if (count > worst) worst = count;
    if (count >= C) failed++;
  }
  return { id: 'apt', name: 'Adaptive proportion (health test)', ref: 'NIST SP 800-90B §4.4.2', statistic: `${failed} of ${windows} windows failed, worst ${worst}/1024, cutoff ${C}`, pass: failed === 0, note: 'Catches a slow drift towards one value inside each 1024-bit window.' };
}

/** NIST SP 800-90B 6.3.1: the most-common-value min-entropy estimate, in bits per bit. */
export function minEntropy(bits: Uint8Array): { h: number; pMax: number } {
  const n = bits.length;
  const k = ones(bits);
  const pHat = Math.max(k, n - k) / n;
  const pU = Math.min(1, pHat + 2.576 * Math.sqrt((pHat * (1 - pHat)) / (n - 1)));
  return { h: -Math.log2(pU), pMax: pHat };
}

export function runChecks(bits: Uint8Array): CheckResult[] {
  if (bits.length < 1024) return [monobit(bits), runs(bits), pairs(bits), repetitionCount(bits)];
  return [monobit(bits), blockFrequency(bits), runs(bits), pairs(bits), repetitionCount(bits), adaptiveProportion(bits)];
}

/* ------------------------------------------------------------------ extractors */

/** Von Neumann: read pairs, 01 gives 0, 10 gives 1, 00 and 11 are dropped. Removes bias from independent bits. */
export function vonNeumann(bits: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i + 1 < bits.length; i += 2) if (bits[i] !== bits[i + 1]) out.push(bits[i]);
  return Uint8Array.from(out);
}

/**
 * Toeplitz extraction, block by block: 512 raw bits in, floor(512 x H x 0.9) out, where H is the measured min-entropy.
 * This also removes correlations that von Neumann cannot.
 */
export function toeplitzExtract(bits: Uint8Array, h: number, seed: number): Uint8Array {
  const B = 512;
  const m = Math.max(1, Math.floor(B * h * 0.9));
  const r = mulberry32(seedOf(seed, 'extractor'));
  const diag = new Uint8Array(B + m - 1);
  for (let i = 0; i < diag.length; i++) diag[i] = r() < 0.5 ? 0 : 1;
  const blocks = Math.floor(bits.length / B);
  const out = new Uint8Array(blocks * m);
  for (let b = 0; b < blocks; b++) {
    for (let i = 0; i < m; i++) {
      let acc = 0;
      for (let j = 0; j < B; j++) if (bits[b * B + j]) acc ^= diag[i - j + B - 1];
      out[b * m + i] = acc;
    }
  }
  return out;
}

/** Parse a text file of 0s and 1s (anything else is ignored). */
export function parseBits(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 48) out.push(0);
    else if (c === 49) out.push(1);
  }
  return Uint8Array.from(out);
}