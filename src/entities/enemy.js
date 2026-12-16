// Infected zombie robots with a small state machine AI.
import * as THREE from 'three';
import { disposeTree } from '../core/dispose.js';
import { buildRobot, RobotAnimator, robotMaterials } from './robotModel.js';
import { blobShadowTexture, makeCanvas, toTexture } from '../gfx/textures.js';
import { dampAngle, angleDiff } from '../core/math.js';

export const ENEMY_TYPES = {
  hantal: {
    name: 'Hantal', hp: 110, walk: 1.2, run: 2.5, sight: 12, attackRange: 2.0, dmg: 22, windup: 0.75, recover: 0.9, cooldown: 1.3, scale: 1.6, points: 300, radius: 0.6, height: 2.0, attack: 'slam', mass: 3,
    model: { chestW: 0.56, chestH: 0.42, chestD: 0.38, headR: 0.17, eyes: 1, eyeR: 0.07, shoulderPads: true, armLen: 0.24, foreR: 0.09, armR: 0.055, rust: 0.78, eyeColor: '#ff3a2a', glowColor: '#8cff3a', virus: true, spikes: true, ears: false, antenna: false, seed: 21, base: [0.45, 0.47, 0.45] },
  },
  cakal: {
    name: 'Çakal', hp: 38, walk: 2.0, run: 6.2, sight: 14, attackRange: 1.3, lungeRange: 3.6, dmg: 10, windup: 0.3, recover: 0.55, cooldown: 0.8, scale: 0.95, points: 150, radius: 0.38, height: 1.2, attack: 'lunge', mass: 1,
    model: { chestW: 0.32, chestH: 0.3, chestD: 0.26, headR: 0.17, eyes: 2, eyeR: 0.045, eyeGap: 0.08, hunch: 0.55, claws: true, armLen: 0.27, rust: 0.72, eyeColor: '#ff2a2a', glowColor: '#a4ff3a', virus: true, ears: false, backpack: false, seed: 33, base: [0.5, 0.48, 0.46] },
  },
  gozcu: {
    name: 'Gözcü', hp: 55, walk: 1.4, run: 2.9, sight: 18, attackRange: 13, keepDist: 8, dmg: 12, windup: 0.7, recover: 0.5, cooldown: 1.9, scale: 1.2, points: 200, radius: 0.42, height: 1.6, ranged: true, attack: 'shoot', mass: 1.5,
    model: { cannonHead: true, eyes: 1, eyeR: 0.1, cannon: true, rust: 0.66, eyeColor: '#ff3355', glowColor: '#a4ff3a', virus: true, antenna: false, seed: 45, base: [0.42, 0.45, 0.5] },
  },
};

let alertTex = null;
function alertTexture() {
  if (alertTex) return alertTex;
  const c = makeCanvas(64, 64), x = c.getContext('2d');
  x.fillStyle = '#ff3355'; x.font = 'bold 56px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = '#ff0033'; x.shadowBlur = 12; x.fillText('!', 32, 34);
  alertTex = toTexture(c, { repeat: false });
  return alertTex;
}

