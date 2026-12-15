import { useEffect, useMemo, useRef, useState } from 'react';
import { BRANCH, HOPS, NODES, type Hop, type HopConditions, type HopRun, runHop } from '../engine/network';
import { hex } from '../engine/qkd';
import { seedOf } from '../engine/rng';
import { COMMANDS, type Command, type MlKemSession, type Relay, type Sealed, commandKey, hkdf, joukowskyBar, mlKemSession, open, relay, seal, stationName, tamper } from '../engine/scada';
import type { NetState } from './Map';
import { Assumptions, Btn, Note, Panel, Stats, Toggle, pct } from './kit';

/* ------------------------------------------------------------------ shared key state */

export function conditionsFor(net: NetState, hop: Hop): HopConditions {
  const bb84 = hop.protocol === 'BB84';
  return {
    channel: { noise: net.noise, drift: 0 },
    eveFraction: net.eveHop === hop.id ? 1 : 0,
    source: net.biased && bb84 ? 'biased' : 'fair',
    bias: 0.8,
    eveStrategy: net.biased && bb84 ? 'likely' : 'random',
    perBasis: net.perBasis,
  };
}

export function useRuns(net: NetState, epoch: number) {
  const seed = seedOf(net.seed, epoch);
  const runs = useMemo(() => HOPS.map((h) => runHop(h, conditionsFor(net, h), seed)), [net, seed]);
  const branch = useMemo(() => runHop(BRANCH, conditionsFor(net, BRANCH), seed), [net, seed]);
  return { runs, branch };
}

export type Requested = 'hybrid' | 'qkd-only' | 'legacy';
export type Effective = 'hybrid' | 'fallback' | 'qkd-only' | 'down' | 'legacy';

export interface StationKeys {
  station: string;
  route: HopRun[];
  relay: Relay;
  mlkem: MlKemSession;
  centreKey: Uint8Array | null;
  stationKey: Uint8Array | null;
  mode: Effective;
  attackerHasK: boolean;
}

export interface KeyState {
  epoch: number;
  K: Uint8Array;
  stations: Record<string, StationKeys>;
}

export const STATIONS = ['N2', 'N4', 'N5'];

export function useKeys(net: NetState, epoch: number, mode: Requested, runs: HopRun[]): KeyState | null {
  const [state, setState] = useState<KeyState | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const K = crypto.getRandomValues(new Uint8Array(32));
      const legacySecret = crypto.getRandomValues(new Uint8Array(32));
      const stations: Record<string, StationKeys> = {};
      for (const sid of STATIONS) {
        const idx = HOPS.findIndex((h) => h.to === sid);
        const route = runs.slice(0, idx + 1);
        const rel = relay(route, K);
        const ml = mlKemSession();
        let eff: Effective;
        let ck: Uint8Array | null = null;
        let sk: Uint8Array | null = null;
        if (mode === 'legacy') {
          eff = 'legacy';
          ck = sk = await hkdf(legacySecret, `legacy RSA/ECC session | epoch ${epoch}`);
        } else if (mode === 'qkd-only') {
          if (rel.ok) {
            eff = 'qkd-only';
            ck = sk = await commandKey('qkd-only', K, ml.centreSecret, epoch);
          } else eff = 'down';
        } else if (rel.ok) {
          eff = 'hybrid';
          ck = await commandKey('hybrid', K, ml.centreSecret, epoch);
          sk = await commandKey('hybrid', K, ml.stationSecret, epoch);
        } else {
          eff = 'fallback';
          ck = await commandKey('fallback', null, ml.centreSecret, epoch);
          sk = await commandKey('fallback', null, ml.stationSecret, epoch);
        }
        const intermediates = route.slice(0, -1).map((r) => r.hop.to);
        const attackerHasK = !!net.hacked && rel.ok && intermediates.includes(net.hacked);
        stations[sid] = { station: sid, route, relay: rel, mlkem: ml, centreKey: ck, stationKey: sk, mode: eff, attackerHasK };
      }
      if (live) setState({ epoch, K, stations });
    })();
    return () => {
      live = false;
    };
  }, [runs, mode, net.hacked, epoch]);
  return state;
}

