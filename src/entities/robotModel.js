// Procedural humanoid robot builder (player + zombie variants)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeStatic } from '../gfx/merge.js';
import { makeRobotWet } from '../gfx/wetrobot.js';
import { rustTextures, makeCanvas, toTexture, glowTexture } from '../gfx/textures.js';

let eyeTexCache = null;
function eyeTexture() {
  if (eyeTexCache) return eyeTexCache;
  const S = 128, c = makeCanvas(S, S), x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.24, '#effcff'); g.addColorStop(0.42, '#9feaff'); g.addColorStop(0.68, '#3ab4ff');
  g.addColorStop(0.88, '#145aa8'); g.addColorStop(1, '#031530');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 2;
  for (const r of [0.42, 0.62]) { x.beginPath(); x.arc(S / 2, S / 2, r * S / 2, 0, Math.PI * 2); x.stroke(); }
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; x.beginPath(); x.moveTo(S / 2 + Math.cos(a) * S * 0.24, S / 2 + Math.sin(a) * S * 0.24); x.lineTo(S / 2 + Math.cos(a) * S * 0.36, S / 2 + Math.sin(a) * S * 0.36); x.stroke(); }
  eyeTexCache = toTexture(c, { repeat: false });
  return eyeTexCache;
}

const RB = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const cyl = (r1, r2, h, s = 14) => new THREE.CylinderGeometry(r1, r2, h, s);
const sph = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);

// shared with the loading screen so the player's texture is generated once
export function robotRustParams(opts = {}) {
  return { rust: opts.rust ?? 0.5, base: opts.base ?? [0.62, 0.6, 0.56], rustCol: opts.rustCol ?? [0.5, 0.22, 0.08], panels: opts.panels ?? 4, damage: opts.damage ?? 0.3 };
}
const _hp = new THREE.Vector3(), _hd = new THREE.Vector3(), _hc = new THREE.Vector3();
const BOLT_Z = new THREE.CylinderGeometry(0.011, 0.012, 0.012, 6).rotateX(Math.PI / 2);
const BOLT_Y = new THREE.CylinderGeometry(0.01, 0.011, 0.012, 6);

export function robotMaterials(opts = {}) {
  const rust = rustTextures(512, opts.seed ?? 3, robotRustParams(opts));
  const body = makeRobotWet(new THREE.MeshStandardMaterial({ map: rust.map, roughnessMap: rust.rmMap, metalnessMap: rust.rmMap, normalMap: rust.normalMap, metalness: 1, roughness: 0.85, color: opts.tint ?? 0xffffff }), opts.wet ?? 1);
  const joint = makeRobotWet(new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.4, metalness: 0.9, normalMap: rust.normalMap }), opts.wet ?? 1);
  const eyeCol = new THREE.Color(opts.eyeColor ?? '#4fd8ff');
  const eye = new THREE.MeshBasicMaterial({ map: eyeTexture(), color: eyeCol.clone().multiplyScalar(opts.eyeBoost ?? 3.2) });
  // thin lens: a small catchlight, not a mirror that blooms over the whole eye
  // no depth write: the lens bulges past the halo sprite and would cut a dark disc out of the eye glow
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1620, roughness: 0.14, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false });
  // eye rims stay dry/satin: a wet glossy torus around each eye caught every nearby light as a blob
  const rim = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.55, metalness: 0.85, normalMap: rust.normalMap });
  const glowCol = new THREE.Color(opts.glowColor ?? opts.eyeColor ?? '#4fd8ff');
  const glow = new THREE.MeshBasicMaterial({ color: glowCol.clone().multiplyScalar(3) });
  const halo = new THREE.SpriteMaterial({ map: glowTexture(), color: eyeCol, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: opts.haloOpacity ?? 0.6 });
  return { body, joint, eye, glass, glow, halo, eyeCol, rim };
}

