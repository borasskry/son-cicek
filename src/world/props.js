// Procedural props: lamps, signs, cables, dumpsters, cars, crates...
import * as THREE from 'three';
import { mat4 } from './batch.js';
import { neonSignTexture, SHUTTER_TILES } from '../gfx/textures.js';
import { SHOP_ROWS } from '../gfx/shoptex.js';

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  sph: new THREE.IcosahedronGeometry(0.5, 1),
  cone: new THREE.ConeGeometry(1, 1, 20, 1, true),
  plane: new THREE.PlaneGeometry(1, 1),
};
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

export function lampPost(B, x, z, side, color) {
  const m = B.mats;
  const h = 6.2, armLen = 1.8;
  B.batch.add(G.cyl, m.darkMetal, mat4(x, h / 2, z, 0, 0.16, h, 0.16));
  B.batch.add(G.cyl, m.darkMetal, mat4(x, 0.3, z, 0, 0.32, 0.6, 0.32));
  const ax = x - side * armLen / 2;
  B.batch.add(G.box, m.darkMetal, mat4(ax, h - 0.05, z, 0, armLen, 0.1, 0.1));
  const hx = x - side * armLen;
  B.batch.add(G.box, m.darkMetal, mat4(hx, h - 0.15, z, 0, 0.9, 0.18, 0.45));
  B.batch.add(G.box, m.bulb, mat4(hx, h - 0.27, z, 0, 0.7, 0.05, 0.3), { color });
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
  for (const s of [1, -1]) {
    const p = new THREE.Mesh(G.plane, mat);
    p.scale.set(w, h, 1); p.position.set(bx, y + h / 2, z + s * 0.115); p.rotation.y = s > 0 ? 0 : Math.PI;
    B.group.add(p);
  }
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
    B.batch.add(G.box, m.fabric, mat4(x - side * 0.9, 3.75, z, 0, 1.8, 0.06, w, 0, side * 0.35), { color: ac });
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
  addBox(B, B.mats.paintMetal, x, 0, z, 2.0, 1.3, 1.1, ry, { collide: true, color: c, uv: [1.5, 1.5] });
  addBox(B, B.mats.paintMetal, x, 1.3, z, 2.05, 0.1, 1.15, ry, { color: c });
}
export function crate(B, x, y, z, s = 1, ry = 0) { addBox(B, B.mats.crate, x, y, z, s, s, s, ry, { collide: true, uv: [s, s] }); }
export function barrel(B, x, z, color = 0xc05a34) {
  B.batch.add(G.cyl, B.mats.paintMetal, mat4(x, 0.5, z, 0, 0.62, 1.0, 0.62), { color });
  B.col.addCentered(x, 0, z, 0.6, 1.0, 0.6);
}
export function trashBags(B, x, z) {
  for (let i = 0; i < B.rng.int(2, 5); i++) {
    const s = B.rng.range(0.45, 0.75);
    B.batch.add(G.sph, B.mats.plastic, mat4(x + B.rng.range(-0.6, 0.6), s * 0.35, z + B.rng.range(-0.6, 0.6), B.rng.range(0, 6), s, s * 0.75, s));
  }
}
export function cone(B, x, z) {
  B.batch.add(new THREE.ConeGeometry(0.2, 0.6, 8), B.mats.plastic, mat4(x, 0.3, z), { color: 0xff5a10 });
}
export function barrier(B, x, z, ry = 0) {
  addBox(B, B.mats.concrete, x, 0, z, 2.2, 0.9, 0.5, ry, { collide: true, uv: [2, 2] });
  addBox(B, B.mats.concrete, x, 0, z, 2.2, 0.25, 0.8, ry, {});
}
export function car(B, x, z, ry = 0) {
  const c = B.rng.pick([0xb04048, 0x4a78a8, 0x8a8c92, 0xd0c8a8, 0x3c8a94]);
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
  addBox(B, B.mats.paintMetal, x, 0, z, 0.9, 1.9, 1.1, 0, { collide: true, color: 0x7a3038 });
  B.batch.add(SHOP[3], B.mats.shopGlow, mat4(x - side * 0.46, 1.1, z, ry, 0.98, 1.5, 1), { color: new THREE.Color(color).lerp(WHITE, 0.6) });
  B.pool.add(new THREE.Vector3(x - side * 1.0, 1.2, z), color, 5, 5);
}
export function acUnit(B, x, y, z, side) {
  addBox(B, B.mats.paintMetal, x - side * 0.4, y, z, 0.8, 0.6, 1.0, 0, { color: 0x6a6e74 });
}
export function steamVent(B, x, z) {
  addBox(B, B.mats.darkMetal, x, 0, z, 1.2, 0.08, 1.2, 0);
  B.steam.push(new THREE.Vector3(x, 0.1, z));
}
export function container(B, x, y, z, ry = 0, color = 0x7a2a1a) {
  addBox(B, B.mats.container, x, y, z, 2.5, 2.6, 6, ry, { collide: true, color, uv: [0.6, 2.6] });
  addBox(B, B.mats.darkMetal, x, y + 2.6, z, 2.55, 0.06, 6.05, ry, {});
}
export function boat(B, x, z, ry = 0) {
  addBox(B, B.mats.paintMetal, x, -0.75, z, 1.4, 0.45, 3.6, ry, { color: B.rng.pick([0x5a2a1a, 0x1a3a4a, 0x3a3a2a]) });
  addBox(B, B.mats.darkMetal, x, -0.3, z - 0.6, 1.0, 0.5, 1.0, ry, {});
  B.batch.add(G.box, B.mats.trim, mat4(x, 0.22, z - 0.6, ry, 0.3, 0.06, 0.3), { color: B.rng.pick(B.theme.neon) });
}
export { G as PROP_GEO };
