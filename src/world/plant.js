// The sealed power station (block 144,-72): a walk-in hall laid out on a 2 m grid. Machine rows are lower than the
// camera, so you can look over them but the hunter's eye (at 2 m) can barely do so. Gameplay lives in
// missions/blackout.js; this file only builds the room and hands over its lamps, doors and places.
import * as THREE from 'three';
import { mat4 } from './batch.js';
import * as P from './props.js';

const G = P.PROP_GEO;
export const PLANT = { x: 144, z: -72, cell: 2, half: 23, ceil: 5.4, gate: 25 };
// # wall to the ceiling   m machine row (1.9 m)   c crate (1 m)   L locker   G generator
export const MAP = [
  'L......#.......#......L',
  '.......#.......#.......',
  '..mmm..#..mmm..#..mmm..',
  '..mmm.....mmm.....mmm..',
  '.......................',
  '...c...#.......#...c...',
  '.......#L.....L#.......',
  '####..###..#..###..####',
  '.......................',
  '.......................',
  '......#...GGG...#......',
  '..........GGG..........',
  '......#...GGG...#......',
  '......#.........#......',
  '.......................',
  '####..###..#..###..####',
  '.......#.......#.......',
  '.c.....#..mmm..#..m.m..',
  '....m.....mmm.....m.m..',
  '....m.............m.m..',
  '.c..m..#..mmm..#..m.m..',
  '.......#.......#.......',
  'L......#L.....L#......L',
];
export const cellX = (c) => PLANT.x - PLANT.half + PLANT.cell * (c + 0.5);
export const cellZ = (r) => PLANT.z - PLANT.half + PLANT.cell * (r + 0.5);
export const inPlant = (p, m = 0) => Math.abs(p.x - PLANT.x) < PLANT.half - m && Math.abs(p.z - PLANT.z) < PLANT.half - m;
// one pick out of each column, so the three fuses always lie far apart
export const FUSE_SPOTS = [[[3, 0], [2, 21]], [[11, 0], [11, 22]], [[19, 0], [19, 16]]];
export const PANELS = [{ c: 0, r: 8, ry: Math.PI / 2, to: [19, 19] }, { c: 22, r: 14, ry: -Math.PI / 2, to: [3, 4] }];

