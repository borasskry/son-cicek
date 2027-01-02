// Şehir olayları: between the missions the city has a life of its own. Every minute or two, somewhere near the player,
// one small thing happens that is not about walking up to a robot and hitting it: a supply capsule to crack open before
// the raiders arrive, a little repair robot to save (it then follows and helps), a race against a courier drone, and,
// once the power station is done, the Hunter out on the streets. Nothing is forced: walk away and it passes.
// In a shared city the host picks the capsule or the race: everyone sees the same one, and the race is between friends too.
import * as THREE from 'three';
import { Mission, V, C } from '../missions/mission.js';
import { NavGrid } from '../missions/nav.js';
import { Hunter } from '../missions/hunter.js';
import { ENEMY_TYPES } from '../entities/enemy.js';
import { createRig } from '../entities/glbRig.js';
import { robotMaterials } from '../entities/robotModel.js';
import { dampAngle } from '../core/math.js';
import { disposeTree } from '../core/dispose.js';
import { mergeStatic } from '../gfx/merge.js';
import { WEST, EAST, EDGE } from '../world/city.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)], flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const basic = (r, g, b, o = {}) => new THREE.MeshBasicMaterial({ color: C(r, g, b), ...(o.a ? { transparent: true, opacity: o.a, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide } : {}) });

class Happening extends Mission { // `y` only tells the shared helpers where it is
  constructor(E, at) { super(E.g, E.W, { key: 'olay', x: at.x, z: at.z }); this.E = E; this.at = V(at.x, at.y || 0, at.z); this.t = 0; this.foes = []; this.over = false; }
  get d() { return flat(this.g.player.pos, this.at); }
  foe(type, p, o) { const e = this.g.spawnEnemy(type, V(p.x, p.y || 0, p.z), o); this.foes.push(e); return e; }
  end(win, text) {
    if (this.over) return; this.over = true; if (text) this.g.ui.toast(text, 3.2); if (win) { this.g.audio.play('synergy'); this.E.won(this); } this.W.hud.clear(this); this.g.updateObjective();
  }
  target() { return this.at; }
  // shared city: what the host's copy tells the others about itself, several times a second
  fast() { return []; }
  fastIn() {}
  dispose() { const g = this.g; for (const e of this.foes) if (!e.dead && !this.W.players.some((p) => flat(e.pos, p.pos) < 40)) { e.dispose(); g.enemies = g.enemies.filter((q) => q !== e); } super.dispose(); }
}

