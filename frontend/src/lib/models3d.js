// Procedural low-poly 3D vehicle models (three.js), built to real-world proportions in metres.
// Axes: +X right, +Y forward (nose), +Z up. Origin = ground, centre of the vehicle footprint.
// Bodies use bevelled extrusions so edges and corners are rounded rather than boxy.

import * as THREE from "three";

// ------------------------------------------------------------------ shared materials
const MAT = {};
function mat(key, make) {
  if (!MAT[key]) MAT[key] = make();
  return MAT[key];
}
const paint = (hex) => mat(`paint-${hex}`, () => new THREE.MeshStandardMaterial({ color: hex, metalness: 0.25, roughness: 0.38 }));
const matte = (hex) => mat(`matte-${hex}`, () => new THREE.MeshStandardMaterial({ color: hex, metalness: 0.05, roughness: 0.8 }));
const glass = () => mat("glass", () => new THREE.MeshStandardMaterial({ color: 0x1b2633, metalness: 0.6, roughness: 0.12 }));
const chrome = () => mat("chrome", () => new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.85, roughness: 0.25 }));
const tyre = () => mat("tyre", () => new THREE.MeshStandardMaterial({ color: 0x111316, metalness: 0, roughness: 0.92 }));
const rim = () => mat("rim", () => new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.8, roughness: 0.3 }));
const lamp = (hex, k = 1.6) =>
  mat(`lamp-${hex}-${k}`, () => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: k, roughness: 0.3 }));

// ------------------------------------------------------------------ geometry helpers
const GEO = new Map();
function cached(key, make) {
  if (!GEO.has(key)) GEO.set(key, make());
  return GEO.get(key);
}

function roundedRectShape(w, l, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -l / 2;
  r = Math.min(r, w / 2 - 0.001, l / 2 - 0.001);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + l - r);
  s.quadraticCurveTo(x + w, y + l, x + w - r, y + l);
  s.lineTo(x + r, y + l);
  s.quadraticCurveTo(x, y + l, x, y + l - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Rounded, bevelled block: w (x) × l (y) × h (z), sitting on z = 0. */
function rbox(w, l, h, r = 0.3, bevel = 0.08) {
  const key = `rb:${w.toFixed(2)}:${l.toFixed(2)}:${h.toFixed(2)}:${r.toFixed(2)}:${bevel.toFixed(2)}`;
  return cached(key, () => {
    const b = Math.min(bevel, h / 2 - 0.005, w / 4, l / 4);
    const g = new THREE.ExtrudeGeometry(roundedRectShape(w - 2 * b, l - 2 * b, Math.max(0.01, r - b)), {
      depth: Math.max(0.01, h - 2 * b),
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 3,
      curveSegments: 6,
    });
    g.translate(0, 0, b);
    g.computeVertexNormals();
    return g;
  });
}

function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}

function block(g, w, l, h, material, x, y, z, r, bevel) {
  const m = mesh(rbox(w, l, h, r, bevel), material, x, y, z);
  g.add(m);
  return m;
}

function wheels(g, W, axles, R = 0.34, tw = 0.24) {
  const tg = cached(`tyre:${R}:${tw}`, () => new THREE.CylinderGeometry(R, R, tw, 18).rotateZ(Math.PI / 2));
  const rg = cached(`rim:${R}:${tw}`, () => new THREE.CylinderGeometry(R * 0.6, R * 0.6, tw + 0.02, 12).rotateZ(Math.PI / 2));
  const x = W / 2 - tw / 2 + 0.02;
  for (const y of axles)
    for (const sx of [-1, 1]) {
      g.add(mesh(tg, tyre(), sx * x, y, R));
      g.add(mesh(rg, rim(), sx * x, y, R));
    }
}

function lights(g, W, L, z, { front = 0xfff4d6, rear = 0xff2a2a, w = 0.34, inset = 0.28 } = {}) {
  const hl = cached(`hl:${w}`, () => new THREE.BoxGeometry(w, 0.06, 0.12));
  for (const sx of [-1, 1]) {
    g.add(mesh(hl, lamp(front, 2.2), sx * (W / 2 - inset), L / 2 + 0.005, z));
    g.add(mesh(hl, lamp(rear, 1.8), sx * (W / 2 - inset), -L / 2 - 0.005, z));
  }
}

