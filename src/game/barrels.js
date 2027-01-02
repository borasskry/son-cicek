// Patlayan variller: standing near the robots. Hit one and it flies where you hit it; it goes off on whatever it meets,
// robots and PAS-7 alike. No collider: bodies shove it aside, so it can never block a way.
// Playing together: whoever hits one says so, everybody sees it fly, the host decides when it goes off.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const R = 2.9, DMG = 20, UP = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z);
let geo = null, matBody = null, matGlow = null;
function assets() {
  if (geo) return;
  const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }, red = [0.5, 0.06, 0.03], dark = [0.05, 0.05, 0.055], yel = [0.75, 0.5, 0.04];
  const cyl = (r, h, y, c, r2 = r) => tint(new THREE.CylinderGeometry(r, r2, h, 18).translate(0, y, 0), c);
  geo = { body: mergeGeometries([cyl(0.29, 0.78, 0.42, red), cyl(0.315, 0.05, 0.05, dark), cyl(0.315, 0.05, 0.3, dark), cyl(0.315, 0.05, 0.57, dark), cyl(0.315, 0.05, 0.81, dark), cyl(0.298, 0.13, 0.435, yel), cyl(0.07, 0.07, 0.86, dark)]), glow: mergeGeometries([new THREE.TorusGeometry(0.2, 0.022, 6, 22).rotateX(Math.PI / 2).translate(0, 0.845, 0), new THREE.CylinderGeometry(0.302, 0.302, 0.035, 18, 1, true).translate(0, 0.435, 0)]) };
  matBody = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.38 }); matGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.9, 0.15) });
}

