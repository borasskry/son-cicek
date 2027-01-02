// Flower bombs: every coloured flower (all but the golden Kök Çiçeği) hands PAS-7 a bomb of its own colour.
// Inventory, throwing, the seven blasts with their after-effects, and the small selector in the HUD.
import * as THREE from 'three';
import { glowTexture } from '../gfx/textures.js';
import { FLOWER_TYPES } from '../entities/flower.js';
import '../modes/bombs.css';

export const BOMB_MAX = 3; // per colour
export const BOMBS = {
  ates: { name: 'Alev Bombası', tip: 'yeri tutuşturur', icon: '🔥', r: 2.8, dmg: 30, knock: 5 },
  buz: { name: 'Buz Bombası', tip: 'robotları dondurur', icon: '❄', r: 3.4, dmg: 12, knock: 0 },
  volt: { name: 'Şimşek Bombası', tip: 'robottan robota sıçrar', icon: '⚡', r: 3, dmg: 30, knock: 2 },
  kalkan: { name: 'Girdap Bombası', tip: 'robotları içine çeker', icon: '🌀', r: 6, dmg: 36, knock: 7 },
  ruzgar: { name: 'Kasırga Bombası', tip: 'havaya savurur, seni de zıplatır', icon: '🌪', r: 3.8, dmg: 22, knock: 0 },
  yildiz: { name: 'Yıldız Bombası', tip: 'altı parçaya bölünür', icon: '★', r: 2.4, dmg: 30, knock: 6 },
  sifa: { name: 'Şifa Bombası', tip: 'vurduğu her robot seni onarır', icon: '✚', r: 3.4, dmg: 18, knock: 3 },
};
const ORDER = Object.keys(BOMBS);
const GRAV = 18, UP = new THREE.Vector3(0, 1, 0);
const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
const shade = (type, k) => new THREE.Color(FLOWER_TYPES[type].glow).multiplyScalar(k);

