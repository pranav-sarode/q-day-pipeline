import { GAMMAS, INV128, ZETAS, mod, type Poly } from './field';
import { ops } from './ops';
import { N } from './params';

/** Algorithm 9, NTT: seven layers of butterflies (len = 128, 64, ..., 2). Returns a new polynomial. */
export function ntt(f: Poly): Poly {
  const a = Uint16Array.from(f);
  let i = 1;
  let muls = 0;
  for (let len = 128; len >= 2; len >>= 1) {
    for (let start = 0; start < N; start += 2 * len) {
      const zeta = ZETAS[i++];
      for (let j = start; j < start + len; j++) {
        const t = mod(zeta * a[j + len]);
        muls++;
        a[j + len] = mod(a[j] - t);
        a[j] = mod(a[j] + t);
      }
    }
  }
  ops.ntt++;
  ops.nttMuls += muls;
  return a;
}

/** Algorithm 10, NTT^-1: the same butterflies run backwards, then a final scale by 128^-1 = 3303. */
export function nttInverse(fHat: Poly): Poly {
  const a = Uint16Array.from(fHat);
  let i = 127;
  let muls = 0;
  for (let len = 2; len <= 128; len <<= 1) {
    for (let start = 0; start < N; start += 2 * len) {
      const zeta = ZETAS[i--];
      for (let j = start; j < start + len; j++) {
        const t = a[j];
        a[j] = mod(t + a[j + len]);
        a[j + len] = mod(zeta * (a[j + len] - t));
        muls++;
      }
    }
  }
  for (let j = 0; j < N; j++) {
    a[j] = mod(a[j] * INV128);
    muls++;
  }
  ops.nttInverse++;
  ops.nttInverseMuls += muls;
  return a;
}

/** Algorithm 12, BaseCaseMultiply: (a0 + a1 X)(b0 + b1 X) mod (X^2 - gamma). */
export function baseCaseMultiply(a0: number, a1: number, b0: number, b1: number, gamma: number): [number, number] {
  ops.baseCaseMuls += 5; // a0 b0, a1 b1, (a1 b1) gamma, a0 b1, a1 b0
  return [mod(a0 * b0 + mod(a1 * b1) * gamma), mod(a0 * b1 + a1 * b0)];
}

/** Algorithm 11, MultiplyNTTs: 128 independent degree-1 products, one per pair of coefficients. */
export function multiplyNtts(fHat: Poly, gHat: Poly): Poly {
  const h = new Uint16Array(N);
  for (let i = 0; i < 128; i++) {
    const [c0, c1] = baseCaseMultiply(fHat[2 * i], fHat[2 * i + 1], gHat[2 * i], gHat[2 * i + 1], GAMMAS[i]);
    h[2 * i] = c0;
    h[2 * i + 1] = c1;
  }
  ops.multiplyNtts++;
  return h;
}

export function polyAdd(f: Poly, g: Poly): Poly {
  const h = new Uint16Array(N);
  for (let j = 0; j < N; j++) h[j] = mod(f[j] + g[j]);
  return h;
}

export function polySub(f: Poly, g: Poly): Poly {
  const h = new Uint16Array(N);
  for (let j = 0; j < N; j++) h[j] = mod(f[j] - g[j]);
  return h;
}

/** Reference product in R_q = Z_q[X]/(X^256 + 1): 65,536 coefficient products, where X^256 = -1. */
export function schoolbookMultiply(f: Poly, g: Poly): Poly {
  const acc = new Array<number>(N).fill(0);
  let muls = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const p = f[i] * g[j];
      muls++;
      if (i + j < N) acc[i + j] += p;
      else acc[i + j - N] -= p;
    }
  }
  const h = new Uint16Array(N);
  for (let k = 0; k < N; k++) h[k] = mod(acc[k]);
  ops.schoolbook++;
  ops.schoolbookMuls += muls;
  return h;
}