// --- KARGO: falls out of the sky; stand by it while the lock opens, and hold the place against whoever else saw it
export class Cargo extends Happening {
  constructor(E, at) {
    super(E, at); const M = this.g.level.mats, r = (this.root = new THREE.Group()); this.add(r); this.open = 0; this.wave = 0;
    const body = new THREE.MeshStandardMaterial({ color: 0xe8a13a, roughness: 0.45, metalness: 0.5, map: M.paintMetal.map }); this.lamp = basic(3, 0.5, 0.2);
    this.mesh(r, body, 0, 0.75, 0, 1.5, 1.1, 1.5); for (const a of [-1, 1]) for (const b of [-1, 1]) this.mesh(r, M.darkMetal, a * 0.74, 0.75, b * 0.74, 0.14, 1.5, 0.14);
    for (const y of [0.22, 1.3]) this.mesh(r, M.darkMetal, 0, y, 0, 1.62, 0.12, 1.62); for (const s of [-1, 1]) { this.mesh(r, this.lamp, s * 0.77, 0.78, 0, 0.03, 0.14, 0.8); this.mesh(r, this.lamp, 0, 0.78, s * 0.77, 0.8, 0.14, 0.03); }
    mergeStatic(r); this.lid = new THREE.Group(); this.lid.position.set(0, 1.36, -0.75); r.add(this.lid); this.mesh(this.lid, body, 0, 0.06, 0.75, 1.5, 0.12, 1.5);
    this.ring = this.add(new THREE.Mesh(new THREE.RingGeometry(2.85, 3, 48), basic(2, 1.2, 0.3, { a: 0.55 }))); this.ring.rotation.x = -Math.PI / 2; this.ring.position.set(at.x, at.y + 0.06, at.z); this.ring.visible = false;
    r.position.set(at.x + 14, 46, at.z + 10); r.rotation.set(0.5, 0.4, 0.3); this.beam = this.W.beam(this.at, '#ffb45a'); this.em = this.light(at.x, 1.6, at.z, '#ffb45a', 20, 12); this.fall = 2.6;
    this.g.ui.toast('Gökten bir <b>erzak kapsülü</b> düşüyor!', 3.2); this.g.audio.play('bullrush');
  }
  objective() { return this.fall > 0 || this.d > 3 ? 'Olay: düşen <b>erzak kapsülünü</b> yağmacılardan önce aç' : 'Kilit açılana kadar <b>halkanın içinde</b> kal'; }
  update(dt) {
    const g = this.g, P = g.player, r = this.root; this.t += dt;
    if (this.fall > 0) {
      this.fall -= dt; const k = Math.max(0, this.fall / 2.6), q = k * k; r.position.set(this.at.x + 14 * k, this.at.y + 46 * q, this.at.z + 10 * k); r.rotation.set(0.5 * k, 0.4, 0.3 * k);
      for (let i = 0; i < 2; i++) g.glow.spawn(r.position.x, r.position.y + 1, r.position.z, Math.random() - 0.5, 2, Math.random() - 0.5, C(2.6, 1.1, 0.3), 0.7, 0.5, 1, 0);
      if (this.fall <= 0) {
        this.ring.visible = true; g.audio.play('explode', this.at); g.camera.addShake(Math.max(0, 0.9 - this.d / 50)); g.combat.ringFx(this.at, 5, C(2.4, 1.2, 0.4)); g.sparks.burst(V(this.at.x, 0.4, this.at.z), V(0, 1, 0), C(2.6, 1.5, 0.5), 60, 10, 1.4);
        this.box(this.at.x, this.at.y, this.at.z, 1.5, 1.4, 1.5); const dx = P.pos.x - this.at.x, dz = P.pos.z - this.at.z, l = Math.hypot(dx, dz) || 1; if (l < 2.6) { P.vel.x += (dx / l) * 9; P.vel.z += (dz / l) * 9; }
      }
      return;
    }
    if (this.got) { this.lid.rotation.x = Math.max(-1.9, this.lid.rotation.x - dt * 5); if (this.t > this.got + 5) this.gone = true; return; }
    const real = !g.net.guest, mine = this.d < 3 && !P.dead && Math.abs(P.pos.y - this.at.y) < 2;
    const inside = (this.in = real ? this.W.anyPlayer((p) => flat(p.pos, this.at) < 3 && Math.abs(p.pos.y - this.at.y) < 2) : this.in);
    if (!real) { if (inside && Math.floor(this.open * 11) !== this.tick) { this.tick = Math.floor(this.open * 11); g.audio.play('ui'); } } else if (inside) { this.open = Math.min(1, this.open + dt / 11); if (Math.floor(this.open * 11) !== this.tick) { this.tick = Math.floor(this.open * 11); g.audio.play('ui'); } } else this.open = Math.max(0, this.open - dt / 40);
    this.ring.material.opacity = inside ? 0.8 : 0.35 + 0.2 * Math.sin(g.time * 4); this.lamp.color.setRGB(3 - this.open * 2.6, 0.5 + this.open * 2.4, 0.2 + this.open);
    if (real && (inside || this.t > 24) && this.wave === 0) { this.wave = 1; this.raid(['cakal', 'bickin'], 'Yağmacılar geliyor!'); }
    if (real && this.open > 0.55 && this.wave === 1) { this.wave = 2; this.raid(this.W.taken > 1 ? ['hantal', 'cakal'] : ['cakal', 'cakal'], 'Bir grup daha!'); }
    if (this.d < 22) this.W.hud.set(this, { label: mine || inside ? 'Kilit açılıyor' : 'Halkaya gir', bar: this.open, color: '#ffb45a' });
    if (real ? this.open >= 1 : this.won) {
      this.got = this.t; this.ring.visible = false; g.combat.ringFx(this.at, 3, C(0.6, 2.4, 0.9)); g.audio.play('powerUp', this.at); const a = P.yaw + Math.PI / 2; g.weapons.place(pick(['cekic', 'kalkan', 'top', 'kilic']), V(this.at.x + Math.sin(a) * 2, this.at.y + 0.3, this.at.z + Math.cos(a) * 2)); this.E.parts(10, V(this.at.x, 1.6, this.at.z)); P.hp = Math.min(P.maxHp, P.hp + 25);
      this.end(true, '<b>Kapsül açıldı!</b> Parça, silah ve onarım jeli');
    } else if (real && this.t > 100) { this.end(false, 'Kapsül kilitlendi. Bir dahaki sefere.'); this.gone = true; }
  }
  fast() { return [Math.round(this.open * 100) / 100, this.in ? 1 : 0, this.got ? 1 : 0]; }
  fastIn(a) { this.open = a[0]; this.in = !!a[1]; this.won = !!a[2]; }
  raid(types, t) { this.g.net.shout(t); this.g.ui.toast(t, 2); this.g.audio.play('alert'); for (const k of types) { const p = this.E.spot(this.at, 15, 24); if (p) this.foe(k, p, { alert: true }); } }
  dispose() { this.W.dropBeam(this.beam); super.dispose(); }
}

