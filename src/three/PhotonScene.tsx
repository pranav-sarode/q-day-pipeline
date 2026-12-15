import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { C, bench, createStage, glass, glow, matte, photon, polariser, polRotation, post, setColor, spad } from './stage';

/**
 * BB84 and B92 in 3D: Alice's polariser turns to each photon's polarisation, the photon flies down the fibre with its
 * polarisation bar, Eve (if she is on the span) stops it, measures and resends, Bob's analyser turns to his basis and a
 * polarising beam splitter sends it to detector 0 or 1. Every photon is the engine's own record, in order; the row of
 * tiles above is the sifted result: green kept, red error, grey discarded.
 */
export interface PhotonEvent {
  i: number;
  sent: number;
  tapped: boolean;
  eveAngle: number | null;
  resent: number | null;
  bobAngle: number;
  outcome: 0 | 1;
  kept: boolean;
  error: boolean;
  tile: string;
  caption: string;
}

export function PhotonScene({ events, mode, height = 'h-[380px]', focus = null, onIndex }: { events: PhotonEvent[]; mode: 'bb84' | 'b92'; height?: string; focus?: number | null; onIndex?: (k: number) => void }) {
  const onIndexRef = useRef(onIndex);
  onIndexRef.current = onIndex;
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ set: (e: PhotonEvent[], playing: boolean, focus: number | null) => void } | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const st = createStage(el, { camera: [-3.5, 4.2, 11.5], target: [0.6, 0.6, 0], minDistance: 6, maxDistance: 24 });
    if (!st) {
      setFailed(true);
      return;
    }
    const { scene } = st;
    const XA = -6, XE = 0, XB = 5, XS = 6.1, XD = 7.1;

    // Alice: laser, QRNG box, polariser.
    bench(scene, 17.5, 4.4, -0.4, 0);
    const laser = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1, 1), matte(0x23262e, 0.45, 0.6));
    laser.position.set(XA - 1.4, 0, 0);
    scene.add(laser);
    post(scene, XA - 1.4, 0, -0.5);
    const qrng = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.8), matte(0x1d2621, 0.5, 0.5));
    qrng.position.set(XA - 1.4, 0.75, 0);
    scene.add(qrng);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), glow(C.green, 2.4));
    led.position.set(XA - 1.4, 0.8, 0.42);
    scene.add(led);
    post(scene, XA, 0, -1.0);
    post(scene, XB, 0, -1.0);
    post(scene, XS, 0, -0.4);
    const pa = polariser(C.blue);
    pa.group.position.set(XA, 0, 0);
    scene.add(pa.group);
    st.label('Alice', new THREE.Vector3(XA - 1.2, -1.2, 0), 'text-alice');
    st.label('QRNG', new THREE.Vector3(XA - 1.4, 1.45, 0), 'text-pass');

    // Fibre.
    const fibre = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, XB - XA, 12), new THREE.MeshStandardMaterial({ color: 0xe9c42a, roughness: 0.55, transparent: true, opacity: 0.55 }));
    fibre.rotation.z = Math.PI / 2;
    fibre.position.set((XA + XB) / 2, 0, 0);
    scene.add(fibre);
    st.label(mode === 'b92' ? 'branch-line fibre, 12 km' : 'fibre span H1, 95 km', new THREE.Vector3((XA + XB) / 2, -0.55, 0.6), 'text-text-3');

    // Eve: a clamp on the fibre with her own analyser.
    const eve = new THREE.Group();
    const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.12, 12, 32), glow(C.red, 0.9));
    clamp.rotation.y = Math.PI / 2;
    eve.add(clamp);
    const eveBox = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), matte(0x3a1520));
    eveBox.position.y = 1.25;
    eve.add(eveBox);
    const pe = polariser(C.red, 0.55);
    pe.group.position.y = 1.25;
    pe.group.position.x = 0.5;
    eve.add(pe.group);
    post(eve, 0, 0, -0.32);
    eve.position.x = XE;
    eve.visible = false;
    scene.add(eve);
    const eveLabel = st.label('Eve: intercept-resend', new THREE.Vector3(0, 2.1, 0), 'text-eve', eve);

    // Bob: analyser, polarising beam splitter, two detectors.
    const pb = polariser(C.green);
    pb.group.position.set(XB, 0, 0);
    scene.add(pb.group);
    const pbs = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), glass(0xbfe9ff, 0.35));
    pbs.position.set(XS, 0, 0);
    scene.add(pbs);
    const dets = [1, -1].map((s) => {
      const at = new THREE.Vector3(XD + 0.3, s * 1.15, 0);
      post(scene, XD + 0.3, 0.35, s * 1.15 - 0.28);
      return spad(scene, at, new THREE.Vector3(-1, 0, 0));
    });
    st.label('Bob', new THREE.Vector3(XB + 0.6, -2.0, 0), 'text-bob');
    st.label(mode === 'b92' ? 'D0' : 'bit 0', new THREE.Vector3(XD + 0.7, 1.15, 0), 'text-text-2');
    st.label(mode === 'b92' ? 'D1 (conclusive)' : 'bit 1', new THREE.Vector3(XD + 0.7, -1.15, 0), 'text-text-2');

    // The photon in flight.
    const ph = photon(C.cyan);
    scene.add(ph.group);
    const caption = st.label('', new THREE.Vector3(0, -2.15, 2.2), 'text-cyan text-[11px]');

    // Result tiles.
    const tiles: THREE.Mesh[] = [];
    const tileLabels: HTMLDivElement[] = [];
    for (let k = 0; k < 12; k++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.15), glow(C.grey, 0.2));
      m.position.set(-5.5 + k * 1.0, 3.1, 0);
      m.visible = false;
      scene.add(m);
      tiles.push(m);
      tileLabels.push(st.label('', new THREE.Vector3(0, 0, 0.2), 'bg-transparent text-ink font-bold', m).el);
    }
    const sifted = st.label(mode === 'b92' ? 'results: green conclusive, red error, grey inconclusive' : 'sifted key: green match, red error, grey bases differ', new THREE.Vector3(0.5, 3.9, 0), 'text-text-3');
    void sifted;

    let events: PhotonEvent[] = [];
    let playing = true;
    let idx = 0;
    let t0 = 0;
    let clock = 0;
    const dur = (e: PhotonEvent) => (e.tapped ? 2.6 : 2.0);

    let stepFocus: number | null = null;
    let reported = -1;
    function reset() {
      idx = 0;
      t0 = clock;
      reported = -1;
      for (const m of tiles) m.visible = false;
    }
    function paintTile(k: number, e: PhotonEvent) {
      const tile = tiles[k % 12];
      tile.visible = true;
      setColor(tile, !e.kept ? C.grey : e.error ? C.red : C.green);
      (tile.material as THREE.MeshStandardMaterial).emissiveIntensity = e.kept ? 1.1 : 0.25;
      tileLabels[k % 12].textContent = e.tile;
    }
    api.current = {
      set(e, p, f) {
        const changed = JSON.stringify(e.map((x) => [x.sent, x.tapped, x.outcome, x.bobAngle])) !== JSON.stringify(events.map((x) => [x.sent, x.tapped, x.outcome, x.bobAngle]));
        events = e;
        playing = p;
        eve.visible = e.some((x) => x.tapped);
        eveLabel.el.style.display = eve.visible ? '' : 'none';
        if (changed) reset();
        if (f !== stepFocus || changed) {
          stepFocus = f;
          if (f !== null && f >= 0 && f < e.length) {
            for (const m of tiles) m.visible = false;
            for (let k = 0; k < f; k++) paintTile(k, e[k]);
            idx = f;
            t0 = clock;
            reported = -1;
          }
        }
      },
    };

    const lerp = THREE.MathUtils.lerp;
    st.onFrame((_, dt) => {
      if (playing) clock += dt;
      for (const d of dets) {
        const mat = d.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = Math.max(0.15, mat.emissiveIntensity - dt * 2.5);
      }
      if (stepFocus !== null && idx > stepFocus) {
        ph.group.visible = false;
        return;
      }
      const e = events.at(idx);
      if (e && reported !== idx) {
        reported = idx;
        onIndexRef.current?.(idx);
      }
      if (!e) {
        ph.group.visible = false;
        if (events.length && clock - t0 > 1.5) reset();
        return;
      }
      ph.group.visible = true;
      const D = dur(e);
      const u = (clock - t0) / D;
      const travelEnd = 0.78;
      pa.axis.rotation.x = polRotation(e.sent);
      pb.axis.rotation.x = polRotation(e.bobAngle);
      caption.el.textContent = e.caption;
      let pol = e.sent;
      let colour: number = C.cyan;
      if (u < 0.08) {
        ph.group.position.set(XA, 0, 0);
      } else if (u < travelEnd) {
        const v = (u - 0.08) / (travelEnd - 0.08);
        let x: number;
        if (e.tapped) {
          // Fly to Eve, stop while she measures, then her resent photon flies on.
          if (v < 0.42) x = lerp(XA, XE, v / 0.42);
          else if (v < 0.58) {
            x = XE;
            if (e.eveAngle !== null) pe.axis.rotation.x = polRotation(e.eveAngle);
            (clamp.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.2;
          } else {
            x = lerp(XE, XB, (v - 0.58) / 0.42);
            pol = e.resent ?? pol;
            colour = C.red;
          }
        } else x = lerp(XA, XB, v);
        ph.group.position.set(x, 0, 0);
      } else if (u < 1) {
        const v = (u - travelEnd) / (1 - travelEnd);
        pol = e.tapped ? e.resent ?? pol : pol;
        colour = e.tapped ? C.red : C.cyan;
        const yEnd = e.outcome === 0 ? 1.15 : -1.15;
        if (v < 0.4) ph.group.position.set(lerp(XB, XS, v / 0.4), 0, 0);
        else ph.group.position.set(lerp(XS, XD, (v - 0.4) / 0.6), lerp(0, yEnd, (v - 0.4) / 0.6), 0);
      } else {
        const d = dets[e.outcome];
        setColor(d, e.outcome === 0 ? C.cyan : C.violet);
        (d.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.4;
        paintTile(idx, e);
        idx++;
        t0 = clock;
        if (idx % 12 === 0 && idx < events.length) for (const m of tiles) m.visible = false;
      }
      (clamp.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.max(0.9, (clamp.material as THREE.MeshStandardMaterial).emissiveIntensity - dt * 2);
      ph.pol.rotation.x = polRotation(pol);
      setColor(ph.ball, colour);
      for (const m of ph.pol.children) setColor(m as THREE.Mesh, colour);
    });
    return () => {
      st.dispose();
      api.current = null;
    };
  }, [mode]);

  useEffect(() => {
    api.current?.set(events, playing, focus);
  }, [events, playing, focus]);

  if (failed) return <p className="rounded-xl border border-line bg-ink/60 p-4 text-sm text-text-2">3D is off on this device (no WebGL). The table below shows the same photons.</p>;
  return (
    <div className="relative">
      <div ref={host} className={`relative overflow-hidden rounded-xl border border-line bg-ink ${height}`} role="img" aria-label={`3D view: each photon from Alice to Bob${mode === 'b92' ? ' in B92' : ' in BB84'}, with Eve when she taps the span. The table below lists the same photons.`} />
      <div className="absolute right-3 top-3 flex gap-2">
        <button type="button" onClick={() => setPlaying(!playing)} className="hud rounded-full border border-cyan/50 bg-ink/80 px-3 py-1.5 text-cyan hover:bg-cyan/15">
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>
      <p className="absolute bottom-2 left-3 text-[10px] text-text-3">Drag to orbit · scroll to zoom · the same photons as the table, in order</p>
    </div>
  );
}