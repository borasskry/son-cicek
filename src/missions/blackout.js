// KARANLIK VARDİYA (Pas Fabrikası). PAS-7 walks into the power station, the doors drop, the power goes and with it
// every weapon it has. Something with one red eye lives in there. Find three fuses, feed the generator, and when
// the lights come back the hunter is just another robot.
import * as THREE from 'three';
import { Mission, V, C } from './mission.js';
import { NavGrid } from './nav.js';
import { Hunter } from './hunter.js';
import { PLANT, MAP, FUSE_SPOTS, PANELS, cellX, cellZ, inPlant } from '../world/plant.js';
import { damp } from '../core/math.js';

const IDLE = 0, DARK = 1, POWER = 2;
const IN = { x: PLANT.x - 20, z: PLANT.z }; // where you come back to after a fall
const OFF = ['attack', 'shoot', 'bomb', 'dash', 'guard'];

export class Blackout extends Mission {
  constructor(g, W, y) {
    super(g, W, y);
    this.s = { phase: IDLE, pick: FUSE_SPOTS.map((o) => Math.floor(Math.random() * o.length)), f: [0, 0, 0] }; // fuse: 0 lies there, 1 carried, 2 in the generator
    this.plant = g.level.plant; this.grid = new NavGrid(PLANT.x - PLANT.half, PLANT.z - PLANT.half, 23, 23, PLANT.cell, Uint8Array.from(MAP.join(''), (c) => (c === '.' ? 1 : 0)));
    const M = g.level.mats, metal = M.darkMetal, paint = new THREE.MeshStandardMaterial({ color: 0xb8402a, roughness: 0.5, metalness: 0.4 });
    // shutters in both gateways
    this.doors = [-1, 1].map((s) => {
      const d = new THREE.Group(); d.position.set(PLANT.x + s * 24.4, 0.15, PLANT.z); this.add(d);
      for (let i = 0; i < 8; i++) this.mesh(d, i % 2 ? metal : paint, 0, 0.32 + i * 0.62, 0, 0.3, 0.6, 6.1);
      const b = this.box(PLANT.x + s * 24.4, 0, PLANT.z, 0.6, 5.2, 6.2, { walk: false }); return { d, b, s, k: 1, want: s > 0 ? 1 : 0 };
    });
    this.slots(); this.fuses(); this.lockers(); this.panels();
    for (const d of this.doors) { d.k = d.want; this.door(d); }
    this.over = document.createElement('div'); this.over.className = 'locker-view'; document.getElementById('ui').prepend(this.over);
    this.power(true);
  }
  get running() { return !this.done && this.s.phase > IDLE; } set running(v) { void v; }
  get tense() { return this.s.phase === DARK && this.hunter && ['chase', 'strike'].includes(this.hunter.state); }
  get inserted() { return this.s.f.filter((v) => v === 2).length; }
  get carried() { return this.s.f.filter((v) => v === 1).length; }

