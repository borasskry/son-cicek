// Another player's PAS-7: drawn from the animation inputs and numbers that arrive over the link.
// Enemies on the host can chase and hit it like the real player (pos, vel, dead, damage()).
import * as THREE from 'three';
import { createRig } from '../entities/glbRig.js';
import { robotMaterials } from '../entities/robotModel.js';
import { PLAYER_LOOK } from '../entities/player.js';
import { FightPoses } from '../entities/fightPoses.js';
import { disposeTree } from '../core/dispose.js';
import { blobShadowTexture } from '../gfx/textures.js';
import { WEAPONS, arm, disarm } from '../game/weapons.js';
import { Timeline, mix, mixAngle, mixPose } from './interp.js';

// slot 0 is whoever opened the room
export const SLOTS = [
  { css: '#5fd6ff', eye: '#4fd8ff', base: [0.56, 0.57, 0.58], tint: '#ffffff' },
  { css: '#ffb14a', eye: '#ffa63a', base: [0.66, 0.5, 0.33], tint: '#ffd9a0' },
  { css: '#8dff7a', eye: '#7dff6a', base: [0.42, 0.58, 0.42], tint: '#b4e8a8' },
  { css: '#ff7fd0', eye: '#ff6ac8', base: [0.62, 0.44, 0.58], tint: '#f0b0dc' },
];
export const F = { dead: 1, shield: 2, volt: 4, wind: 8, away: 16, hide: 64, run: 128 };
export const ARMS = Object.keys(WEAPONS);
const n0 = (v) => (Number.isFinite(v) ? v : 0);

export class RemotePlayer {
  constructor(net, id, slot, name) {
    this.net = net; this.g = net.g; this.id = id; this.slot = slot; this.name = name; this.remote = true;
    this.pos = new THREE.Vector3(0, -100, 0); this.vel = new THREE.Vector3(); this.yaw = 0; this.radius = 0.32; this.height = 1.2;
    this.hp = 100; this.maxHp = 100; this.dead = false; this.away = false; this.flags = 0; this.ready = false; this.invuln = 0; this.shield = 0;
    this.line = new Timeline(net.link.hz);
    const S = SLOTS[slot] || SLOTS[1];
    this.mats = robotMaterials({ ...PLAYER_LOOK, base: S.base, eyeColor: S.eye, glowColor: S.eye });
    ({ rig: this.rig, anim: this.anim } = createRig('pas7', { mats: this.mats, tint: S.tint, scale: 1, haloScale: PLAYER_LOOK.haloScale }));
    this.poses = new FightPoses(this.rig); this.root = this.rig.root; this.root.visible = false; this.g.scene.add(this.root);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 })); this.shadow.rotation.x = -Math.PI / 2; this.shadow.visible = false; this.g.scene.add(this.shadow);
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.25, 0.8), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })); this.bubble.position.y = 0.6; this.bubble.visible = false; this.root.add(this.bubble);
    this.css = S.css; this.tag = document.createElement('div'); this.tag.className = 'net-tag'; this.tag.style.setProperty('--c', S.css);
    const b = document.createElement('b'); b.textContent = name; this.tag.append(b, document.createElement('i'), document.createElement('span')); net.tags.append(this.tag);
  }
  forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  chestPos() { return this.pos.clone().setY(this.pos.y + 0.7); }
  // state = [x, y, z, yaw, vx, vy, vz, hp, maxHp, flags, pose]
  push(t, s, now) { if (Array.isArray(s) && s.length >= 11 && s.slice(0, 10).every(Number.isFinite)) { this.line.push(t, s, now); this.raw = s; this.land = Math.max(this.land || 0, n0(s[10]?.land)); } }
  // the robot this stands for decides for itself whether it was hit
  damage(n, from, info, src) { if (this.dead) return false; this.net.hurt(this, n, from, info, src); return true; }
  update(dt, now) {
    const q = this.line.sample(now); if (!q) return;
    const [a, b, k, ahead] = q, m = (i) => mix(a[i], b[i], k);
    const far = Math.hypot(a[0] - b[0], a[2] - b[2]) > 6; // respawned: no gliding across the city
    if (far) this.pos.set(b[0], b[1], b[2]); else this.pos.set(m(0) + b[4] * ahead, m(1), m(2) + b[6] * ahead);
    this.yaw = mixAngle(a[3], b[3], k); this.vel.set(b[4], b[5], b[6]); this.hp = b[7]; this.maxHp = Math.max(1, b[8]); this.flags = b[9];
    this.dead = !!(this.flags & F.dead); this.away = !!(this.flags & F.away); this.ready = true; this.hidden = !!(this.flags & F.hide); this.sprinting = !!(this.flags & F.run); this.onGround = !!b[10]?.onGround;
    const c = this.g.camera.cam.position, vis = this.g.level && Math.hypot(this.pos.x - c.x, this.pos.z - c.z) < 75 && !this.hidden; this.root.visible = this.shadow.visible = vis;
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; this.bubble.visible = !!(this.flags & F.shield);
    if (!vis) return;
    const w = ARMS[((this.flags >> 9) & 7) - 1]; if (w !== this.held) { if (this.arm) disarm(this.arm); this.held = w; this.arm = w ? arm(this.rig, w) : null; }
    const gy = this.g.level.col.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.1, 0.1); this.shadow.position.set(this.pos.x, (isFinite(gy) ? gy : -100) + 0.02, this.pos.z);
    const pose = mixPose(a[10] || {}, b[10] || {}, k); pose.onGround = !!pose.onGround; pose.land = this.land || 0; this.land = 0;
    const S = { speed: 0, attack: 0, attackType: 'shoot', attackSide: -1, hitAt: 0, lookYaw: 0, lookPitch: 0, tilt: 0, vy: 0, slamLand: 0, flip: 0, ...pose, dead: this.dead };
    this.anim.update(dt, S); this.poses.update(dt, S);
    this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(this.dead ? 0.3 : this.flags & F.volt ? 5.5 : 3.2);
  }
  dispose() {
    this.g.scene.remove(this.root); this.g.scene.remove(this.shadow); disposeTree(this.root); disposeTree(this.shadow); this.tag.remove();
  }
}
