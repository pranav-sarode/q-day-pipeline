import { ML_KEM_768 } from '../kyber/params';
import { decaps, encaps, keyGen } from '../kyber/ml-kem';
import { NODES, type HopRun } from './network';

/**
 * Keys and commands, end to end.
 *
 * 1. Each hop's QKD session leaves a 256-bit hop key at both of its ends.
 * 2. Trusted-node relay: the control centre picks a fresh 256-bit end-to-end key K and sends it hop by hop, each time
 *    one-time-padded with that hop's key. Every trusted node in between decrypts K and re-encrypts it, so every one
 *    of them sees K in clear: that is the trusted-node assumption, and its weak spot.
 * 3. ML-KEM-768 (our Round 1 implementation, FIPS 203) runs end to end between the control centre and the station.
 *    No trusted node ever sees its shared secret.
 * 4. Command key = HKDF-SHA-256(K || ML-KEM secret). To forge a command you need both halves.
 *    If a hop alarms and K cannot be relayed, the key falls back to ML-KEM alone: a tap cannot force a shutdown.
 * 5. Commands are sealed with AES-256-GCM. The header (sender, station, sequence number, key epoch) is authenticated
 *    data, and the nonce is the epoch and sequence number, so it never repeats under one key.
 */

export type KeyMode = 'hybrid' | 'fallback' | 'qkd-only' | 'legacy';

export interface Relay {
  ok: boolean;
  /** End-to-end QKD key K, or null if a hop on the route has no key. */
  key: Uint8Array | null;
  /** What each hop carried and what each node on the route saw. */
  steps: { hop: string; from: string; to: string; padded: Uint8Array | null; ok: boolean }[];
  brokenAt: string | null;
}

export const xor = (a: Uint8Array, b: Uint8Array) => a.map((v, i) => v ^ b[i]);

export function relay(route: HopRun[], k: Uint8Array): Relay {
  const steps: Relay['steps'] = [];
  let current: Uint8Array | null = k;
  let brokenAt: string | null = null;
  for (const run of route) {
    if (!run.key || !current) {
      if (!brokenAt) brokenAt = run.hop.id;
      steps.push({ hop: run.hop.id, from: run.hop.from, to: run.hop.to, padded: null, ok: false });
      current = null;
      continue;
    }
    const padded = xor(current, run.key);
    // The next node removes the pad with the same hop key it shares with the sender.
    current = xor(padded, run.key);
    steps.push({ hop: run.hop.id, from: run.hop.from, to: run.hop.to, padded, ok: true });
  }
  return { ok: brokenAt === null, key: brokenAt === null ? k : null, steps, brokenAt };
}

export interface MlKemSession {
  ek: Uint8Array;
  ciphertext: Uint8Array;
  /** The station's copy and the control centre's copy of the shared secret: equal when all is well. */
  centreSecret: Uint8Array;
  stationSecret: Uint8Array;
}

/** The station owns an ML-KEM-768 key pair; the control centre encapsulates to it. */
export function mlKemSession(): MlKemSession {
  const { ek, dk } = keyGen(ML_KEM_768);
  const { K, c } = encaps(ML_KEM_768, ek);
  const { K: K2 } = decaps(ML_KEM_768, dk, c);
  return { ek, ciphertext: c, centreSecret: K, stationSecret: K2 };
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export async function hkdf(ikm: Uint8Array, info: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new Uint8Array(ikm), 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) }, key, 256);
  return new Uint8Array(bits);
}

export function concatBytes(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** The command key for one epoch. hybrid: QKD key and ML-KEM secret. fallback: ML-KEM alone. qkd-only: QKD alone. */
export async function commandKey(mode: KeyMode, qkd: Uint8Array | null, mlkem: Uint8Array, epoch: number): Promise<Uint8Array> {
  const info = `Q-Day Pipeline command key | epoch ${epoch} | ${mode}`;
  if (mode === 'hybrid' && qkd) return hkdf(concatBytes(qkd, mlkem), info);
  if (mode === 'qkd-only' && qkd) return hkdf(qkd, info);
  return hkdf(mlkem, info);
}

export interface Header {
  from: string;
  to: string;
  seq: number;
  epoch: number;
  mode: string;
}

export interface Sealed {
  header: Header;
  nonce: Uint8Array;
  ciphertext: Uint8Array;
}

function nonceOf(epoch: number, seq: number) {
  const n = new Uint8Array(12);
  const v = new DataView(n.buffer);
  v.setUint32(0, epoch);
  v.setUint32(8, seq);
  return n;
}

const aesKey = (k: Uint8Array) => crypto.subtle.importKey('raw', new Uint8Array(k), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
const aad = (h: Header) => enc.encode(JSON.stringify(h));

export async function seal(key: Uint8Array, header: Header, body: string): Promise<Sealed> {
  const nonce = nonceOf(header.epoch, header.seq);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad(header) }, await aesKey(key), enc.encode(body));
  return { header, nonce, ciphertext: new Uint8Array(ct) };
}

export type Verdict = { ok: true; body: string } | { ok: false; why: string };

/** The station's check: authentic under its key, and newer than the last command it accepted. */
export async function open(key: Uint8Array, sealed: Sealed, lastSeq: number): Promise<Verdict> {
  if (sealed.header.seq <= lastSeq) return { ok: false, why: `replay: sequence ${sealed.header.seq} is not newer than ${lastSeq}` };
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(sealed.nonce), additionalData: aad(sealed.header) }, await aesKey(key), new Uint8Array(sealed.ciphertext));
    return { ok: true, body: dec.decode(pt) };
  } catch {
    return { ok: false, why: 'AES-GCM authentication tag did not verify: wrong key or altered bytes' };
  }
}

/** Flip one bit of the ciphertext, as a tap that edits traffic would. */
export function tamper(s: Sealed): Sealed {
  const c = s.ciphertext.slice();
  c[Math.floor(c.length / 2)] ^= 0x04;
  return { ...s, ciphertext: c };
}

export interface Command {
  id: string;
  station: string;
  label: string;
  body: string;
  danger: string | null;
}

export const COMMANDS: Command[] = [
  { id: 'heat-hold', station: 'N2', label: 'Heating zone 3: hold 65 °C', body: 'HEAT ZONE-3 SETPOINT 65C', danger: null },
  { id: 'heat-off', station: 'N2', label: 'Heating zone 3: OFF', body: 'HEAT ZONE-3 OFF', danger: 'Zone 3 cools; the waxy crude starts to set in the pipe.' },
  { id: 'pump-82', station: 'N4', label: 'Viramgam pump P2: 82% speed', body: 'PUMP P2 SPEED 82', danger: null },
  { id: 'pump-down', station: 'N4', label: 'Viramgam pump P2: reduce pressure', body: 'PUMP P2 DISCHARGE -5BAR', danger: null },
  { id: 'valve-fast', station: 'N5', label: 'Valve SV-14: close in 2 s', body: 'VALVE SV-14 CLOSE 2S', danger: 'A fast closure sends a surge of about 14 bar up the line.' },
];

export const stationName = (id: string) => NODES.find((n) => n.id === id)?.name ?? id;

/** Joukowsky surge for an instant valve closure: dP = rho c dv (crude 850 kg/m3, wave speed 1100 m/s, 1.5 m/s). */
export function joukowskyBar(rho = 850, c = 1100, dv = 1.5) {
  return (rho * c * dv) / 1e5;
}