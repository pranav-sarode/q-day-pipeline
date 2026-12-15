import { describe, expect, it } from 'vitest';
import { BB84_DEFAULTS, B92_DEFAULTS, E91_DEFAULTS, runB92, runBB84, runE91, theoryBB84, theoryBiased, toeplitz } from './qkd';
import { QRNG_DEFAULTS, adaptiveProportion, generateBits, minEntropy, monobit, runChecks, runs, toeplitzExtract, vonNeumann } from './qrng';
import { HOPS, cliffKm, linkModel, runHop } from './network';
import { COMMANDS, commandKey, joukowskyBar, mlKemSession, open, relay, seal, tamper } from './scada';
import { STUDY_DEFAULTS, runPoint, summarise } from './study';

/** Reference values from the plan's section 6. Large photon counts keep the statistical error small. */
const big = { ...BB84_DEFAULTS, n: 40000, sampleFraction: 0.5 };

describe('BB84 reference values', () => {
  it('ideal channel: about half the photons survive sifting, no errors', () => {
    const r = runBB84(big, false);
    expect(r.sifted / r.sent).toBeGreaterThan(0.48);
    expect(r.sifted / r.sent).toBeLessThan(0.52);
    expect(r.errors).toBe(0);
    expect(r.abort).toBe(false);
  });
  it('full intercept-resend gives about 25% QBER, all errors tagged Eve, and aborts', () => {
    const r = runBB84({ ...big, eve: { fraction: 1, strategy: 'random' } }, false);
    expect(Math.abs(r.qberTrue - 0.25)).toBeLessThan(0.01);
    expect(r.errNoise).toBe(0);
    expect(r.abort).toBe(true);
  });
  it('Eve on a fraction f gives about f/4', () => {
    for (const f of [0.25, 0.5]) {
      const r = runBB84({ ...big, eve: { fraction: f, strategy: 'random' } }, false);
      expect(Math.abs(r.qberTrue - f / 4)).toBeLessThan(0.008);
    }
  });
  it('depolarising noise p gives p/2, all errors tagged noise', () => {
    for (const p of [0.04, 0.1, 0.2]) {
      const r = runBB84({ ...big, channel: { noise: p, drift: 0 } }, false);
      expect(Math.abs(r.qberTrue - p / 2)).toBeLessThan(0.008);
      expect(r.errEve).toBe(0);
    }
  });
  it('drift d gives sin^2(d)', () => {
    const r = runBB84({ ...big, channel: { noise: 0, drift: 15 } }, false);
    expect(Math.abs(r.qberTrue - Math.sin((15 * Math.PI) / 180) ** 2)).toBeLessThan(0.008);
  });
  it('noise and Eve together match the theory', () => {
    const r = runBB84({ ...big, channel: { noise: 0.1, drift: 0 }, eve: { fraction: 0.5, strategy: 'random' } }, false);
    expect(Math.abs(r.qberTrue - theoryBB84(0.5, 0.1))).toBeLessThan(0.008);
  });
  it('secret fraction 1 - 2h(Q) reaches zero near 11%', () => {
    const r = runBB84({ ...big, channel: { noise: 0.2, drift: 0 }, perBasis: false, threshold: 1 }, false);
    expect(r.naiveFraction).toBeGreaterThan(0);
    const r2 = runBB84({ ...big, channel: { noise: 0.24, drift: 0 }, perBasis: false, threshold: 1 }, false);
    expect(r2.naiveFraction).toBe(0);
  });
});

