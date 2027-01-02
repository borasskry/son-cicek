// Procedural props: lamps, signs, cables, dumpsters, cars, crates...
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat4 } from './batch.js';
import { neonSignTexture, SHUTTER_TILES } from '../gfx/textures.js';
import { SHOP_ROWS } from '../gfx/shoptex.js';
import * as kit from './propkit.js';

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  sph: new THREE.IcosahedronGeometry(0.5, 1),
  cone: new THREE.ConeGeometry(1, 1, 20, 1, true),
  plane: new THREE.PlaneGeometry(1, 1),
};
{ // a sign seen from both sides in one draw: two unit planes 0.115 m either side of z = 0
  const a = G.plane.clone().translate(0, 0, 0.115), b = G.plane.clone().rotateY(Math.PI).translate(0, 0, -0.115); G.sign2 = mergeGeometries([a, b]);
}
G.cone.translate(0, -0.5, 0); // apex at origin, pointing down

// shop atlas rows as ready-made unit planes (see gfx/shoptex.js)
const SHOP = Array.from({ length: SHOP_ROWS }, (_, r) => {
  const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (r + 1 - uv.getY(i)) / SHOP_ROWS);
  return g;
});
const SHUT = Array.from({ length: SHUTTER_TILES }, (_, k) => {
  const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (k % 2 + uv.getX(i)) / 2, 1 - ((k >> 1) + 1 - uv.getY(i)) / 2);
  return g;
});
// car: bevelled side profile (length along z), same footprint as its collision box
function profileGeo(pts, width, bevel) {
  const s = new THREE.Shape(); pts.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b))); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1 });
  g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(-Math.PI / 2); g.clearGroups(); return g;
}
G.carBody = profileGeo([[-2.05, 0.42], [-2.08, 0.82], [-1.95, 0.98], [-1.2, 1.04], [1.0, 1.04], [2.0, 0.9], [2.1, 0.7], [2.06, 0.42]], 1.86, 0.07);
G.carCabin = profileGeo([[-1.5, 1.0], [-1.05, 1.54], [0.35, 1.58], [1.05, 1.0]], 1.62, 0.06);
G.carRoof = profileGeo([[-1.02, 1.55], [-0.9, 1.64], [0.2, 1.66], [0.36, 1.57]], 1.56, 0.05);
G.tyre = new THREE.CylinderGeometry(0.5, 0.5, 1, 18);

const WHITE = new THREE.Color(1, 1, 1);
export function addBox(B, mat, x, y, z, sx, sy, sz, ry = 0, { uv = [2, 2], collide = false, color = null, walk = true, solid = true } = {}) {
  B.batch.add(G.box, mat, mat4(x, y + sy / 2, z, ry, sx, sy, sz), { uv, color });
  if (collide) {
    if (Math.abs(ry) < 0.01 || Math.abs(Math.abs(ry) - Math.PI) < 0.01) B.col.addCentered(x, y, z, sx, sy, sz, { walk, solid });
    else if (Math.abs(Math.abs(ry) - Math.PI / 2) < 0.01) B.col.addCentered(x, y, z, sz, sy, sx, { walk, solid });
    else { const r = Math.max(sx, sz) * 0.8; B.col.addCentered(x, y, z, r, sy, r, { walk, solid }); }
  }
}

// a modelled prop (propkit.js) into the batch: false when the kit is not there. B.gy = height of the ground it stands on
const OFF = 0x2e2b26; // a lamp that is off
export function put(B, name, x, y, z, ry = 0, { color = 0xb4b8c0, lit = OFF, s = 1, sx = s, sy = s, sz = s } = {}) {
  const k = kit.piece(name); if (!k) return false;
  const m = mat4(x, y, z, ry, sx, sy, sz);
  if (k.body) B.batch.addLod(k.body, k.lo || k.body, kit.propMaterial(), m, { color });
  if (k.glass) B.batch.add(k.glass, B.mats.glass, m);
  if (k.glow) B.batch.add(k.glow, B.mats.tail, m);
  if (k.eye) B.batch.add(k.eye, B.mats.bulb, m, { color: lit });
  return true;
}
const facing = (side) => (side > 0 ? -Math.PI / 2 : Math.PI / 2); // front (+Z) away from a wall on the +x (1) / -x (-1) side
const hash = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); }; // variety without touching B.rng

