// Optional parkour route: a short run of crates, scaffold planks and a top platform off the main path,
// with a bonus flower (extra: not part of the level's flower total) at the end. Data in levels.js:
//   parkour: { boxes: [[x, yBottom, z, sx, sy, sz, kind], ...], reward: [type, x, y, z], light: [x, y, z] }
// kind: 'crate' | 'plank' | 'metal' (walkable) | 'deco' (visual support post, no collision)
import * as THREE from 'three';
import { Flower } from '../entities/flower.js';

export class Parkour {
  constructor(game, def) {
    this.game = game; this.def = def; this.meshes = []; this.cols = [];
    this.mats = {
      crate: new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.85, metalness: 0.05 }),
      plank: new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.45, metalness: 0.75 }),
    };
    this.geo = new THREE.BoxGeometry(1, 1, 1);
    for (const [x, y, z, sx, sy, sz, kind] of def.boxes || []) {
      const m = new THREE.Mesh(this.geo, this.mats[kind === 'deco' ? 'metal' : kind] || this.mats.metal);
      m.scale.set(sx, sy, sz); m.position.set(x, y + sy / 2, z); game.scene.add(m); this.meshes.push(m);
      if (kind !== 'deco') this.cols.push(game.level.col.addCentered(x, y, z, sx, sy, sz));
    }
    const [type, fx, fy, fz] = def.reward;
    this.rewardPos = new THREE.Vector3(fx, fy, fz);
    const f = new Flower(game, type, this.rewardPos.clone()); f.extra = true; f.parkour = true; game.flowers.push(f); this.flower = f;
    this.em = game.pool.add(new THREE.Vector3(...(def.light || [fx, fy + 1.3, fz])), '#ffd27a', 3.5, 5);
    this.hinted = false;
  }
  update() {
    const g = this.game, P = g.player, b0 = this.def.boxes[0];
    if (!this.hinted && this.flower.alive && Math.hypot(P.pos.x - b0[0], P.pos.z - b0[2]) < 4) {
      this.hinted = true; g.ui.toast('İskeleye tırman — yukarıda bir çiçek parlıyor', 3);
    }
    if (this.flower && !this.flower.alive && !this.done) { this.done = true; g.ui.toast('<b>Parkur tamam!</b> Yıldız Çiçeği senin', 2.6); if (this.em) { g.pool.remove(this.em); this.em = null; } }
  }
  dispose() {
    const g = this.game;
    for (const m of this.meshes) g.scene.remove(m);
    for (const c of this.cols) c.active = false;
    if (this.em) g.pool.remove(this.em);
    this.geo.dispose(); for (const m of Object.values(this.mats)) m.dispose();
    this.meshes = []; this.cols = [];
  }
}
