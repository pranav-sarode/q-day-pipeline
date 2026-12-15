import { type Poly } from './field';
import { N, Q } from './params';
export function byteEncode(d: number, f: Poly): Uint8Array {
  const m = d < 12 ? 1 << d : Q; const out = new Uint8Array(32 * d); let bit = 0;
  for (let i = 0; i < N; i++) { const a = f[i] % m; for (let j = 0; j < d; j++, bit++) out[bit >> 3] |= ((a >> j) & 1) << (bit & 7); }
  return out;
}
export function byteDecode(d: number, bytes: Uint8Array): Poly {
  const m = d < 12 ? 1 << d : Q; const f = new Uint16Array(N); let bit = 0;
  for (let i = 0; i < N; i++) { let a = 0; for (let j = 0; j < d; j++, bit++) a |= ((bytes[bit >> 3] >> (bit & 7)) & 1) << j; f[i] = a % m; }
  return f;
}
export function compress(d: number, x: number): number { return Math.floor((x * (1 << d) + (Q >> 1)) / Q) % (1 << d); }
export function decompress(d: number, y: number): number { return Math.floor((y * Q + (1 << (d - 1))) / (1 << d)); }
export const compressPoly = (d: number, f: Poly): Poly => f.map((x) => compress(d, x));
export const decompressPoly = (d: number, f: Poly): Poly => f.map((y) => decompress(d, y));