import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BRANCH, NODES, type HopRun } from '../engine/network';
import type { NetState } from './Map';
import { SimBadge, pct } from './kit';

/**
 * The 3D twin: a desert-to-coast strip, the heated pipe, the nodes with their key pools, and photons running along the
 * fibre of every span. Colours follow the live simulation: span colour from QBER, red when a span aborts, Eve as a red
 * beacon on the tapped span, a red ring round a hacked node. Built from simple shapes, no models to download.
 */
const SPAN = 110;
const kmToX = (km: number) => -SPAN / 2 + (km / 591) * SPAN;
const zOf = (x: number) => Math.sin(x / 14) * 3;
const COLOR = { BB84: 0x5ee7f2, E91: 0x8b7cff, B92: 0xf5c26b };

function hopColour(r: HopRun) {
  if (r.abort) return 0xff6b6b;
  const limit = r.hop.protocol === 'B92' ? 0.05 : 0.11;
  return r.qber < 0.05 ? 0x5ee3a1 : r.qber <= limit ? 0xf5c26b : 0xff6b6b;
}

export function Twin3D({ net, runs, branch, pump = 'OK' }: { net: NetState; runs: HopRun[]; branch: HopRun; pump?: 'OK' | 'WARNING' | 'FAULT' }) {
  const host = useRef<HTMLDivElement>(null);
  const n4 = useRef<{ roof: THREE.MeshStandardMaterial; base: number; tag: HTMLDivElement } | null>(null);
  const api = useRef<{ update: (net: NetState, runs: HopRun[], branch: HopRun) => void } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    el.appendChild(renderer.domElement);
    const labels = new CSS2DRenderer();
    labels.domElement.style.position = 'absolute';
    labels.domElement.style.inset = '0';
    labels.domElement.style.pointerEvents = 'none';
    el.appendChild(labels.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x07080d, 90, 190);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.45;
    scene.add(new THREE.HemisphereLight(0xdfe5f2, 0x2a2016, 0.6));
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.8);
    sun.position.set(-30, 60, 40);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
    camera.position.set(-14, 30, 54);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0, 0);
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minDistance = 25;
    controls.maxDistance = 160;
    controls.autoRotate = !still;
    controls.autoRotateSpeed = 0.35;
    renderer.domElement.addEventListener('pointerdown', () => (controls.autoRotate = false));

    // Ground: desert sand fading to the coast and the sea.
    const ground = new THREE.PlaneGeometry(SPAN + 40, 46, 80, 20);
    const colours: number[] = [];
    const pos = ground.attributes.position;
    const sand = new THREE.Color(0x6b5034), coast = new THREE.Color(0x34463a), sea = new THREE.Color(0x0e2a4a);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const t = Math.min(1, Math.max(0, (x + SPAN / 2) / SPAN));
      const c = x > SPAN / 2 + 6 ? sea : sand.clone().lerp(coast, t * t);
      pos.setZ(i, Math.sin(x * 0.35) * Math.cos(pos.getY(i) * 0.4) * 0.35 * (1 - t));
      colours.push(c.r, c.g, c.b);
    }
    ground.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    ground.computeVertexNormals();
    const groundMesh = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.6;
    scene.add(groundMesh);
    const grid = new THREE.GridHelper(SPAN + 40, 40, 0x232a45, 0x161b30);
    grid.position.y = -0.55;
    scene.add(grid);

    // The heated pipe.
    const pts = Array.from({ length: 60 }, (_, i) => {
      const x = -SPAN / 2 + (i / 59) * SPAN;
      return new THREE.Vector3(x, 0.4, zOf(x));
    });
    const pipeCurve = new THREE.CatmullRomCurve3(pts);
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 240, 0.55, 12, false), new THREE.MeshStandardMaterial({ color: 0xc3c8d1, metalness: 0.8, roughness: 0.3, emissive: 0xff7a2f, emissiveIntensity: 0.1 }));
    scene.add(pipe);

    const label = (text: string, p: THREE.Vector3, cls: string) => {
      const d = document.createElement('div');
      d.className = cls;
      d.textContent = text;
      const o = new CSS2DObject(d);
      o.position.copy(p);
      scene.add(o);
      return d;
    };

    // Nodes and key pools.
    const nodeAt = (km: number) => new THREE.Vector3(kmToX(km), 0, zOf(kmToX(km)));
    const rings: Record<string, THREE.Mesh> = {};
    const pools: Record<string, THREE.Mesh> = {};
    for (const n of NODES) {
      const p = nodeAt(n.km);
      const colour = n.kind === 'control' ? 0x8b7cff : n.kind === 'pump' ? 0x5ee7f2 : n.kind === 'terminal' ? 0xf5c26b : 0xa7aecb;
      const h = n.kind === 'trusted' ? 2.2 : 4.2;
      const b = new THREE.Mesh(new THREE.BoxGeometry(3, h, 3), new THREE.MeshStandardMaterial({ color: 0x8a8d93, emissive: colour, emissiveIntensity: 0.05, roughness: 0.9 }));
      b.position.set(p.x, h / 2 - 0.5, p.z - 4);
      scene.add(b);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 3.2), new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.22, roughness: 0.5 }));
      roof.position.set(p.x, h - 0.4, p.z - 4);
      scene.add(roof);
      if (n.id === 'N4') n4.current = { roof: roof.material as THREE.MeshStandardMaterial, base: colour, tag: label('', new THREE.Vector3(p.x, h + 3.1, p.z - 4), 'pointer-events-none whitespace-nowrap rounded font-mono text-[10px] font-bold text-ink') };
      if (n.kind !== 'trusted') {
        for (const dx of [-2.6, 2.6]) {
          const tank = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.4, 20), new THREE.MeshStandardMaterial({ color: 0xd9dce2, roughness: 0.35, metalness: 0.6 }));
          tank.position.set(p.x + dx, 0.7, p.z - 8);
          scene.add(tank);
        }
      }
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 4, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0x5ee3a1, transparent: true, opacity: 0.15, side: THREE.DoubleSide }));
      shell.position.set(p.x + 2.4, 1.5, p.z - 1.8);
      scene.add(shell);
      const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1, 12), new THREE.MeshStandardMaterial({ color: 0x5ee3a1, emissive: 0x5ee3a1, emissiveIntensity: 0.4 }));
      fill.position.set(p.x + 2.4, -0.5, p.z - 1.8);
      scene.add(fill);
      pools[n.id] = fill;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.18, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff6b6b }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(p.x, 0.1, p.z - 4);
      ring.visible = false;
      scene.add(ring);
      rings[n.id] = ring;
      label(`${n.id} ${n.short}`, new THREE.Vector3(p.x, h + 1.6, p.z - 4), 'pointer-events-none whitespace-nowrap rounded bg-ink/80 px-1.5 py-0.5 font-mono text-[10px] text-text');
    }

    // Fibre spans, photons and span labels.
    type Span = { line: THREE.Line; mat: THREE.LineBasicMaterial; dots: THREE.Mesh[]; from: THREE.Vector3; to: THREE.Vector3; label: HTMLDivElement; mid: THREE.Vector3; protocol: 'BB84' | 'E91' | 'B92' };
    const spans: Record<string, Span> = {};
    const dotGeo = new THREE.SphereGeometry(0.28, 10, 10);
    const allHops = [...runs.map((r) => r.hop), BRANCH];
    for (const hop of allHops) {
      const a = NODES.find((n) => n.id === hop.from)!;
      const from = nodeAt(a.km).add(new THREE.Vector3(0, 1.3, 1.6));
      const to = hop.to === 'BR' ? from.clone().add(new THREE.Vector3(5, 0, 12)) : nodeAt(NODES.find((n) => n.id === hop.to)!.km).add(new THREE.Vector3(0, 1.3, 1.6));
      const mat = new THREE.LineBasicMaterial({ color: 0x5ee3a1 });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to]), mat);
      scene.add(line);
      const dots: THREE.Mesh[] = [];
      for (let k = 0; k < 6; k++) {
        const d = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: COLOR[hop.protocol] }));
        scene.add(d);
        dots.push(d);
      }
      const mid = from.clone().lerp(to, 0.5);
      if (hop.protocol === 'E91') {
        const hut = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.MeshStandardMaterial({ color: 0x8b7cff, emissive: 0x8b7cff, emissiveIntensity: 0.3, roughness: 0.4 }));
        hut.position.copy(mid).add(new THREE.Vector3(0, -0.4, 0));
        scene.add(hut);
      }
      if (hop.to === 'BR') {
        const spur = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(from.clone().add(new THREE.Vector3(0, -1.0, -1.6)), to.clone().add(new THREE.Vector3(0, -1.0, -1.6))), 8, 0.35, 8, false), pipe.material);
        scene.add(spur);
      }
      const lab = label('', mid.clone().add(new THREE.Vector3(0, 2.2, 0)), 'pointer-events-none whitespace-nowrap rounded bg-ink/70 px-1.5 py-0.5 font-mono text-[10px]');
      spans[hop.id] = { line, mat, dots, from, to, label: lab, mid, protocol: hop.protocol };
    }

    // Eve: a red beacon that moves to the tapped span.
    const eve = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.4, 16), new THREE.MeshStandardMaterial({ color: 0xff6b6b, emissive: 0xff6b6b, emissiveIntensity: 0.45 }));
    cone.rotation.x = Math.PI;
    cone.position.y = 3.6;
    eve.add(cone);
    const pulse = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.12, 8, 32), new THREE.MeshBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: 0.8 }));
    pulse.rotation.x = Math.PI / 2;
    eve.add(pulse);
    eve.visible = false;
    scene.add(eve);
    const eveLabel = document.createElement('div');
    eveLabel.className = 'pointer-events-none rounded bg-break px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink';
    eveLabel.textContent = 'EVE';
    const eveTag = new CSS2DObject(eveLabel);
    eveTag.position.set(0, 5.6, 0);
    eve.add(eveTag);

    const state = { runs, branch, net };
    function update(n: NetState, rs: HopRun[], br: HopRun) {
      state.runs = rs;
      state.branch = br;
      state.net = n;
      for (const r of [...rs, br]) {
        const s = spans[r.hop.id];
        if (!s) continue;
        const c = hopColour(r);
        s.mat.color.setHex(c);
        s.label.textContent = `${r.hop.protocol} · ${r.hop.protocol === 'E91' ? `S ${r.S?.toFixed(2)}` : `QBER ${pct(r.qber, 1)}`}${r.abort ? ' · ABORT' : ''}`;
        s.label.style.color = `#${c.toString(16).padStart(6, '0')}`;
        for (const d of s.dots) (d.material as THREE.MeshBasicMaterial).color.setHex(r.abort ? 0xff6b6b : COLOR[r.hop.protocol]);
      }
      const tapped = n.eveHop ? spans[n.eveHop] : null;
      eve.visible = !!tapped;
      if (tapped) eve.position.copy(tapped.mid).add(new THREE.Vector3(0, 0, 0));
      for (const id of Object.keys(rings)) rings[id].visible = n.hacked === id;
      for (const node of NODES) {
        const touching = rs.filter((r) => r.hop.from === node.id || r.hop.to === node.id);
        const level = touching.length ? Math.min(...touching.map((r) => (r.key ? Math.min(1, r.finalLength / 900) : 0))) : 0;
        const m = pools[node.id];
        const h = Math.max(0.05, level * 3.8);
        m.scale.y = h;
        const p = nodeAt(node.km);
        m.position.set(p.x + 2.4, -0.5 + h / 2, p.z - 1.8);
      }
    }
    update(net, runs, branch);
    api.current = { update };

    const resize = () => {
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      labels.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    let visible = true;
    const io = new IntersectionObserver((e) => (visible = e.some((x) => x.isIntersecting)));
    io.observe(el);

    const start = performance.now();
    renderer.setAnimationLoop((now: number) => {
      if (!visible || document.hidden) return;
      const t = (now - start) / 1000;
      for (const r of [...state.runs, state.branch]) {
        const s = spans[r.hop.id];
        if (!s) continue;
        const speed = r.abort ? 0.08 : 0.22;
        s.dots.forEach((d, k) => {
          let u = (t * speed + k / s.dots.length) % 1;
          if (s.protocol === 'E91') {
            // Pairs fly out of the hut in both directions.
            const half = k % 2 === 0 ? 1 : -1;
            u = 0.5 + half * 0.5 * ((t * speed * 1.4 + Math.floor(k / 2) / 3) % 1);
          }
          d.position.copy(s.from).lerp(s.to, u);
        });
      }
      if (eve.visible) {
        const k = 1 + 0.35 * Math.sin(t * 5);
        pulse.scale.set(k, k, k);
        cone.position.y = 3.6 + 0.3 * Math.sin(t * 3);
      }
      controls.update();
      renderer.render(scene, camera);
      labels.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      io.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
      api.current = null;
    };
    // The scene is built once; later changes go through update().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = n4.current;
    if (!m) return;
    const c = pump === 'FAULT' ? 0xff6b6b : pump === 'WARNING' ? 0xf5c26b : m.base;
    m.roof.color.setHex(c);
    m.roof.emissive.setHex(c);
    m.roof.emissiveIntensity = pump === 'OK' ? 0.22 : 0.9;
    m.tag.textContent = pump === 'OK' ? '' : `PUMP ${pump}`;
    m.tag.style.background = pump === 'OK' ? 'transparent' : pump === 'FAULT' ? '#FF6B6B' : '#F5C26B';
    m.tag.style.padding = pump === 'OK' ? '0' : '2px 6px';
  }, [pump]);

  useEffect(() => {
    api.current?.update(net, runs, branch);
  }, [net, runs, branch]);

  return (
    <section id="twin3d" className="scroll-mt-24 rounded-2xl border border-line bg-surface/80 p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="hud text-amber">The 3D twin · drag to orbit, scroll to zoom</p>
          <h2 className="mt-2 font-display text-3xl tracking-tight sm:text-4xl">The line, its spans and the photons, live</h2>
        </div>
        <SimBadge />
      </div>
      {failed ? (
        <p className="mt-4 text-sm text-text-2">This device has no WebGL, so the 3D view is off. The 2D twin below shows the same network and controls.</p>
      ) : (
        <div ref={host} className="relative mt-4 h-[440px] overflow-hidden rounded-xl border border-line bg-ink sm:h-[520px]" aria-label="3D view of the pipeline network. The 2D twin below has the same information and the controls." role="img" />
      )}
      <p className="mt-3 text-xs text-text-3">
        Silver: the heated pipe, drawn above the ground for clarity. Lines above it: each span&apos;s fibre, coloured by QBER (green, amber, red). Dots: photons (cyan BB84, violet E91 pairs leaving the sealed hut,
        amber B92 on the branch). Green columns: key pools. Use the controls in the 2D twin below to tap a span, hack a node or bias the QRNG; this view follows.
      </p>
    </section>
  );
}