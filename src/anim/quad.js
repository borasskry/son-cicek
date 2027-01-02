// Four-legged animator for the Çakal (and anything else with its skeleton). No clips: the paws are planted by leg IK, so
// they never slide whatever the speed is, and the gait goes walk -> trot -> gallop with the spine flexing in between.
// Same state object as the two-legged animator (src/anim/humanoid.js).
const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ease = (r, dt) => 1 - Math.exp(-r * dt);
const wrap = (x) => x - Math.floor(x), ang = (y, z) => Math.atan2(z, y), near = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// order: back left, back right, front left, front right. phase offsets, share of the cycle on the ground
const WALK = [0, 0.5, 0.25, 0.75], TROT = [0, 0.5, 0.5, 1.0], GALLOP = [0, 0.14, 0.52, 0.66];
class Spring { constructor(k, d) { this.k = k; this.d = d; this.x = 0; this.v = 0; } step(to, dt) { const h = Math.min(dt, 0.033) / 2; for (let i = 0; i < 2; i++) { this.v += ((to - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; } kick(v) { this.v += v; } }

export class QuadAnimator {
  constructor(rig, cfg = {}) {
    this.rig = rig; this.cfg = cfg; const X = (this.X = rig.extra);
    this.legs = [['b', 'l'], ['b', 'r'], ['f', 'l'], ['f', 'r']].map(([k, s]) => {
      const up = X[k + 'up' + s], mid = X[k + 'mid' + s], low = X[k + 'low' + s], paw = X[k + 'paw' + s], top = k === 'f' ? X.chest : X.hips, v = (o) => [o.position.y, o.position.z];
      const a = v(up), e = v(mid), w = v(low), t = v(paw), rest = [top.position.y + a[0] + e[0] + w[0] + t[0], top.position.z + a[1] + e[1] + w[1] + t[1]];
      return { up, mid, low, paw, top, front: k === 'f', side: s === 'l' ? 1 : -1, a, e, w, t, rest, l1: Math.hypot(...e), l2: Math.hypot(...w), a1: ang(...e), a2: ang(...w), bend: Math.sign(near(ang(...w) - ang(...e))) || 1 };
    });
    this.rest = { hips: X.hips.position.clone(), chest: X.chest.position.clone() };
    this.t = Math.random() * 10; this.phase = Math.random(); this.speed = 0; this.steps = 0; this.v0 = 0; this.yaw0 = null; this.wMove = 0; this.wDead = 0; this.side = Math.random() < 0.5 ? 1 : -1; this.jaw = 0; this.lookY = 0; this.lookP = 0; this.blink = 0; this.nextBlink = 2; this.air = 0; this.first = true;
    this.hit = new Spring(190, 13); this.pit = new Spring(90, 10); this.rol = new Spring(90, 11); this.tail = [0, 1, 2, 3].map((i) => new Spring(120 - i * 18, 7)); this.tailP = new Spring(90, 7); this.squat = new Spring(230, 20);
  }
  update(dt, s) {
    const X = this.X, R = this.rig, k = R.k || 1, t = (this.t += dt), f = this.first;
    this.speed += (s.speed / k - this.speed) * (f ? 1 : ease(12, dt)); const v = this.speed, inv = 1 / Math.max(dt, 1e-3);
    const acc = clamp((v - this.v0) * inv, -25, 25); this.v0 = v; const yaw = R.root.rotation.y, dy = this.yaw0 === null ? 0 : near(yaw - this.yaw0); this.yaw0 = yaw; const spin = clamp(dy * inv, -9, 9);
    const ground = s.onGround !== false, down = s.dead || s.down ? 1 : s.getUp > 0 ? 1 - sm(0.15, 0.95, s.getUp) : 0;
    this.wDead += (down - this.wDead) * (s.getUp > 0 ? 1 : ease(s.dead ? 7 : 9, dt)); const wd = this.wDead;
    this.wMove += (sm(0.08, 0.7, v) * (ground ? 1 : 0) * (1 - down) - this.wMove) * ease(12, dt); const wm = this.wMove;
    if (s.hurt && !this.wasHurt) { this.hit.kick(9 * (this.side = -this.side)); this.squat.kick(2.4); } this.wasHurt = !!s.hurt; if (s.land) this.squat.kick(3 * s.land);

    // gait: cadence grows slower than speed, stride takes the rest
    const tr = sm(1.3, 2.4, v), ga = sm(3.4, 5.0, v), duty = mix(mix(0.66, 0.48, tr), 0.34, ga), freq = mix(mix(0.75 + v * 0.55, 1.15 + v * 0.34, tr), 1.5 + v * 0.17, ga), stride = Math.min(v * duty / freq, 0.86), ph0 = this.phase;
    this.phase = wrap(this.phase + dt * freq * (v > 0.05 ? 1 : 0)); if (v > 0.5 && ground && Math.floor(ph0 * 2) !== Math.floor(this.phase * 2)) this.steps++;
    const c = TAU * this.phase;

    // attack: coil, spring, bite
    const A = s.attack > 0 ? Math.min(1, s.attack) : 0, h = s.hitAt > 0 ? s.hitAt : 0.5, coil = A ? sm(0, h * 0.55, A) * (1 - sm(h * 0.68, h * 0.95, A)) : 0, leap = A ? sm(h * 0.68, h, A) * (1 - sm(h + 0.12, 0.98, A)) : 0, bite = A ? sm(h * 0.5, h * 0.85, A) * (1 - sm(h, h + 0.08, A)) : 0;
    this.air += ((ground ? 0 : 1) - this.air) * ease(14, dt); const air = Math.max(this.air, leap * 0.9), dg = s.dodge ? Math.sin(Math.PI * clamp(s.dodgeP ?? 0.5, 0, 1)) : 0, dgS = s.dodge === 'l' ? 1 : s.dodge === 'r' ? -1 : 0;
    const prowl = (s.gait === 'prowl' ? 1 : 0.4) * (1 - ga) * (1 - wd), stun = s.stunned ? 1 : 0;

    // body: bob, spine flex, lean
    const pit = this.pit.step(clamp(-acc * 0.008, -0.16, 0.16), dt), rol = this.rol.step(clamp(-spin * Math.min(1, v / 4) * 0.06, -0.38, 0.38), dt), ht = this.hit.step(0, dt), sq = this.squat.step(0, dt), breathe = Math.sin(t * 2.1) * 0.006 * (1 - wm);
    const bob = wm * (mix(0.012 * Math.cos(2 * c), 0.02 * Math.cos(2 * c + 1), tr) * (1 - ga) + ga * 0.055 * Math.sin(c + 2.2)), flex = ga * wm * Math.sin(c + 0.5);
    let y = breathe + bob - 0.035 * prowl - 0.13 * coil + 0.16 * leap - clamp(sq * 0.5, -0.05, 0.2) + 0.12 * dg - 0.05 * stun, z = -0.13 * coil + 0.10 * leap;
    const hp = X.hips, ch = X.chest, hy = this.rest.hips, cy = this.rest.chest, pc = pit + 0.16 * flex - 0.12 * coil * -1 - 0.34 * leap + 0.05 * prowl - this.air * 0.1, ph = pit - 0.30 * flex - 0.10 * coil - 0.20 * leap;
    const gap = -0.05 * Math.abs(flex) + 0.03 * leap, sway = wm * (1 - ga) * 0.05 * Math.sin(c);
    ch.position.set(0, cy.y + y - 0.07 * coil + 0.10 * leap + 0.035 * flex, cy.z + z + gap * 0.5); hp.position.set(0, hy.y + y + 0.02 * coil - 0.045 * flex, hy.z + z - gap * 0.5);
    ch.rotation.set(pc, sway + ht * 0.05 + stun * Math.sin(t * 2.3) * 0.12, -sway * 0.8 + ht * 0.1); hp.rotation.set(ph, -sway + -ht * 0.06, sway * 0.9 + ht * 0.05);

    // legs
    const gaitOf = (i) => mix(mix(WALK[i], TROT[i], tr), GALLOP[i], ga);
    this.legs.forEach((L, i) => {
      const p = wrap(this.phase - gaitOf(i) + 1), S = stride * wm, st = p < duty, u = st ? p / duty : (p - duty) / (1 - duty), e = u * u * (3 - 2 * u);
      let fz = st ? S * (0.5 - u) : S * (-0.5 + mix(u, e, 0.75)), lift = st ? 0 : Math.sin(Math.PI * Math.min(1, u * 1.08)) * wm * mix(0.085, 0.17, ga), curl = st ? 0 : Math.sin(Math.PI * clamp(u * 1.15, 0, 1)) * wm * mix(0.7, 1.15, ga);
      // standing: one paw shifts now and then
      if (wm < 0.9 && !A) { const q = wrap(t * 0.11 + i * 0.27), m = q < 0.06 ? Math.sin(q / 0.06 * Math.PI) : 0; lift += m * 0.04 * (1 - wm); curl += m * 0.4 * (1 - wm); }
      let py = L.rest[0] + lift, pz = L.rest[1] + fz + (L.front ? 0.10 * coil : -0.03 * coil);
      if (air > 0.01) { const ty = L.rest[0] + y + (L.front ? 0.20 : 0.10), tz = L.rest[1] + (L.front ? 0.30 : -0.30) * (leap > this.air * 0.5 ? 1 : 0.3); py = mix(py, ty, air); pz = mix(pz, tz, air); curl = mix(curl, L.front ? 0.2 : 0.9, air); }
      // into the frame of the girdle that carries the leg
      const T = L.top, th = T.rotation.x, dy2 = py - T.position.y, dz2 = pz - T.position.z, co = Math.cos(-th), sn = Math.sin(-th), ly = dy2 * co - dz2 * sn, lz = dy2 * sn + dz2 * co;
      const phi = (L.front ? 1 : -0.55) * curl * (L.front ? 1 : -1.6) - th * 0.6, cp = Math.cos(phi), sp = Math.sin(phi), wy = ly - (L.t[0] * cp - L.t[1] * sp) - L.a[0], wz = lz - (L.t[0] * sp + L.t[1] * cp) - L.a[1];
      const d = clamp(Math.hypot(wy, wz), Math.abs(L.l1 - L.l2) + 0.02, (L.l1 + L.l2) * 0.995), aim = ang(wy, wz), b1 = Math.acos(clamp((L.l1 * L.l1 + d * d - L.l2 * L.l2) / (2 * L.l1 * d), -1, 1)), b2 = Math.PI - Math.acos(clamp((L.l1 * L.l1 + L.l2 * L.l2 - d * d) / (2 * L.l1 * L.l2), -1, 1));
      let r1 = near(aim - L.bend * b1 - L.a1), r2 = near(aim - L.bend * b1 + L.bend * b2 - L.a2) - r1, r3 = phi - r1 - r2, r4 = curl * 0.5 - phi - th;
      if (wd > 0.01) { const j = Math.sin(i * 2.1), q = wd; r1 = mix(r1, (L.front ? -0.35 : 0.25) + j * 0.25, q); r2 = mix(r2, (L.front ? 0.5 : -0.4) - j * 0.2, q); r3 = mix(r3, L.front ? 0.3 : 0.5, q); r4 = mix(r4, 0.5, q); }
      L.up.rotation.set(r1, 0, L.side * (0.05 * coil + wd * 0.12) - T.rotation.z * 0.8 * (1 - wd)); L.mid.rotation.x = r2; L.low.rotation.x = r3; L.paw.rotation.x = r4;
    });

    // neck, head, jaw: low and level when stalking, stretched out at a gallop, thrown forward in the bite
    const lk = f ? 1 : ease(8, dt), free = 1 - wd; this.lookY += ((s.lookYaw || 0) * free - this.lookY) * lk; this.lookP += ((s.lookPitch || 0) * free - this.lookP) * lk; const scan = (1 - wm) * (1 - Math.max(coil, leap)) * free * Math.sin(t * 0.7) * Math.max(0, Math.sin(t * 0.23)) * 0.45;
    const nod = wm * (1 - ga) * 0.05 * Math.sin(2 * c + 0.6) - 0.16 * flex * 0.6, np = 0.22 * prowl + 0.34 * ga + 0.35 * coil + 0.25 * leap + nod + wd * 0.35 + stun * 0.35 - pc * 0.6;
    X.neck.rotation.set(np + this.lookP * 0.4, this.lookY * 0.45 + scan * 0.5 + ht * 0.12 + stun * Math.sin(t * 2.7) * 0.3, -rol * 0.3 + ht * 0.1); X.head.rotation.set(-np * 0.85 - pc * 0.4 + this.lookP * 0.6 - 0.25 * bite + 0.12 * coil + wd * 0.2, this.lookY * 0.5 + scan * 0.5, (s.tilt || 0) * 0.8 * free + ht * 0.15 + stun * Math.cos(t * 2.7) * 0.25);
    const jaw = bite * 0.75 + coil * 0.25 + wd * 0.3 + ga * 0.12 * (1 + Math.sin(t * 9)) + (s.hurt ? 0.5 : 0) + 0.03 * (1 + Math.sin(t * 3)) + (s.taunt ? 0.5 + 0.1 * Math.sin(t * 30) : 0); this.jaw += (jaw - this.jaw) * ease(30, dt); X.jaw.rotation.x = this.jaw;
    // tail follows the turn, one joint after the other
    const tp = this.tailP.step(-acc * 0.012 + flex * 0.35 + 0.35 * coil - 0.2 * leap - wd * 0.5 + prowl * 0.12, dt); let lead = clamp(-spin * 0.1, -0.6, 0.6) + Math.sin(t * (1.6 + wm * 3)) * mix(0.16, 0.08, ga) * (1 - wd);
    this.tail.forEach((sp, i) => { const x = sp.step(lead, dt); lead = x * 1.15; X['tail' + i]?.rotation.set(-tp * (0.5 + i * 0.12) * -1, x, 0); });

    // whole body: lean into turns, hop aside, topple over when it is done
    const bd = R.parts.body, lie = wd * 1.42 * this.side, roll = rol + dgS * -0.5 * dg; bd.rotation.set(0, 0, roll + lie); bd.position.set(Math.sin(lie) * 0.30 * k, wd * 0.06 * k + Math.sin(Math.PI * clamp(wd, 0, 1)) * 0.05 * k, 0);
    this.nextBlink -= dt; if (this.nextBlink < 0) { this.blink = 0.14; this.nextBlink = 2 + Math.random() * 4; } this.blink = Math.max(0, this.blink - dt); const ey = s.dead ? 0.12 : this.blink > 0 ? 0.15 : A ? 0.72 : 1; for (const g of R.parts.eyeGroups) g.scale.y += (ey - g.scale.y) * ease(30, dt);
    this.first = false;
  }
}

// Two-rotor drone: tilts the way it flies, bobs, kicks back when it fires, tumbles when it is hit
export class DroneAnimator {
  constructor(rig) { this.rig = rig; this.X = rig.extra; this.t = Math.random() * 10; this.r = 0; this.p0 = null; this.pitch = new Spring(60, 9); this.roll = new Spring(60, 9); this.hit = new Spring(150, 8); this.v = { x: 0, z: 0 }; this.ly = 0; this.lp = 0; this.steps = 0; this.spin = 1; }
  update(dt, s) {
    const X = this.X, R = this.rig, t = (this.t += dt), P = R.root.position, inv = 1 / Math.max(dt, 1e-3), k = ease(8, dt);
    const vx = this.p0 ? clamp((P.x - this.p0.x) * inv, -14, 14) : 0, vz = this.p0 ? clamp((P.z - this.p0.z) * inv, -14, 14) : 0; this.p0 = { x: P.x, z: P.z }; this.v.x += (vx - this.v.x) * k; this.v.z += (vz - this.v.z) * k;
    const a = R.root.rotation.y, fw = this.v.x * Math.sin(a) + this.v.z * Math.cos(a), sd = this.v.x * Math.cos(a) - this.v.z * Math.sin(a);
    if (s.hurt && !this.was) this.hit.kick(12); this.was = !!s.hurt; const h = this.hit.step(0, dt), A = s.attack > 0 ? s.attack : 0, at = s.hitAt > 0 ? s.hitAt : 0.34, wind = A ? sm(0, at, A) * (1 - sm(at, at + 0.1, A)) : 0, kick = A > at ? Math.exp(-(A - at) * 9) : 0;
    this.spin += ((s.dead ? 0.15 : 1) - this.spin) * ease(2, dt); this.r += dt * 46 * this.spin; if (X.rotorl) { X.rotorl.rotation.y = this.r; X.rotorr.rotation.y = -this.r * 1.07; }
    const b = X.body, st = s.stunned ? 1 : 0; b.rotation.set(this.pitch.step(clamp(fw * 0.06, -0.5, 0.5) - wind * 0.2 - kick * 0.35, dt) + Math.sin(t * 1.9) * 0.03 + h * 0.4, s.dead ? t * 7 : st * Math.sin(t * 5) * 0.5, this.roll.step(clamp(-sd * 0.07, -0.6, 0.6), dt) + Math.cos(t * 1.5) * 0.04 + h * 0.8 + (s.dead ? 0.6 : 0) + st * Math.sin(t * 7) * 0.3); b.position.set(Math.sin(t * 1.3) * 0.012, Math.sin(t * 2.4) * 0.025 + Math.sin(t * 31) * 0.0015, -kick * 0.08);
    this.ly += ((s.lookYaw || 0) - this.ly) * k; this.lp += ((s.lookPitch || 0) - this.lp) * k; X.head.rotation.set(this.lp - b.rotation.x * 0.7, this.ly + (A ? 0 : Math.sin(t * 0.8) * 0.3 * Math.max(0, Math.sin(t * 0.31))), 0);
  }
}
