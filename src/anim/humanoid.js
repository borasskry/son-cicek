// Animator for the two-legged robots. Hand-keyed clips (moves.js) give every motion its weight; on top of them a few
// springs and look-at turns react to what the body is doing: leaning into turns, recoiling from hits, a trailing
// antenna, eyelids, fingers. Driven by the same plain state object as before (numbers, strings, booleans only):
//   speed, onGround, vy, dash, attack 0..1, attackType, attackSide (+1 left), hitAt, land, slamDive, slamLand, flip,
//   guard, fidget, hurt, dead, kneel, lookYaw, lookPitch, tilt, gait ('prowl' | 'heavy' | 'charge')
//   block, blockHit, parry 0..1, dodge 'f'|'b'|'l'|'r' + dodgeP 0..1, strafe -1..1 (+ = left), stunned, down, getUp 0..1, taunt,
//   sneak, crawl, exhausted, interact 0..1, pickup 0..1, work, lie, search, cheer, wave, aim
import * as THREE from 'three';
import { B, HX, POSE, sample, blendPose, turn, twist, isUpper } from './moves.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

// clip, seconds: start, end of the wind-up, impact, end. hand: the side that strikes in the source clip (-1 right)
const ATK = {
  medium: {
    jab: { c: 'punch', t: [0.24, 0.36, 0.52, 0.98] }, heavy: { c: 'punch', t: [0.05, 0.38, 0.54, 1.12], amp: 1.5 }, hook: { c: 'sliceH', t: [0.06, 0.24, 0.38, 0.85] }, uppercut: { c: 'chop', t: [0.80, 0.72, 0.50, 0.30], rise: 1 },
    kick: { c: 'kick', t: [0.10, 0.25, 0.42, 0.88] }, spin: { c: 'spin', t: [0.25, 0.55, 0.86, 1.75] }, stab: { c: 'stab', t: [0.05, 0.28, 0.44, 1.2] }, chop: { c: 'chop', t: [0.15, 0.47, 0.67, 1.0] }, slash: { c: 'sliceD', t: [0.05, 0.34, 0.48, 0.9] },
    overhead: { c: 'chop2', t: [0.2, 0.58, 0.88, 1.5] }, slam: { c: 'chop2', t: [0.2, 0.58, 0.88, 1.5] }, lunge: { c: 'dualChop', t: [0.05, 0.46, 0.64, 1.15], low: 1 }, combo: { c: 'dualSlice', t: [0.1, 0.52, 0.68, 1.1] }, dual: { c: 'dualStab', t: [0.05, 0.28, 0.44, 1.2] },
    bash: { c: 'bash', t: [0.05, 0.3, 0.45, 0.95] }, throw: { c: 'throw', t: [0.15, 0.55, 0.73, 1.25], upper: 1 }, shoot: { c: 'shoot1', t: [0, 0.02, 0.08, 0.7], upper: 1 }, finisher: { c: 'jumpChop', t: [0.2, 0.52, 0.72, 1.2] }, cast: { c: 'raise', t: [0.1, 0.5, 0.8, 1.9], upper: 1 },
  },
  large: {
    jab: { c: 'punch', t: [0.2, 0.42, 0.58, 1.15] }, heavy: { c: 'punch', t: [0, 0.42, 0.58, 1.2], amp: 1.4 }, hook: { c: 'dualSlice', t: [0.05, 0.3, 0.45, 0.95] }, kick: { c: 'kick', t: [0.2, 0.55, 0.75, 1.5] }, slam: { c: 'slam2', t: [0.35, 0.95, 1.25, 2.4] }, overhead: { c: 'chop2', t: [0.1, 0.45, 0.65, 1.25] },
    chop: { c: 'chop2', t: [0.1, 0.45, 0.65, 1.25] }, smash: { c: 'smash', t: [0.5, 1.1, 1.4, 3.1] }, slash: { c: 'slash', t: [0.1, 0.45, 0.62, 1.35] }, stab: { c: 'stab', t: [0.1, 0.45, 0.6, 1.2] }, combo: { c: 'dualCombo', t: [0.05, 0.35, 0.5, 1.4] }, bash: { c: 'bash', t: [0.05, 0.3, 0.45, 0.95] },
    lunge: { c: 'punch', t: [0.2, 0.42, 0.58, 1.15], low: 1 }, shoot: { c: 'punch', t: [0.42, 0.42, 0.5, 0.9], upper: 1 }, throw: { c: 'slash', t: [0.1, 0.45, 0.62, 1.35], upper: 1 }, uppercut: { c: 'chop2', t: [0.75, 0.65, 0.45, 0.3], rise: 1 }, spin: { c: 'dualCombo', t: [0.05, 0.35, 0.5, 1.4] },
    // KOLOS: a string of three different sweeps (B comes from the other side), and a lump torn out of the paving, hoisted and thrown (k = clip time by progress)
    sweepA: { c: 'slash', t: [0.1, 0.45, 0.62, 1.35], amp: 1.5 }, sweepB: { c: 'dualSlice', t: [0.05, 0.3, 0.45, 0.95], amp: 1.3 }, sweepC: { c: 'dualCombo', t: [0.05, 0.35, 0.5, 1.4], amp: 1.4 },
    hurl: { c: 'slam2', t: [1.5, 0.75, 1.02, 1.0], k: [[0, 1.5], [0.17, 1.3], [0.36, 0.72], [0.42, 0.74], [0.5, 0.95], [0.62, 1.0], [1, 0.97]], fade: 0.24 },
  },
};
const ALIAS = { launcher: 'uppercut', backfist: 'hook', detonate: 'cast', sweep: 'hook' };

