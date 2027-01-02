// Movement library: hand-keyed clips (KayKit Character Animations, CC0) resampled to 30 fps by tools/anim/build-moves.py.
// A pose is a flat Float32Array: 20 local bone quaternions + the hips offset (x, y, z). Body re-grounds every clip on a
// robot of any shape: the lowest point of ours touches the ground exactly when the lowest point of the source did.
import * as THREE from 'three';
import { assetUrl } from '../gfx/asseturl.js';

let lib = null, pending = null;
export const HX = 80, POSE = 83; // hips offset index, pose length
export const B = { hips: 0, spine: 1, chest: 2, head: 3, armL: 4, foreL: 5, wristL: 6, handL: 7, legL: 8, shinL: 9, footL: 10, toesL: 11, armR: 12, foreR: 13, wristR: 14, handR: 15, legR: 16, shinR: 17, footR: 18, toesR: 19 };
const SWAP = [0, 1, 2, 3, 12, 13, 14, 15, 16, 17, 18, 19, 4, 5, 6, 7, 8, 9, 10, 11];
export const isUpper = (b) => (b >= 1 && b <= 7) || (b >= 12 && b <= 15);

export function loadMoves(path = 'models/moves.bin') {
  return pending || (pending = (async () => {
    try {
      const r = await fetch(assetUrl(path)); if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
      lib = { ...head, data: new Int16Array(buf, 4 + n) };
    } catch (e) { console.warn('[moves] hareket kütüphanesi yüklenemedi, prosedürel robotlar kullanılacak:', e?.message || e); }
    return lib;
  })());
}
export const movesReady = () => !!lib;

const qm = (o, i, ax, ay, az, aw, bx, by, bz, bw) => { o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx; o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz; };
// out = normalized lerp of two quaternions
export function nlerpAt(o, i, a, ai, b, bi, t) {
  const d = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3], s = d < 0 ? -t : t, u = 1 - t;
  const x = a[ai] * u + b[bi] * s, y = a[ai + 1] * u + b[bi + 1] * s, z = a[ai + 2] * u + b[bi + 2] * s, w = a[ai + 3] * u + b[bi + 3] * s, l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
  o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l;
}
export function blendPose(o, a, b, t) { if (t <= 0) { if (o !== a) o.set(a); return; } if (t >= 1) { if (o !== b) o.set(b); return; } for (let i = 0; i < 80; i += 4) nlerpAt(o, i, a, i, b, i, t); for (let i = HX; i < POSE; i++) o[i] = a[i] + (b[i] - a[i]) * t; }
// rotate bone b by a small euler in its parent's frame (pre) — torso bones share the body's axes, so x = pitch, y = yaw, z = roll
const _e = new THREE.Euler(), _q = new THREE.Quaternion();
export function turn(p, b, x, y, z) { _q.setFromEuler(_e.set(x, y, z)); const i = b * 4; qm(p, i, _q.x, _q.y, _q.z, _q.w, p[i], p[i + 1], p[i + 2], p[i + 3]); }
// … or in the bone's own frame (post)
export function twist(p, b, x, y, z) { _q.setFromEuler(_e.set(x, y, z)); const i = b * 4; qm(p, i, p[i], p[i + 1], p[i + 2], p[i + 3], _q.x, _q.y, _q.z, _q.w); }

const [_u, _s, _f, _w] = [0, 0, 0, 0].map(() => new THREE.Quaternion()), [_t, _v, _a, _c, _x] = [0, 0, 0, 0, 0].map(() => new THREE.Vector3());
const DIRS = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) DIRS.push(new THREE.Vector3(x, y, z).normalize());

