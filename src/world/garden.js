// Eastern blocks: the old fun fair (144,0) with a Ferris wheel you can ride, and the greenhouse (144,72) where the
// last seed is planted (missions/seed.js). Block-local coordinates, pavement at y 0.15.
import { mergeStatic } from '../gfx/merge.js';
import * as THREE from 'three';
import { mat4 } from './batch.js';
import * as P from './props.js';

const G = P.PROP_GEO;
const leafGeo = (() => { // a broad blade arching outward along +z
  const g = new THREE.PlaneGeometry(1, 1, 2, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 0.5, u = p.getX(i), w = Math.sin(Math.PI * Math.pow(v, 0.8)) * 0.34 + 0.02; p.setXYZ(i, u * w, Math.sin(v * 1.9) * 0.62, v * 0.95 - Math.abs(u) * 0.06); }
  g.computeVertexNormals(); return g;
})();
export function bush(f, mat, x, y, z, s, n = 9, tint = 0x4f9a4a) {
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + f.rng.range(-0.3, 0.3), k = s * f.rng.range(0.7, 1.2); f.batch.add(leafGeo, mat, mat4(x, y, z, a, k, k * f.rng.range(0.8, 1.5), k), { color: new THREE.Color(tint).offsetHSL(f.rng.range(-0.03, 0.05), 0, f.rng.range(-0.06, 0.06)) }); }
}
const leafMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, metalness: 0 });