export function lampPost(B, x, z, side, color) {
  const m = B.mats;
  const h = 6.2, armLen = 1.8;
  const ax = x - side * armLen / 2, hx = x - side * armLen;
  if (!put(B, 'lamp', x, B.gy || 0, z, side > 0 ? Math.PI : 0, { color: 0x6c7480, lit: color })) {
    B.batch.add(G.cyl, m.darkMetal, mat4(x, h / 2, z, 0, 0.16, h, 0.16));
    B.batch.add(G.cyl, m.darkMetal, mat4(x, 0.3, z, 0, 0.32, 0.6, 0.32));
    B.batch.add(G.box, m.darkMetal, mat4(ax, h - 0.05, z, 0, armLen, 0.1, 0.1));
    B.batch.add(G.box, m.darkMetal, mat4(hx, h - 0.15, z, 0, 0.9, 0.18, 0.45));
    B.batch.add(G.box, m.bulb, mat4(hx, h - 0.27, z, 0, 0.7, 0.05, 0.3), { color });
  }
  B.col.addCentered(x, 0, z, 0.3, h, 0.3, { walk: false });
  // light cone
  B.cones.add(G.cone, m.cone, mat4(hx, h - 0.3, z, 0, 3.2, h - 0.3, 3.2), { color });
  const lem = B.pool.add(new THREE.Vector3(hx, h - 0.75, z), color, 28, 16, { flicker: B.rng.chance(0.15) ? 0.3 : 0, spot: 0.62, fog: 2.4 });
  if (lem.flicker && B.sparkers) B.sparkers.push({ pos: new THREE.Vector3(hx, h - 0.32, z), em: lem, every: 5, t: B.rng.range(1, 6), k: 1 });
  B.lamps.push(new THREE.Vector3(hx, h - 0.3, z));
}

// vertical sign hanging from facade (faces along street)
export function verticalSign(B, x, y, z, side, word, color) {
  const tex = neonSignTexture(word, color, { vertical: true });
  const h = Math.min(6, 1.2 * (1 / tex.userData.aspect) * 1.0);
  const w = 1.1;
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.4, 2.4, 2.4), toneMapped: true });
  const bx = x - side * 0.15;
  B.batch.add(G.box, B.mats.darkMetal, mat4(bx, y, z, 0, w + 0.12, h + 0.12, 0.22));
  const p = new THREE.Mesh(G.sign2, mat); p.scale.set(w, h, 1); p.position.set(bx, y + h / 2, z); B.group.add(p);
  // brackets
  B.batch.add(G.box, B.mats.darkMetal, mat4(x + side * 0.6, y + h * 0.85, z, 0, 1.2, 0.08, 0.08));
  B.batch.add(G.box, B.mats.darkMetal, mat4(x + side * 0.6, y + h * 0.15, z, 0, 1.2, 0.08, 0.08));
  const em = B.pool.add(new THREE.Vector3(bx - side * 0.8, y + h / 2, z), color, 18, 11, { flicker: B.rng.chance(0.2) ? 0.5 : 0 });
  B.signs.push({ mat, em, base: 2.4, flicker: em.flicker });
  if (em.flicker && B.sparkers) B.sparkers.push({ pos: new THREE.Vector3(bx, y, z), sign: true, every: 7, t: B.rng.range(2, 8), k: 0.7 });
  return h;
}

// horizontal sign on facade facing the street
export function wallSign(B, x, y, z, side, word, color, maxW = 6) {
  const tex = neonSignTexture(word, color, { vertical: false });
  const h = 1.0, w = Math.min(maxW, h * tex.userData.aspect);
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.2, 2.2, 2.2) });
  const p = new THREE.Mesh(G.plane, mat);
  p.scale.set(w, h, 1); p.position.set(x - side * 0.08, y, z); p.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  B.group.add(p);
  B.batch.add(G.box, B.mats.darkMetal, mat4(x - side * 0.03, y, z, 0, 0.08, h + 0.1, w + 0.1));
  const em = B.pool.add(new THREE.Vector3(x - side * 1.2, y, z), color, 12, 9, { flicker: B.rng.chance(0.15) ? 0.4 : 0 });
  B.signs.push({ mat, em, base: 2.2, flicker: em.flicker });
}

