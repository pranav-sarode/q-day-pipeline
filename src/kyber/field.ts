import { N, Q, ZETA } from './params';

/** A polynomial in R_q: 256 coefficients, each in [0, q). */
export type Poly = Uint16Array;
export const zeroPoly = (): Poly => new Uint16Array(N);

/** Reduce any integer into [0, q). */
export function mod(a: number): number {
  const r = a % Q;
  return r < 0 ? r + Q : r;
}

export const add = (a: number, b: number) => mod(a + b);
export const sub = (a: number, b: number) => mod(a - b);
export const mul = (a: number, b: number) => mod(a * b);

/** a^e mod q by square-and-multiply. */
export function pow(a: number, e: number): number {
  let result = 1;
  let base = mod(a);
  let exp = e;
  while (exp > 0) {
    if (exp & 1) result = mul(result, base);
    base = mul(base, base);
    exp >>= 1;
  }
  return result;
}

/** Reverse the 7 low bits of i (FIPS 203, BitRev7). */
export function bitRev7(i: number): number {
  let r = 0;
  for (let b = 0; b < 7; b++) r |= ((i >> b) & 1) << (6 - b);
  return r;
}

/** zeta^BitRev7(i) mod q, i = 0..127: the twiddle factors of NTT and NTT^-1 (FIPS 203, Appendix A). */
export const ZETAS: readonly number[] = Array.from({ length: 128 }, (_, i) => pow(ZETA, bitRev7(i)));

/** zeta^(2 BitRev7(i) + 1) mod q, i = 0..127: the factors used by MultiplyNTTs (FIPS 203, Appendix A). */
export const GAMMAS: readonly number[] = Array.from({ length: 128 }, (_, i) => pow(ZETA, 2 * bitRev7(i) + 1));

/** 128^-1 mod q, the scale factor at the end of NTT^-1. */
export const INV128 = pow(128, Q - 2);