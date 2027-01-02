// Open-world city: one connected map, walkable in every direction.
//
// Plan (north = -Z). Streets run both ways at x,z = ±36 and ±108 (12 m road + 3 m sidewalks); between them
// sit 3 × 3 blocks of 54 m. The middle block is the open Merkez Meydanı with the Heart Tree. Every other
// block is a ring of buildings around a courtyard with gates, so blocks can be crossed as well as walked
// around. The four corner blocks are the landmarks that hold a Kök Çiçeği:
//   SW Neon Çarşı (covered bazaar)   NW Kanal Mahallesi (canals on all four sides, cistern inside)
//   NE Pas Fabrikası (container yard) SE Gökdelen Çatıları (stairs up to stepped rooftops)
//
// East of x = 108 the city goes on for one more column (street at x = 180): the sealed power station (see
// world/plant.js), the old fun fair and the greenhouse (world/garden.js). The map is a rectangle, so use
// WEST / EAST for x and ±EDGE for z.
//
// Geometry is batched per chunk (a block with its pavements, or a stretch of the city rim); cullChunks()
// hides the chunks the fog already swallows.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG } from '../core/math.js';
import { Batcher, mat4, worldUV } from './batch.js';
import { THEMES } from './themes.js';
import * as P from './props.js';
import { HeartTree } from './tree.js';
import { neonSignTexture, crackDecalTexture } from '../gfx/textures.js';
import { buildPlant } from './plant.js';
import { buildFair, buildGreenhouse } from './garden.js';

export const PITCH = 72, INNER = 36, OUTER = 108, HALF = 27, ROAD = 6, WALK = 9, EDGE = OUTER + WALK;
export const WEST = -EDGE, FAR = OUTER + PITCH, EAST = FAR + WALK; // last street and eastern limit
const CW = 2.3; // half width of a canal channel
const G = P.PROP_GEO;

// ---------------------------------------------------------------- districts
export const DISTRICTS = {
  market: { id: 1, key: 'market', title: 'Neon Çarşı', short: 'ÇARŞI', theme: 'market', sx: -1, sz: 1, color: '#ff6ac2' },
  canal: { id: 2, key: 'canal', title: 'Kanal Mahallesi', short: 'KANAL', theme: 'canal', sx: -1, sz: -1, color: '#2bffc6' },
  factory: { id: 3, key: 'factory', title: 'Pas Fabrikası', short: 'FABRİKA', theme: 'factory', sx: 1, sz: -1, color: '#ff9a40' },
  roofs: { id: 4, key: 'roofs', title: 'Gökdelen Çatıları', short: 'KULELER', theme: 'roofs', sx: 1, sz: 1, color: '#b98aff' },
  garden: { id: 6, key: 'garden', title: 'Sera Mahallesi', short: 'SERA', theme: 'garden', sx: 2, sz: 1, color: '#8dff6a' },
  plaza: { id: 5, key: 'plaza', title: 'Merkez Meydanı', short: 'KALP AĞACI', theme: 'plaza', sx: 0, sz: 0, color: '#ffd27a' },
};
const OUT = [[2, -1], [2, 0], [2, 1]]; // blocks of the eastern column
const QUAD = [DISTRICTS.market, DISTRICTS.canal, DISTRICTS.factory, DISTRICTS.roofs];
export function districtAt(x, z) {
  if (Math.abs(x) < 31 && Math.abs(z) < 31) return DISTRICTS.plaza;
  if (x > 112) return z < -36 ? DISTRICTS.factory : DISTRICTS.garden;
  return x < 0 ? (z > 0 ? DISTRICTS.market : DISTRICTS.canal) : z > 0 ? DISTRICTS.roofs : DISTRICTS.factory;
}
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// how much of each district's air (fog, sky, ambient light) is felt at a point; sums to 1
export function districtWeights(x, z, out = {}) {
  const p = 1 - smooth(30, 48, Math.max(Math.abs(x), Math.abs(z)));
  const e = smooth(-16, 16, x), s = smooth(-16, 16, z), g = smooth(96, 122, x) * smooth(-50, -24, z), r = (1 - p) * (1 - g);
  out.market = (1 - e) * s * r; out.canal = (1 - e) * (1 - s) * r; out.factory = e * (1 - s) * r; out.roofs = e * s * r; out.plaza = p * (1 - g); out.garden = g;
  return out;
}

// ---------------------------------------------------------------- local frames
// Props and facades are written for one orientation: wall on the +x side of x = 0, street on -x, running
// along z. A frame places that local space in the world turned by a quarter-turn multiple.
function frame(B, ox, oz, th) {
  const m = new THREE.Matrix4().makeRotationY(th).setPosition(ox, 0, oz);
  const c = Math.round(Math.cos(th)), s = Math.round(Math.sin(th));
  const X = (x, z) => x * c + z * s + ox, Z = (x, z) => -x * s + z * c + oz; // to the parent space
  const wx = B.X ? (x, z) => B.X(X(x, z), Z(x, z)) : X, wz = B.Z ? (x, z) => B.Z(X(x, z), Z(x, z)) : Z; // to the world
  const pt = (v) => new THREE.Vector3(X(v.x, v.z), v.y, Z(v.x, v.z));
  const group = new THREE.Group(); group.position.set(ox, 0, oz); group.rotation.y = th; B.group.add(group);
  const wrap = (b) => ({ add: (g, mat, mm, o) => b.add(g, mat, mm ? m.clone().multiply(mm) : m, o) });
  const col = {
    add(x0, y0, z0, x1, y1, z1, o) {
      const ax = X(x0, z0), bx = X(x1, z1), az = Z(x0, z0), bz = Z(x1, z1);
      return B.col.add(Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), o);
    },
    addCentered(x, y, z, sx, sy, sz, o) { return this.add(x - sx / 2, y, z - sz / 2, x + sx / 2, y + sy, z + sz / 2, o); },
  };
  return {
    ...B, group, X: wx, Z: wz, lx: X, lz: Z, col, batch: wrap(B.batch), cones: wrap(B.cones),
    pool: { add: (p, ...a) => B.pool.add(pt(p), ...a) },
    lamps: { push: (p) => B.lamps.push(pt(p)) }, steam: { push: (p) => B.steam.push(pt(p)) },
    sparkers: { push: (o) => B.sparkers.push({ ...o, pos: pt(o.pos) }) },
  };
}
// block faces: the wall looks at the street on that side
const FACE = { W: [-1, 0, 0], E: [1, 0, Math.PI], N: [0, -1, -Math.PI / 2], S: [0, 1, Math.PI / 2] };