export function shopfront(B, x, z, side, w, lit, color) {
  const m = B.mats;
  const fx = x - side * 0.06;
  const geoRot = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  if (lit) {
    // variant from the position, not B.rng: keeps the seeded layouts unchanged; tint softened towards white
    const tint = new THREE.Color(color).lerp(WHITE, 0.45);
    B.batch.add(SHOP[Math.abs(Math.round(z * 7)) % 3], m.shopGlow, mat4(fx, 1.75, z, geoRot, w, 3.3, 1), { color: tint });
    // frame
    B.batch.add(G.box, m.darkMetal, mat4(fx, 3.45, z, 0, 0.15, 0.15, w + 0.2));
    for (const e of [-1, 1]) B.batch.add(G.box, m.darkMetal, mat4(fx, 1.75, z + e * w / 2, 0, 0.16, 3.4, 0.14));
    B.pool.add(new THREE.Vector3(x - side * 1.5, 1.8, z), color, 8, 7);
  } else {
    B.batch.add(SHUT[[0, 3, 1, 0, 3, 2, 3][Math.abs(Math.round(z * 7)) % 7]], m.shutter, mat4(fx, 1.75, z, geoRot, w, 3.3, 1), { uv: null });
    for (const e of [-1, 1]) B.batch.add(G.box, m.darkMetal, mat4(fx, 1.75, z + e * w / 2, 0, 0.16, 3.4, 0.14));
    B.batch.add(G.box, m.darkMetal, mat4(fx - side * 0.08, 3.5, z, 0, 0.34, 0.34, w + 0.2)); // roller box
  }
  // awning
  if (B.rng.chance(0.5)) {
    const ac = B.rng.pick([0xa83440, 0x35689c, 0x4a8a50, 0xb08a3c]);
    if (!put(B, 'awning', x, 4.05, z, facing(side), { color: ac, sx: w / 3 })) B.batch.add(G.box, m.fabric, mat4(x - side * 0.9, 3.75, z, 0, 1.8, 0.06, w, 0, side * 0.35), { color: ac });
  }
}

export function cable(B, a, b, sag, thick = 0.025) {
  const mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const g = new THREE.TubeGeometry(curve, 16, thick, 4, false);
  B.batch.add(g, B.mats.cable, null);
  g.dispose();
  return curve;
}

