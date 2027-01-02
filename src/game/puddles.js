// Elektrikli su: shoot a robot that stands in one of these and the current runs through everybody in the water.
// Playing together the host's city decides; the others ask for it and are shown it.
// Light robots lose their balance at once, heavy ones most of it. PAS-7 gets a shock too when standing in it.
import * as THREE from 'three';

const R = 2.1, REST = 7, C = (r, g, b) => new THREE.Color(r, g, b), BLUE = C(0.5, 1.5, 2.8), V = (x, y, z) => new THREE.Vector3(x, y, z);
let geo = null, mats = null;
function assets() {
  if (geo) return;
  const edge = (a) => R * (1 + 0.09 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5) + 0.03 * Math.sin(a * 9 + 2)), pts = [], rim = [], tone = [], n = 56;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push(new THREE.Vector2(Math.sin(a) * edge(a), Math.cos(a) * edge(a))); }
  for (let i = 0; i <= n; i++) { const p = pts[i % n]; rim.push(p.x, p.y, 0, p.x * 0.72, p.y * 0.72, 0); tone.push(1, 1, 1, 0, 0, 0); }
  const idx = []; for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(rim, 3)); r.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3)); r.setIndex(idx);
  geo = { water: new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2), rim: r.rotateX(-Math.PI / 2) };
}

export class Puddles {
  constructor(g) { this.g = g; this.list = []; }
  clear() { for (const p of this.list) { this.g.scene.remove(p.m); p.water.material.dispose(); p.rim.material.dispose(); } this.list = []; }
  add(pos) {
    assets(); const m = new THREE.Group(), opt = { transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    const water = new THREE.Mesh(geo.water, new THREE.MeshStandardMaterial({ color: C(0.01, 0.05, 0.08), emissive: C(0.01, 0.06, 0.1), metalness: 0.9, roughness: 0.08, opacity: 0.62, ...opt })), rim = new THREE.Mesh(geo.rim, new THREE.MeshBasicMaterial({ color: C(0.12, 0.5, 0.85), vertexColors: true, opacity: 0.55, blending: THREE.AdditiveBlending, ...opt }));
    water.renderOrder = 1; rim.renderOrder = 2; m.add(water, rim); m.position.copy(pos).setY(pos.y + 0.03); m.rotation.y = pos.x * 1.7 + pos.z; this.g.scene.add(m);
    const p = { m, water, rim, pos: pos.clone(), rest: 0, live: 0, next: Math.random() * 2 }; this.list.push(p); return p;
  }
  reset() { for (const p of this.list) p.rest = p.live = 0; }
  // every fifth robot has water close to where it stands
  scatter(every = 5) {
    const g = this.g, B = g.barrels;
    g.enemies.forEach((e, i) => { if (i % every !== 3 || e.T.fly) return; for (let k = 0; k < 8; k++) { const a = i * 1.9 + k * 0.785, p = B.fits(e.pos.x + Math.sin(a) * 1.6, e.pos.y, e.pos.z + Math.cos(a) * 1.6, 1.9); if (!p || this.list.some((q) => q.pos.distanceTo(p) < 7)) continue; this.add(p); break; } });
  }
  at(pos) { return this.list.find((p) => Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) < R && Math.abs(p.pos.y - pos.y) < 0.7); }
  // an energy shot hit this robot: is it standing in water?
  zap(e) {
    const p = this.at(e.pos), N = this.g.net; if (!p || p.rest > 0 || e.pos.y - p.pos.y > 0.5) return 0;
    if (N.guest) { N.emit({ k: 'env', w: 'ask', i: this.list.indexOf(p), by: N.slot }); return 0; }
    return this.fire(p);
  }
  heard(e, from) { const p = Number.isInteger(e.i) && this.list[e.i], N = this.g.net; if (!p) return; if (e.w === 'ask') { if (from && p.rest <= 0) N.as(from, () => this.fire(p)); } else if (!from) this.fire(p); }
  fire(p) {
    const g = this.g, N = g.net; if (N.host && N.live) N.emit({ k: 'env', w: 'zap', i: this.list.indexOf(p) }); let n = 0; N.own(() => { n = this.shock(p); }); return n;
  }
  shock(p) {
    const g = this.g, mine = !g.net.guest;
    p.rest = REST; p.live = 1.1; let n = 0; g.audio.play('zap', p.pos); g.audio.play('crackle', p.pos); g.camera.addShake(0.2); g.combat.ringFx(p.pos, R, BLUE);
    for (const q of g.combat.targets()) {
      if (q.dead || !(Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < R + 0.3) || Math.abs(q.pos.y - p.pos.y) > 0.6) continue;
      g.combat.arc(p.pos.clone().setY(p.pos.y + 0.1), q.chestPos(), BLUE); g.sparks.burst(q.chestPos(), V(0, 1, 0), BLUE, 22, 6);
      if (q.elite === 'elektrikli') { q.say?.('İŞLEMEZ', '#9ad8ff'); continue; }
      n++; if (!mine) continue; q.damage(12, V(0, 0, 0), 0, { kind: 'zap' }); if (q.dead || !q.takePoise || q.state === 'broken') continue;
      if (q.T.mass < 2.5) q.breakBalance(2.4); else q.takePoise(55);
    }
    const P = g.player; if (!P.dead && this.at(P.pos) === p && P.onGround) P.damage(8, p.pos, { kind: 'boom', knock: 5 });
    if (n && mine) { g.addScore(50 * n, n > 1 ? `Çarpıldılar x${n}` : 'Çarpıldı!', p.pos.clone().setY(p.pos.y + 1.2), '#9ad8ff'); g.fight?.move('water'); }
    return n;
  }
  update(dt) {
    const g = this.g;
    for (const p of this.list) {
      const near = p.pos.distanceToSquared(g.player.pos) < 3600; p.m.visible = near; if (p.rest > 0) p.rest -= dt; if (p.live > 0) p.live -= dt; if (!near) continue;
      if (p.rest <= 0 && g.state === 'play' && !g.fight.seen.has('su') && g.time > (this.ask || 0)) { this.ask = g.time + 0.3; const e = g.enemies.find((e) => !e.dead && !e.T.fly && e.state === 'chase' && this.at(e.pos) === p); if (e) g.fight.teach('su', e); }
      const k = p.live > 0 ? 1.6 + Math.random() * 1.2 : p.rest > 0 ? 0.25 : 0.8 + Math.sin(g.time * 2.4 + p.pos.x) * 0.25;
      p.rim.material.opacity = Math.min(1, 0.6 * k); p.water.material.emissive.setRGB(0.01 * k, 0.06 * k, 0.1 * k);
      if ((p.next -= dt) < 0) { const a = Math.random() * 6.28, b = a + 0.8 + Math.random(), r = R * 0.8; p.next = p.live > 0 ? 0.05 : p.rest > 0 ? 2 : 0.7 + Math.random() * 1.6; if (p.rest <= 0 || p.live > 0) g.net.own(() => g.combat.arc(V(p.pos.x + Math.sin(a) * r, p.pos.y + 0.08, p.pos.z + Math.cos(a) * r), V(p.pos.x + Math.sin(b) * r, p.pos.y + 0.12, p.pos.z + Math.cos(b) * r), C(0.25, 0.8, 1.5))); }
    }
  }
}
