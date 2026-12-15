import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { C, createStage, glow, matte } from './stage';
import { SimBadge } from '../ui/kit';

/**
 * Inside the trench: a cutaway of a buried section of the heated line. Public facts: a 24-inch steel pipe with
 * polyurethane-foam insulation and a heat tube welded along its side. Assumed for the twin: the control fibre runs in
 * a duct in the same trench, and photons carry the keys along it. Eve clamps a tap on the fibre; switching the heating
 * off turns the oil from glowing orange to dull wax.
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
    const st = createStage(el, { camera: [7.5, 4.2, 10.5], target: [0, -0.4, 0], minDistance: 5, maxDistance: 30, autoRotate: true, bloom: 0.45 });
    if (!st) {
      setFailed(true);
      return;
    }
    const { scene } = st;
    const L = 14;
    // Ground: a soil block cut open along its face, with a trench.
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2a18, roughness: 1 });
    const sand = new THREE.MeshStandardMaterial({ color: 0x5a4126, roughness: 1 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(L, 3.6, 3), soilMat);
    back.position.set(0, -1.9, -2.6);
    scene.add(back);
    const under = new THREE.Mesh(new THREE.BoxGeometry(L, 0.8, 2.2), sand);
    under.position.set(0, -3.3, 0);
    scene.add(under);
    const topsoil = new THREE.Mesh(new THREE.BoxGeometry(L, 0.25, 8.2), new THREE.MeshStandardMaterial({ color: 0x6b5232, roughness: 1 }));
    topsoil.position.set(0, -0.02, -0.0);
    topsoil.scale.z = 0.25;
    topsoil.position.z = -3.1;
    scene.add(topsoil);

    // The pipe, cut away to show its layers.
    const axisX = <T extends THREE.Object3D>(g: T): T => {
      g.rotation.z = Math.PI / 2;
      return g;
    };
    const cut = (r: number, mat: THREE.Material) => axisX(new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 48, 1, true, Math.PI * 0.15, Math.PI * 1.55), mat));
    const steel = cut(0.9, new THREE.MeshStandardMaterial({ color: 0x8a93a8, metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide }));
    const foam = cut(1.15, new THREE.MeshStandardMaterial({ color: 0xe8c66a, roughness: 0.9, side: THREE.DoubleSide }));
    const jacket = cut(1.25, new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.6, side: THREE.DoubleSide }));
    const pipe = new THREE.Group();
    pipe.add(steel, foam, jacket);
    pipe.position.set(0, -2.0, 0);
    scene.add(pipe);
    const oilMat = new THREE.MeshStandardMaterial({ color: 0xff8a3d, emissive: 0xff6a1a, emissiveIntensity: 1.2, roughness: 0.4 });
    const oil = axisX(new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, L - 0.05, 40), oilMat));
    oil.position.copy(pipe.position);
    scene.add(oil);
    const heatTube = axisX(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, L, 16), glow(0xff4d3d, 1.4)));
    heatTube.position.set(0, -2.0 + 0.95, 0.55);
    scene.add(heatTube);

    // Fibre duct in the same trench, and photons in it.
    const duct = axisX(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, L, 20), new THREE.MeshStandardMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.35, roughness: 0.5 })));
    duct.position.set(0, -0.75, 1.3);
    scene.add(duct);
    const core = axisX(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, L, 8), glow(C.cyan, 0.8)));
    core.position.copy(duct.position);
    scene.add(core);
    const dots: THREE.Mesh[] = [];
    for (let k = 0; k < 14; k++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), glow(C.cyan, 3));
      scene.add(d);
      dots.push(d);
    }
    // Eve's clamp-on tap.
    const tap = new THREE.Group();
    const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.1, 12, 32), glow(C.red, 1.2));
    clamp.rotation.y = Math.PI / 2;
    tap.add(clamp);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.5), matte(0x3a1520));
    box.position.set(0, 0.6, 0.2);
    tap.add(box);
    tap.position.set(1.5, -0.75, 1.3);
    tap.visible = false;
    scene.add(tap);

    // An above-ground installation at one end: the trusted node and its QKD rack.
    const hut = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 1.8), matte(0x1b2136));
    hut.position.set(-L / 2 + 1.4, 0.8, -2.2);
    scene.add(hut);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.4), glow(C.green, 0.7));
    rack.position.set(-L / 2 + 1.4, 0.6, -1.25);
    scene.add(rack);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 8), glow(C.amber, 0.6));
    post.position.set(3.5, 0.7, 1.3);
    scene.add(post);

    st.label('24-inch steel pipe', new THREE.Vector3(5.6, -2.0, 1.4), 'text-text');
    st.label('polyurethane-foam insulation', new THREE.Vector3(5.2, -3.3, 1.3), 'text-amber');
    st.label('heat tube welded to the pipe', new THREE.Vector3(4.6, -0.95, 0.6), 'text-break');
    const oilLabel = st.label('', new THREE.Vector3(-5.2, -2.0, 1.0), 'text-amber');
    st.label('fibre duct in the same trench (assumed)', new THREE.Vector3(-2.2, -0.2, 1.6), 'text-cyan');
    st.label('installation: trusted node + QKD rack', new THREE.Vector3(-L / 2 + 1.4, 1.95, -2.2), 'text-pass');
    st.label('marker post', new THREE.Vector3(3.5, 1.65, 1.3), 'text-text-3');
    const tapLabel = st.label('Eve: clamp-on fibre tap', new THREE.Vector3(1.5, 0.75, 1.3), 'text-eve');

    let eveOn = false;
    let heatOn = true;
    let warmth = 1;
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
      oilMat.emissiveIntensity = 0.04 + 0.5 * warmth;
      oilMat.color.setRGB(0.55 + 0.45 * warmth, 0.45 + 0.09 * warmth, 0.3 - 0.06 * warmth);
      (heatTube.material as THREE.MeshStandardMaterial).emissiveIntensity = heatOn ? 1.4 : 0.05;
      oilLabel.el.textContent = warmth > 0.5 ? 'waxy crude, kept hot' : 'heating off: the crude starts to set';
      dots.forEach((d, k) => {
        const u = ((t * 0.12 + k / dots.length) % 1) * L - L / 2;
        d.position.set(u, -0.75, 1.3);
        const tapped = eveOn && u > 1.5;
        const mat = d.material as THREE.MeshStandardMaterial;
        mat.color.setHex(tapped ? C.red : C.cyan);
        mat.emissive.setHex(tapped ? C.red : C.cyan);
      });
      (clamp.material as THREE.MeshStandardMaterial).emissiveIntensity = 1 + 0.8 * Math.abs(Math.sin(t * 4));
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
        <div ref={host} className="relative mt-4 h-[420px] overflow-hidden rounded-xl border border-line bg-ink" role="img" aria-label="Cutaway 3D view of a buried section: steel pipe, foam insulation, heat tube, waxy crude, and a fibre duct with photons; Eve can clamp a tap on the fibre." />
      )}
      <p className="mt-3 text-xs text-text-3">
        Public facts: a 24-inch line with polyurethane-foam insulation and a heat tube welded along its side. Assumed for the twin: the control fibre shares the trench.
        Photons turn red after Eve&apos;s tap, which is exactly what the QBER check sees. Not to scale.
      </p>
    </section>
  );
}