export function dumpster(B, x, z, ry) {
  const c = B.rng.pick([0x4a9a62, 0x5a7ab8, 0xb8603c]);
  if (put(B, 'dumpster', x, B.gy || 0, z, ry, { color: c })) { const q = Math.abs(Math.sin(ry)) > 0.7; B.col.addCentered(x, 0, z, q ? 1.1 : 2, 1.35, q ? 2 : 1.1); return; }
  addBox(B, B.mats.paintMetal, x, 0, z, 2.0, 1.3, 1.1, ry, { collide: true, color: c, uv: [1.5, 1.5] });
  addBox(B, B.mats.paintMetal, x, 1.3, z, 2.05, 0.1, 1.15, ry, { color: c });
}
export function crate(B, x, y, z, s = 1, ry = 0) {
  if (put(B, 'crate', x, y, z, ry, { s })) { const r = Math.abs(ry) < 0.01 ? s : s * 1.1; B.col.addCentered(x, y, z, r, s, r); return; }
  addBox(B, B.mats.crate, x, y, z, s, s, s, ry, { collide: true, uv: [s, s] });
}
export function barrel(B, x, z, color = 0xc05a34) {
  if (!put(B, 'barrel', x, B.gy || 0, z, hash(x, z) * 6, { color })) B.batch.add(G.cyl, B.mats.paintMetal, mat4(x, 0.5, z, 0, 0.62, 1.0, 0.62), { color });
  B.col.addCentered(x, 0, z, 0.6, 1.0, 0.6);
}
export function trashBags(B, x, z) {
  for (let i = 0; i < B.rng.int(2, 5); i++) {
    const s = B.rng.range(0.45, 0.75);
    const bx = x + B.rng.range(-0.6, 0.6), bz = z + B.rng.range(-0.6, 0.6), a = B.rng.range(0, 6);
    if (!put(B, i % 2 ? 'bag2' : 'bag1', bx, B.gy || 0, bz, a, { s: s * 1.15, color: [0x2a2c32, 0x2a2c32, 0x34505a, 0x5a5248][Math.floor(a * 7) % 4] })) B.batch.add(G.sph, B.mats.plastic, mat4(bx, s * 0.35, bz, a, s, s * 0.75, s));
  }
}
export function cone(B, x, z) {
  if (!put(B, 'cone', x, B.gy || 0, z, hash(x, z) * 6, { color: 0xff5a10 })) B.batch.add(new THREE.ConeGeometry(0.2, 0.6, 8), B.mats.plastic, mat4(x, 0.3, z), { color: 0xff5a10 });
}
export function barrier(B, x, z, ry = 0) {
  if (put(B, 'barrier', x, B.gy || 0, z, ry)) { const q = Math.abs(ry) < 0.01; B.col.addCentered(x, 0, z, q ? 2.2 : 1.76, 0.9, q ? 0.5 : 1.76); return; } // same box as below
  addBox(B, B.mats.concrete, x, 0, z, 2.2, 0.9, 0.5, ry, { collide: true, uv: [2, 2] });
  addBox(B, B.mats.concrete, x, 0, z, 2.2, 0.25, 0.8, ry, {});
}
export function car(B, x, z, ry = 0) {
  const c = B.rng.pick([0xb04048, 0x4a78a8, 0x8a8c92, 0xd0c8a8, 0x3c8a94]), van = hash(x, z) < 0.28;
  if (put(B, van ? 'van' : 'car', x, B.gy || 0, z, ry, { color: c, lit: 0x4a463c })) {
    const q = Math.abs(Math.sin(ry)) > 0.7; B.col.addCentered(x, 0, z, q ? 4.3 : 1.9, 1.15, q ? 1.9 : 4.3);
    if (van) B.col.addCentered(x, 0, z, q ? 3.9 : 1.8, 2.1, q ? 1.8 : 3.9); else B.col.addCentered(x, 0, z, q ? 2.2 : 1.7, 1.65, q ? 1.7 : 2.2);
    return;
  }
  const q = new THREE.Matrix4().makeRotationY(ry);
  const P = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(q).add(new THREE.Vector3(x, 0, z));
  const at = mat4(x, 0, z, ry), part = (lx, y, lz, sx, sy, sz, mat, color) => { const p = P(lx, 0, lz); B.batch.add(G.box, mat, mat4(p.x, y, p.z, ry, sx, sy, sz), { color }); };
  B.batch.add(G.carBody, B.mats.carPaint, at, { color: c });
  B.batch.add(G.carCabin, B.mats.glass, at);
  B.batch.add(G.carRoof, B.mats.carPaint, at, { color: c });
  for (const s of [-1, 1]) part(s * 0.8, 1.3, 0.35 - 0.6, 0.05, 0.6, 0.09, B.mats.carPaint, c); // door pillars
  for (const [lx, lz] of [[-0.86, 1.3], [0.86, 1.3], [-0.86, -1.3], [0.86, -1.3]]) {
    const w = P(lx, 0, lz);
    B.batch.add(G.tyre, B.mats.rubber, mat4(w.x, 0.36, w.z, ry, 0.72, 0.26, 0.72, 0, Math.PI / 2));
    const o = P(lx + Math.sign(lx) * 0.08, 0, lz);
    B.batch.add(G.tyre, B.mats.darkMetal, mat4(o.x, 0.36, o.z, ry, 0.42, 0.14, 0.42, 0, Math.PI / 2)); // hub
  }
  for (const e of [-1, 1]) { part(0, 0.5, e * 2.12, 1.8, 0.16, 0.14, B.mats.darkMetal); } // bumpers
  for (const s of [-1, 1]) { part(s * 0.68, 0.8, -2.15, 0.34, 0.12, 0.05, B.mats.tail); part(s * 0.68, 0.76, 2.15, 0.32, 0.14, 0.05, B.mats.paintMetal, 0xf4f0e0); part(s * 0.99, 1.08, 0.75, 0.16, 0.12, 0.08, B.mats.carPaint, c); }
  const r = Math.abs(Math.sin(ry)) > 0.7;
  B.col.addCentered(x, 0, z, r ? 4.3 : 1.9, 1.15, r ? 1.9 : 4.3);
  B.col.addCentered(x, 0, z, r ? 2.2 : 1.7, 1.7, r ? 1.7 : 2.2);
}
export function vending(B, x, z, side, color) {
  const ry = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  if (put(B, 'vending', x, B.gy || 0, z, ry, { color: [0xa03038, 0x2f6a94, 0x3d7a58][Math.floor(hash(x, z) * 3)] })) B.col.addCentered(x, 0, z, 0.9, 1.9, 1.1);
  else addBox(B, B.mats.paintMetal, x, 0, z, 0.9, 1.9, 1.1, 0, { collide: true, color: 0x7a3038 });
  B.batch.add(SHOP[3], B.mats.shopGlow, mat4(x - side * 0.46, 1.1 + (B.gy || 0), z, ry, 0.98, 1.5, 1), { color: new THREE.Color(color).lerp(WHITE, 0.6) });
  B.pool.add(new THREE.Vector3(x - side * 1.0, 1.2, z), color, 5, 5);
}
export function acUnit(B, x, y, z, side) {
  if (!put(B, 'ac', x, y, z, facing(side), { color: 0xa8adb4 })) addBox(B, B.mats.paintMetal, x - side * 0.4, y, z, 0.8, 0.6, 1.0, 0, { color: 0x6a6e74 });
}
export function steamVent(B, x, z) {
  addBox(B, B.mats.darkMetal, x, 0, z, 1.2, 0.08, 1.2, 0);
  B.steam.push(new THREE.Vector3(x, 0.1, z));
}
export function container(B, x, y, z, ry = 0, color = 0x7a2a1a) {
  if (put(B, 'container', x, y, z, ry, { color: new THREE.Color(color).lerp(WHITE, 0.12) })) { const q = Math.abs(Math.sin(ry)) > 0.7; B.col.addCentered(x, y, z, q ? 6 : 2.5, 2.6, q ? 2.5 : 6); return; }
  addBox(B, B.mats.container, x, y, z, 2.5, 2.6, 6, ry, { collide: true, color, uv: [0.6, 2.6] });
  addBox(B, B.mats.darkMetal, x, y + 2.6, z, 2.55, 0.06, 6.05, ry, {});
}
export function boat(B, x, z, ry = 0) {
  const c = B.rng.pick([0x5a2a1a, 0x1a3a4a, 0x3a3a2a]);
  if (put(B, 'boat', x, -0.5, z, ry, { color: new THREE.Color(c).lerp(WHITE, 0.15) })) { B.batch.add(G.box, B.mats.trim, mat4(x, 0.05, z - 0.2, ry, 0.12, 0.16, 0.12), { color: B.rng.pick(B.theme.neon) }); return; }
  addBox(B, B.mats.paintMetal, x, -0.75, z, 1.4, 0.45, 3.6, ry, { color: c });
  addBox(B, B.mats.darkMetal, x, -0.3, z - 0.6, 1.0, 0.5, 1.0, ry, {});
  B.batch.add(G.box, B.mats.trim, mat4(x, 0.22, z - 0.6, ry, 0.3, 0.06, 0.3), { color: B.rng.pick(B.theme.neon) });
}

