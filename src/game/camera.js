// Third-person follow camera with collision, shake and cinematic override.
import * as THREE from 'three';
import { clamp, damp, valueNoise } from '../core/math.js';

export class FollowCamera {
  constructor() {
    this.cam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.08, 400);
    this.yaw = 0; this.pitch = 0.22; this.dist = 3.7; this.curDist = 3.7; this.distBoost = 0; this.lookUp = 0;
    this.fill = new THREE.PointLight('#9fc4ff', 2.2, 7, 2);
    this.target = new THREE.Vector3(); this.smoothTarget = new THREE.Vector3();
    this.trauma = 0; this.t = 0; this.idle = 0; this.cine = null;
  }
  addShake(a) { if (this.shakeEnabled === false) return; this.trauma = Math.min(1, this.trauma + a); }
  snap(pos, yaw) { if (yaw !== undefined) this.yaw = yaw; this.smoothTarget.copy(pos).setY(pos.y + 1.05); this.curDist = this.dist; }
  update(dt, player, input, col) {
    this.t += dt;
    if (this.cine) return this.applyShake(dt);
    this.yaw -= input.look.x; this.pitch = clamp(this.pitch + input.look.y, -0.45, 1.1);
    const looking = Math.abs(input.look.x) + Math.abs(input.look.y) > 0.0005;
    this.idle = looking ? 0 : this.idle + dt;
    // gentle auto-follow for pad/touch players
    const hs = Math.hypot(player.vel.x, player.vel.z);
    if (input.lastDevice !== 'kbm' && this.idle > 1.2 && hs > 2) {
      let want = player.yaw + Math.PI, d = want - this.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      this.yaw += d * Math.min(1, dt * 0.8);
    }
    if (input.pressed('recenter')) this.yaw = player.yaw + Math.PI;
    this.target.copy(player.pos).setY(player.pos.y + 1.05);
    this.smoothTarget.x = damp(this.smoothTarget.x, this.target.x, 14, dt);
    this.smoothTarget.z = damp(this.smoothTarget.z, this.target.z, 14, dt);
    this.smoothTarget.y = damp(this.smoothTarget.y, this.target.y, 7, dt);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const origin = this.smoothTarget.clone().addScaledVector(right, 0.35);
    let want = this.dist + this.distBoost;
    const hit = col.raycast(origin, dir, want + 0.3, 'cam');
    if (hit < want + 0.3) want = Math.max(0.7, hit - 0.3);
    this.curDist = want < this.curDist ? want : damp(this.curDist, want, 3, dt);
    this.cam.position.copy(origin).addScaledVector(dir, this.curDist);
    // keep above ground
    const gy = col.groundAt(this.cam.position.x, this.cam.position.z, this.cam.position.y, 0.1);
    if (isFinite(gy) && this.cam.position.y < gy + 0.25) this.cam.position.y = gy + 0.25;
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
