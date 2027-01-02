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

// Procedural animator for robot parts. Every state (gait, air, dash, attacks, hurt, death, kneel) writes a
// full pose into one flat array; weights that ease in and out blend them, so nothing ever snaps. Feet are
// kept on the ground by solving the hip height from the leg angles.
// limb rotations: negative x swings forward, positive knee folds back; side +1 = armL/legL (local +x)
const J = { ty: 0, tx: 1, tz: 2, hy: 3, hz: 4, hx: 5, lh: 6, lk: 7, la: 8, lz: 9, rh: 10, rk: 11, ra: 12, rz: 13, ls: 14, lo: 15, le: 16, rs: 17, ro: 18, re: 19, bp: 20, by: 21, lsy: 22, rsy: 23, N: 24 };
const arm = (o, side, x, z, e, y = 0) => { const L = side > 0; o[L ? J.ls : J.rs] = x; o[L ? J.lo : J.ro] = z * side; o[L ? J.le : J.re] = e; o[L ? J.lsy : J.rsy] = y * side; };
// foot: world pitch of the foot (0 = flat, positive = toes down)
const leg = (o, side, hip, knee, foot = 0, out = 0) => { const L = side > 0; o[L ? J.lh : J.rh] = hip; o[L ? J.lk : J.rk] = knee; o[L ? J.la : J.ra] = foot; o[L ? J.lz : J.rz] = out * side; };
const mix = (a, b, w) => { if (w > 0.001) for (let i = 0; i < J.N; i++) a[i] += (b[i] - a[i]) * w; };
const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixn = (a, b, t) => a + (b - a) * t;

export class RobotAnimator {
  constructor(rig) {
    this.rig = rig; this.t = Math.random() * 10; this.phase = Math.random() * 6; this.steps = 0;
    this.blink = 0; this.nextBlink = 2; this.lookYaw = 0; this.lookPitch = 0;
    this.p = new Float32Array(J.N); this.q = new Float32Array(J.N); this.atk = new Float32Array(J.N);
    this.w = { move: 0, run: 0, air: 0, dash: 0, atk: 0, guard: 0, kneel: 0 };
    this.speed = 0; this.accel = 0; this.lean = 0; this.yaw0 = null;
    this.landT = 9; this.landK = 0; this.hurtT = 9; this.hurtS = 1; this.wasHurt = false; this.deadT = 0; this.idleT = 0; this.first = true;
  }
  ease(k, to, rate, dt) { this.w[k] += (to - this.w[k]) * (this.first ? 1 : 1 - Math.exp(-rate * dt)); return this.w[k]; }

