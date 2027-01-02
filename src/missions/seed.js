// SON TOHUM (Sera Mahallesi). PAS-7 is a gardener: plant the last seed and keep it alive. Rust bugs come in through
// the four doors in waves and only want the plant. Sprinkler turrets help if somebody runs over and opens them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Mission, V, C } from './mission.js';
import { HALL, TURRETS } from '../world/garden.js';
import { loose } from '../world/propkit.js';
import { dampAngle } from '../core/math.js';

const DOORS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const WAVES = [{ n: 6, doors: 1, gap: 1.3 }, { n: 9, doors: 2, gap: 1.15 }, { n: 12, doors: 4, gap: 0.95, big: 2 }];

const r1 = (v) => Math.round(v * 10) / 10;
let BUG = null;
function bugGeo() {
  if (BUG) return BUG; const parts = [], put = (g, c, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => { g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz))); const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g); };
  const S = () => new THREE.SphereGeometry(0.5, 14, 9);
  put(S(), 0x9a4a22, 0, 0.3, -0.08, 0.72, 0.46, 0.86); put(S(), 0x6a2f16, 0, 0.37, -0.1, 0.5, 0.42, 0.9); put(S(), 0x2a2624, 0, 0.26, 0.4, 0.4, 0.3, 0.36);
  for (const s of [-1, 1]) { put(new THREE.BoxGeometry(1, 1, 1), 0x3a3430, s * 0.12, 0.2, 0.62, 0.05, 0.05, 0.26, 0, -s * 0.5); for (let i = 0; i < 3; i++) { const z = (i - 1) * 0.26; put(new THREE.BoxGeometry(1, 1, 1), 0x3a3430, s * 0.42, 0.28, z, 0.36, 0.05, 0.06, 0, s * (1 - i) * 0.4, s * 0.35); put(new THREE.BoxGeometry(1, 1, 1), 0x3a3430, s * 0.6, 0.13, z * 1.2, 0.05, 0.3, 0.05, 0, 0, s * 0.25); } }
  return (BUG = mergeGeometries(parts.map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; })));
}
const bugMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.45 }), eyeGeo = new THREE.SphereGeometry(0.055, 8, 6), eyeMat = new THREE.MeshBasicMaterial({ color: C(1.2, 3, 0.4) });
const glowMat = new THREE.MeshBasicMaterial({ color: C(1.6, 2.6, 0.4) }), KIT = {};
const bugKit = (big) => (KIT[big] ??= loose('bocek', big ? 0x8a2418 : 0xc8783a)); // the modelled beetle; without its file the shapes above

