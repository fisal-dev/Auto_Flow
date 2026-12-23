/** The tappable car. Loaded on its own, after the page is already usable. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createPace } from '../lib/pace';
import type { PartId } from '../lib/parts';
import { M, makeBattery, makeBrakes, makeEngine } from './models';

export type Corner = 'FL' | 'FR' | 'RL' | 'RR';
export type Side = 'L' | 'R';
/** `which` is one wheel or one door; null means all of them. */
export interface Selection { part: PartId | null; which: Corner | Side | null }

type V3 = [number, number, number];
interface View { a: number; e: number; d: number; t: V3 }
interface Mover { o: THREE.Object3D; home: THREE.Vector3; now: THREE.Vector3; off: () => V3 }

const ZERO: V3 = [0, 0, 0];
// wheel name, side (+1 is the left), end (+1 is the front)
const CORNERS: Record<Corner, [string, number, number]> = {
  FL: ['WheelFrontL', 1, 1], FR: ['WheelFrontR', -1, 1], RL: ['WheelRearL', 1, -1], RR: ['WheelRearR', -1, -1],
};
const ALL: View = { a: 0.7, e: 0.3, d: 9.2, t: [0, 0.55, 0.2] };
const VIEWS: Record<PartId, View> = {
  engine: { a: 0.78, e: 0.34, d: 8.8, t: [0, 1.45, 1.6] },
  tyres: { a: 0.72, e: 0.5, d: 10.6, t: [0, 0.4, 0] },
  brakes: { a: 0.72, e: 0.5, d: 12.4, t: [0, 0.55, 0] },
  interior: { a: 1.25, e: 0.52, d: 9.4, t: [0, 0.6, 0] },
  rear: { a: 2.45, e: 0.38, d: 9.4, t: [0, 0.95, -1.8] },
  paint: { a: -0.75, e: 0.26, d: 8.8, t: [0, 0.55, 0.2] },
};
const isCorner = (w: string | null): w is Corner => w !== null && w in CORNERS;

function viewOf({ part, which }: Selection): View {
  if (!part) return ALL;
  if (isCorner(which)) {
    const [, x, z] = CORNERS[which];
    const brakes = part === 'brakes';
    return { a: x * (z > 0 ? 1.0 : 2.1), e: brakes ? 0.22 : 0.24, d: brakes ? 6 : 6.8, t: [x * (brakes ? 1.55 : 1.35), 0.6, z * 1.45] };
  }
  if (which) return { a: (which === 'L' ? 1 : -1) * 1.2, e: 0.42, d: 7.6, t: [which === 'L' ? 0.5 : -0.5, 0.65, -0.1] };
  return VIEWS[part];
}

interface Events { onReady: () => void; onFail: () => void; onSelect: (next: Selection) => void }