// --- CIVATA: a small repair robot, cornered. Saved, it follows for a while: mends PAS-7 and shocks what comes close.
class Pal {
  constructor(g, at) {
    this.g = g; this.pos = at.clone(); this.yaw = 0; this.v = 0; this.safe = false; this.left = 150; this.cool = 3; this.crumbs = []; const T = ENEMY_TYPES.onarici, model = { ...T.model, virus: false, eyeColor: '#8dffb0', glowColor: '#6dff9a', rust: 0.1, seed: 12 };
    this.mats = robotMaterials({ damage: 0.1, ...model }); ({ rig: this.rig, anim: this.anim } = createRig('onarici', { haloScale: 2.2, ...model, mats: this.mats, scale: 0.68 })); this.root = this.rig.root; g.scene.add(this.root); this.em = g.pool.add(at.clone().setY(1), '#7dffab', 10, 7);
    this.scarf = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 18), new THREE.MeshStandardMaterial({ color: 0xffc24a, roughness: 0.8 })); this.scarf.rotation.x = Math.PI / 2; this.scarf.position.y = 0.72; this.root.add(this.scarf);
  }
  update(dt) {
    const g = this.g, P = g.player, d = flat(P.pos, this.pos); let sp = 0;
    if (this.safe) {
      this.left -= dt; this.cool -= dt; const last = this.crumbs[this.crumbs.length - 1]; if (!last || flat(last, P.pos) > 0.6 || Math.abs(last.y - P.pos.y) > 0.5) this.crumbs.push(P.pos.clone()); if (this.crumbs.length > 90) this.crumbs.shift();
      if (d > 26 && P.onGround) { const c = this.crumbs[Math.max(0, this.crumbs.length - 5)]; this.pos.copy(c); this.crumbs = []; g.glow.burst(c.clone().setY(c.y + 0.6), C(0.5, 2, 0.9), 24, 2.5, 0.6, 0.1, -1); }
      if (d > 2.3) { while (this.crumbs.length > 1 && flat(this.crumbs[0], this.pos) < 0.5) this.crumbs.shift(); const c = this.crumbs[0]; if (c) { const dx = c.x - this.pos.x, dz = c.z - this.pos.z, l = Math.hypot(dx, dz) || 1; sp = Math.min(8.5, 3 + d * 0.8); const s = Math.min(l, sp * dt); this.pos.x += (dx / l) * s; this.pos.z += (dz / l) * s; this.pos.y += (c.y - this.pos.y) * Math.min(1, dt * 10); this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 10, dt); } }
      else this.yaw = dampAngle(this.yaw, Math.atan2(P.pos.x - this.pos.x, P.pos.z - this.pos.z), 6, dt);
      if (this.cool <= 0 && !P.dead && d < 9) {
        const from = this.pos.clone().setY(this.pos.y + 0.7); let e = null, bd = 7.5; for (const q of g.enemies) { const l = flat(q.pos, this.pos); if (!q.dead && !['idle', 'patrol'].includes(q.state) && l < bd && Math.abs(q.pos.y - this.pos.y) < 2) { bd = l; e = q; } }
        if (P.hp < P.maxHp * 0.65) { this.cool = 6; P.hp = Math.min(P.maxHp, P.hp + 9); g.audio.play('mend', this.pos); this.line(from, P.pos.clone().setY(P.pos.y + 0.8), C(0.5, 2.4, 1)); }
        else if (e) { this.cool = 4.5; const c = e.chestPos(); this.line(from, c, C(0.6, 1.6, 2.6)); g.audio.play('zap', this.pos); e.damage(12, c.clone().sub(from).setY(0).normalize(), 2, { kind: 'orb' }); }
      }
    }
    this.v += (sp - this.v) * Math.min(1, dt * 8); this.root.position.copy(this.pos); if (!this.safe) this.root.position.y -= 0.05; this.root.rotation.y = this.yaw; this.em.pos.copy(this.pos).setY(this.pos.y + 1);
    this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(this.safe ? 3.2 : 1.6 + Math.sin(g.time * 14)); this.anim.update(dt, { speed: this.v, onGround: true, attack: 0, hurt: false, exhausted: !this.safe, tilt: this.safe ? 0 : Math.sin(g.time * 22) * 0.06 });
  }
  line(a, b, c) { for (let i = 0; i <= 12; i++) { const k = i / 12; this.g.glow.spawn(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k + Math.sin(k * 3.14) * 0.3, a.z + (b.z - a.z) * k, 0, 0.1, 0, c, 0.45, 0.16, 0); } }
  dispose() { this.g.scene.remove(this.root); this.g.pool.remove(this.em); disposeTree(this.root); }
}
export class Rescue extends Happening {
  constructor(E, at) {
    super(E, at); this.pal = new Pal(this.g, this.at); this.hp = 1; this.beam = this.W.beam(this.at, '#7dffab'); const n = this.W.taken > 1 ? 3 : 2;
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + 0.7, e = this.foe(i === 2 ? 'bickin' : 'cakal', { x: at.x + Math.sin(a) * 2.3, y: at.y, z: at.z + Math.cos(a) * 2.3 }); e.yaw = a + Math.PI; }
    this.g.ui.toast('Biri yardım istiyor!', 2.6); this.g.ui.holoSub && this.W.say('İmdat! Vidalarımı söküyorlar!', 'CIVATA', 4);
  }
  objective() { return 'Olay: köşeye sıkışan <b>Cıvata</b>’yı kurtar'; }
  update(dt) {
    this.t += dt; this.pal.update(dt); const g = this.g, left = this.foes.filter((e) => !e.dead);
    if (!left.length) { const p = this.pal; p.safe = true; this.pal = null; this.E.adopt(p); this.E.parts(5, this.at.clone().setY(1)); this.W.say('Kurtuldum! Bir süre seninle geleyim, çarpılanı tamir ederim.', 'CIVATA', 5); this.end(true, '<b>Cıvata</b> sana katıldı: seni onarır, robotları çarpar'); this.gone = true; return; }
    const busy = left.some((e) => !['idle', 'patrol'].includes(e.state)); if (!busy) { this.hp -= dt / 75; if (Math.random() < dt * 2) g.sparks.burst(this.at.clone().setY(this.at.y + 0.6), V(0, 1, 0), C(2.4, 1.6, 0.6), 8, 4); }
    if (this.d < 30) this.W.hud.set(this, { label: 'Cıvata', bar: this.hp, color: '#7dffab', pips: this.foes.map((e) => (e.dead ? 2 : 0)) });
    if (this.hp <= 0) { this.end(false, 'Cıvata’yı götürdüler…'); this.gone = true; }
  }
  dispose() { this.pal?.dispose(); this.W.dropBeam(this.beam); super.dispose(); }
}