const _m = new THREE.Matrix4(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), V = (x, y, z) => new THREE.Vector3(x, y, z);
const REST = new THREE.Quaternion(), FRONT = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0))), SIDE = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)));
const _cx = V(0, 0, 0), _cy = V(0, 0, 0), _cz = V(0, 0, 0), _qa = [0, 0, 0, 1], _qb = new Float32Array(POSE), _qa4 = (b) => { for (let i = 0; i < 4; i++) _qb[b * 4 + i] = _qa[i]; return _qb; };
// each: [standing, fists up, running]
const CARRY = {
  cekic: { arm: [[0.25, -0.75, 0.45], [0.35, -0.6, 0.6]], fore: [[0.05, 0.75, 0.35], [0.1, 0.85, 0.3]], pole: [[-0.3, 0.3, 0.9]], hand: [[0.1, 0.8, -0.2]], weapon: [[0.25, 0.25, -0.95], [0.3, 0.6, -0.75], [0.3, 0.1, -0.95]] },
  kilic: { arm: [[0.35, -0.9, 0.1], [0.45, -0.7, 0.45], [0.4, -0.85, -0.1]], fore: [[0.2, -0.25, 0.9], [-0.1, 0.2, 0.95], [0.3, -0.1, 0.9]], pole: [[0, 1, 0.3]], hand: [[-0.2, -0.45, 0.85], [-0.45, 0, 0.85], [0.2, -0.4, 0.9]], weapon: [[0.15, 0.85, 0.5], [-0.25, 0.9, 0.4], [0.35, 0.75, -0.5]] },
  kalkan: { arm: [[0.5, -0.8, 0.25], [0.5, -0.6, 0.6], [0.5, -0.8, 0.1]], fore: [[0.05, -0.1, 1], [-0.5, 0.25, 0.85], [0.1, 0, 1]], pole: [[0, 1, 0]], hand: [[-0.9, 0.1, 0.35], [-0.95, 0.15, 0.1], [-0.6, 0, 0.7]], weapon: [[0, 1, 0.1]] },
  top: { right: 1, arm: [[0.3, -0.9, 0.05], [0.35, -0.7, 0.4]], fore: [[0.05, -0.25, 0.95], [-0.1, 0.05, 1]], pole: [[0, 1, 0.1]], hand: [[0, -0.2, 1], [-0.05, 0.02, 1]], weapon: [[0, 1, 0.1]] },
};
class Spring { constructor(k, d) { this.k = k; this.d = d; this.x = 0; this.v = 0; } step(to, dt) { const n = dt > 0.02 ? 2 : 1, h = dt / n; for (let i = 0; i < n; i++) { this.v += ((to - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; } kick(v) { this.v += v; } }

export class HumanoidAnimator {
  constructor(rig, cfg = {}) {
    this.rig = rig; this.cfg = cfg; this.body = rig.fit; this.rigName = cfg.rig || 'medium'; this.atkTable = ATK[this.rigName];
    this.style = { idle: 'idle', walk: 'walk', run: 'run', sprint: this.rigName === 'medium' ? 'sprint' : 'run', guard: 'guard', hunch: 0, ...(cfg.style || {}) };
    this.t = Math.random() * 10; this.phase = Math.random(); this.steps = 0; this.speed = 0; this.first = true;
    const P = () => new Float32Array(POSE); this.base = P(); this.a = P(); this.b = P(); this.act = P(); this.out = P(); this.from = P();
    this.wMove = 0; this.wRun = 0; this.wGuard = 0; this.wSpr = 0; this.wStr = 0;
    this.key = ''; this.upKey = ''; this.tL = 9; this.dL = 0.1; this.tU = 9; this.dU = 0.1; this.clipT = 0; this.upW = 0;
    this.spPitch = new Spring(90, 11); this.spRoll = new Spring(90, 11); this.hitP = new Spring(210, 15); this.hitY = new Spring(210, 15); this.sq = new Spring(260, 22); this.antX = new Spring(190, 5); this.antZ = new Spring(190, 5); this.headY = new Spring(120, 15);
    this.lookYaw = 0; this.lookPitch = 0; this.curl = 0.3; this.lid = 0; this.angry = 0; this.blink = 0; this.nextBlink = 2; this.yaw0 = null; this.v0 = 0; this.airT = 0; this.landT = 9; this.hurtT = 9; this.hurtS = 1; this.wasHurt = false; this.idleT = 0; this.deadT = 0;
  }
  clip(n, alt = 'idle') { return this.body.clip(n) || this.body.clip(alt) || this.body.clip('idle'); }