class Bug { // duck-typed like an Enemy so every weapon works on it
  constructor(g, m, pos, big) {
    this.g = this.game = g; this.m = m; this.type = 'bocek'; this.big = big; this.pos = pos.clone(); this.home = pos.clone(); this.vel = V(0, 0, 0); this.yaw = Math.atan2(HALL.x - pos.x, HALL.z - pos.z); this.hp = this.maxHp = big ? 110 : 18; this.alive = true; this.dead = false; this.state = 'chase'; this.radius = big ? 0.75 : 0.42; this.spawnIdx = null; this.sees = true;
    this.T = { name: big ? 'Ana Böcek' : 'Pas Böceği', points: big ? 250 : 40, mass: big ? 3 : 0.7, height: big ? 1.3 : 0.6, dmg: big ? 12 : 6 }; this.root = new THREE.Group(); const K = bugKit(!!big), b = (this.body = K ? new THREE.Mesh(K.geo, K.mat) : new THREE.Mesh(bugGeo(), bugMat)); this.root.add(b); if (K) b.add(new THREE.Mesh(K.eye, eyeMat), new THREE.Mesh(K.glow, glowMat)); else for (const s of [-1, 1]) { const e = new THREE.Mesh(eyeGeo, eyeMat); e.position.set(s * 0.11, 0.33, 0.53); b.add(e); } this.root.scale.setScalar(big ? 2 : 0.95 + Math.random() * 0.25); b.castShadow = true; g.scene.add(this.root);
    this.shadow = new THREE.Object3D(); g.scene.add(this.shadow); this.bar = { visible: false }; this.lastSeen = V(0, 0, 0); this.ph = Math.random() * 6; this.slow = 0; this.cd = 1; this.flash = 0;
  }
  chestPos() { return V(this.pos.x, this.pos.y + (this.big ? 0.7 : 0.35), this.pos.z); } setState() {} sync() { this.root.position.copy(this.pos); }
  control(s, f) { this.ctl = Math.max(this.ctl || 0, s); this.frozen = f; }
  damage(n, dir, knock = 3) { if (this.dead) return; this.hp -= n; this.flash = 1; if (dir) { const k = knock / this.T.mass; this.vel.x += dir.x * k; this.vel.z += dir.z * k; if (!this.big) this.vel.y = 2.6; } if (this.hp <= 0) this.die(); return true; }
  die() { const g = this.g; this.dead = true; this.alive = false; g.sparks.burst(this.chestPos(), V(0, 1, 0), C(2, 1.1, 0.4), this.big ? 50 : 16, 6); g.glow.burst(this.chestPos(), C(0.7, 1.6, 0.3), this.big ? 40 : 10, 3, 0.5, 0.16, 0); g.audio.play(this.big ? 'explode' : 'hit', this.pos, 3); g.onEnemyKilled(this); g.stopT = Math.min(g.stopT, this.big ? 0.1 : 0.03); this.dispose(); }
  // a guest's copy: moved by what arrives, drawn the same way
  present(dt) { const hs = Math.hypot(this.vel.x, this.vel.z); this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; this.body.position.y = Math.abs(Math.sin(this.g.time * (hs < 0.3 ? 14 : 18) + this.ph)) * (hs < 0.3 ? 0.08 : 0.03 * hs); this.body.scale.setScalar(1 + this.flash * 0.18); }
  update(dt) {
    const g = this.g, m = this.m, col = g.level.col; this.slow = Math.max(0, this.slow - dt); this.cd -= dt; this.flash = Math.max(0, this.flash - dt * 5); this.ctl = Math.max(0, (this.ctl || 0) - dt); if (!this.ctl) this.frozen = false;
    const P = m.W.nearest(this.pos), pd = P ? Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z) : 99, hd = Math.hypot(HALL.x - this.pos.x, HALL.z - this.pos.z), eat = hd < 2.25 + this.radius, tx = HALL.x, tz = HALL.z; let hop = 0;
    if (!this.ctl && this.pos.y < 0.9) {
      const sp = (this.big ? 1.5 : 2.5) * (this.slow > 0 ? 0.3 : 1), a = Math.atan2(tx - this.pos.x, tz - this.pos.z) + Math.sin(g.time * 1.6 + this.ph) * 0.45 * (hd > 5 ? 1 : 0); this.yaw = dampAngle(this.yaw, eat ? Math.atan2(tx - this.pos.x, tz - this.pos.z) : a, 7, dt);
      if (eat) { this.vel.x *= 0.8; this.vel.z *= 0.8; if (this.cd <= 0) { this.cd = 0.9; m.bite(this.big ? 4 : 1.5, this); } hop = Math.abs(Math.sin(g.time * 14 + this.ph)) * 0.08; }
      else { this.vel.x += (Math.sin(this.yaw) * sp - this.vel.x) * Math.min(1, dt * 5); this.vel.z += (Math.cos(this.yaw) * sp - this.vel.z) * Math.min(1, dt * 5); if (pd < this.radius + 0.55 && this.cd <= 0 && Math.abs(P.pos.y - this.pos.y) < 0.9) { this.cd = 1.7; P.damage(this.T.dmg, this.pos); } }
    } else { this.vel.x *= Math.exp(-3 * dt); this.vel.z *= Math.exp(-3 * dt); }
    for (const o of m.bugs) if (o !== this && !o.dead) { const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, q = Math.hypot(dx, dz), r = this.radius + o.radius; if (q < r && q > 0.01) { this.pos.x += (dx / q) * (r - q) * 0.3; this.pos.z += (dz / q) * (r - q) * 0.3; } }
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; col.resolve(this.pos, this.radius * 0.8, 0.6, 0.2); this.vel.y -= 20 * dt; this.pos.y += this.vel.y * dt; const gy = Math.max(0, col.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.2, 0.15, 0.2)); if (this.pos.y <= gy) { this.pos.y = gy; this.vel.y = 0; }
    const hs = Math.hypot(this.vel.x, this.vel.z); this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; this.body.position.y = hop + Math.abs(Math.sin(g.time * 18 + this.ph)) * 0.03 * hs; this.body.rotation.z = Math.sin(g.time * 18 + this.ph) * 0.06 * Math.min(1, hs); this.body.scale.setScalar(1 + this.flash * 0.18);
  }
  dispose() { if (this._gone) return; this._gone = true; this.alive = false; this.g.scene.remove(this.root); this.g.scene.remove(this.shadow); } // geometry and materials are shared
}

