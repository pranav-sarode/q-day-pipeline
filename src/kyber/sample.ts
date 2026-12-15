import { type Poly } from './field';
import { xof } from './hash';
import { N, Q } from './params';
export function sampleNtt(seed: Uint8Array): Poly {
  const read = xof(seed); const a = new Uint16Array(N); let j = 0;
  while (j < N) { const c = read(3); const d1 = c[0] + 256 * (c[1] % 16); const d2 = (c[1] >> 4) + 16 * c[2];
    if (d1 < Q) a[j++] = d1; if (d2 < Q && j < N) a[j++] = d2; }
  return a;
}
export function samplePolyCbd(eta: number, bytes: Uint8Array): Poly {
  const f = new Uint16Array(N); const bit = (i: number) => (bytes[i >> 3] >> (i & 7)) & 1;
  for (let i = 0; i < N; i++) { let x = 0, y = 0; for (let j = 0; j < eta; j++) { x += bit(2 * i * eta + j); y += bit(2 * i * eta + eta + j); } f[i] = (x - y + Q) % Q; }
  return f;
}