// --- YARIŞ: a courier drone wants to know who is faster. Rings along the streets, first through the last one wins.
export class Race extends Happening {
  constructor(E, at, route) {
    super(E, at); this.route = route.map((p) => V(p.x, 0.1, p.z)); this.i = 0; this.j = 0; this.phase = 0; const g = this.g, T = ENEMY_TYPES.vizilti, model = { ...T.model, virus: false, eyeColor: '#6fe0ff', glowColor: '#6fe0ff', seed: 5 };
    this.mats = robotMaterials({ damage: 0, ...model }); ({ rig: this.rig, anim: this.anim } = createRig('vizilti', { haloScale: 2.4, ...model, mats: this.mats, scale: 1 })); this.bot = this.rig.root; g.scene.add(this.bot); this.bp = this.at.clone(); this.byaw = 0; this.em = this.light(at.x, 1.8, at.z, '#6fe0ff', 16, 10);
    const geo = new THREE.TorusGeometry(1.9, 0.07, 8, 40); this.rings = this.route.map((p, i) => { const m = this.add(new THREE.Mesh(geo, basic(0.6, 2, 2.6, { a: 0.9 }))), q = this.route[i - 1] || this.at; m.position.set(p.x, 1.7, p.z); m.rotation.y = Math.atan2(p.x - q.x, p.z - q.z); m.visible = false; return m; });
    this.beam = this.W.beam(this.at, '#6fe0ff'); this.call = this.spot({ id: 'yaris', pos: this.at, on: () => this.phase === 0, prompt: () => '<kbd>E</kbd> Yarışı kabul et', use: () => (g.net.guest ? g.net.emit({ k: 'olay', a: 'go' }) : this.go()) }); this.prog = {}; g.ui.toast('Kurye <b>Vız</b> yarışacak birini arıyor', 3);
  }
  objective() { return this.phase && !this.in ? '' : this.phase === 0 ? 'Olay: kurye <b>Vız</b> ile yarış (istersen)' : `Halkalardan geç: <b>${this.i}/${this.route.length}</b>`; }
  target() { return this.phase && !this.in ? null : this.phase === 0 ? this.at : this.route[this.i] || this.at; }
  // --- among friends: everyone near the start runs, the host says who was first
  fast() { return [this.phase, this.win ?? -2]; }
  fastIn(a) { if (a[0] >= 1 && this.phase === 0) this.go(); if (a[1] > -2 && this.win === undefined) this.won(a[1]); }
  passed(slot, i) { const n = this.g.net; this.prog[slot] = Math.max(this.prog[slot] || 0, i); if (!n.guest && i >= this.route.length && this.win === undefined && this.phase === 2) this.won(slot); }
  won(slot) {
    const g = this.g, me = slot === g.net.slot; this.win = slot; this.phase = 3; this.t = 0;
    if (this.in) { this.E.parts(me ? 12 : 4, g.player.pos.clone().setY(g.player.pos.y + 1.6)); this.W.say(me ? 'Vay canına, paslı ama hızlısın! Al, bunlar senin.' : 'Güzel koştun! Herkese biraz parça.', 'VIZ', 4); }
    this.end(me, me ? '<b>Yarışı kazandın!</b>' : `<b>${this.nick(slot)}</b> yarışı kazandı`);
  }
  nick(slot) { const d = document.createElement('i'); d.textContent = slot < 0 ? 'Vız' : slot === this.g.net.slot ? 'Sen' : this.g.net.others.find((p) => p.slot === slot)?.name || 'Arkadaşın'; return d.innerHTML; }
  // how far everybody still has to run: my place and the closest rival
  place(rest, mine) {
    const l = [[-1, rest(this.j, this.bp)], ...this.g.net.others.filter((p) => this.prog[p.slot] !== undefined && !p.dead).map((p) => [p.slot, rest(this.prog[p.slot], p.pos)])].sort((a, b) => a[1] - b[1]), n = l.filter((q) => q[1] < mine).length, r = l[n ? n - 1 : 0];
    return { lead: mine - l[0][1], label: `${n + 1}. sıradasın · ${this.nick(r[0])} ${Math.round(Math.abs(mine - r[1]))} m ${n ? 'önde' : 'arkada'}` };
  }
  go() { if (this.phase) return; this.in = !this.g.net.live || this.d < 45; this.phase = 1; this.cd = 3; this.t = 0; this.W.dropBeam(this.beam); this.beam = null; this.W.say('Halkaları sırayla geç. Son halkaya önce varan kazanır!', 'VIZ', 3); this.g.updateObjective(); }
  update(dt) {
    const g = this.g, P = g.player, B = this.bp; this.t += dt;
    if (this.phase === 1) { const c = Math.ceil(this.cd); this.cd -= dt; if (c !== this.shown) { this.shown = c; g.ui.toast(`<b>${c}</b>`, 0.8); g.audio.play('ui'); } if (this.cd <= 0) { this.phase = 2; this.t = 0; g.ui.toast('<b>BAŞLA!</b>', 1); g.audio.play('charged'); } }
    let v = 0;
    if (this.phase === 2) {
      // both measured in metres still to run; the drone waits a little for a slow rival and pushes when it is behind
      const rest = (k, p) => { let s = k < this.route.length ? flat(p, this.route[k]) : 0; for (let n = k + 1; n < this.route.length; n++) s += flat(this.route[n - 1], this.route[n]); return s; }, lead = rest(this.i, P.pos) - rest(this.j, B);
      const live = g.net.live, pl = live && this.place(rest, rest(this.i, P.pos)); v = live ? 5.3 : lead > 12 ? 4.4 : lead < -9 ? 6.3 : 5.5; const q = this.route[this.j];
      if (q) { const dx = q.x - B.x, dz = q.z - B.z, l = Math.hypot(dx, dz) || 1, s = Math.min(l, v * dt); B.x += (dx / l) * s; B.z += (dz / l) * s; this.byaw = dampAngle(this.byaw, Math.atan2(dx, dz), 6, dt); if (l < 1) this.j++; }
      const r = this.in && this.route[this.i]; if (live && this.in && this.prog[g.net.slot] !== this.i) { this.prog[g.net.slot] = this.i; g.net.emit({ k: 'rp', by: g.net.slot, i: this.i }); }
      if (r && flat(P.pos, r) < 2.3 && P.pos.y < 3.5) { this.i++; g.audio.play('combo', null, this.i); g.glow.burst(V(r.x, 1.6, r.z), C(0.5, 1.8, 2.4), 30, 4, 0.6, 0.12); this.g.updateObjective(); }
      if (live) {
        if (this.in) { this.W.hud.set(this, { label: pl.label, pips: this.route.map((_, k) => (k < this.i ? 2 : k === this.i ? 1 : 0)), color: '#6fe0ff' }); if (this.i >= this.route.length) { if (this.prog[g.net.slot] !== this.i) g.net.emit({ k: 'rp', by: g.net.slot, i: this.i }); this.passed(g.net.slot, this.i); } else if (flat(P.pos, this.route[this.i]) > 80) { this.in = false; this.W.hud.clear(this); g.ui.toast('Yarıştan çıktın', 2); } }
        if (!g.net.guest && this.phase === 2) { if (this.j >= this.route.length) this.won(-1); else if (this.t > 120) { this.end(false, 'Yarış iptal'); this.gone = true; } }
      } else { this.W.hud.set(this, { label: lead > 0 ? `Vız ${Math.round(lead)} m önde` : `${Math.round(-lead)} m öndesin`, pips: this.route.map((_, k) => (k < this.i ? 2 : k === this.i ? 1 : 0)), color: '#6fe0ff' });
      if (this.i >= this.route.length) { this.phase = 3; this.t = 0; this.E.parts(12, B.clone().setY(1.6)); P.energy = P.maxEnergy || 100; this.W.say('Vay canına, paslı ama hızlısın! Al, bunlar senin.', 'VIZ', 4); this.end(true, '<b>Yarışı kazandın!</b>'); }
      else if (this.j >= this.route.length) { this.phase = 3; this.t = 0; this.E.parts(2, B.clone().setY(1.6)); this.W.say('Kazandım! Üzülme, teselli parçası benden.', 'VIZ', 4); this.end(false, 'Vız kazandı'); }
      else if (this.t > 120 || flat(P.pos, this.route[this.i]) > 80) { this.end(false, 'Yarış iptal'); this.gone = true; } }
    } else if (this.phase === 0) { this.byaw = dampAngle(this.byaw, Math.atan2(P.pos.x - B.x, P.pos.z - B.z), 4, dt); if (this.t > 75) { this.end(false); this.gone = true; } } else if (this.phase === 3) { B.y += dt * 5; if (this.t > 4) this.gone = true; }
    this.rings.forEach((m, k) => { m.visible = this.in && this.phase > 0 && this.phase < 3 && k >= this.i && k < this.i + 3; m.material.opacity = k === this.i ? 0.95 : 0.3; m.scale.setScalar(k === this.i ? 1 + Math.sin(g.time * 6) * 0.04 : 0.9); });
    this.bot.position.set(B.x, B.y + 1.5 + Math.sin(g.time * 3) * 0.12, B.z); this.bot.rotation.y = this.byaw; this.em.pos.set(B.x, B.y + 1.9, B.z); this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(3); this.anim.update(dt, { speed: v, onGround: false, attack: 0, tilt: 0 });
    if (v && Math.random() < 0.6) g.glow.spawn(B.x, B.y + 1.5, B.z, 0, 0.2, 0, C(0.4, 1.5, 2.2), 0.7, 0.14, 1, 0);
  }
  dispose() { this.g.scene.remove(this.bot); disposeTree(this.bot); this.W.dropBeam(this.beam); super.dispose(); }
}