// ---------------------------------------------------------------- facades
const LOOK = {
  market: { h: [14, 30], v: [0, 1, 3], lit: 0.6 }, canal: { h: [11, 22], v: [1, 3, 0], lit: 0.45 },
  garden: { h: [9, 20], v: [1, 3, 2], lit: 0.5 },
  factory: { h: [9, 17], v: [2, 2, 1], lit: 0.3 }, roofs: { h: [28, 58], v: [0, 2, 3], lit: 0.5 }, plaza: { h: [20, 40], v: [0, 1, 2, 3], lit: 0.5 },
};
const pickIn = (rng, r) => rng.range(r[0], r[1]);

// dress one building front: shop, signs, balconies or fire escape, cornices, gutter
function dress(f, z1, z0, h, th, look, v = 0) {
  const rng = f.rng, M = f.mats, w = z1 - z0, cz = (z0 + z1) / 2, T = { ...f, theme: th };
  P.relief(f, z1, z0, h, v);
  if (w > 10.4) P.serviceDoor({ ...f, gy: 0.15 }, cz + (v % 2 ? -1 : 1) * (w / 2 - 1.15), [0x4a6a78, 0x6b4f48, 0x55705c, 0x707680][v]);
  if (w > 3.4) P.shopfront(T, 0, cz, 1, Math.min(w - 1.6, 6.5), rng.chance(look.lit), rng.pick(th.shop || th.neon));
  if (w > 5 && rng.chance(0.72 * th.signDensity)) P.wallSign(T, -0.3, 4.6, cz, 1, rng.pick(th.words), rng.pick(th.neon), w - 2);
  if (rng.chance(th.signDensity * 0.8)) P.verticalSign(T, -0.75, rng.range(4.2, Math.min(8.5, h - 5)), cz + rng.range(-w / 4, w / 4), 1, rng.pick(th.vwords), rng.pick(th.neon));
  if (rng.chance(0.35)) f.batch.add(G.box, M.trim, mat4(-0.05, h / 2 + 2, z1 - 0.12, 0, 0.08, h - 4, 0.08), { color: rng.pick(th.neon) });
  for (let k = 0; k < 2; k++) if (rng.chance(0.5)) P.acUnit(f, 0, rng.range(5, h - 3), cz + rng.range(-w / 3, w / 3), 1);
  for (let y = 8; y < h - 1; y += 4) f.batch.add(G.box, M.darkMetal, mat4(-0.1, y, cz, 0, 0.2, 0.12, w - 0.3));
  if (rng.chance(0.5)) f.batch.add(G.cyl, M.darkMetal, mat4(-0.16, h / 2, z1 - 0.5, 0, 0.16, h, 0.16));
  const t = rng.next(), bw = Math.min(3.4, w - 2);
  if (bw > 1.5 && t < 0.3 && P.balconies(f, cz, h, bw)) return;
  if (bw > 1.5 && t >= 0.3 && t < 0.55 && P.fireEscape(f, cz, h, bw)) return;
  if (bw > 1.5 && t < 0.3) for (let y = 8; y < Math.min(h - 3, 24); y += 4) {
    f.batch.add(G.box, M.darkMetal, mat4(-0.55, y + 0.05, cz, 0, 1.1, 0.1, bw));
    f.batch.add(G.box, M.darkMetal, mat4(-1.08, y + 0.55, cz, 0, 0.04, 0.9, bw));
  } else if (bw > 1.5 && t < 0.55) for (let y = 5; y < Math.min(h - 3, 24); y += 4) {
    P.addBox(f, M.darkMetal, -0.6, y, cz, 1.2, 0.08, bw); P.addBox(f, M.darkMetal, -1.15, y, cz, 0.05, 1.0, bw);
  }
}
function building(f, x0, x1, z0, z1, h, v, y0 = 0) {
  P.addBox(f, f.mats.facades[v], (x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, h - y0, z1 - z0, 0, { uv: [8, 16], collide: true });
  P.addBox(f, f.mats.darkMetal, (x0 + x1) / 2, h, (z0 + z1) / 2, x1 - x0 + 0.3, 0.5, z1 - z0 + 0.3, 0, { uv: [2, 2] });
  P.roofTop(f, x0, x1, z0, z1, h);
}
const themeOf = (f, x, z) => { const d = districtAt(f.X(x, z), f.Z(x, z)); return [THEMES[d.theme], LOOK[d.key]]; };

// a row of buildings along local z from a to b (a < b), `depth` deep, optionally pierced by a gate
const GATE = 6, GATE_H = 5;
const POCKET = 3.2;
function row(f, a, b, depth, { gate = null, back = true, pocket = null } = {}) {
  const rng = f.rng, M = f.mats;
  const gaps = []; if (gate !== null) gaps.push([gate - GATE / 2, gate + GATE / 2]); if (pocket !== null) gaps.push([pocket - POCKET / 2, pocket + POCKET / 2]);
  const parts = []; let p = a;
  for (const [g0, g1] of gaps.sort((m, n) => m[0] - n[0])) { if (g0 - p > 0.5) parts.push([p, g0]); p = g1; }
  if (b - p > 0.05) parts.push([p, b]);
  if (pocket !== null) { const [, look] = themeOf(f, -2, pocket); building(f, 8, depth, pocket - POCKET / 2, pocket + POCKET / 2, pickIn(rng, look.h), rng.pick(look.v)); }
  for (const [p0, p1] of parts) {
    let z = p1;
    while (z > p0 + 0.01) {
      let w = Math.min(rng.range(8, 14), z - p0); if (z - w - p0 < 5) w = z - p0;
      const [th, look] = themeOf(f, -2, z - w / 2), h = pickIn(rng, look.h);
      const v = rng.pick(look.v);
      building(f, 0, depth, z - w, z, h, v);
      dress(f, z, z - w, h, th, look, v);
      // courtyard side: shutters, a lit window here and there
      if (back && w > 4) P.shopfront({ ...f, theme: th }, depth, z - w / 2, -1, Math.min(w - 2, 5), rng.chance(0.3), rng.pick(th.shop));
      z -= w;
    }
  }
  if (gate !== null) {
    const [th, look] = themeOf(f, -2, gate), h = pickIn(rng, look.h), c = rng.pick(th.neon);
    building(f, 0, depth, gate - GATE / 2, gate + GATE / 2, h, rng.pick(look.v), GATE_H);
    // lit arch: reads from the street as a way through
    for (const x of [-0.06, depth + 0.06]) {
      f.batch.add(G.box, M.trim, mat4(x, GATE_H - 0.1, gate, 0, 0.1, 0.1, GATE - 0.2), { color: c });
      for (const s of [-1, 1]) f.batch.add(G.box, M.trim, mat4(x, GATE_H / 2, gate + s * (GATE / 2 - 0.08), 0, 0.1, GATE_H, 0.1), { color: c });
    }
    f.pool.add(new THREE.Vector3(depth / 2, 3.6, gate), c, 14, 11);
  }
}

// pavement furniture for one block front (street side)
function pavement(f, a, b, level, { lamps = true, cables = false, gate = null, road = true } = {}) {
  const rng = f.rng, mid = (a + b) / 2, road0 = f; f = { ...f, gy: 0.15 }; // kerb items stand on the raised pavement
  const clear = (x, z, r) => (gate === null || Math.abs(z - gate) > GATE / 2 + 1.6) && !level.keepClear(f.X(x, z), f.Z(x, z), r);
  const [th] = themeOf(f, -2, mid);
  if (lamps) for (const z of [mid - (b - a) * 0.27, mid + (b - a) * 0.27]) P.lampPost(f, -1.7, z, 1, themeOf(f, -2, z)[0].lamp);
  if (cables) for (let z = a + 3; z < b - 3; z += rng.range(6, 13) / th.cableDensity) {
    P.cable(f, new THREE.Vector3(0, rng.range(7, 12), z), new THREE.Vector3(-18, rng.range(7, 12), z + rng.range(-3, 3)), rng.range(0.8, 2.6), rng.range(0.02, 0.05));
  }
  for (let z = a + 3; z < b - 3; z += rng.range(6, 11) / th.propDensity) {
    const t = rng.next(); let x = -rng.range(0.8, 1.5);
    if (Math.abs(Math.abs(z - mid) - (b - a) * 0.27) < 1.4) continue; // lamp posts
    const T = { ...f, theme: th };
    if (t < 0.16) { if (clear(x, z, 2.6)) P.dumpster(f, x, z, Math.PI / 2); }
    else if (t < 0.34) { if (clear(x, z, 2)) P.trashBags(f, x, z); }
    else if (t < 0.48) { if (clear(x, z, 2.2)) P.kerbside(f, x, z, rng.chance(0.5)); }
    else if (t < 0.58) { if (clear(x, z, 2)) P.barrel(f, x, z); }
    else if (t < 0.68) { if (clear(-0.5, z, 2)) P.vending(T, -0.5, z, 1, rng.pick(th.neon)); }
    else if (road && t < 0.82) { x = -rng.range(4.3, 4.9); if (clear(x, z, 4)) P.car(road0, x, z, (rng.chance(0.5) ? Math.PI : 0) + rng.range(-0.12, 0.12)); }
    else if (road && t < 0.9) { x = -rng.range(4.4, 7); if (clear(x, z, 3)) P.barrier(road0, x, z, rng.range(-0.5, 0.5)); }
    else if (road) { x = -rng.range(4, 8); if (clear(x, z, 2)) { P.cone(road0, x, z); P.cone(road0, x + 0.6, z + 1); } }
  }
}

function stairs(f, x, z, dx, dz, w, y0, n, rise = 0.4, run = 0.72) {
  for (let i = 0; i < n; i++) {
    const cx = x + dx * run * (i + 0.5), cz = z + dz * run * (i + 0.5), h = rise * (i + 1);
    P.addBox(f, f.mats.concrete, cx, y0, cz, dx ? run : w, h, dz ? run : w, 0, { collide: true, uv: [2, 2] });
    f.batch.add(G.box, f.mats.trim, mat4(cx - dx * (run / 2 - 0.03), y0 + h + 0.005, cz - dz * (run / 2 - 0.03), 0, dx ? 0.05 : w, 0.02, dz ? 0.05 : w), { color: '#7d5cff' });
  }
}
function billboard(level, f, x, y, z, ry, word, color, w = 6, post = true) {
  const tex = neonSignTexture(word, color, { vertical: false }), h = w / tex.userData.aspect;
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.4, 2.4, 2.4) });
  for (const s of [1, -1]) { const p = new THREE.Mesh(G.plane, mat); p.scale.set(w, h, 1); p.position.set(x + Math.sin(ry) * s * 0.1, y + h / 2, z + Math.cos(ry) * s * 0.1); p.rotation.y = s > 0 ? ry : ry + Math.PI; f.group.add(p); } // readable from both sides
  if (post) f.batch.add(G.box, f.mats.darkMetal, mat4(x, y / 2, z, ry, 0.15, y, 0.15));
  const em = f.pool.add(new THREE.Vector3(x + Math.sin(ry) * 1.5, y + h / 2, z + Math.cos(ry) * 1.5), color, 20, 13, { flicker: 0 });
  level.signs.push({ mat, em, base: 2.4, flicker: 0 });
}