  // idle <-> walk <-> run, feet in phase, playback matched to the ground speed
  locomotion(dt, s) {
    const S = this.style, v = this.speed, scale = this.rig.k || 1, base = this.base;
    let idle = S.idle, walk = S.walk, run = S.run, spr = S.sprint;
    if (s.exhausted) { walk = this.body.has('walkTired') ? 'walkTired' : walk; run = walk; spr = walk; idle = this.body.has('zIdle') ? 'zIdle' : idle; }
    if (s.sneak) { idle = 'crouch'; walk = 'sneak'; run = 'crouch'; spr = 'crouch'; }
    if (s.crawl) { idle = walk = run = spr = 'crawl'; }
    const cw = this.clip(walk), cr = this.clip(run), cs = this.clip(spr);
    const vw = Math.max(0.5, Math.abs(cw.speed || 1)) * scale, vr = Math.max(1.2, Math.abs(cr.speed || 2.5)) * scale;
    this.wMove += ((s.onGround === false ? 0 : sm(0.12, Math.min(1.1, vw * 0.9), v)) - this.wMove) * ease(14, dt);
    this.wRun += (sm(vw * 1.25, vr * 0.95, v) - this.wRun) * ease(10, dt); this.wSpr += (sm(5.9, 6.7, v) - this.wSpr) * ease(8, dt);
    // one shared cycle: its length blends between the gaits, its rate follows the speed
    const dur = mix(cw.dur, cr.dur, this.wRun), nat = mix(vw, vr, this.wRun), rate = clamp(v / nat, s.crawl ? 0 : 0.55, this.cfg.maxRate || 1.7), ph0 = this.phase;
    this.phase += dt * rate / dur; const wrap = (x) => x - Math.floor(x);
    const pos = (c) => wrap(this.phase + (c.phase || 0)) * c.dur;
    if (v > 0.5 && s.onGround !== false) { const c0 = Math.floor(ph0 * 2 - 0.12), c1 = Math.floor(this.phase * 2 - 0.12); if (c0 !== c1) this.steps++; }
    const ci = this.clip(idle); sample(ci, s.crawl ? pos(ci) : this.t, base);
    // left alone: shifts its weight, looks around
    if (s.fidget && this.idleT > 5 && this.body.has('idle2')) { const c2 = this.clip('idle2'), f = (this.idleT - 5) % 12, k = sm(0, 0.6, f) * (1 - sm(c2.dur * 2 - 0.6, c2.dur * 2, f)); if (k > 0) { sample(c2, f, this.a); blendPose(base, base, this.a, k); } }
    if (this.wGuard > 0.01) { sample(this.clip(S.guard, 'idle'), this.t, this.a); blendPose(base, base, this.a, this.wGuard * (1 - this.wMove)); }
    if (this.wMove > 0.005) {
      const g = this.a; sample(cw, pos(cw), g);
      if (this.wRun > 0.01) { sample(cr, pos(cr), this.b); blendPose(g, g, this.b, this.wRun); }
      if (this.wSpr > 0.01) { sample(cs, pos(cs), this.b); blendPose(g, g, this.b, this.wSpr); }
      const st = this.wStr += ((s.strafe || 0) - this.wStr) * ease(9, dt);
      if (Math.abs(st) > 0.05 && this.body.has('strafeL')) { const c = this.clip(st > 0 ? 'strafeL' : 'strafeR'); sample(c, pos(c), this.b); blendPose(g, g, this.b, Math.min(1, Math.abs(st))); }
      if (s.back && this.body.has('back')) { const c = this.clip('back'); sample(c, pos(c), this.b); blendPose(g, g, this.b, 1); }
      // fists half up while running through a fight
      if (this.wGuard > 0.02) { sample(this.clip(S.guard), this.t, this.b); for (const k of [B.armL, B.foreL, B.armR, B.foreR, B.wristL, B.wristR]) { const i = k * 4; slerp1(g, i, this.b, 0.45 * this.wGuard); } }
      blendPose(base, base, g, this.wMove);
    }
  }

