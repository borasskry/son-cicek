// Rooftops and final plaza layouts.
import * as THREE from 'three';
import { mat4, worldUV } from './batch.js';
import * as P from './props.js';
import { neonSignTexture, glowTexture } from '../gfx/textures.js';
import { HeartTree } from './tree.js';

function cityLightsBelow(level, rng, area, y0 = -70, y1 = -25, n = 1400) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const pal = [new THREE.Color('#ffb46b'), new THREE.Color('#7fe0ff'), new THREE.Color('#ff5fd0'), new THREE.Color('#ffd27a')];
  for (let i = 0; i < n; i++) {
    pos.set([rng.range(area[0], area[1]), rng.range(y0, y1), rng.range(area[2], area[3])], i * 3);
    const c = rng.pick(pal); col.set([c.r * 2, c.g * 2, c.b * 2], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 0.8, map: glowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  const pts = new THREE.Points(g, m); level.group.add(pts);
}

function billboard(level, B, x, y, z, ry, word, color, w = 6) {
  const tex = neonSignTexture(word, color, { vertical: false });
  const h = w / tex.userData.aspect;
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.4, 2.4, 2.4), side: THREE.DoubleSide });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); p.position.set(x, y + h / 2, z); p.rotation.y = ry; level.group.add(p);
  B.batch.add(P.PROP_GEO.box, B.mats.darkMetal, mat4(x, y / 2, z, ry, 0.15, y, 0.15));
  const em = B.pool.add(new THREE.Vector3(x, y + h / 2, z).add(new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)).multiplyScalar(1.5)), color, 22, 13, { flicker: B.rng.chance(0.3) ? 0.4 : 0 });
  level.signs.push({ mat, em, base: 2.4, flicker: em.flicker });
}

export function buildRoofs(level, B) {
  const d = level.def, M = level.mats, rng = B.rng, th = level.theme;
  const roofs = d.roofs; // [cx, zStart, len, width]
  let zmin = 0, zmax = 0;
  roofs.forEach(([cx, zs, len, w], idx) => {
    const ze = zs - len, cz = (zs + ze) / 2; zmin = Math.min(zmin, ze); zmax = Math.max(zmax, zs);
    const vari = rng.int(0, 3);
    P.addBox(B, M.facades[vari], cx, -60, cz, w, 60, len, 0, { uv: [8, 16] });
    B.col.add(cx - w / 2, -60, ze, cx + w / 2, 0, zs);
    const top = new THREE.BoxGeometry(w, 0.06, len); top.translate(cx, -0.02, cz); worldUV(top, 3, 3);
    const tm = new THREE.Mesh(top, M.roofTop); level.group.add(tm); level.ctx.refl.hidden.push(tm);
    // parapets on long sides
    for (const s of [-1, 1]) P.addBox(B, M.concrete, cx + s * (w / 2 - 0.15), 0, cz, 0.3, 0.6, len, 0, { collide: true, uv: [2, 2] });
    // edge trims glow at gap ends
    for (const ez of [zs, ze]) B.batch.add(P.PROP_GEO.box, M.trim, mat4(cx, 0.03, ez, 0, w, 0.03, 0.06), { color: '#ff3fb4' });
    // clutter
    const n = Math.floor(len / 6);
    for (let k = 0; k < n; k++) {
      const z = zs - 3 - k * (len - 6) / Math.max(1, n - 1 || 1), side = rng.sign(), x = cx + side * (w / 2 - 1.6);
      if (level._reserved(x, z, 2)) continue;
      const t = rng.next();
      if (t < 0.35) P.addBox(B, M.paintMetal, x, 0, z, 1.3, 1.0, 1.4, 0, { collide: true, color: 0x6a6e74 });
      else if (t < 0.55) { // water tank on legs (platform)
        for (const [lx, lz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) B.batch.add(P.PROP_GEO.box, M.darkMetal, mat4(x + lx, 0.8, z + lz, 0, 0.1, 1.6, 0.1));
        B.batch.add(P.PROP_GEO.cyl, M.paintMetal, mat4(x, 2.4, z, 0, 2.0, 1.6, 2.0), { color: 0x4a3a2a });
        B.col.addCentered(x, 1.6, z, 1.9, 1.6, 1.9);
      } else if (t < 0.75) { // antenna
        B.batch.add(P.PROP_GEO.cyl, M.darkMetal, mat4(x, 3, z, 0, 0.08, 6, 0.08));
        B.batch.add(P.PROP_GEO.box, M.trim, mat4(x, 6.05, z, 0, 0.15, 0.15, 0.15), { color: '#ff2020' });
      } else P.addBox(B, M.facades[2], x, 0, z, 2.4, 2.4, 2.6, 0, { collide: true, uv: [8, 16] });
    }
    if (idx % 2 === 1) billboard(level, B, cx + rng.sign() * (w / 2 - 0.5), 3.5, cz, rng.chance(0.5) ? 0.3 : -0.3, rng.pick(th.words), rng.pick(th.neon), 7);
    if (idx % 2 === 0) P.lampPost(B, cx + (w / 2 - 0.6), cz, 1, th.lamp);
  });
  // towers around and below
  for (let i = 0; i < 60; i++) {
    const s = rng.sign(), x = s * rng.range(16, 90), z = rng.range(zmin - 60, zmax + 30), w = rng.range(10, 22), h = rng.range(20, 110);
    P.addBox(B, M.farFacades[i % 2], x, -70, z, w, h + 70 - 40, w, 0, { uv: [8, 16] });
    if (rng.chance(0.35)) B.batch.add(P.PROP_GEO.box, M.trim, mat4(x, h - 40 - 70 + 70, z, 0, w + 0.2, 0.25, w + 0.2), { color: rng.pick(th.neon) });
  }
  for (let i = 0; i < 6; i++) { const x = rng.range(-30, 30), z = zmin - rng.range(30, 70), h = rng.range(40, 120); P.addBox(B, M.farFacades[i % 2], x, -70, z, 20, h + 70, 20, 0, { uv: [8, 16] }); }
  cityLightsBelow(level, rng, [-80, 80, zmin - 80, zmax + 40]);
  level.col.killY = -9;
  const fc = M.fogCard;
  for (let z = zmax - 10; z > zmin; z -= 26) { const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), fc); m.position.set(0, -6, z); level.group.add(m); }
  level.bounds = { z0: zmax, z1: zmin };
}