  // wind-up / strike / follow-through for each attack. a = progress 0..1, g = the strike starts, h = it lands
  attackPose(o, type, side, a, g, h, s) {
    o.fill(0);
    const w = sm(0, g * 0.95, a) * (1 - sm(g, h, a)), e = sm(g, h, a), back = sm(h + 0.25, 1, a), k = e * (1 - back * 0.55);
    if (type === 'uppercut') {
      // sink, twist, then drive up through the legs
      o[J.ty] = side * 0.7 * w - side * 0.55 * k; o[J.tx] = 0.5 * w - 0.22 * k; o[J.hx] = -0.25 * w - 0.3 * k;
      arm(o, side, mixn(0.55, -2.75, e) + back * 1.3, 0.12, mixn(-1.5, -0.45, e));
      arm(o, -side, -0.5 + 0.7 * k, 0.25, -1.7);
      leg(o, side, -0.95 * w + 0.35 * k, 1.5 * w + 0.15 * k, 0.5 * k); leg(o, -side, -0.75 * w - 0.35 * k, 1.5 * w + 0.45 * k);
      o[J.by] = 0.14 * k;
    } else if (type === 'slam') {
      o[J.tx] = -0.35 * w + 0.75 * k; o[J.hx] = 0.25 * w - 0.35 * k;
      for (const sd of [1, -1]) { arm(o, sd, mixn(-2.95 * sm(0, g * 0.9, a), -0.75, e), 0.12, mixn(-0.7, -0.15, e)); leg(o, sd, sd * 0.25 - 0.15 * w - 0.75 * k, 0.25 + 1.0 * k, 0, 0.12); }
    } else if (type === 'lunge') {
      // jackal: coil low, then throw the whole body forward, claws first
      o[J.tx] = 0.55 * w + 0.85 * k; o[J.hx] = -0.45 * w - 0.65 * k;
      for (const sd of [1, -1]) { arm(o, sd, mixn(0.9 * w, -1.75, e) + back * 0.8, 0.3 - 0.2 * e, mixn(-1.1, -0.12, e)); leg(o, sd, mixn(-1.05 * w, sd * 0.75, e), mixn(1.8 * w, 0.35, e), sd < 0 ? 0.6 * k : 0); }
    } else if (type === 'bash') {
      o[J.ty] = -0.45 * w + 0.5 * k; o[J.tx] = 0.2 * w + 0.5 * k; o[J.hx] = -0.2 * k;
      arm(o, 1, -0.9, -0.3, -1.1); arm(o, -1, 0.4 * w + 0.5 * k, 0.25, -1.1);
      leg(o, 1, -0.5 * w - 0.75 * k, 0.9 * w + 0.7 * k); leg(o, -1, -0.3 * w + 0.6 * k, 0.9 * w + 0.25 * k, 0.5 * k);
    } else if (type === 'shoot') {
      // arm levelled at once, kicked up by the shot, settling again
      const r = s.hitAt === undefined ? 0 : (1 - sm(0, 0.75, a)) * sm(0, 0.06, a);
      o[J.ty] = -side * (0.42 - 0.25 * r); o[J.tx] = 0.06 - 0.2 * r; o[J.hx] = -0.05;
      arm(o, side, -1.52 - 0.5 * r, 0, -0.06 - 0.55 * r); arm(o, -side, -0.95, -0.22, -1.25);
      leg(o, side, 0.35, 0.3, 0.2, 0.06); leg(o, -side, -0.4, 0.45, 0, 0.06);
    } else if (type === 'throw') {
      // overarm lob
      const c = sm(0, 0.18, a) * (1 - sm(0.18, 0.34, a)), f = sm(0.16, 0.36, a) * (1 - sm(0.6, 1, a) * 0.6);
      o[J.ty] = side * 0.75 * c - side * 0.6 * f; o[J.tx] = -0.25 * c + 0.45 * f; o[J.hx] = -0.3 * f;
      arm(o, side, mixn(-2.7 * sm(0, 0.16, a), -0.7, f), 0.25, mixn(-1.7, -0.1, f)); arm(o, -side, -1.3 * c + 0.4 * f, 0.3, -0.5 - 0.6 * f);
      leg(o, side, 0.15 * c + 0.45 * f, 0.5 * c + 0.3 * f, 0.5 * f); leg(o, -side, -0.55 * c - 0.5 * f, 0.5 * c + 0.55 * f);
    } else {
      // straight punch: hips and shoulder turn into it, the other fist guards, front foot steps in
      const d = s.lunging ? 1.35 : 1;
      o[J.ty] = side * 0.55 * w - side * 0.62 * k * d; o[J.tx] = 0.05 * w + 0.24 * k * d; o[J.hx] = -0.15 * k;
      arm(o, side, mixn(0.45 * w, -1.62, e) + back * 0.45, mixn(0.25, -0.12, e), mixn(-2.05, -0.04, e) - back * 0.9);
      arm(o, -side, -0.75 + 0.35 * k, 0.05, -1.95);
      leg(o, side, -0.15 * w - 0.62 * k * d, 0.5 * w + 0.72 * k); leg(o, -side, -0.2 * w + 0.55 * k * d, 0.5 * w + 0.3 * k, 0.55 * k);
    }
  }

