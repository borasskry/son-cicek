// FIRTINA AVI (Gökdelen Çatıları). Searchlight drones sweep the roofs: stay out of their light, tune three antennas,
// then stand on the highest roof and let the storm chase you. Every bolt that lands beside a lightning rod charges
// it; three charged rods blow the cage open.
import * as THREE from 'three';
import { Mission, V, C } from './mission.js';
import { ROOF } from '../world/city.js';
import { dampAngle } from '../core/math.js';

const ANT = [{ x: 70, z: 64, y: ROOF.podium }, { x: 58, z: 91.5, y: ROOF.a }, { x: 72.5, z: 93.5, y: ROOF.b }];
const RODS = [{ x: 82.2, z: 57.5 }, { x: 93.8, z: 56 }, { x: 87.5, z: 70 }];
// each drone walks a loop above one roof
const DRONES = [
  { y: ROOF.podium, pts: [[66, 54], [76, 54], [76, 76], [65, 76], [65, 64]], v: 2.9 },
  { y: ROOF.a, pts: [[50, 82], [62, 82], [62, 94.5], [50, 94.5]], v: 2.5 },
  { y: ROOF.b, pts: [[69.5, 83.5], [79.5, 83.5], [79.5, 95], [69.5, 95]], v: 2.5 },
];
const R = 2.3;

