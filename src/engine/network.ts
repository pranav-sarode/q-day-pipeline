import { type BB84Config, BB84_DEFAULTS, E91_DEFAULTS, type Channel, h2, runBB84, runB92, runE91, B92_DEFAULTS, toeplitz, bitsToBytes } from './qkd';
import { seedOf } from './rng';

/**
 * The pipeline network. Illustrative layout built from public facts about India's heated crude line from Barmer
 * (Rajasthan) to the Gujarat coast: Viramgam pump station about 330 km from the field, Salaya export terminal about
 * 261 km further. Node positions between those are approximate; every hop stays under 100 km of fibre.
 */
export type Protocol = 'BB84' | 'E91' | 'B92';
export type NodeKind = 'control' | 'trusted' | 'pump' | 'terminal';

export interface PipeNode {
  id: string;
  name: string;
  short: string;
  km: number;
  kind: NodeKind;
  role: string;
}

export interface Hop {
  id: string;
  from: string;
  to: string;
  km: number;
  protocol: Protocol;
  note: string;
}

export const NODES: PipeNode[] = [
  { id: 'N0', name: 'Barmer terminal', short: 'Barmer', km: 0, kind: 'control', role: 'Control centre: sends every command' },
  { id: 'N1', name: 'Desert installation A', short: 'Inst. A', km: 95, kind: 'trusted', role: 'Trusted node, Thar desert' },
  { id: 'N2', name: 'Desert installation B', short: 'Inst. B', km: 180, kind: 'trusted', role: 'Trusted node, heating zone 3' },
  { id: 'N3', name: 'Installation C', short: 'Inst. C', km: 255, kind: 'trusted', role: 'Trusted node' },
  { id: 'N4', name: 'Viramgam pump station', short: 'Viramgam', km: 330, kind: 'pump', role: 'Pumps and take-off point; branch line' },
  { id: 'N5', name: 'Installation D', short: 'Inst. D', km: 420, kind: 'trusted', role: 'Trusted node, valve SV-14' },
  { id: 'N6', name: 'Installation E', short: 'Inst. E', km: 510, kind: 'trusted', role: 'Trusted node' },
  { id: 'N7', name: 'Salaya export terminal', short: 'Salaya', km: 591, kind: 'terminal', role: 'Delivery end on the coast' },
];

export const HOPS: Hop[] = [
  { id: 'H1', from: 'N0', to: 'N1', km: 95, protocol: 'BB84', note: 'First hop out of the control centre' },
  { id: 'H2', from: 'N1', to: 'N2', km: 85, protocol: 'E91', note: 'Longest unmanned desert span: entangled source in a sealed hut mid-span' },
  { id: 'H3', from: 'N2', to: 'N3', km: 75, protocol: 'BB84', note: 'Desert span' },
  { id: 'H4', from: 'N3', to: 'N4', km: 75, protocol: 'BB84', note: 'Into Viramgam' },
  { id: 'H5', from: 'N4', to: 'N5', km: 90, protocol: 'BB84', note: 'Viramgam towards the coast' },
  { id: 'H6', from: 'N5', to: 'N6', km: 90, protocol: 'BB84', note: 'Coastal plain' },
  { id: 'H7', from: 'N6', to: 'N7', km: 81, protocol: 'BB84', note: 'Into Salaya' },
];

/** A short branch line off Viramgam, run with cheap two-state B92 senders. */
export const BRANCH: Hop = { id: 'B1', from: 'N4', to: 'BR', km: 12, protocol: 'B92', note: 'Branch line spur: low-cost B92 sender' };

export const nodeById = (id: string) => NODES.find((n) => n.id === id);

/* ------------------------------------------------------------------ link physics */

/**
 * Key-rate model for one hop, ideal single photons (stated assumption): fibre loss 0.2 dB/km, detector efficiency
 * 20%, dark-count probability 1e-6 per detector per pulse, 1% optical misalignment, 100 MHz pulses, error
 * correction at 1.16 times the Shannon limit. Asymptotic rate = pulses x sift factor x clicks x (1 - f h(e) - h(e)).
 */
export const OPTICS = { alpha: 0.2, detector: 0.2, dark: 1e-6, misalignment: 0.01, pulseRate: 1e8, ec: 1.16 };