describe('the biased-QRNG attack', () => {
  const cfg = { ...big, source: 'biased' as const, bias: 0.8, eve: { fraction: 1, strategy: 'likely' as const } };
  it('pooled QBER about 2.9%, Eve holds about 94% of the key', () => {
    const r = runBB84({ ...cfg, perBasis: false }, false);
    const t = theoryBiased(0.8);
    expect(Math.abs(r.qberTrue - t.qber)).toBeLessThan(0.006);
    expect(Math.abs(r.eveKnows / r.keyLength - t.eveShare)).toBeLessThan(0.01);
    expect(r.abort).toBe(false);
  });
  it('the per-basis check sees 0% and 50% and aborts', () => {
    const r = runBB84(cfg, false);
    expect(r.qberZ).toBe(0);
    expect(Math.abs(r.qberX - 0.5)).toBeLessThan(0.05);
    expect(r.abort).toBe(true);
  });
  it('a predictable source lets Eve read everything at 0% QBER', () => {
    const r = runBB84({ ...big, source: 'predictable', eve: { fraction: 1, strategy: 'predict' } }, false);
    expect(r.errors).toBe(0);
    expect(r.eveKnows).toBe(r.keyLength);
  });
});

describe('B92 reference values', () => {
  const b = { ...B92_DEFAULTS, n: 60000 };
  it('about 25% conclusive and no errors on a clean line', () => {
    const r = runB92(b, false);
    expect(Math.abs(r.conclusiveRate - 0.25)).toBeLessThan(0.01);
    expect(r.errors).toBe(0);
  });
  it('full intercept-resend: conclusive about 37.5%, QBER about 33%', () => {
    const r = runB92({ ...b, eveFraction: 1 }, false);
    expect(Math.abs(r.conclusiveRate - 0.375)).toBeLessThan(0.01);
    expect(Math.abs(r.qberTrue - 1 / 3)).toBeLessThan(0.015);
  });
  it('noise p gives p/(1+p)', () => {
    const r = runB92({ ...b, channel: { noise: 0.1, drift: 0 } }, false);
    expect(Math.abs(r.qberTrue - 0.1 / 1.1)).toBeLessThan(0.01);
  });
});

describe('E91 reference values', () => {
  const e = { ...E91_DEFAULTS, n: 90000 };
  it('CHSH S about 2.83 on clean pairs, key without errors', () => {
    const r = runE91(e, false);
    expect(Math.abs(r.S - 2 * Math.SQRT2)).toBeLessThan(0.06);
    expect(r.errors).toBe(0);
    expect(r.alarm).toBe(false);
  });
  it('intercept-resend drops S to about 1.41, below the classical bound of 2', () => {
    const r = runE91({ ...e, eveFraction: 1 }, false);
    expect(r.S).toBeLessThan(2);
    expect(Math.abs(r.S - Math.SQRT2)).toBeLessThan(0.08);
    expect(Math.abs(r.qberTrue - 0.25)).toBeLessThan(0.015);
    expect(r.alarm).toBe(true);
  });
});

describe('QRNG checks', () => {
  it('a fair simulated beam splitter passes every check', () => {
    const bits = generateBits({ ...QRNG_DEFAULTS, n: 40000 });
    expect(runChecks(bits).every((c) => c.pass)).toBe(true);
    expect(minEntropy(bits).h).toBeGreaterThan(0.97);
  });
  it('a 55/45 splitter fails monobit; von Neumann removes the bias', () => {
    const bits = generateBits({ ...QRNG_DEFAULTS, n: 40000, reflectivity: 0.55 });
    expect(monobit(bits).pass).toBe(false);
    expect(monobit(vonNeumann(bits)).pass).toBe(true);
  });
  it('a sticky detector fails the runs test; Toeplitz extraction fixes it', () => {
    const bits = generateBits({ ...QRNG_DEFAULTS, source: 'sticky', n: 40000, stickiness: 0.6 });
    expect(runs(bits).pass).toBe(false);
    const out = toeplitzExtract(bits, minEntropy(bits).h * 0.6, 7);
    expect(runs(out).pass).toBe(true);
  });
  it('a stuck stretch trips the adaptive proportion health test', () => {
    const bits = generateBits({ ...QRNG_DEFAULTS, n: 8192 });
    bits.fill(1, 2048, 3072);
    expect(adaptiveProportion(bits).pass).toBe(false);
  });
  it('a clock-seeded generator passes the statistics anyway: tests cannot see predictability', () => {
    const bits = generateBits({ ...QRNG_DEFAULTS, source: 'clock', n: 40000 });
    expect(runChecks(bits).every((c) => c.pass)).toBe(true);
  });
});

