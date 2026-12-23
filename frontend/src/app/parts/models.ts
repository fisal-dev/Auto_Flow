/** Engine, brakes and battery, built in code: the car model has no usable ones. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
type V3 = [number, number, number];
const mat = (color: number, metalness: number, roughness: number, extra?: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...extra });
export const M = {
  alloy: mat(0xb9bec6, 0.9, 0.38), dark: mat(0x2b2e34, 0.7, 0.45), black: mat(0x0d0e10, 0.2, 0.6),
  steel: mat(0xd9dde3, 1, 0.22), paint: mat(0xc2440f, 0.65, 0.3, { clearcoat: 1, clearcoatRoughness: 0.05 }),
};
const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
const box = (g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.025) => add(g, new RoundedBoxGeometry(w, h, d, 3, r), m, x, y, z);
const cyl = (g: THREE.Object3D, r: number, len: number, m: THREE.Material, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', seg = 32) => {
  const o = add(g, new THREE.CylinderGeometry(r, r, len, seg), m, x, y, z);
  if (axis === 'x') o.rotation.z = Math.PI / 2; if (axis === 'z') o.rotation.x = Math.PI / 2;
  return o;
};
const tube = (g: THREE.Object3D, pts: V3[], r: number, m: THREE.Material, closed = false) => add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.35), 80, r, 14, closed), m);
// A pulley on the engine's end face, spinning about x.
function pulley(g: THREE.Object3D, r: number, x: number, y: number, z: number) {
  const p = new THREE.Group(); p.position.set(x, y, z); g.add(p);
  cyl(p, r, 0.06, M.dark, 0, 0, 0, 'x'); cyl(p, r * 0.8, 0.07, M.steel, 0, 0, 0, 'x'); cyl(p, r * 0.62, 0.075, M.dark, 0, 0, 0, 'x'); cyl(p, r * 0.22, 0.1, M.steel, 0, 0, 0, 'x', 6);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; cyl(p, r * 0.1, 0.085, M.black, 0, Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, 'x', 12); }
  return p;
}
export function makeEngine() {
  const g = new THREE.Group(), spin: THREE.Group[] = [];
  box(g, 0.78, 0.28, 0.4, M.alloy, 0, 0, 0, 0.04);                    // block
  for (let i = 0; i < 6; i++) box(g, 0.018, 0.22, 0.42, M.dark, -0.3 + i * 0.12, -0.005, 0, 0.008); // ribs
  box(g, 0.68, 0.09, 0.3, M.dark, 0, -0.19, 0, 0.04);                 // sump
  cyl(g, 0.018, 0.04, M.steel, 0.2, -0.245, 0, 'y', 6);
  box(g, 0.8, 0.11, 0.36, M.steel, 0, 0.19, 0, 0.03);                 // head
  box(g, 0.74, 0.085, 0.27, M.paint, 0, 0.285, 0, 0.04);              // cam cover
  for (let i = 0; i < 4; i++) {
    const x = -0.255 + i * 0.17;
    cyl(g, 0.038, 0.035, M.black, x, 0.34, -0.035); cyl(g, 0.018, 0.07, M.steel, x, 0.36, -0.035);
    tube(g, [[x, 0.37, -0.035], [x, 0.405, 0.01], [x * 0.6, 0.39, 0.1], [0.3, 0.38, 0.12]], 0.008, M.black); // leads
    tube(g, [[x, 0.2, 0.17], [x, 0.27, 0.27], [x, 0.4, 0.25], [x, 0.43, 0.13]], 0.042, M.alloy);            // intake runners
    tube(g, [[x, 0.17, -0.17], [x, 0.14, -0.28], [x * 0.55, 0.02, -0.3], [0.04 + x * 0.2, -0.13, -0.27]], 0.033, M.steel); // exhaust
    for (const dx of [-0.05, 0.05]) cyl(g, 0.012, 0.02, M.steel, x + dx, 0.332, 0.095, 'y', 6);
  }
  cyl(g, 0.075, 0.72, M.dark, 0, 0.43, 0.12, 'x'); for (const x of [-0.37, 0.37]) cyl(g, 0.085, 0.03, M.steel, x, 0.43, 0.12, 'x');
  cyl(g, 0.045, 0.05, M.black, -0.31, 0.34, 0.06); cyl(g, 0.05, 0.015, M.steel, -0.31, 0.368, 0.06, 'y', 10); // oil cap
  cyl(g, 0.065, 0.13, M.black, 0.16, -0.05, 0.25, 'z'); cyl(g, 0.068, 0.035, M.paint, 0.16, -0.05, 0.25, 'z'); // oil filter
  const X = 0.44;
  const wheels: V3[] = [[0.11, -0.08, 0.02], [0.065, 0.14, 0.17], [0.075, 0.19, -0.1], [0.045, 0.02, -0.17]];
  for (const [r, y, z] of wheels) spin.push(pulley(g, r, X, y, z));
  tube(g, [[X, -0.19, 0.02], [X, -0.1, 0.135], [X, 0.14, 0.237], [X, 0.205, 0.17], [X, 0.15, 0.09], [X, 0.265, -0.1], [X, 0.19, -0.177], [X, 0.02, -0.217], [X, -0.12, -0.11]], 0.014, M.black, true);
  cyl(g, 0.07, 0.14, M.alloy, 0.36, 0.19, -0.1, 'x');
  return { group: g, spin };
}
export function makeBattery() {
  const g = new THREE.Group(), red = mat(0xc8201c, 0.3, 0.4), label = mat(0xf0f1f3, 0.1, 0.5);
  box(g, 0.66, 0.34, 0.34, M.black, 0, 0, 0, 0.035); box(g, 0.68, 0.07, 0.36, M.dark, 0, 0.19, 0, 0.02);
  box(g, 0.44, 0.15, 0.012, M.paint, 0, -0.01, 0.175, 0.005); box(g, 0.2, 0.035, 0.012, label, 0, -0.01, 0.184, 0.004);
  for (let i = 0; i < 6; i++) cyl(g, 0.03, 0.02, M.black, -0.2 + i * 0.08, 0.232, -0.06);
  for (const [x, m] of [[-0.23, M.dark], [0.23, red]] as const) {
    cyl(g, 0.055, 0.02, m, x, 0.235, 0.07); cyl(g, 0.032, 0.075, M.steel, x, 0.26, 0.07);
    tube(g, [[x, 0.29, 0.07], [x * 1.45, 0.36, 0.07], [x * 1.95, 0.22, 0.02], [x * 1.95, -0.08, -0.05]], 0.022, m === red ? red : M.black);
  }
  box(g, 0.09, 0.018, 0.026, label, 0.23, 0.229, 0.155, 0.003); box(g, 0.026, 0.018, 0.09, label, 0.23, 0.23, 0.155, 0.003);
  box(g, 0.09, 0.018, 0.026, label, -0.23, 0.229, 0.155, 0.003);
  return g;
}
export function makeBrakes() {
  const disc = new THREE.Group(), caliper = new THREE.Group(), pads = new THREE.Group();
  cyl(disc, 0.29, 0.05, M.steel, 0, 0, 0, 'x', 64);
  add(disc, new THREE.TorusGeometry(0.29, 0.008, 10, 64), M.dark).rotation.y = Math.PI / 2;
  cyl(disc, 0.15, 0.11, M.dark, 0.02, 0, 0, 'x', 48); cyl(disc, 0.06, 0.13, M.alloy, 0.02, 0, 0, 'x');
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; cyl(disc, 0.018, 0.15, M.steel, 0.02, Math.cos(a) * 0.105, Math.sin(a) * 0.105, 'x', 6); }
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, r = i % 2 ? 0.245 : 0.2; cyl(disc, 0.014, 0.056, M.black, 0, Math.cos(a) * r, Math.sin(a) * r, 'x', 12); }
  const arc = (g: THREE.Object3D, r0: number, r1: number, a0: number, a1: number, depth: number, m: THREE.Material, x: number) => {
    const sh = new THREE.Shape(); sh.absarc(0, 0, r1, a0, a1, false); sh.absarc(0, 0, r0, a1, a0, true);
    const o = add(g, new THREE.ExtrudeGeometry(sh, { depth, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 24 }), m); o.rotation.y = Math.PI / 2; o.position.x = x - depth / 2;
  };
  arc(caliper, 0.19, 0.345, 0.55, 1.95, 0.13, M.paint, 0);
  arc(pads, 0.2, 0.28, 0.65, 1.85, 0.035, M.black, 0); arc(pads, 0.2, 0.28, 0.65, 1.85, 0.015, M.alloy, 0.035);
  return { disc, caliper, pads };
}
