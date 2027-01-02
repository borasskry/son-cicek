// Third-person follow camera with collision, shake and cinematic override.
import * as THREE from 'three';
import { clamp, damp, dampAngle, angleDiff, valueNoise } from '../core/math.js';

export class FollowCamera {
  constructor() {
    this.cam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.08, 400);
    this.yaw = 0; this.pitch = 0.22; this.dist = 3.7; this.curDist = 3.7; this.distBoost = 0; this.homePitch = 0.22; this.lookUp = 0;
    this.fill = new THREE.PointLight('#9fc4ff', 2.2, 7, 2);
    this.target = new THREE.Vector3(); this.smoothTarget = new THREE.Vector3();
    this.trauma = 0; this.t = 0; this.idle = 0; this.cine = null;
  }
  addShake(a) { if (this.shakeEnabled === false) return; this.trauma = Math.min(1, this.trauma + a); }
  snap(pos, yaw) { if (yaw !== undefined) this.yaw = yaw; this.smoothTarget.copy(pos).setY(pos.y + 1.05); this.curDist = this.dist; }
  // cutscenes and menus use the plain lens
  resetLens() { if (this.cam.fov !== 55) { this.cam.fov = 55; this.cam.updateProjectionMatrix(); } }
  update(dt, player, input, col) {
    this.t += dt;
    if (this.cine) return this.applyShake(dt);
    this.yaw -= input.look.x; this.pitch = clamp(this.pitch + input.look.y, -0.45, 1.1);
    const looking = Math.abs(input.look.x) + Math.abs(input.look.y) > 0.0005;
    this.idle = looking ? 0 : this.idle + dt;
    // thumbs cannot steer and look at once: the camera swings behind the robot by itself. sin() makes it
    // strongest when running sideways and zero when running at the camera, so turning back never spins the view
    const hs = Math.hypot(player.vel.x, player.vel.z), auto = input.lastDevice !== 'kbm';
    if (auto && hs > 1.5 && player.dashT <= 0) {
      const ease = clamp((this.idle - 0.35) / 0.8, 0, 1), d = angleDiff(this.yaw, player.yaw + Math.PI);
      if (!player.fighting) this.yaw += Math.sin(d) * Math.min(1, hs / 5) * 1.5 * ease * dt;
      if (this.idle > 1.4) this.pitch = damp(this.pitch, this.homePitch, this.homePitch > 0.3 ? 2.5 : 0.9, dt);
    }
    // in a fight keep the robot being hit in view
    if (auto && player.fighting && player.focus && !player.focus.dead && this.idle > 0.5) {
      const d = angleDiff(this.yaw, Math.atan2(player.pos.x - player.focus.pos.x, player.pos.z - player.focus.pos.z));
      if (Math.abs(d) > 0.5) this.yaw += (d - Math.sign(d) * 0.5) * Math.min(1, dt * 1.8);
    }
    if (input.pressed('recenter')) this.swing = 0.35;
    if (this.swing > 0) { this.swing -= dt; this.yaw = dampAngle(this.yaw, player.yaw + Math.PI, 14, dt); }
    this.target.copy(player.pos).setY(player.pos.y + 1.05);
    if (player.fin && !player.fin.done) { const e = player.fin.e.pos; this.target.x = (e.x + player.pos.x) / 2; this.target.z = (e.z + player.pos.z) / 2; } // both in the picture
    this.smoothTarget.x = damp(this.smoothTarget.x, this.target.x, 14, dt);
    this.smoothTarget.z = damp(this.smoothTarget.z, this.target.z, 14, dt);
    this.smoothTarget.y = damp(this.smoothTarget.y, this.target.y, 7, dt);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    // in a fight the camera steps aside and back a little, so the robot in front is not hidden behind PAS-7
    const duel = player.fighting && player.focus && !player.focus.dead && !player.fin; this.side = damp(this.side ?? 0.35, duel ? 1.0 : 0.35, 4, dt); this.back = damp(this.back ?? 0, duel ? 0.5 + Math.min(0.5, Math.max(0, (player.focus.radius || 0.5) - 0.4) * 1.6) : 0, 3, dt);
    const room = this.side > 0.4 ? col.raycast(this.smoothTarget, right, this.side + 0.3, 'cam') : 9, origin = this.smoothTarget.clone().addScaledVector(right, Math.min(this.side, Math.max(0.2, room - 0.3)));
    if (player.fin && auto) this.yaw += dt * 0.55;
    let want = (this.dist + this.distBoost + this.back) * (player.fin ? 0.78 : 1);
    const hit = col.raycast(origin, dir, want + 0.3, 'cam');
    if (hit < want + 0.3) want = Math.max(0.7, hit - 0.3);
    this.curDist = want < this.curDist ? want : damp(this.curDist, want, 3, dt);
    this.cam.position.copy(origin).addScaledVector(dir, this.curDist);
    // keep above ground
    const gy = col.groundAt(this.cam.position.x, this.cam.position.z, this.cam.position.y, 0.1);
    if (isFinite(gy) && this.cam.position.y < gy + 0.25) this.cam.position.y = gy + 0.25;
    // speed opens the lens a little
    const fov = 55 + (player.fin ? -7 : player.dashT > 0 ? 8 : player.sprinting ? 5 : 0);
    if (Math.abs(this.cam.fov - fov) > 0.02) { this.cam.fov = damp(this.cam.fov, fov, player.dashT > 0 ? 14 : 5, dt); this.cam.updateProjectionMatrix(); }
    this.cam.lookAt(origin.x, origin.y + 0.1 + this.lookUp, origin.z);
    this.fill.position.lerpVectors(this.cam.position, player.pos, 0.35).setY(player.pos.y + 1.8);
    this.applyShake(dt);
  }
  applyShake(dt) {
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma;
    if (s > 0.0001) {
      const t = this.t * 30;
      this.cam.rotation.z += (valueNoise(t, 1.3) - 0.5) * 0.09 * s;
      this.cam.rotateX((valueNoise(t, 7.1) - 0.5) * 0.08 * s);
      this.cam.rotateY((valueNoise(t, 3.7) - 0.5) * 0.08 * s);
    }
  }
}
