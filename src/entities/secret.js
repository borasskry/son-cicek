import * as THREE from 'three';
import { Flower } from './flower.js';
import { sizedBox, levelBoxMat } from '../world/parkour.js';

// One hidden spot per level, holding a secret flower (does not count toward the level's flower total).
//  alley: one of the street's dark alley gaps (normally sealed by an invisible wall) is opened behind a
//         rotten barricade that breaks under a melee hit; violet light leaks through the slats as a hint
//  ledge: extra walkable boxes (crate steps, scaffold, balcony) off the main path
const _V = new THREE.Vector3();
export class SecretArea {
  constructor(game, def) {
    this.game = game; this.def = def; this.meshes = []; this.pieces = []; this.cols = []; this.hinted = false; this.broken = false;
    this.mats = {
      crate: new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.85, metalness: 0.05 }),
      plank: new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.45, metalness: 0.75 }),
      floor: new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.6, metalness: 0.1 }),
      glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.9, 2.4) }),
    };
    this.geo = new THREE.BoxGeometry(1, 1, 1);
    let fp;
    if (def.kind === 'alley') fp = this.buildAlley(def);
    else fp = this.buildLedge(def);
    this.flowerPos = fp;
    this.em = game.pool.add(def.light ? new THREE.Vector3(...def.light) : fp.clone().setY(fp.y + 1.2), '#b77bff', 5, 6);
  }
  box(x, y, z, sx, sy, sz, mat, { collide = true, ry = 0, list = this.meshes } = {}) {
    // level-textured boxes (crate rust / dark metal) get their own size-scaled UVs; glow/plain ones share a unit cube
    const lvl = mat === this.game.level.mats?.crate || mat === this.game.level.mats?.darkMetal;
    const m = new THREE.Mesh(lvl ? sizedBox(sx, sy, sz) : this.geo, mat); if (!lvl) m.scale.set(sx, sy, sz); m.position.set(x, y + sy / 2, z); m.rotation.y = ry;
    if (lvl) m.userData.ownGeo = true;
    m.castShadow = false; this.game.scene.add(m); list.push(m);
    if (collide) this.cols.push(this.game.level.col.addCentered(x, y, z, sx, sy, sz));
    return m;
  }
  buildAlley(def) {
    const L = this.game.level, al = (L.alleys || []).filter((a) => !def.s || a.s === def.s).sort((a, b) => Math.abs(a.z - def.z) - Math.abs(b.z - def.z))[0];
    if (!al) return this.buildLedge({ boxes: [], flower: [def.s * 7.6, 0.15, def.z] });
    this.alley = al; const s = al.s, bx = al.bx, z = al.z, gw = al.gw;
    al.block.active = false;
    // floor (the sidewalk stops at the building line)
    if (!al.paved) this.box(s * (bx + al.depth / 2), -0.03, z, al.depth, 0.18, gw, this.mats.floor);
    // a dead end: crates, a bin and a scrawled flower on the back wall
    this.box(s * (bx + 7.2), 0.15, z + gw / 2 - 0.6, 1, 1, 1, this.mats.crate);
    this.box(s * (bx + 6.9), 0.15, z - gw / 2 + 0.5, 0.7, 0.9, 0.7, this.mats.metal);
    const tag = this.box(s * (bx + 7.95), 1.6, z, 0.02, 0.9, 0.9, this.mats.glow, { collide: false }); tag.rotation.x = Math.PI / 4;
    // barricade across the mouth
    this.bar = { x: s * (bx + 0.45), z };
    const P = this.pieces;
    for (const dz of [-1.05, 0, 1.05]) this.box(s * (bx + 0.5), 0.15, z + dz, 0.95, 0.95, 0.95, this.mats.crate, { collide: false, list: P, ry: dz * 0.12 });
    for (const dz of [-0.55, 0.55]) this.box(s * (bx + 0.5), 1.1, z + dz, 0.9, 0.85, 0.9, this.mats.crate, { collide: false, list: P, ry: -dz * 0.2 });
    for (const [y, r] of [[0.7, 0.35], [1.5, -0.3], [2.1, 0.15]]) { const m = this.box(s * (bx + 0.08), y, z, 0.06, 0.18, gw + 0.2, this.mats.plank, { collide: false, list: P }); m.rotation.x = r; }
    this.barCol = this.game.level.col.add(s > 0 ? bx : -bx - 1, 0, z - gw / 2, s > 0 ? bx + 1 : -bx, 3, z + gw / 2);
    this.cols.push(this.barCol);
    return new THREE.Vector3(s * (bx + 5.6), 0.15, z);
  }
  buildLedge(def) {
    for (const [x, y, z, sx, sy, sz, kind] of def.boxes || []) this.box(x, y, z, sx, sy, sz, levelBoxMat(this.game.level, kind), { collide: kind !== 'deco' });
    return new THREE.Vector3(...def.flower);
  }
  spawnFlower() {
    const g = this.game, f = new Flower(g, 'gizli', this.flowerPos.clone());
    f.extra = true; f.secret = true; g.flowers.push(f); this.flower = f;
    return f;
  }
  // melee / slam reached the barricade?
  hit(pos, range) {
    if (!this.bar || this.broken) return false;
    const d = Math.hypot(pos.x - this.bar.x, pos.z - this.bar.z);
    if (d > range + 1.3) return false;
    this.breakBarricade();
    return true;
  }
  breakBarricade(silent = false) {
    if (this.broken || !this.bar) return; this.broken = true;
    this.barCol.active = false;
    const g = this.game, s = this.alley.s;
    if (silent) { for (const m of this.pieces) { g.scene.remove(m); } this.pieces = []; return; }
    for (const m of this.pieces) m.userData.v = new THREE.Vector3(s * (2 + Math.random() * 3), 2 + Math.random() * 3, (Math.random() - 0.5) * 4), m.userData.w = (Math.random() - 0.5) * 8;
    this.breakT = 1.4;
    const c = new THREE.Vector3(this.bar.x, 1, this.bar.z);
    g.sparks.burst(c, new THREE.Vector3(s, 0.6, 0), new THREE.Color(1.4, 0.8, 0.4), 22, 6);
    g.glow.burst(c, new THREE.Color(1.2, 0.6, 2.0), 24, 3, 0.6, 0.1, -1);
    g.camera.addShake(0.3); g.audio.play('shieldBreak');
    g.ui.toast('Gizli bir geçit! Mor ışığın kaynağını bul.', 3);
  }
  update(dt) {
    const g = this.game, p = g.player;
    if (this.bar && !this.broken && !this.hinted && Math.hypot(p.pos.x - this.bar.x, p.pos.z - this.bar.z) < 3.4) {
      this.hinted = true; g.ui.toast('Barikatın ardından mor bir ışık sızıyor… <b>saldırıyla</b> kır', 3.2);
    }
    // ledges have no barricade to notice: a one-time nudge when the player passes close by
    if (!this.bar && !this.hinted && this.flower?.alive && Math.hypot(p.pos.x - this.flowerPos.x, p.pos.z - this.flowerPos.z) < 7.5) {
      this.hinted = true; g.ui.toast('Yukarıdan/yandan mor bir ışık süzülüyor… etrafına bak', 3.2);
    }
    if (this.breakT > 0) {
      this.breakT -= dt;
      for (const m of this.pieces) { const v = m.userData.v; v.y -= 14 * dt; m.position.addScaledVector(v, dt); m.rotation.z += m.userData.w * dt; if (m.position.y < 0.2) { m.position.y = 0.2; v.multiplyScalar(0.5); v.y = Math.abs(v.y) * 0.3; } }
      if (this.breakT <= 0) { for (const m of this.pieces) g.scene.remove(m); this.pieces = []; }
    }
    if (this.em && this.flower && !this.flower.alive) { g.pool.remove(this.em); this.em = null; }
  }
  dispose() {
    const g = this.game;
    for (const m of [...this.meshes, ...this.pieces]) { g.scene.remove(m); if (m.userData.ownGeo) m.geometry.dispose(); }
    for (const b of this.cols) b.active = false;
    if (this.em) g.pool.remove(this.em);
    this.geo.dispose(); for (const m of Object.values(this.mats)) m.dispose();
    this.meshes = []; this.pieces = [];
  }
}