  // ---------------------------------------------------------------- furniture
  slots() { // three sockets on the west face of the generator
    const G = new THREE.Group(); G.position.set(PLANT.x - 3.1, 0.15, PLANT.z); this.add(G); const M = this.g.level.mats;
    this.mesh(G, M.darkMetal, 0, 1.15, 0, 0.35, 1.5, 2.6); this.sock = [];
    for (let i = 0; i < 3; i++) { const m = new THREE.MeshBasicMaterial({ color: C(0.5, 0.08, 0.05) }); this.mesh(G, M.cable, -0.2, 1.2, (i - 1) * 0.75, 0.1, 0.85, 0.42); this.mesh(G, m, -0.27, 1.2, (i - 1) * 0.75, 0.16, 0.62, 0.22); this.sock.push(m); }
    this.genLight = this.light(PLANT.x - 4.4, 2.2, PLANT.z, '#ff5a3a', 15, 9, { priority: 1 });
    this.spot({ id: 'gen', pos: V(PLANT.x - 4, 0.15, PLANT.z), on: () => this.s.phase === DARK, prompt: () => (this.carried ? '<kbd>E</kbd> Sigortayı jeneratöre tak' : `Jeneratör sigorta istiyor (${this.inserted}/3)`), use: () => this.act('insert') });
  }
  fuses() {
    this.fz = this.s.pick.map((k, i) => {
      const root = new THREE.Group(), body = new THREE.Group(); root.add(body); body.position.y = 0.95;
      const glow = new THREE.MeshBasicMaterial({ color: C(2.6, 1.7, 0.4) }), cap = this.g.level.mats.darkMetal;
      this.mesh(body, glow, 0, 0, 0, 0.17, 0.36, 0.17, new THREE.CylinderGeometry(0.5, 0.5, 1, 12)); for (const s of [-1, 1]) this.mesh(body, cap, 0, s * 0.22, 0, 0.22, 0.1, 0.22, new THREE.CylinderGeometry(0.5, 0.5, 1, 12));
      const em = this.light(0, 1.2, 0, '#ffc04a', 11, 7, { priority: 1 });
      const f = { body, em, i }; f.it = this.spot({ id: 'fuse' + i, root, pos: V(0, 0.15, 0), on: () => this.s.phase === DARK && this.s.f[i] === 0, prompt: () => '<kbd>E</kbd> Sigortayı sök', use: () => this.act('take', i) }); return f;
    });
    this.placeFuses();
  }
  placeFuses() { this.fz.forEach((f, i) => { const [c, r] = FUSE_SPOTS[i][this.s.pick[i]], p = V(cellX(c), 0.15, cellZ(r)); f.it.pos.copy(p); f.it.root.position.copy(p); f.em.pos.copy(p).setY(1.3); }); this.showFuses(); }
  showFuses() { this.fz.forEach((f, i) => { const on = this.s.f[i] === 0 && this.s.phase <= DARK; f.body.visible = on; f.em.on = on && this.s.phase === DARK; }); this.sock.forEach((m, i) => m.color.setRGB(...(i < this.inserted ? [0.5, 2.6, 1.4] : [0.9, 0.12, 0.06]))); }
  lockers() {
    const M = this.g.level.mats, door = new THREE.MeshStandardMaterial({ color: 0x4a8a84, roughness: 0.45, metalness: 0.5, map: M.paintMetal.map }); this.lk = [];
    MAP.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch !== 'L') return;
      const [dx, dz] = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([a, b]) => MAP[r + b]?.[c + a] === '.'), x = cellX(c), z = cellZ(r), root = new THREE.Group(); root.position.set(x, 0.15, z); root.rotation.y = Math.atan2(dx, dz); this.add(root);
      this.mesh(root, M.darkMetal, 0, 1.1, -0.2, 1.5, 2.2, 1.1); const d = new THREE.Group(); d.position.set(-0.7, 0, 0.37); root.add(d); this.mesh(d, door, 0.7, 1.1, 0, 1.4, 2.1, 0.06);
      for (let k = 0; k < 4; k++) this.mesh(d, M.cable, 0.7, 1.55 + k * 0.11, 0.035, 0.8, 0.035, 0.02);
      const led = new THREE.MeshBasicMaterial({ color: C(0.3, 2, 1.5) }); this.mesh(d, led, 1.2, 1.1, 0.045, 0.07, 0.2, 0.03);
      const box = this.box(x, 0.15, z, 1.5, 2.2, 1.5, { walk: false }), L = { x, z, yaw: Math.atan2(dx, dz), dx, dz, d, box, open: 0 };
      this.spot({ id: 'locker', pos: V(x + dx * 1.25, 0.15, z + dz * 1.25), on: () => this.s.phase === DARK && !this.g.player.hidden, prompt: () => '<kbd>E</kbd> Dolaba saklan', use: () => this.hide(L) }); this.lk.push(L);
    }));
  }
  panels() { // loudspeakers: make a noise somewhere else
    this.pn = PANELS.map((q) => {
      const x = cellX(q.c) - Math.sin(q.ry) * 0.85, z = cellZ(q.r), root = new THREE.Group(); root.position.set(x, 0.15, z); root.rotation.y = q.ry; this.add(root);
      this.mesh(root, this.g.level.mats.darkMetal, 0, 1.3, 0, 0.9, 1.1, 0.16); const m = new THREE.MeshBasicMaterial({ color: C(0.2, 1.2, 2) }); this.mesh(root, m, 0, 1.5, 0.09, 0.66, 0.4, 0.02); this.mesh(root, new THREE.MeshBasicMaterial({ color: C(2, 1.2, 0.2) }), 0, 1.05, 0.1, 0.2, 0.2, 0.04);
      const P = { m, cd: 0, to: V(cellX(q.to[0]), 0.15, cellZ(q.to[1])) };
      this.spot({ id: 'panel', pos: V(x + Math.sin(q.ry) * 0.9, 0.15, z), on: () => this.s.phase === DARK, prompt: () => (P.cd > 0 ? `Hoparlör şarj oluyor ${Math.ceil(P.cd)}` : '<kbd>E</kbd> Uzaktaki hoparlörü çal'), use: () => this.act('ring', this.pn.indexOf(P)) });
      return P;
    });
  }

  // ---------------------------------------------------------------- a shared city
  acts = ['insert', 'take', 'ring', 'hid'];
  ring(i) { const P = this.pn[i]; if (!P || P.cd > 0 || this.s.phase !== DARK) return; P.cd = 22; P.call = 5; this.g.audio.play('uiOk'); this.toast('Hoparlör çalıyor. Ses onu <b>oraya çeker</b>', 2.6); }
  hid(i, p = this.g.player) { const h = this.hunter; if (p && h) p.seenHiding = !!(h.seen === p || (h.state === 'chase' && h.last?.p === p && this.g.time - (h.last?.t ?? -9) < 0.9)); } // did it see that player climb in?
  fast() { const h = this.hunter; return [h ? [h.pos.x, h.pos.z, h.yaw, h.speedNow, h.attackP, h.meter].map((v) => Math.round(v * 100) / 100) : 0, h?.state || '', ...this.pn.map((p) => Math.ceil(p.cd) + (p.call > 0 ? 100 : 0))]; }
  fastIn(a) { const h = this.hunter; if (h && a[0]) { h.net = a[0]; if (h.state !== a[1]) { h.state = String(a[1]); h.t = 0; } } this.pn.forEach((p, i) => { const v = a[2 + i] || 0; p.call = v >= 100 ? 1 : 0; p.cd = v % 100; }); }
  onNet(w) {
    const g = this.g, s = this.s; if (s.pick.join() !== w.pick.join()) this.placeFuses();
    if (s.phase === DARK && w.phase === IDLE) { this.doors[0].want = 1; g.audio.play('gate', V(IN.x, 1, IN.z)); this.spawnHunter(); this.power(false); g.audio.play('powerDown', V(PLANT.x, 1, PLANT.z)); this.brief(); }
    if (s.f.join() !== w.f.join()) { this.showFuses(); if (s.phase === DARK) this.power(false, this.inserted / 4); }
    if (s.phase === POWER && w.phase !== POWER) { this.lights(); this.doors[0].want = 1; this.hunter?.dispose(); this.hunter = null; }
    if (this.done && !w.done) { for (const d of this.doors) d.want = 0; this.power(true); this.hunter?.dispose(); this.hunter = null; }
  }
  lights() { const g = this.g, P = g.player; if (this.in) this.unhide(); this.power(true); this.gate(false); if (inPlant(P.pos)) { P.overcharge = 20; P.energy = P.maxEnergy; } this.hud0(); }
  // what the dark does to this player alone: no weapons inside, and a way back to the door
  mine() {
    const g = this.g, P = g.player, inside = this.s.phase === DARK && !this.done && inPlant(P.pos); if (!g.net.live || inside === !!this._in) return; this._in = inside; this.gate(inside);
    if (inside) { g.cp = { pos: V(IN.x, 0.2, IN.z), yaw: Math.PI / 2 }; this.brief(); }
  }
  guest(dt) {
    this.mine(); const g = this.g, h = this.hunter, P = g.player; if (this.in) this.peek(dt); if (!h || this.s.phase !== DARK) return;
    if (h.net) { const [x, z, yaw, sp, at, me] = h.net, k = Math.min(1, dt * 10); if (Math.hypot(x - h.pos.x, z - h.pos.z) > 4) h.pos.set(x, h.pos.y, z); h.pos.x += (x - h.pos.x) * k; h.pos.z += (z - h.pos.z) * k; h.yaw += Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw)) * k; h.speedNow = sp; h.attackP = at; h.meter = me; }
    h.dist = Math.hypot(h.pos.x - P.pos.x, h.pos.z - P.pos.z); h.idle(dt); this.pulse(dt);
  }
  pulse(dt) { const h = this.hunter, P = this.g.player, d = Math.hypot(h.pos.x - P.pos.x, h.pos.z - P.pos.z); if (d < 13 && !P.dead && (this.beat = (this.beat || 0) - dt) <= 0) { this.beat = 0.42 + d * 0.055; this.g.audio.play('heart', null, 1 - d / 14); } } // heartbeat: how close it is
  // ---------------------------------------------------------------- acts
  power(on, k = on ? 1 : 0) { // k: how many of the lamps are back
    const p = this.plant; p.lamps.forEach((e, i) => { e.on = on || i < k * p.lamps.length; e.mult = on ? 1 : 0.55; }); for (const e of p.reds) e.on = !on;
    p.lampMat.color.setRGB(...(on ? [3.2, 3.6, 3.8] : k ? [0.9, 1.05, 1.1] : [0.06, 0.07, 0.08])); p.redMat.color.setRGB(...(on ? [0.35, 0.05, 0.04] : [4, 0.5, 0.3])); p.ledMat.color.setRGB(...(on ? [0.3, 2.2, 1.6] : [0.5, 0.06, 0.04]));
    this.dark = !on;
  }
  trap() {
    const g = this.g, P = g.player; this.s.phase = DARK; this.s.f = [0, 0, 0]; this.showFuses();
    this.doors[0].want = 1; g.audio.play('gate');
    if (!g.net.live) { g.cp = { pos: V(IN.x, 0.2, IN.z), yaw: Math.PI / 2 }; P.vel.set(0, 0, 0); P.setPosition(V(Math.max(P.pos.x, IN.x), P.pos.y, P.pos.z), Math.PI / 2); }
    this.spawnHunter(); const h = this.hunter; h.pos.set(cellX(15), 0.15, cellZ(8)); h.yaw = -Math.PI / 2; h.sync(); h.root.visible = false; h.em.on = false;
    const a = P.pos;
    this.scene([
      { cam: [[a.x + 4.2, 2.3, a.z + 1.6], [PLANT.x - 24, 1.6, PLANT.z]], to: [[a.x + 3.4, 2.1, a.z + 1.2], [PLANT.x - 24, 1.4, PLANT.z]], dur: 2.4, sub: [[0.3, 'Kapı!']], event: 'slam', eventAt: 0.5 },
      { cam: [[a.x + 2, 1.5, a.z - 1.2], [a.x, 1.0, a.z]], to: [[a.x + 1.6, 1.3, a.z - 0.9], [a.x, 1.0, a.z]], dur: 3.2, sub: [[0.5, 'Gücüm gidiyor… Silahlarım kapandı.'], [1.9, 'Yalnızca yürüyebiliyorum.']], event: 'dark', eventAt: 0.3 },
      { cam: [[h.pos.x - 6.5, 1.3, h.pos.z + 1.2], [h.pos.x, 1.9, h.pos.z]], to: [[h.pos.x - 4.6, 1.2, h.pos.z + 0.8], [h.pos.x, 2.0, h.pos.z]], dur: 3.4, sub: [[1.1, 'İÇERİDE BİRİ VAR.', 'AVCI']], event: 'hunter', eventAt: 0.9 },
    ], () => { g.resumePlay(); this.brief(); g.saveRun(); });
    this.events = { slam: () => { g.audio.play('slam'); g.camera.addShake(0.6); }, dark: () => this.cut(), hunter: () => { h.root.visible = true; h.em.on = true; g.audio.play('screech', g.player.pos); } };
  }
  cut() { this.power(false); this.g.audio.play('powerDown'); if (!this.g.net.live) this.gate(true); }
  gate(on) { this.g.gate = on ? OFF : null; document.body.classList.toggle('no-power', on); const P = this.g.player; if (on) { P.atk = null; P.dashT = 0; P.chg = 0; P.guarding = false; } }
  brief() { this.toast('Üç <b>sigorta</b> bul, jeneratöre tak. Koşma: <b>duyar</b>', 5); }
  spawnHunter() {
    if (this.hunter) return; const h = (this.hunter = new Hunter(this.g, this.grid, V(cellX(18), 0.15, cellZ(13))));
    h.onSpot = () => { this.g.input.rumble?.(0.8, 200); if (!this.told) { this.told = true; this.toast('SENİ GÖRDÜ! Kaç, köşeyi dön, <b>dolaba saklan</b>', 3.5); } };
    h.onCatch = (p) => { const g = this.g; if (p.damage(34, h.pos) === true) { h.caught = true; p.vel.x *= 1.6; p.vel.z *= 1.6; p.invuln = 2.2; g.audio.play('screech', h.pos); } };
    h.drag = (p) => { if (p.remote) this.g.net.emit({ k: 'ms', m: this.y.key, a: 'out', to: p.slot }); else this.unhide(); this.toast('Saklanırken seni gördü!', 2); };
  }
  out() { this.unhide(); }
  take(i) {
    const g = this.g; if (this.s.phase !== DARK || this.s.f[i] !== 0 || !this.hunter) return; this.s.f[i] = 1; this.showFuses(); g.audio.play('pickup', null, 'volt'); g.sparks.burst(this.fz[i].it.pos.clone().setY(1.1), V(0, 1, 0), C(2.4, 1.7, 0.6), 20, 4);
    this.hunter.hear(this.fz[i].it.pos, 18); this.toast(`Sigorta ${this.carried + this.inserted}/3. <b>Ses çıkardı</b>, uzaklaş!`, 2.6);
  }
  insert() {
    if (this.s.phase !== DARK) return; const g = this.g, i = this.s.f.indexOf(1); if (i < 0) { g.audio.play('empty'); return; }
    this.s.f[i] = 2; this.showFuses(); const n = this.inserted; g.audio.play('zap'); g.audio.play('powerUp', null, n); g.camera.addShake(0.3); g.sparks.burst(V(PLANT.x - 3.6, 1.5, PLANT.z), V(-1, 0.6, 0), C(0.8, 2, 2.4), 40, 7);
    if (n >= 3) { this.restorePower(); return; }
    this.power(false, n / 4); this.hunter.boost = n * 0.3; this.hunter.hear(V(PLANT.x - 4, 0, PLANT.z), 40); g.saveRun();
    this.toast(n === 1 ? 'Jeneratör öksürdü. <b>Geliyor!</b>' : 'Bir tane kaldı. Daha hızlı artık!', 3);
  }
  restorePower() {
    const g = this.g, h = this.hunter; this.s.phase = POWER; this.lights();
    const x = h.pos.x, z = h.pos.z; h.set('look');
    this.events = { lights: () => { g.audio.play('powerUp', null, 4); g.camera.addShake(0.4); }, turn: () => g.audio.play('screech', g.player.pos) };
    this.scene([
      { cam: [[PLANT.x - 9, 2.6, PLANT.z + 4.5], [PLANT.x - 1, 2, PLANT.z]], to: [[PLANT.x - 8, 3.6, PLANT.z + 5.5], [PLANT.x, 2.2, PLANT.z]], dur: 2.8, sub: [[0.5, 'Güç geri geldi. Hepsi.']], event: 'lights', eventAt: 0.1 },
      { cam: [[x - 3.6, 1.6, z + 1.8], [x, 1.7, z]], to: [[x - 3, 1.5, z + 1.5], [x, 1.8, z]], dur: 2.6, sub: [[0.4, 'Şimdi sıra bende.']], event: 'turn', eventAt: 0.3 },
    ], () => { g.resumePlay(); this.fight(V(x, 0.15, z)); g.saveRun(); this.toast('Avcı artık <b>yenilebilir</b>. Saldır!', 3.5); });
  }
  fight(pos) {
    const g = this.g; this.hunter?.dispose(); this.hunter = null;
    const e = (this.foe = g.spawnEnemy('avci', pos, { patrol: 2 })); if (!g.enemies.includes(e)) g.enemies.push(e);
    e.spawnIdx = null; e.hitTaken = true; e.setState('alert');
    const walk = e.moveToward.bind(e); // round the machines instead of into them
    e.moveToward = (t, v, dt) => { if (this.grid.clear(e.pos, t)) return walk(t, v, dt); const p = this.grid.path(e.pos, t); if (!p?.[0]) return walk(t, v, dt); walk(V(p[0].x, t.y, p[0].z), v, dt); return Math.hypot(t.x - e.pos.x, t.z - e.pos.z); };
    const see = e.canSeePlayer?.bind(e); if (see) e.canSeePlayer = (d) => see(d) || (d < 30 && !g.player.dead); // it knows the hall
  }

  // ---------------------------------------------------------------- hiding
  hide(L) {
    const g = this.g, P = g.player; P.hidden = true; P.frozen = true; this.in = L; L.box.active = false; L.open = 1; P.vel.set(0, 0, 0); P.setPosition(V(L.x, 0.16, L.z), L.yaw); P.root.visible = false;
    this.act('hid'); this.hy = 0; this.hp = 0;
    g.camera.cine = true; this.over.classList.add('on'); g.audio.play('door'); this.outT = 0.4;
  }
  unhide(p = this.g.player) {
    const g = this.g, L = this.in; if (!L) return; this.in = null; p.hidden = false; p.frozen = false; L.open = 1; p.root.visible = true; p.setPosition(V(L.x + L.dx * 1.35, 0.17, L.z + L.dz * 1.35), L.yaw); L.box.active = true;
    g.camera.cine = null; this.over.classList.remove('on'); g.camera.cam.fov = 55; g.camera.snap(p.pos, L.yaw + Math.PI); g.audio.play('door');
  }
  peek(dt) { // looking out through the slats
    const g = this.g, L = this.in, I = g.input; this.hy = Math.max(-0.7, Math.min(0.7, this.hy - I.look.x - I.move.x * dt * 1.4)); this.hp = Math.max(-0.35, Math.min(0.3, this.hp + I.look.y)); this.outT -= dt;
    const c = g.camera.cam, yaw = L.yaw + this.hy; c.position.set(L.x + L.dx * 0.5, 1.72, L.z + L.dz * 0.5); if (c.fov !== 68) { c.fov = 68; c.updateProjectionMatrix(); }
    c.lookAt(c.position.x + Math.sin(yaw) * 5, 1.5 - this.hp * 5, c.position.z + Math.cos(yaw) * 5);
    if (this.hunter?.dist < 6) { c.position.x += (Math.random() - 0.5) * 0.008; c.position.y += (Math.random() - 0.5) * 0.008; }
    g.ui.prompt('<kbd>E</kbd> Dolaptan çık'); g.ui.touchReady(true);
    if (this.outT < 0 && (I.pressed('interact') || I.pressed('jump'))) this.unhide();
  }

  // ---------------------------------------------------------------- per frame
  ambient(dt) { // also during the cutscenes
    const g = this.g, W = this.W; for (const d of this.doors) { d.k = damp(d.k, d.want, d.want ? 9 : 2, dt); this.door(d); }
    const P = g.player, inside = g.state !== 'menu' && inPlant(P.pos); W.indoor = damp(W.indoor || 0, inside ? 1 : 0, 4, dt); if (W.indoor < 0.003) W.indoor = 0;
    this.dimT = damp(this.dimT ?? 0.8, this.dark ? 0.3 : 0.8, 4, dt); W.dim = this.dimT; g.camera.homePitch = inside ? 0.44 : 0.22; W.camBoost = inside ? 0.5 : 0;
    for (const L of this.lk) { L.open = Math.max(0, L.open - dt * 1.6); L.d.rotation.y = -Math.sin(Math.min(1, L.open) * Math.PI) * 1.5; }
    if (inside) for (const f of this.fz) { f.body.rotation.y += dt * 1.5; f.body.position.y = 0.95 + Math.sin(g.time * 2.4 + f.i) * 0.06; }
    if (g.state === 'cine' && this.hunter) this.hunter.idle(dt);
  }
  door(d) { d.d.position.y = 0.15 + (1 - d.k) * 5.05; d.d.visible = d.k > 0.02; d.b.active = d.want > 0 && (d.s > 0 || !this.g.net.live || inPlant(this.g.player.pos)); } // a friend still outside may walk in
  update(dt) {
    const g = this.g, P = g.player, s = this.s;
    if (s.phase === IDLE) { if (this.W.anyPlayer((p) => inPlant(p.pos, 4))) this.trap(); return; }
    this.mine();
    if (s.phase === DARK) {
      const h = this.hunter; if (this.in) this.peek(dt);
      if (this.W.players.some((p) => !p.dead)) h.update(dt, this.W.players); else h.idle(dt);
      for (const p of this.pn) {
        p.cd = Math.max(0, p.cd - dt); p.m.color.setRGB(...(p.call > 0 ? [2.4, 0.6, 0.2] : p.cd > 0 ? [0.1, 0.2, 0.3] : [0.2, 1.2, 2]));
        if (p.call > 0) { p.call -= dt; if ((p.beep = (p.beep || 0) - dt) <= 0) { p.beep = 0.8; g.audio.play('siren', p.to); h.hear(p.to, 60); } }
      }
      this.pulse(dt);
      const st = h.state, hot = st === 'chase' || st === 'strike';
      this.W.hud.set(this, { label: hot ? 'KAÇ!' : P.hidden ? 'Saklanıyorsun' : h.meter > 0.05 ? 'Seni fark ediyor…' : st === 'investigate' || st === 'search' ? 'Arıyor' : P.noise >= 11 ? 'Koşuyorsun: duyabilir' : 'Karanlık Vardiya', color: hot ? '#ff5a4a' : h.meter > 0.05 || st === 'investigate' ? '#ffb04a' : '#8fe6ff', pips: s.f.map((v) => (v === 2 ? 1 : v === 1 ? 2 : 0)).sort((a, b) => [1, 2, 0].indexOf(a) - [1, 2, 0].indexOf(b)), bar: hot ? 1 : h.meter });
      return;
    }
    if (s.phase === POWER) {
      if (!this.foe) this.fight(V(cellX(18), 0.15, cellZ(13)));
      if (this.foe.dead || !this.foe.alive) { for (const d of this.doors) d.want = 0; this.say('Işıklar açık, kapılar açık. Çiçek jeneratörün dibinde açıyor.', 'PAS-7', 5); this.finish(); if (!g.net.live || inPlant(P.pos)) this.W.restAt(this.nearBeacon()); }
      else if (g.enemies.indexOf(this.foe) < 0) this.foe = null;
    }
  }
  nearBeacon() { let b = null, bd = 1e9; for (const c of this.g.checkpoints) { const d = Math.hypot(c.root.position.x - (PLANT.x - 28), c.root.position.z - PLANT.z); if (d < bd) { bd = d; b = c; } } b?.activate(); this.W.cpIdx = -1; return b; }
  hud0() { this.W.hud.clear(this); }

  objective() {
    const s = this.s; if (s.phase === IDLE) return 'Doğudaki <b>Santral</b>’e gir. Kök Çiçeği içeride';
    if (s.phase === POWER) return '<b>Avcı</b>’yı yen';
    return this.carried && this.carried + this.inserted === 3 ? 'Sigortaları <b>jeneratöre</b> tak' : `Sigortaları bul <b>${this.carried + this.inserted}/3</b>, jeneratöre tak <b>${this.inserted}/3</b>`;
  }
  target() {
    const s = this.s, P = this.g.player.pos; if (s.phase === IDLE) return V(PLANT.x - 25, 0, PLANT.z); if (s.phase === POWER) return this.foe?.pos || null;
    let b = null, bd = 1e9; this.fz.forEach((f, i) => { if (s.f[i] === 0) { const d = f.it.pos.distanceTo(P); if (d < bd) { bd = d; b = f.it.pos; } } });
    return b && !this.carried ? b : this.carried ? V(PLANT.x - 4, 0, PLANT.z) : null;
  }
  icons() { if (this.s.phase !== DARK) return []; return [...this.fz.filter((f, i) => this.s.f[i] === 0).map((f) => ({ x: f.it.pos.x, z: f.it.pos.z, c: '#ffc04a', r: 4 })), { x: PLANT.x, z: PLANT.z, c: '#8fe6ff', r: 5 }, ...this.lk.map((l) => ({ x: l.x, z: l.z, c: '#4a8a84', r: 2.5 }))]; }
  onRespawn() {
    if (this.in) this.unhide(); if (this.done || this.s.phase === IDLE) return;
    const P = this.g.player; if (!this.g.net.live || inPlant(this.g.cp.pos)) { P.setPosition(V(IN.x, 0.2, IN.z), Math.PI / 2); this.g.camera.snap(P.pos, Math.PI * 1.5); } this._in = false; this.hunter?.reset(V(cellX(19), 0.15, cellZ(18)));
    if (this.s.phase === DARK && !this.g.net.live) this.gate(true); this.told = false;
  }
  restore(s) { super.restore(s); this.placeFuses(); if (this.done) { for (const d of this.doors) d.want = 0; this.power(true); this.gate(false); return; } if (this.s.phase === DARK) { this.doors[0].want = 1; this.spawnHunter(); this.power(false, this.inserted / 4); this.hunter.boost = this.inserted * 0.3; this.gate(true); } if (this.s.phase === POWER) { this.doors[0].want = 1; this.power(true); } }
  afterRestore() { if (!this.g.net.guest && !this.done && this.s.phase > IDLE) this.g.cp = { pos: V(IN.x, 0.2, IN.z), yaw: Math.PI / 2 }; }
  dispose() {
    if (this.in) this.unhide(); this.gate(false); this.hunter?.dispose(); this.over.remove(); this.g.camera.homePitch = 0.22; this.g.player.hidden = false; super.dispose();
  }
}