// ---------------------------------------------------------------- landmark courtyards (block-local coordinates, pavement at y 0.15)
function bazaar(level, f) {
  const rng = f.rng, M = f.mats, th = THEMES.market, y = 0.15;
  const cloth = [0x6a1a2a, 0x1a3a5a, 0x6a4a12, 0x2a4a2a];
  for (const [x, z, w, d] of [[-11, -10, 4, 2.4], [-11, 0, 4, 2.4], [-11, 10, 4, 2.4], [11, -10, 4, 2.4], [11, 0, 4, 2.4], [11, 10, 4, 2.4]]) {
    const c = rng.pick(th.shop);
    P.addBox(f, M.crate, x, y, z, w, 1.0, d, 0, { collide: true, uv: [1, 1] });
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.batch.add(G.box, M.darkMetal, mat4(x + px * w / 2, y + 1.35, z + pz * d / 2, 0, 0.1, 2.7, 0.1));
    f.batch.add(G.box, M.fabric, mat4(x, y + 2.8, z, 0, w + 1, 0.07, d + 1, 0, rng.range(-0.1, 0.1)), { color: rng.pick(cloth) });
    f.batch.add(G.box, M.bulb, mat4(x, y + 2.55, z, 0, 1.2, 0.06, 0.06), { color: c });
    f.pool.add(new THREE.Vector3(x, 2.3, z), c, 9, 8);
  }
  // strings of lights over the yard
  for (const z of [-12, -5, 3, 12]) {
    const k = P.cable(f, new THREE.Vector3(-17, 6.2, z), new THREE.Vector3(17, 6.2, z + rng.range(-3, 3)), 1.6, 0.02);
    for (let t = 0.06; t < 1; t += 0.09) { const p = k.getPoint(t); f.batch.add(G.box, M.bulb, mat4(p.x, p.y - 0.1, p.z, 0, 0.11, 0.14, 0.11), { color: rng.pick(['#ffb060', '#ff6ac2', '#6fe0ff']) }); }
  }
}
function cistern(level, f) { // the water itself is cut out of the ground grid (see WATER); rails and the two bridges here
  const M = f.mats;
  for (const s of [-1, 1]) {
    P.addBox(f, M.darkMetal, 0, -0.1, s * 5.5, 3, 0.25, 5.6, 0, { collide: true, uv: [2, 2] });
    for (const x of [-1.45, 1.45]) { P.addBox(f, M.darkMetal, x, 0.15, s * 5.5, 0.06, 0.8, 5.4); f.batch.add(G.box, M.trim, mat4(x, 0.97, s * 5.5, 0, 0.05, 0.04, 5.4), { color: '#2bffc6' }); }
    f.pool.add(new THREE.Vector3(s * 5.5, 0.8, s * 2), s > 0 ? '#2bffc6' : '#2ee8ff', 10, 10);
  }
  for (const [x, z] of [[-12.5, -12.5], [12.5, 12.5], [12.5, -12.5], [-12.5, 12.5]]) {
    f.batch.add(G.cyl, M.concrete, mat4(x, 3, z, 0, 1.3, 6, 1.3)); f.col.addCentered(x, 0, z, 1.2, 6, 1.2, { walk: false });
    f.batch.add(G.box, M.trim, mat4(x, 5.9, z, 0, 1.5, 0.08, 1.5), { color: '#2bffc6' });
  }
}
function foundry(level, f) {
  const M = f.mats, y = 0.15;
  const C = [0x7a2a1a, 0x1a4a6a, 0x6a5a1a, 0x2a5a3a, 0x5a5a5a];
  P.container(f, -11, y, -9, 0, C[0]); P.container(f, -11, y + 2.6, -9.5, 0, C[4]); P.crate(f, -9, y, -4.9, 1.2); P.crate(f, -9.1, y + 1.2, -5.1, 1.0);
  P.container(f, 11, y, 10, 0, C[1]); P.crate(f, 9.1, y, 6.2, 1.2);
  P.container(f, 12, y, -11, 0, C[3]);
  // the press line: a furnace wall with a hot mouth
  P.addBox(f, M.darkMetal, 0, y, -14.6, 9, 5, 2.6, 0, { collide: true, uv: [2, 2] });
  f.batch.add(G.box, M.trim, mat4(0, 2.0, -13.25, 0, 3.4, 1.6, 0.08), { color: '#ff5a18' });
  f.pool.add(new THREE.Vector3(0, 2, -11.8), '#ff6a20', 34, 15, { flicker: 0.1 });
  for (const x of [-3.4, 3.4]) f.batch.add(G.cyl, M.paintMetal, mat4(x, 9, -14.6, 0, 1.3, 9, 1.3), { color: C[0] });
  for (const z of [-16, 16]) f.batch.add(G.cyl, M.paintMetal, mat4(0, 7.2, z * 0.6, 0, 0.6, 34, 0.6, 0, Math.PI / 2), { color: C[2] });
}

