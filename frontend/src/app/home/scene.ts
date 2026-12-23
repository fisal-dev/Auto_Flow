/** The 3D car. Loaded on its own, after the page is already readable. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createFloor } from './floor';
import { createPace } from '../lib/pace';
import type { Tour, View } from './tour';

// One camera position per screen: angle round the car, height, distance, where it looks, and where it sits on screen.
const KEYS = [
  { a: -0.62, h: 0.24, d: 1.0, ty: 0.42, tz: 0, sx: 0.225, sy: 0.04, my: 0.2 },
  { a: 0.06, h: 0.34, d: 1.0, ty: 0.45, tz: 0.1, sx: -0.215, sy: 0, my: -0.12 },
  { a: 1.57, h: 0.1, d: 0.98, ty: 0.36, tz: 0, sx: 0.215, sy: 0, my: -0.12 },
  { a: 2.6, h: 0.3, d: 1.0, ty: 0.45, tz: -0.05, sx: -0.215, sy: 0, my: -0.12 },
] as const;
type Key = { -readonly [K in keyof (typeof KEYS)[number]]: number };

function mix(p: number): Key {
  const i = Math.max(0, Math.min(KEYS.length - 2, Math.floor(p)));
  const t = Math.min(1, Math.max(0, p - i));
  const from: Key = KEYS[i] ?? KEYS[0];
  const to: Key = KEYS[i + 1] ?? from;
  const out = { ...from };
  for (const k of Object.keys(out) as (keyof Key)[]) out[k] = from[k] + (to[k] - from[k]) * t;
  return out;
}

export function createScene(canvas: HTMLCanvasElement, stage: HTMLElement, tour: Tour, paintColour: string, onReady: () => void, onFail: () => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  // Showroom: a black room lit by long softboxes, so the paint picks up clean lines.
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x07080a);
  const softbox = (w: number, h: number, x: number, y: number, z: number, power: number, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0.6, 0);
    room.add(m);
  };
  softbox(9, 1.6, 0, 6, 0, 5); softbox(12, 0.5, 0, 2.6, -7, 4); softbox(1.2, 4, -7, 2.5, 2, 2.6, 0xbfd4ff);
  softbox(1.2, 4, 7, 2.5, -1, 3, 0xffffff); softbox(10, 0.35, 0, 1.3, 7, 1.6); softbox(20, 20, 0, -3, 0, 0.12);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.02).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(3, 6, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xdfe8ff, 1.4); rim.position.set(-5, 2, -5); scene.add(rim);

  const blob = (inner: string, outer: string, w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, inner); r.addColorStop(1, outer);
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    scene.add(m);
    return m;
  };
  blob('rgba(150,160,180,.20)', 'rgba(150,160,180,0)', 13, 13).position.y = -0.002;
  const shadow = blob('rgba(0,0,0,1)', 'rgba(0,0,0,0)', 1, 1);
  shadow.position.y = 0.004;

  // Left out of the reflection: the shadow, which would show as a dark patch, and the cabin, which nobody can see in it.
  const leftOut: THREE.Object3D[] = [shadow];
  const pace = createPace(renderer.getContext());
  const floor = createFloor(leftOut);
  scene.add(floor.mesh);

  const paints: THREE.MeshPhysicalMaterial[] = [];
  const size = new THREE.Vector3();
  let ready = false, gone = false, w = 0, h = 0;
  let ratio = Math.min(devicePixelRatio, 1.5);
  let colour = paintColour;
  let view: View = { shown: 0, drag: 0 };

  function frame(next: View) {
    view = next;
    if (!ready || !w) return;
    const k = mix(view.shown);
    const narrow = w / h < 0.9;
    camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const a = k.a + view.drag;
    // Fit the car as seen from this angle into the part of the screen the words leave free.
    const across = Math.abs(Math.cos(a)) * size.x + Math.abs(Math.sin(a)) * size.z;
    const depth = Math.abs(Math.sin(a)) * size.x + Math.abs(Math.cos(a)) * size.z;
    const fit = Math.max(across / 2 / (half * camera.aspect * (narrow ? 0.9 : 0.53)), size.y / 2 / (half * 0.4)) + depth * 0.38;
    const dist = fit * k.d;
    const front = k.tz * size.z;
    camera.position.set(Math.sin(a) * dist, size.y * 0.5 + Math.sin(k.h) * dist * 0.62, Math.cos(a) * dist + front);
    camera.lookAt(0, k.ty * size.y, front);
    camera.setViewOffset(w, h, narrow ? 0 : -k.sx * w, -h * (narrow ? k.my : k.sy), w, h);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    pace.sent();
  }

  // The words keep moving on every screen refresh; the car draws its next frame once the last one is done.
  function painter(next: View) {
    if (pace.busy()) { view = next; tour.wake(); return; }
    frame(next);
    // A device that still cannot keep up gets a slightly softer picture instead of a stuttering one.
    if (ratio > 1 && pace.average() > 34) { ratio = 1; floor.lighten(); resize(); }
  }

  function resize() {
    w = stage.clientWidth; h = stage.clientHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    frame(view);
  }
  const watch = new ResizeObserver(resize);
  watch.observe(stage);

  const setPaint = (hex: string) => {
    colour = hex;
    for (const m of paints) m.color.set(hex);
    tour.wake();
    frame(view);
  };

  const lost = (e: Event) => { e.preventDefault(); onFail(); };
  canvas.addEventListener('webglcontextlost', lost);

  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load('/home/car.glb', (gltf) => {
    if (gone) return;
    const car = gltf.scene;
    car.traverse((o) => {
      // The sample model carries its publisher's logos; they are not part of this design.
      if (/^License|SteeringEmblem/i.test(o.name)) o.visible = false;
      if (!(o instanceof THREE.Mesh)) return;
      if (/^Interior|Wiper/.test(o.name)) leftOut.push(o);
      const m = o.material as THREE.MeshPhysicalMaterial;
      if (m.name === 'License') o.visible = false;
      // The tyre walls carry the publisher's name too: plain rubber instead.
      if (m.name === 'Tireside') { m.map = null; m.normalMap = null; m.color.setRGB(0.009, 0.009, 0.009); }
      if (/^Paint 1/.test(m.name) && !paints.includes(m)) paints.push(m);
      if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.32; m.color.set(0x0b0e12); }
    });
    for (const m of paints) Object.assign(m, { map: null, iridescence: 0, metalness: 0.65, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.04 });
    // Measured exactly: a loose box sits lower than the tyres and leaves the car floating.
    const box = new THREE.Box3().setFromObject(car, true);
    box.getSize(size);
    const centre = box.getCenter(new THREE.Vector3());
    car.position.set(-centre.x, -box.min.y, -centre.z);
    scene.add(car);
    shadow.scale.set(size.x * 1.7, size.z * 1.3, 1);
    floor.fit(size.x, size.z);
    // Shaders are prepared in the background, so the page does not freeze when the car first shows.
    const direct = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(floor.mesh.getRenderTarget()); // the reflection needs its own versions
    const reflected = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    void Promise.all([direct, reflected]).catch(() => { /* prepared on the first frame instead */ }).then(() => {
      if (gone) return;
      ready = true;
      setPaint(colour);
      tour.attach(painter);
      onReady();
    });
  }, undefined, () => { if (!gone) onFail(); });

  return {
    setPaint,
    dispose() {
      gone = true;
      tour.detach();
      watch.disconnect();
      floor.dispose();
      canvas.removeEventListener('webglcontextlost', lost);
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat()) {
          for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.dispose();
          m.dispose();
        }
      });
      scene.environment?.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
