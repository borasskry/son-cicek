// Fight poses for the procedural robot: written over the animator's pose each frame, eased in and out.
// Rigged GLB characters get the same state values and play their own clips, so this is skipped for them.
// limb angles: negative x swings forward / up, elbow negative folds in.
const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const KNOWN = new Set(['jab', 'uppercut', 'slam', 'lunge', 'bash', 'shoot', 'throw']);

function pose(s, t) {
  const o = { tx: 0, ty: 0, tz: 0, ls: null, rs: null, lo: 0.15, ro: -0.15, le: -0.3, re: -0.3, bx: 0, by: 0, yaw: 0, lh: null, rh: null, lk: 0, rk: 0, hx: 0 };
  const a = s.attack, h = s.hitAt !== undefined ? s.hitAt || 0.35 : 0.5, g = h * 0.62, side = s.attackSide || 1;
  const w = sm(0, g, a) * (1 - sm(g, h, a)), e = sm(g, h, a), k = e * (1 - sm(h + 0.25, 1, a) * 0.6);
  const arm = (sd, x, el, out = 0.15) => { if (sd > 0) { o.ls = x; o.le = el; o.lo = out; } else { o.rs = x; o.re = el; o.ro = -out; } };
  if (s.stunned) { arm(1, 0.15 + Math.sin(t * 3) * 0.1, -0.2, 0.25); arm(-1, 0.1 - Math.sin(t * 3) * 0.1, -0.2, 0.25); o.tx = 0.5; o.tz = Math.sin(t * 4) * 0.16; o.hx = 0.4; return o; }
  if (s.parry > 0) { arm(1, -1.9, -0.9, 0.9 * s.parry); arm(-1, -1.5, -1.5, -0.3); o.ty = -0.5 * s.parry; o.tx = -0.12; return o; }
  if (s.block) { const j = s.blockHit ? 0.2 : 0; arm(1, -1.35 + j, -1.75, -0.35); arm(-1, -1.35 + j, -1.75, -0.35); o.tx = 0.22 - j * 1.4; o.hx = 0.1; return o; }
  if (!(a > 0) || KNOWN.has(s.attackType)) return null;
  switch (s.attackType) {
    case 'hook': o.ty = side * (0.95 * w - 0.95 * k); o.tx = 0.15 + 0.1 * k; arm(side, -1.35, -0.9 + 0.5 * k, 1.35 * w + 0.2 - 0.7 * k); arm(-side, -0.7, -1.8, 0.1); break;
    case 'stab': o.ty = side * (0.7 * w - 0.8 * k); o.tx = 0.3 * k; arm(side, 0.7 * w - 1.6 * e, -1.7 * (1 - e), 0.05); arm(-side, 0.3 * k - 0.5 * w, -1.2, 0.3); break;
    case 'chop': o.tx = -0.3 * w + 0.6 * k; arm(1, -2.9 * (1 - e) - 0.7 * e, -0.5, 0.05); arm(-1, -2.9 * (1 - e) - 0.7 * e, -0.5, 0.05); break;
    case 'heavy': o.ty = side * (1.15 * w - 0.85 * k); o.tx = 0.1 * w + 0.4 * k; arm(side, 1.1 * w - 1.65 * e, -1.7 * (1 - e) - 0.03, 0.35 * w); arm(-side, -0.9 + 0.9 * k, -1.7 + 0.6 * k, 0.15); break;
    case 'spin': o.yaw = (sm(g * 0.6, 0.8, a)) * Math.PI * 2; o.tx = 0.25; arm(1, -0.5, -0.1, 1.35); arm(-1, -0.5, -0.1, 1.35); break;
    case 'kick': o.tx = -0.35 * k; arm(1, -0.6, -1.5); arm(-1, -0.6, -1.5); o.rh = 0.5 * w - 1.6 * e; o.rk = 1.3 * (1 - e); break;
    case 'charge': o.tx = 0.95; o.hx = -0.6; o.ty = 0.5; arm(1, -0.9, -1.9, 0.1); arm(-1, 0.6, -1.2, 0.2); break;
    case 'finisher': o.tx = -0.4 * w + 0.8 * k; arm(1, -3 * (1 - e) - 0.8 * e, -0.3, 0.05); arm(-1, -3 * (1 - e) - 0.8 * e, -0.3, 0.05); break;
    case 'stun': o.tz = Math.sin(t * 40) * 0.15; arm(1, -2.6, -0.4, 0.5); arm(-1, -2.6, -0.4, 0.5); break;
    default: return null;
  }
  return o;
}

export class FightPoses {
  constructor(rig) { this.rig = rig; this.k = 0; this.o = null; this.t = 0; }
  update(dt, s) {
    if (this.rig.glb || this.rig.drone) return;
    this.t += dt;
    const P = this.rig.parts, now = s.dead ? null : pose(s, this.t); if (now) this.o = now;
    this.k += ((now ? 1 : 0) - this.k) * (1 - Math.exp(-(now ? 32 : 13) * dt));
    const k = this.k, o = this.o; if (k < 0.01 || !o) { if (this.turned) { P.body.rotation.y = 0; this.turned = false; } return; }
    const mix = (r, ax, v) => { r[ax] += (v - r[ax]) * k; };
    mix(P.torso.rotation, 'x', o.tx); mix(P.torso.rotation, 'y', o.ty); mix(P.torso.rotation, 'z', o.tz); mix(P.head.rotation, 'x', o.hx - o.tx * 0.5);
    if (o.ls !== null) { mix(P.armL.sh.rotation, 'x', o.ls); mix(P.armL.sh.rotation, 'z', o.lo); mix(P.armL.elbow.rotation, 'x', o.le); }
    if (o.rs !== null) { mix(P.armR.sh.rotation, 'x', o.rs); mix(P.armR.sh.rotation, 'z', o.ro); mix(P.armR.elbow.rotation, 'x', o.re); }
    if (o.rh !== null) { mix(P.legR.hip.rotation, 'x', o.rh); mix(P.legR.knee.rotation, 'x', o.rk); }
    P.body.rotation.y = now ? o.yaw : 0; this.turned = true;
  }
}
