// SAKSAĞAN (Neon Çarşı). The golden flower is stolen in front of you. No yard to clear: a chase through the streets
// and gates of the market. The thief runs better than you walk, tires when pushed, throws things behind itself and
// has to be hit three times.
import * as THREE from 'three';
import { Mission, V, C } from './mission.js';
import { NavGrid } from './nav.js';
import { createRig } from '../entities/glbRig.js';
import { robotMaterials } from '../entities/robotModel.js';
import { dampAngle, angleDiff } from '../core/math.js';
import { blobShadowTexture } from '../gfx/textures.js';
import { disposeTree } from '../core/dispose.js';

const HOME = { x: -72, z: 72 };
const STOPS = [[-36, 36], [-72, 36], [-108, 36], [-36, 72], [-108, 72], [-36, 108], [-72, 108], [-108, 108], [-72, 62], [-72, 84]];
const TAUNT = ['Yavaşsın bahçıvan!', 'Çiçek bende, çiçek bende!', 'Paslı ayaklar!', 'Yakalayamazsın ki!'];

// a target for the player's punches, orbs and bombs, with the same face as an Enemy but its own brain
class Magpie {
  constructor(g, m, pos) {
    this.g = this.game = g; this.m = m; this.type = 'saksagan'; this.pos = pos.clone(); this.home = pos.clone(); this.vel = V(0, 0, 0); this.yaw = 0; this.hp = this.maxHp = 3; this.alive = true; this.dead = false; this.state = 'run'; this.radius = 0.4; this.sees = false; this.spawnIdx = null;
    this.T = { name: 'Saksağan', points: 400, mass: 1, height: 1.35, dmg: 0, ranged: true };
    const model = { chestW: 0.3, chestH: 0.28, chestD: 0.26, headR: 0.2, eyes: 2, eyeR: 0.07, eyeGap: 0.1, legLen: 0.3, armLen: 0.26, rust: 0.3, eyeColor: '#ffe14a', glowColor: '#ff6ac2', ears: true, antenna: true, backpack: true, seed: 64, base: [0.16, 0.17, 0.24] };
    this.mats = robotMaterials({ damage: 0.3, ...model }); ({ rig: this.rig, anim: this.anim } = createRig('saksagan', { haloScale: 2.6, ...model, mats: this.mats, scale: 1.05 }));
    this.root = this.rig.root; g.scene.add(this.root); // its tail feathers and the loot
    if (!this.rig.model) { const f = new THREE.MeshStandardMaterial({ color: 0x1b2038, roughness: 0.35, metalness: 0.6, side: THREE.DoubleSide }); for (const s of [-1, 0, 1]) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.6), f); q.position.set(s * 0.1, -0.08, -0.42); q.rotation.set(-0.5, s * 0.35, 0); this.rig.parts.chest.add(q); } } // (the modelled magpie has its own)
    this.loot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), new THREE.MeshBasicMaterial({ color: C(3, 2.1, 0.7) })); this.loot.position.y = 1.72; this.root.add(this.loot);
    this.em = g.pool.add(pos, '#ffd27a', 18, 9, { priority: 2 });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 })); this.shadow.rotation.x = -Math.PI / 2; g.scene.add(this.shadow);
    this.bar = { visible: false }; this.hitT = 0; this.down = 0; this.wind = 1; this.lastSeen = V(0, 0, 0);
  }
  chestPos() { return V(this.pos.x, this.pos.y + 0.85, this.pos.z); }
  setState() {} control(sec) { this.down = Math.max(this.down, Math.min(1.6, sec)); } sync() {}
  damage(n, dir) {
    if (this.dead || this.hitT > 0) return 'blocked';
    const g = this.g; this.hp--; this.hitT = 1.5; this.down = 0.95; this.path = null; if (dir) { this.vel.x = dir.x * 7; this.vel.z = dir.z * 7; }
    g.sparks.burst(this.chestPos(), V(0, 1, 0), C(2.4, 1.8, 0.7), 26, 6); g.audio.play('pickup', this.pos, 'ates'); this.m.onHit(this); return true;
  }
  update(dt) {
    const g = this.g, P = this.m.W.nearest(this.pos) || g.player, grid = this.m.grid, d = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z);
    this.hitT = Math.max(0, this.hitT - dt); this.d = d; let sp = 0, goal = null;
    if (this.down > 0) { this.down -= dt; this.vel.multiplyScalar(Math.exp(-3 * dt)); }
    else {
      // breath: pushed hard it sprints, then it has to slow down
      const close = d < 6; this.wind = Math.max(0, Math.min(1, this.wind + (close ? -0.3 : 0.14) * dt)); if (this.wind <= 0) this.tired = 2.2; this.tired = Math.max(0, (this.tired || 0) - dt);
      this.burst = Math.max(0, (this.burst || 0) - dt); sp = this.burst > 0 ? 8.6 : this.tired > 0 ? 3.9 : close ? 6.9 : d > 26 ? 0 : d > 16 ? 4.6 : 6.1;
      if (!this.path?.length || (this.re = (this.re || 0) - dt) <= 0) this.plan(P, d);
      while (this.path?.length && Math.hypot(this.path[0].x - this.pos.x, this.path[0].z - this.pos.z) < 0.6) this.path.shift();
      goal = this.path?.[0];
      if (goal && sp > 0) {
        const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, l = Math.hypot(dx, dz) || 1; this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 9, dt);
        this.vel.x += ((dx / l) * sp - this.vel.x) * Math.min(1, dt * 7); this.vel.z += ((dz / l) * sp - this.vel.z) * Math.min(1, dt * 7);
      } else { this.vel.multiplyScalar(Math.exp(-6 * dt)); this.yaw = dampAngle(this.yaw, Math.atan2(P.pos.x - this.pos.x, P.pos.z - this.pos.z), 6, dt); } // far ahead: waits and mocks
      if (d < 12 && d > 3 && sp > 5 && (this.trick = (this.trick ?? 2.5) - dt) <= 0) { this.trick = this.hp === 3 ? 5 : 3.2; this.m.trick(this); }
    }
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; g.level.col.resolve(this.pos, this.radius, 1.3);
    const gy = g.level.col.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.3, 0.3); this.pos.y = isFinite(gy) ? gy : this.pos.y;
    this.state = this.down > 0 ? 'down' : this.tired > 0 ? 'tired' : 'run'; this.present(dt);
  }
  present(dt) { // looks only: a guest's copy runs just this
    const g = this.g, hs = Math.hypot(this.vel.x, this.vel.z); if (this.net) { const P = g.player.pos; this.d = Math.hypot(P.x - this.pos.x, P.z - this.pos.z); this.tired = this.state === 'tired' ? 1 : 0; this.down = this.state === 'down' ? Math.max(0.05, (this.down || 0.95) - dt) : 0; }
    this.root.position.copy(this.pos); if (this.down > 0) this.root.position.y += Math.abs(Math.sin(this.down * 6)) * 0.12; this.root.rotation.y = this.yaw + (this.down > 0 ? this.down * 9 : 0);
    this.loot.position.y = 1.74 + Math.abs(Math.sin(g.time * 9)) * 0.1 * Math.min(1, hs / 4); this.em.pos.copy(this.pos).setY(this.pos.y + 1.8); this.shadow.position.set(this.pos.x, this.pos.y + 0.03, this.pos.z);
    this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(this.down > 0 ? 1 : 3.4);
    this.anim.update(dt, { speed: hs, onGround: true, attack: 0, hurt: this.down > 0, exhausted: this.tired > 0, tilt: this.tired > 0 ? Math.sin(g.time * 8) * 0.2 : 0 });
    if (hs > 4 && Math.random() < 0.5) g.glow.spawn(this.pos.x, this.pos.y + 1.7, this.pos.z, 0, 0.3, 0, C(1.8, 1.3, 0.4), 0.9, 0.09, 1, -0.2);
  }
  plan(P, d) { // the stop that is far from the player and not behind them
    this.re = 2.4; let best = null, bs = -1e9;
    for (const [x, z] of STOPS) { const a = Math.hypot(x - this.pos.x, z - this.pos.z); if (a < 9) continue; const q = Math.hypot(x - P.pos.x, z - P.pos.z), turn = Math.abs(angleDiff(Math.atan2(x - this.pos.x, z - this.pos.z), Math.atan2(this.pos.x - P.pos.x, this.pos.z - P.pos.z))), s = q - a * 0.35 - turn * (d < 14 ? 16 : 5) + (this.to === x * 1e3 + z ? 9 : 0); if (s > bs) { bs = s; best = [x, z]; } }
    if (!best) return; this.to = best[0] * 1e3 + best[1];
    this.path = this.m.grid.path(this.pos, { x: best[0], z: best[1] }, (x, z) => Math.max(0, 7 - Math.hypot(x - P.pos.x, z - P.pos.z)) * 1.5) || [];
  }
  dispose() { this.alive = false; this.g.scene.remove(this.root); this.g.scene.remove(this.shadow); this.g.pool.remove(this.em); disposeTree(this.root); disposeTree(this.shadow); }
}