/** Roof light bar; meshes tagged for flashing (userData.flash = 0 | 1). */
function lightBar(g, z, y = 0, w = 1.2, colors = [0xff2030, 0x2a6bff]) {
  const base = cached(`lb:${w}`, () => new THREE.BoxGeometry(w, 0.3, 0.1));
  g.add(mesh(base, matte(0x22262c), 0, y, z));
  const half = cached(`lbh:${w}`, () => new THREE.BoxGeometry(w / 2 - 0.04, 0.26, 0.12));
  colors.forEach((c, i) => {
    const m = mesh(half, lamp(c, 0.4), (i ? 1 : -1) * (w / 4), y, z + 0.1);
    m.userData.flash = i;
    m.userData.flashColor = c;
    g.add(m);
  });
}

function shadow(g, W, L) {
  const geo = cached(`sh:${W}:${L}`, () => new THREE.ShapeGeometry(roundedRectShape(W + 0.5, L + 0.5, 0.8)));
  const m = mesh(geo, mat("shadow", () => new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })), 0, 0, 0.08);
  m.renderOrder = -1;
  g.add(m);
}

// ------------------------------------------------------------------ vehicle builders
function car({ L = 4.6, W = 1.85, H = 1.45, color = 0xf4f3ee, cabin = 0.47, cabinShift = -0.08, roofColor = null, R = 0.33 } = {}) {
  const g = new THREE.Group();
  shadow(g, W, L);
  const c = 0.2; // ground clearance
  const hb = (H - c) * 0.5;
  block(g, W, L, hb, paint(color), 0, 0, c, 0.55, 0.12);
  // bumpers
  block(g, W - 0.1, 0.18, 0.18, matte(0x1d2126), 0, L / 2 - 0.06, c + 0.02, 0.08, 0.04);
  block(g, W - 0.1, 0.18, 0.18, matte(0x1d2126), 0, -L / 2 + 0.06, c + 0.02, 0.08, 0.04);
  // greenhouse: glass with a painted roof, bevel gives the sloping pillars
  const cl = L * cabin;
  const ch = H - c - hb;
  block(g, W * 0.84, cl, ch * 0.92, glass(), 0, L * cabinShift, c + hb - 0.02, 0.45, Math.min(0.3, ch * 0.4));
  block(g, W * 0.78, cl * 0.74, 0.07, paint(roofColor ?? color), 0, L * cabinShift, c + hb + ch * 0.9 - 0.06, 0.35, 0.03);
  wheels(g, W, [L * 0.33, -L * 0.31], R);
  lights(g, W, L, c + hb * 0.72);
  g.userData.dims = { L, W, H };
  return g;
}

function sedan() {
  return car({});
}

function suv() {
  const g = car({ L: 4.9, W: 1.98, H: 1.78, color: 0x56616e, cabin: 0.6, cabinShift: -0.05, R: 0.38 });
  for (const sx of [-1, 1]) block(g, 0.05, 2.4, 0.06, chrome(), sx * 0.7, -0.25, 1.78, 0.02, 0.01);
  return g;
}

function taxi() {
  const g = car({ color: 0xffc21a, L: 4.5 });
  block(g, 0.62, 0.26, 0.2, lamp(0xfff2b0, 0.9), 0, -0.4, 1.45, 0.05, 0.03);
  return g;
}

function police() {
  const g = car({ L: 4.8, W: 1.88, H: 1.5, color: 0xf4f6fb, cabin: 0.47 });
  // dark door band
  block(g, 1.9, 2.2, 0.32, paint(0x14213d), 0, -0.1, 0.42, 0.1, 0.03);
  lightBar(g, 1.5, -0.25, 1.25);
  return g;
}