// SE block: no courtyard. A podium you can climb, stepped roofs on top, the Kök Çiçeği on the highest one.
export const ROOF = { podium: 4.4, a: 8.4, b: 9.2, top: 12.4 };
function towers(level, f) {
  const M = f.mats, rng = f.rng, th = THEMES.roofs, R = ROOF;
  const solid = (x0, x1, z0, z1, y0, y1, v) => {
    P.addBox(f, M.facades[v], (x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0 - 0.05, z1 - z0, 0, { uv: [8, 16] });
    P.addBox(f, M.concrete, (x0 + x1) / 2, y1 - 0.06, (z0 + z1) / 2, x1 - x0, 0.06, z1 - z0, 0, { uv: [3, 3] });
    f.col.add(x0, y0, z0, x1, y1, z1);
    for (const [cx, cz, sx, sz] of [[(x0 + x1) / 2, z0, x1 - x0, 0.06], [(x0 + x1) / 2, z1, x1 - x0, 0.06], [x0, (z0 + z1) / 2, 0.06, z1 - z0], [x1, (z0 + z1) / 2, 0.06, z1 - z0]]) f.batch.add(G.box, M.trim, mat4(cx, y1 + 0.01, cz, 0, sx, 0.04, sz), { color: '#d24bff' });
  };
  // podium with two stair notches, both on the plaza side (west and north)
  const n = 11, run = 0.72, dp = n * run, W = 2.6;
  solid(-HALF + dp, HALF, -HALF + dp, HALF, 0, R.podium, 1);
  solid(-HALF, -HALF + dp, -HALF, -2 - W, 0, R.podium, 1); solid(-HALF, -HALF + dp, -2 + W, HALF, 0, R.podium, 1);
  solid(-HALF + dp, -2 - W, -HALF, -HALF + dp, 0, R.podium, 1); solid(-2 + W, HALF, -HALF, -HALF + dp, 0, R.podium, 1);
  stairs(f, -HALF, -2, 1, 0, W * 2, 0, n); stairs(f, -2, -HALF, 0, 1, W * 2, 0, n);
  for (const [x, z] of [[-HALF + 1, -2], [-2, -HALF + 1]]) f.pool.add(new THREE.Vector3(x, 3.6, z), '#d24bff', 16, 12);
  // stepped roofs
  solid(-25, -7, 7, 25, R.podium, R.a, 0); stairs(f, -18, 7 - 10 * run, 0, 1, 4, R.podium, 10);
  solid(-4.6, 10, 9, 25, R.podium, R.b, 3);
  solid(7, 25, -25, 5, R.podium, R.top, 2);
  stairs(f, 7.6, 9 + 8 * run, 0, -1, 3.4, R.b, 8);
  P.addBox(f, M.darkMetal, 7.95 + 0.4, R.top - 0.16, 7, 3.4, 0.16, 4.1, 0, { collide: true, uv: [2, 2] });
  // landmark tower on the podium
  solid(-25, -10, -25, -10, R.podium, 62, 0);
  billboard(level, f, -9.6, 14, -17.5, Math.PI / 2, 'KULE 12', '#d24bff', 11, false); billboard(level, f, -17.5, 14, -9.6, 0, 'YAYIN', '#2ee8ff', 11, false);
  // roof clutter
  const box = (x, y, z, sx, sy, sz, c = 0x6a6e74) => P.addBox(f, M.paintMetal, x, y, z, sx, sy, sz, 0, { collide: true, color: c });
  box(20, R.podium, 15, 1.4, 1, 1.6); box(20, R.podium, 18.5, 1.4, 1, 1.6); box(-23.4, R.a, 23, 1.6, 1.1, 1.6); box(23, R.top, -22.6, 1.6, 1.2, 2.2); box(-2.8, R.b, 23.2, 1.5, 1.2, 1.5); box(3, R.podium, -23, 2.4, 1.2, 1.4);
  for (const [x, y, z] of [[24, R.top, 3.5], [-24, R.a, 9], [9, R.b, 24]]) { f.batch.add(G.cyl, M.darkMetal, mat4(x, y + 3.5, z, 0, 0.1, 7, 0.1)); f.batch.add(G.box, M.trim, mat4(x, y + 7, z, 0, 0.18, 0.18, 0.18), { color: '#ff2a2a' }); }
  const lamp = (x, y, z, c) => { f.batch.add(G.cyl, M.darkMetal, mat4(x, y + 1.4, z, 0, 0.1, 2.8, 0.1)); f.batch.add(G.box, M.bulb, mat4(x, y + 2.8, z, 0, 0.5, 0.12, 0.5), { color: c }); f.pool.add(new THREE.Vector3(x, y + 2.5, z), c, 20, 13); };
  lamp(-5, R.podium, -5, th.lamp); lamp(-12, R.podium, 4, th.lamp); lamp(-9, R.a, 22, th.lamp); lamp(-3.4, R.b, 11, th.lamp); lamp(8.4, R.top, -4, th.lamp); lamp(23.6, R.top, -12, th.lamp); lamp(18, R.podium, 22, th.lamp);
  // shop fronts on the street level
  for (const k of ['E', 'S', 'W', 'N']) {
    const [sx, sz, t] = FACE[k], g = frame(f, sx * HALF, sz * HALF, t);
    for (let z = -21; z <= 21; z += 7) {
      const along = sx ? g.lz(0, z) : g.lx(0, z);
      if ((k === 'W' || k === 'N') && Math.abs(along + 2) < 6) continue; // stair mouths
      P.shopfront({ ...g, theme: th }, 0, z, 1, 5, rng.chance(0.55), rng.pick(th.shop));
    }
  }
}

// ---------------------------------------------------------------- water, ground
// canals run down the four streets around the NW block, solid at the junctions and at the middle bridge;
// plus the cistern around the island in its courtyard
export const WATER = [
  [-OUTER - CW, -OUTER + CW, -98, -46], [-INNER - CW, -INNER + CW, -98, -46],
  [-98, -46, -OUTER - CW, -OUTER + CW], [-98, -46, -INNER - CW, -INNER + CW],
  [-80, -75, -80, -64], [-69, -64, -80, -64], [-75, -69, -80, -75], [-75, -69, -69, -64],
];
const inWater = (x, z) => WATER.some((w) => x > w[0] && x < w[1] && z > w[2] && z < w[3]);
const BLOCKS = [];
for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (i || j) BLOCKS.push([i, j]);
const inCity = (x, z) => x > WEST && x < EAST && Math.abs(z) < EDGE;
const onBlock = (x, z) => { const m = (v) => Math.abs(((v % PITCH) + PITCH * 1.5) % PITCH - PITCH / 2) < HALF + 3; return inCity(x, z) && m(x) && m(z) && !(Math.abs(x) < 36 && Math.abs(z) < 36); };
const onRim = (x, z) => x < -OUTER - ROAD || x > FAR + ROAD || Math.abs(z) > OUTER + ROAD;

function ground(level, B) {
  const M = level.mats, cuts = [-EDGE, -114, -102, -42, -30, 30, 42, 102, 114, EDGE], cutsX = [...cuts.slice(0, -1), FAR - ROAD, FAR + ROAD, EAST];
  const xs = [...new Set([...cutsX, ...WATER.flatMap((w) => [w[0], w[1]])])].sort((a, b) => a - b);
  const zs = [...new Set([...cuts, ...WATER.flatMap((w) => [w[2], w[3]])])].sort((a, b) => a - b);
  const road = [], pave = [], water = [];
  const quad = (x0, x1, z0, z1, y, uv) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); return worldUV(g, uv, uv); };
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (inWater(cx, cz)) { water.push(quad(x0, x1, z0, z1, -0.55, 5)); continue; }
    const raised = onBlock(cx, cz) || onRim(cx, cz), plaza = Math.abs(cx) < 30 && Math.abs(cz) < 30;
    (raised || plaza ? pave : road).push(quad(x0, x1, z0, z1, raised ? 0.15 : plaza ? 0.004 : 0, raised || plaza ? 3 : 7));
    B.col.add(x0, -1, z0, x1, raised ? 0.15 : 0, z1);
  }
  for (const [list, mat] of [[road, M.ground], [pave, M.sidewalk], [water, M.water]]) {
    const m = new THREE.Mesh(mergeGeometries(list, false), mat); list.forEach((g) => g.dispose());
    level.group.add(m); level.ctx.refl.hidden.push(m);
  }
  level.col.killY = -0.4;
}

