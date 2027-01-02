// Infected zombie robots with a small state machine AI.
import * as THREE from 'three';
import { disposeTree } from '../core/dispose.js';
import { robotMaterials } from './robotModel.js';
import { createRig } from './glbRig.js';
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
  // shield bearer: blocks hits and orbs from the front; the electric uppercut, an air slam or a hit
  // from behind gets through (the uppercut / slam also break its guard for a few seconds)
  siper: {
    name: 'Siper', hp: 70, walk: 1.3, run: 2.7, sight: 13, attackRange: 1.6, lungeRange: 2.4, dmg: 14, windup: 0.5, recover: 0.8, cooldown: 1.4, scale: 1.3, points: 250, radius: 0.5, height: 1.7, attack: 'bash', mass: 2.2, guard: true, turn: 5,
    model: { chestW: 0.48, chestH: 0.4, chestD: 0.34, headR: 0.16, eyes: 2, eyeR: 0.04, eyeGap: 0.07, shoulderPads: true, armLen: 0.22, foreR: 0.08, armR: 0.05, rust: 0.7, eyeColor: '#ffb22a', glowColor: '#8cff3a', virus: true, ears: false, antenna: false, seed: 57, base: [0.4, 0.42, 0.46] },
  },
};
const MELEE_SLOTS = 2; // at most this many melee enemies wind up / strike at once; the rest circle

const markTex = {};
function markTexture(ch = '!', col = '#ff3355', glow = '#ff0033') {
  if (markTex[ch]) return markTex[ch];
  const c = makeCanvas(64, 64), x = c.getContext('2d');
  x.fillStyle = col; x.font = 'bold 56px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = glow; x.shadowBlur = 12; x.fillText(ch, 32, 34);
  return (markTex[ch] = toTexture(c, { repeat: false }));
}
// riot-shield plate held on the left forearm (a separate mesh: added after the rig is merged)
function shieldMesh(mats) {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.035), mats.body); g.add(plate);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.05), mats.joint); rim.position.y = 0.3; g.add(rim);
  const rim2 = rim.clone(); rim2.position.y = -0.3; g.add(rim2);
  const slit = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.035), mats.glow); slit.position.set(0, 0.17, 0.02); g.add(slit);
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.4), mats.glow); stripe.position.set(0, -0.06, 0.02); g.add(stripe);
  return g;
}

