// AVCI: the thing in the power station. It cannot be fought while the power is out, only avoided.
// Two brains, after Alien: Isolation: the "director" knows where the players are and only ever nudges the hunter
// towards the right part of the hall, or away from it once the pressure has lasted long enough (menace);
// the hunter itself has to see or hear somebody before it does anything about them.
import * as THREE from 'three';
import { disposeTree } from '../core/dispose.js';
import { createRig } from '../entities/glbRig.js';
import { robotMaterials } from '../entities/robotModel.js';
import { dampAngle, angleDiff } from '../core/math.js';
import { ENEMY_TYPES } from '../entities/enemy.js';

// also used when the lights are back on and it becomes an ordinary (big) opponent
const A = (o) => ({ kind: 'melee', w: 1, hit: 0.1, dur: 0.35, arc: 1.1, reach: 1.7, knock: 6, rec: 0.6, turn: 9, pose: 'hook', side: 1, ...o });
ENEMY_TYPES.avci ||= {
  name: 'Avcı', hp: 300, poise: 150, walk: 1.9, run: 4.4, sight: 40, cooldown: 1.1, scale: 1.5, points: 900, radius: 0.55, height: 2.3, mass: 3, duel: true, turn: 7, patience: 2, react: 'swat',
  attacks: {
    claw: A({ gold: true, max: 2.8, w: 3, reach: 2.7, arc: 1.3, wind: 0.55, dmg: 14, step: 5, next: 'claw2' }),
    claw2: A({ gold: true, w: 0, max: 4, side: -1, reach: 2.7, arc: 1.3, wind: 0.34, dmg: 14, step: 5, next: 'slam' }),
    slam: A({ kind: 'wave', pose: 'slam', w: 0, max: 4.5, wind: 0.7, hit: 0.02, dmg: 22, r: 3.3, turn: 3, rec: 1.1 }),
    leap: A({ kind: 'lunge', pose: 'lunge', min: 4, max: 9, w: 2, wind: 0.8, dur: 0.5, speed: 16, dmg: 22, knock: 10, rec: 1 }),
    swat: A({ gold: true, pose: 'hook', w: 0, max: 3, reach: 2.6, arc: 1.6, wind: 0.36, dmg: 14, knock: 10 }),
  },
  model: { chestW: 0.36, chestH: 0.46, chestD: 0.26, headR: 0.15, eyes: 1, eyeR: 0.085, legLen: 0.37, armLen: 0.37, foreR: 0.055, armR: 0.04, hunch: 0.42, claws: true, spikes: true, shoulderPads: true, rust: 0.55, eyeColor: '#ff2a1a', glowColor: '#ff5a2a', virus: true, ears: false, antenna: false, backpack: false, seed: 77, base: [0.2, 0.21, 0.24] },
};

export const SPEED = { patrol: 1.9, look: 2.7, chase: 5.35 };
const SIGHT = 15, FOV = 0.95, EYE = 2.0;