export class Bombs {
  constructor(game) {
    this.g = game; this.inv = {}; this.sel = null; this.live = []; this.zones = []; this.fx = []; this.ices = [];
    // geometry shared by every bomb and blast; only materials are made per effect
    this.geo = {
      core: new THREE.SphereGeometry(0.1, 14, 10), petal: new THREE.ConeGeometry(0.06, 0.2, 5).translate(0, 0.1, 0), ring: new THREE.RingGeometry(0.86, 1, 56),
      shell: new THREE.SphereGeometry(1, 28, 18), disc: new THREE.CircleGeometry(1, 40), ice: new THREE.ConeGeometry(0.17, 1, 5).translate(0, 0.5, 0), block: new THREE.IcosahedronGeometry(1, 0),
    };
    this.el = document.getElementById('bombs'); this.btn = document.querySelector('#touch [data-action=bomb]');
    this.el?.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-bomb]'); if (b) { e.preventDefault(); e.stopPropagation(); this.pick(b.dataset.bomb); } });
    addEventListener('keydown', (e) => { const n = /^Digit([1-7])$/.exec(e.code); if (n && this.g.state === 'play') this.pick(this.owned()[n[1] - 1]); });
  }
  // ---------------------------------------------------------------- inventory
  owned() { return ORDER.filter((t) => this.inv[t] > 0); }
  pick(t) { if (!this.inv[t] || t === this.sel) return; this.sel = t; this.g.audio.play('ui'); }
  next() { const o = this.owned(); if (o.length) this.pick(o[(o.indexOf(this.sel) + 1) % o.length]); }
  // a picked flower becomes a bomb; returns the line to show, or '' when there is nothing new to say
  gain(type, n = 1) {
    if (type === 'gizli') { for (const t of ORDER) this.inv[t] = Math.min(BOMB_MAX, (this.inv[t] || 0) + 1); this.sel = this.sel || ORDER[0]; return 'Her renkten +1 bomba'; }
    const B = BOMBS[type]; if (!B) return '';
    const had = this.inv[type] || 0; this.inv[type] = Math.min(BOMB_MAX, had + n);
    if (!this.inv[this.sel]) this.sel = type;
    this.bumpT = 0.35; this.bump = type;
    const sv = this.g.save; if (!Array.isArray(sv.bombSeen)) sv.bombSeen = [];
    if (sv.bombSeen.includes(type)) return had >= BOMB_MAX ? '' : `+${this.inv[type] - had} ${B.name}`;
    sv.bombSeen.push(type); this.g.writeSave();
    return `<b>${B.name}</b>: ${B.tip}`;
  }
  snap() { return { inv: { ...this.inv }, sel: this.sel }; }
  restore(s) {
    this.inv = {}; for (const t of ORDER) { const n = Math.floor(+s?.inv?.[t]); if (n > 0) this.inv[t] = Math.min(BOMB_MAX, n); }
    this.sel = this.inv[s?.sel] ? s.sel : this.owned()[0] || null;
  }

  // ---------------------------------------------------------------- throw
  // thumbs can't aim a lob: take the robot closest to where the camera looks, else drop it a few metres ahead
  target() {
    const g = this.g, P = g.player, f = new THREE.Vector3(-Math.sin(g.camera.yaw), 0, -Math.cos(g.camera.yaw));
    let best = null, bs = -1e9;
    for (const e of g.combat.targets()) {
      if (e === g.boss && !e.active) continue;
      const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d = Math.hypot(dx, dz) || 1; if (d > 13 || Math.abs(e.pos.y - P.pos.y) > 4) continue;
      const dot = (dx * f.x + dz * f.z) / d; if (dot < 0.35 && d > 3) continue;
      const s = dot * 6 - d * 0.5; if (s > bs) { bs = s; best = e; }
    }
    if (best) return best.pos.clone().addScaledVector(best.vel, best === g.boss ? 0 : 0.3).setY(best.pos.y + 0.3);
    const t = P.pos.clone().addScaledVector(f, 7), y = g.level.col.groundAt(t.x, t.z, P.pos.y + 1, 0.1);
    return t.setY(isFinite(y) && y > P.pos.y - 6 ? y : P.pos.y);
  }
  throwBomb() {
    const g = this.g, P = g.player, type = this.sel;
    if (this.cd > 0 || P.dead || P.frozen) return false;
    if (!type || !this.inv[type]) { g.audio.play('empty'); if (!(this.hintT > g.time)) { this.hintT = g.time + 6; g.ui.toast('Bomban yok. <b>Renkli çiçekleri</b> topla', 2); } return false; }
    const to = this.target(); this.cd = 0.45; this.inv[type]--;
    P.yaw = Math.atan2(to.x - P.pos.x, to.z - P.pos.z); P.throwAnim = 0.4; P.atk = null;
    if (!this.inv[type]) this.sel = this.owned()[0] || null;
    this.hand = { t: 0.12, type, to }; g.audio.play('bombThrow'); g.input.rumble?.(0.3, 40); // leaves the hand when the arm comes over
    return true;
  }
  release({ type, to }) {
    const P = this.g.player; if (P.dead) return;
    const from = P.pos.clone().setY(P.pos.y + 1.15).addScaledVector(P.forward(), 0.3), d = Math.hypot(to.x - from.x, to.z - from.z), T = Math.min(0.95, Math.max(0.35, d / 12));
    const vel = to.clone().sub(from).divideScalar(T); vel.y += 0.5 * GRAV * T;
    this.spawn(type, from, vel, to);
  }
  spawn(type, pos, vel, to, mini = false) {
    const g = this.g, T = FLOWER_TYPES[type], root = new THREE.Group();
    const core = new THREE.Mesh(this.geo.core, new THREE.MeshBasicMaterial({ color: new THREE.Color(T.core).lerp(new THREE.Color(T.glow), 0.5).multiplyScalar(2.2) })); root.add(core);
    const pm = new THREE.MeshStandardMaterial({ color: T.petal, emissive: T.glow, emissiveIntensity: 0.7, roughness: 0.4, side: THREE.DoubleSide });
    if (!mini) for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(this.geo.petal, pm), a = (i / 6) * Math.PI * 2; p.position.set(Math.cos(a) * 0.07, -0.02, Math.sin(a) * 0.07); p.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); root.add(p); }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: T.glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); halo.scale.setScalar(mini ? 0.7 : 1.1); root.add(halo);
    root.position.copy(pos); root.scale.setScalar(mini ? 0.8 : 1.25); g.scene.add(root);
    const b = { type, root, mats: [core.material, pm, halo.material], pos: pos.clone(), vel, life: 2.5, mini, trail: shade(type, 1.1), em: mini ? null : g.pool.add(pos, T.light, 7, 6, { priority: 2 }) };
    if (to && !mini) { b.mark = this.flat(this.geo.ring, shade(type, 0.9), to, BOMBS[type].r * 0.5, 0.55); b.to = to; }
    this.live.push(b); return b;
  }
  flat(geo, color, pos, r, opacity = 1) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(pos.x, this.floor(pos) + 0.07, pos.z); m.scale.setScalar(r); this.g.scene.add(m); return m;
  }
  floor(p) { const y = this.g.level.col.groundAt(p.x, p.z, p.y + 0.3, 0.1); return isFinite(y) && y > p.y - 4 ? y : p.y; }
  drop(m) { if (m) { this.g.scene.remove(m); m.material.dispose(); } }
  kill(b) { this.g.scene.remove(b.root); for (const m of b.mats) m.dispose(); if (b.em) this.g.pool.remove(b.em); this.drop(b.mark); }

  // ---------------------------------------------------------------- blasts
  near(c, r, h = 2.6) { return this.g.combat.targets().filter((e) => Math.hypot(e.pos.x - c.x, e.pos.z - c.z) - (e.radius || 0.5) < r && Math.abs(e.pos.y - c.y) < h && !(e === this.g.boss && !e.active)); }
  get shown() { return this.g.net.guest; } // in a shared city the host's copy of a bomb does the harm, the others only show it
  hurt(e, c, dmg, knock, info = {}) {
    if (this.shown) return;
    const d = new THREE.Vector3(e.pos.x - c.x, 0, e.pos.z - c.z); if (d.lengthSq() < 1e-4) d.set(0, 0, 1);
    e.damage(dmg, d.normalize(), knock, { breaker: true, kind: 'bomb', ...info });
  }
  explode(type, c, mini = false) {
    const g = this.g, B = BOMBS[type], r = mini ? 1.9 : B.r, col = shade(type, 1.5), T = FLOWER_TYPES[type];
    c = c.clone(); c.y = Math.max(c.y, this.floor(c) + 0.1);
    const hit = type === 'kalkan' ? [] : this.near(c, r);
    for (const e of hit) this.hurt(e, c, mini ? 16 : B.dmg, mini ? 4 : B.knock);
    for (const s of g.secrets) s.hit(c, r * 0.6);
    if (hit.length) { g.addCombo(hit.length); g.hitStop(mini ? 0.02 : 0.06); if (hit.length > 2) g.addScore(40 * hit.length, 'Toplu patlama!', c.clone().setY(c.y + 1.6), T.glow); }
    // shared look: a fresnel shell and a ground ring race outwards, a light flashes, petals and sparks fly
    const shell = new THREE.Mesh(this.geo.shell, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: shade(type, 1.2) }, uA: { value: 1 } },
      vertexShader: 'varying float vF; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vF = 1.0 - abs(dot(normalize(normalMatrix*normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vF; void main(){ float vf_ = clamp(vF, 0.0, 1.0); float a = (vf_*vf_*vf_ + 0.06) * uA; gl_FragColor = vec4(uC * a, a); }',
    }));
    shell.position.copy(c); g.scene.add(shell);
    const ring = this.flat(this.geo.ring, shade(type, 1.3), c, 0.01), em = g.pool.add(c.clone().setY(c.y + 0.8), T.light, mini ? 14 : 34, r * 3.2, { priority: 4 }), shown = type === 'kalkan' ? 2.4 : r;
    this.fx.push({ t: 0, dur: mini ? 0.3 : 0.45, tick: (k) => { const e = 1 - (1 - k) ** 3; shell.scale.setScalar(0.2 + e * shown * 0.85); shell.material.uniforms.uA.value = 1 - k; ring.scale.setScalar(0.2 + e * shown); ring.material.opacity = 1 - k; em.mult = (1 - k) ** 2; }, end: () => { this.drop(shell); this.drop(ring); g.pool.remove(em); } });
    g.glow.burst(c, col, mini ? 14 : 44, r * 2.4, 0.7, 0.2, -1.5);
    g.sparks.burst(c, UP, shade(type, 2), mini ? 8 : 26, 8, 1.6);
    g.camera.addShake(mini ? 0.12 : 0.42 * Math.min(1, 9 / Math.max(3, c.distanceTo(g.player.pos))));
    g.audio.play(mini ? 'bombMini' : 'bomb', c, type); if (!mini) g.input.rumble?.(0.6, 110);
    if (!mini) this[type](c, hit, r, col);
  }
  // red: burning ground
  ates(c, hit, r, col) {
    const g = this.g, R = 2.6, disc = this.flat(this.geo.disc, new THREE.Color(0.9, 0.24, 0.02), c, R, 0.3), em = g.pool.add(c.clone().setY(c.y + 0.7), '#ff5a2a', 14, 7, { priority: 3 });
    const y = disc.position.y, flame = [new THREE.Color(1.15, 0.34, 0.03), new THREE.Color(1, 0.14, 0.02), new THREE.Color(1.2, 0.6, 0.1)]; let hurtT = 0.4;
    this.zones.push({ t: 0, dur: 4, tick: (k, dt) => {
      const fade = Math.min(1, (1 - k) * 4); disc.material.opacity = (0.22 + Math.random() * 0.08) * fade; em.mult = (0.8 + Math.random() * 0.3) * fade;
      for (let i = 0; i < 3; i++) if (Math.random() < dt * 45 * fade) { const a = Math.random() * 7, q = Math.sqrt(Math.random()) * R; g.glow.spawn(c.x + Math.cos(a) * q, y + 0.1, c.z + Math.sin(a) * q, rnd(0.3), 1.6 + Math.random() * 1.8, rnd(0.3), flame[i], 0.45 + Math.random() * 0.4, 0.28 + Math.random() * 0.3, 0.6, 1); }
      if ((hurtT -= dt) <= 0) { hurtT = 0.4; for (const e of this.near(c, R, 1.8)) { if (!this.shown) e.damage(7, null, 0, { dot: true, kind: 'burn' }); g.glow.burst(e.chestPos(), flame[0], 5, 1.5, 0.4, 0.2, 2); } }
    }, end: () => { this.drop(disc); g.pool.remove(em); } });
  }
  // white-blue: frozen solid, and brittle while it lasts
  buz(c, hit, r) {
    const g = this.g, spikes = new THREE.Group(), mat = this.iceMat(0.75), y = this.floor(c);
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(this.geo.ice, mat), a = (i / 16) * 6.283 + rnd(0.2), q = r * (0.35 + Math.random() * 0.6); m.position.set(c.x + Math.cos(a) * q, y - 0.05, c.z + Math.sin(a) * q); m.rotation.set(Math.sin(a) * 0.5, rnd(3), -Math.cos(a) * 0.5); m.userData.h = 0.35 + Math.random() * 0.7; spikes.add(m); }
    g.scene.add(spikes);
    this.zones.push({ t: 0, dur: 3.2, tick: (k) => { const s = Math.min(1, k * 20) * Math.min(1, (1 - k) * 6); for (const m of spikes.children) m.scale.set(0.8 * s + 0.01, m.userData.h * s + 0.01, 0.8 * s + 0.01); if (Math.random() < 0.3) g.glow.spawn(c.x + rnd(r), y + 0.1, c.z + rnd(r), 0, 0.3, 0, MIST, 1.4, 0.35, 1, 0); }, end: () => { g.scene.remove(spikes); mat.dispose(); } });
    for (const e of hit) { if (e.dead) continue; if (e === g.boss) { if (e.state === 'idle') e.cd += 1.5; continue; } this.freeze(e, 3.4); }
  }
  iceMat(o) { return new THREE.MeshStandardMaterial({ color: '#bfe9ff', emissive: '#3f9fd8', emissiveIntensity: 0.45, roughness: 0.12, metalness: 0.1, transparent: true, opacity: o, flatShading: true, depthWrite: false }); }
  freeze(e, sec) {
    if (this.shown) return; const had = e.frozen; e.control(sec, true); if (!had) this.iceOn(e);
  }
  iceOn(e) {
    const m = new THREE.Mesh(this.geo.block, this.iceMat(0.42)); m.scale.set(e.radius * 1.5, e.T.height * 0.62, e.radius * 1.5); m.rotation.y = Math.random() * 6; this.g.scene.add(m); this.ices.push({ e, m });
  }
  thaw(i) {
    const { e, m } = this.ices[i], g = this.g; this.drop(m); this.ices.splice(i, 1);
    const c = m.position; g.sparks.burst(c, UP, new THREE.Color(1, 1.6, 2), 16, 5, 1.6); g.glow.burst(c, MIST, 12, 2, 0.6, 0.25, -2); g.audio.play('iceBreak', c); void e;
  }
  // blue: lightning hops from robot to robot
  volt(c, hit) {
    const g = this.g, seen = new Set(hit), col = new THREE.Color(0.5, 0.8, 3); let from = c.clone().setY(c.y + 0.6), hops = 7;
    for (const e of hit) { g.combat.arc(from, e.chestPos(), col); this.stun(e, 1.1); }
    const hop = () => {
      if (!hops--) return;
      const e = g.combat.targets().filter((q) => !seen.has(q) && !(q === g.boss && !q.active) && q.chestPos().distanceTo(from) < 6.5).sort((a, b) => a.pos.distanceTo(from) - b.pos.distanceTo(from))[0]; if (!e) return;
      seen.add(e); const p = e.chestPos(); g.combat.arc(from, p, col); g.combat.arc(from, p, col); this.hurt(e, from, 24, 2, { kind: 'zap' }); this.stun(e, 1.1);
      g.sparks.burst(p, UP, new THREE.Color(0.8, 1.2, 3), 14, 6); g.audio.play('zap', p); g.addCombo(1); from = p; g.after(0.09, hop);
    };
    if (hit.length) from = hit[hit.length - 1].chestPos(); g.after(0.09, hop);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; g.combat.arc(c, c.clone().add(new THREE.Vector3(Math.cos(a) * 2.6, 0.2 + Math.random(), Math.sin(a) * 2.6)), col); }
  }
  stun(e, sec) { if (!e.dead && e !== this.g.boss && !e.frozen) e.control(sec, false); }
  // purple: pulls everything in, then bursts
  kalkan(c, hit, r, col) {
    const g = this.g, B = BOMBS.kalkan, o = c.clone().setY(this.floor(c) + 0.9), hole = new THREE.Mesh(this.geo.core, new THREE.MeshBasicMaterial({ color: 0x05020c })); hole.position.copy(o); g.scene.add(hole);
    const rings = [0, 1, 2].map((i) => { const m = this.flat(this.geo.ring, shade('kalkan', 0.8), o, 1, 0.5); m.position.y = o.y; m.rotation.set(-Math.PI / 2 + (i - 1) * 0.35, (i - 1) * 0.3, 0); return m; });
    this.zones.push({ t: 0, dur: 1.5, tick: (k, dt) => {
      hole.scale.setScalar(2 + Math.sin(k * 40) * 0.3 + k * 2);
      rings.forEach((m, i) => { const q = 1 - ((k * 3 + i / 3) % 1); m.scale.setScalar(0.4 + q * r * 0.55); m.material.opacity = (1 - q) * 0.8; });
      for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283, q = r * (0.5 + Math.random() * 0.4); g.glow.spawn(o.x + Math.cos(a) * q, o.y + rnd(0.5), o.z + Math.sin(a) * q, -Math.cos(a) * q * 2 - Math.sin(a) * 5, 0, -Math.sin(a) * q * 2 + Math.cos(a) * 5, col, 0.5, 0.2, 0.3, 0); }
      for (const e of this.near(c, r, 3)) {
        if (e === g.boss || e.dead) continue;
        const dx = o.x - e.pos.x, dz = o.z - e.pos.z, d = Math.hypot(dx, dz) || 1, v = Math.min(8, d * 4) / Math.sqrt(e.T.mass); if (!e.frozen) e.control(0.2, false);
        e.vel.x = (dx / d) * v - (dz / d) * 2 * Math.min(1, d); e.vel.z = (dz / d) * v + (dx / d) * 2 * Math.min(1, d);
      } void dt;
    }, end: (cut) => {
      this.drop(hole); rings.forEach((m) => this.drop(m)); if (cut) return;
      const got = this.near(c, 3.2, 3); for (const e of got) this.hurt(e, o, B.dmg, B.knock); if (got.length) { g.addCombo(got.length); g.hitStop(0.07); if (got.length > 2) g.addScore(40 * got.length, 'Toplu patlama!', o.clone().setY(o.y + 1), FLOWER_TYPES.kalkan.glow); }
      for (const s of g.secrets) s.hit(c, 2);
      g.glow.burst(o, col, 70, 9, 0.7, 0.22, -1); g.sparks.burst(o, UP, shade('kalkan', 2.2), 36, 10, 1.6); g.camera.addShake(0.5); g.audio.play('bomb', o, 'yildiz');
    } });
  }
  // mint: a twister that throws robots up; stand on it and it lifts PAS-7 too
  ruzgar(c, hit, r, col) {
    const g = this.g, P = g.player, y = this.floor(c);
    for (const e of hit) { if (e.dead || e === g.boss || !e.vel) continue; if (!e.frozen) e.control(1.2, false); const a = Math.atan2(e.pos.x - c.x, e.pos.z - c.z) + 0.7, k = 1 / Math.sqrt(e.T.mass); e.vel.set(Math.sin(a) * 6 * k, 6 + 6 * k, Math.cos(a) * 6 * k); }
    const lift = !P.dead && Math.hypot(P.pos.x - c.x, P.pos.z - c.z) < 3 && Math.abs(P.pos.y - c.y) < 2;
    if (lift) { P.vel.y = 12.5; P.onGround = false; P.coyote = 0; P.airDash = true; }
    let a = 0;
    this.zones.push({ t: 0, dur: 1.3, tick: (k, dt) => { if (lift && P.vel.y > 2.5 && !g.input.held.jump) P.vel.y += 30 * dt; /* the short-hop rule is for jumps, not for this */ for (let i = 0; i < 5; i++) { a += 1.3 + dt; const h = Math.random(), q = 0.4 + h * r * 0.55, s = 7; g.glow.spawn(c.x + Math.cos(a) * q, y + h * 3.4, c.z + Math.sin(a) * q, -Math.sin(a) * s, 2.5, Math.cos(a) * s, col, 0.45 * (1 - k * 0.5), 0.16 + h * 0.2, 1.5, 0); } }, end: () => {} });
  }
  // pink: six shards hop outwards and go off one after another
  yildiz(c) {
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.3, b = this.spawn('yildiz', c.clone().setY(c.y + 0.4), new THREE.Vector3(Math.cos(a) * 4.6, 6.5 + (i % 3) * 1.1, Math.sin(a) * 4.6), null, true); b.arm = 0.3; }
  }
  // green: what it takes from robots it gives back
  sifa(c, hit, r, col) {
    const g = this.g, P = g.player, heal = Math.round(Math.min(P.maxHp - P.hp, 10 + hit.length * 8)); if (P.dead) return;
    for (let i = 0; i < 24; i++) { const p = c.clone().add(new THREE.Vector3(rnd(r * 0.6), Math.random() * 1.2, rnd(r * 0.6))), v = P.pos.clone().setY(P.pos.y + 0.8).sub(p).multiplyScalar(1.5); g.glow.spawn(p.x, p.y, p.z, v.x, v.y + 1, v.z, col, 0.75, 0.16, 0.3, 0); }
    if (heal > 0) { P.hp += heal; const s = g.toScreen(P.pos.clone().setY(P.pos.y + 1.7)); if (s) g.ui.popup(`+${heal} gövde`, s.x, s.y, '#7dff9a'); }
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const g = this.g, inp = g.input, col = g.level.col;
    this.cd = Math.max(0, (this.cd || 0) - dt);
    if (g.state === 'play') { if (inp.pressed('bombNext')) this.next(); if (inp.pressed('bomb')) this.throwBomb(); }
    if (this.hand && (this.hand.t -= dt) <= 0) { const h = this.hand; this.hand = null; this.release(h); }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i], step = b.vel.clone().multiplyScalar(dt), l = step.length() || 1e-5; b.life -= dt; b.arm = (b.arm || 0) - dt;
      const wall = col.raycast(b.pos, step.clone().divideScalar(l), l, 'solid') < l, prev = b.pos.y; if (!wall) b.pos.add(step); b.vel.y -= GRAV * dt;
      const gy = col.groundAt(b.pos.x, b.pos.z, Math.max(prev, b.pos.y), 0.05, 0.05); let boom = wall || b.life <= 0;
      if (b.pos.y <= gy + 0.08) { b.pos.y = gy + 0.08; boom = true; }
      if (!boom && b.arm <= 0) boom = g.combat.targets().some((e) => !(e === g.boss && !e.active) && e.chestPos().distanceTo(b.pos) < (e.radius || 0.5) + 0.45);
      b.root.position.copy(b.pos); b.root.rotation.x += dt * 9; b.root.rotation.z += dt * 5; if (b.em) b.em.pos.copy(b.pos);
      if (b.mark) { b.mark.material.opacity = 0.35 + 0.25 * Math.sin(b.life * 30); }
      g.glow.spawn(b.pos.x + rnd(0.04), b.pos.y, b.pos.z + rnd(0.04), 0, 0.2, 0, b.trail, 0.4, b.mini ? 0.12 : 0.2, 1, 0);
      if (b.pos.y < col.killY) { this.kill(b); this.live.splice(i, 1); } else if (boom) { this.kill(b); this.live.splice(i, 1); this.explode(b.type, b.pos, b.mini); }
    }
    for (const list of [this.fx, this.zones]) for (let i = list.length - 1; i >= 0; i--) { const z = list[i]; z.t += dt; if (z.t >= z.dur) { list.splice(i, 1); z.end(); } else z.tick(z.t / z.dur, dt); }
    for (let i = this.ices.length - 1; i >= 0; i--) { const { e, m } = this.ices[i]; m.position.copy(e.pos).setY(e.pos.y + e.T.height * 0.5); if (!e.frozen || e.dead) this.thaw(i); }
    if (this.bumpT > 0) this.bumpT -= dt;
  }
  clear() {
    for (const b of this.live) this.kill(b); for (const z of [...this.fx, ...this.zones]) z.end(true); for (const q of this.ices) { this.drop(q.m); q.e.frozen = false; q.e.ctlT = 0; }
    this.live = []; this.fx = []; this.zones = []; this.ices = []; this.cd = 0; this.hand = null;
  }
  // ---------------------------------------------------------------- HUD (runs in every state: it hides itself)
  hud() {
    if (!this.el) return;
    const on = this.g.state === 'play', o = this.owned(), key = on ? o.map((t) => t + this.inv[t]).join() + this.sel + (this.bumpT > 0 ? this.bump : '') : 'off';
    if (key === this._key) return; this._key = key;
    this.el.classList.toggle('on', on && !!o.length);
    if (on) this.el.innerHTML = o.map((t, i) => `<button data-bomb="${t}" class="${t === this.sel ? 'sel' : ''}${this.bumpT > 0 && this.bump === t ? ' bump' : ''}" style="--c:${FLOWER_TYPES[t].glow}" aria-label="${BOMBS[t].name}"><span>${BOMBS[t].icon}</span><b>${this.inv[t]}</b><kbd>${i + 1}</kbd></button>`).join('') + (this.sel ? `<em style="color:${FLOWER_TYPES[this.sel].glow}">${BOMBS[this.sel].name}</em>` : '');
    if (this.btn) { const t = this.sel; this.btn.classList.toggle('none', !t); this.btn.style.setProperty('--c', t ? FLOWER_TYPES[t].glow : '#8796b0'); this.btn.firstChild.textContent = t ? BOMBS[t].icon : '✹'; this.btn.querySelector('b').textContent = t ? this.inv[t] : ''; }
  }
}
const MIST = new THREE.Color(0.55, 0.85, 1.1);