export class Enemy {
  constructor(game, type, pos, opts = {}) {
    this.game = game; this.type = type; this.T = ENEMY_TYPES[type];
    const T = this.T;
    this.mats = robotMaterials({ damage: 0.75, ...T.model });
    // smaller eye glow: a full-size halo hid the whole head
    ({ rig: this.rig, anim: this.anim, glb: this.glb } = createRig(type, { haloScale: 3.2, ...T.model, mats: this.mats, scale: T.scale }));
    this.root = this.rig.root;
    this.pos = pos.clone(); this.home = pos.clone(); this.vel = new THREE.Vector3();
    this.yaw = opts.yaw ?? Math.random() * Math.PI * 2;
    this.hp = T.hp * (opts.hpMul || 1) * (game.diff?.enemyHp ?? 1); this.maxHp = this.hp;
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
    this.alert = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTexture('!'), transparent: true, depthTest: false, color: new THREE.Color(2, 2, 2) }));
    this.alert.scale.setScalar(0.5); this.alert.position.y = T.height + 0.6; this.alert.visible = false; this.root.add(this.alert);
    this.lastSeen = this.pos.clone(); this.seeT = 0; this.sees = false; this.orbitA = Math.random() * Math.PI * 2; this.dodgeCd = 0;
    if (T.guard) {
      // carried in front of the chest (stable whatever the arm animation does); the left arm reaches to it
      this.shield = shieldMesh(this.mats); this.rig.parts.chest.add(this.shield); this.guardBroken = 0;
    }
    game.scene.add(this.root); game.scene.add(sh);
    this.sync();
  }
  sync() {
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    const gy = this.game.level.col.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.1, 0.1);
    this.shadow.position.set(this.pos.x, (isFinite(gy) ? gy : -100) + 0.025, this.pos.z);
    if (this.bar.visible) this.bar.quaternion.copy(this.game.camera.cam.quaternion).premultiply(this.root.quaternion.clone().invert());
  }
  get foe() { return this.game.net.foe(this); } // who this robot goes for (the nearest player in a shared city)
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
    const p = this.foe;
    if (p.dead) return false;
    if (d < 3.5) return true;
    if (d > this.T.sight) return false;
    const to = p.pos.clone().sub(this.pos); const a = Math.abs(angleDiff(this.yaw, Math.atan2(to.x, to.z)));
    if (a > 1.3) return false;
    const o = this.chestPos(), dir = p.pos.clone().setY(p.pos.y + 0.6).sub(o); const dist = dir.length(); dir.normalize();
    return this.game.level.col.raycast(o, dir, dist, 'solid') >= dist - 0.3;
  }
  setState(s) { this.state = s; this.t = 0; }
  // spread the alarm: patrolling robots nearby join the fight (no chain beyond one hop per frame)
  shout() {
    const g = this.game;
    for (const o of g.enemies) {
      if (o === this || o.dead || (o.state !== 'patrol' && o.state !== 'search' && o.state !== 'dormant')) continue;
      if (Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) < 10) { o.lastSeen.copy(this.foe.pos); o.setState('alert'); o.t = -0.25 - Math.random() * 0.3; }
    }
  }
  meleeBusy() { let n = 0; for (const o of this.game.enemies) if (o !== this && !o.dead && !o.T.ranged && (o.state === 'windup' || o.state === 'strike')) n++; return n; }
  // incoming player orb within reach and heading at us?
  threatOrb() {
    for (const p of this.game.combat.projectiles) {
      if (p.owner !== 'player') continue;
      const dx = this.pos.x - p.pos.x, dz = this.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 5 && (dx * p.vel.x + dz * p.vel.z) / (d * Math.hypot(p.vel.x, p.vel.z) + 1e-5) > 0.9) return p;
    }
    return null;
  }
  // is a hit coming from in front of the shield?
  frontal(dir) { return dir && (dir.x * Math.sin(this.yaw) + dir.z * Math.cos(this.yaw)) < -0.3; }
  guarding() { return this.T.guard && !this.dead && !this.guardBroken && this.state !== 'strike' && this.state !== 'dormant'; }
  update(dt) {
    const g = this.game, T = this.T, P = this.foe, col = g.level.col;
    this.t += dt; this.cd -= dt; this.flash = Math.max(0, this.flash - dt * 4); this.stagger = Math.max(0, this.stagger - dt);
    if (this.ctlT > 0 && !this.dead) { this.controlled(dt); return; }
    const d = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z);
    this.attackP = 0;
    if (this.dead) {
      this.deadT += dt;
      this.vel.multiplyScalar(0.9);
      if (this.deadT > 0.8 && this.alive) this.explode();
    } else {
      // sight is a raycast: sample it a few times a second, not every frame
      this.seeT -= dt;
      if (this.seeT <= 0) { this.seeT = 0.15 + Math.random() * 0.1; this.sees = this.canSeePlayer(d); if (this.sees) this.lastSeen.copy(P.pos); }
      this.dodgeCd -= dt;
      if (this.T.guard && this.guardBroken > 0) { this.guardBroken = Math.max(0, this.guardBroken - dt); }
      switch (this.state) {
        case 'dormant': if (d < 9 || this.hitTaken) { this.setState('alert'); this.shout(); } break;
        case 'patrol': {
          if (this.wait > 0) { this.wait -= dt; this.vel.multiplyScalar(0.85); }
          else {
            const l = this.moveToward(this.target, T.walk, dt);
            if (l < 0.4 || this.t > 6) { this.wait = 1 + Math.random() * 2; const a = Math.random() * Math.PI * 2, r = Math.random() * this.patrolR; this.target.set(this.home.x + Math.cos(a) * r, this.home.y, this.home.z + Math.sin(a) * r); this.t = 0; }
          }
          if (this.sees || this.hitTaken) { this.setState('alert'); g.audio.play('alert', this.pos); this.shout(); }
          break;
        }
        case 'alert':
          this.face(P.pos, dt, 10); this.vel.multiplyScalar(0.8);
          if (this.t > 0.45) this.setState('chase');
          break;
        case 'search': {
          // walk to where the player was last seen, look around, then give up and go home
          const l = this.moveToward(this.lastSeen, T.walk * 1.2, dt);
          if (l < 0.8) { this.vel.multiplyScalar(0.8); this.yaw += Math.sin(this.t * 1.7) * dt * 2.2; }
          if (this.sees || this.hitTaken) { this.setState('alert'); g.audio.play('alert', this.pos); }
          else if (this.t > 7) { this.hitTaken = false; this.target.copy(this.home); this.setState('patrol'); }
          break;
        }
        case 'chase': {
          if (P.dead) { this.setState('patrol'); break; }
          if (T.ranged) {
            this.face(P.pos, dt, 6);
            const away = this.pos.clone().sub(P.pos).setY(0).normalize();
            let want;
            if (d < T.keepDist - 2) want = this.pos.clone().addScaledVector(away, 3);
            else if (d > T.keepDist + 3 || !this.sees) want = this.lastSeen.clone();
            else { const side = new THREE.Vector3(-away.z, 0, away.x).multiplyScalar(Math.sin(g.time * 0.6 + this.home.x) > 0 ? 1 : -1); want = this.pos.clone().addScaledVector(side, 2); }
            const spd = d < T.keepDist - 2 ? T.run : T.walk;
            const dd = want.clone().sub(this.pos).setY(0); const l = dd.length() || 1;
            this.vel.x += (dd.x / l * spd - this.vel.x) * Math.min(1, dt * 6); this.vel.z += (dd.z / l * spd - this.vel.z) * Math.min(1, dt * 6);
            if (this.cd <= 0 && d < T.attackRange && this.sees) this.setState('windup');
          } else {
            const r = T.lungeRange || T.attackRange;
            const busy = this.meleeBusy() >= MELEE_SLOTS;
            if (busy && d < 5) {
              // wait your turn: circle the player at a safe distance (fights stay readable)
              this.orbitA += dt * 0.7 * (this.home.x > 0 ? 1 : -1);
              const ring = P.pos.clone().add(new THREE.Vector3(Math.sin(this.orbitA) * 3.8, 0, Math.cos(this.orbitA) * 3.8));
              this.moveToward(ring, T.walk * 1.3, dt); this.face(P.pos, dt, 6);
            } else if (this.type === 'cakal' && d > 3 && d < 8) {
              // jackals come in from the side, not head-on
              const to = P.pos.clone().sub(this.pos).setY(0).normalize(), side = this.home.x >= 0 ? 1 : -1;
              const flank = P.pos.clone().addScaledVector(new THREE.Vector3(-to.z * side, 0, to.x * side), 2.2);
              this.moveToward(flank, T.run, dt);
            } else this.moveToward(this.sees ? P.pos : this.lastSeen, T.guard ? T.walk * 1.4 : T.run, dt);
            if (T.guard) this.face(P.pos, dt, T.turn);
            if (d < r && this.cd <= 0 && !busy && this.sees) this.setState('windup');
          }
          // dodge an incoming orb (jackals are nimble)
          if (this.type === 'cakal' && this.dodgeCd <= 0) {
            const o = this.threatOrb();
            if (o) { this.dodgeCd = 2.2; if (Math.random() < 0.6) { const s2 = Math.random() < 0.5 ? 1 : -1, l = Math.hypot(o.vel.x, o.vel.z) || 1; this.vel.x = -o.vel.z / l * 8 * s2; this.vel.z = o.vel.x / l * 8 * s2; this.setState('dodge'); g.audio.play('whoosh', this.pos); } }
          }
          if (!this.sees) { this.lostT += dt; if (this.lostT > (d > T.sight ? 1.5 : 3.5)) { this.lostT = 0; this.hitTaken = false; this.setState('search'); } } else this.lostT = 0;
          break;
        }
        case 'dodge': this.vel.multiplyScalar(0.9); if (this.t > 0.3) this.setState('chase'); break;
        case 'windup': {
          this.face(P.pos, dt, T.attack === 'slam' ? 3 : 9); this.vel.multiplyScalar(0.8);
          this.attackP = Math.min(0.34, this.t / T.windup * 0.34);
          if (this.t < dt * 1.5) this.telegraph();
          if (T.ranged && this.rig.parts.muzzle) this.rig.parts.muzzle.scale.setScalar(1 + this.t * 4);
          if (this.aimLine) this.updateAimLine(true);
          if (this.t >= T.windup) {
            this.setState('strike');
            if (T.attack === 'lunge' || T.attack === 'bash') { const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), sp = T.attack === 'bash' ? 7 : 11; this.vel.x = f.x * sp; this.vel.z = f.z * sp; g.audio.play(T.attack === 'bash' ? 'whooshBig' : 'lunge', this.pos); }
            if (T.attack === 'slam') { g.audio.play('slam', this.pos); g.combat.shockwave(this.pos.clone(), 2.6, T.dmg, this); }
            if (T.attack === 'shoot') {
              const m = new THREE.Vector3(); (this.rig.parts.muzzle || this.rig.parts.head).getWorldPosition(m);
              const aim = P.pos.clone().setY(P.pos.y + 0.6).add(P.vel.clone().multiplyScalar(0.25)).sub(m).normalize();
              g.combat.enemyShoot(this, m, aim);
              if (this.rig.parts.muzzle) this.rig.parts.muzzle.scale.setScalar(1);
              if (this.aimLine) this.updateAimLine(false);
            }
          }
          break;
        }
        case 'strike': {
          this.attackP = 0.34 + Math.min(0.66, this.t / 0.35 * 0.66);
          if (T.attack === 'lunge' || T.attack === 'bash') {
            if (!this.didHit && d < 1.1 + this.radius) { this.didHit = P.damage(T.dmg, this.pos) || true; if (T.attack === 'bash' && !P.dead) { const k = P.pos.clone().sub(this.pos).setY(0).normalize(); P.vel.x += k.x * 7; P.vel.z += k.z * 7; } }
            this.vel.multiplyScalar(0.92);
          }
          if (this.t > 0.35) { this.didHit = false; this.cd = T.cooldown * (0.8 + Math.random() * 0.4); this.setState('recover'); }
          break;
        }
        case 'recover': this.vel.multiplyScalar(0.85); if (this.t > T.recover) this.setState('chase'); break;
        case 'hurt': this.vel.multiplyScalar(0.88); if (this.t > 0.28) this.setState('chase'); break;
        case 'broken': this.vel.multiplyScalar(0.85); if (this.t > 2.2) this.setState('chase'); break;
      }
      if (this.state !== 'windup' && this.aimLine?.visible) this.updateAimLine(false);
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
    this.present(dt);
  }
  // everything one sees, from the robot's own fields alone (guests of a shared city run only this)
  present(dt) {
    const g = this.game, T = this.T, attackType = T.attack;
    const mark = this.state === 'alert' ? '!' : this.state === 'search' ? '?' : null;
    this.alert.visible = !!mark && !this.dead;
    if (mark && this._mark !== mark) { this._mark = mark; this.alert.material.map = mark === '?' ? markTexture('?', '#ffd24a', '#ff9a00') : markTexture('!'); }
    this.sync();
    if (this.frozen) { this.mats.body.emissive.setRGB(0.05, 0.22 + this.flash * 0.5, 0.4 + this.flash * 0.5); return; }
    this.mats.body.emissive.setRGB(this.flash * 1.0, this.flash * 0.28, this.flash * 0.16);
    const pulse = 0.6 + Math.sin(g.time * 4 + this.home.z) * 0.4;
    this.mats.glow.color.setRGB(0.6 * 3 * pulse, 1.0 * 3 * pulse, 0.2 * 3 * pulse);
    if (this.state === 'windup') this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(6 + Math.sin(g.time * 40) * 2);
    else this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(this.dead ? 0.2 : 3.2);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.anim.update(dt, {
      speed: hs * (T.attack === 'lunge' ? 0.8 : 1.2), onGround: true, attack: this.attackP, attackType, attackSide: T.ranged ? -1 : 1, // the cannon is the right arm
      gait: this.type === 'cakal' ? 'prowl' : this.type === 'hantal' ? 'heavy' : null,
      hurt: this.state === 'hurt', dead: this.dead, tilt: Math.sin(g.time * 3 + this.home.x) * 0.12,
    });
    if (this.shield) {
      // shield held up in front; drooping when the guard is broken
      const up = this.guarding() ? 1 : 0;
      this._sh = (this._sh ?? 1) + (up - (this._sh ?? 1)) * Math.min(1, dt * 6);
      const A = this.rig.parts.armL, k = this._sh, bash = this.state === 'strike' ? 0.12 : 0;
      A.sh.rotation.x = -0.9 * k + (1 - k) * A.sh.rotation.x; A.sh.rotation.z = -0.5 * k + (1 - k) * A.sh.rotation.z; A.elbow.rotation.x = -1.1 * k + (1 - k) * A.elbow.rotation.x;
      // up: plate square in front of the chest; down: hangs low at the side
      this.shield.position.set(0.12 - 0.22 * (1 - k), -0.08 - 0.3 * (1 - k), 0.3 + bash - 0.12 * (1 - k));
      this.shield.rotation.set(0.5 * (1 - k), 0.25 * (1 - k), 0.35 * (1 - k));
      if (this.state === 'broken') this.rig.parts.head.rotation.z = Math.sin(g.time * 9) * 0.25;
    }
    // jitter (glitchy infected motion)
    if (!this.dead && Math.random() < 0.02) this.rig.parts.head.rotation.z += (Math.random() - 0.5) * 0.6;
  }
  // bombs take over the body for a while: frozen solid, stunned, dragged or thrown. Physics only, no AI.
  control(sec, frozen) {
    if (this.dead) return;
    this.ctlT = Math.max(this.ctlT || 0, sec); this.frozen = this.frozen || frozen; this.hitTaken = true;
    if (this.state !== 'hurt') this.setState('hurt'); this.didHit = false; this.alert.visible = false; if (this.aimLine?.visible) this.updateAimLine(false); this.rig.parts.muzzle?.scale.setScalar(1);
  }
  controlled(dt) {
    const g = this.game, col = g.level.col, T = this.T, prevY = this.pos.y, air = this.vel.y !== 0;
    this.ctlT -= dt; const k = Math.exp(-(this.frozen ? 6 : air ? 0.6 : 4) * dt); this.vel.x *= k; this.vel.z *= k;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; col.resolve(this.pos, this.radius, T.height);
    this.vel.y -= 22 * dt; this.pos.y += this.vel.y * dt;
    const gr = col.groundAt(this.pos.x, this.pos.z, Math.max(prevY, this.pos.y), this.radius * 0.5); if (this.pos.y <= gr) { this.pos.y = gr; this.vel.y = 0; }
    if (this.pos.y < col.killY) { this.hp = 0; this.die(); this.explode(); return; }
    if (this.frozen) this.mats.body.emissive.setRGB(0.05, 0.22 + this.flash * 0.5, 0.4 + this.flash * 0.5);
    else { if (air) this.yaw += dt * 9; this.mats.body.emissive.setRGB(this.flash, this.flash * 0.28, this.flash * 0.16); this.anim.update(dt, { speed: 0, onGround: !air, hurt: true, attack: 0, tilt: Math.sin(g.time * 22) * 0.16 }); }
    this.sync();
    if (this.ctlT <= 0) { this.ctlT = 0; this.frozen = false; this.setState('hurt'); }
  }
  damage(n, dir, knock = 3, info = {}) {
    if (this.dead) return;
    const g = this.game;
    if (this.frozen) { n *= 1.5; knock = 0; }
    if (this.guarding() && !this.frozen && this.frontal(dir)) {
      if (info.breaker) {
        // electric uppercut / air slam: the guard cracks open for a few seconds
        this.guardBroken = 3.2; this.setState('broken'); g.audio.play('shieldBreak', this.pos);
        g.sparks.burst(this.chestPos(), new THREE.Vector3(0, 1, 0), new THREE.Color(2.2, 1.6, 0.6), 30, 8);
        const s = g.toScreen(this.chestPos()); if (s) g.ui.popup('KALKAN KIRILDI!', s.x, s.y - 30, '#ffd27a'); g.ach?.unlock('kalkan');
        n *= 0.5;
      } else {
        // blocked: sparks off the plate, a little push, no damage
        this.flash = 0.3; g.audio.play('block', this.pos);
        const k = (knock * 0.5) / this.T.mass; if (dir) { this.vel.x += dir.x * k; this.vel.z += dir.z * k; }
        const c = this.chestPos(); if (dir) c.addScaledVector(dir, -0.4);
        g.sparks.burst(c, dir ? dir.clone().negate().setY(0.5) : new THREE.Vector3(0, 1, 0), new THREE.Color(2.2, 1.5, 0.5), 12, 6);
        if (!this._blockMsgT || g.time - this._blockMsgT > 1.5) { this._blockMsgT = g.time; const s = g.toScreen(this.chestPos()); if (s) g.ui.popup('BLOK', s.x, s.y - 30, '#ffb86b'); }
        if (!g._siperTip) { g._siperTip = true; g.ui.toast('Siper önden korunuyor — arkasına <b>atıl</b> ya da <b>elektrikli aparkat</b> ile kalkanını kır', 4.5); }
        this.hitTaken = true;
        return 'blocked';
      }
    }
    this.hp -= n; this.flash = 1; this.hitTaken = true;
    this.bar.visible = true; this.barFill.scale.x = Math.max(0.001, this.hp / this.maxHp); this.barFill.position.x = -0.39 * (1 - this.barFill.scale.x);
    const k = knock / this.T.mass;
    if (dir) { this.vel.x += dir.x * k; this.vel.z += dir.z * k; }
    if (this.state === 'broken' || info.dot) { /* stays open; burning does not interrupt */ }
    else if (this.state !== 'strike' || this.T.mass < 2) { if (this.state !== 'dormant') this.setState('hurt'); else { this.setState('alert'); this.shout(); } }
    if (this.hp <= 0) this.die();
  }
  // readable warning before an attack lands
  telegraph() {
    const g = this.game, T = this.T;
    if (T.attack === 'slam') g.combat.telegraph(this.pos.clone(), 2.6, T.windup, new THREE.Color(1.6, 0.3, 0.15));
    else if (T.attack === 'shoot' && !this.aimLine) {
      this.aimLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]), new THREE.LineBasicMaterial({ color: new THREE.Color(2.5, 0.25, 0.35), transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.aimLine.frustumCulled = false; g.scene.add(this.aimLine);
    }
  }
  updateAimLine(on) {
    const L = this.aimLine; L.visible = on; if (!on) return;
    const m = new THREE.Vector3(); (this.rig.parts.muzzle || this.rig.parts.head).getWorldPosition(m);
    const P = this.foe, tgt = P.pos.clone().setY(P.pos.y + 0.6);
    const a = L.geometry.attributes.position; a.setXYZ(0, m.x, m.y, m.z); a.setXYZ(1, tgt.x, tgt.y, tgt.z); a.needsUpdate = true;
    const k = this.t / this.T.windup; L.material.opacity = 0.15 + k * 0.6 + (k > 0.7 ? Math.sin(this.t * 60) * 0.25 : 0);
  }
  die() {
    if (this.dead) return;
    this.dead = true; this.deadT = 0; this.bar.visible = false; this.alert.visible = false; if (this.aimLine) this.aimLine.visible = false;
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
  dispose() { if (this.aimLine) { this.game.scene.remove(this.aimLine); this.aimLine.geometry.dispose(); this.aimLine.material.dispose(); this.aimLine = null; } this.game.scene.remove(this.root); this.game.scene.remove(this.shadow); if (!this._freed) { this._freed = true; disposeTree(this.root); disposeTree(this.shadow); } }
}