// --- AV: another Hunter, out in the open. It cannot be fought; break its line of sight or outlast it.
export class Stalk extends Happening {
  constructor(E, at) {
    super(E, at); const g = this.g, c = g.player.pos; this.c = { x: c.x, z: c.z }; this.left = 45; const grid = NavGrid.fromCol(g.level.col, Math.max(WEST, c.x - 42), Math.min(EAST, c.x + 42), Math.max(-EDGE, c.z - 42), Math.min(EDGE, c.z + 42));
    this.h = new Hunter(g, grid, this.at); this.h.onCatch = (p) => { if (p.damage(22, this.h.pos) === true) { this.h.caught = true; p.invuln = 2; g.audio.play('screech', this.h.pos); } };
    this.h.hear(c, 99); g.audio.play('screech', this.at); g.ui.toast('Sokak lambaları titriyor…', 2.4); this.W.say('Bu ses… Bir Avcı daha! Ona gücüm yetmez, izimi kaybettirmeliyim.', 'PAS-7', 4.5);
  }
  get tense() { return !this.over; }
  objective() { return 'Olay: <b>Avcı</b> peşinde. Köşeleri kullan, gözünden kaybol'; }
  target() { return null; }
  update(dt) {
    const g = this.g, P = g.player; this.t += dt; if (P.dead) { this.end(false); this.gone = true; return; }
    if (this.over) { this.h.speedNow = 0; this.gone = this.t > this.bye; if (Math.random() < 0.5) g.glow.spawn(this.h.pos.x, Math.random() * 2, this.h.pos.z, 0, 1, 0, C(0.4, 0.05, 0.05), 0.8, 0.4, 1, 0); return; }
    this.h.update(dt, [P]); const near = this.h.dist; this.W.envK = Math.min(this.W.envK, near < 16 ? 0.35 + 0.15 * Math.sin(g.time * 23) * Math.sin(g.time * 7) : 0.7);
    const free = !['chase', 'strike'].includes(this.h.state); this.left -= dt * (free ? 1.5 : 0.8); this.W.hud.set(this, { label: free ? 'Seni arıyor' : 'KAÇ!', bar: Math.max(0, this.left / 45), color: free ? '#ffb45a' : '#ff4a3a' });
    if (this.left <= 0 || (near > 34 && this.t > 8) || flat(P.pos, this.c) > 55) { this.bye = this.t + 1.2; g.audio.play('avciHear', this.h.pos); this.E.parts(12, P.pos.clone().setY(P.pos.y + 1.5)); this.W.say('İzimi kaybetti… Arkasında parça bırakmış.', 'PAS-7', 3.5); this.end(true, '<b>Avcı’yı atlattın!</b>'); }
  }
  dispose() { this.h.dispose(); super.dispose(); }
}