// pavement furniture with its back to the wall on the +x side: crates, a switch cabinet, a bench or a hydrant
export function kerbside(B, x, z, stacked) {
  const t = kit.has() ? hash(z, x) : 0, y = B.gy || 0;
  if (t < 0.4) { crate(B, x, 0.15, z, 1.0); if (stacked) crate(B, x, 1.15, z + 0.1, 0.8, 0.3); return; }
  if (t < 0.65) { put(B, 'cabinet', x, y, z, facing(1), { color: [0x7f9180, 0x8a8f98, 0xa39a7c][Math.floor(t * 100) % 3] }); B.col.addCentered(x, 0, z, 0.5, 1.4, 1.0); }
  else if (t < 0.87) { put(B, 'bench', x, y, z, facing(1)); B.col.addCentered(x - 0.02, 0, z, 0.45, 0.6, 1.9); B.col.addCentered(x + 0.25, 0, z, 0.1, 1.05, 1.9); }
  else { put(B, 'hydrant', x, y, z, facing(1), { color: 0xb23a30 }); B.col.addCentered(x, 0, z, 0.36, 0.95, 0.36); }
}

// Relief of one building front (wall at x = 0, street on -x, from z0 to z1): sills and hoods on the windows that the
// facade texture shows (8 x 16 m tile in world space, see facadeTextures), corner piers, a moulded string course over
// the shops and a cornice. Without it the walls are wallpaper.
const WINDOWS = [[3, 0.18, 0.64, 1.12, 2.0], [4, 0.18, 0.64, 1.12, 2.0], null, [2, 0.18, 0.64, 1.12, 2.0]]; // columns per tile, start, width (of a column), bottom, height (m)
const STONE = [0xa9afbc, 0xb07c68, 0x7e8ba0, 0xb4ae98].map((c) => new THREE.Color(c).multiplyScalar(0.95));
const MOULD = (() => { // cornice profile, 1 m long, 0.5 m out of the wall, 0.7 m high
  const s = new THREE.Shape(); [[0, 0], [0.1, 0], [0.12, 0.12], [0.22, 0.2], [0.26, 0.36], [0.44, 0.46], [0.5, 0.5], [0.5, 0.64], [0.42, 0.7], [0, 0.7]].forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b))); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, steps: 1 }); g.translate(0, 0, -0.5); g.rotateY(Math.PI); g.clearGroups(); return g;
})();
export function relief(f, z1, z0, h, v) {
  const M = f.mats, w = z1 - z0, cz = (z0 + z1) / 2, color = STONE[v], add = (x, y, z, sx, sy, sz, c = color, far = null) => f.batch.addLod(G.box, far, M.stone, mat4(x, y, z, 0, sx, sy, sz), { uv: [2, 2], color: c });
  const light = new THREE.Color(color).multiplyScalar(1.3);
  f.batch.addLod(MOULD, MOULD, M.stone, mat4(0, h - 0.45, cz, 0, 1.1, 1.1, w + 0.3), { uv: [2, 2], color: light }); // roof cornice
  if (h > 9) f.batch.addLod(MOULD, MOULD, M.stone, mat4(0, 3.95 + 0.2, cz, 0, 0.5, 0.45, w), { uv: [2, 2], color: light }); // over the shops
  for (const e of [z0 + 0.22, z1 - 0.22]) add(-0.07, h / 2, e, 0.16, h, 0.42, color, G.box);
  const q = WINDOWS[v], along = Math.abs(f.Z(0, 1) - f.Z(0, 0)) > 0.5, o = along ? f.Z(0, 0) : f.X(0, 0), dir = (along ? f.Z(0, 1) : f.X(0, 1)) - o;
  const a = Math.min(o + dir * z0, o + dir * z1), b = a + w, top = Math.min(h - 1.2, 28);
  if (!q) { for (let y = 4; y + 3 < top; y += 4) { add(-0.1, y + 1.2, cz, 0.22, 0.1, w - 0.9, light); add(-0.08, y + 2.9, cz, 0.18, 0.12, w - 0.9); } return; }
  const cw = 8 / q[0], ww = cw * q[2];
  for (let c = Math.ceil((a + 0.5) / cw - q[1]); ; c++) {
    const s = (c + q[1]) * cw; if (s + ww > b - 0.5) break;
    const z = (s + ww / 2 - o) * dir;
    for (let y = 4; y + 3.3 < top; y += 4) {
      add(-0.11, y + q[3] - 0.1, z, 0.24, 0.1, ww + 0.36, light); add(-0.08, y + q[3] + q[4] + 0.13, z, 0.18, 0.16, ww + 0.3, light);
      for (const e of [-1, 1]) add(-0.05, y + q[3] + q[4] / 2, z + e * (ww / 2 + 0.07), 0.12, q[4] + 0.1, 0.12);
    }
  }
}
// iron on the front: a fire escape over all floors, or balconies on some of them (bw = free width)
export function fireEscape(B, z, h, bw) { for (let y = 4; y < Math.min(h - 4, 24); y += 4) if (!put(B, 'escape', 0, y + 0.06, z, facing(1), { sx: bw / 3.4 })) return false; return kit.has(); }
export function balconies(B, z, h, bw, skip = 0.3) {
  if (!kit.has()) return false;
  for (let y = 8; y < Math.min(h - 3, 28); y += 4) if (hash(y, z) > skip) put(B, 'balcony', 0, y, z, facing(1), { sx: bw / 3.25, color: [0x8a6a52, 0x5f86a8, 0x9aa07a, 0xa85f6a][Math.floor(hash(z, y) * 4)] });
  return true;
}
// what stands on a flat roof near the street edge, seen against the sky
export function roofTop(B, x0, x1, z0, z1, h) {
  if (!kit.has() || x1 - x0 < 5 || z1 - z0 < 5) return;
  const t = hash(z0 + h, x0 + z1), z = (z0 + z1) / 2 + (hash(z1, h) - 0.5) * (z1 - z0 - 4), x = x0 + 2.4;
  if (t < 0.34 && h < 40) put(B, 'tank', x, h + 0.5, z, t * 9, { s: 1.15, color: 0x8d9298 }); else if (t < 0.62) put(B, 'hvac', x, h + 0.5, z, 0, { s: 1.3, color: 0x9aa0a6 });
  if (t > 0.45) put(B, 'dish', x0 + 1, h + 0.5, z0 + 1.2, t * 20, { s: 1.3, color: 0xc4c8ce });
}
export function serviceDoor(B, z, color) { return put(B, 'door', 0, B.gy || 0, z, facing(1), { color, lit: 0xffc98a }); }
export { G as PROP_GEO };
