// BASINÇ (Kanal Mahallesi). Three valves out on the water, each reached in its own way: drifting rafts, planks that
// sink under you, a geyser that throws you up to a tower. Opening the first starts the pressure clock; all three have
// to be open before it runs out. Then the cistern drains and the flower rises.
import { mergeStatic } from '../gfx/merge.js';
import * as THREE from 'three';
import { Mission, V, C } from './mission.js';

const TIME = 95;
// west canal runs along z at x -108, north canal along x at z -108, east canal along z at x -36
const VALVES = [
  { x: -108, z: -52, y: 0.35, title: 'Sallar' },
  { x: -52, z: -108, y: 0.35, title: 'Batan kalaslar' },
  { x: -36, z: -89, y: 4.9, title: 'Gayzer' },
];

export class Valves extends Mission {
  constructor(g, W, y) {
    super(g, W, y); this.s = { open: [0, 0, 0], t: 0 };
    const M = g.level.mats, rust = new THREE.MeshStandardMaterial({ color: 0xd05a2a, roughness: 0.5, metalness: 0.55, map: M.paintMetal.map }); this.rust = rust;
    this.v = VALVES.map((q, i) => {
      const root = new THREE.Group(); root.position.set(q.x, q.y, q.z); this.add(root);
      this.mesh(root, M.darkMetal, 0, 0.45, 0, 0.5, 0.9, 0.5); const w = new THREE.Group(); w.position.y = 1.05; root.add(w);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 28), rust); ring.rotation.x = Math.PI / 2; w.add(ring); for (let k = 0; k < 2; k++) { const b = this.mesh(w, rust, 0, 0, 0, 0.84, 0.05, 0.06); b.rotation.y = k * Math.PI / 2; }
      const led = new THREE.MeshBasicMaterial({ color: C(2.4, 0.4, 0.2) }); this.mesh(root, led, 0, 0.92, 0, 0.56, 0.06, 0.56);
      const em = this.light(q.x, q.y + 1.6, q.z, '#ff6a3a', 14, 9, { priority: 1 }), v = { ...q, w, led, em, spin: 0 };
      this.spot({ id: 'valve' + i, pos: V(q.x, q.y, q.z), on: () => !this.done && !this.s.open[i], prompt: () => '<kbd>E</kbd> Vanayı çevir', use: () => this.act('turn', i) }); return v;
    });
    const metal = (x, yy, z, sx, sy, sz, mat = M.darkMetal) => { const r = new THREE.Group(); this.add(r); this.mesh(r, mat, x, yy + sy / 2, z, sx, sy, sz); this.box(x, yy, z, sx, sy, sz); };
    // 1. rafts: out from the middle bridge (z -72) to the valve platform at z -52, drifting across the channel
    metal(-108, -0.1, -52.4, 3.2, 0.45, 3.6); this.rafts = [[-67.6, 0], [-64, 2], [-60.4, 4], [-56.8, 1]].map(([z, ph], i) => this.raft(-108, z, ph, i % 2 ? 1 : -1, 1.5, false));
    // 2. planks: from the north bridge (x -72) east to the valve at x -52; they go under a moment after you step on
    metal(-52, -0.1, -108, 2.6, 0.45, 3); this.planks = [-67.7, -64.7, -61.7, -58.7, -55.6].map((x) => { const r = new THREE.Group(); this.add(r); const m = new THREE.MeshStandardMaterial({ map: M.crate.map, roughness: 0.7 }); this.mesh(r, m, 0, -0.11, 0, 1.7, 0.22, 2.4); for (const s of [-1, 1]) this.mesh(r, rust, 0, 0.02, s * 1.1, 1.72, 0.06, 0.08); const b = this.mover(x, -0.02, -108, 1.7, 0.22, 2.4, { cam: false }); return { r, m, b, x, y: 0.2, t: 0 }; });
    // 3. geyser: a grate in the east canal, a tower with the valve on top
    metal(-36, -0.1, -84, 3, 0.3, 2.6, rust); this.gey = { pos: V(-36, 0.2, -84), t: 0 };
    for (const [x, z] of [[-37.1, -90.1], [-34.9, -90.1], [-37.1, -87.9], [-34.9, -87.9]]) metal(x, -1.5, z, 0.22, 6.2, 0.22); metal(-36, 4.7, -89, 3, 0.2, 3);
    { const r = new THREE.Group(); this.add(r); for (const s of [-1, 1]) this.mesh(r, rust, -36 + s * 1.45, 5.3, -89, 0.06, 0.06, 3); this.mesh(r, rust, -36, 5.3, -90.45, 3, 0.06, 0.06); }
    // fences: the rafts and the planks are the only way out; each comes down once its valve is open
    this.fences = [this.fence(-108, -69.6, -49.4, false), this.fence(-108, -69.6, -49.4, true)];
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 5, 14, 1, true), new THREE.MeshBasicMaterial({ color: C(0.5, 1.2, 1.3), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); col.position.set(-36, 2.6, -84); this.jet = this.add(col);
    this.gl = this.light(-36, 1.2, -84, '#7ff0ff', 12, 9);
    // pipes feeding the cistern light up as the valves open
    this.pipes = [[-90, -72, 32, 0], [-72, -92, 0, 34], [-54, -72, 32, 0]].map(([x, z, lx, lz]) => { const m = new THREE.MeshBasicMaterial({ color: C(0.25, 0.06, 0.04) }), r = new THREE.Group(); this.add(r); this.mesh(r, m, x, 0.19, z, lx ? 20 : 0.12, 0.05, lz ? 20 : 0.12); return m; });
  }
  get running() { return !this.done && this.s.t > 0; } set running(v) { void v; }
  get tense() { return this.s.t > 0 && this.s.t < 25; }
  raft(x, z, ph, dir, amp) {
    const r = new THREE.Group(); this.add(r); const M = this.g.level.mats; this.mesh(r, M.crate, 0, -0.1, 0, 1.9, 0.2, 1.9); for (const s of [-1, 1]) { const b = this.mesh(r, this.rust, s * 0.6, -0.34, 0, 0.5, 1.9, 0.5, new THREE.CylinderGeometry(0.5, 0.5, 1, 12)); b.rotation.x = Math.PI / 2; }
    const lamp = new THREE.MeshBasicMaterial({ color: C(0.4, 2.4, 1.9) }); for (const a of [-1, 1]) for (const b of [-1, 1]) this.mesh(r, lamp, a * 0.88, 0.03, b * 0.88, 0.09, 0.07, 0.09);
    mergeStatic(r); return { r, x, z, ph, dir, amp, b: this.mover(x, -0.02, z, 1.9, 0.2, 1.9, { cam: false }) };
  }
  fence(c, a, b, alongX) { // both banks of the channel from a to b, and the far end
    const root = new THREE.Group(), boxes = [], M = this.g.level.mats, w = 2.75; this.add(root);
    const wall = (x, z, sx, sz) => { const n = Math.round(Math.max(sx, sz) / 2.5); for (let i = 0; i <= n; i++) this.mesh(root, M.darkMetal, x + (sx > sz ? (i / n - 0.5) * sx : 0), 1.3, z + (sz > sx ? (i / n - 0.5) * sz : 0), 0.1, 2.6, 0.1); for (const y of [0.5, 1, 1.5, 2, 2.55]) this.mesh(root, y > 2.5 ? this.rust : M.cable, x, y, z, Math.max(0.05, sx - 0.1), 0.05, Math.max(0.05, sz - 0.1)); boxes.push(this.box(x, -0.5, z, Math.max(0.15, sx), 3.6, Math.max(0.15, sz), { cam: false, walk: false })); };
    const L = b - a, m = (a + b) / 2; for (const s of [-1, 1]) alongX ? wall(m, c + s * w, L, 0.06) : wall(c + s * w, m, 0.06, L); alongX ? wall(b, c, 0.06, w * 2) : wall(c, b, w * 2, 0.06);
    return { root, boxes, k: 0 };
  }
  acts = ['turn'];
  onNet(w) { this.s.open.forEach((v, i) => { if (v && !w.open[i]) { this.v[i].spin = 1.6; this.g.audio.play('valve', this.v[i]); } }); if (this.done && !w.done && this.here) { this.g.audio.play('powerUp', null, 3); this.g.camera.addShake(0.5); } }
  turn(i) {
    const g = this.g, s = this.s; if (this.done || s.open[i]) return; s.open[i] = 1; this.v[i].spin = 1.6; g.audio.play('valve', this.v[i]); g.camera.addShake(0.2); const n = s.open.filter(Boolean).length; g.addScore(150, 'Vana', V(this.v[i].x, this.v[i].y + 1.5, this.v[i].z));
    if (n === 1) { s.t = TIME; this.toast(`Basınç yükseliyor! <b>${TIME} saniyede</b> üç vana`, 4); }
    if (n === 3) { s.t = 0; this.drain(); } else if (n === 2) this.toast('Bir vana kaldı!', 2.2);
  }
  drain() {
    const g = this.g; this.events = { burst: () => { g.audio.play('powerUp', null, 3); g.camera.addShake(0.7); for (let i = 0; i < 5; i++) g.glow.burst(V(-72 + (i - 2) * 3, 0.5, -72), C(0.4, 1.6, 1.4), 40, 7, 1.3, 0.22, 3); this.finish(); } };
    this.scene([{ cam: [[-60, 5, -58], [-72, 0.8, -72]], to: [[-63, 3.6, -61], [-72, 1, -72]], dur: 4, sub: [[0.3, 'Üçü de açık. Su çekiliyor.'], [2.1, 'Çiçek adada, nefes alıyor.']], event: 'burst', eventAt: 0.7 }], () => g.resumePlay());
  }
  fail() { const g = this.g; this.s.t = 0; this.s.open = [0, 0, 0]; g.audio.play('shieldBreak'); g.camera.addShake(0.4); this.toast('Basınç düştü, vanalar kapandı. <b>Sırayı değiştirip</b> yeniden dene', 3.6); }
  ambient(dt) {
    const g = this.g, near = this.W.awake({ x: -72, z: -72 }, 75);
    this.v.forEach((v, i) => { const on = this.done || this.s.open[i]; v.spin = Math.max(0, v.spin - dt); v.w.rotation.y += dt * (v.spin > 0 ? 7 : 0); v.led.color.setRGB(...(on ? [0.3, 2.4, 1.6] : [2.4, 0.4, 0.2])); v.em.color.set(on ? '#3affc0' : '#ff6a3a'); this.pipes[i].color.setRGB(...(on ? [0.3, 2.4, 1.7] : [0.3, 0.07, 0.04])); });
    this.fences.forEach((f, i) => { const open = this.done || this.s.open[i]; f.k = Math.max(0, Math.min(1, f.k + (open ? dt : -dt) * 1.2)); f.root.position.y = -f.k * 3; f.root.visible = f.k < 1; for (const b of f.boxes) b.active = !open; });
    if (!near || g.state === 'paused') return;
    const riders = this.W.players, col = g.level.col, on = (b) => riders.filter((p) => !p.dead && p.onGround && Math.abs(p.pos.y - b.maxY) < 0.1 && p.pos.x > b.minX - 0.2 && p.pos.x < b.maxX + 0.2 && p.pos.z > b.minZ - 0.2 && p.pos.z < b.maxZ + 0.2);
    const hold = (b) => { for (const p of on(b)) p.safeT = 0.4; }; // never come back to a spot that has floated away
    for (const r of this.rafts) { const x = r.x + Math.sin(this.W.time * 0.75 + r.ph) * 1.25 * r.dir, y = 0.02 + Math.sin(g.time * 1.7 + r.ph) * 0.04; col.moveTo(r.b, x, y - 0.1, r.z, riders); r.r.position.set(x, y, r.z); r.r.rotation.z = Math.sin(g.time * 1.3 + r.ph) * 0.03; hold(r.b); }
    for (const p of this.planks) {
      const step = on(p.b).length > 0; if (step && !p.t) { p.t = 0.001; g.audio.play('land', p.r.position); } if (p.t) { p.t += dt; if (p.t > 4.2) p.t = 0; }
      const sink = p.t > 0.75 && p.t < 3.3 ? Math.min(1, (p.t - 0.75) * 1.7) : p.t >= 3.3 ? 1 - Math.min(1, (p.t - 3.3) * 1.4) : 0, shake = p.t > 0.1 && p.t < 0.8 ? Math.sin(g.time * 50) * 0.02 : 0; p.y = 0.2 - sink * 1.3;
      col.moveTo(p.b, p.x, p.y - 0.22, -108, riders); p.r.position.set(p.x + shake, p.y, -108); p.m.color.setRGB(1, p.t ? 0.6 : 1, p.t ? 0.5 : 1); hold(p.b);
    }
    // geyser: breathes in, then blows
    const G = this.gey; G.t = this.W.time % 3.4; const blow = G.t > 2.3; this.jet.visible = blow; this.gl.mult = blow ? 1.6 : 0.5 + 0.5 * (G.t / 2.3);
    if (blow) { const k = Math.min(1, (G.t - 2.3) * 5); this.jet.scale.set(1, k, 1); this.jet.position.y = 0.2 + 2.5 * k; for (let i = 0; i < 2; i++) g.glow.spawn(-36 + (Math.random() - 0.5), 0.4, -84 + (Math.random() - 0.5), (Math.random() - 0.5) * 2, 7 + Math.random() * 3, (Math.random() - 0.5) * 2, C(0.5, 1.2, 1.4), 1, 0.3, 0.5, -9); if (!G.was) g.audio.play('dash', G.pos); }
    else if (Math.random() < G.t * 0.2) g.glow.spawn(-36 + (Math.random() - 0.5), 0.3, -84 + (Math.random() - 0.5), 0, 1.5, 0, C(0.3, 0.8, 0.9), 0.8, 0.2, 1, 0);
    G.was = blow; if (blow) for (const p of riders) if (!p.dead && Math.hypot(p.pos.x + 36, p.pos.z + 84) < 1.15 && p.pos.y < 1 && p.vel.y < 9) { p.vel.y = 17.4; p.onGround = false; p.fly = true; g.audio.play('whooshBig'); }
    for (const p of riders) if (p.fly) { if (p.vel.y > 2.5 && !p.onGround) { if (p === g.player && !g.input.held.jump) p.vel.y += 30 * dt; } else p.fly = false; } // the jump key does not shape this one
  }
  update(dt) {
    const s = this.s; if (s.t > 0 && this.W.players.some((p) => !p.dead)) { const a = Math.ceil(s.t); s.t -= dt; if (s.t <= 10 && Math.ceil(s.t) !== a) this.g.audio.play('tick'); if (s.t <= 0) { this.fail(); return; } this.W.hud.set(this, { label: `Basınç · ${Math.ceil(s.t)} sn`, color: s.t < 20 ? '#ff6a4a' : '#5ff0d0', pips: s.open.map((v) => (v ? 1 : 0)), bar: s.t / TIME }); }
  }
  objective() { const n = this.s.open.filter(Boolean).length; return `Kanaldaki <b>üç vanayı</b> aç <b>${n}/3</b>${n ? '' : '. İlk vana süreyi başlatır'}`; }
  target() { const P = this.g.player.pos; let b = null, bd = 1e9; this.v.forEach((v, i) => { if (!this.s.open[i]) { const d = Math.hypot(v.x - P.x, v.z - P.z); if (d < bd) { bd = d; b = v; } } }); return b && V(b.x, b.y, b.z); }
  icons() { return this.v.map((v, i) => ({ x: v.x, z: v.z, c: this.s.open[i] ? '#3affc0' : '#ff8a4a', r: 4.5 })); }
  onRespawn() { if (this.s.t > 0) { this.s.t = 0; this.s.open = [0, 0, 0]; } }
  restore(s) { super.restore(s); if (!this.done) { this.s.t = 0; this.s.open = [0, 0, 0]; } }
}
