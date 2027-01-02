// Combat resolution: melee, projectiles, shockwaves, lightning arcs.
import * as THREE from 'three';
import { glowTexture, makeCanvas, toTexture } from '../gfx/textures.js';

const orbGeo = new THREE.SphereGeometry(0.13, 12, 8);

export class Combat {
  constructor(game) { this.game = game; this.projectiles = []; this.arcs = []; this.waves = []; this.teles = []; this.spikes = []; this.stars = []; }
  clear() {
    for (const s of this.stars) { this.game.scene.remove(s.m); s.m.material.dispose(); } this.stars = [];
    for (const p of this.projectiles) { this.game.scene.remove(p.mesh); p.mesh.material.dispose(); p.halo.material.dispose(); }
    for (const a of this.arcs) this.game.scene.remove(a.line);
    for (const w of this.waves) { this.game.scene.remove(w.mesh); w.mesh.geometry.dispose(); w.mesh.material.dispose(); }
    for (const t of this.teles) { this.game.scene.remove(t.mesh); t.mesh.material.dispose(); }
    for (const sp of this.spikes) this.game.scene.remove(sp.mesh);
    this.spikes = [];
    for (const p of this.projectiles) this.game.pool.remove(p.em);
    this.projectiles = []; this.arcs = []; this.waves = []; this.teles = [];
  }
  targets() { const g = this.game; return g.enemies.filter((e) => !e.dead).concat(g.boss && !g.boss.dead ? [g.boss] : []); }
  nearestEnemy(pos, r) {
    let best = null, bd = r;
    for (const e of this.targets()) { const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) - (e.radius || 0.5) * 0.5; if (d < bd) { bd = d; best = e; } }
    return best;
  }
  aimDirection(player, cam) {
    const f = new THREE.Vector3(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
    // thumbs aim worse than a mouse: wider assist cone on touch (~41°) and gamepad (~32°) than mouse (~25°)
    const dev = this.game.input?.lastDevice, cone = dev === 'touch' ? 0.75 : dev === 'pad' ? 0.85 : 0.9;
    let best = null, bs = cone;
    for (const e of this.targets()) {
      const d = e.pos.clone().sub(player.pos).setY(0); const l = d.length(); if (l > 26) continue;
      const dot = d.normalize().dot(f); const score = dot - l * 0.004;
      if (dot > cone && score > bs - 0.1) { bs = score; best = e; }
    }
    if (best) { const t = best.chestPos().sub(player.pos.clone().setY(player.pos.y + 0.75)); return t.normalize(); }
    // thumbs: nothing where the camera looks, so take a robot in front of PAS-7 or the closest one around it
    if (dev === 'touch' || dev === 'pad') {
      const pf = player.forward(); let bn = 1e9, near = null;
      for (const e of this.targets()) {
        const dx = e.pos.x - player.pos.x, dz = e.pos.z - player.pos.z, l = Math.hypot(dx, dz); if (l > 14 || l < 0.01 || Math.abs(e.pos.y - player.pos.y) > 4) continue;
        const dot = (dx * pf.x + dz * pf.z) / l; if (dot < 0.2 && l > 6) continue;
        const to = e.chestPos(), o = player.pos.clone().setY(player.pos.y + 0.75), dir = to.sub(o), len = dir.length(); dir.normalize();
        if (this.game.level.col.raycast(o, dir, len, 'solid') < len - 0.4) continue; // not through walls
        const s = l * (1.4 - dot * 0.6); if (s < bn) { bn = s; near = dir; }
      }
      if (near) return near;
    }
    return f;
  }
  // who a punch should go to: close, and on the side the stick (or the robot) points to
  meleeTarget(pl, dir, r) {
    let best = null, bs = 1e9;
    for (const e of this.targets()) {
      const dx = e.pos.x - pl.pos.x, dz = e.pos.z - pl.pos.z, c = Math.hypot(dx, dz) || 0.01, l = c - (e.radius || 0.5) * 0.5;
      if (l > r || Math.abs(e.pos.y - pl.pos.y) > 1.8) continue;
      const dot = (dx * dir.x + dz * dir.z) / c, s = l + (1 - dot) * 1.3;
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  playerMelee(pl, atk) {
    const g = this.game, f = pl.forward();
    let hits = 0, solid = 0;
    for (const e of this.targets()) {
      const d = e.pos.clone().sub(pl.pos); d.y = 0; const l = d.length() - (e.radius || 0.5);
      if (l > atk.range) continue;
      const dir = d.clone().normalize();
      if (dir.dot(f) < 0.15 && l > 0.5 && !atk.round) continue;
      if (Math.abs(e.pos.y - pl.pos.y) > 1.8) continue;
      const r = e.damage(atk.dmg * (pl.overcharge > 0 ? 1.5 : 1) * (atk.mul || 1), dir, atk.knock, { breaker: !!atk.breaker || pl.overcharge > 0 && !!atk.zap, kind: atk.kind || atk.type, pk: atk.pk || 1 });
      if (r === 'evaded') continue;
      hits++;
      if (r === 'blocked') continue;
      solid++;
      const hp = e.chestPos().lerp(pl.pos.clone().setY(pl.pos.y + 0.75), 0.4);
      g.sparks.burst(hp, dir.clone().negate().add(new THREE.Vector3(0, 0.6, 0)), atk.zap ? new THREE.Color(0.6, 1.1, 2.2) : new THREE.Color(2, 1.3, 0.5), atk.zap ? 26 : 14, 8);
      g.glow.burst(hp, atk.zap ? new THREE.Color(0.5, 1.0, 2.0) : new THREE.Color(1.5, 1.0, 0.5), 8, 2.5, 0.25, 0.3, 0);
      if (atk.zap) this.arc(pl.pos.clone().setY(pl.pos.y + 0.9), e.chestPos(), new THREE.Color(0.6, 1.2, 3));
    }
    for (const s of g.secrets) if (s.hit(pl.pos.clone().addScaledVector(f, 0.6), atk.range)) hits++;
    hits += g.barrels.melee(pl, atk);
    // deflect projectiles
    for (const p of this.projectiles) {
      if (p.owner !== 'enemy') continue;
      if (p.pos.distanceTo(pl.pos.clone().setY(pl.pos.y + 0.7)) < atk.range + 0.4) {
        p.owner = 'player'; p.vel.copy(f).multiplyScalar(p.vel.length() * 1.4); p.vel.y = 0; p.dmg *= 2; p.life = 2;
        p.mesh.material.color.setRGB(0.6, 1.4, 3); p.halo.material.color.setRGB(0.4, 0.8, 1.6);
        g.audio.play('deflect'); hits++; g.addScore(25, 'Sektirme!');
      }
    }
    if (atk.zap) {
      g.audio.play('zap'); g.glow.burst(pl.pos.clone().setY(pl.pos.y + 0.8), new THREE.Color(0.5, 1.0, 2.2), 24, 4, 0.35, 0.15, 0);
      g.camera.addShake(0.2);
    }
    if (hits) { g.hitStop(atk.stop * (pl.overcharge > 0 ? 1.3 : 1)); g.camera.addShake(atk.zap ? 0.35 : 0.18); g.audio.play(atk.zap || atk.heavy ? 'hitHeavy' : 'hit'); g.addCombo(hits); }
    if (solid) g.fight?.move(atk.kind || atk.type);
  }
  // PAS-7 lands an air slam: blue shock ring that hurts robots only
  playerSlam(pl, atk) {
    const g = this.game, c = pl.pos.clone();
    let hits = 0;
    for (const e of this.targets()) {
      const d = e.pos.clone().sub(c); d.y = 0; const l = d.length() - (e.radius || 0.5);
      if (l > atk.range || Math.abs(e.pos.y - c.y) > 1.6) continue;
      const dir = l > 0.01 ? d.normalize() : new THREE.Vector3(0, 0, 1);
      e.damage(atk.dmg * (pl.overcharge > 0 ? 1.5 : 1), dir, atk.knock, { breaker: true, kind: 'slam' });
      if (e.vel && !e.dead && e.T?.mass < 2.5) e.vel.y = 4;
      hits++;
    }
    for (const s of g.secrets) if (s.hit(c, atk.range)) hits++;
    g.barrels.blast(c, atk.range - 0.6);
    const col = new THREE.Color(0.25, 0.7, 1.8);
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.9), transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.copy(c).setY(c.y + 0.08); g.scene.add(mesh);
    this.waves.push({ mesh, t: 0, radius: atk.range + 0.6, dmg: 0, src: pl, pos: c.clone(), hit: true, friendly: true });
    g.sparks.burst(c.clone().setY(c.y + 0.1), new THREE.Vector3(0, 1, 0), new THREE.Color(0.8, 1.3, 2.4), 30, 7, 2);
    g.glow.burst(c.clone().setY(c.y + 0.2), col, 30, 4, 0.5, 0.15, -2);
    g.audio.play('slam'); g.camera.addShake(0.45);
    if (hits) { g.fight?.move('slam'); g.hitStop(atk.stop); g.audio.play('hitHeavy'); g.addCombo(hits); g.addScore(40 * hits, 'Ezme!', c.clone().setY(c.y + 1.4), '#9ad8ff'); }
  }
  // Volt + Rüzgâr: the dash leaves a lightning trail through robots
  lightningStep(pl) {
    const g = this.game;
    for (const e of this.targets()) {
      if (pl.dashHits?.has(e)) continue;
      if (Math.hypot(e.pos.x - pl.pos.x, e.pos.z - pl.pos.z) > 1.4 + (e.radius || 0.5) || Math.abs(e.pos.y - pl.pos.y) > 1.6) continue;
      pl.dashHits?.add(e);
      e.damage(20, pl.dashDir.clone(), 4, { breaker: true, kind: 'zap' });
      this.arc(pl.pos.clone().setY(pl.pos.y + 0.7), e.chestPos(), new THREE.Color(0.6, 1.4, 3));
      g.audio.play('zap'); g.addCombo(1);
    }
  }
  // two flower powers at once combine into a synergy
  synergy(pl) {
    if (pl.overcharge > 0 && pl.shield > 0) return 'storm';
    if (pl.overcharge > 0 && pl.wind > 0) return 'bolt';
    if (pl.shield > 0 && pl.wind > 0) return 'gale';
    return null;
  }
  synergyTick(pl, dt) {
    const g = this.game, s = this.synergy(pl);
    if (s !== this._syn) {
      this._syn = s;
      const msg = { storm: 'SİNERJİ: <b>FIRTINA KALKANI</b> — kalkan yakındaki robotları çarpar', bolt: 'SİNERJİ: <b>YILDIRIM ADIMI</b> — atılırken geçtiğin robotlar çarpılır', gale: 'SİNERJİ: <b>KASIRGA</b> — dokunduğun robotlar savrulur' }[s];
      if (msg) { g.ui.toast(msg, 3.2); g.audio.play('synergy'); g.foundSynergy?.(s); }
    }
    if (s === 'storm') {
      pl.synT -= dt;
      if (pl.synT <= 0) {
        pl.synT = 0.55;
        const e = this.nearestEnemy(pl.pos, 4.2);
        if (e) { e.damage(10, e.pos.clone().sub(pl.pos).setY(0).normalize(), 2, { kind: 'zap', breaker: false, orb: false }); this.arc(pl.pos.clone().setY(pl.pos.y + 0.8), e.chestPos(), new THREE.Color(0.8, 0.6, 3)); g.audio.play('zap'); }
      }
    } else if (s === 'gale') {
      for (const e of this.targets()) {
        if (!e.vel || e === g.boss) continue;
        const dx = e.pos.x - pl.pos.x, dz = e.pos.z - pl.pos.z, d = Math.hypot(dx, dz);
        if (d < 1.2 + (e.radius || 0.5) && d > 0.01 && !(e._galeT > g.time)) {
          e._galeT = g.time + 0.8; e.damage(6, new THREE.Vector3(dx / d, 0, dz / d), 14, { kind: 'gale' }); e.vel.y = 5;
          g.glow.burst(e.chestPos(), new THREE.Color(0.5, 1.5, 1.3), 14, 3, 0.4, 0.15, 0); g.audio.play('whooshBig', e.pos);
        }
      }
    }
  }
  makeOrb(pos, vel, owner, dmg, color, size = 1) {
    const mesh = new THREE.Mesh(orbGeo, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(3) }));
    mesh.scale.setScalar(size);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    halo.scale.setScalar(1.3 * size); mesh.add(halo);
    mesh.position.copy(pos); this.game.scene.add(mesh);
    const em = this.game.pool.add(pos, color, 6, 5, { priority: 1 });
    const p = { mesh, halo, pos: pos.clone(), vel, owner, dmg, life: 2.2, radius: 0.25 * size, color: color.clone(), em };
    this.projectiles.push(p);
    return p;
  }
  playerShoot(pl, dir) {
    const g = this.game, h = new THREE.Vector3();
    pl.rig.parts.armR.hand.getWorldPosition(h);
    const start = pl.pos.clone().setY(pl.pos.y + 0.75).addScaledVector(pl.forward(), 0.35);
    const big = pl.overcharge > 0;
    this.makeOrb(start, dir.clone().multiplyScalar(24), 'player', big ? 30 : 22, new THREE.Color(0.35, 0.8, 1.6), big ? 1.4 : 1);
    g.audio.play('shoot'); g.camera.addShake(0.06);
    g.glow.burst(start, new THREE.Color(0.4, 0.9, 2), 8, 2, 0.2, 0.15, 0);
  }
  // KOLOS throws a piece of the paving
  lump(pos, dir, e) { const q = this.makeOrb(pos, dir.clone().multiplyScalar(13), 'enemy', 24, new THREE.Color(1.8, 1.2, 0.25), 3.2); q.from = e; q.pk = 3; }
  enemyShoot(e, pos, dir, { dmg = e.T?.dmg ?? 12, speed = 11, size = 1.1 } = {}) {
    const p = this.makeOrb(pos, dir.clone().multiplyScalar(speed), 'enemy', dmg, new THREE.Color(0.7, 1.6, 0.2), size); p.from = e.pos ? e : null;
    this.game.audio.play('enemyShoot', pos);
  }
  shockwave(pos, radius, dmg, src, color = new THREE.Color(0.6, 1.6, 0.25)) {
    const g = this.game;
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.5), transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.copy(pos).setY(pos.y + 0.08); g.scene.add(mesh);
    this.waves.push({ mesh, t: 0, radius, dmg, src, pos: pos.clone(), hit: false });
    g.camera.addShake(0.35 * Math.min(1, 6 / Math.max(1, pos.distanceTo(g.player.pos))));
    g.sparks.burst(pos.clone().setY(pos.y + 0.1), new THREE.Vector3(0, 1, 0), new THREE.Color(1.5, 1.2, 0.6), 24, 7, 2);
  }
  // warning glint on a robot about to strike: gold can be parried, red must be dodged or jumped
  cue(e, color) {
    const g = this.game, gold = color === 'gold', h = e.T?.height ?? 1.5, p = e.pos.clone().setY(e.pos.y + h * 0.95), to = g.camera.cam.position.clone().sub(p).normalize();
    this.flash(p.addScaledVector(to, 0.5), gold ? new THREE.Color(2, 1.5, 0.4) : new THREE.Color(2.4, 0.25, 0.2), gold ? 1.5 : 1.9, true);
    g.audio.play(gold ? 'cueGold' : 'cueRed', e.pos); g.fight?.onCue(e, color);
  }
  // four-pointed star that pops and fades
  flash(pos, color, size = 1.5, star = false) {
    if (!this._starTex) {
      const c = makeCanvas(128, 128), x = c.getContext('2d'); x.translate(64, 64);
      for (const [rx, ry] of [[62, 5], [5, 62]]) { const gr = x.createRadialGradient(0, 0, 0, 0, 0, 62); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.beginPath(); x.ellipse(0, 0, rx, ry, 0, 0, 7); x.fill(); }
      const gr = x.createRadialGradient(0, 0, 0, 0, 0, 26); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.beginPath(); x.arc(0, 0, 26, 0, 7); x.fill();
      this._starTex = toTexture(c, { repeat: false });
    }
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._starTex, color, transparent: true, depthTest: !star, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.position.copy(pos); this.game.scene.add(m); this.stars.push({ m, t: 0, size });
  }
  healBeam(a, b) { const c = new THREE.Color(0.25, 1.6, 0.7); this.arc(a.chestPos().setY(a.pos.y + a.T.height * 0.95), b.chestPos(), c); this.game.glow.burst(b.chestPos(), c, 2, 1.2, 0.5, 0.16, 1); if (!(this._healSnd > this.game.time)) { this._healSnd = this.game.time + 0.5; this.game.audio.play('mend', b.pos); } }
  // explosion that hurts everyone around it, robots and players alike
  blast(pos, r, dmg, src) {
    const g = this.game, c = pos.clone().setY(pos.y + 0.5);
    for (const e of this.targets()) {
      if (e === src) continue; const d = e.pos.clone().sub(pos).setY(0), l = d.length() - (e.radius || 0.5); if (l > r || Math.abs(e.pos.y - pos.y) > 2.6) continue;
      e.damage(48, l > 0.01 ? d.normalize() : new THREE.Vector3(0, 0, 1), 10, { breaker: true, kind: 'boom' });
    }
    for (const s of g.secrets) s.hit(pos, r * 0.6);
    g.barrels.blast(pos, r);
    const P = g.player; if (!P.dead && Math.hypot(P.pos.x - pos.x, P.pos.z - pos.z) < r && Math.abs(P.pos.y - pos.y) < 1.8) P.damage(dmg, pos, { kind: 'boom', knock: 9 }, src);
    this.ringFx(pos, r, new THREE.Color(2.2, 0.9, 0.25)); this.flash(c, new THREE.Color(2.4, 1.3, 0.5), r * 1.6);
    g.sparks.burst(c, new THREE.Vector3(0, 1, 0), new THREE.Color(2.2, 1.2, 0.4), 50, 11, 1.5); g.glow.burst(c, new THREE.Color(1.8, 0.6, 0.15), 40, 7, 0.7, 0.3, -1); g.glow.burst(c, new THREE.Color(0.3, 0.26, 0.24), 24, 3, 1.4, 0.5, 1);
    g.audio.play('explode', pos); g.camera.addShake(0.5 * Math.min(1, 7 / Math.max(3, pos.distanceTo(P.pos))));
  }
  // small ring around PAS-7 that shakes nearby robots (workshop upgrades)
  pulse(pos, r, dmg, kind, color, skip) {
    const c = pos.clone(); this.ringFx(c, r, color); this.game.audio.play(kind === 'zap' ? 'zap' : 'slam', c);
    for (const e of this.targets()) { if (e === skip || Math.abs(e.pos.y - c.y) > 1.6) continue; const d = e.pos.clone().sub(c).setY(0), l = d.length(); if (l - (e.radius || 0.5) < r) { e.damage(dmg, d.multiplyScalar(1 / (l || 1)), 5, { kind }); if (kind === 'zap') this.arc(c.clone().setY(c.y + 0.9), e.chestPos(), color); } }
  }
  ringFx(pos, radius, color) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.copy(pos).setY(pos.y + 0.08); this.game.scene.add(mesh); this.waves.push({ mesh, t: 0, radius, dmg: 0, pos: pos.clone(), hit: true, friendly: true });
  }
  // expanding warning disc on the ground: fills up as the attack winds up
  telegraph(pos, radius, dur, color) {
    const g = this.game;
    if (!this._teleGeo) { this._teleGeo = new THREE.RingGeometry(0.9, 1, 48); this._teleDisc = new THREE.CircleGeometry(1, 48); }
    const mk = (geo, op) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: color.clone(), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.copy(pos).setY(pos.y + 0.06); m.scale.setScalar(radius); g.scene.add(m); return m; };
    const ring = mk(this._teleGeo, 0.7), disc = mk(this._teleDisc, 0.0);
    this.teles.push({ mesh: ring, t: 0, dur, kind: 'ring' }, { mesh: disc, t: 0, dur, kind: 'disc', radius });
  }
  // a cluster of infected root spikes bursting out of the ground
  rootSpike(pos, radius, dmg) {
    const g = this.game;
    if (!this._spikeGeo) {
      this._spikeGeo = new THREE.ConeGeometry(0.16, 1.6, 6); this._spikeGeo.translate(0, 0.8, 0);
      this._spikeMat = new THREE.MeshStandardMaterial({ color: 0x14180f, roughness: 0.6, metalness: 0.2, emissive: new THREE.Color(0.25, 0.9, 0.08), emissiveIntensity: 0.5 });
    }
    const grp = new THREE.Group(); grp.position.copy(pos);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(this._spikeGeo, this._spikeMat), a = (i / 7) * Math.PI * 2 + Math.random(), r = i ? radius * (0.35 + Math.random() * 0.5) : 0;
      m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); m.rotation.set((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6); m.scale.setScalar(i ? 0.6 + Math.random() * 0.5 : 1.2);
      grp.add(m);
    }
    grp.scale.y = 0.01; g.scene.add(grp);
    this.spikes.push({ mesh: grp, t: 0 });
    g.sparks.burst(pos.clone().setY(0.1), new THREE.Vector3(0, 1, 0), new THREE.Color(0.6, 1.6, 0.3), 16, 6, 1.5);
    g.glow.burst(pos.clone().setY(0.3), new THREE.Color(0.5, 1.6, 0.25), 14, 3, 0.6, 0.2, -1);
    g.audio.play('roots', pos);
    const P = g.player;
    if (!P.dead && Math.hypot(P.pos.x - pos.x, P.pos.z - pos.z) < radius + 0.2 && P.pos.y - pos.y < 1.4) { if (P.damage(dmg, pos)) P.vel.y = Math.max(P.vel.y, 6); }
  }
  arc(a, b, color) {
    const pts = [], n = 10;
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      if (i > 0 && i < n) p.add(new THREE.Vector3((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.35));
      pts.push(p);
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: color.clone().multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.game.scene.add(line); this.arcs.push({ line, t: 0 });
  }
  update(dt) {
    const g = this.game, col = g.level.col, P = g.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const step = p.vel.clone().multiplyScalar(dt); const sl = step.length();
      const hitWall = col.raycast(p.pos, step.clone().normalize(), sl, 'solid') < sl;
      p.pos.add(step); p.mesh.position.copy(p.pos); p.em.pos.copy(p.pos);
      if (Math.random() < 0.6) g.glow.spawn(p.pos.x, p.pos.y, p.pos.z, 0, 0, 0, p.color, 0.25, 0.18 * p.mesh.scale.x, 1, 0);
      let dead = p.life <= 0 || hitWall || p.pos.y < -50 || g.barrels.orb(p.pos, p.radius);
      if (!dead && p.owner === 'player') {
        for (const e of this.targets()) {
          const c = e.chestPos(); const r = (e.radius || 0.5) + p.radius;
          if (c.distanceToSquared(p.pos) < r * r * 1.6) {
            const r = e.damage(p.dmg, p.vel.clone().setY(0).normalize(), 4, p.back ? { kind: 'reflect', pk: p.pk || 1 } : { orb: true, kind: 'orb' });
            if (r === 'evaded') continue; g.puddles.zap(e);
            dead = true; if (r === 'blocked') break; g.fight?.move(p.back ? 'reflect' : 'orb');
            g.sparks.burst(p.pos, p.vel.clone().normalize().negate(), new THREE.Color(0.5, 1.0, 2.2), 18, 7);
            g.hitStop(0.04); g.audio.play('hit', null, g.combo || 0); g.addCombo(1);
            break;
          }
        }
      } else if (!dead && p.owner === 'enemy') {
        const c = P.pos.clone().setY(P.pos.y + 0.6);
        if (c.distanceToSquared(p.pos) < (0.45 + p.radius) ** 2) {
          const r = P.damage(p.dmg, p.pos, { gold: true, kind: 'bolt' }, null);
          if (r === 'parry') {
            // a parried bolt flies back to whoever fired it
            const to = p.from && !p.from.dead ? p.from.chestPos() : this.nearestEnemy(P.pos, 16)?.chestPos(), dir = to ? to.sub(p.pos).normalize() : P.forward();
            p.owner = 'player'; p.vel.copy(dir).multiplyScalar(26); p.dmg = p.dmg * 1.5 + 14; p.life = 2; p.back = true;
            p.mesh.material.color.setRGB(3, 2.2, 0.8); p.halo.material.color.setRGB(1.6, 1.2, 0.4); p.color.setRGB(1.6, 1.2, 0.4);
          } else if (r !== 'dodge') dead = true;
        }
      }
      if (dead) {
        g.sparks.burst(p.pos, new THREE.Vector3(0, 1, 0), p.color.clone().multiplyScalar(1.5), 10, 4);
        g.scene.remove(p.mesh); p.mesh.material.dispose(); p.halo.material.dispose(); g.pool.remove(p.em); this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.teles.length - 1; i >= 0; i--) {
      const t = this.teles[i]; t.t += dt; const k = t.t / t.dur;
      if (t.kind === 'disc') { t.mesh.scale.setScalar(Math.max(0.01, t.radius * Math.min(1, k))); t.mesh.material.opacity = 0.12 + 0.18 * k; }
      else t.mesh.material.opacity = 0.5 + Math.sin(t.t * 25) * 0.25;
      if (k >= 1) { g.scene.remove(t.mesh); t.mesh.material.dispose(); this.teles.splice(i, 1); }
    }
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const s = this.stars[i]; s.t += g.frameDt ?? dt; const k = s.t / 0.3; s.m.scale.setScalar(s.size * (k < 0.3 ? 0.4 + k * 2 : 1)); s.m.material.opacity = Math.max(0, 1 - k * k); s.m.material.rotation = k * 0.9;
      if (k >= 1) { g.scene.remove(s.m); s.m.material.dispose(); this.stars.splice(i, 1); }
    }
    for (let i = this.spikes.length - 1; i >= 0; i--) {
      const sp = this.spikes[i]; sp.t += dt;
      sp.mesh.scale.y = sp.t < 0.12 ? Math.max(0.01, sp.t / 0.12) : sp.t < 0.9 ? 1 : Math.max(0.01, 1 - (sp.t - 0.9) / 0.4);
      if (sp.t > 1.3) { g.scene.remove(sp.mesh); this.spikes.splice(i, 1); }
    }
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i]; a.t += dt; a.line.material.opacity = 1 - a.t / 0.18;
      if (a.t > 0.18) { g.scene.remove(a.line); a.line.geometry.dispose(); this.arcs.splice(i, 1); }
    }
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]; w.t += dt;
      const k = w.t / 0.45; const r = w.radius * Math.min(1, k * 1.2);
      w.mesh.scale.setScalar(Math.max(0.01, r)); w.mesh.material.opacity = 1 - k;
      if (!w.hit && !w.friendly && !P.dead) {
        const d = Math.hypot(P.pos.x - w.pos.x, P.pos.z - w.pos.z);
        if (d < r + 0.3 && d > r - 1.2 && P.pos.y - w.pos.y < 0.6) { w.hit = true; P.damage(w.dmg, w.pos, { kind: 'wave' }, w.src); }
      }
      if (k >= 1) { g.scene.remove(w.mesh); w.mesh.geometry.dispose(); w.mesh.material.dispose(); this.waves.splice(i, 1); }
    }
  }
}