export function linkModel(protocol: Protocol, km: number) {
  const transmittance = 10 ** ((-OPTICS.alpha * km) / 10);
  const eta = protocol === 'E91' ? transmittance * OPTICS.detector ** 2 : transmittance * OPTICS.detector;
  const click = eta + 2 * OPTICS.dark;
  const qber = (OPTICS.misalignment * eta + OPTICS.dark) / click;
  const sift = protocol === 'BB84' ? 0.5 : protocol === 'B92' ? 0.25 : 2 / 9;
  const limit = protocol === 'B92' ? 0.05 : 0.11;
  const fraction = qber > limit ? 0 : Math.max(0, 1 - OPTICS.ec * h2(qber) - h2(qber));
  return { transmittance, lossDb: OPTICS.alpha * km, qber, rate: OPTICS.pulseRate * sift * click * fraction };
}

/** The distance where the model's key rate first reaches zero. */
export function cliffKm(protocol: Protocol): number {
  let lo = 0;
  let hi = 600;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (linkModel(protocol, mid).rate > 0) lo = mid;
    else hi = mid;
  }
  return lo;
}

export const formatRate = (r: number) => (r >= 1e6 ? `${(r / 1e6).toFixed(1)} Mbit/s` : r >= 1e3 ? `${(r / 1e3).toFixed(1)} kbit/s` : `${r.toFixed(0)} bit/s`);

/* ------------------------------------------------------------------ one QKD session per hop */

export interface HopRun {
  hop: Hop;
  qber: number;
  qberZ?: number;
  qberX?: number;
  S?: number;
  abort: boolean;
  reason: string;
  sifted: number;
  finalLength: number;
  /** 32 bytes of final key from this hop, or null when the hop aborted. */
  key: Uint8Array | null;
  eveErrors: number;
  noiseErrors: number;
}

export interface HopConditions {
  channel: Channel;
  eveFraction: number;
  source: BB84Config['source'];
  bias: number;
  eveStrategy: BB84Config['eve']['strategy'];
  perBasis: boolean;
}

/** Run the hop's protocol with enough photons for a 256-bit key, then privacy-amplify with Toeplitz hashing. */
export function runHop(hop: Hop, cond: HopConditions, seed: number): HopRun {
  const s = seedOf(seed, hop.id);
  if (hop.protocol === 'E91') {
    const r = runE91({ ...E91_DEFAULTS, n: 9000, seed: s, channel: cond.channel, eveFraction: cond.eveFraction });
    const bits = r.records.filter((x) => x.use === 'key').map((x) => x.aOut);
    return finish(hop, r.qber, r.alarm, r.reason, r.keyPairs, r.finalLength, bits, s, r.errEve, r.errNoise, { S: r.S });
  }
  if (hop.protocol === 'B92') {
    const r = runB92({ ...B92_DEFAULTS, n: 6000, seed: s, channel: cond.channel, eveFraction: cond.eveFraction });
    const bits = r.records.filter((x) => x.conclusive).map((x) => x.aBit);
    return finish(hop, r.qber, r.abort, r.abort ? `QBER ${(r.qber * 100).toFixed(1)}% is above B92's 5% limit` : '', r.conclusive, r.finalLength, bits, s, r.errEve, r.errNoise, {});
  }
  const r = runBB84({
    ...BB84_DEFAULTS,
    n: 3000,
    seed: s,
    channel: cond.channel,
    eve: { fraction: cond.eveFraction, strategy: cond.eveStrategy },
    source: cond.source,
    bias: cond.bias,
    perBasis: cond.perBasis,
  });
  return finish(hop, r.qber, r.abort, r.reason, r.sifted, r.finalLength, r.aliceKey, s, r.errEve, r.errNoise, { qberZ: r.qberZ, qberX: r.qberX });
}

function finish(
  hop: Hop,
  qber: number,
  abort: boolean,
  reason: string,
  sifted: number,
  finalLength: number,
  bits: number[],
  seed: number,
  eveErrors: number,
  noiseErrors: number,
  extra: { S?: number; qberZ?: number; qberX?: number },
): HopRun {
  const ok = !abort && finalLength >= 256 && bits.length >= 256;
  const key = ok ? bitsToBytes(toeplitz(bits.slice(0, Math.min(bits.length, 1200)), 256, seed)) : null;
  return {
    hop,
    qber,
    abort: !ok,
    reason: abort ? reason : ok ? '' : 'not enough key bits for a 256-bit key',
    sifted,
    finalLength,
    key,
    eveErrors,
    noiseErrors,
    ...extra,
  };
}