// canal street segment: channel walls, lit rim, middle bridge, a boat; local z runs along the channel
function canal(f, half, boats = false) {
  const M = f.mats, rng = f.rng, th = THEMES.canal;
  for (const s of [-1, 1]) {
    P.addBox(f, M.concrete, s * (CW + 0.15), -1.6, 0, 0.3, 1.64, half * 2, 0, { uv: [2, 2] });
    P.addBox(f, M.concrete, 0, -1.6, s * (half + 0.1), CW * 2 + 0.6, 1.64, 0.2, 0, { uv: [2, 2] });
    f.batch.add(G.box, M.trim, mat4(s * (CW + 0.02), -0.06, 0, 0, 0.04, 0.05, half * 2), { color: s > 0 ? '#2bffc6' : '#2ee8ff' });
  }
  P.addBox(f, M.darkMetal, 0, -0.25, 0, CW * 2 + 1.2, 0.3, 4, 0, { collide: true, uv: [2, 2] });
  for (const s of [-1, 1]) {
    P.addBox(f, M.darkMetal, 0, 0.85, s * 1.95, CW * 2 + 1.2, 0.05, 0.05);
    for (let x = -CW; x <= CW; x += 1.15) P.addBox(f, M.darkMetal, x, 0.05, s * 1.95, 0.05, 0.8, 0.05);
    f.batch.add(G.box, M.trim, mat4(0, 0.1, s * 2, 0, CW * 2 + 1, 0.04, 0.04), { color: rng.pick(th.neon) });
  }
  f.pool.add(new THREE.Vector3(0, 1.5, 0), rng.pick(th.neon), 9, 8);
  if (boats) for (const z of [-half * 0.55, half * 0.6]) P.boat(f, rng.range(-0.5, 0.5), z, rng.range(-0.15, 0.15));
}

