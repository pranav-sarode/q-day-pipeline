import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { C, createStage, glow, grain, matte } from './stage';
import { SimBadge } from '../ui/kit';

/**
 * Inside the trench: a cutaway of a buried section of the heated line. Public facts: a 24-inch steel pipe with
 * polyurethane-foam insulation and a heat tube welded along its side. Assumed for the twin: the control fibre runs in
 * a duct in the same trench, and photons carry the keys along it. Eve clamps a tap on the fibre; switching the heating
 * off lets the waxy crude cool and start to set.
 */
export function TrenchScene() {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ set: (eve: boolean, heat: boolean) => void } | null>(null);
  const [failed, setFailed] = useState(false);
  const [eve, setEve] = useState(false);
  const [heat, setHeat] = useState(true);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const st = createStage(el, { camera: [8.5, 3.8, 11], target: [0, -1.3, 0], minDistance: 5, maxDistance: 30, autoRotate: true, bloom: 0.45 });
    if (!st) {
      setFailed(true);
      return;
    }
    const { scene } = st;
    st.floor.position.y = -3.72;
    const L = 14;
    const PY = -2.0;

    // Earth: a soil wall behind the cut, bedding sand under the pipe, desert surface on top.
    const soil = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grain('#7a5a3a', ['#5e4329', '#9a7650', '#6b4d30', '#b08a5e'], true, [5, 2]), roughness: 1 });
    const sand = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grain('#c8a874', ['#b39260', '#d9bd8a', '#a5864f'], false, [6, 2]), roughness: 1 });
    const surface = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grain('#cfae78', ['#b8955f', '#e0c592', '#a98a55'], false, [8, 12]), roughness: 1 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(L, 3.7, 3), soil);
    back.position.set(0, -1.85, -2.6);
    scene.add(back);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(L, 0.45, 3.4), sand);
    bed.position.set(0, -3.475, 0.6);
    scene.add(bed);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(L, 24), surface);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0.001, -13.1);
    scene.add(ground);

    // The pipe, cut open on the front-top quarter, with a cross-section at its end.
    const axisX = <T extends THREE.Object3D>(g: T): T => {
      g.rotation.z = Math.PI / 2;
      return g;
    };
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x8d96a6, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide });
    const pufMat = new THREE.MeshStandardMaterial({ color: 0xe7d28c, roughness: 0.95, side: THREE.DoubleSide });
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide });
    const cut = (r: number, mat: THREE.Material) => axisX(new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 64, 1, true, Math.PI * 0.5, Math.PI * 1.5), mat));
    const pipe = new THREE.Group();
    pipe.add(cut(0.9, steelMat), cut(1.15, pufMat), cut(1.25, jacketMat));
    pipe.position.set(0, PY, 0);
    scene.add(pipe);
    const oilMat = new THREE.MeshStandardMaterial({ color: 0x1b120b, emissive: 0x6a2406, emissiveIntensity: 0.6, roughness: 0.18, metalness: 0.2 });
    const oil = axisX(new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, L - 0.02, 48), oilMat));
    oil.position.set(0, PY, 0);
    scene.add(oil);
    const ring = (r0: number, r1: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 64), mat);
      m.rotation.y = Math.PI / 2;
      m.position.set(L / 2 + 0.005, PY, 0);
      scene.add(m);
    };
    ring(0.86, 0.9, steelMat);
    ring(0.9, 1.15, pufMat);
    ring(1.15, 1.25, jacketMat);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.86, 48), oilMat);
    face.rotation.y = Math.PI / 2;
    face.position.set(L / 2 + 0.006, PY, 0);
    scene.add(face);
    const heatMat = new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 0.85, roughness: 0.35, emissive: 0xff3b1f, emissiveIntensity: 0.25 });
    const heatTube = axisX(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, L, 20), heatMat));
    heatTube.position.set(0, PY + 0.8, 0.55);
    scene.add(heatTube);

    // Warning tape above the pipe, and the fibre duct in the same trench, with photons in it.
    const tape = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.32), new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.6, side: THREE.DoubleSide }));
    tape.rotation.x = -Math.PI / 2;
    tape.position.set(0, -0.35, 0.3);
    scene.add(tape);
    const duct = axisX(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, L, 24), new THREE.MeshStandardMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.55, roughness: 0.45 })));
    duct.position.set(0, -0.75, 1.3);
    scene.add(duct);
    const dots: THREE.Mesh[] = [];
    for (let k = 0; k < 14; k++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), glow(C.cyan, 3.2));
      scene.add(d);
      dots.push(d);
    }

    // Eve's clamp-on tap.
    const tap = new THREE.Group();
    const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.1, 12, 32), matte(0x2a1418, 0.4, 0.7));
    clamp.rotation.y = Math.PI / 2;
    tap.add(clamp);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.5), matte(0x26272c, 0.45, 0.6));
    box.position.set(0, 0.6, 0.2);
    tap.add(box);
    const tapLed = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), glow(C.red, 3));
    tapLed.position.set(0, 0.72, 0.46);
    tap.add(tapLed);
    tap.position.set(1.5, -0.75, 1.3);
    tap.visible = false;
    scene.add(tap);

    // An above-ground installation: concrete hut, the trusted node's QKD rack, a marker post.
    const concrete = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grain('#8a8d93', ['#7a7d83', '#9a9da3', '#6f7277'], false, [2, 2]), roughness: 0.95 });
    const hut = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 1.8), concrete);
    hut.position.set(-L / 2 + 1.4, 0.8, -2.2);
    scene.add(hut);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.1), matte(0x2d3139, 0.6, 0.5));
    door.position.set(-L / 2 + 2.0, 0.55, -1.299);
    scene.add(door);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.4), matte(0x111216, 0.5, 0.6));
    rack.position.set(-L / 2 + 0.9, 0.55, -1.1);
    scene.add(rack);
    for (let k = 0; k < 3; k++) {
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), glow(C.green, 3));
      led.position.set(-L / 2 + 0.75 + k * 0.12, 0.9, -0.895);
      scene.add(led);
    }
    const postMat = new THREE.MeshStandardMaterial({ color: 0xff8c1a, roughness: 0.55 });
    const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 10), postMat);
    marker.position.set(3.5, 0.7, -1.4);
    scene.add(marker);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.03), new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.6 }));
    plate.position.set(3.5, 1.25, -1.37);
    scene.add(plate);

    st.label('24-inch steel pipe', new THREE.Vector3(L / 2 + 0.3, PY + 0.2, 1.3), 'text-text');
    st.label('polyurethane-foam insulation', new THREE.Vector3(L / 2 + 0.3, PY - 0.9, 1.4), 'text-amber');
    st.label('heat tube welded to the pipe', new THREE.Vector3(4.6, PY + 1.05, 0.7), 'text-break');
    const oilLabel = st.label('', new THREE.Vector3(-5.0, PY - 0.15, 1.0), 'text-amber');
    st.label('fibre duct in the same trench (assumed)', new THREE.Vector3(-2.4, -0.25, 1.7), 'text-cyan');
    st.label('warning tape', new THREE.Vector3(-4.8, -0.32, 0.6), 'text-amber');
    st.label('installation: trusted node + QKD rack', new THREE.Vector3(-L / 2 + 1.4, 1.95, -2.2), 'text-pass');
    st.label('marker post', new THREE.Vector3(3.5, 1.7, -1.4), 'text-text-3');
    const tapLabel = st.label('Eve: clamp-on fibre tap', new THREE.Vector3(1.5, 0.75, 1.3), 'text-eve');
    tapLabel.obj.visible = false;

    let eveOn = false;
    let heatOn = true;
    let warmth = 1;
    const hot = new THREE.Color(0x1b120b);
    const cold = new THREE.Color(0x4a3a28);
    api.current = {
      set(e, h) {
        eveOn = e;
        heatOn = h;
        tap.visible = e;
        tapLabel.obj.visible = e;
      },
    };
    st.onFrame((t, dt) => {
      warmth += ((heatOn ? 1 : 0) - warmth) * Math.min(1, dt * 0.6);
      oilMat.emissiveIntensity = 0.6 * warmth;
      oilMat.color.copy(cold).lerp(hot, warmth);
      oilMat.roughness = 0.18 + 0.67 * (1 - warmth);
      heatMat.emissiveIntensity = heatOn ? 0.25 + 0.1 * Math.sin(t * 2) : 0;
      oilLabel.el.textContent = warmth > 0.5 ? 'waxy crude, kept hot' : 'heating off: the crude starts to set';
      dots.forEach((d, k) => {
        const u = ((t * 0.12 + k / dots.length) % 1) * L - L / 2;
        d.position.set(u, -0.75, 1.3);
        const tapped = eveOn && u > 1.5;
        const mat = d.material as THREE.MeshStandardMaterial;
        mat.color.setHex(tapped ? C.red : C.cyan);
        mat.emissive.setHex(tapped ? C.red : C.cyan);
      });
      (tapLed.material as THREE.MeshStandardMaterial).emissiveIntensity = 1 + Math.abs(Math.sin(t * 5));
    });
    return () => {
      st.dispose();
      api.current = null;
    };
  }, []);

  useEffect(() => {
    api.current?.set(eve, heat);
  }, [eve, heat]);

  return (
    <section id="trench" className="scroll-mt-24 rounded-2xl border border-line bg-surface/80 p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="hud text-amber">Inside the trench · a cutaway of the real line</p>
          <h2 className="mt-2 font-display text-3xl tracking-tight sm:text-4xl">Hot oil, a heat tube, and the fibre that carries the keys</h2>
        </div>
        <SimBadge />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" aria-pressed={eve} onClick={() => setEve(!eve)} className="hud rounded-full border border-break/60 bg-break/10 px-3.5 py-2 text-break hover:bg-break/20 aria-pressed:bg-break/25">
          {eve ? 'Remove Eve’s tap' : 'Clamp a tap on the fibre'}
        </button>
        <button type="button" aria-pressed={!heat} onClick={() => setHeat(!heat)} className="hud rounded-full border border-amber/60 bg-amber/10 px-3.5 py-2 text-amber hover:bg-amber/20">
          {heat ? 'Forge “heating off” (what the console blocks)' : 'Heating back on'}
        </button>
      </div>
      {failed ? (
        <p className="mt-4 text-sm text-text-2">3D is off on this device (no WebGL).</p>
      ) : (
        <div ref={host} className="relative mt-4 h-[440px] overflow-hidden rounded-xl border border-line bg-ink" role="img" aria-label="Cutaway 3D view of a buried section: steel pipe, foam insulation, heat tube, waxy crude, warning tape and a fibre duct with photons; Eve can clamp a tap on the fibre." />
      )}
      <p className="mt-3 text-xs text-text-3">
        Public facts: a 24-inch line with polyurethane-foam insulation and a heat tube welded along its side. Assumed for the twin: the control fibre shares the trench.
        Photons turn red after Eve&apos;s tap, which is exactly what the QBER check sees. Not to scale.
      </p>
    </section>
  );
}