export function buildPlaza(level, B) {
  const d = level.def, M = level.mats, rng = B.rng, th = level.theme;
  const C = new THREE.Vector3(d.center.x, 0, d.center.z), R = d.radius;
  const z0 = 14, zc = C.z + R;  // corridor from z0 to plaza edge
  // corridor ground + plaza ground
  const cor = new THREE.PlaneGeometry(12, z0 - zc + 4); cor.rotateX(-Math.PI / 2); cor.translate(0, 0, (z0 + zc) / 2 - 2); worldUV(cor, 7, 7);
  const cm = new THREE.Mesh(cor, M.ground); level.group.add(cm); level.ctx.refl.hidden.push(cm);
  const pg = new THREE.CircleGeometry(R + 6, 64); pg.rotateX(-Math.PI / 2); pg.translate(C.x, 0.005, C.z); worldUV(pg, 3, 3);
  const pm = new THREE.Mesh(pg, M.sidewalk); level.group.add(pm); level.ctx.refl.hidden.push(pm);
  B.col.add(-6, -1, zc - 4, 6, 0, z0);
  B.col.add(C.x - R - 8, -1, C.z - R - 8, C.x + R + 8, 0, C.z + R + 8);
  // corridor buildings
  for (const s of [-1, 1]) {
    let z = z0;
    while (z > zc + 2) { const w = rng.range(7, 11), h = rng.range(16, 32); P.addBox(B, M.facades[rng.int(0, 3)], s * 12, 0, z - w / 2, 12, h, w, 0, { uv: [8, 16], collide: true }); if (rng.chance(0.7)) P.verticalSign(B, s * 5.25, rng.range(4, 7), z - w / 2, s, rng.pick(th.vwords), rng.pick(th.neon)); z -= w; }
  }
  P.addBox(B, M.facades[2], 0, 0, z0 + 6, 26, 30, 10, 0, { uv: [8, 16], collide: true });
  // ring of buildings around the plaza (gap at entry)
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2; // a=0 -> +z (entry)
    if (Math.abs(Math.sin(a / 2)) < 0.2) continue;
    const r = R + 7, x = C.x + Math.sin(a) * r, z = C.z + Math.cos(a) * r, h = rng.range(22, 48), w = 2 * Math.PI * r / N + 1;
    P.addBox(B, M.facades[i % 4], x, 0, z, w, h, 10, a, { uv: [8, 16] });
    B.col.addCentered(x, 0, z, 9, h, 9);
    if (i % 2) billboard(level, B, C.x + Math.sin(a) * (R + 1.5), 6, C.z + Math.cos(a) * (R + 1.5), a + Math.PI, rng.pick(th.words), rng.pick(th.neon), 6);
  }
  for (let i = 0; i < 30; i++) { const a = rng.range(0, Math.PI * 2), r = rng.range(R + 25, R + 70), h = rng.range(50, 130); P.addBox(B, M.farFacades[i % 2], C.x + Math.sin(a) * r, 0, C.z + Math.cos(a) * r, 18, h, 18, a, { uv: [8, 16] }); }
  // lamps around the plaza
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.31, r = R - 1.5;
    P.lampPost(B, C.x + Math.sin(a) * r, C.z + Math.cos(a) * r, Math.sin(a) > 0 ? 1 : -1, th.lamp);
  }
  // fountain ring + benches
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, r = 8.5;
    if (Math.abs(Math.sin(a / 2)) < 0.12) continue;
    P.addBox(B, M.concrete, C.x + Math.sin(a) * r, 0, C.z + Math.cos(a) * r, 2.3, 0.5, 0.5, a, { uv: [2, 2] });
  }
  // heart tree
  const tree = new HeartTree(C);
  level.group.add(tree.root); level.tree = tree;
  B.col.addCentered(C.x, 0, C.z, 4.2, 14, 4.2);
  level.treeEmitter = B.pool.add(new THREE.Vector3(C.x, 4, C.z + 3), '#7dff3a', 30, 22, { priority: 1 });
  level.updaters.push((dt) => tree.update(dt));
  const fc = M.fogCard;
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(50, 18), fc); m.position.set(C.x, 7, C.z + 20 - i * 14); level.group.add(m); }
  level.bounds = { z0, z1: C.z - R };
}
