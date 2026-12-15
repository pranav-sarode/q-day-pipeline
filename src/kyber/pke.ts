import { byteDecode, byteEncode, compressPoly, decompressPoly } from './encode';
import type { Poly } from './field';
import { G, PRF, concat } from './hash';
import { multiplyNtts, ntt, nttInverse, polyAdd, polySub } from './ntt';
import { N, type ParamSet } from './params';
import { samplePolyCbd, sampleNtt } from './sample';

type Vec = Poly[];
type Matrix = Poly[][];

/** A-hat[i][j] = SampleNTT(rho || j || i). Note the byte order: j first, then i (Algorithm 13, line 5). */
export function generateMatrix(rho: Uint8Array, k: number): Matrix {
  const A: Matrix = [];
  for (let i = 0; i < k; i++) {
    A.push([]);
    for (let j = 0; j < k; j++) A[i].push(sampleNtt(concat(rho, Uint8Array.of(j, i))));
  }
  return A;
}

/** Sum over j of a[j] * b[j], all in the NTT domain. */
function dotNtt(a: Vec, b: Vec): Poly {
  let acc: Poly = new Uint16Array(N);
  for (let j = 0; j < a.length; j++) acc = polyAdd(acc, multiplyNtts(a[j], b[j]));
  return acc;
}

const encodeVec = (d: number, v: Vec) => concat(...v.map((p) => byteEncode(d, p)));

function decodeVec(d: number, bytes: Uint8Array, k: number): Vec {
  return Array.from({ length: k }, (_, i) => byteDecode(d, bytes.subarray(32 * d * i, 32 * d * (i + 1))));
}

/** Algorithm 13, K-PKE.KeyGen(d): t-hat = A-hat * s-hat + e-hat. */
export function kpkeKeyGen(p: ParamSet, d: Uint8Array) {
  const [rho, sigma] = G(concat(d, Uint8Array.of(p.k)));
  const A = generateMatrix(rho, p.k);
  let n = 0;
  const s: Vec = [];
  for (let i = 0; i < p.k; i++) s.push(samplePolyCbd(p.eta1, PRF(p.eta1, sigma, n++)));
  const e: Vec = [];
  for (let i = 0; i < p.k; i++) e.push(samplePolyCbd(p.eta1, PRF(p.eta1, sigma, n++)));
  const sHat = s.map(ntt);
  const eHat = e.map(ntt);
  const tHat = A.map((row, i) => polyAdd(dotNtt(row, sHat), eHat[i]));
  const ek = concat(encodeVec(12, tHat), rho);
  const dk = encodeVec(12, sHat);
  return { ek, dk, trace: { rho, sigma, A, s, e, sHat, eHat, tHat } };
}

/** Algorithm 14, K-PKE.Encrypt(ek, m, r): u = A^T y + e1, v = t^T y + e2 + Decompress_1(m). */
export function kpkeEncrypt(p: ParamSet, ek: Uint8Array, m: Uint8Array, r: Uint8Array) {
  const tHat = decodeVec(12, ek.subarray(0, 384 * p.k), p.k);
  const rho = ek.subarray(384 * p.k, 384 * p.k + 32);
  const A = generateMatrix(rho, p.k);
  let n = 0;
  const y: Vec = [];
  for (let i = 0; i < p.k; i++) y.push(samplePolyCbd(p.eta1, PRF(p.eta1, r, n++)));
  const e1: Vec = [];
  for (let i = 0; i < p.k; i++) e1.push(samplePolyCbd(p.eta2, PRF(p.eta2, r, n++)));
  const e2 = samplePolyCbd(p.eta2, PRF(p.eta2, r, n));
  const yHat = y.map(ntt);
  const u = A.map((_, i) => polyAdd(nttInverse(dotNtt(A.map((row) => row[i]), yHat)), e1[i]));
  const mu = decompressPoly(1, byteDecode(1, m));
  const v = polyAdd(polyAdd(nttInverse(dotNtt(tHat, yHat)), e2), mu);
  const c1 = encodeVec(p.du, u.map((poly) => compressPoly(p.du, poly)));
  const c2 = byteEncode(p.dv, compressPoly(p.dv, v));
  return { c: concat(c1, c2), trace: { tHat, rho, A, y, e1, e2, yHat, u, mu, v } };
}

/** Algorithm 15, K-PKE.Decrypt(dk, c): w = v' - NTT^-1(s-hat^T * NTT(u')), then round each coefficient to a bit. */
export function kpkeDecrypt(p: ParamSet, dk: Uint8Array, c: Uint8Array) {
  const c1 = c.subarray(0, 32 * p.du * p.k);
  const c2 = c.subarray(32 * p.du * p.k, 32 * (p.du * p.k + p.dv));
  const uPrime = decodeVec(p.du, c1, p.k).map((poly) => decompressPoly(p.du, poly));
  const vPrime = decompressPoly(p.dv, byteDecode(p.dv, c2));
  const sHat = decodeVec(12, dk, p.k);
  const w = polySub(vPrime, nttInverse(dotNtt(sHat, uPrime.map(ntt))));
  const m = byteEncode(1, compressPoly(1, w));
  return { m, trace: { uPrime, vPrime, sHat, w } };
}