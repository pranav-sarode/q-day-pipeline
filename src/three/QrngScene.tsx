import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { C, bench, createStage, glass, glow, matte, post, spad } from './stage';

/**
 * The QRNG in 3D: single photons hit a beam splitter and land in detector 0 or detector 1. Each click becomes a bit:
 * it drops onto that detector's tower and lights one square of the 16 x 16 bit wall. The bits are the lab's own
 * stream, in order, so a biased splitter or a sticky detector shows up as a lopsided pair of towers or a striped wall.
 */
export function QrngScene({ bits, label }: { bits: Uint8Array; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ set: (b: Uint8Array, l: string) => void } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const st = createStage(el, { camera: [2.5, 5.5, 12], target: [1.5, 1.2, 0], minDistance: 6, maxDistance: 26 });
    if (!st) {
      setFailed(true);
      return;
    }
    const { scene } = st;
    bench(scene, 11, 8, -0.5, -0.6);
    post(scene, -5, 0, -0.45);
    post(scene, 0, 0, -0.5);
    const src = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 0.9), matte(0x23262e, 0.45, 0.6));
    src.position.set(-5, 0, 0);
    scene.add(src);
    st.label('single-photon source', new THREE.Vector3(-5, -0.9, 0), 'text-text-2');
    const bs = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), glass(0xbfe9ff, 0.4));
    scene.add(bs);
    const diag = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.98), new THREE.MeshStandardMaterial({ color: C.cyan, emissive: C.cyan, emissiveIntensity: 0.5, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    diag.rotation.y = Math.PI / 4;
    scene.add(diag);
    st.label('50:50 beam splitter', new THREE.Vector3(0, -0.95, 0.6), 'text-cyan');
    post(scene, 3.5, 0.35, -0.28);
    const d0 = spad(scene, new THREE.Vector3(3.5, 0, 0), new THREE.Vector3(-1, 0, 0));
    post(scene, 0.35, -3.5, -0.28);
    const d1 = spad(scene, new THREE.Vector3(0, 0, -3.5), new THREE.Vector3(0, 0, 1));
    st.label('D0 \u2192 bit 0', new THREE.Vector3(3.5, 0.75, 0), 'text-text-2');
    st.label('D1 \u2192 bit 1', new THREE.Vector3(0, 0.75, -3.5), 'text-text-2');

    // Two towers, one per bit value.
    const MAX = 48;
    const cube = new THREE.BoxGeometry(0.34, 0.34, 0.34);
    const t0 = new THREE.InstancedMesh(cube, glow(C.cyan, 0.9), MAX);
    const t1 = new THREE.InstancedMesh(cube, glow(C.violet, 0.9), MAX);
    t0.count = 0;
    t1.count = 0;
    scene.add(t0, t1);
    const towerPos = [new THREE.Vector3(2.6, -2, 2.4), new THREE.Vector3(4.9, -2, 2.4)];
    const towerLabels = [st.label('', new THREE.Vector3(2.8, -2.6, 3.0), 'text-cyan'), st.label('', new THREE.Vector3(5.1, -2.6, 3.0), 'text-quantum')];

    // The bit wall.
    const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.2, 0.06), new THREE.MeshBasicMaterial({ color: 0xffffff }), 256);
    const m4 = new THREE.Matrix4();
    for (let k = 0; k < 256; k++) {
      m4.makeTranslation(-6.2 + (k % 16) * 0.24, 4.4 - Math.floor(k / 16) * 0.24, -3);
      wall.setMatrixAt(k, m4);
      wall.setColorAt(k, new THREE.Color(0x151a2e));
    }
    scene.add(wall);
    st.label('first 256 bits', new THREE.Vector3(-4.4, 4.75, -3), 'text-text-3');

    const ph = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 16), glow(0xffffff, 3));
    scene.add(ph);

    let bits: Uint8Array = new Uint8Array(0);
    let i = 0;
    let clock = 0;
    let c0 = 0, c1 = 0;
    const flash = (d: THREE.Mesh, c: number) => {
      const mat = d.material as THREE.MeshStandardMaterial;
      mat.color.setHex(c);
      mat.emissive.setHex(c);
      mat.emissiveIntensity = 2.6;
    };
    function reset() {
      i = 0;
      clock = 0;
      c0 = c1 = 0;
      t0.count = t1.count = 0;
      for (let k = 0; k < 256; k++) wall.setColorAt(k, new THREE.Color(0x151a2e));
      if (wall.instanceColor) wall.instanceColor.needsUpdate = true;
    }
    api.current = {
      set(b, l) {
        const changed = b.length !== bits.length || b.subarray(0, 64).join('') !== bits.subarray(0, 64).join('');
        bits = b;
        void l;
        if (changed) reset();
      },
    };
    const STEP = 0.32;
    st.onFrame((_, dt) => {
      clock += dt;
      for (const d of [d0, d1]) {
        const mat = d.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = Math.max(0.2, mat.emissiveIntensity - dt * 3);
      }
      if (!bits.length) return;
      if (i >= 256 + 8) {
        if (clock > 2) reset();
        return;
      }
      const u = clock / STEP;
      const b = bits[i % bits.length];
      if (u < 0.5) ph.position.set(THREE.MathUtils.lerp(-4.3, 0, u / 0.5), 0, 0);
      else if (u < 1) {
        const v = (u - 0.5) / 0.5;
        ph.position.set(b ? 0 : 3.1 * v, 0, b ? -3.1 * v : 0);
      } else {
        if (b) {
          flash(d1, C.violet);
          c1++;
        } else {
          flash(d0, C.cyan);
          c0++;
        }
        const tower = b ? t1 : t0;
        const n = b ? c1 : c0;
        if (n <= MAX) {
          const p = towerPos[b];
          m4.makeTranslation(p.x + ((n - 1) % 2) * 0.38, p.y + Math.floor((n - 1) / 2) * 0.38, p.z);
          tower.setMatrixAt(n - 1, m4);
          tower.count = n;
          tower.instanceMatrix.needsUpdate = true;
        }
        if (i < 256) {
          wall.setColorAt(i, new THREE.Color(b ? C.violet : C.cyan));
          if (wall.instanceColor) wall.instanceColor.needsUpdate = true;
        }
        towerLabels[0].el.textContent = `0s: ${c0}`;
        towerLabels[1].el.textContent = `1s: ${c1}`;
        i++;
        clock = 0;
      }
    });
    return () => {
      st.dispose();
      api.current = null;
    };
  }, []);

  useEffect(() => {
    api.current?.set(bits, label);
  }, [bits, label]);

  if (failed) return <p className="rounded-xl border border-line bg-ink/60 p-4 text-sm text-text-2">3D is off on this device (no WebGL). The bit grid below shows the same bits.</p>;
  return (
    <div className="relative">
      <div ref={host} className="relative h-[380px] overflow-hidden rounded-xl border border-line bg-ink" role="img" aria-label="3D view: photons hit a beam splitter and land in detector 0 or 1; each click adds a bit to a tower and to the bit wall." />
      <p className="absolute left-3 top-3 rounded bg-ink/75 px-2 py-1 font-mono text-[11px] text-pass">{label}</p>
      <p className="absolute bottom-2 left-3 text-[10px] text-text-3">Drag to orbit · towers fill with the lab&apos;s own bits, in order</p>
    </div>
  );
}