export class Enemy {
  constructor(game, type, pos, opts = {}) {
    this.game = game; this.type = type; this.T = ENEMY_TYPES[type];
    const T = this.T;
    this.mats = robotMaterials({ damage: 0.75, ...T.model });
    this.rig = buildRobot({ haloScale: 3.2, ...T.model, mats: this.mats, scale: T.scale }); // smaller eye glow: a full-size halo hid the whole head
    this.anim = new RobotAnimator(this.rig);
    this.root = this.rig.root;
    this.pos = pos.clone(); this.home = pos.clone(); this.vel = new THREE.Vector3();
    this.yaw = opts.yaw ?? Math.random() * Math.PI * 2;
    this.hp = T.hp * (opts.hpMul || 1); this.maxHp = this.hp;
    this.state = opts.dormant ? 'dormant' : 'patrol'; this.t = 0; this.cd = 0.5 + Math.random();
    this.patrolR = opts.patrol ?? 4; this.target = this.pos.clone(); this.wait = Math.random() * 2;
    this.alive = true; this.dead = false; this.deadT = 0; this.flash = 0; this.lostT = 0; this.group = opts.group || null;
    this.hitTaken = false; this.stagger = 0; this.speedNow = 0; this.attackP = 0;
    this.radius = T.radius;
    const sh = (this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 })));
    sh.rotation.x = -Math.PI / 2; sh.scale.setScalar(T.radius * 3.2);
    // health bar
    this.bar = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.07), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthTest: false }));
    this.barFill = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.3, 0.35), depthTest: false }));
    this.barFill.position.z = 0.001; this.bar.add(bg, this.barFill); this.bar.visible = false; this.bar.renderOrder = 10;
    this.bar.position.y = T.height + 0.35; this.root.add(this.bar);
    this.alert = new THREE.Sprite(new THREE.SpriteMaterial({ map: alertTexture(), transparent: true, depthTest: false, color: new THREE.Color(2, 2, 2) }));
    this.alert.scale.setScalar(0.5); this.alert.position.y = T.height + 0.6; this.alert.visible = false; this.root.add(this.alert);
    game.scene.add(this.root); game.scene.add(sh);
    this.sync();
  }
  sync() {
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    const gy = this.game.level.col.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.1, 0.1);
    this.shadow.position.set(this.pos.x, (isFinite(gy) ? gy : -100) + 0.025, this.pos.z);
    if (this.bar.visible) this.bar.quaternion.copy(this.game.camera.cam.quaternion).premultiply(this.root.quaternion.clone().invert());
  }
  chestPos() { return new THREE.Vector3(this.pos.x, this.pos.y + this.T.height * 0.6, this.pos.z); }
  face(target, dt, rate = 8) { const d = target.clone().sub(this.pos); this.yaw = dampAngle(this.yaw, Math.atan2(d.x, d.z), rate, dt); }
  moveToward(target, speed, dt) {
    const d = target.clone().sub(this.pos); d.y = 0; const l = d.length();
    if (l < 0.05) { this.speedNow = 0; return l; }
    d.multiplyScalar(1 / l);
    this.vel.x += (d.x * speed - this.vel.x) * Math.min(1, dt * 8); this.vel.z += (d.z * speed - this.vel.z) * Math.min(1, dt * 8);
    this.yaw = dampAngle(this.yaw, Math.atan2(d.x, d.z), 7, dt);
    return l;
  }
  canSeePlayer(d) {
    const p = this.game.player;
    if (p.dead) return false;
    if (d < 3.5) return true;
    if (d > this.T.sight) return false;
    const to = p.pos.clone().sub(this.pos); const a = Math.abs(angleDiff(this.yaw, Math.atan2(to.x, to.z)));
    if (a > 1.3) return false;
    const o = this.chestPos(), dir = p.pos.clone().setY(p.pos.y + 0.6).sub(o); const dist = dir.length(); dir.normalize();
    return this.game.level.col.raycast(o, dir, dist, 'solid') >= dist - 0.3;
  }
  setState(s) { this.state = s; this.t = 0; }
  update(dt) {
    const g = this.game, T = this.T, P = g.player, col = g.level.col;
    this.t += dt; this.cd -= dt; this.flash = Math.max(0, this.flash - dt * 4); this.stagger = Math.max(0, this.stagger - dt);
    const d = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z);
    this.attackP = 0; let attackType = T.attack;
    this.alert.visible = this.state === 'alert';
    if (this.dead) {
      this.deadT += dt;
      this.vel.multiplyScalar(0.9);
      if (this.deadT > 0.8 && this.alive) this.explode();
    } else {
      switch (this.state) {
        case 'dormant': if (d < 9 || this.hitTaken) { this.setState('alert'); } break;
        case 'patrol': {
          if (this.wait > 0) { this.wait -= dt; this.vel.multiplyScalar(0.85); }
          else {
            const l = this.moveToward(this.target, T.walk, dt);
            if (l < 0.4 || this.t > 6) { this.wait = 1 + Math.random() * 2; const a = Math.random() * Math.PI * 2, r = Math.random() * this.patrolR; this.target.set(this.home.x + Math.cos(a) * r, this.home.y, this.home.z + Math.sin(a) * r); this.t = 0; }
          }
          if (this.canSeePlayer(d) || this.hitTaken) { this.setState('alert'); g.audio.play('alert', this.pos); }
          break;
        }
        case 'alert':
          this.face(P.pos, dt, 10); this.vel.multiplyScalar(0.8);
          if (this.t > 0.45) this.setState('chase');
          break;
        case 'chase': {
          if (P.dead) { this.setState('patrol'); break; }
          if (T.ranged) {
            this.face(P.pos, dt, 6);
            const away = this.pos.clone().sub(P.pos).setY(0).normalize();
            let want;
            if (d < T.keepDist - 2) want = this.pos.clone().addScaledVector(away, 3);
            else if (d > T.keepDist + 3) want = P.pos.clone();
            else { const side = new THREE.Vector3(-away.z, 0, away.x).multiplyScalar(Math.sin(g.time * 0.6 + this.home.x) > 0 ? 1 : -1); want = this.pos.clone().addScaledVector(side, 2); }
            const spd = d < T.keepDist - 2 ? T.run : T.walk;
            const dd = want.clone().sub(this.pos).setY(0); const l = dd.length() || 1;
            this.vel.x += (dd.x / l * spd - this.vel.x) * Math.min(1, dt * 6); this.vel.z += (dd.z / l * spd - this.vel.z) * Math.min(1, dt * 6);
            if (this.cd <= 0 && d < T.attackRange && this.canSeePlayer(d)) this.setState('windup');
          } else {
            this.moveToward(P.pos, T.run, dt);
            const r = T.lungeRange || T.attackRange;
            if (d < r && this.cd <= 0) this.setState('windup');
          }
          if (d > T.sight * 1.8) { this.lostT += dt; if (this.lostT > 3) { this.lostT = 0; this.setState('patrol'); this.hitTaken = false; } } else this.lostT = 0;
          break;
        }
        case 'windup': {
          this.face(P.pos, dt, T.attack === 'slam' ? 3 : 9); this.vel.multiplyScalar(0.8);
          this.attackP = Math.min(0.34, this.t / T.windup * 0.34);
          if (T.ranged && this.rig.parts.muzzle) this.rig.parts.muzzle.scale.setScalar(1 + this.t * 4);
          if (this.t >= T.windup) {
            this.setState('strike');
            if (T.attack === 'lunge') { const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); this.vel.x = f.x * 11; this.vel.z = f.z * 11; g.audio.play('lunge', this.pos); }
            if (T.attack === 'slam') { g.audio.play('slam', this.pos); g.combat.shockwave(this.pos.clone(), 2.6, T.dmg, this); }
            if (T.attack === 'shoot') {
              const m = new THREE.Vector3(); (this.rig.parts.muzzle || this.rig.parts.head).getWorldPosition(m);
              const aim = P.pos.clone().setY(P.pos.y + 0.6).add(P.vel.clone().multiplyScalar(0.25)).sub(m).normalize();
              g.combat.enemyShoot(this, m, aim);
              if (this.rig.parts.muzzle) this.rig.parts.muzzle.scale.setScalar(1);
            }
          }
          break;
        }
        case 'strike': {
          this.attackP = 0.34 + Math.min(0.66, this.t / 0.35 * 0.66);
          if (T.attack === 'lunge') {
            if (!this.didHit && d < 1.1 + this.radius) { this.didHit = P.damage(T.dmg, this.pos) || true; }
            this.vel.multiplyScalar(0.92);
          }
          if (this.t > 0.35) { this.didHit = false; this.cd = T.cooldown * (0.8 + Math.random() * 0.4); this.setState('recover'); }
          break;
        }
        case 'recover': this.vel.multiplyScalar(0.85); if (this.t > T.recover) this.setState('chase'); break;
        case 'hurt': this.vel.multiplyScalar(0.88); if (this.t > 0.28) this.setState('chase'); break;
      }
    }
    // separation from other enemies
    for (const o of g.enemies) {
      if (o === this || o.dead) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, dd = Math.hypot(dx, dz), m = this.radius + o.radius;
      if (dd < m && dd > 0.001) { const k = (m - dd) / dd * 0.5; this.pos.x += dx * k; this.pos.z += dz * k; }
    }
    // integrate
    const prevY = this.pos.y;
    // ledge avoidance: don't walk off roofs / into the canal by themselves (knockback still can)
    if (this.state !== 'hurt' && this.vel.y === 0 && (this.vel.x || this.vel.z)) {
      const ax = this.pos.x + Math.sign(this.vel.x) * Math.min(0.6, Math.abs(this.vel.x) * 0.25 + this.radius), az = this.pos.z + Math.sign(this.vel.z) * Math.min(0.6, Math.abs(this.vel.z) * 0.25 + this.radius);
      const ga = col.groundAt(ax, az, this.pos.y + 0.5, 0.05);
      if (!(ga > this.pos.y - 0.8)) { this.vel.x = 0; this.vel.z = 0; }
    }
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    col.resolve(this.pos, this.radius, T.height);
    this.vel.y -= 22 * dt; this.pos.y += this.vel.y * dt;
    const gr = col.groundAt(this.pos.x, this.pos.z, Math.max(prevY, this.pos.y), this.radius * 0.5);
    if (this.pos.y <= gr) { this.pos.y = gr; this.vel.y = 0; }
    if (this.pos.y < col.killY && !this.dead) { this.hp = 0; this.die(); this.explode(); }
    this.sync();
    // visuals
    this.mats.body.emissive.setRGB(this.flash * 1.0, this.flash * 0.28, this.flash * 0.16);
    const pulse = 0.6 + Math.sin(g.time * 4 + this.home.z) * 0.4;
    this.mats.glow.color.setRGB(0.6 * 3 * pulse, 1.0 * 3 * pulse, 0.2 * 3 * pulse);
    if (this.state === 'windup') this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(6 + Math.sin(g.time * 40) * 2);
    else this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(this.dead ? 0.2 : 3.2);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.anim.update(dt, {
      speed: hs * (T.attack === 'lunge' ? 0.8 : 1.2), onGround: true, attack: this.attackP, attackType, attackSide: 1,
      hurt: this.state === 'hurt', dead: this.dead, tilt: Math.sin(g.time * 3 + this.home.x) * 0.12,
    });
    // jitter (glitchy infected motion)
    if (!this.dead && Math.random() < 0.02) this.rig.parts.head.rotation.z += (Math.random() - 0.5) * 0.6;
  }
  damage(n, dir, knock = 3) {
    if (this.dead) return;
    const g = this.game;
    this.hp -= n; this.flash = 1; this.hitTaken = true;
    this.bar.visible = true; this.barFill.scale.x = Math.max(0.001, this.hp / this.maxHp); this.barFill.position.x = -0.39 * (1 - this.barFill.scale.x);
    const k = knock / this.T.mass;
    if (dir) { this.vel.x += dir.x * k; this.vel.z += dir.z * k; }
    if (this.state !== 'strike' || this.T.mass < 2) { if (this.state !== 'dormant') this.setState('hurt'); else this.setState('alert'); }
    if (this.hp <= 0) this.die();
  }
  die() {
    if (this.dead) return;
    this.dead = true; this.deadT = 0; this.bar.visible = false; this.alert.visible = false;
    this.game.onEnemyKilled(this);
  }
  explode() {
    this.alive = false;
    const g = this.game, c = this.chestPos();
    g.sparks.burst(c, new THREE.Vector3(0, 1, 0), new THREE.Color(1.8, 1.1, 0.4), 40, 10, 1.4);
    g.glow.burst(c, new THREE.Color(0.6, 1.6, 0.3), 30, 4, 0.9, 0.2, -2);
    g.glow.burst(c, new THREE.Color(1.6, 0.6, 0.2), 20, 6, 0.5, 0.25, -6);
    g.audio.play('explode', this.pos); g.camera.addShake(0.25);
    this.dispose();
  }
  dispose() { this.game.scene.remove(this.root); this.game.scene.remove(this.shadow); if (!this._freed) { this._freed = true; disposeTree(this.root); disposeTree(this.shadow); } }
}