export class Thief extends Mission {
  constructor(g, W, y) { super(g, W, y); this.s = { phase: 0, hp: 3, x: HOME.x, z: HOME.z }; this.oil = []; this.show = this.ghost(); }
  get running() { return !this.done && this.s.phase > 0 && !!this.bird && this.bird.d < 75; } set running(v) { void v; }
  get tense() { return this.running; }
  acts = [];
  puppet(d) { const b = (this.bird = new Magpie(this.g, this, V(...d.p))); b.d = 99; return b; }
  onNet(w) { const g = this.g, b = this.bird; if (this.s.phase && !w.phase) { this.show.m.visible = false; this.em0.on = false; if (this.here) g.audio.play('whooshBig'); } if (this.done && !w.done) { this.plant(V(this.s.x, this.s.gy ?? 0.15, this.s.z)); if (b && b.alive) { g.enemies = g.enemies.filter((e) => e !== b); b.dead = true; b.down = 0; delete b.net; this.leave = { b, t: 0 }; } } }
  guest(dt) { this.slip(dt); }
  slick(p) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(1.35, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x141018, roughness: 0.05, metalness: 0.7, polygonOffset: true, polygonOffsetFactor: -3 })); m.position.copy(p).setY(p.y + 0.03); this.add(m); this.oil.push({ m, t: 9 }); this.g.audio.play('land', p);
  }
  slip(dt) {
    const g = this.g; for (const o of this.oil) { o.t -= dt; o.m.scale.setScalar(Math.min(1, (9 - o.t) * 4) * Math.min(1, o.t)); for (const p of this.W.players) if (p.onGround && !p.dead && Math.hypot(p.pos.x - o.m.position.x, p.pos.z - o.m.position.z) < 1.25) { p.vel.x *= 1 - 3.5 * dt; p.vel.z *= 1 - 3.5 * dt; if (!o.hit) { o.hit = true; g.audio.play('land'); } } }
    for (const o of this.oil.filter((q) => q.t <= 0)) this.drop(o.m); this.oil = this.oil.filter((q) => q.t > 0);
  }
  ghost() { // the flower standing in the bazaar until it is taken
    const r = new THREE.Group(); r.position.set(HOME.x, 0.15, HOME.z); this.add(r); const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshBasicMaterial({ color: C(3, 2.1, 0.7) })); m.position.y = 1.1; r.add(m);
    this.mesh(r, this.g.level.mats.darkMetal, 0, 0.4, 0, 0.7, 0.8, 0.7); this.em0 = this.light(HOME.x, 1.6, HOME.z, '#ffd27a', 16, 9, { priority: 1 }); return { r, m };
  }
  spawn(pos) {
    this.grid ||= NavGrid.fromCol(this.g.level.col, -116, -29, 29, 116, { s: 1, y: 0.08, r: 0.4, slack: 0.32 });
    const b = (this.bird = new Magpie(this.g, this, pos)); b.hp = this.s.hp; this.g.enemies.push(b); return b;
  }
  steal() {
    const g = this.g, P = g.player; this.s.phase = 1; const b = this.spawn(V(HOME.x + 1.2, 0.15, HOME.z - 0.6)); b.yaw = Math.atan2(P.pos.x - b.pos.x, P.pos.z - b.pos.z); b.loot.visible = false; b.root.position.set(b.pos.x, 9, b.pos.z); b.root.rotation.y = b.yaw;
    const a = Math.atan2(P.pos.x - HOME.x, P.pos.z - HOME.z), cx = HOME.x + Math.sin(a + 0.5) * 4.6, cz = HOME.z + Math.cos(a + 0.5) * 4.6; if (!g.net.live) P.vel.set(0, 0, 0);
    this.fall = 0; this.events = { drop: () => { this.fall = 0.001; g.audio.play('whooshBig'); }, grab: () => { if (g.net.live) { this.fall = 0; b.root.position.copy(b.pos); } this.show.m.visible = false; this.em0.on = false; b.loot.visible = true; g.audio.play('pickup', null, 'yildiz'); g.glow.burst(V(HOME.x, 1.3, HOME.z), C(1.8, 1.4, 0.6), 50, 4, 1, 0.15, -1); } };
    this.scene([
      { cam: [[cx, 1.4, cz], [HOME.x, 1.2, HOME.z]], to: [[cx * 0.97 + HOME.x * 0.03, 1.5, cz * 0.97 + HOME.z * 0.03], [HOME.x + 0.5, 1.3, HOME.z]], dur: 2.1, sub: [[0.2, 'Kök Çiçeği! Kimse yok mu burada?']], event: 'drop', eventAt: 1.1 },
      { cam: [[HOME.x + Math.sin(a) * 2.9, 1.2, HOME.z + Math.cos(a) * 2.9], [b.pos.x, 1.3, b.pos.z]], to: [[HOME.x + Math.sin(a) * 2.5, 1.25, HOME.z + Math.cos(a) * 2.5], [b.pos.x, 1.35, b.pos.z]], dur: 2.6, sub: [[0.3, 'Bulan saklar, bahçıvan ağlar!', 'SAKSAĞAN'], [1.7, 'Hey! Geri getir onu!']], event: 'grab', eventAt: 0.15 },
    ], () => { b.root.position.copy(b.pos); b.loot.visible = true; g.resumePlay(); this.toast('Saksağan’ı yakala: <b>3 kez vur</b>. Koş, köşeleri kes!', 4); g.saveRun(); });
  }
  trick(b) { // things thrown over the shoulder
    const g = this.g, back = V(-Math.sin(b.yaw), 0, -Math.cos(b.yaw)), p = b.pos.clone().addScaledVector(back, 1);
    if (this.s.hp === 2 || (this.s.hp === 1 && Math.random() < 0.5)) { g.combat.telegraph(p, 1.9, 1.1, C(1.6, 0.5, 1.2)); g.after(1.1, () => { if (this.g !== g || this.gone) return; g.combat.shockwave(p, 2.1, 9, b, C(1.6, 0.4, 1.1)); g.audio.play('explode', p); }); }
    else {
      this.slick(p); g.net.emit({ k: 'ms', m: this.y.key, a: 'slick', p: p.toArray() });
    }
    if (Math.random() < 0.5) this.say(TAUNT[Math.floor(Math.random() * TAUNT.length)], 'SAKSAĞAN', 2.2);
  }
  onHit(b) {
    const g = this.g; this.s.hp = b.hp; g.addScore(120, 'Yakaladın!', b.chestPos());
    if (b.hp > 0) { this.say(b.hp === 2 ? 'Ay! Kanadım! Tüylerime dikkat!' : 'Tamam tamam, bu acıdı!', 'SAKSAĞAN', 2.6); this.toast(b.hp === 2 ? 'Bir! Artık arkasına <b>patlayan</b> bir şeyler atıyor' : 'İki! Bir vuruş daha', 2.6); b.wind = 1; b.tired = 0; b.burst = 3.2; return; }
    b.dead = true; this.s.phase = 2; g.enemies = g.enemies.filter((e) => e !== b); g.hitStop(0.16); g.camera.addShake(0.4);
    const p = b.pos.clone(); g.glow.burst(p.clone().setY(p.y + 1), C(1.8, 1.4, 0.6), 70, 5, 1.2, 0.16, -1); this.plant(p); this.leave = { b, t: 0 };
    this.say('Al, al! Zaten parlıyordu, uyutmuyordu beni.', 'SAKSAĞAN', 4); this.finish();
  }
  plant(p) { // the flower takes root where the thief dropped it
    const k = this.y.kok, W = this.W; k.pos.copy(p); k.root.position.copy(p); k.emitter.pos.set(p.x, p.y + 1, p.z); this.s.x = p.x; this.s.z = p.z; this.s.gy = p.y; this.y.cage?.position.copy(p).setY(p.y + 1.3); this.y.beam?.position.set(p.x, p.y + 30, p.z); void W;
  }
  ambient(dt) {
    const g = this.g; if (this.fall > 0 && this.bird) { this.fall += dt; const b = this.bird; b.root.position.y = Math.max(0.15, 9 - 16 * this.fall * this.fall); b.anim.update(dt, { speed: 0, onGround: b.root.position.y < 0.2, vy: -6, attack: 0 }); if (g.state === 'play') this.fall = 0; }
    this.show.m.position.y = 1.1 + Math.sin(g.time * 2) * 0.08; const away = this.y.taken || this.s.phase > 0; if (away) { this.show.m.visible = false; this.em0.on = false; }
    if (this.y.beam && this.bird && !this.done) this.y.beam.position.set(this.bird.pos.x, 30, this.bird.pos.z); if (this.y.cage && !this.done) this.y.cage.visible = !away;
    if (this.leave) { const q = this.leave, b = q.b; q.t += dt; b.root.position.y = b.pos.y + Math.max(0, q.t - 1.2) ** 2 * 7; b.root.rotation.y += dt * 2; b.loot.visible = false; b.anim.update(dt, { speed: 0, onGround: q.t < 1.2, vy: 5, attack: 0 }); if (q.t > 3.4) { b.dispose(); this.leave = null; } }
  }
  get lingers() { return !!this.leave; }
  update(dt) {
    if (this.done) return; const g = this.g, s = this.s;
    if (s.phase === 0) { if (this.W.anyPlayer((p) => p.onGround && Math.hypot(p.pos.x - HOME.x, p.pos.z - HOME.z) < 11.5 && g.level.col.raycast(V(p.pos.x, 1.3, p.pos.z), V(HOME.x - p.pos.x, 0, HOME.z - p.pos.z).normalize(), 20, 'cam') > Math.hypot(HOME.x - p.pos.x, HOME.z - p.pos.z) - 1.4)) this.steal(); return; }
    if (!this.bird) this.spawn(V(s.x, 0.15, s.z)); const b = this.bird; s.x = b.pos.x; s.z = b.pos.z;
    this.slip(dt);
    if (this.running) this.W.hud.set(this, { label: b.tired > 0 ? 'Nefesi kesildi: VUR!' : b.d > 26 ? 'Saksağan seni bekliyor' : 'Saksağan kaçıyor', color: b.tired > 0 ? '#8dff8a' : '#ffd27a', pips: [0, 1, 2].map((i) => (i < 3 - b.hp ? 1 : 0)), bar: b.wind });
  }
  objective() { return this.s.phase ? `Saksağan’ı yakala: <b>${3 - this.s.hp}/3</b> vuruş` : 'Çarşının ortasındaki <b>Kök Çiçeği</b>ni al'; }
  target() { return this.bird && !this.done ? this.bird.pos : null; }
  icons() { return this.bird && !this.done ? [{ x: this.bird.pos.x, z: this.bird.pos.z, c: '#ff6ac2', r: 5 }] : []; }
  onRespawn() { if (this.bird && !this.done) { this.bird.wind = 1; this.bird.down = 0; } }
  restore(s) { super.restore(s); if (this.done) { this.show.m.visible = false; this.plant(V(this.s.x, this.s.gy ?? 0.15, this.s.z)); } }
  dispose() { this.gone = true; if (this.bird && !this.bird.dead) { this.g.enemies = this.g.enemies.filter((e) => e !== this.bird); this.bird.dispose(); } this.leave?.b.dispose(); super.dispose(); }
}