export const WHEEL = { x: 154, z: -8, y: 12.6, r: 10.6, n: 8 };
export function buildFair(level, f) {
  const M = f.mats, rng = f.rng, leaf = leafMaterial(), col = ['#ff5a7a', '#ffd36b', '#6fe0ff', '#8dff6a'];
  const ox = WHEEL.x - 144, oz = WHEEL.z;
  // --- Ferris wheel: two A-frames, a turning rim, eight cabins (moving boxes: see OpenWorld.update)
  for (const s of [-1, 1]) for (const k of [-1, 1]) f.batch.add(G.box, M.paintMetal, mat4(ox + s * 1.9, WHEEL.y / 2, oz + k * 2.6, 0, 0.35, WHEEL.y * 1.02, 0.35, -k * 0.2), { color: 0xd8d2c0 });
  for (const s of [-1, 1]) f.col.addCentered(ox + s * 1.9, 0, oz, 0.5, 3, 7.4, { walk: false });
  f.batch.add(G.cyl, M.darkMetal, mat4(ox, WHEEL.y, oz, 0, 1.1, 4.6, 1.1, 0, Math.PI / 2));
  const rim = new THREE.Group(); rim.position.set(ox, WHEEL.y, oz); const mm = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.5, 0.7) });
  for (const s of [-1.35, 1.35]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(WHEEL.r, 0.12, 6, 64), M.cable); t.rotation.y = Math.PI / 2; t.position.x = s; rim.add(t);
    const l = new THREE.Mesh(new THREE.TorusGeometry(WHEEL.r - 0.25, 0.045, 5, 64), mm); l.rotation.y = Math.PI / 2; l.position.x = s * 1.05; rim.add(l);
    for (let i = 0; i < 8; i++) { const sp = new THREE.Mesh(G.box, M.cable); sp.scale.set(0.1, WHEEL.r * 2, 0.1); sp.position.x = s; sp.rotation.x = (i / 8) * Math.PI; rim.add(sp); }
  }
  f.group.add(rim);
  const cabins = [];
  for (let i = 0; i < WHEEL.n; i++) {
    const c = new THREE.Group(), pm = new THREE.MeshStandardMaterial({ color: new THREE.Color(col[i % 4]), roughness: 0.5, metalness: 0.2 });
    const b = (x, y, z, sx, sy, sz, m = pm) => { const q = new THREE.Mesh(G.box, m); q.position.set(x, y, z); q.scale.set(sx, sy, sz); c.add(q); };
    b(0, -0.1, 0, 2.3, 0.2, 2.1); b(-1.1, 0.35, 0, 0.08, 0.7, 2.1); b(1.1, 0.35, 0, 0.08, 0.7, 2.1); // open front and back: step on and off along z
    for (const s of [-1, 1]) b(s * 1.1, 1.35, 0, 0.07, 2.7, 0.07, M.darkMetal);
    b(0, 2.7, 0, 2.6, 0.12, 2.3); f.group.add(c); cabins.push({ root: c, box: null });
  }
  for (const o of [rim, ...cabins.map((c) => c.root)]) mergeStatic(o);
  level.wheel = { rim, cabins, a: 0 };
  // boarding deck under the wheel
  P.addBox(f, M.crate, ox, 0.15, oz + 3.4, 3.4, 0.9, 2.2, 0, { collide: true, uv: [1, 1] }); P.addBox(f, M.crate, ox, 0.15, oz + 5.1, 3.4, 0.45, 1.2, 0, { collide: true, uv: [1, 1] });
  P.addBox(f, M.crate, ox, 0.15, oz - 3.4, 3.4, 0.9, 2.2, 0, { collide: true, uv: [1, 1] }); P.addBox(f, M.crate, ox, 0.15, oz - 5.1, 3.4, 0.45, 1.2, 0, { collide: true, uv: [1, 1] });
  f.pool.add(new THREE.Vector3(ox, 4, oz + 4), '#ffd36b', 26, 16); f.pool.add(new THREE.Vector3(ox - 3, 3, oz - 5), '#ff7ac0', 20, 14);
  // --- carousel
  const cx = -11, cz = 11;
  f.batch.add(G.cyl, M.paintMetal, mat4(cx, 0.4, cz, 0, 9, 0.5, 9), { color: 0x8a3a4a }); f.col.addCentered(cx, 0.15, cz, 7.4, 0.5, 7.4);
  f.batch.add(G.cyl, M.paintMetal, mat4(cx, 2.4, cz, 0, 1.1, 4, 1.1), { color: 0xd8b25a }); f.col.addCentered(cx, 0.6, cz, 1.1, 4, 1.1, { walk: false });
  const car = new THREE.Group(); car.position.set(cx, 0, cz); f.group.add(car);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5, 1.9, 16, 1), new THREE.MeshStandardMaterial({ color: 0xc84a5a, roughness: 0.7, flatShading: true, side: THREE.DoubleSide })); roof.position.y = 5.2; car.add(roof);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, b = new THREE.Mesh(G.sph, mm); b.scale.setScalar(0.22); b.position.set(Math.cos(a) * 4.9, 4.25, Math.sin(a) * 4.9); car.add(b); }
  const horses = []; for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, h = new THREE.Group(), hm = new THREE.MeshStandardMaterial({ color: [0xe8e0d0, 0x6a8ac8, 0xd87a8a][i % 3], roughness: 0.45 });
    const q = (x, y, z, sx, sy, sz, rx = 0) => { const m = new THREE.Mesh(G.sph, hm); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.x = rx; h.add(m); };
    q(0, 0, 0, 0.5, 0.55, 1.15); q(0, 0.5, 0.55, 0.28, 0.8, 0.36, 0.5); q(0, 0.85, 0.85, 0.26, 0.3, 0.55, 0.3);
    for (const [lx, lz, r] of [[-0.14, 0.35, -0.5], [0.14, 0.35, -0.7], [-0.14, -0.4, 0.5], [0.14, -0.4, 0.7]]) q(lx, -0.45, lz, 0.13, 0.75, 0.15, r);
    const pole = new THREE.Mesh(G.cyl, M.darkMetal); pole.scale.set(0.07, 3.8, 0.07); pole.position.y = 0.9; h.add(pole);
    h.position.set(Math.cos(a) * 3.1, 1.5, Math.sin(a) * 3.1); h.rotation.y = -a; car.add(h); horses.push(h);
  }
  mergeStatic(car);
  level.carousel = { root: car, horses }; f.pool.add(new THREE.Vector3(cx, 3.6, cz), '#ffb0a0', 26, 14);
  // --- tents, stalls, wagons
  for (const [x, z, c, w] of [[-15, -13, 0xb84a5a, 6], [14, 14, 0x3f7a9a, 6.4], [1, 16, 0xc79a3a, 5]]) {
    f.batch.add(new THREE.ConeGeometry(w * 0.72, 2.2, 4, 1), M.fabric, mat4(x, 4.1, z, Math.PI / 4), { color: c });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.addBox(f, M.crate, x + sx * w * 0.44, 0.15, z + sz * w * 0.44, 0.16, 2.9, 0.16, 0, { uv: [1, 1], collide: true });
    P.addBox(f, M.crate, x, 0.15, z - w * 0.3, w * 0.8, 1, 0.9, 0, { uv: [1, 1], collide: true });
    for (let i = 0; i < 5; i++) f.batch.add(G.sph, M.plastic, mat4(x - w * 0.3 + i * w * 0.15, 1.35, z - w * 0.3, 0, 0.3, 0.34, 0.3), { color: rng.pick([0xff5a7a, 0xffd36b, 0x6fe0ff]) });
    f.pool.add(new THREE.Vector3(x, 2.7, z), '#ffc070', 14, 10);
  }
  for (let i = 0; i < 3; i++) P.container(f, -20 + i * 0.4, 0.15 + (i === 2 ? 2.6 : 0), -2 + (i % 2) * 6.4, 0, [0x8a3a4a, 0x3a5a7a, 0x8a7a3a][i]);
  // string lights between the corners and the weeds that took the place over
  for (const [a, b] of [[[-25, -25], [0, 0]], [[0, 0], [25, 25]], [[-25, 25], [0, 0]], [[0, 0], [20, -25]]]) {
    const k = P.cable(f, new THREE.Vector3(a[0], 7, a[1]), new THREE.Vector3(b[0], 7, b[1]), 2, 0.02);
    for (let t = 0.05; t < 1; t += 0.07) { const p = k.getPoint(t); f.batch.add(G.box, M.bulb, mat4(p.x, p.y - 0.12, p.z, 0, 0.13, 0.17, 0.13), { color: rng.pick(col) }); }
  }
  f.batch.add(G.cyl, M.darkMetal, mat4(0, 3.6, 0, 0, 0.16, 7.2, 0.16)); f.col.addCentered(0, 0, 0, 0.3, 7, 0.3, { walk: false });
  for (const [x, z] of [[-25, -25], [25, 25], [-25, 25], [20, -25]]) { f.batch.add(G.cyl, M.darkMetal, mat4(x, 3.6, z, 0, 0.16, 7.2, 0.16)); f.col.addCentered(x, 0, z, 0.3, 7, 0.3, { walk: false }); }
  for (let i = 0; i < 34; i++) { const x = rng.range(-26, 26), z = rng.range(-26, 26); if (Math.abs(x) < 4 || Math.abs(z) < 4 || Math.hypot(x - ox, z - oz) < 8 || Math.hypot(x - cx, z - cz) < 6) continue; bush(f, leaf, x, 0.13, z, rng.range(0.5, 1.1), 7); }
}