  // which full-body / upper-body motion is on: returns { key, c, t, mir, up, fade }
  pick(s, dt) {
    const c = (n, alt) => this.clip(n, alt), prog = (n, key, p, fade = 0.08, alt) => { const k = c(n, alt); return { key, c: k, t: clamp(p, 0, 1) * k.dur, fade }; }, run = (n, key, rate = 1, fade = 0.15, alt) => ({ key, c: c(n, alt), t: null, rate, fade });
    const M = this.rigName === 'medium';
    if (s.dead) { this.deadT += dt; return M ? run(this.style.death || (this.deathB ? 'deathB' : 'deathA'), 'dead', this.style.deathRate || (this.deathB ? 1.5 : 1), 0.08) : run('deathA', 'dead', 1.1, 0.1); }
    this.deadT = 0;
    if (s.getUp > 0) return M ? prog('standUp', 'getUp', s.getUp, 0.2) : { key: 'getUp', c: c('deathA'), t: (1 - s.getUp) * c('deathA').dur, fade: 0.2 };
    if (s.down) return { key: 'down', c: c('deathA'), t: 99, fade: 0.16 };
    if (s.lie) return run('lie', 'lie', 1, 0.4);
    if (s.sit) return run('sit', 'sit', 1, 0.4);
    if (s.kneel) return { key: 'kneel', c: c('pickup'), t: 0.56, fade: 0.45, legs: [c('crouch'), 0.72] };
    if (s.parry > 0) return prog('blockHit', 'parry', 0.1 + s.parry * 0.6, 0.04);
    if (s.attack > 0) {
      const ty = this.atkTable[s.attackType] ? s.attackType : ALIAS[s.attackType] && this.atkTable[ALIAS[s.attackType]] ? ALIAS[s.attackType] : 'jab', A = this.atkTable[ty], [t0, tw, ti, te] = A.t, pl = s.hitAt !== undefined && s.hitAt > 0;
      const g = pl ? s.hitAt * 0.42 : 0.34, h = pl ? s.hitAt : 0.5, a = Math.min(1, s.attack);
      let t = a < g ? mix(t0, tw, Math.sin(a / g * Math.PI / 2)) : a < h ? mix(tw, ti, ((a - g) / (h - g)) ** 1.7) : mix(ti, te, 1 - (1 - (a - h) / (1 - h)) ** 1.5);
      if (A.k) { let i = 0; while (i < A.k.length - 2 && a > A.k[i + 1][0]) i++; const [a0, v0] = A.k[i], [a1, v1] = A.k[i + 1]; t = mix(v0, v1, sm(a0, a1, a)); }
      if (s.attackType === 'shoot') t = pl || a > h ? mix(ti, te, a) : 0.02;
      if (s.slamDive) return { key: 'dive', c: c('jumpChop', 'slam2'), t: M ? 0.6 : 0.95, fade: 0.1 };
      this.atkOn = { A, k: a < g ? -sm(0, g, a) : sm(g, h, a) * (1 - sm(h + 0.15, 1, a)), type: ty };
      return { key: 'atk' + ty + (s.attackSide || 1) + (this.atkN || 0), c: c(A.c), t, mir: (s.attackSide || 1) > 0 && !this.rig.extra.shield, up: A.upper, fade: A.fade || (pl ? 0.055 : 0.13) };
    }
    if (s.slamLand > 0) return { key: 'slamLand', c: c('jumpChop', 'slam2'), t: M ? mix(1.15, 0.74, sm(0, 0.75, s.slamLand)) : 1.3, fade: 0.03 };
    if (s.dodge) { const n = { f: 'dodgeF', b: 'dodgeB', l: 'dodgeL', r: 'dodgeR' }[s.dodge] || 'dodgeF'; return prog(n, 'dodge' + s.dodge, s.dodgeP ?? 0.6, 0.06); }
    if (s.dash) return { key: 'dash', c: c('dodgeF'), t: 0.3, fade: 0.06 };
    if (s.stunned) return run(M ? 'zIdle' : 'idle2', 'stun', 1.6, 0.18);
    if (s.onGround === false) { this.airT += dt; return M ? ((s.vy ?? 0) > 1.5 && this.airT < 0.3 ? { key: 'jump', c: c('jumpUp'), t: 0.36 + this.airT * 0.8, fade: 0.07 } : run('fall', 'fall', 1, 0.2)) : { key: 'jump', c: c('dodgeB'), t: 0.2, fade: 0.1 }; }
    this.airT = 0;
    if (this.landT < 0.3 && this.wMove < 0.5 && M && this.landK > 0.35) return { key: 'land', c: c('land'), t: 0.1 + this.landT * 1.3, fade: 0.05 };
    if (this.hurtT < 0.42 && !s.block) return { key: 'hurt' + this.hurtN, c: c(this.hurtBig ? 'hitB' : 'hitA', 'hitA'), t: 0.06 + this.hurtT * 1.35, up: this.wMove > 0.4, mir: this.hurtS > 0, fade: 0.045 };
    if (s.blockHit) return run('blockHit', 'blockHit', 1.3, 0.04);
    if (s.block) return { ...run('block', 'block', 1, 0.09), up: this.wMove > 0.3 };
    if (s.interact > 0) return prog('interact', 'interact', s.interact, 0.15);
    if (s.pickup > 0) return prog('pickup', 'pickup', s.pickup, 0.15);
    if (s.work) return run('work', 'work', 1, 0.25);
    if (s.taunt) return run('taunt', 'taunt', 1, 0.12);
    if (s.cheer) return run('cheer', 'cheer', 1, 0.2);
    if (s.wave) return { ...run('wave', 'wave', 1, 0.2), up: true };
    if (s.aim) return { ...run('aim1', 'aim', 1, 0.12, 'guard'), up: true, mir: s.attackSide > 0 };
    return null;
  }