function ambulance() {
  const L = 5.9;
  const W = 2.05;
  const g = new THREE.Group();
  shadow(g, W, L);
  const c = 0.22;
  const white = paint(0xf7f8fa);
  // cab (front 1.7 m) + box body
  block(g, W, 1.9, 1.05, white, 0, L / 2 - 0.95, c, 0.45, 0.14);
  block(g, W * 0.92, 1.1, 0.9, glass(), 0, L / 2 - 1.15, c + 1.0, 0.3, 0.18);
  block(g, W + 0.06, L - 1.75, 2.35, white, 0, -0.85, c, 0.22, 0.08);
  // stripes + cross
  block(g, W + 0.1, L - 1.8, 0.28, paint(0xd61f2c), 0, -0.85, c + 0.85, 0.15, 0.02);
  block(g, W + 0.1, L - 1.8, 0.1, paint(0x1e4ed8), 0, -0.85, c + 1.2, 0.1, 0.02);
  const red = paint(0xd61f2c);
  block(g, 0.32, 1.1, 0.05, red, 0, -1.0, c + 2.35, 0.03, 0.01);
  block(g, 1.1, 0.32, 0.05, red, 0, -1.0, c + 2.35, 0.03, 0.01);
  block(g, W - 0.2, 0.12, 0.18, matte(0x1d2126), 0, L / 2 - 0.05, c + 0.05, 0.06, 0.04);
  lightBar(g, c + 2.0, L / 2 - 1.25, 1.4, [0xff2030, 0xffffff]);
  // rear corner beacons
  for (const sx of [-1, 1]) {
    const b = mesh(cached("beacon", () => new THREE.BoxGeometry(0.16, 0.12, 0.12)), lamp(0xff2030, 0.4), sx * (W / 2 - 0.12), -L / 2 + 0.2, c + 2.38);
    b.userData.flash = sx > 0 ? 1 : 0;
    b.userData.flashColor = 0xff2030;
    g.add(b);
  }
  wheels(g, W, [L / 2 - 1.0, -L / 2 + 1.1], 0.36, 0.26);
  lights(g, W, L, c + 0.6);
  g.userData.dims = { L, W, H: 2.6 };
  return g;
}

function fireTruck() {
  const L = 8.6;
  const W = 2.5;
  const g = new THREE.Group();
  shadow(g, W, L);
  const c = 0.3;
  const red = paint(0xc8161d);
  // cab
  block(g, W, 2.3, 1.4, red, 0, L / 2 - 1.15, c, 0.35, 0.12);
  block(g, W * 0.94, 1.9, 0.95, glass(), 0, L / 2 - 1.2, c + 1.35, 0.25, 0.14);
  block(g, W * 0.9, 1.7, 0.12, red, 0, L / 2 - 1.3, c + 2.25, 0.2, 0.04);
  // body with roll-up compartments (chrome strips)
  block(g, W, L - 2.4, 2.1, red, 0, -1.2, c, 0.2, 0.08);
  for (let i = 0; i < 3; i++) {
    const y = -L / 2 + 1.1 + i * 1.75;
    for (const sx of [-1, 1]) block(g, 0.04, 1.5, 1.2, chrome(), sx * (W / 2 + 0.01), y, c + 0.55, 0.02, 0.01);
  }
  block(g, W + 0.04, L - 2.4, 0.1, paint(0xf5f5f5), 0, -1.2, c + 0.4, 0.04, 0.02);
  // ladder: two rails + rungs
  const railZ = c + 2.25;
  for (const sx of [-1, 1]) block(g, 0.08, L - 1.6, 0.12, chrome(), sx * 0.5, -0.9, railZ, 0.03, 0.02);
  const rung = cached("rung", () => new THREE.BoxGeometry(1.0, 0.06, 0.06));
  for (let y = -L / 2 + 0.6; y < L / 2 - 1.4; y += 0.45) g.add(mesh(rung, chrome(), 0, y, railZ + 0.06));
  block(g, W - 0.2, 0.2, 0.3, chrome(), 0, L / 2 - 0.05, c + 0.1, 0.05, 0.04);
  lightBar(g, c + 2.4, L / 2 - 1.3, 1.6, [0xff2030, 0xffb020]);
  wheels(g, W, [L / 2 - 1.3, -L / 2 + 1.6, -L / 2 + 2.9], 0.5, 0.34);
  lights(g, W, L, c + 0.8, { w: 0.4 });
  g.userData.dims = { L, W, H: 2.8 };
  return g;
}