export class Hunter {
  constructor(g, grid, pos) {
    this.g = g; this.grid = grid; this.home = pos.clone(); this.pos = pos.clone(); this.yaw = 0; this.T = ENEMY_TYPES.avci; this.radius = 0.55;
    this.mats = robotMaterials({ damage: 0.6, ...this.T.model });
    ({ rig: this.rig, anim: this.anim } = createRig('avci', { haloScale: 3.4, ...this.T.model, mats: this.mats, scale: this.T.scale }));
    this.root = this.rig.root; g.scene.add(this.root);
    // what it is looking at: a faint red cone, so the player can read it from across the hall
    const geo = new THREE.ConeGeometry(Math.tan(0.34) * 9, 9, 28, 1, true); geo.translate(0, -4.5, 0); geo.rotateX(-Math.PI / 2);
    this.cone = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(1, 0.16, 0.08) }, uA: { value: 0.3 } },
      vertexShader: 'varying float vH; varying float vF; void main(){ vH = clamp(position.z / 9.0, 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vH; varying float vF; void main(){ float vh_ = clamp(vH, 0.0, 1.0); float vf_ = clamp(vF, 0.0, 1.0); float a = pow(max(0.0, 1.0 - vh_), 1.5) * (0.25 + 0.75 * vf_) * uA; gl_FragColor = vec4(uC * a, a); }',
    }));
    this.cone.position.y = EYE; this.root.add(this.cone);
    this.em = g.pool.add(pos.clone().setY(2), '#ff3a22', 24, 11, { priority: 2, noFog: true });
    this.reset();
  }
  reset(pos = this.home) { this.pos.copy(pos); this.state = 'patrol'; this.t = 0; this.path = null; this.meter = 0; this.menace = 0; this.calm = 0; this.boost = 0; this.goal = null; this.speedNow = 0; this.stepT = 0; this.attackP = 0; this.quiet = 0; this.sync(); }
  set(s) { this.state = s; this.t = 0; this.path = null; this.goal = null; }
  eye() { return new THREE.Vector3(this.pos.x, this.pos.y + EYE, this.pos.z); }

  // 0..1 a second-rate at which this player fills the alarm meter
  sight(p) {
    if (p.dead || p.hidden) return 0;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, d = Math.hypot(dx, dz); if (d > SIGHT) return 0;
    const a = Math.abs(angleDiff(this.yaw, Math.atan2(dx, dz))); if (a > FOV && d > 2.2) return 0;
    const o = this.eye(), to = new THREE.Vector3(p.pos.x, p.pos.y + 0.85, p.pos.z).sub(o), l = to.length(); to.normalize();
    if (this.g.level.col.raycast(o, to, l, 'solid') < l - 0.35) return 0;
    return d < 3 ? 6 : (1.9 - d * 0.09) * (a > 0.5 ? 0.5 : 1);
  }
  // a sound at a place; louder carries further
  hear(pos, r) {
    const d = Math.hypot(pos.x - this.pos.x, pos.z - this.pos.z); if (d > r || this.state === 'chase' || this.state === 'strike' || this.state === 'gloat') return;
    if (this.state === 'investigate' && this.goal && Math.hypot(this.goal.x - pos.x, this.goal.z - pos.z) < 3) { this.t = Math.min(this.t, 1); return; }
    this.set('investigate'); this.goal = { x: pos.x, z: pos.z }; this.g.audio.play('avciHear', this.pos);
  }
  wander(near, far) { // a free cell between near and far metres from a point
    const { x, z, a = 6, b = 14 } = near; let best = null;
    for (let k = 0; k < 40; k++) { const i = Math.floor(Math.random() * this.grid.w), j = Math.floor(Math.random() * this.grid.h); if (!this.grid.free(i, j)) continue; const q = this.grid.at(i, j), d = Math.hypot(q.x - x, q.z - z); if (d >= a && d <= b) return q; if (!best || (far ? d > best.d : d < best.d)) best = { ...q, d }; }
    return best;
  }
  go(speed, dt) { // follow the path to this.goal; true when there
    if (!this.goal) return true;
    if (!this.path || (this.rePath -= dt) <= 0) { this.path = this.grid.path(this.pos, this.goal) || []; this.rePath = this.state === 'chase' ? 0.35 : 2; }
    while (this.path.length && Math.hypot(this.path[0].x - this.pos.x, this.path[0].z - this.pos.z) < 0.35) this.path.shift();
    const w = this.path[0]; if (!w) { this.speedNow = 0; return true; }
    const dx = w.x - this.pos.x, dz = w.z - this.pos.z, d = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), turn = Math.abs(angleDiff(this.yaw, yaw));
    this.yaw = dampAngle(this.yaw, yaw, this.state === 'chase' ? 9 : 5, dt);
    this.speedNow += (speed * (turn > 1.2 ? 0.35 : 1) - this.speedNow) * Math.min(1, dt * 5);
    const st = Math.min(d, this.speedNow * dt); this.pos.x += (dx / d) * st; this.pos.z += (dz / d) * st; return false;
  }

  update(dt, players) {
    const g = this.g; this.t += dt; this.attackP = 0;
    // --- senses
    let seen = null, rate = 0; for (const p of players) { const r = this.sight(p); if (r > rate) { rate = r; seen = p; } }
    this.seen = seen; if (seen) this.last = { x: seen.pos.x, z: seen.pos.z, t: g.time, p: seen };
    this.meter = Math.max(0, Math.min(1, this.meter + (rate > 0 ? rate : -0.35) * dt));
    for (const p of players) { // footsteps
      if (p.dead || p.hidden) continue; const v = Math.hypot(p.vel.x, p.vel.z), r = !p.onGround ? 0 : p.sprinting ? 11 : v > 3.6 ? 5 : 0;
      p.noise = r; if (r && Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) < r) { this.quiet += dt; if (this.quiet > 0.5) { this.quiet = 0; this.hear(p.pos, r); } }
    }
    // --- director
    let near = null, nd = 1e9; for (const p of players) { const d = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z); if (!p.dead && d < nd) { nd = d; near = p; } }
    this.dist = nd; this.menace = Math.max(0, this.menace + (nd < 12 ? 0.045 : -0.05) * dt + (this.state === 'chase' ? 0.05 * dt : 0));
    // --- behaviour
    // something moved over there: it stops and stares until it is sure, or until the shape is gone
    const stare = seen && this.meter > 0.06 && this.meter < 1 && ['patrol', 'look', 'investigate', 'search'].includes(this.state);
    if (stare) { this.t -= dt; this.speedNow *= Math.exp(-6 * dt); this.yaw = dampAngle(this.yaw, Math.atan2(seen.pos.x - this.pos.x, seen.pos.z - this.pos.z), 5, dt); }
    else switch (this.state) {
      case 'patrol':
        if (!this.goal) { const away = this.menace > 0.8; if (away) this.calm = 14; this.goal = near ? this.wander({ x: near.pos.x, z: near.pos.z, a: this.calm > 0 ? 24 : 5, b: this.calm > 0 ? 60 : 15 }, this.calm > 0) : this.wander({ x: this.pos.x, z: this.pos.z }); if (away) this.menace = 0.3; }
        this.calm = Math.max(0, this.calm - dt);
        if (this.go(SPEED.patrol, dt) || this.t > 16) this.set('look');
        break;
      case 'look': this.speedNow *= 0.8; this.yaw += Math.sin(this.t * 2.1) * dt * 1.5; if (this.t > 2.2) this.set('patrol'); break;
      case 'investigate': if (this.go(SPEED.look, dt)) { this.last = { ...this.goal, t: -99 }; this.set('search'); this.left = 2; } break;
      case 'chase': {
        if (seen) this.goal = { x: seen.pos.x, z: seen.pos.z }; else if (!this.goal) this.goal = { ...this.last };
        const end = this.go(SPEED.chase + this.boost, dt), p = this.last?.p;
        if (p?.hidden && p.seenHiding) { if (Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) < 2.4) { p.seenHiding = false; this.drag?.(p); this.victim = p; this.set('strike'); } else this.goal = { x: p.pos.x, z: p.pos.z }; }
        else if (seen && Math.hypot(seen.pos.x - this.pos.x, seen.pos.z - this.pos.z) < 1.55) { this.victim = seen; this.set('strike'); g.audio.play('whooshBig', this.pos); }
        else if (!seen && (end || g.time - this.last.t > 2.6)) { this.set('search'); this.left = 4; }
        break;
      }
      case 'strike': {
        this.speedNow *= 0.8; this.attackP = Math.min(1, this.t / 0.55); const p = this.victim, dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
        this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 10, dt);
        if (this.t > 0.26 && !this.hit) { this.hit = true; if (Math.hypot(dx, dz) < 2.3) this.onCatch?.(p); }
        if (this.t > 0.55) { const got = this.caught; this.hit = this.caught = false; this.meter = 0; this.set(got ? 'gloat' : 'chase'); if (!got) this.goal = { x: p.pos.x, z: p.pos.z }; }
        break;
      }
      case 'gloat': this.speedNow *= 0.8; this.meter = 0; if (this.t > 2.6) { this.set('search'); this.left = 2; } break; // lets go for a moment: run
      case 'search': {
        const r = 3 + this.left * 1.6; // the circle it looks in gets smaller
        if (!this.goal) this.goal = this.wander({ x: this.last?.x ?? this.pos.x, z: this.last?.z ?? this.pos.z, a: 1.5, b: r });
        if (this.go(SPEED.look, dt) || this.t > 6) { this.left--; this.goal = null; this.path = null; this.t = 0; if (this.left <= 0) this.set('look'); }
        break;
      }
    }
    if (this.meter >= 1 && !['chase', 'strike', 'gloat'].includes(this.state)) { this.set('chase'); g.audio.play('screech', this.pos); this.onSpot?.(); }
    // --- tells: heavy steps, the eye
    if (this.speedNow > 0.6) { this.stepT -= dt * (0.9 + this.speedNow * 0.28); if (this.stepT <= 0) { this.stepT = 0.85; g.audio.play('stomp', this.pos); const k = Math.max(0, 1 - nd / 9); if (k > 0) g.camera.addShake(0.2 * k); } }
    this.idle(dt);
  }
  // looks only; also runs in cutscenes
  idle(dt) {
    const g = this.g, hot = this.state === 'chase' || this.state === 'strike', k = hot ? 1 : this.state === 'investigate' || this.state === 'search' ? 0.55 : 0.3;
    this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(hot ? 6 + Math.sin(g.time * 30) * 1.5 : 3.6); this.mats.glow.color.setRGB(2.4, 0.7 + 0.4 * Math.sin(g.time * 3), 0.3);
    this.cone.material.uniforms.uA.value += ((0.2 + k * 0.45) - this.cone.material.uniforms.uA.value) * Math.min(1, dt * 6);
    this.cone.material.uniforms.uC.value.setRGB(1, hot ? 0.08 : 0.3 * (1 - this.meter), 0.06);
    this.anim.update(dt, { speed: this.speedNow * 0.9, onGround: true, gait: hot ? 'prowl' : 'heavy', attack: this.attackP * 0.999, attackType: 'slam', attackSide: 1, search: this.state === 'look' || this.state === 'search', tilt: Math.sin(g.time * 1.3) * 0.1 });
    this.sync();
  }
  sync() {
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; if (this.em) this.em.pos.set(this.pos.x + Math.sin(this.yaw) * 1.6, 2.1, this.pos.z + Math.cos(this.yaw) * 1.6);
  }
  dispose() { this.g.scene.remove(this.root); this.g.pool.remove(this.em); disposeTree(this.root); }
}
