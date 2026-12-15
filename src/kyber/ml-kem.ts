import { byteDecode, byteEncode } from './encode';
import { G, H, J, concat } from './hash';
import { type ParamSet, sizes } from './params';
import { kpkeDecrypt, kpkeEncrypt, kpkeKeyGen } from './pke';

/** Compare without an early exit. This is a teaching implementation, not a side-channel-hardened one. */
function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Algorithm 16, ML-KEM.KeyGen_internal(d, z): dk = dk_PKE || ek || H(ek) || z. */
export function keyGenInternal(p: ParamSet, d: Uint8Array, z: Uint8Array) {
  const pke = kpkeKeyGen(p, d);
  const ek = pke.ek;
  const dk = concat(pke.dk, ek, H(ek), z);
  return { ek, dk, trace: pke.trace };
}

/** Algorithm 17, ML-KEM.Encaps_internal(ek, m): (K, r) = G(m || H(ek)), then c = K-PKE.Encrypt(ek, m, r). */
export function encapsInternal(p: ParamSet, ek: Uint8Array, m: Uint8Array) {
  const [K, r] = G(concat(m, H(ek)));
  const enc = kpkeEncrypt(p, ek, m, r);
  return { K, c: enc.c, trace: { m, r, ...enc.trace } };
}

/**
 * Algorithm 18, ML-KEM.Decaps_internal(dk, c): decrypt, re-encrypt, compare.
 * A mismatch returns K-bar = J(z || c) instead of an error: implicit rejection. It never throws.
 */
export function decapsInternal(p: ParamSet, dk: Uint8Array, c: Uint8Array) {
  const k = p.k;
  const dkPke = dk.subarray(0, 384 * k);
  const ekPke = dk.subarray(384 * k, 768 * k + 32);
  const h = dk.subarray(768 * k + 32, 768 * k + 64);
  const z = dk.subarray(768 * k + 64, 768 * k + 96);
  const dec = kpkeDecrypt(p, dkPke, c);
  const [kPrime, rPrime] = G(concat(dec.m, h));
  const kBar = J(concat(z, c));
  const cPrime = kpkeEncrypt(p, ekPke, dec.m, rPrime).c;
  const accepted = equalBytes(c, cPrime);
  return { K: accepted ? kPrime : kBar, accepted, trace: { mPrime: dec.m, kPrime, kBar, cPrime, w: dec.trace.w } };
}

/** Section 7.2 input check: the right length, and every coefficient of t-hat below q (the modulus check). */
export function checkEncapsulationKey(p: ParamSet, ek: Uint8Array): boolean {
  if (ek.length !== sizes(p).ek) return false;
  for (let i = 0; i < p.k; i++) {
    const chunk = ek.subarray(384 * i, 384 * (i + 1));
    if (!equalBytes(byteEncode(12, byteDecode(12, chunk)), chunk)) return false;
  }
  return true;
}

/** Section 7.3 input check: the right length, and the stored H(ek) matches the embedded ek (the hash check). */
export function checkDecapsulationKey(p: ParamSet, dk: Uint8Array): boolean {
  if (dk.length !== sizes(p).dk) return false;
  const k = p.k;
  return equalBytes(H(dk.subarray(384 * k, 768 * k + 32)), dk.subarray(768 * k + 32, 768 * k + 64));
}

/** Algorithm 19, ML-KEM.KeyGen: fresh random d and z from the browser's or Node's CSPRNG. */
export function keyGen(p: ParamSet) {
  return keyGenInternal(p, randomBytes(32), randomBytes(32));
}

/** Algorithm 20, ML-KEM.Encaps: check ek, then encapsulate with a fresh random m. */
export function encaps(p: ParamSet, ek: Uint8Array) {
  if (!checkEncapsulationKey(p, ek)) throw new Error('ML-KEM.Encaps: the encapsulation key failed the input check');
  return encapsInternal(p, ek, randomBytes(32));
}

/** Algorithm 21, ML-KEM.Decaps: check the ciphertext length and dk, then run Decaps_internal. */
export function decaps(p: ParamSet, dk: Uint8Array, c: Uint8Array) {
  if (c.length !== sizes(p).ct) throw new Error('ML-KEM.Decaps: the ciphertext has the wrong length');
  if (!checkDecapsulationKey(p, dk)) throw new Error('ML-KEM.Decaps: the decapsulation key failed the input check');
  return decapsInternal(p, dk, c);
}