export function buildPlant(level, f) {
  const M = f.mats, H = PLANT.half, C = PLANT.cell, top = PLANT.ceil, y0 = 0.15;
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.6, 3.8) }), redMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.05, 0.04) }), ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.2, 1.6) });
  const lx = (c) => -H + C * (c + 0.5);
  // floor, ceiling, girders
  P.addBox(f, M.concrete, 0, y0, 0, H * 2, 0.012, H * 2, 0, { uv: [2.4, 2.4], color: 0x8a949c });
  P.addBox(f, M.darkMetal, 0, top, 0, H * 2, 0.3, H * 2, 0, { uv: [3, 3] }); f.col.add(-H, top, -H, H, top + 0.4, H, { walk: false });
  for (let c = -18; c <= 18; c += 9) { P.addBox(f, M.darkMetal, c, top - 0.45, 0, 0.3, 0.45, H * 2, 0, { uv: [2, 2] }); }
  for (const z of [-20, -5, 5, 20]) f.batch.add(G.cyl, M.paintMetal, mat4(0, top - 0.75, z, 0, 0.34, H * 2, 0.34, 0, Math.PI / 2), { color: 0x9a5a2c });
  // inner skin of the four walls: lower band painted, hazard line above it
  for (const [x, z, sx, sz] of [[0, -H + 0.06, H * 2, 0.12], [0, H - 0.06, H * 2, 0.12], [-H + 0.06, -13.2, 0.12, 19.6], [-H + 0.06, 13.2, 0.12, 19.6], [H - 0.06, -13.2, 0.12, 19.6], [H - 0.06, 13.2, 0.12, 19.6]]) {
    P.addBox(f, M.paintMetal, x, y0, z, sx, 1.5, sz, 0, { uv: [2, 2], color: 0x3f6a66 }); P.addBox(f, M.concrete, x, 1.65, z, sx, top - 1.65, sz, 0, { uv: [3, 3] });
    P.addBox(f, M.paintMetal, x, 1.6, z, sx + 0.02, 0.12, sz + 0.02, 0, { uv: [1, 1], color: 0xe0a020 });
  }
  const run = (ch, r) => { const out = []; let a = -1; for (let c = 0; c <= 23; c++) { const on = MAP[r][c] === ch; if (on && a < 0) a = c; if (!on && a >= 0) { out.push([a, c - 1]); a = -1; } } return out; };
  const rng = f.rng, pipe = [0x9a5a2c, 0x3f6a66, 0x7a3030, 0x55606a];
  for (let r = 0; r < 23; r++) {
    const z = lx(r);
    for (const [a, b] of run('#', r)) {
      const x = (lx(a) + lx(b)) / 2, w = (b - a + 1) * C;
      P.addBox(f, M.concrete, x, y0, z, w, top - y0, C, 0, { uv: [3, 3], collide: true, walk: false });
      P.addBox(f, M.paintMetal, x, y0, z, w + 0.05, 1.5, C + 0.05, 0, { uv: [2, 2], color: 0x3f6a66 }); P.addBox(f, M.paintMetal, x, 1.6, z, w + 0.07, 0.12, C + 0.07, 0, { uv: [1, 1], color: 0xe0a020 });
    }
    for (const [a, b] of run('m', r)) {
      const x = (lx(a) + lx(b)) / 2, w = (b - a + 1) * C;
      P.addBox(f, M.darkMetal, x, y0, z, w - 0.1, 1.75, C, 0, { uv: [1.6, 1.6], collide: true, walk: false });
      P.addBox(f, M.paintMetal, x, y0 + 0.35, z, w, 0.5, C + 0.06, 0, { uv: [2, 2], color: rng.pick(pipe) });
      for (let c = a; c <= b; c++) {
        const cx = lx(c), h = rng.range(0.25, 0.55);
        f.batch.add(G.cyl, M.paintMetal, mat4(cx, 1.9 + h / 2, z, 0, 1.1, h, 1.1), { color: rng.pick(pipe) });
        f.batch.add(G.cyl, M.darkMetal, mat4(cx + 0.55, 3.4, z + 0.5, 0, 0.14, 3.1, 0.14));
        for (const s of [-1, 1]) f.batch.add(G.box, ledMat, mat4(cx + rng.range(-0.5, 0.5), 1.35, z + s * (C / 2 + 0.01), 0, 0.28, 0.06, 0.03));
      }
    }
    for (const [a, b] of run('c', r)) P.crate(f, lx(a), y0, z, 1.15, rng.range(-0.2, 0.2) * 0);
    void r;
  }
  // generator: a turbine on a plinth
  P.addBox(f, M.darkMetal, 0, y0, 0, 6, 0.7, 6, 0, { uv: [2, 2] }); f.col.add(-3, y0, -3, 3, 4.6, 3, { walk: false });
  f.batch.add(G.cyl, M.paintMetal, mat4(0, 2.2, 0, 0, 3.6, 4.4, 3.6, 0, Math.PI / 2), { color: 0xc98a2a });
  for (const x of [-2.3, 2.3]) f.batch.add(G.cyl, M.darkMetal, mat4(x, 2.2, 0, 0, 4.1, 0.5, 4.1, 0, Math.PI / 2));
  for (const z of [-1.6, 1.6]) f.batch.add(G.cyl, M.paintMetal, mat4(0, 4.5, z, 0, 0.7, 1.8, 0.7), { color: 0x9a5a2c });
  // ceiling lamps (normal power) and wall beacons (emergency power)
  const lamps = [], reds = [];
  for (const [c, r] of [[3, 4], [11, 4], [19, 4], [3, 9], [11, 8], [19, 9], [3, 14], [11, 14], [19, 14], [3, 18], [11, 19], [19, 19], [0.5, 11], [7.5, 11], [14.5, 11]]) {
    const x = -H + C * (c + 0.5), z = -H + C * (r + 0.5);
    f.batch.add(G.box, M.darkMetal, mat4(x, top - 0.5, z, 0, 0.5, 0.12, 2.2)); f.batch.add(G.box, lampMat, mat4(x, top - 0.58, z, 0, 0.3, 0.06, 2));
    lamps.push(f.pool.add(new THREE.Vector3(x, top - 1.2, z), '#d8ecff', 26, 13));
  }
  for (const [c, r] of [[3, 7], [11, 7], [19, 7], [3, 15], [11, 15], [19, 15], [0, 11], [22, 11], [11, 0], [11, 22], [0, 2], [22, 20]]) {
    const x = Math.max(-H + 0.3, Math.min(H - 0.3, lx(c))), z = Math.max(-H + 0.3, Math.min(H - 0.3, lx(r)));
    f.batch.add(G.sph, redMat, mat4(x, 3.4, z, 0, 0.36, 0.3, 0.36));
    const e = f.pool.add(new THREE.Vector3(x + (c < 1 ? 1 : c > 21 ? -1 : 0), 3.2, z + (r < 1 ? 1 : r > 21 ? -1 : r === 7 ? 1.6 : -1.6)), '#ff4a34', 17, 13); e.on = false; reds.push(e);
  }
  // street side: what this place is
  const g = { ...f };
  P.wallSign(g, -27, 6.6, 0, 1, 'SANTRAL', '#ff5a3a', 8); P.wallSign(g, -27, 5.6, 8, 1, 'GİRİLMEZ', '#ffcc33', 5);
  for (const z of [-4.4, 4.4]) P.barrier(f, -30.5, z, Math.PI / 2);
  level.plant = { lamps, reds, lampMat, redMat, ledMat };
}
