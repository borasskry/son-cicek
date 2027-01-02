// Vızıltı: a small two-rotor drone with the same { root, parts, mats } shape as the walking robots, so enemy.js treats it alike.
import * as THREE from 'three';
import { mergeStatic } from '../gfx/merge.js';

export function buildDrone({ mats, scale = 1 }) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); body.scale.setScalar(scale);
  const chest = new THREE.Group(); chest.position.y = 0.3; body.add(chest);
  const add = (geo, mat, x = 0, y = 0, z = 0, p = chest) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); p.add(m); return m; };
  const shell = add(new THREE.SphereGeometry(0.24, 20, 14), mats.body); shell.scale.set(1, 0.72, 1.25);
  const belt = add(new THREE.TorusGeometry(0.245, 0.022, 8, 28), mats.joint); belt.rotation.x = Math.PI / 2; belt.scale.set(1, 1.24, 1);
  const tail = add(new THREE.BoxGeometry(0.05, 0.05, 0.3), mats.joint, 0, 0.03, -0.38); void tail;
  const fin = add(new THREE.BoxGeometry(0.02, 0.18, 0.1), mats.body, 0, 0.1, -0.5); void fin;
  const head = new THREE.Group(); head.position.set(0, -0.01, 0.24); chest.add(head);
  const eg = new THREE.Group(); head.add(eg); eg.position.z = 0.05;
  const rim = add(new THREE.TorusGeometry(0.105, 0.025, 8, 24), mats.joint, 0, 0, 0, eg); void rim;
  const iris = add(new THREE.CircleGeometry(0.1, 24), mats.eye, 0, 0, 0.004, eg);
  const halo = new THREE.Sprite(mats.halo); halo.scale.setScalar(0.34); halo.position.z = 0.03; eg.add(halo);
  const muzzle = add(new THREE.CylinderGeometry(0.03, 0.045, 0.16, 10), mats.glow, 0, -0.16, 0.2); muzzle.rotation.x = Math.PI / 2;
  const rotors = [];
  for (const s of [-1, 1]) {
    const armM = add(new THREE.BoxGeometry(0.3, 0.04, 0.06), mats.joint, s * 0.34, 0.05, 0); armM.rotation.z = s * 0.2;
    add(new THREE.CylinderGeometry(0.03, 0.04, 0.1, 10), mats.joint, s * 0.49, 0.1, 0);
    const r = new THREE.Group(); r.position.set(s * 0.49, 0.16, 0); chest.add(r); rotors.push(r);
    for (let i = 0; i < 2; i++) { const b = add(new THREE.BoxGeometry(0.46, 0.008, 0.045), mats.body, 0, 0, 0, r); b.rotation.y = i * Math.PI / 2; }
    const ring = add(new THREE.TorusGeometry(0.25, 0.012, 6, 30), mats.glow, s * 0.49, 0.15, 0); ring.rotation.x = Math.PI / 2;
  }
  const limb = () => ({ sh: new THREE.Group(), elbow: new THREE.Group(), hand: new THREE.Group() }), leg = () => ({ hip: new THREE.Group(), knee: new THREE.Group(), ankle: new THREE.Group() });
  const parts = { root, body, chest, head, eyeGroups: [eg], eyes: [iris], muzzle, rotors, hips: new THREE.Group(), torso: chest, armL: limb(), armR: limb(), legL: leg(), legR: leg() };
  mergeStatic(root, parts);
  return { root, parts, mats, height: 0.6, opt: { scale }, drone: true };
}

export class DroneAnimator {
  constructor(rig) { this.rig = rig; this.t = Math.random() * 9; this.spin = 0; this.px = 0; }
  update(dt, s) {
    this.t += dt; const P = this.rig.parts, on = !s.dead && !s.stunned;
    this.spin += ((on ? 38 : 4) - this.spin) * Math.min(1, dt * 3);
    P.rotors.forEach((r, i) => { r.rotation.y += this.spin * dt * (i ? -1 : 1); });
    const want = s.attackType === 'lunge' && s.attack > 0.34 ? 0.7 : s.attack > 0 ? -0.35 : Math.min(0.35, (s.speed || 0) * 0.06);
    this.px += (want - this.px) * Math.min(1, dt * 9);
    P.chest.rotation.set(this.px, 0, on ? Math.sin(this.t * 2.3) * 0.08 : Math.sin(this.t * 14) * 0.3 + 0.5);
    P.chest.position.y = 0.3 + (on ? Math.sin(this.t * 3.1) * 0.06 : -0.1);
  }
}