export class Storm extends Mission {
  constructor(g, W, y) {
    super(g, W, y); this.s = { ant: [0, 0, 0], rod: [0, 0, 0], phase: 0 }; this.bolts = [];
    const M = g.level.mats, white = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide });
    this.an = ANT.map((q, i) => {
      const root = new THREE.Group(); root.position.set(q.x, q.y, q.z); this.add(root); this.mesh(root, M.darkMetal, 0, 0.5, 0, 0.9, 1, 0.9); this.mesh(root, M.darkMetal, 0, 1.6, 0, 0.22, 1.6, 0.22); this.box(q.x, q.y, q.z, 0.9, 1.05, 0.9, { walk: false });
      const dish = new THREE.Group(); dish.position.y = 2.6; root.add(dish); const b = new THREE.Mesh(new THREE.SphereGeometry(1.35, 22, 8, 0, Math.PI * 2, 0, 0.85), white); b.rotation.x = -Math.PI / 2; b.position.z = -1.05; b.scale.y = 1; b.rotation.x = -1.2; dish.add(b); this.mesh(dish, M.darkMetal, 0, 0.1, 0.5, 0.05, 0.05, 1.3);
      const led = new THREE.MeshBasicMaterial({ color: C(2.4, 0.5, 0.2) }); this.mesh(dish, led, 0, 0.12, 1.15, 0.14, 0.14, 0.14); this.mesh(root, led, 0, 0.8, 0.46, 0.4, 0.14, 0.03);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 60, 8, 1, true), new THREE.MeshBasicMaterial({ color: C(0.5, 1.3, 2.4), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); beam.position.y = 32; beam.visible = false; root.add(beam);
      const em = this.light(q.x, q.y + 1.5, q.z + 1, '#ff8a4a', 11, 8, { priority: 1 }), a = { ...q, root, dish, led, em, beam, yaw: i * 2 };
      this.spot({ id: 'ant' + i, pos: V(q.x, q.y, q.z + 1.1), on: () => !this.done && !this.s.ant[i] && !this.tune, prompt: () => '<kbd>E</kbd> Anteni ayarla', use: () => this.start(i) }); return a;
    });
    this.rods = RODS.map((q) => {
      const root = new THREE.Group(); root.position.set(q.x, ROOF.top, q.z); this.add(root); this.mesh(root, M.darkMetal, 0, 0.2, 0, 1, 0.4, 1); this.mesh(root, M.darkMetal, 0, 2.4, 0, 0.12, 4.6, 0.12); this.box(q.x, ROOF.top, q.z, 0.5, 4, 0.5, { walk: false });
      const coil = new THREE.MeshBasicMaterial({ color: C(0.2, 0.25, 0.5) }); for (let k = 0; k < 4; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.3 - k * 0.04, 0.05, 6, 20), coil); t.rotation.x = Math.PI / 2; t.position.y = 1 + k * 0.45; root.add(t); }
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.35, 2.5, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C(0.3, 0.8, 1.6), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })); ring.position.y = 0.04; root.add(ring);
      return { ...q, coil, ring, em: this.light(q.x, ROOF.top + 2, q.z, '#6a8aff', 10, 8) };
    });
    this.dr = DRONES.map((q) => this.drone(q));
  }
  get running() { return !this.done && (this.s.phase === 1 || !!this.tune || this.hot > 0); } set running(v) { void v; }
  get tense() { return this.hot > 0 || (this.s.phase === 1 && this.up); }
  drone(q) {
    const root = new THREE.Group(); this.add(root); const M = this.g.level.mats; this.mesh(root, M.darkMetal, 0, 0, 0, 0.7, 0.3, 0.7, new THREE.SphereGeometry(0.7, 14, 10));
    const ro = []; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { this.mesh(root, M.darkMetal, a * 0.35, 0.05, b * 0.35, 0.5, 0.05, 0.05).rotation.y = a * b * 0.78; const r = this.mesh(root, M.cable, a * 0.55, 0.13, b * 0.55, 0.6, 0.02, 0.07); ro.push(r); }
    const eye = new THREE.MeshBasicMaterial({ color: C(3, 2.6, 1.6) }); this.mesh(root, eye, 0, -0.2, 0, 0.3, 0.2, 0.3, new THREE.SphereGeometry(0.5, 12, 8));
    const H = 6, geo = new THREE.CylinderGeometry(0.15, R, H, 30, 1, true); geo.translate(0, -H / 2, 0);
    const cone = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: C(1, 0.85, 0.5) } }, vertexShader: 'varying float vH; varying float vF; void main(){ vH = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }', fragmentShader: 'uniform vec3 uC; varying float vH; varying float vF; void main(){ float vh_ = clamp(vH, 0.0, 1.0); float vf_ = clamp(vF, 0.0, 1.0); float a = (0.06 + 0.3 * vh_) * vf_; gl_FragColor = vec4(uC * a, a); }' })); root.add(cone);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C(0.9, 0.75, 0.42), transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false })); this.add(disc);
    return { ...q, root, ro, eye, cone, disc, H, i: 0, x: q.pts[0][0], z: q.pts[0][1], see: 0, stun: 0, em: this.light(q.pts[0][0], q.y + 2, q.pts[0][1], '#ffe2a0', 22, 9) };
  }
  acts = ['tuned', 'blind'];
  blind(i) { const d = this.dr[i]; if (!d || d.stun > 0) return; const g = this.g; d.stun = 7; g.audio.play('crackle', d.root.position); g.sparks.burst(d.root.position, V(0, -1, 0), C(2, 1.6, 0.8), 24, 5); this.toast('Projektör 7 sn kör', 1.6); }
  fast() { return [this.up ? 1 : 0, ...this.dr.flatMap((d) => [d.x, d.z, d.see, d.stun].map((v) => Math.round(v * 100) / 100))]; }
  fastIn(h) { this.up = !!h[0]; this.dr.forEach((d, i) => { [d.nx, d.nz, d.see, d.stun] = h.slice(1 + i * 4, 5 + i * 4); d.fresh = 1; }); }
  onNet(w) { const g = this.g; if (this.s.ant.some((v, i) => v && !w.ant[i])) g.audio.play('checkpoint'); if (this.s.phase && !w.phase && this.here) { g.flashK = 1; g.audio.play('thunder'); } if (this.done && !w.done && this.here) { g.audio.play('shieldBreak'); g.camera.addShake(0.6); g.flashK = 1; } }
  guest(dt) {
    if (this.tune) this.tuning(dt);
    this.dr.forEach((d, i) => { if (!d.stun) for (const o of this.g.combat.projectiles) if (o.owner === 'player' && o.pos.distanceTo(d.root.position) < 1.3) { o.life = 0; this.act('blind', i); } });
  }
  // ---- antenna: stop the needle inside the green band three times, the band shrinks
  start(i) { const P = this.g.player; P.frozen = true; P.vel.set(0, 0, 0); const a = this.an[i]; P.yaw = Math.atan2(a.x - P.pos.x, a.z - P.pos.z); this.tune = { i, n: 0, t: 0, dir: 1, grace: 0.25, ...this.zone(0) }; this.g.audio.play('holo'); this.g.gate = ['attack', 'shoot', 'bomb', 'dash', 'guard']; }
  zone(n) { const w = [0.26, 0.2, 0.15][n], a = 0.1 + Math.random() * (0.8 - w); return { a, b: a + w, sp: [0.62, 0.8, 1][n] }; }
  stop() { if (!this.tune) return; this.tune = null; this.g.player.frozen = false; this.g.gate = null; this.W.hud.clear(this); }
  tuning(dt) {
    const g = this.g, T = this.tune, I = g.input, a = this.an[T.i]; T.t += dt * T.sp; T.grace -= dt; const m = Math.abs(((T.t * 2) % 2) - 1); a.yaw += dt * (m - 0.5) * 3;
    if (g.player.hurtT > 0 || (T.grace < 0 && Math.hypot(I.move.x, I.move.y) > 0.75)) { this.stop(); return; } // pulling the stick away lets go
    this.W.hud.set(this, { label: 'Yeşile gelince bas', color: '#9fd4ff', pips: [0, 1, 2].map((k) => (k < T.n ? 1 : 0)), zone: [T.a, T.b], mark: m }); g.ui.prompt('<kbd>E</kbd> Sinyali yakala'); g.ui.touchReady(true);
    if (T.grace < 0 && (I.pressed('interact') || I.pressed('jump'))) {
      if (m >= T.a - 0.015 && m <= T.b + 0.015) { T.n++; g.audio.play('combo', null, T.n * 4); g.camera.addShake(0.08); if (T.n >= 3) { const i = T.i; this.stop(); this.act('tuned', i); return; } Object.assign(T, this.zone(T.n)); T.grace = 0.15; }
      else { T.n = Math.max(0, T.n - 1); Object.assign(T, this.zone(T.n)); T.grace = 0.35; g.audio.play('empty'); g.audio.play('crackle', a); g.sparks.burst(V(a.x, a.y + 2.5, a.z), V(0, 1, 0), C(2, 1.4, 0.6), 14, 4); }
    }
  }
  tuned(i) {
    if (this.s.ant[i]) return; const g = this.g, n = (this.s.ant[i] = 1, this.s.ant.filter(Boolean).length); g.audio.play('checkpoint'); g.addScore(200, 'Anten', V(this.an[i].x, this.an[i].y + 2, this.an[i].z));
    if (n < 3) { this.toast(`Anten <b>${n}/3</b> yayında`, 2.4); g.saveRun(); return; }
    this.s.phase = 1; const B = RODS[2]; this.events = { call: () => { g.flashK = 1; g.audio.play('thunder'); this.strike(V(88, ROOF.top, 62), 0, true); } };
    this.scene([{ cam: [[76, 17, 84], [88, 13, 60]], to: [[78, 15.6, 80], [88, 13, 58]], dur: 4.4, sub: [[0.3, 'Üç anten, tek bulut. Fırtına artık beni dinliyor.'], [2.3, 'Yıldırımı <b>paratonerlerin</b> yanına çekmeliyim.'.replace(/<\/?b>/g, '')]], event: 'call', eventAt: 1.3 }], () => { g.resumePlay(); this.toast('En üst çatıya çık. Yıldırım <b>seni</b> izler', 4); g.saveRun(); }); void B;
  }
  // ---- lightning
  strike(p, dmg, free) {
    const g = this.g; g.combat.telegraph(p, 1.7, free ? 0.2 : 1.35, C(0.5, 0.9, 2.2)); this.bolts.push({ p: p.clone(), t: free ? 0.2 : 1.35, dmg });
  }
  land(b) {
    const g = this.g, p = b.p, top = p.clone().setY(p.y + 26); top.x += 3; for (let k = 0; k < 4; k++) g.combat.arc(top, p, C(1.2, 1.6, 3)); g.flashK = Math.max(g.flashK, 0.55); g.audio.play('zap', p); g.audio.play('explode', p); g.sparks.burst(p.clone().setY(p.y + 0.2), V(0, 1, 0), C(1, 1.6, 3), 40, 9, 2); g.glow.burst(p.clone().setY(p.y + 0.4), C(0.7, 1.2, 2.6), 26, 5, 0.6, 0.25, 0); g.camera.addShake(0.35);
    for (const q of this.W.players) if (!q.dead && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < 1.75 && Math.abs(q.pos.y - p.y) < 2 && b.dmg) q.damage(b.dmg, p);
    if (this.s.phase !== 1 || !b.dmg) return;
    this.rods.forEach((r, i) => { if (!this.s.rod[i] && Math.hypot(r.x - p.x, r.z - p.z) < 2.9 && Math.abs(p.y - ROOF.top) < 1.5) { this.s.rod[i] = 1; const n = this.s.rod.filter(Boolean).length; g.audio.play('powerUp', null, n); g.addScore(250, 'Yakalandı', V(r.x, ROOF.top + 3, r.z)); this.toast(`Paratoner <b>${n}/3</b> doldu`, 2); if (n === 3) this.burst(); } });
  }
  burst() { const g = this.g, k = this.y.kok.pos; for (const r of this.rods) for (let n = 0; n < 3; n++) g.combat.arc(V(r.x, ROOF.top + 4.5, r.z), V(k.x, k.y + 1.2, k.z), C(0.8, 1.6, 3)); g.audio.play('shieldBreak'); g.camera.addShake(0.8); g.flashK = 1; this.say('Kafes kırıldı. Teşekkürler gökyüzü.', 'PAS-7', 4); this.finish(); }

  ambient(dt) {
    const g = this.g; if (!this.W.awake({ x: 72, z: 72 }, 85)) return;
    this.an.forEach((a, i) => { const on = this.done || this.s.ant[i]; a.dish.rotation.y = on ? dampAngle(a.dish.rotation.y, Math.atan2(88 - a.x, 62 - a.z), 2, dt) : a.yaw; a.dish.rotation.x = -0.5; a.led.color.setRGB(...(on ? [0.4, 1.6, 3] : [2.4, 0.5, 0.2])); a.em.color.set(on ? '#6ab8ff' : '#ff8a4a'); a.beam.visible = !!on && !this.done; a.beam.material.opacity = 0.25 + Math.sin(g.time * 6) * 0.1; if (!on && !this.tune) a.yaw += dt * 0.25; });
    this.rods.forEach((r, i) => { const on = this.s.rod[i] || this.done; r.coil.color.setRGB(...(on ? [0.7, 1.7, 3.4] : [0.2, 0.25, 0.5])); r.ring.visible = this.s.phase === 1 && !on; r.ring.material.opacity = 0.4 + Math.sin(g.time * 5) * 0.2; r.em.mult = on ? 1.5 : this.s.phase ? 0.6 : 0.2; });
    for (const d of this.dr) {
      const off = this.done; d.root.visible = d.disc.visible = !off; d.em.on = !off; if (off) continue; d.stun = Math.max(0, d.stun - dt);
      const [tx, tz] = d.pts[d.i], dx = tx - d.x, dz = tz - d.z, l = Math.hypot(dx, dz), hunt = d.prey && d.see > 0.05; let sp = d.stun > 0 ? 0 : d.v, gx = dx / (l || 1), gz = dz / (l || 1);
      if (hunt && !d.stun) { const px = d.prey.pos.x - d.x, pz = d.prey.pos.z - d.z, q = Math.hypot(px, pz) || 1; gx = px / q; gz = pz / q; sp = Math.min(3.4, q * 2); } else if (l < 0.3) d.i = (d.i + 1) % d.pts.length;
      if (d.fresh > 0) { d.fresh -= dt; d.x += (d.nx - d.x) * Math.min(1, dt * 8); d.z += (d.nz - d.z) * Math.min(1, dt * 8); } // as the host sees it
      else if (g.state !== 'paused' || g.net.live) { d.x += gx * sp * dt; d.z += gz * sp * dt; }
      const hot = d.see > 0.05, wob = d.stun > 0 ? Math.sin(g.time * 30) * 0.2 : 0; d.root.position.set(d.x, d.y + d.H + Math.sin(g.time * 2 + d.y) * 0.1 - (d.stun > 0 ? 1.2 : 0), d.z); d.root.rotation.z = wob; d.ro.forEach((r) => (r.rotation.y += dt * 40)); d.disc.position.set(d.x, d.y + 0.05, d.z); d.disc.visible = d.cone.visible = d.stun <= 0; d.em.pos.set(d.x, d.y + 2.2, d.z); d.em.mult = d.stun > 0 ? 0 : 1;
      d.cone.material.uniforms.uC.value.setRGB(...(hot ? [1.3, 0.25, 0.12] : [1, 0.85, 0.5])); d.disc.material.color.setRGB(...(hot ? [1.6, 0.25, 0.12] : [0.9, 0.75, 0.42])); d.em.color.set(hot ? '#ff4a2a' : '#ffe2a0'); d.eye.color.setRGB(...(d.stun > 0 ? [0.2, 0.2, 0.2] : hot ? [4, 0.4, 0.2] : [3, 2.6, 1.6]));
    }
  }
  update(dt) {
    const g = this.g, P = g.player; if (this.tune) this.tuning(dt);
    for (const b of this.bolts) if ((b.t -= dt) <= 0) this.land(b); this.bolts = this.bolts.filter((b) => b.t > 0); if (this.done) return;
    // searchlights
    this.hot = Math.max(0, (this.hot || 0) - dt); let seen = 0;
    for (const d of this.dr) {
      if (d.stun > 0) { d.see = 0; continue; }
      for (const o of g.combat.projectiles) if (o.owner === 'player' && o.pos.distanceTo(d.root.position) < 1.3) { o.life = 0; this.blind(this.dr.indexOf(d)); }
      let prey = null; for (const p of this.W.players) if (!p.dead && Math.hypot(p.pos.x - d.x, p.pos.z - d.z) < R && p.pos.y > d.y - 0.6 && p.pos.y < d.y + 4) prey = p;
      d.see = Math.max(0, Math.min(1, d.see + (prey ? dt / 0.85 : -dt * 0.9))); d.prey = prey || (d.see > 0 ? d.prey : null); seen = Math.max(seen, d.see);
      if (d.see >= 1 && (d.cd = (d.cd || 0) - dt) <= 0) { d.cd = 1.15; if (!this.hot) g.audio.play('siren', d.root.position); this.hot = 4; this.strike(d.prey.pos.clone().setY(d.y), 15); } // it calls the lightning on you
    }
    if (seen > 0.05 && !this.tune) this.W.hud.set(this, { label: seen >= 1 ? 'Işıktan çık!' : 'Projektör seni yakalıyor', color: '#ff6a4a', bar: seen });
    // the hunt on the top roof
    const q = this.W.players.find((p) => !p.dead && Math.abs(p.pos.y - ROOF.top) < 2.5 && p.pos.x > 78 && p.pos.x < 98 && p.pos.z > 46 && p.pos.z < 78); this.up = !!q;
    if (this.s.phase === 1) {
      if (q) { this.nextT = (this.nextT ?? 1.5) - dt; if (this.nextT <= 0) { this.nextT = 2.5; this.strike(q.pos.clone().setY(ROOF.top), 18); g.audio.play('crackle', q.pos); } }
      if (q) this.W.hud.set(this, { label: 'Yıldırımı paratonere çek, sonra kaç', color: '#9fd4ff', pips: this.s.rod });
    } void P;
  }
  objective() { const s = this.s, n = s.ant.filter(Boolean).length; if (!s.phase) return `Çatılardaki <b>antenleri</b> ayarla <b>${n}/3</b><br>Projektörlerin ışığına girme`; return this.up ? 'Paratonerin yanında dur, daire dolunca <b>kaç</b>' : 'En üst çatıya çık'; }
  target() { const P = this.g.player.pos; if (this.s.phase) { if (!this.up) return V(88, ROOF.top, 62); const i = this.s.rod.indexOf(0); return i < 0 ? null : V(RODS[i].x, ROOF.top, RODS[i].z); } let b = null, bd = 1e9; ANT.forEach((a, i) => { if (!this.s.ant[i]) { const d = Math.hypot(a.x - P.x, a.z - P.z) + Math.abs(a.y - P.y) * 3; if (d < bd) { bd = d; b = a; } } }); return b && V(b.x, b.y, b.z); }
  icons() { return this.s.phase ? RODS.map((r, i) => ({ x: r.x, z: r.z, c: this.s.rod[i] ? '#6ab8ff' : '#8a94c8', r: 4 })) : ANT.map((a, i) => ({ x: a.x, z: a.z, c: this.s.ant[i] ? '#6ab8ff' : '#ff8a4a', r: 4.5 })); }
  onRespawn() { this.stop(); this.bolts = []; for (const d of this.dr) d.see = 0; this.hot = 0; }
  dispose() { this.stop(); super.dispose(); }
}