export class Barrels {
  constructor(g) { this.g = g; this.list = []; }
  clear() { for (const b of this.list) this.g.scene.remove(b.m); this.list = []; }
  add(p) {
    assets(); const m = new THREE.Group(); m.add(new THREE.Mesh(geo.body, matBody), new THREE.Mesh(geo.glow, matGlow)); m.children[0].castShadow = true; m.position.copy(p); this.g.scene.add(m);
    const b = { m, pos: m.position, home: p.clone(), vel: V(0, 0, 0), fuse: -1, fly: false, t: 0, dead: false, roll: 0 }; this.list.push(b); return b;
  }
  // is there room for one here? level floor at the given height, nothing overlapping, in the open
  fits(x, y, z, room = 0.9) {
    const col = this.g.level.col, gy = col.groundAt(x, z, y + 0.4, 0.3); if (!(Math.abs(gy - y) < 0.25)) return null;
    const p = V(x, gy, z); if (col.resolve(p.clone(), room > 1 ? room * 0.7 : 0.55, 1)) return null; for (const a of [0, 1.57, 3.14, 4.71]) if (!(Math.abs(col.groundAt(x + Math.sin(a) * room, z + Math.cos(a) * room, y + 0.4, 0.1) - gy) < 0.2)) return null;
    for (const b of this.list) if (b.pos.distanceTo(p) < 5) return null; for (const q of this.g.puddles.list) if (q.pos.distanceTo(p) < 3) return null; for (const f of this.g.flowers) if (f.pos.distanceTo(p) < 2.5) return null; return p;
  }
  // one beside every third robot of the level
  scatter(every = 3) {
    const g = this.g, col = g.level.col;
    g.enemies.forEach((e, i) => { if (i % every !== 1 || e.T.fly) return; for (let k = 0; k < 8; k++) { const a = i * 2.4 + k * 0.785, r = 2.8 + (k % 3) * 0.5, p = this.fits(e.pos.x + Math.sin(a) * r, e.pos.y, e.pos.z + Math.cos(a) * r); if (!p) continue; const o = e.pos.clone().setY(e.pos.y + 0.5), d = p.clone().setY(p.y + 0.5).sub(o), l = d.length(); if (col.raycast(o, d.normalize(), l, 'solid') < l) continue; this.add(p); break; } });
  }
  ring(c, n = 5, r = 8.5) { for (let i = 0; i < n; i++) { const a = i / n * 6.28 + 0.5, p = this.fits(c.x + Math.sin(a) * r, c.y, c.z + Math.cos(a) * r); if (p) this.add(p); } }
  // back in place after a death
  reset() { if (this.g.net.live) return; for (const b of this.list) { b.dead = false; b.m.visible = true; b.pos.copy(b.home); b.vel.set(0, 0, 0); b.fly = false; b.fuse = -1; b.m.rotation.set(0, 0, 0); } }
  punch(b, dir, speed = 13, by = null) { b.fly = true; b.t = 0; b.by = by; b.vel.set(dir.x * speed, 3.2, dir.z * speed); if (!by) this.tell(b, 'go', { d: [dir.x, 0, dir.z], s: speed }); this.g.audio.play('hitHeavy', b.pos); this.g.sparks.burst(b.pos.clone().setY(b.pos.y + 0.6), UP, new THREE.Color(2, 1.2, 0.4), 14, 6); }
  // ---- shared city
  tell(b, w, o = {}) { const N = this.g.net; if (N.live) N.emit({ k: 'env', w, i: this.list.indexOf(b), p: b.pos.toArray().map((v) => Math.round(v * 100) / 100), by: N.slot, ...o }); }
  heard(e, p, d, from) { // p, d: checked vectors; from: the friend, when this is the host
    const b = Number.isInteger(e.i) && this.list[e.i], N = this.g.net; if (!b || b.dead) return;
    if (e.w === 'boom') { if (!from) { b.pos.copy(p); this.boom(b, true); } } else if (from && b.pos.distanceTo(p) > 6) return;
    else if (e.w === 'go') { if (e.by !== N.slot && !b.fly) { b.pos.copy(p); this.punch(b, d.setY(0).normalize(), Math.min(17, Math.max(5, +e.s || 13)), from || true); } } else if (e.w === 'hit' && from) { b.by = from; b.fuse = 0.02; }
  }
  get used() { return this.list.flatMap((b, i) => (b.dead ? [i] : [])); }
  gone(ids) { for (const i of ids) { const b = Number.isInteger(i) && this.list[i]; if (b && !b.dead) { b.dead = true; b.m.visible = false; } } }
  // a slam, right where PAS-7 lands
  slam(pos, r) { if (!this.g.net.guest) this.blast(pos, r); else for (const b of this.list) if (!b.dead && b.pos.distanceTo(pos) < r + 0.4) this.tell(b, 'hit'); }
  // PAS-7's blow: the nearest robot in that direction draws the barrel a little
  melee(pl, atk) {
    let n = 0; const f = pl.forward();
    for (const b of this.list) {
      if (b.dead || b.fly) continue; const d = b.pos.clone().sub(pl.pos); if (Math.abs(d.y) > 1.4) continue; d.y = 0; const l = d.length() - 0.3; if (l > atk.range || (d.normalize().dot(f) < 0.2 && !atk.round)) continue;
      const dir = d.clone(); let bd = 0.75; for (const e of this.g.combat.targets()) { const q = e.pos.clone().sub(b.pos).setY(0), ql = q.length(); if (ql < 11 && ql > 0.3 && q.multiplyScalar(1 / ql).dot(d) > bd) { bd = q.dot(d); dir.copy(q); } }
      this.punch(b, dir, atk.heavy ? 17 : 13); n++; this.g.fight?.move('barrel');
    }
    return n;
  }
  orb(pos, r) { for (const b of this.list) if (!b.dead && Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < 0.35 + r && pos.y > b.pos.y - 0.1 && pos.y < b.pos.y + 1.1) { if (this.g.net.guest) this.tell(b, 'hit'); else this.boom(b); return true; } return false; }
  blast(pos, r) { if (this.g.net.guest) return; for (const b of this.list) if (!b.dead && b.fuse < 0 && b.pos.distanceTo(pos) < r + 0.4) b.fuse = 0.16; }
  boom(b, told) {
    const g = this.g, N = g.net; if (b.dead) return; if (N.guest && !told) { b.held = true; b.vel.set(0, 0, 0); return; } // wait for the host's word
    b.dead = true; b.m.visible = false; this.tell(b, 'boom'); const go = () => g.combat.blast(b.pos.clone(), R, DMG, b); if (N.host && b.by?.slot) N.as(b.by, go); else go();
  }
  update(dt) {
    const g = this.g, N = g.net, P = g.player, col = g.level.col, all = N.live ? N.bodies : [P];
    for (const b of this.list) {
      if (b.dead) continue; const far = b.pos.distanceToSquared(P.pos); b.m.visible = far < 3600; if (far > 3600 && !all.some((q) => b.pos.distanceToSquared(q.pos) < 3600)) continue;
      if (b.held) { if ((b.heldT = (b.heldT || 0) + dt) > 2) { b.held = b.fly = false; b.heldT = 0; b.m.rotation.set(0, 0, 0); } continue; }
      if (b.fuse >= 0 && (b.fuse -= dt) < 0) { this.boom(b); continue; }
      if (b.fly) {
        b.t += dt; b.vel.y -= 16 * dt; b.pos.addScaledVector(b.vel, dt); b.m.rotation.y = Math.atan2(b.vel.x, b.vel.z); b.roll += dt * 13; b.m.rotation.x = b.roll;
        if (Math.random() < 0.7) g.glow.spawn(b.pos.x, b.pos.y + 0.4, b.pos.z, 0, 0.4, 0, new THREE.Color(1.8, 0.8, 0.2), 0.35, 0.2, 1, 0);
        const gy = col.groundAt(b.pos.x, b.pos.z, b.pos.y + 0.6, 0.2); let hit = b.t > 1.1 || col.resolve(b.pos.clone(), 0.35, 0.9);
        if (b.pos.y < gy) { b.pos.y = gy; b.vel.y = Math.abs(b.vel.y) * 0.3; } if (b.pos.y < (col.killY ?? -30)) { b.dead = true; b.m.visible = false; continue; }
        for (const e of g.combat.targets()) if (Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z) < (e.radius || 0.5) + 0.45 && Math.abs(e.pos.y - b.pos.y) < 2) hit = true;
        if (hit) { if (!b.by) g.addScore(60, 'Varil!', b.pos.clone().setY(b.pos.y + 1), '#ffb06a'); this.boom(b); } continue;
      }
      if (far < 9 && P.fighting && g.state === 'play') g.fight.teach('varil', b);
      // thrown or charging robots set it off; anyone else shoves it aside
      for (const e of [...all, ...g.enemies]) {
        if (e.dead || Math.abs(e.pos.y - b.pos.y) > 1) continue; const dx = b.pos.x - e.pos.x, dz = b.pos.z - e.pos.z, l = Math.hypot(dx, dz), m = (e.radius || 0.35) + 0.3; if (l >= m) continue;
        if (e.state === 'launched' || (e.state === 'strike' && e.atk?.kind === 'charge')) { this.boom(b); break; }
        const k = (m - l) / (l || 1), p = V(b.pos.x + dx * k, b.pos.y, b.pos.z + dz * k); if (Math.abs(col.groundAt(p.x, p.z, p.y + 0.4, 0.2) - b.pos.y) < 0.3) { col.resolve(p, 0.3, 0.9); b.pos.copy(p); }
      }
    }
  }
}