function plaza(level, B) {
  const M = level.mats, rng = B.rng, th = THEMES.plaza;
  // lamps on the rim of the square, benches around the tree, street signs pointing into each district
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.26, r = 23; P.lampPost(B, Math.sin(a) * r, Math.cos(a) * r, Math.sin(a) > 0 ? 1 : -1, th.lamp); }
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; if (i % 6 === 0) continue; P.addBox(B, M.concrete, Math.sin(a) * 8.5, 0, Math.cos(a) * 8.5, 2.3, 0.5, 0.5, a, { uv: [2, 2] }); }
  for (const d of QUAD) billboard(level, B, d.sx * 25.5, 4.2, d.sz * 25.5, Math.atan2(-d.sx, -d.sz), d.short, d.color, 5);
  for (const [x, z] of [[-27, 9], [-27, -9], [27, 9], [27, -9], [9, 27], [-9, 27], [9, -27], [-9, -27]]) {
    P.addBox(B, M.concrete, x, 0, z, 2.6, 0.7, 2.6, 0, { collide: true, uv: [2, 2] });
    for (let k = 0; k < 6; k++) { const s = rng.range(0.5, 1.0); B.batch.add(G.sph, M.concrete, mat4(x + rng.range(-0.9, 0.9), 0.7 + s * 0.3, z + rng.range(-0.9, 0.9), rng.range(0, 6), s, s * 0.8, s), { color: 0x4a6a3a }); }
  }
  const C = new THREE.Vector3(0, 0, 0), tree = new HeartTree(C);
  level.group.add(tree.root); level.tree = tree;
  B.col.addCentered(0, 0, 0, 4.2, 14, 4.2);
  level.treeEmitter = B.pool.add(new THREE.Vector3(0, 4, 3), '#7dff3a', 30, 22, { priority: 1 });
  level.updaters.push((dt) => { if (level.chunkDist < 90) tree.update(dt); });
}