function bus() {
  const L = 12;
  const W = 2.55;
  const g = new THREE.Group();
  shadow(g, W, L);
  const c = 0.3;
  const body = paint(0x2a9d8f);
  block(g, W, L, 1.0, body, 0, 0, c, 0.5, 0.12);
  block(g, W - 0.02, L - 0.1, 1.35, glass(), 0, 0, c + 0.98, 0.5, 0.06);
  block(g, W, L, 0.5, paint(0xf1f3f5), 0, 0, c + 2.3, 0.5, 0.14);
  block(g, W + 0.02, L - 0.4, 0.12, paint(0xffd166), 0, 0, c + 0.85, 0.4, 0.02);
  wheels(g, W, [L / 2 - 2.4, -L / 2 + 2.7], 0.5, 0.32);
  lights(g, W, L, c + 0.55, { w: 0.4 });
  g.userData.dims = { L, W, H: 3.1 };
  return g;
}

function truck() {
  const L = 8.0;
  const W = 2.45;
  const g = new THREE.Group();
  shadow(g, W, L);
  const c = 0.32;
  block(g, W, 2.2, 1.4, paint(0x2f6fb5), 0, L / 2 - 1.1, c, 0.4, 0.14);
  block(g, W * 0.94, 1.6, 0.85, glass(), 0, L / 2 - 1.2, c + 1.35, 0.3, 0.16);
  block(g, W * 0.9, 1.4, 0.1, paint(0x2f6fb5), 0, L / 2 - 1.3, c + 2.15, 0.2, 0.03);
  block(g, W, L - 2.5, 2.8, matte(0xe9ecef), 0, -1.25, c + 0.05, 0.12, 0.06);
  block(g, W + 0.02, L - 2.6, 0.12, paint(0xe76f51), 0, -1.25, c + 0.6, 0.04, 0.02);
  wheels(g, W, [L / 2 - 1.2, -L / 2 + 1.2, -L / 2 + 2.4], 0.5, 0.32);
  lights(g, W, L, c + 0.7, { w: 0.4 });
  g.userData.dims = { L, W, H: 3.1 };
  return g;
}

function motorcycle() {
  const g = new THREE.Group();
  shadow(g, 0.6, 2.0);
  const tg = cached("mtyre", () => new THREE.CylinderGeometry(0.31, 0.31, 0.12, 18).rotateZ(Math.PI / 2));
  for (const y of [0.72, -0.72]) g.add(mesh(tg, tyre(), 0, y, 0.31));
  block(g, 0.26, 1.3, 0.3, matte(0x24272c), 0, 0, 0.38, 0.1, 0.06);
  block(g, 0.4, 0.55, 0.26, paint(0xd62839), 0, 0.22, 0.62, 0.18, 0.1);
  block(g, 0.32, 0.6, 0.12, matte(0x111111), 0, -0.3, 0.72, 0.12, 0.05);
  block(g, 0.7, 0.05, 0.05, chrome(), 0, 0.62, 1.02, 0.02, 0.01);
  // rider
  block(g, 0.42, 0.32, 0.6, matte(0x2b2d42), 0, -0.2, 0.84, 0.14, 0.1);
  const helmet = cached("helmet", () => new THREE.SphereGeometry(0.15, 14, 10));
  g.add(mesh(helmet, paint(0xf8f9fa), 0, -0.12, 1.58));
  g.add(mesh(cached("mhl", () => new THREE.BoxGeometry(0.16, 0.05, 0.1)), lamp(0xfff4d6, 2.2), 0, 1.02, 0.86));
  g.userData.dims = { L: 2.1, W: 0.8, H: 1.7 };
  return g;
}

const BUILDERS = { sedan, suv, taxi, bus, truck, motorcycle, police, ambulance, fire: fireTruck };
export const MODEL_TYPES = Object.keys(BUILDERS);

const TEMPLATES = new Map();

/** A new instance of a vehicle model; flashing lamps get their own materials. */
export function createModel(type) {
  const key = BUILDERS[type] ? type : "sedan";
  if (!TEMPLATES.has(key)) TEMPLATES.set(key, BUILDERS[key]());
  const inst = TEMPLATES.get(key).clone(true);
  const flashers = [];
  inst.traverse((o) => {
    if (o.isMesh && o.userData.flash != null) {
      o.material = o.material.clone();
      flashers.push(o);
    }
  });
  inst.userData.flashers = flashers;
  inst.userData.dims = TEMPLATES.get(key).userData.dims;
  return inst;
}

/** Type of 3D model for an emergency service profile key. */
export function serviceModel(key) {
  return key === "fire" ? "fire" : key === "hospital" || key === "ambulance" ? "ambulance" : "police";
}