export function createPartsScene(canvas: HTMLCanvasElement, paintColour: string, { onReady, onFail, onSelect }: Events) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const pace = createPace(renderer.getContext());
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(3, 6, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xdfe8ff, 1.4); rim.position.set(-5, 2, -5); scene.add(rim);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const fade = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  fade.addColorStop(0, 'rgba(0,0,0,.95)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade; g.fillRect(0, 0, 256, 256);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.16; scene.add(shadow);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  let state: Selection = { part: null, which: null };
  let target = ALL;
  let drag = 0, lift = 0, raf = 0, last = 0, ready = false, gone = false;
  const cam: View = { ...ALL, t: [...ALL.t] };
  const movers: Mover[] = [];
  const doors: { pivot: THREE.Group; side: Side; sign: number }[] = [];
  const brakeSets: { id: Corner; sets: THREE.Group[]; home: number }[] = [];
  const paints: THREE.MeshPhysicalMaterial[] = [];
  let colour = paintColour;
  let loaded: { car: THREE.Object3D; engine: ReturnType<typeof makeEngine>; engineMove: Mover; battery: THREE.Group; batteryMove: Mover } | null = null;

  const wake = () => { if (!gone) raf ||= requestAnimationFrame(tick); };
  const picks = (id: Corner | Side) => state.which === null || state.which === id;
  const mover = (o: THREE.Object3D, off: () => V3): Mover => {
    const m = { o, off, home: o.getWorldPosition(new THREE.Vector3()), now: new THREE.Vector3() };
    movers.push(m);
    return m;
  };

  const setPaint = (hex: string) => {
    colour = hex;
    for (const m of paints) m.color.set(hex);
    M.paint.color.set(hex);
    wake();
  };

  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load('/home/car.glb', (gltf) => {
    if (gone) return;
    const car = gltf.scene;
    scene.add(car);
    car.updateMatrixWorld(true);
    const named = new Map<string, THREE.Object3D>();
    car.traverse((o) => {
      if (o.name && !named.has(o.name)) named.set(o.name, o);
      if (/^License|SteeringEmblem/i.test(o.name)) o.visible = false;
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshPhysicalMaterial;
      if (m.name === 'License') o.visible = false;
      // The tyre walls carry the publisher's name too: plain rubber instead.
      if (m.name === 'Tireside') { m.map = null; m.normalMap = null; m.color.setRGB(0.009, 0.009, 0.009); }
      if (/^Paint 1/.test(m.name) && !paints.includes(m)) paints.push(m);
      if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.32; m.color.set(0x0b0e12); }
    });
    for (const m of paints) Object.assign(m, { map: null, iridescence: 0, metalness: 0.65, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
    const part = (name: string) => {
      const o = named.get(name);
      if (!o) throw new Error(`The car model has no ${name}`);
      return o;
    };

    try {
      // The model's engine is a plain block, so ours takes its place.
      const block = part('Engine');
      const spot = new THREE.Box3().setFromObject(block).getCenter(new THREE.Vector3());
      block.visible = false;
      const engine = makeEngine();
      engine.group.position.copy(spot); engine.group.position.y -= 0.05; engine.group.scale.setScalar(0.86);
      engine.group.userData.part = 'engine'; engine.group.visible = false; scene.add(engine.group);

      const rear = part('BodyRearPanelsColor1');
      const battery = makeBattery();
      battery.position.set(0, 0.5, new THREE.Box3().setFromObject(rear).min.z + 0.6);
      battery.userData.part = 'rear'; battery.visible = false; scene.add(battery);
      car.updateMatrixWorld(true);

      const engineMove = mover(engine.group, () => (state.part === 'engine' ? [0, 0.92, 0.35] : ZERO));
      const batteryMove = mover(battery, () => (state.part === 'rear' ? [0, 0.3, -1.55] : ZERO));
      mover(part('BodyHood'), () => (state.part === 'engine' ? [0, 1.55, -0.55] : ZERO));
      mover(rear, () => (state.part === 'rear' ? [0, 1.05, -0.45] : ZERO));

      // Each door swings on a hinge at its front edge.
      for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
        const door = part(`BodyDoor${side}Color1`);
        const bb = new THREE.Box3().setFromObject(door);
        const pivot = new THREE.Group();
        pivot.position.set(sign > 0 ? bb.max.x - 0.3 : bb.min.x + 0.3, 0, bb.max.z - 0.15);
        scene.add(pivot); pivot.updateMatrixWorld(true); pivot.attach(door);
        pivot.userData.door = side;
        doors.push({ pivot, side, sign });
      }

      for (const [id, [name, x, z]] of Object.entries(CORNERS) as [Corner, [string, number, number]][]) {
        const wheel = part(name);
        const hub = new THREE.Box3().setFromObject(part(`${name}Rim`)).getCenter(new THREE.Vector3());
        part(`${name}BrakeDisc`).visible = false; part(`${name}BrakePad`).visible = false;
        wheel.userData.corner = id;
        const mine = (p: PartId) => state.part === p && picks(id);
        mover(wheel, () => (mine('tyres') ? [x * 0.95, 0, z * 0.15] : mine('brakes') ? [x * 1.85, 0, z * 0.55] : ZERO));
        const { disc, caliper, pads } = makeBrakes();
        for (const set of [disc, caliper, pads]) {
          set.position.copy(hub); set.position.x -= x * 0.12; set.scale.x = x;
          set.userData.part = 'brakes'; set.userData.corner = id;
          scene.add(set); set.updateMatrixWorld(true);
        }
        mover(disc, () => (mine('brakes') ? [x * 0.68, 0, 0] : ZERO));
        mover(pads, () => (mine('brakes') ? [x * 0.95, 0.3, -0.12] : ZERO));
        mover(caliper, () => (mine('brakes') ? [x * 1.18, 0.55, -0.22] : ZERO));
        brakeSets.push({ id, sets: [disc, caliper, pads], home: hub.x - x * 0.12 });
      }
      loaded = { car, engine, engineMove, battery, batteryMove };
    } catch {
      onFail();
      return;
    }
    ready = true;
    setPaint(colour);
    onReady();
  }, undefined, () => { if (!gone) onFail(); });

  // What sits under the pointer.
  const ray = new THREE.Raycaster();
  function hitAt(x: number, y: number): Selection | null {
    if (!loaded) return null;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    const shown = (o: THREE.Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    const roots = [loaded.car, loaded.engine.group, loaded.battery, ...doors.map((d) => d.pivot), ...brakeSets.flatMap((b) => b.sets)];
    const hit = ray.intersectObjects(roots, true).find((h) => shown(h.object) && !((h.object as THREE.Mesh).material as THREE.Material).transparent);
    if (!hit) return null;
    // Doors, wheels and our own parts first, so a door panel never counts as paintwork.
    for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
      const { door, corner, part } = o.userData as { door?: Side; corner?: Corner; part?: PartId };
      if (door) return { part: 'interior', which: door };
      if (corner) return { part: part ?? 'tyres', which: corner };
      if (part) return { part, which: null };
    }
    for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
      if (/^(BodyRear|BodyTaillights|BodyTurnsignalsRear|InteriorRear)/.test(o.name)) return { part: 'rear', which: null };
      if (/^(BodyHood|BodyHeadlights)/.test(o.name)) return { part: 'engine', which: null };
      if (/^(Interior|BodyWindshield|BodyRoof)/.test(o.name)) return { part: 'interior', which: null };
      if (/^Body/.test(o.name)) return { part: 'paint', which: null };
    }
    return null;
  }

  function tap(x: number, y: number) {
    const hit = hitAt(x, y);
    const closed: Selection = { part: null, which: null };
    if (!hit) return onSelect(closed);
    // Tapping what is already open closes it. With a wheel off, its disc leads to the brakes and the wheel puts it back.
    const sameSpot = state.which === null || hit.which === null || state.which === hit.which;
    const same = sameSpot && (hit.part === state.part || (state.part === 'brakes' && hit.part === 'tyres'));
    onSelect(same ? closed : hit);
  }

  let down: { x: number; y: number; last: number; moved: boolean } | null = null;
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY, last: e.clientX, moved: false }; };
  const onMove = (e: PointerEvent) => {
    if (!down) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.moved = true;
    if (down.moved) { drag -= (e.clientX - down.last) * 0.006; wake(); }
    down.last = e.clientX;
  };
  const onUp = (e: PointerEvent) => { if (down && !down.moved && ready) tap(e.clientX, e.clientY); down = null; };
  const onCancel = () => { down = null; };
  const onLost = (e: Event) => { e.preventDefault(); onFail(); };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('webglcontextlost', onLost);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onCancel);
  addEventListener('resize', wake);

  const tmp = new THREE.Vector3();
  function tick(now: number) {
    raf = 0;
    if (!loaded) return;
    const dt = Math.min(0.05, (now - (last || now - 16)) / 1000);
    last = now;
    const k = still ? 1 : 1 - Math.exp(-dt * 4.6);
    let far = 0;
    const to = (from: number, goal: number) => { far = Math.max(far, Math.abs(goal - from)); return from + (goal - from) * k; };
    cam.a = to(cam.a, target.a + drag); cam.e = to(cam.e, target.e); cam.d = to(cam.d, target.d);
    cam.t = [to(cam.t[0], target.t[0]), to(cam.t[1], target.t[1]), to(cam.t[2], target.t[2])];
    for (const m of movers) {
      const off = m.off();
      m.now.set(to(m.now.x, off[0]), to(m.now.y, off[1]), to(m.now.z, off[2]));
      tmp.copy(m.home).add(m.now);
      m.o.position.copy(m.o.parent ? m.o.parent.worldToLocal(tmp) : tmp);
      m.o.updateMatrixWorld(true);
    }
    for (const d of doors) d.pivot.rotation.y = to(d.pivot.rotation.y, state.part === 'interior' && picks(d.side) ? -d.sign * 1.05 : 0);
    const { engine, engineMove, battery, batteryMove } = loaded;
    engine.group.visible = engineMove.now.y > 0.04;
    battery.visible = batteryMove.now.y > 0.03;
    for (const b of brakeSets) {
      for (const set of b.sets) set.visible = ((state.part === 'tyres' || state.part === 'brakes') && picks(b.id)) || Math.abs(set.position.x - b.home) > 0.04;
    }
    const spinning = state.part === 'engine' && !still;
    if (spinning) engine.spin.forEach((s, i) => { s.rotation.x += dt * (i ? 4 : 2.5); });

    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const phone = w < 760;
    const dist = cam.d * Math.max(1, (phone ? 1.05 : 1.45) / camera.aspect);
    camera.position.set(cam.t[0] + Math.sin(cam.a) * Math.cos(cam.e) * dist, cam.t[1] + Math.sin(cam.e) * dist, cam.t[2] + Math.cos(cam.a) * Math.cos(cam.e) * dist);
    camera.lookAt(...cam.t);
    // Keep the car clear of the header above and the card beside or below.
    lift = to(lift, state.part ? 1 : 0);
    camera.setViewOffset(w, h, phone ? 0 : lift * w * 0.13, phone ? lift * h * 0.13 : -h * 0.05, w, h);
    camera.updateProjectionMatrix();
    if (pace.busy()) { wake(); return; }
    renderer.render(scene, camera);
    pace.sent();
    if (far > 0.0006 || spinning) wake(); else last = 0;
  }

  return {
    setPaint,
    show(next: Selection) {
      if (next.part === state.part && next.which === state.which) return;
      state = next;
      drag = 0;
      target = viewOf(next);
      // Turn the short way round.
      cam.a = target.a + Math.atan2(Math.sin(cam.a - target.a), Math.cos(cam.a - target.a));
      wake();
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('webglcontextlost', onLost);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onCancel);
      removeEventListener('resize', wake);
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
