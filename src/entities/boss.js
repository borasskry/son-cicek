// KOLOS — MERKEZ's body. Three-phase boss wrapped around the Heart Tree.
import * as THREE from 'three';
import { disposeTree } from '../core/dispose.js';
import { robotMaterials } from './robotModel.js';
import { createRig } from './glbRig.js';
import { blobShadowTexture } from '../gfx/textures.js';
import { dampAngle, angleDiff } from '../core/math.js';
import { POISE, LIGHT } from './enemyTypes.js';

export class Boss {
  constructor(game, pos, center) {
    this.game = game; this.center = center.clone();
    this.T = { name: 'KOLOS', points: 5000, height: 4.6 };
    this.mats = robotMaterials({ seed: 91, rust: 0.82, base: [0.35, 0.37, 0.36], eyeColor: '#7dff3a', glowColor: '#7dff3a', eyeBoost: 4, panels: 6, damage: 0.9 });
    ({ rig: this.rig, anim: this.anim, glb: this.glb } = createRig('kolos', { mats: this.mats, scale: 3.1, chestW: 0.7, chestH: 0.5, chestD: 0.45, headR: 0.2, eyes: 1, eyeR: 0.11, shoulderPads: true, spikes: true, virus: true, armLen: 0.3, foreR: 0.11, armR: 0.065, legLen: 0.26, ears: false, antenna: false, claws: true }));
    this.root = this.rig.root;
    this.home = pos.clone(); this.pos = pos.clone(); this.vel = new THREE.Vector3(); this.yaw = 0;
    this.radius = 1.5; this.maxHp = Math.round(1500 * (game.diff?.bossHp ?? 1)); this.hp = this.maxHp;
    this.poiseMax = 380; this.poise = 380; this.open = false; this.stunFor = 0; // parried sweeps and heavy blows tip it over
    this.state = 'dormant'; this.t = 0; this.cd = 2; this.active = false; this.lastPhase = 1; this.dead = false; this.alive = true; this.flash = 0; this.deadT = 0;
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.scale.setScalar(5);
    // cables from back into the tree
    this.cables = [];
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(), new THREE.Vector3(0, 0, 1)), 1, 0.06, 5), new THREE.MeshStandardMaterial({ color: 0x0a0c0a, emissive: 0x2a8a10, emissiveIntensity: 1.2, roughness: 0.5 }));
      this.cables.push(m); game.scene.add(m);
    }
    // laser beam
    this.beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 4, 0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.beam.geometry.translate(0, 0, 12); this.beam.visible = false; game.scene.add(this.beam);
    this.emitter = game.pool.add(this.pos.clone().setY(3), '#7dff3a', 0, 14, { priority: 3, fog: 0.3 });
    game.scene.add(this.root); game.scene.add(this.shadow);
    this.sync();
  }
  // about to land a blow that can be left at the last moment
  striking() { return (this.state === 'sweep' && this.t > 0.6 && this.t < 0.95) || (this.state === 'stomp' && this.t > 0.78 && this.t < 1.08); }
  parried() {
    if (this.chain > 0) { this.flash = 1; this.takePoise(70); return; } // more of the string is coming
    this._did = false; this.cd = 1; this.setState('idle'); this.flash = 1; this.takePoise(115);
  }
  takePoise(n) {
    if (this.open || this.dead) return; this.poise -= n; if (this.poise > 0) return;
    const g = this.game; this.poise = this.poiseMax; this.beam.visible = false; this._did = false; this._shots = -1; this.chain = 0; this.setState('stunned'); this.open = true; this.stunFor = 4.5;
    g.audio.play('stagger', this.pos); g.audio.play('slam', this.pos); g.camera.addShake(0.6); g.addScore(200, 'Dengesi kırıldı', this.chestPos(), '#ffe08a'); g.fight?.teach('finish', this);
  }
  cue(at, color) { if (!this._cued && this.t >= at - 0.34) { this._cued = true; this.game.combat.cue(this, color); } }
  get phase() { const k = this.hp / this.maxHp; return k > 0.66 ? 1 : k > 0.33 ? 2 : 3; }
  get foe() { return this.game.net.foe(this); }
  chestPos() { return new THREE.Vector3(this.pos.x, this.pos.y + 2.8, this.pos.z); }
  activate() { if (this.active) return; this.active = true; this.state = 'idle'; this.t = 0; this.cd = 2.2; this.game.audio.play('bossRoar'); this.game.camera.addShake(0.6); }
  reset() { this.pos.copy(this.home); this.hp = Math.max(this.hp, this.maxHp * 0.5); this.state = this.active ? 'idle' : 'dormant'; this.t = 0; this.cd = 2.5; this.beam.visible = false; }
  setState(s) { if (s !== 'idle' && s !== 'stunned') this._lastAtk = s; this.state = s; this.t = 0; this._did = false; this._cued = false; this.open = false; this.stunFor = 0; }
  sync() {
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    this.shadow.position.set(this.pos.x, 0.03, this.pos.z);
    const back = new THREE.Vector3(); this.rig.parts.chest.getWorldPosition(back);
    this.cables.forEach((c, i) => {
      const a = (i / 5) * Math.PI - Math.PI / 2;
      const end = this.center.clone().add(new THREE.Vector3(Math.cos(a + this.yaw) * 1.5, 1 + i * 1.3, Math.sin(a + this.yaw) * 1.5));
      const st = back.clone().add(new THREE.Vector3(-Math.sin(this.yaw) * 0.8, -0.4 + i * 0.25, -Math.cos(this.yaw) * 0.8));
      const mid = st.clone().lerp(end, 0.5); mid.y -= 1.2 + Math.sin(performance.now() * 0.002 + i) * 0.2;
      c.geometry.dispose(); c.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(st, mid, end), 10, 0.07, 5);
      c.visible = !this.dead;
    });
  }
  update(dt) {
    const g = this.game, P = this.foe;
    this.t += dt; this.flash = Math.max(0, this.flash - dt * 7);
    const toP = P.pos.clone().sub(this.pos); toP.y = 0; const d = toP.length();
    let atk = 0, atype = 'slam';
    if (this.dead) {
      this.deadT += dt;
      if (Math.random() < dt * 14) { const p = this.chestPos().add(new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3)); g.sparks.burst(p, new THREE.Vector3(0, 1, 0), new THREE.Color(1.8, 1.2, 0.4), 20, 9); g.glow.burst(p, new THREE.Color(0.5, 1.6, 0.3), 12, 3, 0.6, 0.3); if (Math.random() < 0.4) g.audio.play('explode', this.pos); }
      this.root.position.y = -Math.min(2.5, this.deadT * 0.6);
      this.root.rotation.z = Math.min(0.5, this.deadT * 0.15);
      this.cables.forEach((c) => (c.visible = false));
      if (this.deadT > 3.2 && this.alive) { this.vanish(); g.camera.addShake(1); }
      this.anim.update(dt, { speed: 0, onGround: true, dead: true });
      this.emitter.intensity = Math.max(0, 60 - this.deadT * 20);
      return;
    }
    if (!this.active) {
      this.anim.update(dt, { speed: 0, onGround: true, tilt: Math.sin(g.time) * 0.05 }); this.sync();
      // dormant: its own green glow still rakes the rusted plates (reads during the intro)
      this.emitter.intensity = 26; this.emitter.pos.copy(this.chestPos()).add(new THREE.Vector3(Math.sin(this.yaw) * 2.4, -0.6, Math.cos(this.yaw) * 2.4));
      return;
    }
    this.cd -= dt;
    const ph = this.phase, spd = ph === 3 ? 2.6 : 1.8;
    // crossing a phase threshold: short cinematic beat, then a new move set (between attacks only)
    if (ph > this.lastPhase && !P.dead && (this.state === 'idle' || this.state === 'stunned')) {
      this.lastPhase = ph; this.beam.visible = false; this._did = false; this.vel.set(0, 0, 0);
      this.setState('idle'); this.cd = 1.5; g.onBossPhase(ph); return;
    }
    const faceP = (rate) => { this.yaw = dampAngle(this.yaw, Math.atan2(toP.x, toP.z), rate, dt); };
    switch (this.state) {
      case 'idle': {
        faceP(2.5);
        // walk toward player but stay near the tree
        const want = d > 6 ? toP.clone().normalize().multiplyScalar(spd) : new THREE.Vector3();
        this.vel.lerp(want, Math.min(1, dt * 3));
        const fromC = this.pos.clone().sub(this.center); fromC.y = 0;
        if (fromC.length() > 16) this.vel.addScaledVector(fromC.normalize(), -2 * dt * 10);
        if (this.cd <= 0 && !P.dead) {
          const r = Math.random();
          if (d < 5.5 && r < 0.5) { this.chain = ph === 3 ? 2 : ph === 2 ? 1 : 0; this.follow = 0; this.setState('sweep'); } // one blow, two, then three in a row
          else if (ph >= 2 && d > 4.5 && r < 0.72 && this._lastAtk !== 'hurl') this.setState('hurl');
          else if (ph >= 3 && r < 0.35) this.setState('laser');
          else if (ph >= 2 && r < 0.55 && this._lastAtk !== 'roots') this.setState('roots');
          else if (ph >= 2 && r < 0.6) this.setState(Math.random() < 0.3 && g.enemies.filter((e) => !e.dead).length < 3 ? 'summon' : 'barrage');
          else this.setState('stomp');
        }
        break;
      }
      case 'roots': {
        // infected roots burst out of the paving under and around the player, after a warning disc
        this.vel.multiplyScalar(0.8); faceP(2); atk = Math.min(0.34, this.t / 0.6 * 0.34); atype = 'slam';
        if (!this._did && this.t > 0.6) {
          this._did = true; g.audio.play('slam', this.pos); g.camera.addShake(0.3);
          const n = ph === 3 ? 6 : 4, spots = [P.pos.clone().addScaledVector(P.vel, 0.35).setY(0)];
          for (let i = 1; i < n; i++) { const a = Math.random() * Math.PI * 2, r = 2.5 + Math.random() * 5; spots.push(P.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)).setY(0)); }
          for (const sp of spots) {
            const fc = sp.clone().sub(this.center); fc.y = 0; if (fc.length() < 4.8) sp.copy(this.center).addScaledVector(fc.normalize(), 4.8);
            g.combat.telegraph(sp, 1.3, 1.0, new THREE.Color(0.6, 1.6, 0.2));
            g.after(1.0, () => !this.dead && g.combat.rootSpike(sp, 1.3, 18));
          }
        }
        if (this.t > 1.8) { this._did = false; this.cd = 1.3; this.setState('idle'); }
        break;
      }
      case 'stomp':
        this.vel.multiplyScalar(0.85); faceP(1.5); this.cue(1.0, 'red');
        if (this.t < dt * 1.5) g.combat.telegraph(this.pos.clone(), 4, 1.0, new THREE.Color(1.6, 0.4, 0.15));
        atk = Math.min(0.34, this.t / 1.0 * 0.34); atype = 'slam';
        if (this.t > 1.0) {
          atk = 0.5;
          if (!this._did) {
            this._did = true; g.audio.play('slam', this.pos);
            g.combat.shockwave(this.pos.clone(), 12, 20, this);
            if (ph >= 2) g.after(0.45, () => !this.dead && g.combat.shockwave(this.pos.clone(), 12, 20, this));
            g.camera.addShake(0.8);
          }
          if (this.t > 1.3) { this._did = false; this.setState('stunned'); }
        }
        break;
      case 'stunned':
        this.vel.multiplyScalar(0.8); atk = 0;
        if (!g._coreHint && this.t < dt * 1.5) { g._coreHint = true; g.ui.toast('KOLOS sersemledi — <b>göğüs çekirdeği açık</b>: şimdi vur! (2× hasar)', 3); }
        if (this.t > (this.stunFor || (ph === 3 ? 1.3 : 2.0))) { this.cd = ph === 3 ? 1.0 : 1.8; this.setState('idle'); }
        break;
      case 'sweep':
        faceP(4); this.cue(0.85, 'gold'); atk = this.t < 0.7 ? this.t / 0.7 * 0.34 : 0.34 + Math.min(0.66, (this.t - 0.7) / 0.3 * 0.66); atype = 'hook';
        if (this.glb) { const t0 = this.follow ? 0.28 : 0, t = this.t; atype = 'sweep' + 'ABC'[(this.follow || 0) % 3]; atk = Math.max(0.01, t < 0.64 ? (t - t0) / (0.64 - t0) * 0.34 : t < 0.85 ? 0.34 + (t - 0.64) / 0.21 * 0.16 : Math.min(1, 0.5 + (t - 0.85) / 0.9)); } // three different swings in a string; each lands at 0.85 s
        if (this.t > 0.85 && !this._did) {
          this._did = true; g.audio.play('whooshBig', this.pos);
          for (const q of g.net.bodies) if (this.sees(q, this.yaw, 6, 1.2) && q.damage(this.follow ? 15 : 22, this.pos, { gold: true, kind: 'sweep', knock: 10 }, this) === true) this.chain = 0; // one that lands ends the string
        }
        if (this.state === 'sweep' && this.chain > 0 && this.t > 1.15) { this.chain--; this._did = false; this.setState('sweep'); this.t = 0.28; this.follow = (this.follow || 0) + 1; }
        else if (this.state === 'sweep' && this.t > 1.3) { this._did = false; this.follow = 0; this.cd = 1.2; this.setState('idle'); }
        break;
      case 'hurl': {
        // tears a glowing lump out of the paving and throws it: parried at the last moment it goes straight back
        this.vel.multiplyScalar(0.8); faceP(4); atype = 'throw'; atk = this.t < 0.9 ? this.t / 0.9 * 0.34 : Math.min(1, 0.34 + (this.t - 0.9) * 1.6); if (this.glb) { atype = 'hurl'; atk = Math.max(0.01, this.t < 0.9 ? this.t / 0.9 * 0.5 : Math.min(1, 0.5 + (this.t - 0.9) * 0.7)); }
        const from = this.chestPos().add(new THREE.Vector3(Math.sin(this.yaw) * 1.6, 1.6, Math.cos(this.yaw) * 1.6));
        if (this.t < 0.9) { if (Math.random() < 0.7) g.glow.burst(from, new THREE.Color(1.8, 1.3, 0.3), 3, 2.5 * this.t, 0.4, 0.3, 0); this.cue(0.9, 'gold'); }
        else if (!this._did) {
          this._did = true; g.audio.play('whooshBig', this.pos); g.audio.play('enemyShoot', this.pos);
          g.combat.lump(from, P.pos.clone().setY(P.pos.y + 0.7).addScaledVector(P.vel, 0.25).sub(from).normalize(), this);
        }
        if (this.t > 1.7) { this._did = false; this.cd = 1.2; this.setState('idle'); }
        break;
      }
      case 'barrage': {
        faceP(3); atk = 0.3; atype = 'shoot';
        const n = ph === 3 ? 14 : 10, iv = 1.6 / n;
        const k = Math.floor(this.t / iv);
        if (k > (this._shots ?? -1) && k < n) {
          this._shots = k;
          const eye = new THREE.Vector3(); this.rig.parts.eyeGroups[0].getWorldPosition(eye);
          const spread = (k / (n - 1) - 0.5) * 1.4;
          const aim = P.pos.clone().setY(P.pos.y + 0.6).sub(eye).normalize();
          aim.applyAxisAngle(new THREE.Vector3(0, 1, 0), spread);
          g.combat.enemyShoot({ T: { dmg: 12 } }, eye, aim);
        }
        if (this.t > 2.0) { this._shots = -1; this.cd = 1.6; this.setState('idle'); }
        break;
      }
      case 'summon':
        atk = 0.2; atype = 'slam';
        if (!this._did && this.t > 0.6) {
          this._did = true; g.audio.play('bossRoar');
          for (const s of [-1, 1]) {
            const p = this.center.clone().add(new THREE.Vector3(s * 14, 0, 8));
            g.spawnEnemy(ph >= 3 ? (s > 0 ? 'siper' : 'vizilti') : s > 0 ? 'saatli' : 'cakal', p, { yaw: 0, alert: true });
            g.glow.burst(p.clone().setY(1), new THREE.Color(0.5, 1.6, 0.3), 40, 4, 0.8, 0.25);
          }
        }
        if (this.t > 1.4) { this._did = false; this.cd = 1.5; this.setState('idle'); }
        break;
      case 'laser': {
        this.vel.multiplyScalar(0.8); atk = 0.3; atype = 'shoot'; this.cue(0.9, 'red');
        const eye = new THREE.Vector3(); this.rig.parts.eyeGroups[0].getWorldPosition(eye);
        if (this.t < 0.9) {
          faceP(3); this.mats.eye.color.setRGB(2 + this.t * 6, 6, 1);
          // aiming line along the sweep's start so it can be read and jumped
          this.beam.visible = true; this.beam.position.set(eye.x, 0.75, eye.z); this.beam.rotation.y = this.yaw - 1.4;
          this.beam.scale.set(0.25, 0.25, 1); this.beam.material.opacity = 0.25 + 0.2 * Math.sin(this.t * 40);
        }
        else {
          if (!this._did) { this._did = true; this._a0 = this.yaw - 1.4; g.audio.play('laser', this.pos); this.beam.material.opacity = 1; }
          const a = this._a0 + (this.t - 0.9) / 2.2 * 2.8;
          this.yaw = a;
          this.beam.visible = true; this.beam.position.set(eye.x, 0.75, eye.z); this.beam.rotation.y = a;
          this.beam.scale.set(1 + Math.sin(g.time * 50) * 0.2, 1, 1);
          for (const q of g.net.bodies) if (q.pos.y < 0.9 && this.sees(q, a, 24, 0.08) && !(q._beamT > g.time)) { q._beamT = g.time + 0.3; q.damage(28, this.pos, { kind: 'laser' }, this); }
          if (Math.random() < 0.5) { const hit = eye.clone().setY(0.1).add(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(Math.min(24, d + 4))); g.sparks.burst(hit, new THREE.Vector3(0, 1, 0), new THREE.Color(0.8, 2, 0.4), 3, 5); }
        }
        if (this.t > 3.1) { this.beam.visible = false; this._did = false; this.cd = 1.5; this.setState('stunned'); }
        break;
      }
    }
    // integrate
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const fromTree = this.pos.clone().sub(this.center); fromTree.y = 0;
    if (fromTree.length() < 4.5) this.pos.copy(this.center).addScaledVector(fromTree.normalize(), 4.5);
    g.level.col.resolve(this.pos, this.radius, 4);
    // push player out of boss body
    this.push(); this.present(dt, atk, atype);
  }
  push() {
    const P = this.game.player, pd = P.pos.clone().sub(this.pos); pd.y = 0; const pl = pd.length();
    if (pl < this.radius + 0.3 && pl > 0.01) P.pos.addScaledVector(pd.normalize(), this.radius + 0.3 - pl);
  }
  sees(q, yaw, r, arc) { const x = q.pos.x - this.pos.x, z = q.pos.z - this.pos.z; return !q.dead && Math.hypot(x, z) < r && Math.abs(angleDiff(yaw, Math.atan2(x, z))) < arc; }
  present(dt, atk = 0, atype = 'slam') {
    const g = this.game; this.sync(); this.atkP = atk; this.atkType = atype;
    const stunned = this.state === 'stunned';
    { const f = this.flash * this.flash; this.mats.body.emissive.setRGB(f * 0.55, f * 0.22, f * 0.12); }
    const pulse = 0.6 + Math.sin(g.time * (stunned ? 14 : 4)) * 0.4;
    const core = stunned ? 3 : 1;
    this.mats.glow.color.setRGB(0.6 * 3 * pulse * core, 1.4 * 3 * pulse * core, 0.3 * 3 * pulse * core);
    if (this.rig.parts.core) this.rig.parts.core.scale.setScalar(stunned ? 2.2 + pulse : 1);
    if (this.state !== 'laser') this.mats.eye.color.setRGB(1.5, 4.5, 0.8).multiplyScalar(stunned ? 0.3 : 1);
    this.emitter.intensity = 40 * (0.6 + pulse * 0.4); this.emitter.pos.copy(this.chestPos()).add(new THREE.Vector3(Math.sin(this.yaw) * 2, 0, Math.cos(this.yaw) * 2));
    this.anim.update(dt, { speed: this.vel.length() * 0.8, onGround: true, attack: atk, attackType: atype, attackSide: (this.glb ? atype === 'sweepB' : this.follow % 2) ? -1 : 1, hurt: this.flash > 0.5, tilt: stunned ? Math.sin(g.time * 3) * 0.3 : 0 });
  }
  damage(n, dir, knock, info = {}) {
    if (this.dead || !this.active) return;
    const kind = info.kind, stunned = this.state === 'stunned', mul = stunned ? 2 : LIGHT.has(kind) ? 0.35 : 1; // fists ring off the plates until it reels
    this.hp -= n * mul; this.flash = Math.max(this.flash, 0.8);
    if (mul > 1) this.game.addScore(Math.round(n), 'Çekirdek!', this.chestPos(), '#c6ff8a');
    if (kind === 'finisher') { this.open = false; this.stunFor = this.t + 0.9; }
    if (this.hp > 0 && !stunned && !info.dot) this.takePoise((POISE[kind] || (info.orb ? 9 : 0)) * (info.pk || 1));
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.deadT = 0; this.beam.visible = false; this.mats.body.emissive.setRGB(0.25, 0.06, 0.02); this.game.onBossDefeated(this); }
  }
  vanish() {
    if (this.alive) { this.alive = false; this.game.glow.burst(this.chestPos(), new THREE.Color(1.6, 1.4, 0.6), 120, 9, 1.4, 0.4, -1); }
    this.root.visible = false; this.shadow.visible = false; this.beam.visible = false; this.emitter.intensity = 0;
    this.cables.forEach((c) => (c.visible = false));
  }
  dispose() {
    const s = this.game.scene;
    s.remove(this.root); s.remove(this.shadow); s.remove(this.beam); this.cables.forEach((c) => s.remove(c));
    for (const o of [this.root, this.shadow, this.beam, ...this.cables]) disposeTree(o);
    this.game.pool.remove(this.emitter);
  }
}
