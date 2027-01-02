// Free-roam rules for the one-map city: where you are, what guards what, and what is left to find.
// Nothing here moves the player. Beacons light by proximity, each district's guards close their yard only
// while you are inside it, Kök Çiçekleri can be taken in any order and KOLOS wakes once all of them are home.
// A district whose data names a `mission` is won by that mission (src/missions/) instead of by clearing its guards.
// Rules for anything that runs in the world: state in flat, serialisable snap()/restore(); distances through
// anyPlayer()/nearest(); random picks made once and stored.
import * as THREE from 'three';
import { THEMES } from '../world/themes.js';
import { DISTRICTS, districtAt, districtWeights, cullChunks } from '../world/city.js';
import { makeNeonEnv } from '../gfx/envmap.js';
import { disposeTree } from '../core/dispose.js';
import { WHEEL } from '../world/garden.js';
import { MISSIONS, MissionHud } from '../missions/index.js';
import { CityEvents } from './events.js';

const KEYS = ['market', 'canal', 'factory', 'roofs', 'garden'];
export const NUM = ['Sıfır', 'Bir', 'İki', 'Üç', 'Dört', 'Beş', 'Altı', 'Yedi'];
const ACTIVE_R = 58; // enemies, flowers and pickups further than this sleep
const BOSS_R = 27;
const _c = new THREE.Color();

