import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { C, createStage, glow } from './stage';

export interface Cell {
  noise: number;
  eve: number;
  qber: number;
}

/**
 * The QBER study as a 3D landscape: channel noise runs left to right, Eve's share front to back, bar height is the
 * mean QBER. The translucent sheet is the 11% abort level: every bar that pokes through it is a key thrown away.
 */
export function StudyScene({ cells, measured }: { cells: Cell[]; measured: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ set: (c: Cell[]) => void } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const st = createStage(el, { camera: [11.5, 8.5, 14], target: [0, 0.5, 0], minDistance: 6, maxDistance: 34, autoRotate: true, bloom: 0.3 });
    if (!st) {
      setFailed(true);
      return;
    }
    const { scene } = st;
    const H = 6 / 0.32;
    const noises = [0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.14, 0.16, 0.18, 0.2];
    const eves = [0, 0.25, 0.5, 1];
    const xOf = (p: number) => -5 + (p / 0.2) * 10;
    const zOf = (f: number) => 2.4 - eves.indexOf(f) * 1.6;
    const bars = new Map<string, THREE.Mesh>();
    for (const f of eves)
      for (const p of noises) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1, 0.9), glow(C.green, 0.22));
        m.position.set(xOf(p), -2.2, zOf(f));
        scene.add(m);
        bars.set(`${p}|${f}`, m);
      }
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(12, 7), new THREE.MeshBasicMaterial({ color: 0xbfc8ff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(0, -2.2 + 0.11 * H, 0);
    scene.add(sheet);
    st.label('abort level 11%', new THREE.Vector3(6.3, -2.2 + 0.11 * H, -2.6), 'text-text');
    st.label('channel noise p: 0% → 20%', new THREE.Vector3(0, -2.4, 3.6), 'text-amber');
    for (const f of eves) st.label(`Eve ${(f * 100).toFixed(0)}%`, new THREE.Vector3(-6.4, -2.0, zOf(f)), 'text-eve');
    const targets = new Map<string, number>();
    api.current = {
      set(cs) {
        for (const c of cs) targets.set(`${c.noise}|${c.eve}`, c.qber);
      },
    };
    st.onFrame((_, dt) => {
      for (const [k, m] of bars) {
        const q = targets.get(k) ?? 0;
        const h = Math.max(0.03, m.scale.y + (q * H - m.scale.y) * Math.min(1, dt * 3));
        m.scale.y = h;
        m.position.y = -2.2 + h / 2;
        const mat = m.material as THREE.MeshStandardMaterial;
        const c = q < 0.05 ? C.green : q <= 0.11 ? C.amber : C.red;
        mat.color.setHex(c);
        mat.emissive.setHex(c);
      }
    });
    return () => {
      st.dispose();
      api.current = null;
    };
  }, []);

  useEffect(() => {
    api.current?.set(cells);
  }, [cells]);

  if (failed) return null;
  return (
    <div className="relative mt-5">
      <div ref={host} className="relative h-[380px] overflow-hidden rounded-xl border border-line bg-ink" role="img" aria-label="3D bar landscape of mean QBER against channel noise and Eve's share, with the 11% abort sheet." />
      <p className="absolute bottom-2 left-3 text-[10px] text-text-3">
        {measured ? 'Bars: measured mean QBER from your study run' : 'Bars: the model until you run the study; then they move to the measured means'} · drag to orbit
      </p>
    </div>
  );
}