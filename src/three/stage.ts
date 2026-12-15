import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * One 3D stage for every lab: renderer with bloom (so photons glow), an orbit camera, crisp HTML labels, and a
 * render loop that sleeps whenever the stage is off screen. Each lab builds its own objects on top.
 */
export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  still: boolean;
  label: (text: string, at: THREE.Vector3, cls?: string, parent?: THREE.Object3D) => { el: HTMLDivElement; obj: CSS2DObject };
  onFrame: (fn: (t: number, dt: number) => void) => void;
  dispose: () => void;
}

export function createStage(host: HTMLElement, opts: { camera: [number, number, number]; target?: [number, number, number]; autoRotate?: boolean; minDistance?: number; maxDistance?: number; bloom?: number }): Stage | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch {
    return null;
  }
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x07080d, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  host.appendChild(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.domElement.style.position = 'absolute';
  labels.domElement.style.inset = '0';
  labels.domElement.style.pointerEvents = 'none';
  host.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x07080d, 30, 80);
  scene.add(new THREE.AmbientLight(0x8b7cff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(6, 10, 8);
  scene.add(key);
  const rim = new THREE.PointLight(0x5ee7f2, 30, 40);
  rim.position.set(-8, 4, -6);
  scene.add(rim);
  const floor = new THREE.GridHelper(60, 60, 0x232a45, 0x131829);
  floor.position.y = -2.2;
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(...opts.camera);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  if (opts.target) controls.target.set(...opts.target);
  controls.minDistance = opts.minDistance ?? 4;
  controls.maxDistance = opts.maxDistance ?? 40;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.autoRotate = !still && (opts.autoRotate ?? false);
  controls.autoRotateSpeed = 0.5;
  renderer.domElement.addEventListener('pointerdown', () => (controls.autoRotate = false));

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), opts.bloom ?? 0.85, 0.55, 0.12);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`;
    renderer.domElement.style.height = `${h}px`;
    composer.setSize(w, h);
    bloom.setSize(w, h);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  let visible = true;
  const io = new IntersectionObserver((e) => (visible = e.some((x) => x.isIntersecting)));
  io.observe(host);

  const fns: ((t: number, dt: number) => void)[] = [];
  const start = performance.now();
  let last = start;
  renderer.setAnimationLoop((now: number) => {
    if (!visible || document.hidden) {
      last = now;
      return;
    }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const t = (now - start) / 1000;
    for (const f of fns) f(t, dt);
    controls.update();
    composer.render();
    labels.render(scene, camera);
  });

  return {
    scene,
    camera,
    controls,
    still,
    label(text, at, cls = '', parent) {
      const el = document.createElement('div');
      el.className = `pointer-events-none whitespace-nowrap rounded bg-ink/75 px-1.5 py-0.5 font-mono text-[10px] text-text ${cls}`;
      el.textContent = text;
      const obj = new CSS2DObject(el);
      obj.position.copy(at);
      (parent ?? scene).add(obj);
      return { el, obj };
    },
    onFrame(fn) {
      fns.push(fn);
    },
    dispose() {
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
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
    },
  };
}

/* ------------------------------------------------------------------ shared pieces */

export const C = { cyan: 0x5ee7f2, violet: 0x8b7cff, amber: 0xf5c26b, green: 0x5ee3a1, red: 0xff6b6b, blue: 0x6ca8ff, steel: 0x2a3150, ink: 0x07080d, grey: 0x7c84a8 };

export const glow = (color: number, intensity = 1.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.3 });
export const matte = (color: number, rough = 0.6, metal = 0.2) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
export const glass = (color: number, opacity = 0.25) => new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity, roughness: 0.05, metalness: 0, transmission: 0.6, thickness: 0.5 });

/** A polariser: a ring with a bright bar across it showing its axis. Rotate `axis` (about x) to set the angle. */
export function polariser(color: number, radius = 0.9) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.06, 12, 48), glow(color, 0.9));
  ring.rotation.y = Math.PI / 2;
  g.add(ring);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.96, 48), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.08, side: THREE.DoubleSide }));
  disc.rotation.y = Math.PI / 2;
  g.add(disc);
  const axis = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, radius * 1.9), glow(color, 1.4));
  axis.add(bar);
  g.add(axis);
  return { group: g, axis };
}

/** A photon: a glowing ball with a double-headed bar through it showing its polarisation. */
export function photon(color: number) {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 20), glow(color, 2.6));
  g.add(ball);
  const pol = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), glow(color, 1.8));
  shaft.rotation.x = Math.PI / 2;
  pol.add(shaft);
  for (const s of [1, -1]) {
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 10), glow(color, 1.8));
    tip.rotation.x = (s * Math.PI) / 2;
    tip.position.z = s * 0.5;
    pol.add(tip);
  }
  g.add(pol);
  return { group: g, ball, pol };
}

/** Polarisation angle (degrees, 0 = horizontal) as a rotation of a bar lying along z, about the beam axis x. */
export const polRotation = (deg: number) => (deg * Math.PI) / 180;

export function setColor(m: THREE.Mesh, color: number) {
  const mat = m.material as THREE.MeshStandardMaterial;
  mat.color.setHex(color);
  mat.emissive.setHex(color);
}