// Build robot; returns { root, parts, mats, height }
export function buildRobot(o = {}) {
  const opt = {
    scale: 1, chestW: 0.42, chestH: 0.36, chestD: 0.3, headR: 0.25, eyeR: 0.085, eyeGap: 0.1, eyes: 2,
    legLen: 0.22, armLen: 0.2, armR: 0.042, foreR: 0.058, hunch: 0, ears: true, antenna: true, backpack: true,
    shoulderPads: false, claws: false, cannon: false, virus: false, spikes: false, ...o,
  };
  const mats = o.mats || robotMaterials(o);
  const M = (g, m) => { const mesh = new THREE.Mesh(g, m); return mesh; };
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body); body.scale.setScalar(opt.scale);
  const parts = { root, body };
  const L = opt.legLen;
  const hipY = L * 2 + 0.07;

  // hips
  const hips = new THREE.Group(); hips.position.y = hipY; body.add(hips); parts.hips = hips;
  hips.add(M(RB(0.3, 0.12, 0.2, 0.04), mats.body));
  // legs
  const mkLeg = (side) => {
    const hip = new THREE.Group(); hip.position.set(side * 0.1, -0.03, 0); hips.add(hip);
    hip.add(M(sph(0.06), mats.joint));
    const thigh = M(cyl(0.05, 0.045, L), mats.joint); thigh.position.y = -L / 2; hip.add(thigh);
    // thigh plate
    const tp = M(RB(0.1, L * 0.8, 0.11, 0.02), mats.body); tp.position.set(0, -L * 0.45, 0.01); hip.add(tp);
    const knee = new THREE.Group(); knee.position.y = -L; hip.add(knee);
    const cap = M(cyl(0.075, 0.075, 0.07, 16), mats.body); cap.rotation.z = Math.PI / 2; knee.add(cap);
    const capIn = M(cyl(0.045, 0.045, 0.075, 12), mats.joint); capIn.rotation.z = Math.PI / 2; knee.add(capIn);
    const shin = M(cyl(0.055, 0.07, L * 0.95, 14), mats.body); shin.position.y = -L / 2; knee.add(shin);
    const ankle = new THREE.Group(); ankle.position.y = -L; knee.add(ankle);
    ankle.add(M(sph(0.04), mats.joint));
    const foot = M(RB(0.15, 0.085, 0.27, 0.035), mats.body); foot.position.set(0, -0.035, 0.05); ankle.add(foot);
    const sole = M(RB(0.155, 0.025, 0.275, 0.01), mats.joint); sole.position.set(0, -0.075, 0.05); ankle.add(sole);
    for (const bx of [-0.045, 0.045]) { const b = M(BOLT_Y, mats.joint); b.position.set(bx, 0.009, 0.12); ankle.add(b); }
    return { hip, knee, ankle };
  };
  parts.legL = mkLeg(1); parts.legR = mkLeg(-1);

  // torso
  const torso = new THREE.Group(); torso.position.y = 0.06; hips.add(torso); parts.torso = torso;
  const waist = M(cyl(0.08, 0.1, 0.12, 12), mats.joint); waist.position.y = 0.04; torso.add(waist);
  const chest = new THREE.Group(); chest.position.y = 0.1 + opt.chestH / 2; chest.rotation.x = opt.hunch; torso.add(chest); parts.chest = chest;
  chest.add(M(RB(opt.chestW, opt.chestH, opt.chestD, 0.07), mats.body));
  const panel = M(RB(opt.chestW * 0.55, opt.chestH * 0.45, 0.04, 0.015), mats.joint); panel.position.set(0, -0.02, opt.chestD / 2); chest.add(panel);
  for (let i = 0; i < 3; i++) { const led = M(sph(0.011, 8, 6), mats.glow); led.position.set(-0.05 + i * 0.05, 0.02, opt.chestD / 2 + 0.022); chest.add(led); }
  for (const bx of [-1, 1]) for (const by of [-1, 1]) { const b = M(BOLT_Z, mats.joint); b.position.set(bx * (opt.chestW / 2 - 0.045), by * (opt.chestH / 2 - 0.05), opt.chestD / 2 + 0.002); b.rotation.z = (bx + by) * 0.4; chest.add(b); }
  const grill = M(RB(opt.chestW * 0.4, 0.05, 0.02, 0.01), mats.joint); grill.position.set(0, -opt.chestH * 0.32, opt.chestD / 2 + 0.005); chest.add(grill);
  if (opt.backpack) {
    const bp = M(RB(opt.chestW * 0.8, opt.chestH * 0.8, 0.14, 0.04), mats.body); bp.position.set(0, 0, -opt.chestD / 2 - 0.06); chest.add(bp);
    for (const bx of [-1, 1]) for (const by of [-1, 1]) { const b = M(BOLT_Z, mats.joint); b.position.set(bx * (opt.chestW * 0.4 - 0.035), by * (opt.chestH * 0.4 - 0.035), -opt.chestD / 2 - 0.132); chest.add(b); }
    for (const s of [-1, 1]) { const p = M(cyl(0.025, 0.025, 0.22, 8), mats.joint); p.position.set(s * 0.09, 0.12, -opt.chestD / 2 - 0.14); chest.add(p); }
    if (opt.batteryLight !== false) {
      // glowing battery cell on the back: readable from the follow camera, doubles as a health gauge
      const bz = -opt.chestD / 2 - 0.135;
      const frame = M(RB(0.1, opt.chestH * 0.62, 0.03, 0.012), mats.joint); frame.position.set(0, -0.01, bz); chest.add(frame);
      const cellMat = mats.glow.clone(); const cell = M(new THREE.BoxGeometry(0.06, opt.chestH * 0.5, 0.012), cellMat);
      cell.position.set(0, -0.01, bz - 0.012); chest.add(cell);
      for (let i = 1; i < 4; i++) { const sep = M(new THREE.BoxGeometry(0.07, 0.008, 0.016), mats.joint); sep.position.set(0, -0.01 - opt.chestH * 0.25 + i * opt.chestH * 0.125, bz - 0.014); chest.add(sep); }
      parts.battery = cell; parts.batteryH = opt.chestH * 0.5; parts.batteryMat = cellMat;
    }
  }
  if (opt.shoulderPads) for (const s of [-1, 1]) { const sp = M(RB(0.2, 0.1, 0.24, 0.04), mats.body); sp.position.set(s * (opt.chestW / 2 + 0.05), opt.chestH / 2 - 0.01, 0); sp.rotation.z = -s * 0.25; chest.add(sp); }
  if (opt.spikes) for (let i = 0; i < 4; i++) { const sp = M(new THREE.ConeGeometry(0.03, 0.14, 6), mats.joint); sp.position.set(-0.12 + i * 0.08, opt.chestH / 2 - 0.02, -opt.chestD / 2 - 0.02); sp.rotation.x = -0.9; chest.add(sp); }
  if (opt.virus) {
    // glowing infected veins
    for (let i = 0; i < 5; i++) {
      const v = M(new THREE.BoxGeometry(0.012, opt.chestH * (0.3 + Math.random() * 0.5), 0.012), mats.glow);
      v.position.set((Math.random() - 0.5) * opt.chestW * 0.9, (Math.random() - 0.5) * opt.chestH * 0.4, opt.chestD / 2 + 0.008); v.rotation.z = (Math.random() - 0.5) * 0.8; chest.add(v);
    }
    const core = M(sph(0.045, 12, 8), mats.glow); core.position.set(opt.chestW * 0.18, opt.chestH * 0.12, opt.chestD / 2 + 0.01); chest.add(core); parts.core = core;
  }

  // neck + head
  const neck = M(cyl(0.05, 0.06, 0.1, 10), mats.joint); neck.position.y = opt.chestH / 2 + 0.04; chest.add(neck);
  const head = new THREE.Group(); head.position.y = opt.chestH / 2 + 0.07; chest.add(head); parts.head = head;
  const R = opt.headR;
  if (opt.cannonHead) {
    // shooter: big single camera eye head
    const hb = M(RB(R * 1.5, R * 1.1, R * 1.3, 0.05), mats.body); hb.position.y = R * 0.6; head.add(hb);
  } else {
    const skull = M(sph(R, 28, 20), mats.body); skull.scale.set(1.06, 0.93, 1.0); skull.position.y = R * 0.85; head.add(skull);
    // brow seam sits above the eyes: at eye height it ran in front of both lenses as a dark bar
    const seam = M(new THREE.TorusGeometry(R * 0.975, 0.008, 6, 40), mats.joint); seam.rotation.x = Math.PI / 2; seam.position.y = R * 1.12; seam.scale.set(1.045, 1, 1); head.add(seam);
    const seam2 = M(new THREE.TorusGeometry(R * 0.95, 0.007, 6, 40, Math.PI), mats.joint); seam2.rotation.y = Math.PI / 2; seam2.position.y = R * 0.85; seam2.scale.set(1, 0.95, 1); head.add(seam2);
    // jaw / chin plate
    const jaw = M(RB(R * 1.2, R * 0.35, R * 1.2, 0.05), mats.body); jaw.position.set(0, R * 0.18, 0.02); head.add(jaw);
    for (const bx of [-0.42, 0, 0.42]) { const b = M(BOLT_Z, mats.joint); b.scale.setScalar(0.8); b.position.set(bx * R, R * 0.2, 0.02 + R * 0.6 + 0.002); head.add(b); }
  }
  parts.eyes = []; parts.eyeGroups = [];
  const eyeY = opt.cannonHead ? R * 0.6 : R * 0.78;
  const eyeZ = opt.cannonHead ? R * 0.67 : R * 0.86;
  const eyeXs = opt.eyes === 1 ? [0] : [-opt.eyeGap, opt.eyeGap];
  for (const ex of eyeXs) {
    const er = opt.eyeR;
    const eg = new THREE.Group(); eg.position.set(ex, eyeY, eyeZ);
    eg.rotation.y = ex * 1.2; head.add(eg); parts.eyeGroups.push(eg);
    if (!opt.cannonHead) {
      // sit each eye ON the skull ellipsoid (semi-axes 1.06R, 0.93R, R around y = 0.85R), facing along its normal,
      // proud by the disc's sagitta: at a fixed z the skull swallowed the middle of both eyes, leaving crescents
      const a = 1.06 * R, b = 0.93 * R, dy = eyeY - 0.85 * R;
      const zs = R * Math.sqrt(Math.max(0.05, 1 - (ex / a) ** 2 - (dy / b) ** 2));
      eg.rotation.y = Math.atan2(ex / (a * a), zs / (R * R)) * 0.9;
      eg.position.z = zs + er * 0.2;
    }
    const rim = M(new THREE.TorusGeometry(er * 1.05, er * 0.24, 10, 28), mats.rim || mats.joint); eg.add(rim);
    const socket = M(cyl(er * 1.1, er * 1.15, er * 0.6, 24), mats.joint); socket.rotation.x = Math.PI / 2; socket.position.z = -er * 0.3; eg.add(socket);
    const iris = M(new THREE.CircleGeometry(er * 0.95, 28), mats.eye); iris.position.z = 0.004; eg.add(iris); parts.eyes.push(iris);
    const lens = M(sph(er * 0.98, 20, 12, ), mats.glass); lens.scale.z = 0.45; lens.position.z = 0.006; eg.add(lens);
    const halo = new THREE.Sprite(mats.halo); halo.scale.setScalar(er * (opt.haloScale ?? 5)); halo.position.z = 0.03; eg.add(halo);
    // halo is a camera-facing quad: shrink it when the eye faces away so it can't peek out under the chin
    const hs = er * (opt.haloScale ?? 5);
    halo.onBeforeRender = (r, sc, cam) => {
      eg.getWorldPosition(_hp); eg.getWorldDirection(_hd); _hc.copy(cam.position).sub(_hp).normalize();
      const k = THREE.MathUtils.smoothstep(_hd.dot(_hc), -0.05, 0.45);
      halo.scale.setScalar(hs * Math.max(k, 1e-4)); halo.updateMatrixWorld();
    };
  }
  if (opt.ears && !opt.cannonHead) for (const s of [-1, 1]) {
    const ear = M(cyl(R * 0.36, R * 0.36, 0.06, 20), mats.joint); ear.rotation.z = Math.PI / 2; ear.position.set(s * R * 1.02, R * 0.85, 0); head.add(ear);
    const earC = M(cyl(R * 0.26, R * 0.26, 0.075, 16), mats.body); earC.rotation.z = Math.PI / 2; earC.position.set(s * R * 1.04, R * 0.85, 0); head.add(earC);
    const earR = M(new THREE.TorusGeometry(R * 0.18, 0.008, 6, 20), mats.joint); earR.rotation.y = Math.PI / 2; earR.position.set(s * R * 1.09, R * 0.85, 0); head.add(earR);
  }
  if (opt.antenna && !opt.cannonHead) {
    const ant = M(cyl(0.006, 0.008, 0.16, 6), mats.joint); ant.position.set(R * 0.4, R * 1.75, -R * 0.2); ant.rotation.z = -0.3; head.add(ant);
    const tip = M(sph(0.018, 8, 6), mats.glow); tip.position.set(R * 0.43, R * 1.83, -R * 0.2); head.add(tip); parts.antennaTip = tip;
  }

  // arms
  const mkArm = (side) => {
    const sh = new THREE.Group(); sh.position.set(side * (opt.chestW / 2 + 0.05), opt.chestH / 2 - 0.07, 0); chest.add(sh);
    sh.add(M(sph(0.075), mats.joint));
    const shellS = M(new THREE.SphereGeometry(0.085, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.body); shellS.position.y = 0.01; sh.add(shellS);
    const A = opt.armLen;
    const up = M(cyl(opt.armR, opt.armR * 0.9, A, 10), mats.joint); up.position.y = -A / 2; sh.add(up);
    const elbow = new THREE.Group(); elbow.position.y = -A; sh.add(elbow);
    elbow.add(M(sph(opt.armR * 1.25), mats.joint));
    const fore = M(cyl(opt.foreR * 0.85, opt.foreR, A * 0.9, 12), mats.body); fore.position.y = -A / 2; elbow.add(fore);
    const hand = new THREE.Group(); hand.position.y = -A; elbow.add(hand);
    if (opt.cannon && side < 0) {
      const barrel = M(cyl(0.05, 0.06, 0.26, 12), mats.joint); barrel.position.y = -0.1; hand.add(barrel);
      const muzzle = M(cyl(0.035, 0.035, 0.02, 12), mats.glow); muzzle.position.y = -0.23; hand.add(muzzle);
      parts.muzzle = muzzle;
    } else {
      const palm = M(RB(0.08, 0.07, 0.06, 0.015), mats.body); palm.position.y = -0.035; hand.add(palm);
      const fl = opt.claws ? 0.1 : 0.06;
      for (let i = 0; i < 3; i++) {
        const f = M(opt.claws ? new THREE.ConeGeometry(0.012, fl, 6) : cyl(0.011, 0.01, fl, 6), mats.joint);
        f.position.set(-0.025 + i * 0.025, -0.07 - fl / 2, 0.01); if (opt.claws) f.rotation.x = Math.PI; hand.add(f);
      }
      const th = M(cyl(0.011, 0.01, 0.05, 6), mats.joint); th.position.set(side * 0.04, -0.05, 0.02); th.rotation.z = side * 0.6; hand.add(th);
    }
    return { sh, elbow, hand };
  };
  parts.armL = mkArm(1); parts.armR = mkArm(-1);

  root.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });
  const height = (hipY + 0.06 + 0.1 + opt.chestH + 0.07 + R * 1.8) * opt.scale;
  mergeStatic(root, parts);
  return { root, parts, mats, height, opt };
}

