/**
 * Seeded random numbers. Every experiment in Q-Day Pipeline takes a seed, so the same seed always gives the same
 * photons, bases, errors and keys: anyone can reproduce a run from its seed and settings.
 *
 * mulberry32 is a small, fast 32-bit generator. It is good enough for Monte Carlo simulation and statistics, and it
 * is NOT cryptographically secure: keys in the console come from the browser's crypto.getRandomValues instead.
 */
export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a over the parts: one stable 32-bit seed for a named stream ("alice-bases", "eve", ...). */
export function seedOf(...parts: (string | number)[]): number {
  let h = 2166136261;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** An independent stream for each role, all derived from one experiment seed. */
export function streams(seed: number) {
  return {
    aliceBits: mulberry32(seedOf(seed, 'alice-bits')),
    aliceBases: mulberry32(seedOf(seed, 'alice-bases')),
    bobBases: mulberry32(seedOf(seed, 'bob-bases')),
    eve: mulberry32(seedOf(seed, 'eve')),
    channel: mulberry32(seedOf(seed, 'channel')),
    measure: mulberry32(seedOf(seed, 'measure')),
    sample: mulberry32(seedOf(seed, 'sample')),
  };
}

/**
 * A deliberately weak generator: a 32-bit linear congruential generator seeded from the clock. Its output looks
 * random to statistical tests, but anyone who guesses the seed can replay every value. Used for the
 * "predictable bases" attack.
 */
export function weakLcg(seed: number): Rng {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}