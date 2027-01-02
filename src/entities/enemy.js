// Infected robots: state machine, attack runner, balance (denge) and reactions. Types and attack tables live in enemyTypes.js.
// update() = think (AI, physics) + present (visuals only: reads state, t, attackP, flash, hp, poise; no decisions),
// so a networked guest can run present() alone on received state.
import * as THREE from 'three';
import { disposeTree } from '../core/dispose.js';
import { robotMaterials } from './robotModel.js';
import { createRig } from './glbRig.js';
import { buildDrone, DroneAnimator } from './drone.js';
import { promote, drawElite } from '../game/elites.js';
import { FightPoses } from './fightPoses.js';
import { ENEMY_TYPES, POISE, LIGHT } from './enemyTypes.js';
import { blobShadowTexture, makeCanvas, toTexture } from '../gfx/textures.js';
import { dampAngle, angleDiff } from '../core/math.js';

export { ENEMY_TYPES };
const GLINT = 0.34; // every warning glint comes this long before the blow: one rhythm to learn for all robots
const BUSY = new Set(['windup', 'strike']);
const OPEN = new Set(['broken', 'down', 'airborne', 'launched']); // can't defend itself
const UP = new THREE.Vector3(0, 1, 0);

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
    if (T.fly && !this.glb) { this.rig = buildDrone({ mats: this.mats, scale: T.scale }); this.anim = new DroneAnimator(this.rig); } // its model is not here (yet)
    this.poses = new FightPoses(this.rig);
    this.root = this.rig.root;
    this.pos = pos.clone(); this.home = pos.clone(); this.vel = new THREE.Vector3();
    if (T.fly) this.pos.y += T.fly;
    this.yaw = opts.yaw ?? Math.random() * Math.PI * 2;
    this.hp = T.hp * (opts.hpMul || 1) * (game.diff?.enemyHp ?? 1); this.maxHp = this.hp;
    this.poiseMax = T.poise; this.poise = T.poise; this.poiseT = 0; this.brokenFor = 0;
    this.lightRun = 0; this.lightT = 0; this.forced = null; this.atk = null; this.lastAtk = null; this.fleeT = 0; this.healStop = 0;
    this.state = opts.dormant ? 'dormant' : 'patrol'; this.t = 0; this.cd = 0.5 + Math.random();
    this.patrolR = opts.patrol ?? 4; this.target = this.pos.clone(); this.wait = Math.random() * 2;
    this.alive = true; this.dead = false; this.deadT = 0; this.flash = 0; this.lostT = 0; this.group = opts.group || null;
    this.hitTaken = false; this.speedNow = 0; this.attackP = 0; this.seed = Math.random() * 10;
    this.radius = T.radius;
    const sh = (this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 })));
    sh.rotation.x = -Math.PI / 2; sh.scale.setScalar(T.radius * 3.2);
    // health bar with the balance bar under it
    this.bar = new THREE.Group();
    const plane = (w, h, mat, y = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.y = y; this.bar.add(m); return m; };
    plane(0.8, 0.12, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthTest: false }), -0.02);
    this.barFill = plane(0.78, 0.05, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.3, 0.35), depthTest: false })); this.barFill.position.z = 0.001;
    this.poiseFill = plane(0.78, 0.025, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.5, 0.5), depthTest: false }), -0.05); this.poiseFill.position.z = 0.001;
    this.poiseFill.visible = T.poise > 0;
    this.bar.visible = false; this.bar.renderOrder = 10;
    this.bar.position.y = T.height + 0.35; this.root.add(this.bar);
    this.alert = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTexture('!'), transparent: true, depthTest: false, color: new THREE.Color(2, 2, 2) }));
    this.alert.scale.setScalar(0.5); this.alert.position.y = T.height + 0.6; this.alert.visible = false; this.root.add(this.alert);
    this.lastSeen = this.pos.clone(); this.seeT = 0; this.sees = false; this.orbitA = Math.random() * Math.PI * 2; this.orbitS = Math.random() < 0.5 ? 1 : -1; this.dodgeCd = 0;
    if (T.guard && !this.rig.hasShield) { // a model that carries its own shield raises it itself
      // carried in front of the chest (stable whatever the arm animation does); the left arm reaches to it
      this.shield = shieldMesh(this.mats); this.rig.parts.chest.add(this.shield); this.guardBroken = 0;
    }
    if (T.bomb || T.healer || T.duel) this.gear();
    game.scene.add(this.root); game.scene.add(sh);
    if (opts.elite) promote(this, opts.elite);
    this.sync();
  }
  // the robot this one fights (in a shared city: the nearest player)
  get foe() { return this.game.net.foe(this); }
  // silhouettes that read at a glance: a blinking charge, a repair lantern, two blades and a red scarf
  gear() {
    if (this.glb) return;
    const T = this.T, P = this.rig.parts, M = this.mats, put = (geo, mat, p, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); p.add(m); return m; };
    if (T.bomb) {
      this.charge = put(new THREE.SphereGeometry(0.2, 18, 14), new THREE.MeshStandardMaterial({ color: '#2a1410', emissive: '#ff4a12', emissiveIntensity: 1, roughness: 0.4, metalness: 0.6 }), P.chest, 0, 0.1, -0.3);
      put(new THREE.TorusGeometry(0.2, 0.025, 8, 24), M.joint, P.chest, 0, 0.1, -0.3, Math.PI / 2);
    } else if (T.healer) {
      put(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 8), M.joint, P.chest, 0.2, 0.34, -0.14);
      this.lantern = put(new THREE.OctahedronGeometry(0.09), M.glow, P.chest, 0.2, 0.7, -0.14);
      put(new THREE.TorusGeometry(0.13, 0.012, 6, 20), M.joint, P.chest, 0.2, 0.7, -0.14);
    } else {
      const steel = new THREE.MeshStandardMaterial({ color: '#cfd8e2', metalness: 0.95, roughness: 0.22, emissive: '#ff1a3a', emissiveIntensity: 0.15 }), cloth = new THREE.MeshStandardMaterial({ color: '#a80f22', roughness: 0.9, side: THREE.DoubleSide, emissive: '#40040a' });
      for (const A of [P.armL, P.armR]) put(new THREE.BoxGeometry(0.02, 0.42, 0.06), steel, A.hand, 0, -0.2, 0.06, 0.5);
      put(new THREE.TorusGeometry(0.11, 0.04, 8, 18), cloth, P.chest, 0, 0.22, 0, Math.PI / 2);
      this.scarf = put(new THREE.PlaneGeometry(0.16, 0.6).translate(0, -0.3, 0), cloth, P.chest, 0.05, 0.22, -0.14, 0.5);
    }
  }
  sync() {
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    const gy = this.game.level.col.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.1, 0.1);
    this.shadow.position.set(this.pos.x, (isFinite(gy) ? gy : -100) + 0.025, this.pos.z);
    if (this.bar.visible) this.bar.quaternion.copy(this.game.camera.cam.quaternion).premultiply(this.root.quaternion.clone().invert());
  }
  chestPos() { return new THREE.Vector3(this.pos.x, this.pos.y + this.T.height * 0.6, this.pos.z); }
  fwd() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  face(target, dt, rate = 8) { const d = target.clone().sub(this.pos); this.yaw = dampAngle(this.yaw, Math.atan2(d.x, d.z), rate, dt); }
  moveToward(target, speed, dt, turn = true) {
    speed *= this.haste || 1;
    const d = target.clone().sub(this.pos); d.y = 0; const l = d.length();
    if (l < 0.05) { this.speedNow = 0; return l; }
    d.multiplyScalar(1 / l);
    this.vel.x += (d.x * speed - this.vel.x) * Math.min(1, dt * 8); this.vel.z += (d.z * speed - this.vel.z) * Math.min(1, dt * 8);
    if (turn) this.yaw = dampAngle(this.yaw, Math.atan2(d.x, d.z), 7, dt);
    return l;
  }
  canSeePlayer(d) {
    const p = this.foe;
    if (p.dead || p.hidden) return false;
    if (d < 3.5) return true;
    if (d > this.T.sight) return false;
    const to = p.pos.clone().sub(this.pos); const a = Math.abs(angleDiff(this.yaw, Math.atan2(to.x, to.z)));
    if (a > 1.3) return false;
    const o = this.chestPos(), dir = p.pos.clone().setY(p.pos.y + 0.6).sub(o); const dist = dir.length(); dir.normalize();
    return this.game.level.col.raycast(o, dir, dist, 'solid') >= dist - 0.3;
  }
  setState(s) {
    this.state = s; this.t = 0;
    if (s === 'patrol') { this.poise = this.poiseMax; this.lightRun = 0; this.forced = null; this.atk = null; if (this.T.guard) this.guardBroken = 0; this.haste = 0; this.volts = 0; this.trait?.init?.(this); }
  }
  // spread the alarm: patrolling robots nearby join the fight (no chain beyond one hop per frame)
  shout() {
    for (const o of this.game.enemies) {
      if (o === this || o.dead || (o.state !== 'patrol' && o.state !== 'search' && o.state !== 'dormant')) continue;
      if (Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) < 10) { o.lastSeen.copy(this.foe.pos); o.setState('alert'); o.t = -0.25 - Math.random() * 0.3; }
    }
  }
  // attack tokens: how many others of the same kind (close / ranged) are winding up or striking
  meleeBusy(ranged = false) { let n = 0; for (const o of this.game.enemies) if (o !== this && !o.dead && !o.T.free && !!o.T.ranged === ranged && BUSY.has(o.state) && o.foe === this.foe) n++; return n; }
  mayAttack() {
    const g = this.game, T = this.T; if (T.free) return true;
    if (this.meleeBusy(!!T.ranged) >= (T.ranged ? 2 : g.diff?.slots ?? 2)) return false;
    if (g.time - (this.foe._lastWind ?? -9) < 0.4) return false; // blows come one after another, never as one wall
    // fair play: a robot the camera can't see holds back a little longer
    if (this.foe === g.player && this.cd > -1.2) { const s = g.toScreen(this.chestPos()); if (!s || s.x < 0 || s.x > innerWidth || s.y < 0 || s.y > innerHeight) return false; }
    return true;
  }
  pick(d) {
    const L = this.T.attacks; let sum = 0; const c = [];
    for (const [id, a] of Object.entries(L)) if (a.w > 0 && d >= (a.min || 0) && d <= a.max) { const w = a.w * (id === this.lastAtk ? 0.35 : 1); sum += w; c.push([id, w]); }
    let r = Math.random() * sum; for (const [id, w] of c) if ((r -= w) <= 0) return id;
    return null;
  }
  begin(id, atk = this.T.attacks[id]) {
    this.atkId = id; this.atk = atk; this.lastAtk = id; this.forced = null; this.cued = false; this.didHit = false; this.shots = 0;
    this.foe._lastWind = this.game.time; this.setState('windup');
    if (this.atk.kind === 'wave') this.game.combat.telegraph(this.pos.clone(), this.atk.r, this.atk.wind, new THREE.Color(1.6, 0.3, 0.15));
    if (this.atk.kind === 'fuse') this.game.combat.telegraph(this.pos.clone(), this.atk.r, this.atk.wind, new THREE.Color(1.8, 0.5, 0.1));
  }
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
  guarding() { return !!this.T.guard && !this.dead && !this.guardBroken && !OPEN.has(this.state) && this.state !== 'strike' && this.state !== 'dormant'; }
  hop(back = 1, speed = 8.5) {
    const to = this.foe.pos.clone().sub(this.pos).setY(0).normalize(), side = Math.random() < 0.5 ? 1 : -1;
    this.vel.x = (-to.x * back - to.z * side * (1.2 - back)) * speed; this.vel.z = (-to.z * back + to.x * side * (1.2 - back)) * speed;
    this.atk = null; this.setState('hop'); this.game.audio.play('whoosh', this.pos);
    this.game.glow.burst(this.pos.clone().setY(this.pos.y + 0.2), new THREE.Color(0.5, 0.7, 1), 8, 2, 0.3, 0.1, -2);
  }

  update(dt) { this.think(dt); if (this.alive) this.present(dt); }

  think(dt) {
    const g = this.game, T = this.T, P = this.foe;
    this.t += dt; this.cd -= dt * (this.haste || 1); this.flash = Math.max(0, this.flash - dt * 4);
    if ((this.lightT -= dt) <= 0) this.lightRun = 0;
    this.healStop = Math.max(0, this.healStop - dt);
    if (this.ctlT > 0 && !this.dead) { this.controlled(dt); return; }
    const d = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z);
    this.attackP = 0;
    if (this.dead) {
      this.deadT += dt; this.vel.multiplyScalar(0.9);
      if (this.deadT > (T.bomb ? 0 : 0.8) && this.alive) { this.explode(); return; }
    } else {
      // balance comes back once the pressure stops
      if (this.poiseMax && this.state !== 'broken' && (this.poiseT -= dt) <= 0) this.poise = Math.min(this.poiseMax, this.poise + this.poiseMax * 0.25 * dt);
      // sight is a raycast: sample it a few times a second, not every frame
      this.seeT -= dt;
      if (this.seeT <= 0) { this.seeT = 0.15 + Math.random() * 0.1; this.sees = this.canSeePlayer(d); if (this.sees) this.lastSeen.copy(P.pos); }
      this.dodgeCd -= dt;
      if (T.guard && this.guardBroken > 0) this.guardBroken = Math.max(0, this.guardBroken - dt);
      this.act(dt, d);
    }
    if (this.alive) this.move(dt);
  }

  act(dt, d) {
    const g = this.game, T = this.T, P = this.foe;
    switch (this.state) {
      case 'dormant': if (d < 9 || this.hitTaken) { this.setState('alert'); this.shout(); } break;
      case 'patrol': {
        if (this.wait > 0) { this.wait -= dt; this.vel.x *= 0.85; this.vel.z *= 0.85; }
        else {
          const l = this.moveToward(this.target, T.walk, dt);
          if (l < 0.4 || this.t > 6) { this.wait = 1 + Math.random() * 2; const a = Math.random() * Math.PI * 2, r = Math.random() * this.patrolR; this.target.set(this.home.x + Math.cos(a) * r, this.home.y, this.home.z + Math.sin(a) * r); this.t = 0; }
        }
        if (this.sees || this.hitTaken) { this.setState('alert'); g.audio.play('alert', this.pos); this.shout(); }
        break;
      }
      case 'alert':
        this.face(P.pos, dt, 10); this.slow(0.8);
        if (this.t > 0.45) this.setState('chase');
        break;
      case 'search': {
        // walk to where the player was last seen, look around, then give up and go home
        const l = this.moveToward(this.lastSeen, T.walk * 1.2, dt);
        if (l < 0.8) { this.slow(0.8); this.yaw += Math.sin(this.t * 1.7) * dt * 2.2; }
        if (this.sees || this.hitTaken) { this.setState('alert'); g.audio.play('alert', this.pos); }
        else if (this.t > 7) { this.hitTaken = false; this.target.copy(this.home); this.setState('patrol'); }
        break;
      }
      case 'chase': this.chase(dt, d); break;
      case 'hop':
        this.face(P.pos, dt, 12); if (this.t > 0.12) this.slow(0.88);
        if (this.t > 0.34) { this.forced = T.counter || null; this.cd = this.forced ? 0 : Math.max(this.cd, 0.4); this.setState('chase'); }
        break;
      case 'windup': this.windup(dt); break;
      case 'strike': this.strike(dt, d); break;
      case 'recover': this.slow(0.85); if (this.t > (this.atk?.rec ?? 0.6)) this.setState('chase'); break;
      case 'hurt': this.slow(0.88); if (this.t > (this.hurtFor || 0.24)) { this.hurtFor = 0; this.setState('chase'); } break;
      case 'broken': this.slow(0.85); if (this.t > this.brokenFor) this.rise(); break;
      case 'launched': {
        // a thrown robot is a weapon: it bowls over whoever it meets
        for (const o of g.enemies) {
          if (o === this || o.dead || this.bowled?.has(o) || Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) > this.radius + o.radius + 0.35 || Math.abs(o.pos.y - this.pos.y) > 1.4) continue;
          (this.bowled ||= new Set()).add(o);
          if (T.bomb) { this.hp = 0; this.die(); return; }
          const k = new THREE.Vector3(this.vel.x, 0, this.vel.z).normalize();
          o.damage(26, k, 8, { kind: 'thrown' }); g.audio.play('hitHeavy', this.pos); g.addScore(80, 'Bovling!', o.chestPos(), '#ffe08a'); g.fight?.move('thrown');
          if (this.doomed) { this.hp = 0; this.die(); return; }
        }
        if (T.bomb && this.t > 0.85) { this.hp = 0; this.die(); return; }
        if (this.t > 0.15 && this.vel.y === 0) { if (this.doomed) { this.hp = 0; this.die(); } else this.setState('down'); }
        break;
      }
      case 'airborne': if (this.t > 0.1 && this.vel.y === 0) this.setState('down'); break;
      case 'down': this.slow(0.8); if (this.t > 0.7) this.setState('chase'); break;
    }
  }
  slow(k) { this.vel.x *= k; this.vel.z *= k; }
  rise() { this.poise = this.poiseMax; if (this.T.guard) this.guardBroken = 0.4; this.cd = Math.max(this.cd, 0.5); this.setState('chase'); }

  chase(dt, d) {
    const g = this.game, T = this.T, P = this.foe;
    if (P.dead) { this.setState('patrol'); return; }
    const to = P.pos.clone().sub(this.pos).setY(0); const l = to.length() || 1; to.multiplyScalar(1 / l);
    const side = new THREE.Vector3(-to.z, 0, to.x).multiplyScalar(this.orbitS), strafe = (v, spd) => { const w = v.normalize().multiplyScalar(spd); this.vel.x += (w.x - this.vel.x) * Math.min(1, dt * 6); this.vel.z += (w.z - this.vel.z) * Math.min(1, dt * 6); };
    const may = this.cd <= 0 && this.sees && Math.abs(P.pos.y - this.pos.y) < (T.ranged ? 5 : 1.8) && this.mayAttack();
    if (T.bomb) this.moveToward(this.sees ? P.pos : this.lastSeen, T.run * (d < 3 ? 0.9 : 1), dt);
    else if (T.healer && this.heal(dt, d, to, side, strafe)) { /* busy repairing */ }
    else if (T.ranged) {
      this.face(P.pos, dt, 6);
      if (d < T.keepDist - 2) { this.fleeT += dt; strafe(to.clone().multiplyScalar(-1).addScaledVector(side, 0.35), this.fleeT > 2.2 ? T.walk * 0.6 : T.run); if (this.fleeT > 4) this.fleeT = 0; } // it tires: run it down
      else if (d > T.keepDist + 3 || !this.sees) { this.fleeT = 0; this.moveToward(this.lastSeen, T.walk * 1.3, dt); }
      else { this.fleeT = Math.max(0, this.fleeT - dt); strafe(side.clone().multiplyScalar(Math.sin(g.time * 0.6 + this.seed) > 0 ? 1 : -1), T.walk); }
    } else if (T.duel) {
      // the duellist measures its distance and walks round you, blades up
      this.face(P.pos, dt, T.turn);
      if (!this.sees) this.moveToward(this.lastSeen, T.run, dt);
      else strafe(side.clone().multiplyScalar(0.9).addScaledVector(to, d > 3.4 ? 1.1 : d < 2.3 ? -0.8 : 0), d > 5 ? T.run : T.walk);
      if (Math.random() < dt * 0.35) this.orbitS *= -1;
      if (may && d > 2.6 && d < 3.4) { this.begin('stab'); return; }
      const o = this.dodgeCd <= 0 && this.threatOrb(); if (o) this.dodgeCd = 0.6;
    } else {
      const busy = !T.free && this.meleeBusy() >= (g.diff?.slots ?? 2);
      if ((busy || this.cd > 0.5) && d < 5) {
        // wait your turn: circle the player at a safe distance (fights stay readable)
        this.orbitA += dt * 0.7 * this.orbitS;
        const r = T.armor ? 3 : 3.7;
        this.moveToward(P.pos.clone().add(new THREE.Vector3(Math.sin(this.orbitA) * r, 0, Math.cos(this.orbitA) * r)), T.walk * 1.3, dt, false); this.face(P.pos, dt, 6);
      } else if (this.type === 'cakal' && d > 3 && d < 8) this.moveToward(P.pos.clone().addScaledVector(side, 2.2), T.run, dt); // jackals come in from the side
      else this.moveToward(this.sees ? P.pos : this.lastSeen, T.guard ? T.walk * 1.4 : T.run, dt);
      if (T.guard) this.face(P.pos, dt, T.turn);
      // dodge an incoming orb (jackals are nimble)
      if (this.type === 'cakal' && this.dodgeCd <= 0 && this.threatOrb()) { this.dodgeCd = 2.2; if (Math.random() < 0.6) { this.hop(0.2); return; } }
    }
    if (may) { const id = this.forced || this.pick(d); if (id) { this.begin(id); return; } this.forced = null; }
    if (!this.sees) { this.lostT += dt; if (this.lostT > (d > T.sight ? 1.5 : 3.5)) { this.lostT = 0; this.hitTaken = false; this.setState('search'); } } else this.lostT = 0;
  }
  // Onarıcı: stands behind the others and mends whoever is hurt; any hit on it breaks the beam
  heal(dt, d, to, side, strafe) {
    const g = this.game; this.mending = null;
    let best = null, bw = 0.02;
    for (const o of g.enemies) { if (o === this || o.dead || o.T.bomb) continue; const q = Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z); if (q > 12) continue; const need = 1 - o.hp / o.maxHp + (o.poiseMax ? (1 - o.poise / o.poiseMax) * 0.5 : 0); if (need > bw) { bw = need; best = o; } }
    if (!best || this.healStop > 0 || d < 3.2) return false;
    this.mending = best; best.hp = Math.min(best.maxHp, best.hp + 15 * dt); if (best.state !== 'broken' && best.poiseMax) best.poise = Math.min(best.poiseMax, best.poise + 16 * dt);
    this.face(best.pos, dt, 8);
    // keep a robot between itself and the player
    const spot = best.pos.clone().addScaledVector(best.pos.clone().sub(this.foe.pos).setY(0).normalize(), 4.5).sub(this.pos).setY(0);
    if (spot.length() > 1) strafe(spot, this.T.walk); else this.slow(0.85);
    if ((this.beamT = (this.beamT || 0) - dt) <= 0) { this.beamT = 0.09; g.combat.healBeam(this, best); }
    g.fight?.teach('onarici', this);
    return true;
  }

  windup(dt) {
    const g = this.game, a = this.atk, P = this.foe, left = a.wind + a.hit - this.t;
    if (this.t < a.wind - 0.14) this.face(P.pos, dt, a.turn);
    if (this.type !== 'saatli') this.slow(0.8); else this.moveToward(P.pos, 2.2, dt);
    this.attackP = Math.min(0.34, this.t / a.wind * 0.34);
    if (!this.cued && left <= GLINT) { this.cued = true; if (a.kind !== 'burst') g.combat.cue(this, a.gold ? 'gold' : 'red'); }
    if (a.kind === 'snipe') this.aim = Math.min(1, this.t / a.wind);
    if (this.t < a.wind) return;
    this.aim = 0; this.setState('strike'); const f = this.fwd();
    if (a.kind === 'lunge' || a.kind === 'dive') { this.vel.x = f.x * a.speed; this.vel.z = f.z * a.speed; if (a.kind === 'dive') this.diveY = P.pos.y + 0.55; g.audio.play(a.speed < 9 ? 'whooshBig' : 'lunge', this.pos); }
    else if (a.kind === 'melee') { if (a.step) { const gap = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z), s = gap > 1.2 ? a.step : 0.5; this.vel.x = f.x * s; this.vel.z = f.z * s; } g.audio.play('whoosh', this.pos); }
    else if (a.kind === 'charge') g.audio.play('bullrush', this.pos);
    else if (a.kind === 'wave') { g.audio.play('slam', this.pos); g.combat.shockwave(this.pos.clone(), a.r, a.dmg, this); }
    else if (a.kind === 'snipe') this.fire(a);
    else if (a.kind === 'fuse') { this.hp = 0; this.die(); }
  }
  fire(a) {
    const g = this.game, P = this.foe, m = new THREE.Vector3(); (this.rig.parts.muzzle || this.rig.parts.head).getWorldPosition(m);
    const lead = P.vel.clone().setY(0).multiplyScalar(0.2), dir = P.pos.clone().setY(P.pos.y + 0.6).add(lead).sub(m).normalize();
    g.combat.enemyShoot(this, m, dir, { dmg: a.dmg, speed: a.speed, size: a.kind === 'snipe' ? 1.5 : 1.05 });
  }
  hitFoe(a) { this.didHit = true; return this.foe.damage(a.dmg, this.pos, { gold: !!a.gold, kind: this.atkId, knock: a.knock }, this); }
  strike(dt, d) {
    const g = this.game, a = this.atk, P = this.foe, dy = P.pos.y - this.pos.y;
    this.attackP = this.t < a.hit ? 0.34 + this.t / a.hit * 0.16 : 0.5 + Math.min(0.5, (this.t - a.hit) / Math.max(0.05, a.dur - a.hit) * 0.5);
    switch (a.kind) {
      case 'melee':
        this.vel.x *= 0.9; this.vel.z *= 0.9;
        if (!this.didHit && this.t >= a.hit) {
          this.didHit = true;
          const off = Math.abs(angleDiff(this.yaw, Math.atan2(P.pos.x - this.pos.x, P.pos.z - this.pos.z)));
          if (d < a.reach && off < a.arc && Math.abs(dy) < 1.15) this.hitFoe(a);
        }
        break;
      case 'lunge': this.vel.x *= 0.93; this.vel.z *= 0.93; if (!this.didHit && d < 0.75 + this.radius && Math.abs(dy) < 1.1) this.hitFoe(a); break;
      case 'dive': if (!this.didHit && d < 0.85 + this.radius && Math.abs(dy - 0.1) < 1.3) this.hitFoe(a); break;
      case 'charge': {
        const f = this.fwd(); this.face(P.pos, dt, 0.7); this.vel.x = f.x * a.speed; this.vel.z = f.z * a.speed; this.attackP = 0.7;
        if (Math.random() < 0.6) g.glow.burst(this.pos.clone().setY(this.pos.y + 0.1), new THREE.Color(0.6, 0.5, 0.35), 2, 2, 0.4, 0.2, -1);
        if (!this.didHit && d < this.radius + 0.75 && Math.abs(dy) < 1.3) this.hitFoe(a);
        for (const o of g.enemies) if (o !== this && !o.dead && !o.T.armor && !OPEN.has(o.state) && Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) < this.radius + o.radius + 0.2) o.damage(14, f, 10, { kind: 'thrown' }); // it does not care who stands in the way
        break;
      }
      case 'burst': this.slow(0.85); this.face(P.pos, dt, 5); if (this.shots < a.n && this.t >= this.shots * (a.dur / a.n)) { this.shots++; this.fire(a); } break;
      default: this.slow(0.85);
    }
    if (this.t >= a.dur && this.state === 'strike') {
      const n = a.next && this.T.attacks[a.next];
      if (n && d < n.max + 1 && !P.dead) { this.begin(a.next); return; }
      this.cd = this.T.cooldown * (0.8 + Math.random() * 0.4); this.setState('recover');
    }
  }
  // the player turned the blow aside at the right moment
  parried(final = !this.atk?.next) {
    if (this.dead) return;
    this.didHit = true; this.flash = 0.6; this.lightRun = 0;
    this.takePoise(final ? 72 : 30);
    if (this.state === 'broken') return;
    const f = this.fwd();
    if (final || !this.atk || this.atk.kind !== 'melee') { this.vel.x = -f.x * 5; this.vel.z = -f.z * 5; this.hurtFor = 0.75; this.cd = 0.5; this.setState('hurt'); }
  }
  // light: fists wear balance down but never take the last of it, that needs a real answer
  takePoise(n, light = false) {
    if (!this.poiseMax || this.state === 'broken' || this.dead) return false;
    this.poise = light ? Math.max(Math.min(this.poise, 6), this.poise - n) : this.poise - n; this.poiseT = 2.6;
    if (this.poise > 0) return false;
    this.breakBalance(); return true;
  }
  breakBalance(sec = this.T.duel ? 3.4 : 3) {
    if (this.trait?.broke?.(this)) return;
    const g = this.game; this.poise = 0; this.brokenFor = sec; this.atk = null; this.aim = 0; this.mending = null; if (this.T.guard) this.guardBroken = sec;
    this.setState('broken'); g.audio.play('stagger', this.pos); g.sparks.burst(this.chestPos(), UP, new THREE.Color(2.2, 1.7, 0.6), 24, 7);
    g.fight?.onBroken(this);
  }

  move(dt) {
    const g = this.game, T = this.T, col = g.level.col;
    // separation from other enemies
    if (this.state !== 'launched') for (const o of g.enemies) {
      if (o === this || o.dead || o.state === 'launched' || Math.abs(o.pos.y - this.pos.y) > 1.5) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, dd = Math.hypot(dx, dz), m = this.radius + o.radius;
      if (dd < m && dd > 0.001) { const k = (m - dd) / dd * 0.5; this.pos.x += dx * k; this.pos.z += dz * k; }
    }
    const prevY = this.pos.y, flying = T.fly && !this.dead && !OPEN.has(this.state);
    // ledge avoidance: don't walk off roofs / into the canal by themselves (knockback still can)
    if (!flying && this.state !== 'hurt' && this.state !== 'launched' && this.vel.y === 0 && (this.vel.x || this.vel.z)) {
      const ax = this.pos.x + Math.sign(this.vel.x) * Math.min(0.6, Math.abs(this.vel.x) * 0.25 + this.radius), az = this.pos.z + Math.sign(this.vel.z) * Math.min(0.6, Math.abs(this.vel.z) * 0.25 + this.radius);
      const ga = col.groundAt(ax, az, this.pos.y + 0.5, 0.05);
      if (!(ga > this.pos.y - 0.8)) { this.vel.x = 0; this.vel.z = 0; }
    }
    const sp = Math.hypot(this.vel.x, this.vel.z);
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const wall = col.resolve(this.pos, this.radius, T.height);
    if (wall && !this.dead) this.hitWall(sp);
    if (!this.alive) return;
    const gr = col.groundAt(this.pos.x, this.pos.z, Math.max(prevY, this.pos.y), this.radius * 0.5);
    if (flying) {
      const low = this.state === 'strike' && this.atk?.kind === 'dive' && this.t < 0.45, want = low ? this.diveY : (isFinite(gr) ? gr : this.home.y) + T.fly * (this.state === 'recover' ? 0.55 : 1);
      this.pos.y += (want - this.pos.y) * Math.min(1, dt * (low ? 9 : 3)); this.vel.y = 0;
    } else {
      this.vel.y -= 22 * dt; this.pos.y += this.vel.y * dt;
      if (this.pos.y <= gr) { this.pos.y = gr; this.vel.y = 0; }
    }
    if (this.pos.y < col.killY && !this.dead) { this.hp = 0; this.die(); this.explode(); }
  }
  // walls are part of the fight: a robot knocked or lured into one pays for it
  hitWall(sp) {
    const g = this.game, charging = this.state === 'strike' && this.atk?.kind === 'charge';
    if (charging && this.t > 0.15) {
      g.audio.play('slam', this.pos); g.camera.addShake(0.4); g.sparks.burst(this.chestPos(), UP, new THREE.Color(2, 1.4, 0.6), 30, 8); this.vel.set(0, 0, 0);
      g.addScore(100, 'Duvara tosladı!', this.chestPos(), '#ffe08a'); g.fight?.move('wall'); this.hp = Math.max(1, this.hp - 15); this.showBar(); this.breakBalance(3.6); return;
    }
    if (sp < 6.5 || !['hurt', 'launched', 'airborne', 'broken'].includes(this.state) || this.wallT > g.time) return;
    this.wallT = g.time + 1; const dir = new THREE.Vector3(this.vel.x, 0, this.vel.z).normalize(); this.vel.x *= -0.3; this.vel.z *= -0.3;
    if (this.T.bomb || this.doomed) { this.hp = 0; this.die(); return; }
    g.audio.play('hitHeavy', this.pos); g.sparks.burst(this.chestPos(), dir.negate(), new THREE.Color(2, 1.4, 0.6), 18, 7); g.addScore(40, 'Duvar!', this.chestPos(), '#ffe08a'); g.fight?.move('wall');
    this.damage(18, null, 0, { kind: 'wall' });
  }

  // ---------------------------------------------------------------- visuals only
  present(dt) {
    const g = this.game, T = this.T, a = this.atk, st = this.state;
    this.sync();
    const mark = st === 'alert' ? '!' : st === 'search' ? '?' : st === 'broken' ? '✦' : null;
    this.alert.visible = !!mark && !this.dead;
    if (mark && this._mark !== mark) { this._mark = mark; this.alert.material.map = mark === '?' ? markTexture('?', '#ffd24a', '#ff9a00') : mark === '✦' ? markTexture('✦', '#ffe9a0', '#ffb400') : markTexture('!'); }
    if (mark === '✦') this.alert.scale.setScalar(0.5 + Math.sin(g.time * 12) * 0.08); else this.alert.scale.setScalar(0.5);
    if (this.bar.visible) this.fillBar();
    this.aimLine(this.aim || 0); if (this.trait) drawElite(this, dt);
    if (this.frozen) this.mats.body.emissive.setRGB(0.05, 0.22 + this.flash * 0.5, 0.4 + this.flash * 0.5);
    else this.mats.body.emissive.setRGB(this.flash * 0.2, this.flash * 0.1, this.flash * 0.06);
    const pulse = 0.6 + Math.sin(g.time * 4 + this.seed) * 0.4;
    if (!this.glowC) this.glowC = new THREE.Color(T.model.glowColor || '#8cff3a');
    this.mats.glow.color.copy(this.glowC).multiplyScalar(3 * pulse);
    const eye = this.mats.eye.color.copy(this.mats.eyeCol);
    if (st === 'windup') eye.multiplyScalar(6 + Math.sin(g.time * 40) * 2); else eye.multiplyScalar(this.dead || st === 'broken' ? 0.2 : 3.2);
    if (this.charge) { const f = st === 'windup' ? 30 : 6 + 6 * Math.max(0, 1 - Math.hypot(this.foe.pos.x - this.pos.x, this.foe.pos.z - this.pos.z) / 12); this.charge.material.emissiveIntensity = Math.sin(g.time * f) > 0 ? 3.2 : 0.3; if (st === 'windup') this.charge.scale.setScalar(1 + this.t * 0.9); }
    if (this.lantern) { this.lantern.rotation.y += dt * (this.mending ? 9 : 1.5); this.lantern.scale.setScalar(this.mending ? 1.5 : 1); }
    if (this.scarf) this.scarf.rotation.x = 0.5 + Math.min(1, Math.hypot(this.vel.x, this.vel.z) * 0.14) + Math.sin(g.time * 7) * 0.1;
    if (this.frozen) return;
    const hs = Math.hypot(this.vel.x, this.vel.z), f = this.fwd(), lat = hs > 0.4 ? (this.vel.x * f.z - this.vel.z * f.x) / hs : 0, air = !T.fly && (st === 'airborne' || st === 'launched' || (this.ctlT > 0 && this.vel.y !== 0));
    const S = {
      speed: OPEN.has(st) ? 0 : hs * (this.type === 'cakal' ? 0.8 : 1.2), onGround: !air, vy: this.vel.y, attack: this.attackP, attackType: a?.pose || 'jab', attackSide: a?.side ?? 1,
      gait: this.type === 'cakal' ? 'prowl' : this.type === 'hantal' ? 'heavy' : null, strafe: lat, guard: !!T.duel && st !== 'patrol',
      hurt: st === 'hurt' || this.ctlT > 0, dead: this.dead, stunned: st === 'broken', down: st === 'down' && this.t < 0.45, getUp: st === 'down' ? Math.max(0, (this.t - 0.45) / 0.25) : 0,
      dodge: st === 'hop' ? 'b' : null, dodgeP: st === 'hop' ? Math.min(1, this.t / 0.34) : 0, block: this.turnT > g.time || (!!this.rig.hasShield && (this.guarding() || st === 'strike')), blockHit: this.turnT > g.time + 0.12,
      tilt: this.ctlT > 0 ? Math.sin(g.time * 22) * 0.16 : Math.sin(g.time * 3 + this.seed) * (T.duel ? 0.03 : 0.12),
    };
    if (this.glb) {
      if (S.attack > 0) S.hitAt = 0.5;
      if (S.attackType === 'charge') { if (st === 'strike') { S.attack = 0; S.gait = 'charge'; } else S.attackType = 'bash'; } else if (S.attackType === 'stun') S.attackType = 'detonate';
      const X = this.rig.extra, core = this.T.bomb && this.rig.parts.core; if (core) core.scale.setScalar(st === 'windup' ? 1 + this.t * 0.9 + Math.sin(g.time * 30) * 0.2 : 1 + Math.sin(g.time * 7) * 0.12);
      if (X?.lamp) X.lamp.scale.setScalar(this.mending ? 1.5 + Math.sin(g.time * 14) * 0.2 : 1);
    }
    this.anim.update(dt, S); this.poses.update(dt, S);
    if (!this.glb && !this.rig.drone) { const lie = st === 'down' ? Math.min(1, this.t * 8) * (1 - S.getUp) : st === 'launched' ? 1 : 0; this._lie = (this._lie || 0) + (lie - (this._lie || 0)) * Math.min(1, dt * 14); if (this._lie > 0.01 && !this.dead) { this.rig.parts.body.rotation.x = -1.35 * this._lie; this.rig.parts.body.position.y = 0.16 * this._lie; } }
    if (this.shield) {
      // shield held up in front; drooping when the guard is broken
      const up = this.guarding() || st === 'strike' ? 1 : 0;
      this._sh = (this._sh ?? 1) + (up - (this._sh ?? 1)) * Math.min(1, dt * 6);
      const A = this.rig.parts.armL, k = this._sh, bash = st === 'strike' ? 0.12 : 0;
      A.sh.rotation.x = -0.9 * k + (1 - k) * A.sh.rotation.x; A.sh.rotation.z = -0.5 * k + (1 - k) * A.sh.rotation.z; A.elbow.rotation.x = -1.1 * k + (1 - k) * A.elbow.rotation.x;
      // up: plate square in front of the chest; down: hangs low at the side
      this.shield.position.set(0.12 - 0.22 * (1 - k), -0.08 - 0.3 * (1 - k), 0.3 + bash - 0.12 * (1 - k));
      this.shield.rotation.set(0.5 * (1 - k), 0.25 * (1 - k), 0.35 * (1 - k));
    }
    // jitter (glitchy infected motion)
    if (!this.dead && !T.duel && Math.random() < 0.02) this.rig.parts.head.rotation.z += (Math.random() - 0.5) * 0.6;
  }
  showBar() { if (!this.dead) this.bar.visible = true; }
  fillBar() {
    const k = Math.max(0.001, this.hp / this.maxHp), q = Math.max(0.001, this.poiseMax ? this.poise / this.poiseMax : 0);
    this.barFill.scale.x = k; this.barFill.position.x = -0.39 * (1 - k); this.poiseFill.scale.x = q; this.poiseFill.position.x = -0.39 * (1 - q);
  }
  // a sniper's beam narrows on its target while it charges
  aimLine(k) {
    if (!(k > 0) || this.dead) { if (this.line) this.line.visible = false; return; }
    if (!this.line) {
      this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]), new THREE.LineBasicMaterial({ color: new THREE.Color(2.5, 0.25, 0.35), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.line.frustumCulled = false; this.game.scene.add(this.line);
    }
    const L = this.line, m = new THREE.Vector3(), P = this.foe; L.visible = true; (this.rig.parts.muzzle || this.rig.parts.head).getWorldPosition(m);
    const a = L.geometry.attributes.position; a.setXYZ(0, m.x, m.y, m.z); a.setXYZ(1, P.pos.x, P.pos.y + 0.6, P.pos.z); a.needsUpdate = true;
    L.material.opacity = 0.15 + k * 0.6 + (k > 0.7 ? Math.sin(this.game.time * 60) * 0.25 : 0);
  }

  // bombs take over the body for a while: frozen solid, stunned, dragged or thrown. Physics only, no AI.
  control(sec, frozen) {
    if (this.dead) return;
    this.ctlT = Math.max(this.ctlT || 0, sec); this.frozen = this.frozen || !!frozen; this.hitTaken = true; this.atk = null; this.aim = 0; this.attackP = 0; this.mending = null;
    if (this.state !== 'hurt' && this.state !== 'broken') this.setState('hurt'); this.didHit = false;
  }
  controlled(dt) {
    const g = this.game, col = g.level.col, T = this.T, prevY = this.pos.y, air = this.vel.y !== 0;
    this.ctlT -= dt; const k = Math.exp(-(this.frozen ? 6 : air ? 0.6 : 4) * dt), sp = Math.hypot(this.vel.x, this.vel.z); this.vel.x *= k; this.vel.z *= k;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; if (col.resolve(this.pos, this.radius, T.height) && !this.frozen) { this.hitWall(sp); if (!this.alive || this.dead) return; }
    this.vel.y -= 22 * dt; this.pos.y += this.vel.y * dt;
    const gr = col.groundAt(this.pos.x, this.pos.z, Math.max(prevY, this.pos.y), this.radius * 0.5); if (this.pos.y <= gr) { this.pos.y = gr; this.vel.y = 0; }
    if (this.pos.y < col.killY) { this.hp = 0; this.die(); this.explode(); return; }
    if (!this.frozen && air) this.yaw += dt * 9;
    if (this.ctlT <= 0) { this.ctlT = 0; this.frozen = false; if (this.state !== 'broken') this.setState('hurt'); }
  }
  // sent flying: bowls over others, pops on walls. doomed = does not get up again
  launch(dir, speed = 13, doomed = false) {
    if (this.dead) return;
    this.ctlT = 0; this.frozen = false; this.atk = null; this.aim = 0; this.doomed = doomed; this.bowled = null; this.hitTaken = true;
    this.vel.set(dir.x * speed, 4.2, dir.z * speed); this.yaw = Math.atan2(-dir.x, -dir.z); this.setState('launched');
  }
  say(text, color = '#ffb86b', gap = 1.2) { const g = this.game; if (this._sayT > g.time) return; this._sayT = g.time + gap; const s = g.toScreen(this.chestPos()); if (s) g.ui.popup(text, s.x, s.y - 30, color); }

  // returns undefined (hit), 'blocked' or 'evaded'. info holds plain values only: { kind, breaker, orb, dot, pk (balance x) }
  damage(n, dir, knock = 3, info = {}) {
    if (this.dead) return;
    const no = this.game.arenaMode?.active && this.game.arenaMode.trial?.no; if (no && no(info.kind, this.game, info)) { this.say('İŞLEMEZ', '#9ad8ff'); this.game.audio.play('block', this.pos); this.hitTaken = true; return 'blocked'; }
    const g = this.game, T = this.T, kind = info.kind, light = LIGHT.has(kind), open = OPEN.has(this.state), orb = !!info.orb;
    if (this.frozen) { n *= 1.5; knock = 0; }
    // a walking bomb is a ball: punch it at the others
    if (T.bomb && dir && (light || ['dash', 'heavy', 'uppercut', 'spin', 'gale'].includes(kind))) { g.addScore(60, 'Geri al!', this.chestPos(), '#ffb06a'); this.flash = 1; this.launch(dir, light ? 11 : 15); return; }
    if (this.state === 'hop' && this.t < 0.28 && (light || orb)) { this.say('KAÇTI', '#9ad8ff'); return 'evaded'; }
    if (light) { this.lightRun++; this.lightT = 1.7; } else if (POISE[kind] > 14) this.lightRun = 0;
    const answer = light && !open && !this.frozen && !this.ctlT && T.patience && this.lightRun > (g.time < (g.fight?.readT || 0) ? 1 : T.patience); // once one has read your fists, they all have
    // shields and blades turn frontal hits aside
    const turn = T.duel && !open && !this.frozen && !this.ctlT && this.state !== 'strike' && this.state !== 'hurt' && this.state !== 'patrol' && (light || orb);
    if (!this.frozen && !this.ctlT && this.frontal(dir) && (this.guarding() || turn)) {
      if (info.breaker && this.guarding()) {
        this.breakBalance(3.2); g.audio.play('shieldBreak', this.pos); this.say('KALKAN KIRILDI!', '#ffd27a', 0); g.ach?.unlock('kalkan'); n *= 0.5;
      } else {
        // blocked: sparks off the plate, a little push, no damage
        this.flash = 0.3; this.turnT = g.time + 0.28; g.audio.play('block', this.pos); this.hitTaken = true;
        const k = (knock * 0.5) / T.mass; this.vel.x += dir.x * k; this.vel.z += dir.z * k;
        g.sparks.burst(this.chestPos().addScaledVector(dir, -0.4), dir.clone().negate().setY(0.5), new THREE.Color(2.2, 1.5, 0.5), 12, 6);
        this.say('BLOK'); g.fight?.teach(this.type, this); this.takePoise((POISE[kind] || (orb ? 9 : 0)) * 0.3, true);
        if (answer && !BUSY.has(this.state) && T.attacks[T.react]) this.begin(T.react); // mashed once too often
        return 'blocked';
      }
    } else if (answer && !BUSY.has(this.state)) {
      if (g.fight) g.fight.readT = g.time + 7;
      if (T.react === 'hop') { this.lightRun = 0; this.hop(1); this.say('KAÇTI', '#9ad8ff'); g.fight?.teach('mash', this); return 'evaded'; }
      if (T.attacks[T.react]) { this.begin(T.react); this.lightRun = 0; g.fight?.teach('mash', this); }
    }
    // jabs only chip an upright robot; once its balance is gone everything hurts
    const weak = orb && this.atk?.weak && this.state === 'windup'; // shooting into a charging eye
    n *= open ? 1.5 : light ? 0.45 : 1;
    if (this.trait?.take) n = this.trait.take(this, n);
    this.hp -= n; this.flash = 1; this.hitTaken = true; this.healStop = 1.6; this.showBar();
    const k = knock / T.mass;
    if (dir) { this.vel.x += dir.x * k; this.vel.z += dir.z * k; }
    if (this.hp <= 0) { this.die(); return; }
    this.trait?.hit?.(this, kind);
    if (info.dot) return; // burning does not interrupt
    if (kind === 'finisher') { this.rise(); this.hurtFor = 0.9; this.setState('hurt'); return; } // a big one survives the first
    if (weak) { this.say('GÖZÜNDEN!', '#9ad8ff', 0); g.addScore(80, 'Keskin atış', this.chestPos(), '#9ad8ff'); this.breakBalance(); return; }
    if (this.takePoise((orb ? 9 : POISE[kind] || 0) * (info.pk || 1), light && !(info.pk > 1)) || this.state === 'broken') { if (kind === 'uppercut' && T.mass < 2) this.vel.y = 6.5; return; }
    if (this.state === 'launched') return;
    if (this.state === 'airborne') { this.vel.y = 3.6; return; } // keep it up there
    if (kind === 'uppercut' && T.mass < 2 && !T.fly) { this.vel.y = 7.6; this.atk = null; this.aim = 0; this.setState('airborne'); return; }
    if (this.state === 'dormant') { this.setState('alert'); this.shout(); return; }
    // light hits never stop a blow that is already coming; armour ignores them altogether
    if (light || orb || kind === undefined ? !BUSY.has(this.state) && !T.armor : !(T.armor && BUSY.has(this.state))) { this.atk = null; this.aim = 0; this.hurtFor = light || orb ? 0.22 : 0.45; this.setState('hurt'); }
  }
  die() {
    if (this.dead) return;
    this.dead = true; this.deadT = 0; this.bar.visible = false; this.alert.visible = false; this.aim = 0; this.mending = null; if (this.line) this.line.visible = false;
    this.trait?.die?.(this); this.game.onEnemyKilled(this);
  }
  explode() {
    this.alive = false;
    const g = this.game, c = this.chestPos();
    if (this.T.bomb) g.combat.blast(this.pos.clone(), this.T.attacks.fuse.r, this.T.attacks.fuse.dmg, this);
    else {
      g.sparks.burst(c, UP, new THREE.Color(1.8, 1.1, 0.4), 40, 10, 1.4);
      g.glow.burst(c, this.glowC || new THREE.Color(0.6, 1.6, 0.3), 30, 4, 0.9, 0.2, -2);
      g.glow.burst(c, new THREE.Color(1.6, 0.6, 0.2), 20, 6, 0.5, 0.25, -6);
      g.audio.play('explode', this.pos); g.camera.addShake(0.25);
    }
    this.dispose();
  }
  dispose() { if (this.line) { this.game.scene.remove(this.line); this.line.geometry.dispose(); this.line.material.dispose(); this.line = null; } this.game.scene.remove(this.root); this.game.scene.remove(this.shadow); if (!this._freed) { this._freed = true; disposeTree(this.root); disposeTree(this.shadow); } }
}