  update(dt, s) {
    const R = this.rig, out = this.out, f = this.first; this.t += dt; const t = this.t, M = this.rigName === 'medium', inv = 1 / Math.max(dt, 1e-3);
    this.speed += (s.speed - this.speed) * (f ? 1 : ease(13, dt)); const v = this.speed;
    const acc = clamp((v - this.v0) * inv, -22, 22); this.v0 = v;
    const yaw = R.root.rotation.y; let dy = this.yaw0 === null ? 0 : yaw - this.yaw0; this.yaw0 = yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const spin = clamp(dy * inv, -9, 9);
    this.wGuard += ((s.guard && !s.dead ? 1 : 0) - this.wGuard) * ease(8, dt);
    this.idleT = v > 0.2 || s.guard || s.attack > 0 || s.onGround === false ? 0 : this.idleT + dt;
    if (s.land) { this.landT = 0; this.landK = s.land; this.sq.kick(-s.land * 3.2); } this.landT += dt;
    if (s.hurt && !this.wasHurt) { this.hurtT = 0; this.hurtS = -this.hurtS; this.hurtN = (this.hurtN || 0) + 1; this.hurtBig = Math.random() < 0.6; this.hitP.kick(-5.5); this.hitY.kick(this.hurtS * 6); this.antX.kick(9); } this.wasHurt = !!s.hurt; this.hurtT += dt;
    if (s.attack > 0 && !(this.lastA > 0 && s.attack >= this.lastA - 1e-4)) this.atkN = (this.atkN || 0) + 1; this.lastA = s.attack;
    if (s.dead && !this.deadT) this.deathB = Math.random() < (this.cfg.deathB ?? 0.5);

    this.locomotion(dt, s);
    this.atkOn = null; const p = this.pick(s, dt), key = p && !p.up ? p.key : '', upKey = p ? p.key : '';
    // a change of motion fades from the exact pose the body is in
    if (f) { this.key = key; this.upKey = upKey; this.tL = this.tU = 9; this.clipT = 0; }
    if (key !== this.key) { copyPart(this.from, out, false); this.tL = 0; this.dL = p && !p.up ? p.fade : this.outFade || 0.16; this.key = key; }
    if (upKey !== this.upKey) { copyPart(this.from, out, true); this.tU = 0; this.dU = p ? p.fade : this.outFade || 0.16; this.upKey = upKey; this.clipT = 0; }
    this.outFade = p && (p.key === 'kneel' || p.key === 'lie') ? 0.5 : 0.16;
    this.clipT += dt * (p?.rate || 1);
    if (p) {
      sample(p.c, p.t ?? this.clipT, this.act, p.mir);
      if (p.up) { for (let b = 0; b < 20; b++) { const src = isUpper(b) ? this.act : this.base; for (let i = b * 4; i < b * 4 + 4; i++) out[i] = src[i]; } for (let i = HX; i < POSE; i++) out[i] = this.base[i]; } else out.set(this.act);
      if (p.legs && M) { // down on one knee: legs of the crouched walk, the free hand rests on the front thigh
        sample(p.legs[0], p.legs[1], this.b); for (let b = 0; b < 20; b++) if (!isUpper(b) && b !== B.head) for (let i = b * 4; i < b * 4 + 4; i++) out[i] = this.b[i]; for (let i = HX; i < POSE; i++) out[i] = this.b[i];
        sample(this.clip('idle'), t, this.b); for (let i = B.armL * 4; i < B.armL * 4 + 16; i++) out[i] = this.b[i]; turn(out, B.armL, -0.75, 0, -0.05); twist(out, B.foreL, 0, 0, 0.35); this.squash(out, 0.22);
      }
    } else out.set(this.base);

    // ---- layered reactions, before the fade so they never snap
    if (R.armed && M) this.carry(out, dt, s, p);
    const act = !!p && !p.up, loose = act && s.attack > 0 ? 0.35 : act ? 0.15 : 1;
    const A = this.atkOn; if (A) {
      const k = A.k, sd = s.attackSide || 1, amp = A.A.amp || 1;
      if (amp > 1) { turn(out, B.spine, 0.18 * (amp - 1) * 2 * Math.max(0, k), -sd * 0.35 * k * (amp - 1) * 2, 0); }
      if (A.A.rise) { turn(out, B.spine, k < 0 ? -0.35 * k : -0.3 * k, sd * (k < 0 ? -0.5 * k : -0.45 * k), 0); out[HX + 1] += 0.10 * Math.max(0, k) * this.body.scale; }
      if (A.A.low) { turn(out, B.hips, 0.35 * Math.abs(k), 0, 0); turn(out, B.head, -0.4 * Math.abs(k), 0, 0); }
      if (s.lunging) turn(out, B.hips, 0.22 * Math.max(0, k), 0, 0);
    }
    if (s.gait === 'charge') { turn(out, B.spine, 0.55, 0.35, 0); turn(out, B.head, -0.45, -0.3, 0); }
    const H = this.style.hunch; if (H && !s.dead) { turn(out, B.chest, H, 0, 0); turn(out, B.head, -H * 0.8, 0, 0); }
    if (s.exhausted && !act) { const w = Math.sin(t * 1.9); turn(out, B.chest, 0.22 + w * 0.05, 0, Math.sin(t * 0.9) * 0.06); turn(out, B.head, 0.25, 0, Math.sin(t * 0.8) * 0.12); }
    if (s.stunned) { turn(out, B.chest, 0.12, Math.sin(t * 2.1) * 0.18, Math.cos(t * 2.1) * 0.12); turn(out, B.head, Math.cos(t * 4.2) * 0.22, 0, Math.sin(t * 4.2) * 0.3); }
    if (s.kneel) { turn(out, B.chest, Math.sin(t * 1.3) * 0.015, 0, 0); turn(out, s.kneelSide > 0 ? B.armL : B.armR, 0, 0, Math.sin(t * 1.1) * 0.03); }
    if (s.search) { turn(out, B.chest, 0.1, Math.sin(t * 0.9) * 0.4, 0); turn(out, B.head, 0.05, Math.sin(t * 0.9 + 0.7) * 0.5, 0); }
    // sway: the torso lags behind the feet, leans into a run and into turns
    const pit = this.spPitch.step(clamp(acc * 0.016, -0.3, 0.26) + 0.035 * this.wRun + 0.06 * this.wSpr, dt), rol = this.spRoll.step(clamp(spin * Math.min(1, v / 4) * 0.055, -0.34, 0.34), dt);
    turn(out, B.hips, pit * 0.35 * loose, 0, -rol * 0.45 * loose); turn(out, B.chest, pit * 0.5 * loose, 0, -rol * 0.3 * loose); turn(out, B.head, -pit * 0.5 * loose, 0, rol * 0.55 * loose);
    const hp = this.hitP.step(0, dt), hy = this.hitY.step(0, dt); turn(out, B.chest, hp * 0.5, hy * 0.35, hy * 0.12); turn(out, B.head, hp * 0.7, hy * 0.4, hy * 0.25);
    const sq = this.sq.step(0, dt); if (!act || s.onGround !== false) this.squash(out, clamp(-sq * (1 - this.wMove * 0.4), -0.1, 0.5));
    // head: look, with a little overshoot
    const lk = f ? 1 : ease(9, dt), free = s.dead || s.down || s.lie || s.getUp > 0 ? 0 : act && !s.kneel ? 0.4 : 1;
    this.lookYaw += ((s.lookYaw || 0) * free - this.lookYaw) * lk; this.lookPitch += ((s.lookPitch || 0) * free - this.lookPitch) * lk; const lag = this.headY.step(clamp(-spin * 0.035, -0.3, 0.3), dt) * free;
    turn(out, B.chest, this.lookPitch * 0.2, this.lookYaw * 0.3, 0); turn(out, B.head, this.lookPitch * 0.8, this.lookYaw * 0.65 + lag, (s.tilt || 0) * free);

    // ---- fade from the previous motion
    this.tL += dt; this.tU += dt; const kl = sm(0, 1, this.tL / this.dL), ku = sm(0, 1, this.tU / this.dU);
    if (kl < 1 || ku < 1) fadePart(out, this.from, kl, ku);
    const bones = R.bones; for (let b = 0; b < 20; b++) bones[b].quaternion.fromArray(out, b * 4);
    const r0 = this.body.rest[0]; bones[0].position.set(out[HX], r0.y + out[HX + 1], out[HX + 2]);

    // ---- whole body: somersault about the waist
    const Bd = R.parts.body, fl = s.flip > 0 ? sm(0, 1, s.flip) * Math.PI * 2 : 0, Hh = fl ? r0.y * 1.15 : 0; Bd.rotation.x = fl; Bd.position.y = Hh * (1 - Math.cos(fl)); Bd.position.z = -Hh * Math.sin(fl);
    if (fl) { const q = Math.sin(Math.PI * s.flip); this.tuck(q); }

    // ---- fingers, antenna, eyelids
    const X = R.extra, fist = s.attack > 0 && !/shoot|throw|cast|lunge/.test(s.attackType) ? 1 : s.block || s.slamLand > 0 ? 1 : this.wGuard > 0.5 ? 0.85 : s.onGround === false ? 0.05 : s.kneel ? 0.12 : mix(0.3, 0.6, this.wRun) + Math.sin(t * 1.3) * 0.05;
    this.curl += (fist - this.curl) * ease(18, dt);
    for (const sd of [1, -1]) { const L = sd > 0 ? 'l' : 'r', c = this.curl * 1.45 * sd; if (X['fing' + L]) X['fing' + L].rotation.z = -c; if (X['ftip' + L]) X['ftip' + L].rotation.z = -c * 1.05; if (X['thumb' + L]) { X['thumb' + L].rotation.y = sd * this.curl * 0.7; X['thumb' + L].rotation.z = -sd * this.curl * 0.5; } }
    if (X.ant) { X.ant.rotation.x = this.antX.step(-pit * 1.5 - hp + (s.land ? 1 : 0), dt) * 0.8; X.ant.rotation.z = this.antZ.step(rol * 1.4 + lag, dt); }
    this.face(dt, s);
    if (X.shield) this.shieldArm(dt, s);
    this.trail(dt, pit, rol + lag, act); this.first = false;
  }
  // a weapon in the hand (rig.armed, see game/weapons.js) is held, not dragged: hammer on the shoulder, blade raised, disc
  // before the chest, cannon level. Directions are in the body's frame for the left arm: +x outwards, +y up, +z forward.
  carry(o, dt, s, p) {
    const R = this.rig, C = CARRY[R.armed.id], off = !C || !R.armed.mesh.visible || p || s.attack > 0 || s.dead ? 0 : 1; this.cw = (this.cw || 0) + (off - (this.cw || 0)) * (off ? ease(9, dt) : 1); if (this.cw < 0.01) return;
    const bones = R.bones, sd = C.right ? -1 : 1, b0 = C.right ? B.armR : B.armL, run = this.wMove, g = this.wGuard * (1 - run), sw = Math.sin(this.phase * 12.566) * run;
    if (!this.bindW) { // turn of every bone in the bind pose, seen from the body
      const sk = []; R.model.traverse((m) => m.isSkinnedMesh && sk.push(m.skeleton)); this.bindW = bones.map((b) => { for (const k of sk) { const i = k.bones.indexOf(b); if (i >= 0) return new THREE.Quaternion().setFromRotationMatrix(_m.extractRotation(k.boneInverses[i])).invert(); } return null; });
    }
    const par = _q2.identity(); for (const b of [B.hips, B.spine, B.chest]) par.multiply(_q3.fromArray(o, b * 4));
    const dir = (k, out) => { const a = C[k][0], c = C[k][1] || a, d = C[k][2] || a; return out.set((a[0] + (c[0] - a[0]) * g + (d[0] - a[0]) * run) * sd, a[1] + (c[1] - a[1]) * g + (d[1] - a[1]) * run + sw * 0.07, a[2] + (c[2] - a[2]) * g + (d[2] - a[2]) * run).normalize(); };
    const limb = dir; for (const [b, k, n] of [[b0, 'arm', 'pole'], [b0 + 1, 'fore', 'pole'], [b0 + 3, 'hand', 'weapon']]) {
      if (!this.bindW[b]) return; const x = limb(k, _cx).multiplyScalar(sd), z = limb(n, _cz); _cy.crossVectors(z, x).normalize(); z.crossVectors(x, _cy); // rest pose: arm along x, palm down, z forward
      if (b === b0 + 3) { par.multiply(_q3.fromArray(o, (b0 + 2) * 4)); }
      const W = _q3.setFromRotationMatrix(_m.makeBasis(x, _cy, z)).multiply(this.bindW[b]); _q4.copy(par).invert().multiply(W).toArray(_qa); slerp1(o, b * 4, _qa4(b), this.cw); par.multiply(_q4.fromArray(o, b * 4));
    }
  }
  // a carried shield: square in front of the body while guarding, upright at the side otherwise, loose when beaten
  shieldArm(dt, s) {
    const X = this.rig.extra, sh = X.shield, m = this.rig.parts.body; if (!this.sh0) { this.sh0 = sh.position.clone(); this.shW = 0; }
    const bash = s.attack > 0 ? 1 : 0; this.shW += ((s.block || s.blockHit || bash ? 1 : 0) - this.shW) * ease(s.stunned ? 5 : 12, dt); const w = this.shW, limp = s.dead || s.down || s.stunned ? 1 : 0; this.shL = (this.shL || 0) + (limp - (this.shL || 0)) * ease(7, dt);
    m.updateWorldMatrix(true, false); sh.parent.updateWorldMatrix(true, false); _m.copy(sh.parent.matrixWorld).invert().multiply(m.matrixWorld);          // body space -> forearm space
    _q2.setFromRotationMatrix(_m); _q3.copy(SIDE).slerp(FRONT, w); const k = this.rig.k || 1, push = this.atkOn ? 0.26 * Math.max(0, this.atkOn.k) - 0.08 * Math.max(0, -this.atkOn.k) : 0;
    _q3.premultiply(_q4.setFromEuler(_e.set(-0.06 * w + this.hitP.x * 0.5, this.hitY.x * 0.3, 0))); _q3.premultiply(_q2); sh.quaternion.copy(REST).slerp(_q3, 1 - this.shL * 0.85);
    _v.set(0.10 * k, (this.body.rest[0].y * 1.42 + 0.02 * Math.sin(this.t * 2)) * k, (0.58 + push) * k).applyMatrix4(_m); sh.position.copy(this.sh0).lerp(_v, w * (1 - this.shL));
  }
  // things that hang: a scarf streams behind, a lantern swings
  trail(dt, pit, sway) {
    const X = this.rig.extra, t = this.t, v = this.speed;
    if (X.scarf0) { this.sc ||= [0, 1, 2, 3].map((i) => new Spring(70 - i * 9, 6)); this.sx ||= [0, 1, 2, 3].map((i) => new Spring(70 - i * 9, 6)); const lift = clamp(v * 0.17, 0, 1.05) + this.hitP.x * 0.5 - clamp((this.vyS || 0) * 0.06, -0.5, 0.5); let a = lift, b = -sway * 1.6;
      for (let i = 0; i < 4; i++) { const w = Math.sin(t * (3 + v * 1.5) - i * 1.1) * (0.05 + Math.min(0.16, v * 0.03)) * (0.5 + i * 0.3); a = this.sc[i].step(a, dt); b = this.sx[i].step(b, dt); X['scarf' + i].rotation.set((i ? a * 0.16 : a * 0.75) + w, 0, b * 0.35 + w * 0.4); } }
    if (X.lamp) { this.lx ||= new Spring(55, 2.2); this.lz ||= new Spring(55, 2.2); X.lamp.rotation.set(this.lx.step(clamp(-pit * 3 + Math.sin(this.phase * 12.566) * 0.25 * this.wMove, -0.9, 0.9), dt), 0, this.lz.step(clamp(sway * 2 + Math.sin(this.phase * 6.283) * 0.2 * this.wMove, -0.9, 0.9), dt)); }
  }
  // knees give, hips drop by the same amount
  squash(o, k) { if (Math.abs(k) < 0.004) return; const a = k * 1.5; turn(o, B.legL, -a, 0, 0); turn(o, B.legR, -a, 0, 0); twist(o, B.shinL, a * 2, 0, 0); twist(o, B.shinR, a * 2, 0, 0); twist(o, B.footL, -a, 0, 0); twist(o, B.footR, -a, 0, 0); turn(o, B.chest, k * 0.5, 0, 0); o[HX + 1] -= (1 - Math.cos(a)) * this.body.src.leg * this.body.scale; }
  tuck(k) { const b = this.rig.bones; for (const [u, l] of [[B.legL, B.shinL], [B.legR, B.shinR]]) { b[u].rotateX(1.5 * k); b[l].rotateX(1.9 * k); } b[B.chest].rotateX(0.5 * k); b[B.head].rotateX(0.4 * k); }
  face(dt, s) {
    const X = this.rig.extra; this.nextBlink -= dt; if (this.nextBlink < 0) { this.blink = 0.15; this.nextBlink = Math.random() < 0.2 ? 0.25 : 2 + Math.random() * 3.5; } this.blink = Math.max(0, this.blink - dt);
    const mad = s.attack > 0 || s.block ? 1 : this.wGuard * 0.7, want = s.dead ? 1.25 : this.hurtT < 0.2 ? 0.95 : s.exhausted ? 0.6 : s.kneel ? 0.16 : s.stunned ? 0.5 + Math.sin(this.t * 5) * 0.25 : mad * 0.3 + (this.cfg.lid || 0);
    this.lid += (want - this.lid) * ease(20, dt); this.angry += (mad - this.angry) * ease(14, dt);
    const c = Math.max(this.lid, this.blink > 0 ? 1.25 * (1 - Math.abs(this.blink - 0.075) / 0.075) : 0);
    if (X.lidl) { X.lidl.rotation.set(c, 0, -0.28 * this.angry + (s.exhausted ? 0.2 : 0)); X.lidr.rotation.set(c + (s.stunned ? 0.3 : 0), 0, 0.28 * this.angry - (s.exhausted ? 0.2 : 0)); }
    else { const e = this.blink > 0 ? Math.max(0.1, Math.abs(this.blink - 0.07) / 0.07) : 1; for (const g of this.rig.parts.eyeGroups) g.scale.y = e * (s.dead ? 0.15 : 1); }
  }
}
function slerp1(o, i, b, t) { const d = o[i] * b[i] + o[i + 1] * b[i + 1] + o[i + 2] * b[i + 2] + o[i + 3] * b[i + 3], u = d < 0 ? -t : t; let l = 0; for (let j = i; j < i + 4; j++) { o[j] = o[j] * (1 - t) + b[j] * u; l += o[j] * o[j]; } l = 1 / Math.sqrt(l); for (let j = i; j < i + 4; j++) o[j] *= l; }
function copyPart(to, from, upper) { for (let b = 0; b < 20; b++) if (isUpper(b) === upper) for (let i = b * 4; i < b * 4 + 4; i++) to[i] = from[i]; if (!upper) for (let i = HX; i < POSE; i++) to[i] = from[i]; }
function fadePart(o, from, kl, ku) { for (let b = 0; b < 20; b++) { const k = isUpper(b) ? ku : kl; if (k < 1) slerp1(o, b * 4, from, 1 - k); } if (kl < 1) for (let i = HX; i < POSE; i++) o[i] = from[i] + (o[i] - from[i]) * kl; }