function heroCrack(level, x, z) {
  const g = new THREE.PlaneGeometry(2.8, 2.8); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: crackDecalTexture(), roughness: 0.9, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  m.position.set(x, 0.01, z); m.rotation.y = 0.4; level.group.add(m);
}

// ---------------------------------------------------------------- assembly
export function buildCity(level, B0) {
  const d = level.def, M = level.mats, { refl } = level.ctx;
  level.chunks = [];
  ground(level, B0);
  const chunk = (key, x, z, rx, rz, fill) => {
    const group = new THREE.Group(); group.name = 'chunk ' + key; level.group.add(group);
    const B = { ...B0, batch: new Batcher(), cones: new Batcher(), group, rng: new RNG((d.seed || 1) * 131 + level.chunks.length * 977 + 7) };
    fill(B);
    for (const m of [...B.batch.build(group), ...B.cones.build(group)]) if (m.material.userData.wet) refl.hidden.push(m);
    level.chunks.push({ group, x, z, rx, rz });
  };
  const fogCard = (B, x, z, ry, w = 24) => { const m = new THREE.Mesh(G.plane, M.fogCard); m.scale.set(w, 15, 1); m.position.set(x, 6, z); m.rotation.y = ry; B.group.add(m); };

  for (const [i, j] of BLOCKS) {
    const cx = i * PITCH, cz = j * PITCH, corner = i && j, D = districtAt(cx || 0.1, cz || 0.1);
    chunk(`${i},${j}`, cx, cz, 40, 40, (B) => {
      const f = frame(B, cx, cz, 0), rng = B.rng, depth = corner ? 10 : 14;
      // kerbs
      for (const s of [-1, 1]) { P.addBox(f, M.concrete, s * 30, -0.05, 0, 0.22, 0.24, 60.2, 0, { uv: [1, 1] }); P.addBox(f, M.concrete, 0, -0.05, s * 30, 60.2, 0.24, 0.22, 0, { uv: [1, 1] }); }
      const isTowers = corner && D.key === 'roofs';
      for (const k of ['W', 'E', 'N', 'S']) {
        const [sx, sz, t] = FACE[k], g = frame(B, cx + sx * HALF, cz + sz * HALF, t);
        // side blocks: one straight way through plus a side door; corner blocks open on all four sides
        const gate = corner ? 0 : (i ? k === 'W' || k === 'E' : k === 'N' || k === 'S') ? 0 : (i + j > 0) === (k === 'N' || k === 'W') ? 8 : null;
        const outward = (sx && sx === i) || (sz && sz === j), toPlaza = !corner && !outward && ((i && sx === -i) || (j && sz === -j));
        const pk = (d.alleys || []).find((a) => (a.s > 0) === (k === 'W') && sx && Math.abs(a.s * a.bx - g.X(0, 0)) < 1 && Math.abs(a.z - cz) < HALF);
        if (!isTowers) row(g, -HALF + depth, HALF - depth, depth, { gate, pocket: pk ? (pk.z - cz) * -sx : null });
        pavement(g, -HALF, HALF, level, { gate: isTowers ? -2 : gate, cables: !outward && !toPlaza && (k === 'E' || k === 'S'), road: !(D.key === 'canal' && corner) && !toPlaza });
      }
      if (isTowers) towers(level, f);
      else {
        // corner buildings: two street fronts each
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const [, look] = themeOf(f, sx * HALF, sz * HALF), h = pickIn(rng, look.h) + 3, a = HALF - depth, v = rng.pick(look.v);
          building(f, Math.min(sx * a, sx * HALF), Math.max(sx * a, sx * HALF), Math.min(sz * a, sz * HALF), Math.max(sz * a, sz * HALF), h, v);
          for (const [k, c] of [[sx < 0 ? 'W' : 'E', sx < 0 ? sz : -sz], [sz < 0 ? 'N' : 'S', sz < 0 ? -sx : sx]]) {
            const [fx, fz, t] = FACE[k], g = frame(B, cx + fx * HALF, cz + fz * HALF, t), m = c * (HALF - depth / 2), [th] = themeOf(g, -2, m);
            dress(g, m + depth / 2, m - depth / 2, h, th, look, v);
          }
        }
        if (corner) ({ market: bazaar, canal: cistern, factory: foundry })[D.key](level, f);
        else {
          const c = B.pool, th = themeOf(f, 0.1, 0.1)[0];
          for (const s of [-1, 1]) { const y = 5.4; f.batch.add(G.box, M.bulb, mat4(s * 12.8, y, s * 6, 0, 0.12, 0.3, 1.2), { color: th.lamp }); c.add(new THREE.Vector3(cx + s * 11, y - 0.6, cz + s * 6), th.lamp, 24, 15); }
        }
      }
      if (i) fogCard(B, cx - 36 * i, cz, 0); if (j) fogCard(B, cx, cz - 36 * j, Math.PI / 2);
      if (D.key === 'factory') for (let n = 0; n < 2; n++) { const x = cx + (n ? 20 : -20), z = cz + (n ? -20 : 20), h = rng.range(34, 48); B.batch.add(G.cyl, M.concrete, mat4(x, h / 2, z, 0, 3.6, h, 3.6)); B.batch.add(G.box, M.trim, mat4(x, h - 2, z, 0, 3.8, 0.4, 3.8), { color: '#ff2a10' }); }
    });
  }
  // canals belong to the NW block's surroundings
  chunk('canals', -72, -72, 42, 42, (B) => {
    canal(frame(B, -OUTER, -72, 0), 26); canal(frame(B, -INNER, -72, 0), 26); canal(frame(B, -72, -OUTER, Math.PI / 2), 26); canal(frame(B, -72, -INNER, Math.PI / 2), 26, true); // the other three are kept clear for the valves (missions/valves.js)
    for (const [x0, x1, z0, z1] of [[-80, -64, -80, -64]]) {
      for (const s of [0, 1]) { P.addBox(B, M.concrete, s ? x1 + 0.1 : x0 - 0.1, -1.5, (z0 + z1) / 2, 0.2, 1.66, z1 - z0 + 0.4, 0, { uv: [2, 2] }); P.addBox(B, M.concrete, (x0 + x1) / 2, -1.5, s ? z1 + 0.1 : z0 - 0.1, x1 - x0 + 0.4, 1.66, 0.2, 0, { uv: [2, 2] }); }
      P.addBox(B, M.concrete, -72, -1.5, -72, 6, 1.64, 6, 0, { uv: [2, 2] });
    }
  });
  // the eastern column: three open or walk-in blocks, each with its own builder
  for (const [i, j] of OUT) {
    const cx = i * PITCH, cz = j * PITCH;
    chunk(`${i},${j}`, cx, cz, 40, 40, (B) => {
      const f = frame(B, cx, cz, 0);
      for (const s of [-1, 1]) { P.addBox(f, M.concrete, s * 30, -0.05, 0, 0.22, 0.24, 60.2, 0, { uv: [1, 1] }); P.addBox(f, M.concrete, 0, -0.05, s * 30, 60.2, 0.24, 0.22, 0, { uv: [1, 1] }); }
      for (const k of ['W', 'E', 'N', 'S']) {
        const [sx, sz, t] = FACE[k], g = frame(B, cx + sx * HALF, cz + sz * HALF, t), side = sx !== 0;
        if (j < 0) row(g, side ? -HALF : -HALF + 4, side ? HALF : HALF - 4, 4, { gate: side ? 0 : null, back: false }); // the power station's shell
        pavement(g, -HALF, HALF, level, { gate: 0, cables: j < 0 && sz < 0, road: k !== 'W' });
      }
      (j < 0 ? buildPlant : j ? buildGreenhouse : buildFair)(level, f);
      fogCard(B, cx - 36, cz, 0);
    });
  }
  // the rim: an unbroken row of buildings facing in
  const RIM = [-78, 0, 78].flatMap((c) => [['W', c, 39], ['E', c, 39], ['N', c, 39], ['S', c, 39]]).concat([['N', EDGE + 36, 36], ['S', EDGE + 36, 36]]);
  for (const [k, c, half] of RIM) {
    const [sx, sz, t] = FACE[k], ox = sx ? (sx < 0 ? WEST : EAST) : c, oz = sz ? sz * EDGE : c;
    chunk(`rim ${k}${c}`, ox, oz, sx ? 12 : half + 1, sz ? 12 : half + 1, (B) => {
      const g = frame(B, ox, oz, t + Math.PI);
      row(g, -half, half, 10, { back: false }); pavement(g, -half, half, level, { cables: true, road: !(ox < 1 && oz < 1 && (sx < 0 || sz < 0)) });
      P.addBox(g, M.concrete, -3, -0.05, 0, 0.22, 0.24, half * 2, 0, { uv: [1, 1] });
    });
  }
  chunk('plaza', 0, 0, 30, 30, (B) => plaza(level, B));
  // skyline beyond the rim, one mesh per material
  const rng = B0.rng;
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + rng.range(-0.04, 0.04), q = rng.range(26, 75), r = 1 / Math.max(Math.abs(Math.sin(a)) / ((EAST - WEST) / 2 + q), Math.abs(Math.cos(a)) / (EDGE + q));
    const x = Math.sin(a) * r + (WEST + EAST) / 2, z = Math.cos(a) * r, D = districtAt(x, z), w = rng.range(12, 24), h = rng.range(40, 120) * (D.key === 'factory' || D.key === 'canal' ? 0.6 : 1);
    P.addBox(B0, M.farFacades[i % 2], x, 0, z, w, h, w, 0, { uv: [8, 16] });
    if (rng.chance(0.4)) B0.batch.add(G.box, M.trim, mat4(x, h, z, 0, w + 0.3, 0.3, w + 0.3), { color: rng.pick(THEMES[D.theme].neon) });
  }
  // hand-placed props and hazards
  for (const p of d.props || []) {
    if (p.t === 'crate') P.crate(B0, p.x, p.y || 0, p.z, p.s || 1, p.ry || 0);
    if (p.t === 'container') P.container(B0, p.x, p.y || 0, p.z, p.ry || 0, p.c);
    if (p.t === 'vent') { P.steamVent(B0, p.x, p.z); level.hazards.push({ type: 'steam', pos: new THREE.Vector3(p.x, 0, p.z), period: p.period || 3.2, phase: p.phase || 0 }); }
  }
  for (const a of d.alleys || []) { // pockets behind a breakable barricade, used by the secret flowers
    const block = level.col.add(0, -50, 0, 0.1, -49, 0.1); level.alleys.push({ gw: POCKET, depth: 8, paved: true, ...a, block });
  }
  if (d.heroCrack) heroCrack(level, d.heroCrack.x, d.heroCrack.z);
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(EAST - WEST, EDGE * 2), M.fogCard); mist.rotation.x = -Math.PI / 2; mist.position.set((WEST + EAST) / 2, 0.4, 0); level.group.add(mist); refl.hidden.push(mist);
  // static scenery: no per-frame matrix work
  for (const c of level.chunks) c.group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  level.bounds = { z0: EDGE, z1: -EDGE };
  level.setSpawns();
}

// show only what the fog lets through
export function cullChunks(level, x, z, dist) {
  const far = level.ctx.refl.far; far.length = 0;
  for (const c of level.chunks) {
    const dx = Math.max(0, Math.abs(x - c.x) - c.rx), dz = Math.max(0, Math.abs(z - c.z) - c.rz);
    const d2 = dx * dx + dz * dz; c.group.visible = d2 < dist * dist; if (d2 > 55 * 55) far.push(c.group);
  }
  level.chunkDist = Math.hypot(x, z);
}