const MODE_LABEL: Record<Effective, string> = {
  hybrid: 'Hybrid: QKD key + ML-KEM-768',
  fallback: 'Fallback: ML-KEM-768 only (a span alarmed)',
  'qkd-only': 'QKD only',
  down: 'Down: no key (QKD only, a span alarmed)',
  legacy: 'Legacy: RSA/ECC key exchange',
};
const MODE_TONE: Record<Effective, string> = { hybrid: 'text-pass', fallback: 'text-amber', 'qkd-only': 'text-cyan', down: 'text-break', legacy: 'text-break' };

/* ------------------------------------------------------------------ the SCADA console */

interface LogLine {
  t: string;
  epoch: number;
  seq: number;
  station: string;
  what: string;
  ok: boolean;
  why: string;
  mode: string;
}

export function ScadaConsole({ keys, mode, setMode, epoch, setEpoch, net }: { keys: KeyState | null; mode: Requested; setMode: (m: Requested) => void; epoch: number; setEpoch: (e: number) => void; net: NetState }) {
  const [log, setLog] = useState<LogLine[]>([]);
  const lastSeq = useRef<Record<string, number>>({});
  const nextSeq = useRef<Record<string, number>>({});
  const [last, setLast] = useState<Sealed | null>(null);
  const [heating, setHeating] = useState(true);
  const [temp, setTemp] = useState(65);
  const [pump, setPump] = useState({ speed: 78, discharge: 62 });
  const [valve, setValve] = useState<{ open: boolean; surge: number | null }>({ open: true, surge: null });
  const [left, setLeft] = useState(120);
  const [cooler, setCooler] = useState(100);
  const [failing, setFailing] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      setTemp((t) => (heating ? Math.min(65, t + 1.5) : Math.max(32, t - 0.8)));
      setCooler((c) => (failing ? Math.max(18, c - 4) : Math.min(100, c + 6)));
      setLeft((s) => {
        if (s <= 1) {
          setEpoch(epoch + 1);
          return 120;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [heating, epoch, setEpoch, failing]);

  useEffect(() => {
    lastSeq.current = {};
    nextSeq.current = {};
    setLast(null);
  }, [epoch, mode]);

  function apply(body: string) {
    if (body === 'HEAT ZONE-3 OFF') setHeating(false);
    else if (body.startsWith('HEAT ZONE-3 SETPOINT')) setHeating(true);
    else if (body.startsWith('PUMP P2 SPEED')) setPump((p) => ({ ...p, speed: Number(body.split(' ').pop()) }));
    else if (body.startsWith('PUMP P2 DISCHARGE')) setPump((p) => ({ ...p, discharge: p.discharge - 5 }));
    else if (body.startsWith('VALVE SV-14 CLOSE')) setValve({ open: false, surge: joukowskyBar() });
  }

  function add(line: Omit<LogLine, 't' | 'epoch'>) {
    setLog((l) => [{ ...line, t: new Date().toLocaleTimeString('en-GB'), epoch }, ...l].slice(0, 40));
  }

  async function deliver(sealed: Sealed, what: string) {
    const st = keys?.stations[sealed.header.to];
    if (!st || !st.stationKey) {
      add({ seq: sealed.header.seq, station: sealed.header.to, what, ok: false, why: 'station has no key: the link is down', mode: st ? st.mode : '?' });
      return;
    }
    const v = await open(st.stationKey, sealed, lastSeq.current[sealed.header.to] ?? 0);
    if (v.ok) {
      lastSeq.current[sealed.header.to] = sealed.header.seq;
      apply(v.body);
    }
    add({ seq: sealed.header.seq, station: sealed.header.to, what, ok: v.ok, why: v.ok ? 'tag verified, sequence fresh' : v.why, mode: st.mode });
  }

  async function send(cmd: Command) {
    const st = keys?.stations[cmd.station];
    if (!st || !st.centreKey) {
      add({ seq: 0, station: cmd.station, what: cmd.label, ok: false, why: 'no command key: QKD-only has nothing to fall back on, so a tap stops operations', mode: st ? st.mode : '?' });
      return;
    }
    const seq = (nextSeq.current[cmd.station] ?? 0) + 1;
    nextSeq.current[cmd.station] = seq;
    const sealed = await seal(st.centreKey, { from: 'N0', to: cmd.station, seq, epoch, mode: st.mode }, cmd.body);
    setLast(sealed);
    await deliver(sealed, cmd.label);
  }

  async function forge() {
    const cmd = COMMANDS.find((c) => c.id === 'heat-off')!;
    const st = keys?.stations[cmd.station];
    if (!st) return;
    let key: Uint8Array;
    let held: string;
    if (st.mode === 'legacy' && st.centreKey) {
      key = st.centreKey;
      held = 'a quantum computer recovered the RSA/ECC session key';
    } else if (st.attackerHasK && st.mode === 'qkd-only' && keys) {
      key = await commandKey('qkd-only', keys.K, new Uint8Array(32), epoch);
      held = `hacked ${net.hacked} logged the relayed QKD key`;
    } else if (st.attackerHasK && keys) {
      key = await commandKey('hybrid', keys.K, crypto.getRandomValues(new Uint8Array(32)), epoch);
      held = `hacked ${net.hacked} logged the QKD key but has no ML-KEM secret`;
    } else {
      key = crypto.getRandomValues(new Uint8Array(32));
      held = net.hacked ? `hacked ${net.hacked} is not on the route to ${cmd.station}: a guessed key` : 'no node hacked: a guessed key';
    }
    const seq = (lastSeq.current[cmd.station] ?? 0) + 1;
    const sealed = await seal(key, { from: 'N0', to: cmd.station, seq, epoch, mode: st.mode }, cmd.body);
    await deliver(sealed, `FORGED "${cmd.label}" (${held})`);
  }

  const heatingOk = temp >= 45;
  return (
    <Panel id="console" kicker="The application · SCADA console at Barmer control centre" title="Seal every command. Reject everything else." tone="text-quantum">
      <div className="flex flex-wrap items-center gap-2">
        <span className="hud text-text-3">Key mode</span>
        <Toggle on={mode === 'hybrid'} onClick={() => setMode('hybrid')}>Hybrid QKD + ML-KEM</Toggle>
        <Toggle on={mode === 'qkd-only'} onClick={() => setMode('qkd-only')}>QKD only</Toggle>
        <Toggle on={mode === 'legacy'} onClick={() => setMode('legacy')}>Legacy RSA/ECC (after Q-Day)</Toggle>
        <span className="ml-auto font-mono text-xs text-text-2">
          key epoch {epoch} · rotates in {left} s
        </span>
        <Btn tone="plain" onClick={() => { setEpoch(epoch + 1); setLeft(120); }}>
          Rotate now
        </Btn>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {STATIONS.map((sid) => {
          const st = keys?.stations[sid];
          const same = st?.centreKey && st.stationKey && hex(st.centreKey) === hex(st.stationKey);
          return (
            <div key={sid} className="rounded-xl border border-line bg-ink/70 p-3">
              <p className="text-sm">{sid} · {stationName(sid)}</p>
              <p className={`mt-1 text-xs ${st ? MODE_TONE[st.mode] : 'text-text-3'}`}>{st ? MODE_LABEL[st.mode] : 'deriving keys…'}</p>
              <p className="mt-1 font-mono text-[11px] text-text-3">{st?.centreKey ? `key ${hex(st.centreKey, 6)} ${same ? '✓ both ends' : '✗ mismatch'}` : 'no key'}</p>
              {st?.relay.brokenAt && <p className="mt-1 text-[11px] text-amber">QKD relay stops at {st.relay.brokenAt}</p>}
              {st?.attackerHasK && <p className="mt-1 text-[11px] text-break">hacked {net.hacked} sees this route&apos;s QKD key</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1fr]">
        <div>
          <p className="hud text-text-3">Send a command</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {COMMANDS.map((c) => (
              <Btn key={c.id} tone={c.danger ? 'violet' : 'cyan'} onClick={() => send(c)}>
                {c.label}
              </Btn>
            ))}
          </div>
          <p className="hud mt-5 text-text-3">Attack it</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn tone="red" disabled={!last} onClick={() => last && deliver(tamper(last), 'TAMPERED copy of the last command (1 bit flipped)')}>
              Tamper with the last command
            </Btn>
            <Btn tone="red" disabled={!last} onClick={() => last && deliver(last, 'REPLAY of the last command')}>
              Replay the last command
            </Btn>
            <Btn tone="red" onClick={forge}>
              Forge &quot;heating zone 3 OFF&quot;
            </Btn>
          </div>
          <Note>
            Hack a node on the twin, then forge: in Hybrid mode the forgery fails because the node never sees the ML-KEM half. Switch to QKD only and it gets
            through; switch to Legacy and a quantum computer forges it with no hacked node at all. Tap a span: Hybrid falls back to ML-KEM and keeps working, QKD
            only goes dark.
          </Note>
        </div>
        <div className="rounded-xl border border-line bg-ink/70 p-4">
          <p className="hud text-text-3">The line, as the twin sees it (illustrative physics)</p>
          <Stats
            items={[
              ['Heating zone 3', heating ? 'ON, holding 65 °C' : 'OFF, cooling', heating ? 'text-pass' : 'text-break'],
              ['Zone 3 crude temperature', `${temp.toFixed(1)} °C`, heatingOk ? 'text-pass' : 'text-break'],
              ['Viramgam pump P2', `${pump.speed}% · ${pump.discharge} bar`],
              ['Valve SV-14', valve.open ? 'open' : 'closed', valve.open ? 'text-pass' : 'text-amber'],
            ]}
          />
          <div className="mt-4 rounded-lg border border-line p-3">
            <p className="text-xs text-text-3">Viramgam hydraulic unit · simulated readings, updated every second</p>
            {(() => {
              const oil = 45 + (100 - cooler) * 0.35 + (pump.speed - 78) * 0.1 - (62 - pump.discharge) * 0.6;
              const status = cooler < 40 || oil > 68 ? 'FAULT' : cooler < 70 || oil > 58 ? 'WARNING' : 'OK';
              return (
                <>
                  <p className="mt-1 font-mono text-sm">
                    cooler {cooler.toFixed(0)}% · oil {oil.toFixed(1)} °C · discharge {pump.discharge} bar ·{' '}
                    <span className={status === 'OK' ? 'text-pass' : status === 'WARNING' ? 'text-amber' : 'text-break'}>{status}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Btn tone={failing ? 'plain' : 'red'} onClick={() => setFailing(!failing)}>
                      {failing ? 'Repair the cooler' : 'Simulate a failing cooler'}
                    </Btn>
                    {status !== 'OK' && (
                      <Btn tone="violet" onClick={() => send(COMMANDS.find((c) => c.id === 'pump-down')!)}>
                        Twin suggests: reduce pump pressure (send sealed)
                      </Btn>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
          {!heatingOk && <p className="mt-3 text-sm text-break">Below about 45 °C the waxy crude starts to set in the pipe. Send &quot;hold 65 °C&quot; to recover.</p>}
          {valve.surge && <p className="mt-3 text-sm text-amber">Fast closure: Joukowsky surge ΔP = ρ·c·Δv ≈ {valve.surge.toFixed(0)} bar on top of line pressure.</p>}
          <div className="mt-3 flex gap-2">
            <Btn tone="plain" onClick={() => { setHeating(true); setTemp(65); setValve({ open: true, surge: null }); setPump({ speed: 78, discharge: 62 }); }}>
              Reset the line
            </Btn>
          </div>
        </div>
      </div>
      <div className="mt-5 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-elevated/60 text-[11px] text-text-3">
            <tr>
              {['Time', 'Epoch · seq', 'Station', 'Command', 'Key', 'Result'].map((h) => (
                <th key={h} className="px-3 py-2 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {log.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-3 text-text-3">
                  The audit log is empty. Send a command.
                </td>
              </tr>
            )}
            {log.map((l, i) => (
              <tr key={i} className="border-t border-line/70">
                <td className="px-3 py-1.5 font-mono text-xs">{l.t}</td>
                <td className="px-3 py-1.5 font-mono text-xs">
                  {l.epoch} · {l.seq}
                </td>
                <td className="px-3 py-1.5 text-xs">{l.station}</td>
                <td className="px-3 py-1.5 text-xs">{l.what}</td>
                <td className="px-3 py-1.5 text-xs text-text-3">{l.mode}</td>
                <td className={`px-3 py-1.5 text-xs ${l.ok ? 'text-pass' : 'text-break'}`}>{l.ok ? 'ACCEPTED' : `REJECTED: ${l.why}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Assumptions
        items={[
          'Commands are sealed with AES-256-GCM (Web Crypto). The header (sender, station, sequence number, key epoch, mode) is authenticated data; the nonce is the epoch and sequence number.',
          'Hybrid key = HKDF-SHA-256(QKD key ‖ ML-KEM-768 shared secret). ML-KEM-768 is our Round 1 FIPS 203 implementation, run end to end between the control centre and each station.',
          'Keys rotate every 120 s, as JPMorgan’s QKD-secured link does; each epoch runs fresh QKD sessions on every span.',
          'Legacy mode stands for today’s RSA/ECC key exchange: the twin assumes a quantum computer has recovered its key (Q-Day).',
          'Plant physics is illustrative: a simple cooling curve for heating zone 3 and the Joukowsky rule for a fast valve closure (850 kg/m³, 1,100 m/s, 1.5 m/s).',
        ]}
      />
    </Panel>
  );
}

/* ------------------------------------------------------------------ Lab 06: the trusted-node relay */

export function RelayLab({ keys, net }: { keys: KeyState | null; net: NetState }) {
  const st = keys?.stations['N5'];
  const sOk = st?.mlkem && hex(st.mlkem.centreSecret) === hex(st.mlkem.stationSecret);
  return (
    <Panel id="lab-relay" kicker="Lab 06 · trusted-node network, Barmer to installation D" title="Relay the key, and see who else saw it" tone="text-amber">
      <Note>
        Barmer draws a fresh 256-bit key K. On every span it sends K one-time-padded with that span&apos;s QKD key; the next node removes the pad and pads it again
        for the next span. Every trusted node holds K in clear for a moment: that is the trusted-node assumption. ML-KEM-768 runs end to end beside it, so
        no node ever sees the second half of the final key.
      </Note>
      {!st ? (
        <p className="mt-4 text-sm text-text-3">Deriving keys…</p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-elevated/60 text-[11px] text-text-3">
                <tr>
                  {['Span', 'Protocol', 'Span QKD key (first bytes)', 'On the fibre: K ⊕ span key', 'Next node now holds'].map((h) => (
                    <th key={h} className="px-3 py-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="font-mono text-xs">
                {st.relay.steps.map((s, i) => {
                  const run = st.route[i];
                  const node = NODES.find((n) => n.id === s.to);
                  const hacked = net.hacked === s.to;
                  return (
                    <tr key={s.hop} className="border-t border-line/70">
                      <td className="px-3 py-1.5">
                        {s.hop} {s.from}→{s.to}
                      </td>
                      <td className="px-3 py-1.5">{run.hop.protocol}</td>
                      <td className="px-3 py-1.5">{run.key ? hex(run.key, 8) : <span className="text-break">none: {run.reason}</span>}</td>
                      <td className="px-3 py-1.5">{s.padded ? hex(s.padded, 8) : '—'}</td>
                      <td className={`px-3 py-1.5 ${hacked ? 'text-break' : ''}`}>
                        {s.ok ? `K = ${hex(keys!.K, 6)}` : '—'} {node?.short}
                        {hacked ? ' ← HACKED: logs K' : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <Stats
              items={[
                ['End-to-end K (QKD relay)', st.relay.ok ? hex(keys!.K, 8) : `stopped at ${st.relay.brokenAt}`, st.relay.ok ? 'text-pass' : 'text-break'],
                ['ML-KEM-768 encapsulation key', `${st.mlkem.ek.length} bytes`],
                ['ML-KEM ciphertext', `${st.mlkem.ciphertext.length} bytes`],
                ['ML-KEM secret, both ends', sOk ? 'identical ✓' : 'mismatch', sOk ? 'text-pass' : 'text-break'],
                ['Final key mode', MODE_LABEL[st.mode], MODE_TONE[st.mode]],
                ['Spans on this route', `${st.route.length}, ${st.route.reduce((a, r) => a + r.hop.km, 0)} km`],
              ]}
            />
          </div>
          <p className="mt-3 text-sm text-text-2">
            {st.relay.ok
              ? net.hacked && st.attackerHasK
                ? `${net.hacked} is hacked and logged K. It still cannot make the final key: HKDF needs the ML-KEM secret too.`
                : 'Every span delivered its key; the relay is complete.'
              : `The relay stopped at ${st.relay.brokenAt}: that span alarmed. Stations beyond it switch to ML-KEM-only keys and keep running.`}
          </p>
        </>
      )}
      <Assumptions items={['Each span runs its own protocol session (BB84, or E91 on H2) and privacy-amplifies to a 256-bit key with Toeplitz hashing.', 'One-time pad per span: K ⊕ span key. A span key is used once per epoch.', 'Trusted nodes are physically guarded installations; the hacked-node drill shows what one bad node can and cannot do.', `Seeds: span sessions use FNV-1a(seed ${net.seed} | epoch | span id).`]} />
    </Panel>
  );
}

export const share = pct;