export class OpenWorld {
  constructor(game) {
    this.g = game; this.w = {}; this.key = null; this.visited = new Set(); this.target = null; this.cardT = 0;
    const g = game, def = g.def, L = g.level;
    // one yard per district: its guards, its cage, its flower
    this.yards = KEYS.map((key) => {
      const D = def.districts[key], a = D.arena, rx = a.rx ?? a.r, rz = a.rz ?? a.r, y = a.y ?? 0.15;
      const yard = { key, x: a.x, z: a.z, rx, rz, y, roof: a.y !== undefined, locked: false, cleared: false, taken: false, hits: 0 };
      yard.enemies = D.mission ? [] : g.enemies.filter((e) => this.inside(yard, e.home, 0));
      yard.kok = g.flowers.find((f) => f.t.goal && this.inside(yard, f.pos, 0));
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 2.6, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.4, 0.2), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, wireframe: true }));
      cage.position.copy(yard.kok.pos).setY(yard.kok.pos.y + 1.3); g.scene.add(cage); yard.cage = cage;
      yard.kok.sealed = true; // the golden flower blooms only once its guards are down
      yard.beam = this.beam(yard.kok.pos, '#9fc4ff');
      return yard;
    });
    this.hud = new MissionHud(g);
    for (const y of this.yards) { const k = def.districts[y.key].mission; if (k) y.mission = new MISSIONS[k](g, this, y); }
    this.missions = this.yards.flatMap((y) => (y.mission ? [y.mission] : []));
    this.events = new CityEvents(g, this);
    this.setupRides();
    this.treeBeam = this.beam(new THREE.Vector3(0, 9, 0), '#b6ff8a'); this.treeBeam.visible = false;
    // air of the city: fog, sky and ambient light are mixed from the district themes around the player
    this.mix = {};
    for (const k of Object.keys(DISTRICTS)) {
      const th = THEMES[DISTRICTS[k].theme], col = {}, num = {};
      for (const [n, v] of Object.entries(th)) { if (typeof v === 'string' && v[0] === '#') col[n] = new THREE.Color(v); else if (typeof v === 'number') num[n] = v; }
      this.mix[k] = { col, num, th };
      if (g.envCache[DISTRICTS[k].theme] === undefined) g.envCache[DISTRICTS[k].theme] = makeNeonEnv(g.renderer.renderer, th);
    }
    L.theme = { ...L.theme }; this.air = {}; // colours as THREE.Color, blended in place
    this.envK = 1; this.envBase = g.scene.environmentIntensity;
    this.atmosphere(g.player.pos);
    this.update2(0);
  }

  // ---------------------------------------------------------------- places
  inside(y, p, margin = 0) { return Math.abs(p.x - y.x) < y.rx - margin && Math.abs(p.z - y.z) < y.rz - margin && Math.abs(p.y - y.y) < 2.5; }
  get taken() { return this.yards.filter((y) => y.taken).length; }
  get ready() { return this.taken === this.yards.length; }
  goalOf(key) { if (key === 'plaza') return new THREE.Vector3(0, 0, 0); const y = this.yards.find((q) => q.key === key); return (!y.cleared && y.mission?.target()) || y.kok.pos; }
  get total() { return this.yards.length; }
  // every player in the world (co-op adds the others); missions ask these instead of reading g.player
  get players() { return this.g.net.bodies; }
  // a clock both sides of a shared city agree on: whatever moves by itself reads this
  get time() { return this.g.net.time; }
  anyPlayer(fn) { return this.players.some((p) => !p.dead && fn(p)); }
  nearest(pos) { let b = null, bd = 1e9; for (const p of this.players) { if (p.dead) continue; const d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z); if (d < bd) { bd = d; b = p; } } return b; }
  get active() { return this.missions.find((m) => m.running) || null; }
  // the marked destination: the player's pick on the map, otherwise the closest flower still out there
  get goal() {
    if (this.ready) return 'plaza';
    if (this.target && this.target !== 'plaza' && !this.yards.find((y) => y.key === this.target).taken) return this.target;
    if (this.target === 'plaza') return 'plaza';
    if (this.active) return this.active.y.key;
    const p = this.g.player.pos; let best = null, bd = 1e9;
    for (const y of this.yards) if (!y.taken) { const d = Math.hypot(y.x - p.x, y.z - p.z); if (d < bd) { bd = d; best = y.key; } }
    return best || 'plaza';
  }
  setTarget(key) { this.target = key; this.g.updateObjective(); }
  storm() { return (this.w.roofs || 0) > 0.5; }

  beam(pos, color) {
    const h = 60, m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.28, h, 12, 1, true), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(color) }, uT: { value: 0 } },
      vertexShader: 'varying float vH; varying float vF; void main(){ vH = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uC; uniform float uT; varying float vH; varying float vF; void main(){ float vh_ = clamp(vH, 0.0, 1.0); float vf_ = clamp(vF, 0.0, 1.0); float a = pow(max(0.0, 1.0 - vh_), 1.4) * vf_ * vf_ * (0.42 + 0.08 * sin(uT * 2.0 - vh_ * 30.0)); gl_FragColor = vec4(uC * a, a); }',
    }));
    m.position.set(pos.x, pos.y + h / 2, pos.z); this.g.scene.add(m); return m;
  }
  dropBeam(b) { if (b) { this.g.scene.remove(b); disposeTree(b); } }

  // ---------------------------------------------------------------- yards
  wall(cx, cz, len, alongX, y, h = 6) {
    // bright at the ground, gone by head height: the barrier must be readable without veiling the fight or the camera
    const g = this.g, mh = len > 8 ? 2.4 : 4, N = 32;
    if (!this.fade) { const d = new Uint8Array(N * 4); for (let i = 0; i < N; i++) { const v = (1 - i / (N - 1)) ** 2 * (i % 4 < 2 ? 1 : 0.55) * 255; d.set([v, v, v, 255], i * 4); } this.fade = new THREE.DataTexture(d, 1, N); this.fade.magFilter = THREE.LinearFilter; this.fade.needsUpdate = true; }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, mh), new THREE.MeshBasicMaterial({ map: this.fade, color: new THREE.Color(0.35, 1.2, 0.15), transparent: true, opacity: 0.5, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    mesh.position.set(cx, y + mh / 2, cz); if (!alongX) mesh.rotation.y = Math.PI / 2; g.scene.add(mesh);
    const box = g.level.col.addCentered(cx, y, cz, alongX ? len : 0.6, h, alongX ? 0.6 : len, { cam: false, walk: false });
    return { mesh, box };
  }
  ring(x, z, rx, rz, lenX, lenZ, y) { return [this.wall(x, z - rz, lenX, true, y), this.wall(x, z + rz, lenX, true, y), this.wall(x - rx, z, lenZ, false, y), this.wall(x + rx, z, lenZ, false, y)]; }
  // a guard lured, thrown or pulled out of its yard can't be reached through the barrier: bring it home
  recall(e) {
    const g = this.g; e.outT = 0; e.ctlT = 0; e.frozen = false; e.pos.copy(e.home); e.vel.set(0, 0, 0); e.lastSeen.copy(g.player.pos); e.setState('alert'); e.sync();
    g.glow.burst(e.chestPos(), new THREE.Color(0.4, 1.4, 0.25), 24, 3, 0.7, 0.1, -1);
  }
  lock(y) {
    for (const e of y.enemies) if (!e.dead && !this.inside(y, e.pos, 0.8)) this.recall(e); // standing in the gateway counts as outside
    const g = this.g; y.locked = true; y.hits = g.damageTaken; g.arena = y;
    g.arenaWalls = y.roof ? this.ring(y.x, y.z, y.rx, y.rz, y.rx * 2, y.rz * 2, y.y) : this.ring(y.x, y.z, y.rx + 0.6, y.rz + 0.6, 6, 6, 0);
    g.ui.toast('VİRÜS BARİYERİ! Bölgeyi temizle'); g.audio.play('gate');
  }
  // what a mission pays: parts for the workshop and, by the flower, a weapon the next district can use
  reward(y) { this.events.parts(9, y.kok.pos.clone().setY(y.kok.pos.y + 1)); const q = y.kok.pos; if (this.nearest(q) && this.anyPlayer((p) => Math.hypot(p.pos.x - q.x, p.pos.z - q.z) < 30)) this.g.weapons.place({ market: 'kilic', canal: 'kalkan', factory: 'top', roofs: 'cekic', garden: 'kalkan' }[y.key], new THREE.Vector3(q.x + 1.8, q.y + 0.3, q.z)); }
  unlock(y, cleared) {
    const g = this.g;
    for (const w of g.arenaWalls || []) { g.scene.remove(w.mesh); disposeTree(w.mesh); w.box.active = false; }
    g.arenaWalls = []; y.locked = false; g.arena = null;
    if (!cleared) return;
    this.open(y); g.ui.toast(y.mission ? '<b>Kök Çiçeği</b> açıyor!' : 'Mahalle temizlendi. <b>Kök Çiçeği</b> açıyor!', 3); g.audio.play('checkpoint'); g.audio.play('grow'); if (y.mission) this.reward(y);
    g.glow.burst(y.kok.pos.clone().setY(y.kok.pos.y + 0.5), new THREE.Color(1.8, 1.4, 0.6), 60, 4, 1.3, 0.16, -1);
    if (g.damageTaken === y.hits) g.ach.unlock('kusursuz');
    g.saveRun();
  }
  open(y) {
    y.cleared = true; y.kok.sealed = false; if (y.beam) y.beam.material.uniforms.uC.value.set('#ffcf7a');
    if (y.cage) { this.g.scene.remove(y.cage); disposeTree(y.cage); y.cage = null; } }
  canTake(f) { const y = this.yards.find((q) => q.kok === f); return !y || y.cleared; }
  onKok(f) {
    const g = this.g, y = this.yards.find((q) => q.kok === f); if (!y) return;
    y.taken = true; this.dropBeam(y.beam); y.beam = null; if (this.target === y.key) this.target = null;
    const n = this.taken, D = g.def.districts[y.key];
    g.ui.toast(`<b>Kök Çiçeği ${n}/${this.total}</b>`, 3.2); g.audio.play('grow'); g.camera.addShake(0.25);
    g.glow.burst(f.pos.clone().setY(f.pos.y + 1), new THREE.Color(1.8, 1.4, 0.6), 90, 6, 1.4, 0.18, -1);
    this.say(n === this.total ? 'Hepsi bende. Şehrin ortasındaki Kalp Ağacı’na dönme vakti.' : D.kokLine, 'PAS-7', 5);
    if (n === this.total) this.treeBeam.visible = true;
    this.checkDistrict(y.key); g.saveRun();
  }
  checkFlower(f) { this.checkFlowers(f.district); this.dirty = (this.dirty || 0) + 1; if (this.dirty >= 4) { this.dirty = 0; this.g.saveRun(); } }
  checkFlowers(key) { const g = this.g; if (key && !g.flowers.some((f) => f.alive && !f.extra && f.district === key)) g.ach.unlock('bahcivan'); }
  // achievements are earned per district now that there are no stages
  checkDistrict(key) {
    const g = this.g; this.checkFlowers(key);
    if (g.levelDiff === 'zor' && g.deaths === 0) g.ach.unlock('paslanmaz');
  }
  say(text, who = 'PAS-7', dur = 4.5) { this.g.ui.holoSub(who, text); this.sayT = dur; }

  // ---------------------------------------------------------------- air
  atmosphere(p) {
    const g = this.g, L = g.level, w = districtWeights(p.x, p.z, this.w), A = this.air;
    const ks = Object.keys(w).filter((k) => w[k] > 0.001);
    for (const n of Object.keys(this.mix.market.col)) { const c = A[n] || (A[n] = new THREE.Color()); let s = 0; c.setRGB(0, 0, 0); for (const k of ks) { const v = this.mix[k].col[n]; if (v) { c.add(_c.copy(v).multiplyScalar(w[k])); s += w[k]; } } if (s > 0) c.multiplyScalar(1 / s); }
    const names = new Set(ks.flatMap((k) => Object.keys(this.mix[k].num)));
    for (const n of names) { let v = 0, s = 0; for (const k of ks) { const q = this.mix[k].num[n]; if (q !== undefined) { v += q * w[k]; s += w[k]; } } L.theme[n] = v / s; }
    if (g.weather?.kind === 'clear') return; // the finale owns the sky
    g.scene.fog.color.copy(A.fog); g.scene.fog.density = L.theme.fogDensity; g.scene.background.copy(A.bg);
    L.hemi.color.copy(A.hemiSky); L.hemi.groundColor.copy(A.hemiGround); L.moon.color.copy(A.moon);
    L.mats.fogCard.uniforms.uColor.value.copy(A.mist);
    const u = L.sky?.material.uniforms; if (u?.uGlow) u.uGlow.value.copy(A.sky || A.mist); if (u?.uGain && L.theme.skyGain) u.uGain.value = L.theme.skyGain;
    const In = this.indoor || 0; if (In) { _c.set('#152a30'); g.scene.fog.color.lerp(_c, In); g.scene.fog.density += (0.026 - g.scene.fog.density) * In; g.scene.background.lerp(_c, In); }
    if (g.steam) g.steam.uniforms.uFogDensity.value = g.scene.fog.density;
    let rain = 0; for (const k of ks) rain += w[k] * (g.def.districts[k].rain ?? 1);
    g.rain.uniforms.uIntensity.value = rain * (1 - In);
  }
  enter(key, dt) {
    const g = this.g, first = !this.visited.has(key), D = DISTRICTS[key], data = g.def.districts[key], L = g.level;
    this.key = key; this.visited.add(key); g.distKey = key;
    this.envNext = g.envCache[D.theme];
    g.renderer.setVolume(g.pool, THEMES[D.theme].vol || {}); g.audio.setRain(data.rain ?? 1);
    if (dt === 0 || g.state !== 'play') { g.scene.environment = this.envNext; this.envNext = null; if (g.state !== 'play') { this.key = null; this.visited.delete(key); } return; }
    g.ui.chapterCard({ title: D.title, place: key === 'plaza' ? `Kök Çiçeği ${this.taken}/${this.total}` : this.yards.find((y) => y.key === key).taken ? 'Kök Çiçeği alındı' : 'Neonkent' }, true); this.cardT = first ? 3 : 1.8;
    if (first) this.say(data.line, 'PAS-7', 5);
    void L;
  }

  // ---------------------------------------------------------------- per frame
  // runs in every state (menu, cinematics, play): scenery culling and air
  update2(dt) {
    const g = this.g, c = g.camera.cam.position, p = g.state === 'play' || g.state === 'dead' ? g.player.pos : c;
    this.viewDist = Math.max(70, Math.min(150, 1.8 / Math.max(0.012, g.scene.fog.density)));
    cullChunks(g.level, c.x, c.z, this.viewDist);
    this.atmosphere(p);
    if (this.envNext) { this.envK -= dt * 2.5; if (this.envK <= 0.25) { g.scene.environment = this.envNext; this.envNext = null; } } else this.envK = Math.min(1, this.envK + dt * 1.5);
    g.scene.environmentIntensity = (g.level.theme.envInt ?? this.envBase) * this.envK;
    this.hud.update(dt); for (const m of this.missions) m.ambient(dt);
    for (const y of this.yards) { if (y.beam) y.beam.material.uniforms.uT.value = g.time; if (y.cage) y.cage.rotation.y += dt; }
    this.treeBeam.material.uniforms.uT.value = g.time;
    const vis = g.state !== 'menu'; for (const y of this.yards) if (y.beam) y.beam.visible = vis;
  }
  awake(pos, r = ACTIVE_R) { return this.players.some((p) => (pos.x - p.pos.x) ** 2 + (pos.z - p.pos.z) ** 2 < r * r); }

  update(dt) {
    const g = this.g, p = g.player;
    const key = districtAt(p.pos.x, p.pos.z).key;
    if (key !== this.key && g.state === 'play') { // a few metres of slack so a border does not flicker
      this.pend = this.pend === key ? this.pend : (this.pendT = 0, key); this.pendT += dt;
      if (this.key === null || this.pendT > 0.5) { this.enter(key, 1); this.pend = null; }
    } else this.pend = null;
    if (this.cardT > 0 && (this.cardT -= dt) <= 0) g.ui.chapterCard(null, false);
    if (this.sayT > 0 && (this.sayT -= dt) <= 0 && !g.interactables.some((i) => i.playing)) g.ui.holoSub(null);
    this.rides(dt); g.net.simming = g.net.onMission = true;
    for (const m of this.missions) if (!m.done || m.lingers) { if (g.net.guest) m.guest(dt); else m.update(dt); } // in a shared city the host runs the missions
    g.net.simming = g.net.onMission = false; this.events.update(dt);
    if (p.dead && !g.net.live) return;
    // beacons
    for (const c of p.dead ? [] : g.checkpoints) {
      const d = Math.hypot(c.root.position.x - p.pos.x, c.root.position.z - p.pos.z); if (d > 4.5 || Math.abs(c.root.position.y - p.pos.y) > 2) continue;
      if (c.activate()) {
        g.cp = g.cpSpawn(c); g.ui.toast('Kontrol noktası: ilerleme kaydedildi'); g.audio.play('checkpoint'); p.hp = Math.min(p.maxHp, p.hp + g.diff.cpHeal);
        g.glow.burst(c.root.position.clone().setY(c.root.position.y + 1.6), new THREE.Color(0.4, 1.2, 2), 40, 3.5, 0.9, 0.12, -1);
        this.cpIdx = g.checkpoints.indexOf(c); g.saveRun();
      } else if (d < 3) this.restAt(c);
    }
    const mine = !g.net.guest; // in a shared city the host keeps the yards and wakes KOLOS
    // guarded yards
    for (const y of mine ? this.yards : []) {
      if (y.cleared) continue;
      if (y.mission) { if (y.mission.done) { y.hits = -1; this.unlock(y, true); } continue; }
      const alive = y.enemies.some((e) => !e.dead);
      if (!alive) { if (!y.locked) { y.hits = -1; g.arena = y; } this.unlock(y, true); continue; }
      if (y.locked) for (const e of y.enemies) { if (e.dead || this.inside(y, e.pos, -1)) e.outT = 0; else if ((e.outT = (e.outT || 0) + dt) > 3) this.recall(e); }
      if (!y.locked && this.anyPlayer((q) => !q.dead && this.inside(y, q.pos, 1.5))) this.lock(y);
      else if (y.locked && !this.players.some((q) => this.inside(y, q.pos, -3))) this.unlock(y, false); // knocked off the roof: walk back in when ready
    }
    // the heart of the city
    const b = g.boss, near = Math.max(Math.abs(p.pos.x), Math.abs(p.pos.z));
    if (b && !b.active && !b.dead) {
      if (mine && this.ready && this.players.some((q) => !q.dead && Math.max(Math.abs(q.pos.x), Math.abs(q.pos.z)) < BOSS_R - 3)) g.bossIntro();
      else if (!this.ready && near < 15 && !(this.hintT > g.time)) { this.hintT = g.time + 25; this.say(`Gri Çürüme köklere sarılmış. ${NUM[this.total]} Kök Çiçeği olmadan uyandırmamalıyım. (${this.taken}/${this.total})`, 'PAS-7', 5); }
    }
    const fight = b && b.active && !b.dead && near < 60;
    if (fight) g.audio.setMusic('boss', { root: 50 }); else if (this.key && !(b && b.dead)) g.audio.setMusic('explore', { root: g.def.districts[this.key].root });
  }
  bossWalls() { return this.ring(0, 0, BOSS_R + 2, BOSS_R + 2, (BOSS_R + 2) * 2, (BOSS_R + 2) * 2, 0); }
  objective() {
    const ev = this.events.objective(); if (ev) return ev;
    const k = this.goal, D = DISTRICTS[k];
    const m = this.active || (this.key && this.yards.find((y) => y.key === this.key && !y.cleared)?.mission);
    if (m) { const t = m.objective(); if (t) return t; }
    if (this.ready) return NUM[this.total] + ' Kök Çiçeği sende. <b>Merkez Meydanı</b>’na, Kalp Ağacı’na git';
    return `Kök Çiçekleri <b>${this.taken}/${this.total}</b> · istediğin mahalleden başla<br>İşaretli: <b>${D.title}</b>`;
  }

  // ---------------------------------------------------------------- save
  restAt(c) { const i = this.g.checkpoints.indexOf(c); if (i < 0 || i === this.cpIdx) return; this.cpIdx = i; this.g.cp = this.g.cpSpawn(c); this.g.saveRun(); }
  // the fight for the square starts again from the square, not from wherever the last beacon was lit
  atHeart() { const c = this.g.checkpoints.reduce((a, b) => (b.root.position.length() < a.root.position.length() ? b : a)); c.activate(); this.restAt(c); }
  snap() { return { t: this.yards.filter((y) => y.taken).map((y) => y.key), v: [...this.visited], g: this.target, cp: this.cpIdx ?? -1, on: this.g.checkpoints.flatMap((c, i) => (c.active ? [c.def.id] : [])), sec: this.g.secrets.map((s) => ({ b: !!s.broken, g: !s.flower?.alive })), park: !!(this.g.parkour && !this.g.parkour.flower.alive), m: Object.fromEntries(this.missions.map((m) => [m.y.key, m.snap()])) }; }
  restore(s) {
    const g = this.g;
    for (const y of this.yards) {
      if (y.mission) { if (s.m?.[y.key]) y.mission.restore(s.m[y.key]); if (y.mission.done) this.open(y); } else if (y.enemies.every((e) => e.dead)) this.open(y);
      if (s.t?.includes(y.key)) { y.taken = true; if (y.mission) y.mission.done = true; this.open(y); this.dropBeam(y.beam); y.beam = null; }
    }
    this.treeBeam.visible = this.ready;
    this.visited = new Set(s.v || []); this.target = s.g || null;
    g.checkpoints.forEach((c, i) => { if (s.on?.includes(c.def.id)) c.activate(); if (i === s.cp) { this.cpIdx = i; g.cp = g.cpSpawn(c); } });
    for (const m of this.missions) m.afterRestore?.();
    g.secrets.forEach((q, i) => { const r = s.sec?.[i]; if (!r) return; if (r.b) q.breakBarricade(true); if (r.g && q.flower?.alive) q.flower.dispose(); });
    if (s.park && g.parkour) { g.parkour.flower.dispose(); g.parkour.done = true; }
  }
  // ---------------------------------------------------------------- rides of the fun fair
  setupRides() {
    const w = this.g.level.wheel; if (!w) return;
    for (const c of w.cabins) c.box = this.g.level.col.addMover(WHEEL.x, -50, WHEEL.z, 2.3, 0.2, 2.1, { cam: false });
    w.a = 0; this.rides(0, true);
  }
  rides(dt, force) {
    const L = this.g.level, w = L.wheel; if (!w || (!force && !this.awake({ x: WHEEL.x, z: WHEEL.z }, 80))) return;
    w.a = this.time * 0.085; w.rim.rotation.x = w.a;
    w.cabins.forEach((c, i) => {
      const a = w.a + (i / WHEEL.n) * Math.PI * 2, y = WHEEL.y - Math.cos(a) * WHEEL.r, z = WHEEL.z - Math.sin(a) * WHEEL.r;
      c.root.position.set(WHEEL.x - 144, y - 0.0, z); L.col.moveTo(c.box, WHEEL.x, y - 0.2, z, this.players);
    });
    L.carousel.root.rotation.y += dt * 0.3; L.carousel.horses.forEach((h, i) => { h.position.y = 1.5 + Math.sin(L.carousel.root.rotation.y * 4 + i * 2) * 0.22; });
  }
  onRespawn() { for (const m of this.missions) m.onRespawn(); }
  dispose() {
    this.events.dispose(); for (const m of this.missions) m.dispose(); this.hud.dispose();
    for (const y of this.yards) { this.dropBeam(y.beam); if (y.cage) { this.g.scene.remove(y.cage); disposeTree(y.cage); } }
    this.dropBeam(this.treeBeam); this.fade?.dispose(); this.g.ui.chapterCard(null, false); this.g.scene.environmentIntensity = this.envBase;
  }
}