describe('network and keys', () => {
  it('hop rates are positive under 100 km and the cliff is past 150 km', () => {
    for (const h of HOPS) expect(linkModel(h.protocol, h.km).rate).toBeGreaterThan(0);
    expect(cliffKm('BB84')).toBeGreaterThan(150);
  });
  it('a clean route relays the key; a tapped hop breaks it', () => {
    const cond = { channel: { noise: 0.02, drift: 0 }, eveFraction: 0, source: 'fair' as const, bias: 0.8, eveStrategy: 'random' as const, perBasis: true };
    const route = HOPS.map((h) => runHop(h, cond, 11));
    expect(route.every((r) => r.key)).toBe(true);
    const k = crypto.getRandomValues(new Uint8Array(32));
    expect(relay(route, k).ok).toBe(true);
    const tapped = HOPS.map((h, i) => runHop(h, i === 2 ? { ...cond, eveFraction: 1 } : cond, 11));
    const r = relay(tapped, k);
    expect(r.ok).toBe(false);
    expect(r.brokenAt).toBe('H3');
  });
  it('Toeplitz hashing is deterministic for a public seed', () => {
    const bits = Array.from({ length: 500 }, (_, i) => (i * 7) % 3 === 0 ? 1 : 0);
    expect(Array.from(toeplitz(bits, 64, 3))).toEqual(Array.from(toeplitz(bits, 64, 3)));
  });
});

describe('SCADA commands', () => {
  it('ML-KEM-768 gives both ends the same secret', () => {
    const s = mlKemSession();
    expect(Array.from(s.centreSecret)).toEqual(Array.from(s.stationSecret));
  });
  it('accepts a genuine command, rejects tampering, replays and a forger without the ML-KEM half', async () => {
    const s = mlKemSession();
    const qkd = crypto.getRandomValues(new Uint8Array(32));
    const key = await commandKey('hybrid', qkd, s.centreSecret, 1);
    const stationKey = await commandKey('hybrid', qkd, s.stationSecret, 1);
    const header = { from: 'N0', to: 'N2', seq: 1, epoch: 1, mode: 'hybrid' as const };
    const sealed = await seal(key, header, COMMANDS[0].body);
    expect(await open(stationKey, sealed, 0)).toEqual({ ok: true, body: COMMANDS[0].body });
    expect((await open(stationKey, tamper(sealed), 0)).ok).toBe(false);
    expect((await open(stationKey, sealed, 1)).ok).toBe(false);
    const forgerKey = await commandKey('hybrid', qkd, crypto.getRandomValues(new Uint8Array(32)), 1);
    const forged = await seal(forgerKey, { ...header, seq: 2 }, 'HEAT ZONE-3 OFF');
    expect((await open(stationKey, forged, 1)).ok).toBe(false);
  });
  it('Joukowsky surge is about 14 bar', () => {
    expect(Math.round(joukowskyBar())).toBe(14);
  });
});

describe('QBER study', () => {
  it('means sit on the theory curve', () => {
    const cfg = { ...STUDY_DEFAULTS, trials: 20, n: 4000 };
    for (const [p, f] of [[0.1, 0], [0, 1], [0.1, 0.5]] as const) {
      const s = summarise(runPoint(cfg, p, f));
      expect(Math.abs(s.mean - s.theory)).toBeLessThan(0.01);
    }
  });
});

describe('QPUF (Qiskit Aer data)', () => {
  it('every genuine session scores above the threshold and every fake controller below it', async () => {
    const { QPUF } = await import('./qpuf');
    for (const g of QPUF.scores.genuine) expect(g).toBeGreaterThanOrEqual(QPUF.threshold);
    for (const f of QPUF.scores.fake) expect(f).toBeLessThan(QPUF.threshold);
  });
});