  update(dt, s) {
    // s: { speed, onGround, vy, dash, attack (0..1), attackType, attackSide, hitAt, land, slamDive, slamLand, flip,
    //      guard, fidget, hurt, dead, kneel, lookYaw, lookPitch, tilt }
    const P = this.rig.parts, L = this.rig.opt.legLen, p = this.p, q = this.q; this.t += dt;
    const t = this.t, inv = 1 / Math.max(dt, 1e-3);
    // speed, braking and turning drive the leans
    const v0 = this.speed; this.speed += (s.speed - this.speed) * (this.first ? 1 : 1 - Math.exp(-12 * dt));
    this.accel += (Math.max(-20, Math.min(20, (this.speed - v0) * inv)) - this.accel) * Math.min(1, dt * 9);
    const yaw = P.root ? P.root.rotation.y : 0; let dy = this.yaw0 === null ? 0 : yaw - this.yaw0; this.yaw0 = yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const turn = Math.max(-7, Math.min(7, dy * inv));
    this.lean += (-turn * Math.min(1, this.speed / 5) * 0.045 - this.lean) * Math.min(1, dt * 8);

    const v = this.speed, air = this.ease('air', s.onGround ? 0 : 1, s.onGround ? 22 : 16, dt);
    const move = this.ease('move', s.onGround && v > 0.15 ? Math.min(1, v / 1.6) : 0, 12, dt), run = this.ease('run', sm(2.2, 5, v), 8, dt), fast = sm(5.6, 7, v);
    const guard = this.ease('guard', s.guard && !s.dead ? 1 : 0, 7, dt);
    this.idleT = v > 0.2 || s.guard || !s.onGround || s.attack > 0 || s.kneel ? 0 : this.idleT + dt;

    // ---- standing: breathing, weight shifting from foot to foot
    const br = Math.sin(t * 2), shift = Math.sin(t * 0.55);
    p.fill(0);
    p[J.tx] = 0.03 + br * 0.018; p[J.tz] = shift * 0.035; p[J.ty] = Math.sin(t * 0.4) * 0.05; p[J.hz] = -shift * 0.03;
    for (const sd of [1, -1]) { arm(p, sd, 0.04 + br * 0.03 + Math.sin(t * 0.9 + sd) * 0.03, 0.14 + br * 0.015, -0.32 - br * 0.03); leg(p, sd, -0.05 - 0.05 * sd * shift, 0.12 + 0.08 * sd * shift, 0, 0.05); }
    // left alone for a while: looks over its own hand, then around
    const f = s.fidget ? this.idleT % 11 : 0;
    if (f > 6 && f < 9.2) { const k = sm(6, 6.6, f) * (1 - sm(8.6, 9.2, f)); p[J.rs] = mixn(p[J.rs], -1.0, k); p[J.ro] = mixn(p[J.ro], 0.1, k); p[J.re] = mixn(p[J.re], -1.65, k); p[J.rsy] = k * Math.sin(t * 3) * 0.3; p[J.hx] += 0.28 * k; p[J.hy] -= 0.3 * k; }
    if (guard > 0.001) {
      // fists up, knees soft
      q.fill(0); const b = Math.sin(t * 5) * 0.03;
      q[J.tx] = 0.16 + b; q[J.ty] = 0.22; q[J.hy] = -0.2; arm(q, 1, -0.85 + b, 0.05, -1.75); arm(q, -1, -0.6 - b, 0.1, -1.9); leg(q, 1, -0.5, 0.65 + b, 0, 0.08); leg(q, -1, 0.12, 0.6 + b, 0.15, 0.1);
      mix(p, q, guard * (1 - move * 0.75));
    }

    // ---- gait: walk -> run -> sprint. Foot forward at sin = 1, knee folds while the leg travels forward
    const cad = 3.6 + v * 2.25 - fast * v * 0.25; // steps get longer, not just quicker, at a run
    const ph0 = this.phase; if (s.onGround) this.phase += dt * cad * (v > 0.15 ? 1 : 0);
    const ph = this.phase;
    if (v > 0.5 && s.onGround && Math.floor(ph / Math.PI - 0.5) !== Math.floor(ph0 / Math.PI - 0.5)) this.steps++;
    if (move > 0.001) {
      q.fill(0);
      const A = mixn(0.42, 0.82, run) + fast * 0.12, sn = Math.sin(ph), cs = Math.cos(ph);
      for (const sd of [1, -1]) {
        const a = sn * sd, c = Math.cos(ph + 0.35) * sd, sw = Math.max(0, c);
        leg(q, sd, -a * A - 0.12 * run - sw * 0.22 * run, 0.14 + sw * mixn(0.75, 1.55, run) + Math.max(0, -c) * 0.12, a < 0 ? -a * 0.55 * mixn(0.5, 1, run) + sw * 0.4 * run : -a * 0.22);
        arm(q, sd, a * mixn(0.4, 0.95, run) + 0.05, 0.13 + 0.05 * run, mixn(-0.35, -1.25, run) - Math.max(0, -a) * 0.35, -0.15 * run);
      }
      // shoulders counter the hips, the chest leads into a run
      q[J.ty] = sn * mixn(0.08, 0.2, run); q[J.tz] = cs * 0.035; q[J.tx] = mixn(0.05, 0.2, run) + fast * 0.14; q[J.hx] = -q[J.tx] * 0.6; q[J.hy] = -q[J.ty] * 0.8;
      q[J.by] = Math.abs(cs) * mixn(0.012, 0.055, run) * (1 - 0.2 * fast);
      if (guard > 0.01) { const g = guard * 0.5; for (const sd of [1, -1]) { const S = sd > 0 ? J.ls : J.rs, E = sd > 0 ? J.le : J.re; q[S] = mixn(q[S], -0.7, g); q[E] = mixn(q[E], -1.7, g); } }
      mix(p, q, move);
    }
    p[J.tx] += Math.max(-0.28, Math.min(0.22, this.accel * 0.014)) * (1 - air);

    // infected robots: jackals prowl low with the claws forward, heavies rock from foot to foot with hanging arms
    if (s.gait === 'prowl') { p[J.tx] += 0.42; p[J.hx] -= 0.42; p[J.lh] -= 0.35; p[J.rh] -= 0.35; p[J.lk] += 0.6; p[J.rk] += 0.6; p[J.ls] -= 0.55; p[J.rs] -= 0.55; p[J.le] -= 0.35; p[J.re] -= 0.35; }
    else if (s.gait === 'heavy') { p[J.tz] += Math.sin(ph) * 0.13 * move; p[J.hz] -= Math.sin(ph) * 0.08 * move; p[J.tx] += 0.14; p[J.hx] -= 0.1; p[J.lo] += 0.16; p[J.ro] -= 0.16; p[J.lz] += 0.08; p[J.rz] -= 0.08; }

    // ---- air: knees tuck on the way up, legs reach for the ground on the way down
    if (air > 0.001) {
      const vy = s.vy ?? 0, up = sm(-1.5, 5, vy), fall = sm(0, -9, vy);
      q.fill(0);
      q[J.tx] = 0.16 * up + 0.12 - 0.08 * fall; q[J.hx] = -0.25 * up + 0.3 * fall;
      leg(q, 1, mixn(-0.95, -0.45, fall) - 0.2 * up, mixn(1.35, 0.45, fall), 0.25); leg(q, -1, mixn(-0.25, -0.15, fall) + 0.35 * up, mixn(0.9, 0.35, fall), 0.45);
      const fl = Math.sin(t * 16) * 0.12 * fall;
      arm(q, 1, mixn(-1.0, -0.7, fall) + fl, 0.35 + 0.85 * fall, -0.7); arm(q, -1, mixn(0.35, -0.5, fall) - fl, 0.35 + 0.85 * fall, -0.8);
      mix(p, q, air);
    }
    // ---- dash: a low spear, arms swept back, one leg trailing
    const dash = this.ease('dash', s.dash ? 1 : 0, s.dash ? 40 : 12, dt);
    if (dash > 0.001) {
      q.fill(0); q[J.tx] = 0.75; q[J.hx] = -0.6; q[J.bp] = 0.12;
      arm(q, 1, 1.15, 0.25, -0.15); arm(q, -1, 1.0, 0.3, -0.2); leg(q, 1, -1.0, 1.1); leg(q, -1, 0.95, 0.35, 0.9);
      mix(p, q, dash);
    }
    // ---- attacks
    const on = s.attack > 0;
    if (on) {
      const pl = s.hitAt !== undefined; // the player passes its impact time; enemies telegraph up to 0.34, then strike
      this.attackPose(this.atk, s.attackType, s.attackSide || 1, s.attack, pl ? (s.hitAt || 0.35) * 0.45 : 0.34, pl ? s.hitAt || 0.35 : 0.5, s);
      if (s.slamDive) { // air slam: both fists overhead, knees pulled in
        const o = this.atk; o.fill(0); o[J.tx] = 0.5; o[J.hx] = 0.25; o[J.bp] = 0.25; for (const sd of [1, -1]) { arm(o, sd, -2.5, -0.05, -0.55); leg(o, sd, -1.1 - sd * 0.15, 1.9, 0.4); }
      }
    }
    const aw = this.ease('atk', on ? 1 : 0, on ? 34 : 11, dt);
    if (aw > 0.001) {
      // keep running legs under a shot or throw on the move
      const o = this.atk, keep = (s.attackType === 'shoot' || s.attackType === 'throw') ? Math.max(move, air) : air * (s.slamDive ? 0 : 0.5);
      if (keep > 0) for (let i = J.lh; i <= J.rz; i++) o[i] = mixn(o[i], p[i], keep);
      mix(p, o, aw);
    }
    // ---- touch-down: knees take the weight; an air slam ends in a fist on the ground
    if (s.land) { this.landT = 0; this.landK = s.land; }
    this.landT += dt;
    const sq = this.landT < 0.34 ? this.landK * sm(0, 0.05, this.landT) * (1 - sm(0.07, 0.34, this.landT)) : 0;
    if (sq > 0) { const k = sq * (1 - move * 0.45); p[J.lh] -= 0.85 * k; p[J.rh] -= 0.85 * k; p[J.lk] += 1.55 * k; p[J.rk] += 1.55 * k; p[J.tx] += 0.4 * k; p[J.hx] -= 0.2 * k; p[J.lo] += 0.35 * k; p[J.ro] -= 0.35 * k; }
    if (s.slamLand > 0) {
      q.fill(0); q[J.tx] = 0.85; q[J.hx] = -0.5; q[J.ty] = 0.3; arm(q, -1, -0.95, 0, -0.1); arm(q, 1, 0.9, 0.5, -0.4); leg(q, 1, -1.45, 1.75, 0, 0.15); leg(q, -1, -0.5, 1.9, 0.6, 0.2);
      mix(p, q, sm(0, 0.45, s.slamLand));
    }
    // ---- hit reaction: head and chest thrown back, then recover
    if (s.hurt && !this.wasHurt) { this.hurtT = 0; this.hurtS = -this.hurtS; }
    this.wasHurt = s.hurt; this.hurtT += dt;
    const hu = this.hurtT < 0.42 ? sm(0, 0.05, this.hurtT) * (1 - sm(0.1, 0.42, this.hurtT)) : 0;
    if (hu > 0) { p[J.tx] -= 0.5 * hu; p[J.ty] += this.hurtS * 0.45 * hu; p[J.hx] -= 0.4 * hu; p[J.hz] += this.hurtS * 0.3 * hu; p[J.ls] += 0.5 * hu; p[J.rs] += 0.35 * hu; p[J.lo] += 0.55 * hu; p[J.ro] -= 0.55 * hu; p[J.lk] += 0.35 * hu; p[J.rk] += 0.35 * hu; p[J.lh] -= 0.15 * hu; p[J.rh] += 0.15 * hu; }

    // ---- kneel (menu, story): reference pose, kneel and reach. The flower sits to the robot's right: the right
    // hand almost touches it, the left rests on the raised knee, torso turned a little toward it
    const kn = this.ease('kneel', s.kneel && !s.dead ? 1 : 0, 6, dt);
    let fixed = 0, hipY = 0; // hips at a set height instead of standing on the feet
    if (kn > 0.001) {
      q.fill(0);
      q[J.tx] = 0.4; q[J.ty] = -0.22; leg(q, 1, -1.6, 1.6, 0); leg(q, -1, 0.2, 1.9, 1.2);
      arm(q, -1, -1.0 - Math.sin(t * 1.2) * 0.05, 0.3, -0.38 - Math.sin(t * 1.2 + 0.6) * 0.04); arm(q, 1, -0.55, 0.14, -0.75);
      mix(p, q, kn); fixed = kn; hipY = 0.3;
    }
    // ---- power loss: knees give way, then it topples forward
    this.deadT = s.dead ? this.deadT + dt : 0;
    if (s.dead) {
      const a = sm(0, 0.28, this.deadT), b = sm(0.24, 0.62, this.deadT), bo = Math.sin(Math.min(1, Math.max(0, (this.deadT - 0.6) / 0.22)) * Math.PI) * 0.05;
      q.fill(0);
      q[J.tx] = mixn(0.45, 0.05, b); q[J.tz] = 0.12; q[J.hx] = mixn(0.5, -0.15, b); q[J.hy] = 0.5 * b; q[J.bp] = 1.5 * b - bo; q[J.by] = 0.17 * b;
      leg(q, 1, mixn(-0.15, 0.1, b), mixn(1.75, 0.35, b), 0.9, 0.12); leg(q, -1, mixn(0.05, -0.1, b), mixn(1.7, 0.7, b), 0.9, 0.18);
      arm(q, 1, mixn(0.15, -2.3, b), 0.35, -0.5); arm(q, -1, mixn(0.1, -0.35, b), 0.4, -0.35);
      mix(p, q, a); fixed = a; hipY = mixn(L + 0.1, L * 2 + 0.07, b);
    }

    // ---- write the pose
    const put = (g, hip, knee, foot, z) => { g.hip.rotation.x = hip; g.hip.rotation.z = z; g.knee.rotation.x = Math.max(0, knee); g.ankle.rotation.x = Math.max(-1.3, Math.min(1.1, foot - hip - Math.max(0, knee))); };
    put(P.legL, p[J.lh], p[J.lk], p[J.la], p[J.lz]); put(P.legR, p[J.rh], p[J.rk], p[J.ra], p[J.rz]);
    const reach = (h, k, ft) => L * (Math.cos(h) + Math.cos(h + Math.max(0, k))) + Math.max(0, Math.sin(ft)) * 0.14; // hip to sole, toes included
    const stand = Math.max(reach(p[J.lh], p[J.lk], p[J.la]), reach(p[J.rh], p[J.rk], p[J.ra])) + 0.07;
    const hy = mixn(mixn(stand, L * 2 + 0.02, air), hipY, fixed);
    P.hips.position.y = hy + p[J.by] * (1 - fixed);
    P.torso.rotation.set(p[J.tx], p[J.ty], p[J.tz]);
    P.armL.sh.rotation.set(p[J.ls], p[J.lsy], p[J.lo]); P.armL.elbow.rotation.x = p[J.le];
    P.armR.sh.rotation.set(p[J.rs], p[J.rsy], p[J.ro]); P.armR.elbow.rotation.x = p[J.re];
    // whole body: lean into turns, pitch in a dash, fall when dead, somersault on the wind jump (about the waist)
    const B = P.body, fl = s.flip > 0 ? sm(0, 1, s.flip) * Math.PI * 2 : 0, pitch = p[J.bp] + fl, H = fl ? 0.6 * this.rig.opt.scale : 0;
    B.rotation.x = pitch; B.rotation.z = this.lean * (1 - fixed);
    B.position.y = H * (1 - Math.cos(pitch)) + p[J.by] * fixed * this.rig.opt.scale; B.position.z = -H * Math.sin(pitch);

    // ---- head: look, nod against the torso, blink
    const lk = this.first ? 1 : Math.min(1, dt * 7);
    this.lookYaw += ((s.lookYaw || 0) - this.lookYaw) * lk; this.lookPitch += ((s.lookPitch || 0) - this.lookPitch) * lk;
    const calm = (1 - move) * (1 - aw);
    P.head.rotation.set(this.lookPitch + p[J.hx], this.lookYaw + p[J.hy] + Math.sin(t * 0.7) * 0.05 * calm, Math.sin(t * 0.9) * 0.03 + p[J.hz] + (s.tilt || 0) - this.lean * 0.6);
    this.nextBlink -= dt;
    if (this.nextBlink < 0) { this.blink = 0.14; this.nextBlink = 2 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt);
    const eyeS = this.blink > 0 ? Math.max(0.08, Math.abs(this.blink - 0.07) / 0.07) : 1 + 0.15 * hu;
    for (const e of P.eyeGroups) e.scale.y = eyeS * (s.dead ? 0.15 : 1);
    this.first = false;
  }
}
