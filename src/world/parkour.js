// Optional parkour route: a short run of crates, scaffold planks and a top platform off the main path,
// with a bonus flower (extra: not part of the level's flower total) at the end. Data in levels.js:
//   parkour: { boxes: [[x, yBottom, z, sx, sy, sz, kind], ...], reward: [type, x, y, z], light: [x, y, z] }
// kind: 'crate' | 'plank' | 'metal' (walkable) | 'deco' (visual support post, no collision)
// Boxes use the level's own textured materials (crate rust / dark wet metal), so they sit in the street
// like the procedural props; UVs are scaled by size so long planks do not stretch the texture.
import * as THREE from 'three';
import { Flower } from '../entities/flower.js';

export function sizedBox(sx, sy, sz, tile = 1) {
  const g = new THREE.BoxGeometry(sx, sy, sz), uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const [u, v] = ax > 0.5 ? [sz, sy] : ay > 0.5 ? [sx, sz] : [sx, sy];
    uv.setXY(i, uv.getX(i) * u * tile, uv.getY(i) * v * tile);
  }
  return g;
}
export function levelBoxMat(level, kind) {
  const M = level.mats;
  return kind === 'crate' || kind === 'plank' ? M.crate : M.darkMetal;
}

export class Parkour {
  constructor(game, def) {
    this.game = game; this.def = def; this.meshes = []; this.cols = [];
    for (const [x, y, z, sx, sy, sz, kind] of def.boxes || []) {
      const m = new THREE.Mesh(sizedBox(sx, sy, sz), levelBoxMat(game.level, kind));
      m.position.set(x, y + sy / 2, z); game.scene.add(m); this.meshes.push(m);
      if (kind !== 'deco') this.cols.push(game.level.col.addCentered(x, y, z, sx, sy, sz));
    }
    // warm work lamp strip along the top platform edge: reads as a destination from the street
    const top = (def.boxes || []).filter((b) => b[6] !== 'deco').reduce((a, b) => (b[1] + b[4] > a[1] + a[4] ? b : a), def.boxes[0]);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, top[5] * 0.92), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.7, 1.3) }));
    strip.position.set(top[0] + top[3] / 2 - 0.04, top[1] + top[4] + 0.05, top[2]); game.scene.add(strip); this.meshes.push(strip); this.strip = strip;
    // the same warm strip under each plank: the route reads as a lit path in the dark
    for (const bx of (def.boxes || []).filter((q) => q[6] === 'plank' || q[6] === 'metal')) {
      if (bx === top) continue;
      const s2 = new THREE.Mesh(strip.geometry, strip.material); s2.scale.z = bx[5] / top[5];
      s2.position.set(bx[0] + bx[3] / 2 - 0.04, bx[1] - 0.04, bx[2]); game.scene.add(s2); this.meshes.push(s2);
    }
    this.mid = game.pool.add(new THREE.Vector3(top[0] + 1.2, top[1] - 0.5, (def.boxes[0][2] + top[2]) / 2), '#ffb46a', 5, 7, { priority: 2 });
    const [type, fx, fy, fz] = def.reward;
    this.rewardPos = new THREE.Vector3(fx, fy, fz);
    const f = new Flower(game, type, this.rewardPos.clone()); f.extra = true; f.parkour = true; game.flowers.push(f); this.flower = f;
    this.em = game.pool.add(new THREE.Vector3(...(def.light || [fx, fy + 1.3, fz])), '#ffd27a', 6, 6, { priority: 2 });
    this.hinted = false;
  }
  update() {
    const g = this.game, P = g.player, b0 = this.def.boxes[0];
    if (!this.hinted && this.flower.alive && Math.hypot(P.pos.x - b0[0], P.pos.z - b0[2]) < 4) {
      this.hinted = true; g.ui.toast('İskeleye tırman — yukarıda bir çiçek parlıyor', 3);
    }
    if (this.flower && !this.flower.alive && !this.done) {
      this.done = true; g.ui.toast('<b>Parkur tamam!</b> Yıldız Çiçeği senin', 2.6);
      if (this.em) { g.pool.remove(this.em); this.em = null; }
      this.strip.material.color.setRGB(0.6, 0.45, 0.25);
    }
  }
  dispose() {
    const g = this.game;
    for (const m of this.meshes) { g.scene.remove(m); if (m.geometry !== this.strip?.geometry) m.geometry.dispose(); }
    this.strip?.geometry.dispose(); if (this.mid) g.pool.remove(this.mid);
    this.strip?.material.dispose(); // the box materials are the level's shared ones
    for (const c of this.cols) c.active = false;
    if (this.em) g.pool.remove(this.em);
    this.meshes = []; this.cols = [];
  }
}
