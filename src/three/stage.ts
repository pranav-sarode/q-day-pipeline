import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * One 3D stage for every lab: renderer with bloom (so photons glow), an orbit camera, crisp HTML labels, and a
 * render loop that sleeps whenever the stage is off screen. Each lab builds its own objects on top.
 */
export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  still: boolean;
  floor: THREE.Group;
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
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
  // Real-looking light: a studio environment for reflections, a sky/ground fill, one key light that casts shadows.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.5;
  scene.add(new THREE.HemisphereLight(0xdfe5f2, 0x17130f, 0.55));
  const key = new THREE.DirectionalLight(0xfff3e2, 2.1);
  key.position.set(6, 12, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 45 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fb4ff, 0.35);
  fill.position.set(-8, 5, -6);
  scene.add(fill);
  const floor = new THREE.Group();
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x0d1016, roughness: 0.9, metalness: 0.05 }));
  slab.rotation.x = -Math.PI / 2;
  slab.receiveShadow = true;
  floor.add(slab);
  const grid = new THREE.GridHelper(60, 60, 0x2a3150, 0x1a1f30);
  grid.position.y = 0.004;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.35;
  floor.add(grid);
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
  // Bloom only on what is actually light (photons, LEDs): high threshold, gentle strength.
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), Math.min(0.5, (opts.bloom ?? 0.85) * 0.45), 0.35, 0.8);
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
  let shadowed = false;
  renderer.setAnimationLoop((now: number) => {
    if (!visible || document.hidden) {
      last = now;
      return;
    }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const t = (now - start) / 1000;
    if (!shadowed) {
      shadowed = true;
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || m === slab) return;
        const mat = m.material as THREE.Material;
        if (mat.transparent || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) return;
        m.castShadow = true;
        m.receiveShadow = true;
      });
    }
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
    floor,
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
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
    },
  };
}

/* ------------------------------------------------------------------ shared pieces */

export const C = { cyan: 0x5ee7f2, violet: 0x8b7cff, amber: 0xf5c26b, green: 0x5ee3a1, red: 0xff6b6b, blue: 0x6ca8ff, steel: 0x2a3150, ink: 0x07080d, grey: 0x7c84a8 };

export const glow = (color: number, intensity = 1.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity * 0.55, roughness: 0.35, metalness: 0.1 });
/** Anodised aluminium and steel, as on a real optics bench. */
export const anodised = () => new THREE.MeshStandardMaterial({ color: 0x1c1f26, metalness: 0.75, roughness: 0.38 });
export const steel = () => new THREE.MeshStandardMaterial({ color: 0xc9ced8, metalness: 0.95, roughness: 0.22 });
export const matte = (color: number, rough = 0.6, metal = 0.2) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
export const glass = (color: number, opacity = 0.25) => new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity, roughness: 0.05, metalness: 0, transmission: 0.6, thickness: 0.5 });

/** A polariser: a ring with a bright bar across it showing its axis. Rotate `axis` (about x) to set the angle. */
export function polariser(color: number, radius = 0.9) {
  const g = new THREE.Group();
  // A rotation mount: anodised ring, a thin colour band for whose it is, and the polarising film.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.1, 16, 56), anodised());
  ring.rotation.y = Math.PI / 2;
  g.add(ring);
  const band = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.9, 0.025, 8, 56), glow(color, 0.8));
  band.rotation.y = Math.PI / 2;
  g.add(band);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.88, 48), new THREE.MeshPhysicalMaterial({ color: 0x9aa4bd, transparent: true, opacity: 0.28, roughness: 0.15, metalness: 0, side: THREE.DoubleSide }));
  disc.rotation.y = Math.PI / 2;
  g.add(disc);
  const axis = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, radius * 1.76), glow(color, 1.3));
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

/** An optical breadboard: a steel top with a grid of tapped holes on a dark body, standing on the floor. */
export function bench(scene: THREE.Object3D, w: number, d: number, cx = 0, cz = 0, top = -1.6) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, top + 2.2 - 0.1, d), new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.7, metalness: 0.3 }));
  body.position.set(cx, (top - 0.1 - 2.2) / 2, cz);
  g.add(body);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), new THREE.MeshStandardMaterial({ color: 0x5b616d, roughness: 0.42, metalness: 0.7 }));
  plate.position.set(cx, top - 0.05, cz);
  g.add(plate);
  const nx = Math.floor(w / 0.5) - 1, nz = Math.floor(d / 0.5) - 1;
  const holes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.045, 10), new THREE.MeshBasicMaterial({ color: 0x0b0c0f }), nx * nz);
  const m = new THREE.Matrix4();
  const r = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
  let k = 0;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      m.makeTranslation(cx - w / 2 + 0.5 + i * 0.5, top + 0.002, cz - d / 2 + 0.5 + j * 0.5).multiply(r);
      holes.setMatrixAt(k++, m);
    }
  g.add(holes);
  scene.add(g);
  return g;
}

/** A steel post in a black post holder on a base clamp, from the bench top up to a component. */
export function post(parent: THREE.Object3D, x: number, z: number, topY: number, benchTop = -1.6) {
  const h = Math.max(0.05, topY - benchTop);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, h, 16), steel());
  rod.position.set(x, benchTop + h / 2, z);
  parent.add(rod);
  const hh = Math.min(h * 0.55, 0.75);
  const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, hh, 16), anodised());
  holder.position.set(x, benchTop + hh / 2, z);
  parent.add(holder);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.32), anodised());
  base.position.set(x, benchTop + 0.03, z);
  parent.add(base);
}

/** A single-photon detector module: a black box with a lens window that flashes on a click. Returns the window. */
export function spad(parent: THREE.Object3D, at: THREE.Vector3, facing: THREE.Vector3) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.55, 0.55), new THREE.MeshStandardMaterial({ color: 0x17191f, roughness: 0.5, metalness: 0.6 }));
  g.add(body);
  const win = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 24), glow(C.grey, 0.15));
  win.rotation.z = Math.PI / 2;
  win.position.x = -0.33;
  g.add(win);
  g.position.copy(at);
  g.lookAt(at.clone().sub(facing));
  g.rotateY(-Math.PI / 2);
  parent.add(g);
  return win;
}

/** A speckled canvas texture for soil, sand or concrete; `bands` adds horizontal strata. */
export function grain(base: string, specks: string[], bands = false, repeat: [number, number] = [4, 2]) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  if (!x) return null;
  x.fillStyle = base;
  x.fillRect(0, 0, 256, 256);
  if (bands)
    for (let y = 0; y < 256; y += 18 + Math.floor(Math.random() * 22)) {
      x.fillStyle = specks[Math.floor(Math.random() * specks.length)];
      x.globalAlpha = 0.25;
      x.fillRect(0, y, 256, 4 + Math.random() * 10);
    }
  for (let i = 0; i < 5000; i++) {
    x.globalAlpha = 0.2 + Math.random() * 0.5;
    x.fillStyle = specks[i % specks.length];
    const r = Math.random() * 1.6 + 0.3;
    x.fillRect(Math.random() * 256, Math.random() * 256, r, r);
  }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  return t;
}