export class Seed extends Mission {
  constructor(g, W, y) {
    super(g, W, y); this.s = { phase: 0, wave: 0, hp: 100 }; this.bugs = []; this.grow = 0;
    this.spot({ id: 'seed', pos: V(HALL.x, 0.15, HALL.z + 2.1), on: () => !this.done && !this.s.phase, prompt: () => '<kbd>E</kbd> Son tohumu ek', use: () => this.act('plant') });
    // the plant: a stem that climbs, leaves that unfold, a golden bud
    const r = (this.pl = new THREE.Group()); r.position.set(HALL.x, 0.7, HALL.z); this.add(r); this.leafMat = new THREE.MeshStandardMaterial({ color: 0x4fae4a, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x0c2a0c });
    this.stem = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.14, 0.7, 0.05), V(-0.12, 1.5, -0.05), V(0, 2.4, 0)]), 20, 0.07, 8), this.leafMat); r.add(this.stem); this.lv = [];
    const lg = new THREE.PlaneGeometry(0.5, 1.2, 2, 8), p = lg.attributes.position; for (let i = 0; i < p.count; i++) { const v = Math.max(0, Math.min(1, (p.getY(i) + 0.6) / 1.2)), w = Math.sin(Math.PI * Math.pow(v, 0.8)); p.setXYZ(i, p.getX(i) * w, Math.sin(v * 2) * 0.42, v * 1.05); } lg.computeVertexNormals();
    for (let i = 0; i < 11; i++) { const l = new THREE.Mesh(lg, this.leafMat); l.position.y = 0.15 + i * 0.2; l.rotation.y = i * 2.4; r.add(l); this.lv.push(l); }
    this.budMat = new THREE.MeshBasicMaterial({ color: C(2.4, 1.7, 0.5) }); this.bud = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12).scale(1, 1.35, 1), this.budMat); r.add(this.bud); this.em = this.light(HALL.x, 2.4, HALL.z, '#b6ff8a', 16, 10, { priority: 1 });
    const M = g.level.mats, pipe = new THREE.MeshStandardMaterial({ color: 0x3a8a9a, roughness: 0.35, metalness: 0.6 });
    this.tu = TURRETS.map(([x, z]) => {
      const root = new THREE.Group(), X = HALL.x + x * 0.62, Z = HALL.z + z * 0.62; root.position.set(X, 0.15, Z); this.add(root); this.mesh(root, M.darkMetal, 0, 0.35, 0, 0.8, 0.7, 0.8, new THREE.CylinderGeometry(0.5, 0.6, 1, 14)); this.box(X, 0.15, Z, 0.7, 1.2, 0.7, { walk: false });
      const head = new THREE.Group(); head.position.y = 1; root.add(head); this.mesh(head, pipe, 0, 0, 0, 0.5, 0.42, 0.5, new THREE.SphereGeometry(0.5, 14, 10)); this.mesh(head, pipe, 0, 0.05, 0.42, 0.14, 0.14, 0.7); const led = new THREE.MeshBasicMaterial({ color: C(0.3, 1.6, 2.4) }); this.mesh(head, led, 0, 0.24, 0, 0.16, 0.08, 0.16);
      const T = { x: X, z: Z, head, led, on: 0, cd: 0, f: 0, em: this.light(X, 1.6, Z, '#5fd8ff', 8, 6) };
      this.spot({ id: 'turret', pos: V(X - Math.sign(x) * 0.65, 0.15, Z - Math.sign(z) * 0.65), on: () => this.s.phase === 1 && T.on <= 0, prompt: () => (T.cd > 0 ? `Su doluyor ${Math.ceil(T.cd)}` : g.player.energy >= 25 ? '<kbd>E</kbd> Fıskiyeyi aç' : 'Enerji yetmiyor'), use: () => { if (T.cd > 0 || g.player.energy < 25) { g.audio.play('empty'); return; } g.player.energy -= 25; this.act('open', this.tu.indexOf(T)); } }); return T;
    });
  }
  get running() { return !this.done && this.s.phase > 0; } set running(v) { void v; }
  get tense() { return this.running && this.bugs.length > 0; }
  acts = ['plant', 'open'];
  open(i) { const T = this.tu[i]; if (!T || T.cd > 0 || this.s.phase !== 1) return; T.on = 7; T.cd = 9; this.g.audio.play('dash', T); }
  fast() { return [r1(this.s.hp), this.left || 0, this.started ? 1 : 0, ...this.tu.flatMap((T) => [r1(T.on), r1(T.cd)])]; }
  fastIn(h) { if (h[0] < this.s.hp - 0.5) this.shake = 0.3; this.s.hp = h[0]; this.left = h[1]; this.started = !!h[2]; this.tu.forEach((T, i) => { T.on = h[3 + i * 2] || 0; T.cd = h[4 + i * 2] || 0; }); }
  onNet(w) { const g = this.g; if (this.s.phase && !w.phase) { g.audio.play('grow'); g.glow.burst(V(HALL.x, 1, HALL.z), C(0.7, 1.8, 0.5), 40, 3, 1.2, 0.14, -1); } if (this.done && !w.done) { this.y.kok.root.visible = true; g.glow.burst(V(HALL.x, 2.5, HALL.z), C(1.8, 1.5, 0.6), 90, 6, 1.6, 0.18, -1); } }
  puppet(d) { const b = new Bug(this.g, this, V(...d.p), !!d.x); this.bugs.push(b); return b; }
  guest(dt) { this.bugs = this.bugs.filter((b) => b.alive); if (this.s.phase === 1) for (const T of this.tu) this.spray(T, dt); }
  plant() {
    const g = this.g; if (this.done || this.s.phase) return; this.s = { phase: 1, wave: 0, hp: 100 }; this.rest = 3.5; this.left = 0; g.audio.play('grow'); g.glow.burst(V(HALL.x, 1, HALL.z), C(0.7, 1.8, 0.5), 40, 3, 1.2, 0.14, -1);
    this.scene([{ cam: [[HALL.x + 2.2, 1.5, HALL.z + 3.2], [HALL.x, 0.9, HALL.z]], to: [[HALL.x + 1.5, 1.3, HALL.z + 2.4], [HALL.x, 1, HALL.z]], dur: 2.8, sub: [[0.2, 'Son tohum. Kök salması için zamana ihtiyacı var.']] }, { cam: [[HALL.x - 5, 3, HALL.z + 3], [HALL.x, 1, HALL.z - 18]], to: [[HALL.x - 4, 2.6, HALL.z + 2], [HALL.x, 1, HALL.z - 19]], dur: 2.4, sub: [[0.3, 'Ve kokuyu alan yalnız ben değilim…']] }], () => { g.resumePlay(); this.toast('Fideyi koru! Mavi <b>fıskiyeleri</b> aç', 4); });
  }
  bite(n, b) { if (this.s.phase !== 1) return; const g = this.g; this.s.hp -= n; this.shake = 0.3; g.glow.burst(V(HALL.x, 1.4, HALL.z), C(0.5, 1.4, 0.3), 6, 2, 0.5, 0.12, -3); g.audio.play('hit', b.pos, 0); if (this.s.hp < 35 && !this.warn) { this.warn = true; this.toast('Fide ölüyor!', 1.8); g.audio.play('siren'); } if (this.s.hp <= 0) this.lose(); }
  lose() { const g = this.g; this.clearBugs(); this.s = { phase: 0, wave: 0, hp: 100 }; this.warn = false; g.audio.play('shieldBreak'); this.say('Olmadı. Ama bahçıvanın cebinde hep bir tohum daha vardır.', 'PAS-7', 4.5); this.toast('Fide soldu. <b>Yeniden ek</b>', 3); }
  clearBugs() { const S = new Set(this.bugs); this.g.enemies = this.g.enemies.filter((e) => !S.has(e)); for (const b of this.bugs) b.dispose(); this.bugs = []; }
  wave() { const g = this.g, w = WAVES[this.s.wave]; this.left = w.n + (w.big || 0); this.bigs = w.big || 0; this.gapT = 0; const o = Math.floor(Math.random() * 4); this.doors = [0, 1, 2, 3].map((i) => DOORS[(o + i * (w.doors === 2 ? 2 : 1)) % 4]).slice(0, w.doors); g.audio.play('alert'); this.toast(`Dalga <b>${this.s.wave + 1}/3</b>${w.doors === 1 ? ': tek kapıdan geliyorlar' : w.doors === 4 ? ': dört kapıdan birden!' : ': karşılıklı iki kapı'}`, 2.6); }
  ambient(dt) {
    const g = this.g, s = this.s; if (!this.W.awake({ x: HALL.x, z: HALL.z }, 70)) return; const want = this.done ? 0 : s.phase ? 0.18 + ((s.wave + (this.left <= 0 && this.bugs.length === 0 && this.started ? 0.3 : 0)) / 3) * 0.82 : 0; this.grow += (want - this.grow) * Math.min(1, dt * 1.2); const k = this.grow; this.pl.visible = k > 0.01; this.shake = Math.max(0, (this.shake || 0) - dt);
    this.stem.scale.set(0.5 + k * 0.7, k, 0.5 + k * 0.7); this.lv.forEach((l, i) => { const q = Math.max(0, Math.min(1, k * 1.5 - i * 0.05)); l.scale.setScalar(Math.max(0.001, q * (1.1 - i * 0.05))); l.position.y = (0.15 + i * 0.2) * k; }); this.bud.position.y = 2.45 * k; this.bud.scale.setScalar(Math.max(0.001, k * k)); this.pl.rotation.z = Math.sin(g.time * 1.2) * 0.03 + (this.shake > 0 ? Math.sin(g.time * 50) * 0.06 : 0); this.leafMat.color.setHex(0x4fae4a).lerp(C(0.35, 0.22, 0.08), 1 - Math.max(0, s.hp) / 100); this.em.mult = 0.3 + k; this.em.pos.y = 1 + 2 * k;
    if (this.y.cage) this.y.cage.visible = !s.phase && !this.done; if (!this.done) this.y.kok.root.visible = false;
    for (const T of this.tu) T.led.color.setRGB(...(T.on > 0 ? [0.6, 2.6, 3.6] : T.cd > 0 ? [1.6, 0.4, 0.1] : [0.3, 1.6, 2.4]));
  }
  update(dt) {
    const g = this.g, s = this.s; if (s.phase !== 1) return; this.bugs = this.bugs.filter((b) => b.alive);
    if (this.rest > 0) { this.rest -= dt; if (this.rest <= 0) { this.wave(); this.started = true; } }
    else if (this.left > 0) { if ((this.gapT -= dt) <= 0) { const w = WAVES[s.wave]; this.gapT = w.gap; const big = this.bigs > 0 && this.left <= this.bigs, d = this.doors[this.left % this.doors.length], off = (Math.random() - 0.5) * 3.4, b = new Bug(g, this, V(HALL.x + d[0] * (HALL.half + 3) + (d[0] ? 0 : off), 0.15, HALL.z + d[1] * (HALL.half + 3) + (d[1] ? 0 : off)), big); this.left--; this.bugs.push(b); g.enemies.push(b); } }
    else if (!this.bugs.length) { s.wave++; if (s.wave >= WAVES.length) { this.win(); return; } this.rest = 5; s.hp = Math.min(100, s.hp + 30); this.warn = false; g.audio.play('grow'); this.toast('Fide büyüyor. <b>Nefeslen</b>', 2.2); }
    for (const T of this.tu) this.spray(T, dt);
    this.W.hud.set(this, { label: this.rest > 0 ? 'Sıradaki dalga geliyor' : `Fide · ${this.bugs.length + this.left} böcek`, color: s.hp < 35 ? '#ff6a4a' : '#9dff7a', pips: [0, 1, 2].map((i) => (i < s.wave ? 1 : i === s.wave ? 2 : 0)), bar: s.hp / 100 });
  }
  spray(T, dt) {
    const g = this.g, real = !g.net.guest; {
      if (T.on > 0) { T.on -= dt; let b = null, bd = 9.5; for (const q of this.bugs) { const d = Math.hypot(q.pos.x - T.x, q.pos.z - T.z); if (d < bd && !q.dead) { bd = d; b = q; } } if (b) { const a = Math.atan2(b.pos.x - T.x, b.pos.z - T.z); T.head.rotation.y = dampAngle(T.head.rotation.y, a, 10, dt); for (let i = 0; i < 2; i++) { const v = 9 + Math.random() * 3; g.glow.spawn(T.x + Math.sin(a) * 0.7, 1.25, T.z + Math.cos(a) * 0.7, Math.sin(a) * v + (Math.random() - 0.5), 1.4, Math.cos(a) * v + (Math.random() - 0.5), C(0.4, 1.1, 1.6), 0.6, 0.16, 0.6, -6); } if (real && (T.f -= dt) <= 0) { T.f = 0.3; b.slow = 1.2; b.damage(b.big ? 7 : 8, V(Math.sin(a), 0, Math.cos(a)), 2); } } else T.head.rotation.y += dt * 2; }
      else if (T.cd > 0) T.cd -= dt;
    }
  }
  win() { const g = this.g; this.y.kok.root.visible = true; g.glow.burst(V(HALL.x, 2.5, HALL.z), C(1.8, 1.5, 0.6), 90, 6, 1.6, 0.18, -1); this.say('Kök saldı. Kendi ellerimle büyüttüm.', 'PAS-7', 4.5); this.finish(); }
  objective() { return this.s.phase ? `Fideyi koru · dalga <b>${Math.min(3, this.s.wave + 1)}/3</b>` : 'Seranın ortasına <b>son tohumu</b> ek'; }
  target() { return this.s.phase ? null : V(HALL.x, 0, HALL.z + 1); }
  icons() { return this.bugs.map((b) => ({ x: b.pos.x, z: b.pos.z, c: '#ff8a3a', r: b.big ? 4 : 2.2 })).concat(this.running ? this.tu.map((t) => ({ x: t.x, z: t.z, c: '#5fd8ff', r: 2.6 })) : []); }
  onRespawn() { if (this.running) this.lose(); }
  snap() { return { phase: 0, wave: 0, hp: 100, done: this.done }; } // a half-grown plant is not saved
  dispose() { this.clearBugs(); super.dispose(); }
}
