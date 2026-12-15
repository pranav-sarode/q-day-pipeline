import { sha3_256, sha3_512, shake128, shake256 } from '@noble/hashes/sha3.js';
export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export const H = (s: Uint8Array): Uint8Array => sha3_256(s);
export const J = (s: Uint8Array): Uint8Array => shake256(s, { dkLen: 32 });
export function G(c: Uint8Array): [Uint8Array, Uint8Array] { const h = sha3_512(c); return [h.subarray(0, 32), h.subarray(32)]; }
export const PRF = (eta: number, s: Uint8Array, b: number): Uint8Array => shake256(concat(s, Uint8Array.of(b)), { dkLen: 64 * eta });
export function xof(seed: Uint8Array): (n: number) => Uint8Array { const x = shake128.create({}).update(seed); return (n) => x.xof(n); }