// The proportions of one character file: where its bones sit and how far its armour reaches
export class Body {
  constructor(rig, bones, geometry, skinBones) {
    this.src = lib.rigs[rig]; this.bones = bones; this.cache = new Map();
    this.rest = bones.map((b) => b.position.clone()); this.parent = bones.map((b) => bones.indexOf(b.parent));
    this.scale = (this.rest[B.shinL].length() + this.rest[B.footL].length()) / this.src.leg;
    // support points per bone (bone space)
    this.pts = bones.map(() => []);
    const pos = geometry.attributes.position, ji = geometry.attributes.skinIndex, v = new THREE.Vector3(), map = skinBones.map((b) => { let o = b; while (o && bones.indexOf(o) < 0) o = o.parent; return bones.indexOf(o); });
    const best = bones.map(() => DIRS.map(() => [-1e9, null])), invB = bones.map((b) => b.matrixWorld.clone().invert());
    for (let i = 0; i < pos.count; i += 1) { const k = map[ji.getX(i)]; if (k < 0) continue; v.fromBufferAttribute(pos, i).applyMatrix4(invB[k]); DIRS.forEach((d, n) => { const q = d.dot(v); if (q > best[k][n][0]) best[k][n] = [q, v.clone()]; }); }
    best.forEach((l, k) => { const seen = new Set(); for (const [, p] of l) if (p) { const id = p.toArray().map((x) => x.toFixed(3)).join(); if (!seen.has(id)) { seen.add(id); this.pts[k].push(p); } } });
    this.W = bones.map(() => new THREE.Matrix4()); this.low0 = 0;
  }
  has(name) { return !!this.src.clips[name]; }
  // lowest point / bone matrices of a pose (hips at rest height + offset y)
  lowest(p, hy) {
    let low = 1e9; const W = this.W, q = _q, t = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    for (let b = 0; b < 20; b++) {
      q.set(p[b * 4], p[b * 4 + 1], p[b * 4 + 2], p[b * 4 + 3]); t.copy(this.rest[b]); if (b === 0) t.set(p[HX], this.rest[0].y + hy, p[HX + 2]);
      W[b].compose(t, q, s); if (this.parent[b] >= 0) W[b].premultiply(W[this.parent[b]]);
      for (const c of this.pts[b]) { v.copy(c).applyMatrix4(W[b]); if (v.y < low) low = v.y; }
    }
    return low;
  }
  // same rotations on longer shins would lift a foot off the floor: put each ankle where the source had it (scaled to
  // our leg length) by bending the knee in its own plane, and keep the foot's angle
  solveLegs(p) {
    const L = this.src.legs; if (!L) return;
    for (let s = 0; s < 2; s++) {
      const u = s ? B.legR : B.legL, a = this.rest[u + 1], b = this.rest[u + 2], qu = _u.fromArray(p, u * 4), qs = _s.fromArray(p, u * 4 + 4), qf = _f.fromArray(p, u * 4 + 8);
      const T = _t.fromArray(L[s][2]).applyQuaternion(qs).add(_v.fromArray(L[s][1])).applyQuaternion(qu).multiplyScalar(this.scale);
      const la = a.length(), lb = b.length(), d = Math.min(T.length(), (la + lb) * 0.999), ws = _w.copy(qu).multiply(qs), wf = qf.premultiply(ws);
      const A = _a.copy(a).applyQuaternion(qu), C = _c.copy(b).applyQuaternion(ws), ax = _x.crossVectors(A, C); if (ax.length() < 0.03 * la * lb) ax.set(1, 0, 0).applyQuaternion(ws); ax.normalize();
      const cur = A.angleTo(C), want = Math.PI - Math.acos(Math.max(-1, Math.min(1, (la * la + lb * lb - d * d) / (2 * la * lb))));
      const r = _q.setFromAxisAngle(ax, want - cur); ws.premultiply(r); C.applyQuaternion(r).add(A);
      r.setFromUnitVectors(C.normalize(), T.normalize()); qu.premultiply(r); ws.premultiply(r);
      qs.copy(qu).invert().multiply(ws); qf.premultiply(ws.invert()); qu.toArray(p, u * 4); qs.toArray(p, u * 4 + 4); qf.toArray(p, u * 4 + 8);
    }
  }
  clip(name) {
    let c = this.cache.get(name); if (c) return c;
    const e = this.src.clips[name]; if (!e) return null;
    const [off, n, loop] = e, D = lib.data, S = 84, out = new Float32Array(n * POSE), k = this.scale / 8000, p = new Float32Array(POSE), fl = [], fr = [];
    for (let f = 0; f < n; f++) {
      const o = off + f * S; for (let i = 0; i < 80; i++) p[i] = D[o + i] / 32767;
      p[HX] = D[o + 80] * k; p[HX + 1] = D[o + 81] * k; p[HX + 2] = D[o + 82] * k;
      this.solveLegs(p);
      const want = Math.max(0, D[o + 83] * k); p[HX + 1] += want - this.lowest(p, p[HX + 1]);
      out.set(p, f * POSE);
      fl.push(this.W[B.footL].elements[14], this.W[B.footL].elements[13]); fr.push(this.W[B.footR].elements[14], this.W[B.footR].elements[13]);
    }
    c = { name, n, loop: !!loop, dur: Math.max(1e-3, (n - 1) / 30), data: out };
    // gait facts: phase where the left foot is furthest forward, ground speed of the planted foot
    if (loop && n > 8) {
      let bi = 0, sp = 0, sn = 0; const lo = Math.min(...fl.filter((_, i) => i & 1), ...fr.filter((_, i) => i & 1)) + 0.035 * this.scale;
      for (let f = 0; f < n - 1; f++) { if (fl[f * 2] > fl[bi * 2]) bi = f; for (const a of [fl, fr]) if (a[f * 2 + 1] < lo && a[f * 2 + 3] < lo) { const d = (a[f * 2] - a[f * 2 + 2]) * 30; if (d > 0.05) { sp += d; sn++; } } }
      c.phase = bi / (n - 1); c.speed = sn ? sp / sn : 0;
    }
    this.cache.set(name, c); return c;
  }
}
// pose of `clip` at t seconds (looped or clamped), optionally mirrored left <-> right
const _m = new Float32Array(POSE);
export function sample(clip, t, out, mirror = false) {
  const n = clip.n, d = clip.data; let f = t * 30;
  if (clip.loop && n > 1) { f %= n - 1; if (f < 0) f += n - 1; } else f = Math.min(n - 1, Math.max(0, f));
  const a = Math.min(n - 1, Math.floor(f)), b = Math.min(n - 1, a + 1), u = f - a, A = a * POSE, Q = b * POSE, o = mirror ? _m : out;
  for (let i = 0; i < 80; i += 4) nlerpAt(o, i, d, A + i, d, Q + i, u);
  for (let i = HX; i < POSE; i++) o[i] = d[A + i] + (d[Q + i] - d[A + i]) * u;
  if (mirror) { for (let b2 = 0; b2 < 20; b2++) { const s = SWAP[b2] * 4, i = b2 * 4; out[i] = o[s]; out[i + 1] = -o[s + 1]; out[i + 2] = -o[s + 2]; out[i + 3] = o[s + 3]; } out[HX] = -o[HX]; out[HX + 1] = o[HX + 1]; out[HX + 2] = o[HX + 2]; }
  return out;
}