export const HALL = { x: 144, z: 72, half: 19, door: 3 };
export const TURRETS = [[-8, -8], [8, -8], [-8, 8], [8, 8]];
export function buildGreenhouse(level, f) {
  const M = f.mats, rng = f.rng, H = HALL.half, D = HALL.door, wallH = 5, leaf = leafMaterial();
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fe8d0, transparent: true, opacity: 0.16, roughness: 0.08, metalness: 0.3, side: THREE.DoubleSide, depthWrite: false });
  const pane = (x, y, z, w, h, ry, rx = 0) => { const m = new THREE.Mesh(G.plane, glass); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); m.scale.set(w, h, 1); f.group.add(m); };
  const bar = (x, y, z, sx, sy, sz, rx = 0, rz = 0) => f.batch.add(G.box, M.paintMetal, mat4(x, y, z, 0, sx, sy, sz, rx, rz), { color: 0xe4eee6 });
  // glass walls with a doorway in the middle of each side
  for (const s of [-1, 1]) for (const k of [-1, 1]) {
    const m = k * (D + H) / 2, w = H - D;
    pane(m, 0.15 + wallH / 2, s * H, w, wallH, 0); pane(s * H, 0.15 + wallH / 2, m, w, wallH, Math.PI / 2);
    f.col.add(Math.min(k * D, k * H), 0, s * H - 0.15, Math.max(k * D, k * H), wallH + 0.15, s * H + 0.15, { cam: false, walk: false });
    f.col.add(s * H - 0.15, 0, Math.min(k * D, k * H), s * H + 0.15, wallH + 0.15, Math.max(k * D, k * H), { cam: false, walk: false });
    P.addBox(f, M.concrete, m, 0.1, s * H, w, 0.6, 0.35, 0, { uv: [2, 2] }); P.addBox(f, M.concrete, s * H, 0.1, m, 0.35, 0.6, w, 0, { uv: [2, 2] });
  }
  for (const s of [-1, 1]) {
    for (let v = -H; v <= H + 0.1; v += 4) { if (Math.abs(v) < D) continue; bar(v, wallH / 2, s * H, 0.14, wallH + 0.3, 0.14); bar(s * H, wallH / 2, v, 0.14, wallH + 0.3, 0.14); }
    for (const y of [2.6, wallH + 0.15]) { bar(0, y === 2.6 ? 3.6 : y, s * H, H * 2, 0.12, 0.12); bar(s * H, y === 2.6 ? 3.6 : y, 0, 0.12, 0.12, H * 2); }
    for (const q of [-D, D]) { bar(q, 2.5, s * H, 0.3, 5, 0.3); bar(s * H, 2.5, q, 0.3, 5, 0.3); f.batch.add(G.box, M.trim, mat4(q * 1.02, 2.5, s * (H + 0.17), 0, 0.08, 4.6, 0.04), { color: '#8dff6a' }); f.batch.add(G.box, M.trim, mat4(s * (H + 0.17), 2.5, q * 1.02, 0, 0.04, 4.6, 0.08), { color: '#8dff6a' }); }
  }
  // barrel roof along z
  const seg = 7, R = (H * H + 16) / 8, cy = wallH + 0.15 + 4 - R, a0 = Math.asin(H / R);
  for (let i = 0; i < seg; i++) {
    const a = -a0 + (2 * a0 * (i + 0.5)) / seg, w = 2 * R * Math.sin(a0 / seg);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H * 2).rotateX(-Math.PI / 2).rotateZ(-a), glass); m.position.set(Math.sin(a) * R, cy + Math.cos(a) * R, 0); f.group.add(m);
    for (let z = -H; z <= H + 0.1; z += 6.33) bar(Math.sin(a) * R, cy + Math.cos(a) * R, z, w, 0.12, 0.14, 0, -a);
  }
  for (let i = 0; i <= seg; i++) { const a = -a0 + (2 * a0 * i) / seg; bar(Math.sin(a) * R, cy + Math.cos(a) * R, 0, 0.1, 0.1, H * 2); }
  // soil floor, paths left clear on both axes (the swarm comes in through the doors), planting beds in the quadrants
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P.addBox(f, M.fabric, sx * 11, 0.14, sz * 11, 15, 0.03, 15, 0, { color: 0x4a3a28, uv: [1, 1] });
    for (const [x, z, w, d] of [[14, 6.5, 8, 1.8], [14, 11.5, 8, 1.8], [6.5, 14.5, 1.8, 7]]) {
      P.addBox(f, M.crate, sx * x, 0.15, sz * z, w, 0.75, d, 0, { collide: true, uv: [1, 1] }); P.addBox(f, M.fabric, sx * x, 0.9, sz * z, w - 0.2, 0.04, d - 0.2, 0, { color: 0x3a2a1a });
      for (let i = 0; i < (w * d) / 2.2; i++) bush(f, leaf, sx * x + rng.range(-w / 2 + 0.4, w / 2 - 0.4), 0.9, sz * z + rng.range(-d / 2 + 0.3, d / 2 - 0.3), rng.range(0.5, 1.25), 7, rng.pick([0x4f9a4a, 0x6ab04a, 0x3a8a5a, 0x8ab84a]));
    }
    f.pool.add(new THREE.Vector3(sx * 9, 4.4, sz * 9), '#ffe2a0', 30, 17); f.batch.add(G.box, M.bulb, mat4(sx * 9, 5, sz * 9, 0, 2.4, 0.08, 0.3), { color: '#ffe2a0' });
    f.batch.add(G.cyl, M.darkMetal, mat4(sx * 9, 6.4, sz * 9, 0, 0.04, 2.8, 0.04));
  }
  // the bed of the last seed
  f.batch.add(new THREE.CylinderGeometry(2.1, 2.4, 0.55, 20), M.concrete, mat4(0, 0.4, 0), { uv: [2, 2] }); f.batch.add(G.cyl, M.fabric, mat4(0, 0.69, 0, 0, 3.7, 0.03, 3.7), { color: 0x3a2818 });
  f.col.addCentered(0, 0, 0, 3.2, 0.68, 3.2);
  f.pool.add(new THREE.Vector3(0, 5.5, 0), '#c8ffb0', 26, 15);
  // outside: weeds breaking the pavement, a sign
  for (let i = 0; i < 46; i++) { const a = rng.range(-26, 26), s = rng.chance(0.5) ? 1 : -1, b = s * rng.range(21, 26); if (Math.abs(a) < 4) continue; rng.chance(0.5) ? bush(f, leaf, a, 0.13, b, rng.range(0.5, 1.2), 7) : bush(f, leaf, b, 0.13, a, rng.range(0.5, 1.2), 7); }
  P.wallSign(f, -19.3, 4.4, 9, 1, 'SERA', '#8dff6a', 5);
}