// Procedural animator for robot parts
export class RobotAnimator {
  constructor(rig) { this.rig = rig; this.phase = 0; this.blink = 0; this.nextBlink = 2; this.t = 0; this.lookYaw = 0; this.lookPitch = 0; this.punch = 0; this.punchSide = 1; this.crouch = 0; }
  update(dt, s) {
    // s: { speed, onGround, vy, attack (0..1 progress), attackType, dash, hurt, dead, kneel, look }
    const P = this.rig.parts; this.t += dt;
    const sp = Math.min(s.speed / 5, 1.6);
    this.phase += dt * (4 + s.speed * 2.1);
    const ph = this.phase;
    const walk = s.onGround ? Math.min(sp * 1.4, 1) : 0;
    const swing = Math.sin(ph) * 0.75 * walk;
    const air = s.onGround ? 0 : 1;
    // legs
    const legs = [[P.legL, 1], [P.legR, -1]];
    for (const [lg, k] of legs) {
      const sw = swing * k;
      lg.hip.rotation.x = -sw - air * (k > 0 ? 0.7 : 0.2) - this.crouch * 1.2;
      lg.knee.rotation.x = Math.max(0, Math.sin(ph + (k > 0 ? 0 : Math.PI) - 0.6)) * 1.1 * walk + air * (k > 0 ? 1.1 : 0.4) + this.crouch * 2.1;
      lg.ankle.rotation.x = -lg.hip.rotation.x - lg.knee.rotation.x + 0.0 * walk - this.crouch * 0.0;
      lg.hip.rotation.z = 0;
    }
    // body bob
    const bob = Math.abs(Math.sin(ph)) * 0.035 * walk + Math.sin(this.t * 2) * 0.006;
    P.hips.position.y = (this.rig.opt.legLen * 2 + 0.07) + bob - this.crouch * 0.2;
    P.torso.rotation.x = 0.08 * sp + (s.dash ? 0.5 : 0) + this.crouch * 0.4;
    P.torso.rotation.y = Math.sin(ph) * 0.1 * walk;
    P.torso.rotation.z = 0;
    // arms
    const arms = [[P.armL, 1], [P.armR, -1]];
    for (const [a, k] of arms) {
      a.sh.rotation.x = swing * k * 0.9 + air * -0.6;
      a.sh.rotation.z = k * (0.12 + air * 0.5);
      a.sh.rotation.y = 0;
      a.elbow.rotation.x = -0.35 - walk * 0.3 - air * 0.4;
    }
    // attack overlay
    if (s.attack > 0) {
      const p = s.attack;
      const ext = p < 0.35 ? p / 0.35 : 1 - (p - 0.35) / 0.65;
      const arm = s.attackSide > 0 ? P.armL : P.armR;
      if (s.attackType === 'uppercut') {
        arm.sh.rotation.x = -1.2 - ext * 1.6; arm.elbow.rotation.x = -1.2 + ext * 0.9;
        P.torso.rotation.x -= ext * 0.3;
      } else if (s.attackType === 'slam') {
        for (const [a] of arms) { a.sh.rotation.x = -2.6 + ext * 2.4; a.elbow.rotation.x = -0.3; }
        P.torso.rotation.x += ext * 0.5;
      } else if (s.attackType === 'shoot') {
        arm.sh.rotation.x = -1.5; arm.elbow.rotation.x = -0.05; arm.sh.rotation.z = 0;
      } else {
        arm.sh.rotation.x = -1.45 * ext - 0.1; arm.elbow.rotation.x = -1.6 * (1 - ext) - 0.05; arm.sh.rotation.z = -s.attackSide * 0.25 * ext;
        P.torso.rotation.y += s.attackSide * 0.45 * ext;
      }
    }
    if (s.kneel) {
      // reference pose: kneel and reach
      P.hips.position.y = 0.3;
      P.legL.hip.rotation.x = -1.6; P.legL.knee.rotation.x = 1.6; P.legL.ankle.rotation.x = 0;
      P.legR.hip.rotation.x = 0.2; P.legR.knee.rotation.x = 1.9; P.legR.ankle.rotation.x = -0.9;
      // the flower sits to the robot's right: the right hand reaches for it (almost touching, as in
      // the reference), the left rests on the raised left knee, torso turned a little toward it
      P.torso.rotation.x = 0.4; P.torso.rotation.y = -0.22;
      P.armR.sh.rotation.x = -1.0 - Math.sin(this.t * 1.2) * 0.05; P.armR.sh.rotation.z = -0.3; P.armR.elbow.rotation.x = -0.38 - Math.sin(this.t * 1.2 + 0.6) * 0.04;
      P.armL.sh.rotation.x = -0.55; P.armL.sh.rotation.z = 0.14; P.armL.elbow.rotation.x = -0.75;
    }
    if (s.dead) {
      P.hips.position.y = 0.18; P.torso.rotation.x = -1.2; P.legL.hip.rotation.x = -1.4; P.legR.hip.rotation.x = -1.3;
      P.legL.knee.rotation.x = 0.2; P.legR.knee.rotation.x = 0.5;
    }
    // head look & hurt
    this.lookYaw += ((s.lookYaw || 0) - this.lookYaw) * Math.min(1, dt * 5);
    this.lookPitch += ((s.lookPitch || 0) - this.lookPitch) * Math.min(1, dt * 5);
    P.head.rotation.y = this.lookYaw + Math.sin(this.t * 0.7) * 0.05;
    P.head.rotation.x = this.lookPitch + (s.hurt ? -0.3 : 0);
    P.head.rotation.z = Math.sin(this.t * 0.9) * 0.03 + (s.tilt || 0);
    // blink
    this.nextBlink -= dt;
    if (this.nextBlink < 0) { this.blink = 0.14; this.nextBlink = 2 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt);
    const eyeS = this.blink > 0 ? Math.max(0.08, Math.abs(this.blink - 0.07) / 0.07) : 1;
    for (const e of P.eyeGroups) e.scale.y = eyeS * (s.dead ? 0.15 : 1);
  }
}
