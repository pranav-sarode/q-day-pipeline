import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { C, bench, createStage, glow, photon, polariser, polRotation, post, setColor, spad } from './stage';

/**
 * E91 in 3D: a sealed hut mid-span emits entangled pairs, one photon to Alice and one to Bob, joined by a glowing
 * thread while both are in flight. Each side's analyser turns to its random setting; detectors fire; the tiles record
 * key pairs (green match, red error), CHSH pairs (violet) and discarded pairs (grey). When Eve taps Bob's side the
 * thread snaps. The column at the back is the measured CHSH S against the classical limit 2 and the quantum 2.83.
 */
export interface PairEvent {
  a: number;
  b: number;
  aOut: 0 | 1;
  bOut: 0 | 1;
  tapped: boolean;
  use: 'key' | 'chsh' | 'discard';
}

export function E91Scene({ events, S, alarm }: { events: PairEvent[]; S: number; alarm: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ set: (e: PairEvent[], S: number, alarm: boolean, playing: boolean) => void } | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const st = createStage(el, { camera: [0, 4.5, 12.5], target: [0, 0.8, 0], minDistance: 6, maxDistance: 26, bloom: 1.0 });
    if (!st) {
      setFailed(true);
      return;
    }
    const { scene } = st;
    const XA = -5, XB = 5, XE = 2.6;

    bench(scene, 15.5, 4, 0, 0);
    const hutGeo = new THREE.BoxGeometry(1.8, 1.8, 1.8);
    const hut = new THREE.Mesh(hutGeo, new THREE.MeshPhysicalMaterial({ color: 0x8e98b4, transparent: true, opacity: 0.22, roughness: 0.15, metalness: 0.1 }));
    scene.add(hut);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(hutGeo), new THREE.LineBasicMaterial({ color: 0x4a5270 }));
    scene.add(edges);
    post(scene, 0, 0, -0.9);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), glow(C.violet, 2.2));
    scene.add(crystal);
    st.label('sealed hut: entangled-pair source', new THREE.Vector3(0, -1.45, 0), 'text-quantum');

    const fibre = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, XB - XA, 12), new THREE.MeshStandardMaterial({ color: C.cyan, emissive: C.cyan, emissiveIntensity: 0.2, transparent: true, opacity: 0.3 }));
    fibre.rotation.z = Math.PI / 2;
    scene.add(fibre);

    const pa = polariser(C.blue);
    pa.group.position.x = XA;
    scene.add(pa.group);
    const pb = polariser(C.green);
    pb.group.position.x = XB;
    scene.add(pb.group);
    st.label('Alice: 0°, 22.5° or 45°', new THREE.Vector3(XA - 0.4, -1.45, 0), 'text-alice');
    st.label('Bob: 22.5°, 45° or 67.5°', new THREE.Vector3(XB + 0.4, -1.45, 0), 'text-bob');
    post(scene, XA, 0, -1.0);
    post(scene, XB, 0, -1.0);
    const det = (x: number, y: number) => {
      const xx = x + (x < 0 ? -0.3 : 0.3);
      post(scene, xx, 0.35, y - 0.28);
      return spad(scene, new THREE.Vector3(xx, y, 0), new THREE.Vector3(x < 0 ? 1 : -1, 0, 0));
    };
    const dA = [det(XA - 1.2, 0.8), det(XA - 1.2, -0.8)];
    const dB = [det(XB + 1.2, 0.8), det(XB + 1.2, -0.8)];

    const eve = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.11, 12, 32), glow(C.red, 1));
    eve.rotation.y = Math.PI / 2;
    eve.position.x = XE;
    eve.visible = false;
    scene.add(eve);
    const eveLabel = st.label('Eve', new THREE.Vector3(XE, 0.7, 0), 'text-eve');

    const left = photon(C.violet);
    const right = photon(C.violet);
    scene.add(left.group, right.group);
    const threadGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const threadMat = new THREE.LineBasicMaterial({ color: C.violet, transparent: true, opacity: 0.9 });
    const thread = new THREE.Line(threadGeo, threadMat);
    scene.add(thread);

    // CHSH column at the back.
    const colH = 5;
    const ZC = -5;
    const sOf = (s: number) => Math.max(0, Math.min(1, (s - 1) / 2)) * colH;
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.7, colH, 0.7), new THREE.MeshStandardMaterial({ color: C.violet, transparent: true, opacity: 0.08 }));
    shell.position.set(0, -2.2 + colH / 2, ZC);
    scene.add(shell);
    const fill = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1, 0.56), glow(C.violet, 1.2));
    scene.add(fill);
    for (const [v, txt, cls] of [
      [2, 'classical limit 2', 'text-text'],
      [2.5, 'alarm 2.5', 'text-amber'],
      [2 * Math.SQRT2, 'quantum 2√2 ≈ 2.83', 'text-quantum'],
    ] as const) {
      const ln = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.03, 0.03), glow(0xffffff, 0.6));
      ln.position.set(0, -2.2 + sOf(v), ZC);
      scene.add(ln);
      st.label(txt, new THREE.Vector3(-2.1, -2.2 + sOf(v), ZC), cls);
    }
    const sLabel = st.label('', new THREE.Vector3(2.3, -2.2 + colH - 0.6, ZC), 'text-quantum text-[12px]');
    st.label('CHSH S (scale 1 to 3)', new THREE.Vector3(1.9, -2.0, ZC), 'text-text-3');

    const tiles: THREE.Mesh[] = [];
    for (let k = 0; k < 10; k++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.15), glow(C.grey, 0.2));
      m.position.set(-4.5 + k * 1.0, 3.0, 0);
      m.visible = false;
      scene.add(m);
      tiles.push(m);
    }
    st.label('pairs: green key match, red key error, violet CHSH, grey discarded', new THREE.Vector3(0, 3.8, 0), 'text-text-3');
    const caption = st.label('', new THREE.Vector3(0, -2.3, 2.2), 'text-cyan text-[11px]');

    let events: PairEvent[] = [];
    let playing = true;
    let idx = 0;
    let t0 = 0;
    let clock = 0;
    let sTarget = 0;
    let sNow = 0;
    api.current = {
      set(e, s, al, p) {
        const changed = JSON.stringify(e) !== JSON.stringify(events);
        events = e;
        playing = p;
        sTarget = s;
        sLabel.el.textContent = `S = ${s.toFixed(3)}${al ? '  ALARM' : ''}`;
        sLabel.el.style.color = al ? '#FF6B6B' : '';
        eve.visible = e.some((x) => x.tapped);
        eveLabel.obj.visible = eve.visible;
        if (changed) {
          idx = 0;
          t0 = clock;
          for (const m of tiles) m.visible = false;
        }
      },
    };
    const lerp = THREE.MathUtils.lerp;
    st.onFrame((t, dt) => {
      if (playing) clock += dt;
      crystal.rotation.y = t * 0.8;
      crystal.rotation.x = t * 0.5;
      sNow += (sTarget - sNow) * Math.min(1, dt * 3);
      const h = Math.max(0.02, sOf(sNow));
      fill.scale.y = h;
      fill.position.set(0, -2.2 + h / 2, ZC);
      setColor(fill, sTarget <= 2.5 ? C.red : C.violet);
      for (const d of [...dA, ...dB]) {
        const mat = d.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = Math.max(0.15, mat.emissiveIntensity - dt * 2.5);
      }
      const e = events.at(idx);
      if (!e) {
        left.group.visible = right.group.visible = thread.visible = false;
        if (events.length && clock - t0 > 1.5) {
          idx = 0;
          t0 = clock;
          for (const m of tiles) m.visible = false;
        }
        return;
      }
      pa.axis.rotation.x = polRotation(e.a);
      pb.axis.rotation.x = polRotation(e.b);
      caption.el.textContent = `pair ${idx + 1}: Alice ${e.a}°, Bob ${e.b}° → ${e.use === 'key' ? 'key pair' : e.use === 'chsh' ? 'CHSH pair' : 'discarded'}`;
      const u = (clock - t0) / 2.0;
      left.group.visible = right.group.visible = true;
      if (u < 0.75) {
        const v = u / 0.75;
        const xl = lerp(0, XA, v);
        const xr = lerp(0, XB, v);
        left.group.position.set(xl, 0, 0);
        right.group.position.set(xr, 0, 0);
        const broken = e.tapped && xr >= XE;
        thread.visible = !broken;
        const pos = threadGeo.attributes.position as THREE.BufferAttribute;
        pos.setXYZ(0, xl, 0, 0);
        pos.setXYZ(1, xr, 0, 0);
        pos.needsUpdate = true;
        threadMat.opacity = 0.55 + 0.35 * Math.sin(t * 12);
        setColor(right.ball, broken ? C.red : C.violet);
        if (broken) (eve.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.4;
        left.pol.rotation.x = polRotation(e.a);
        right.pol.rotation.x = polRotation(e.b);
      } else if (u < 1) {
        thread.visible = false;
        const v = (u - 0.75) / 0.25;
        left.group.position.set(lerp(XA, XA - 1.2, v), lerp(0, e.aOut === 0 ? 0.8 : -0.8, v), 0);
        right.group.position.set(lerp(XB, XB + 1.2, v), lerp(0, e.bOut === 0 ? 0.8 : -0.8, v), 0);
      } else {
        for (const [d, c] of [
          [dA[e.aOut], C.blue],
          [dB[e.bOut], C.green],
        ] as const) {
          setColor(d, c);
          (d.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.4;
        }
        const tile = tiles[idx % 10];
        tile.visible = true;
        setColor(tile, e.use === 'key' ? (e.aOut === e.bOut ? C.green : C.red) : e.use === 'chsh' ? C.violet : C.grey);
        idx++;
        t0 = clock;
        if (idx % 10 === 0 && idx < events.length) for (const m of tiles) m.visible = false;
      }
      (eve.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.max(1, (eve.material as THREE.MeshStandardMaterial).emissiveIntensity - dt * 2);
    });
    return () => {
      st.dispose();
      api.current = null;
    };
  }, []);

  useEffect(() => {
    api.current?.set(events, S, alarm, playing);
  }, [events, S, alarm, playing]);

  if (failed) return <p className="rounded-xl border border-line bg-ink/60 p-4 text-sm text-text-2">3D is off on this device (no WebGL). The gauge and table below show the same pairs.</p>;
  return (
    <div className="relative">
      <div ref={host} className="relative h-[400px] overflow-hidden rounded-xl border border-line bg-ink" role="img" aria-label="3D view: entangled pairs leave the sealed hut for Alice and Bob; the column at the back is the measured CHSH S." />
      <div className="absolute right-3 top-3">
        <button type="button" onClick={() => setPlaying(!playing)} className="hud rounded-full border border-quantum/50 bg-ink/80 px-3 py-1.5 text-quantum hover:bg-quantum/15">
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>
      <p className="absolute bottom-2 left-3 text-[10px] text-text-3">Drag to orbit · the thread joins the two photons of a pair until Eve breaks it</p>
    </div>
  );
}