const SHARED = ['kargo', 'yaris']; // what a city with friends in it can have
export const EVENTS = { kargo: Cargo, kurtar: Rescue, yaris: Race, av: Stalk };
export class CityEvents {
  constructor(g, W) { this.g = g; this.W = W; this.cur = null; this.pal = null; this.wait = 40; this.last = []; this.count = 0; this.n = 0; }
  // the whole city, sampled once, the first time something happens
  get grid() { return (this._grid ||= NavGrid.fromCol(this.g.level.col, WEST + 2, EAST - 2, -EDGE + 2, EDGE - 2)); }
  parts(n, p) { this.g.workshop.drop({ T: { points: n * 90 }, pos: p, chestPos: () => p }); }
  won() { this.count++; this.g.addScore?.(300, 'Olay', this.g.player.pos.clone().setY(this.g.player.pos.y + 1.6)); }
  adopt(p) { this.pal?.dispose(); this.pal = p; }
  inYard(p) { return this.W.yards.some((y) => !y.taken && Math.abs(p.x - y.x) < 30 && Math.abs(p.z - y.z) < 30); }
  // a free place on foot level, a to b metres from a point, that can be walked to
  spot(c, a, b) {
    for (let k = 0; k < 60; k++) {
      const t = Math.random() * 6.283, r = a + Math.random() * (b - a), x = c.x + Math.sin(t) * r, z = c.z + Math.cos(t) * r, [i, j] = this.grid.cell(x, z); let ok = true;
      for (let u = -2; u <= 2 && ok; u++) for (let w = -2; w <= 2; w++) if (!this.grid.free(i + u, j + w)) { ok = false; break; }
      if (!ok || this.inYard({ x, z }) || Math.hypot(x, z) < 32) continue; const path = this.grid.path(c, { x, z }); if (!path) continue;
      let l = 0, q = c; for (const p of path) { l += flat(p, q); q = p; } if (l < r * 1.8 + 6) return { x, y: Math.max(0, this.g.level.col.groundAt(x, z, 0.5, 0.2)), z };
    }
    return null;
  }
  // rings every 15 m or so on a walk from street corner to street corner
  course(from) {
    const X = [-108, -36, 36, 108, 180], Z = [-108, -36, 36, 108], near = X.flatMap((x) => Z.map((z) => ({ x, z }))).sort((a, b) => flat(a, from) - flat(b, from)); let cur = near[0], prev = null; const pts = [cur];
    for (let k = 0; k < 2; k++) { const n = near.filter((q) => q !== cur && q !== prev && flat(q, cur) < 73); if (!n.length) break; prev = cur; cur = pick(n); pts.push(cur); }
    const out = []; let q = from, acc = 0; for (const t of pts) { const path = this.grid.path(q, t); if (!path) return null; for (const p of path) { const l = flat(p, q), n = Math.ceil(l); for (let s = 1; s <= n; s++) { acc += l / n; if (acc >= 15) { acc = 0; out.push({ x: q.x + ((p.x - q.x) * s) / n, z: q.z + ((p.z - q.z) * s) / n }); } } q = p; } }
    return out.length >= 5 ? out.slice(0, 10) : null;
  }
  start(id, P = this.g.player.pos) {
    const at = this.spot(P, id === 'av' ? 20 : 20, id === 'av' ? 30 : 42); if (!at) return null; let route; if (id === 'yaris' && !(route = this.course(at))) return null;
    this.n++; this.cur = new EVENTS[id](this, at, route); this.cur.id = id; this.last = [id, ...this.last].slice(0, 2); this.g.updateObjective(); return this.cur;
  }
  stop() { if (this.cur) { this.W.hud.clear(this.cur); this.cur.dispose(); this.cur = null; this.g.updateObjective(); } }
  objective() { return this.cur && !this.cur.over ? this.cur.objective() : ''; }
  target() { return this.cur && !this.cur.over ? this.cur.target() : null; }
  get tense() { return !!this.cur?.tense; }
  update(dt) {
    const g = this.g, W = this.W, P = g.player; if (g.net.live) { this.shared(dt); return; }
    if (this.pal) { this.pal.update(dt); if (this.pal.left <= 0) { W.say('Dükkânı açmam lazım. Kendine iyi bak, PAS-7!', 'CIVATA', 4); this.parts(4, this.pal.pos.clone().setY(1)); this.adopt(null); } }
    const c = this.cur; if (c) { c.update(dt); if (c.gone || (c.d > 110 && !c.over)) { this.stop(); this.wait = 55 + Math.random() * 40; } return; }
    if (P.dead || g.arena || W.active || g.boss?.active || W.ready || this.inYard(P.pos) || Math.hypot(P.pos.x, P.pos.z) < 30 || P.pos.y > 1.5) return;
    if ((this.wait -= dt) > 0 || g.enemies.some((e) => !e.dead && flat(e.pos, P.pos) < 14 && !['idle', 'patrol'].includes(e.state))) return;
    const ids = Object.keys(EVENTS).filter((k) => !this.last.includes(k) && (k !== 'av' || W.yards.find((y) => y.key === 'factory')?.cleared)); this.wait = 8; this.start(this.count || this.last.length ? pick(ids) : 'kargo');
  }
  // --- a shared city: the host chooses and keeps the rules, a guest builds the same thing from its description
  shared(dt) {
    const g = this.g, W = this.W, c = this.cur; if (this.pal) this.adopt(null); if (g.net.guest) { if (c && !c.net) this.stop(); else c?.update(dt); return; }
    if (c && !SHARED.includes(c.id)) { this.stop(); return; }
    if (c) { c.update(dt); if (c.gone || (!c.over && W.players.every((p) => flat(p.pos, c.at) > 130))) { this.stop(); this.wait = 45 + Math.random() * 35; } return; }
    if (g.boss?.active || W.ready || (this.wait -= dt) > 0) return; this.wait = 6;
    const P = pick(W.players); if (P.dead || P.hidden || P.pos.y > 1.5 || this.inYard(P.pos) || Math.hypot(P.pos.x, P.pos.z) < 30 || g.enemies.some((e) => !e.dead && flat(e.pos, P.pos) < 14 && !['idle', 'patrol'].includes(e.state))) return;
    this.start(SHARED.find((k) => k !== this.last[0]) || 'kargo', P.pos);
  }
  desc() { const c = this.cur; return c && SHARED.includes(c.id) ? { n: this.n, id: c.id, at: [c.at.x, c.at.y, c.at.z], r: c.route?.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10]) } : null; }
  built(d) {
    if (!d || !SHARED.includes(d.id) || !Array.isArray(d.at)) { this.stop(); return; } if (this.cur?.net === d.n) return; this.stop(); const xz = (a) => ({ x: +a[0] || 0, z: +a[1] || 0 });
    this.cur = new EVENTS[d.id](this, { x: +d.at[0] || 0, y: +d.at[1] || 0, z: +d.at[2] || 0 }, Array.isArray(d.r) ? d.r.slice(0, 12).map(xz) : []); this.cur.id = d.id; this.cur.net = d.n; this.g.updateObjective();
  }
  dispose() { this.stop(); this.adopt(null); }
}
