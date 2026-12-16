// The Heart Tree: procedural twisted trunk, branches, roots, blossoms.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG } from '../core/math.js';
import { makeCanvas, toTexture, rustTextures, glowTexture } from '../gfx/textures.js';

let veinTex = null; // cached: rebuilt per level load it leaked one GPU texture each time
function veinTexture() {
  if (veinTex) return veinTex;
  const c = makeCanvas(256, 64), x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 9; i++) {
    let y = Math.random() * 64; x.strokeStyle = `rgba(255,255,255,${0.5 + Math.random() * 0.5})`; x.lineWidth = 1 + Math.random() * 2.5;
    x.beginPath(); x.moveTo(0, y);
    for (let px = 0; px <= 256; px += 16) { y += (Math.random() - 0.5) * 10; x.lineTo(px, y); }
    x.stroke();
  }
  return (veinTex = toTexture(c, { srgb: false }));
}

export class HeartTree {
  constructor(pos, seed = 9) {
    this.pos = pos.clone(); this.life = 0;
    const rng = new RNG(seed), geos = [], tips = [];
    const tube = (pts, r0, r1, seg = 24, rad = 8) => {
      const curve = new THREE.CatmullRomCurve3(pts);
      const g = new THREE.TubeGeometry(curve, seg, 1, rad, false);
      // taper radius along length
      const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      const tmp = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        const t = uv.getX(i); const r = r0 + (r1 - r0) * t;
        const c = curve.getPointAt(Math.min(1, t)); tmp.set(n.getX(i), n.getY(i), n.getZ(i));
        p.setXYZ(i, c.x + tmp.x * r, c.y + tmp.y * r, c.z + tmp.z * r);
      }
      g.computeVertexNormals(); geos.push(g);
      return curve;
    };
    // twisted trunk strands
    const H = 11;
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * Math.PI * 2, pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, a = a0 + t * 2.2, r = 2.2 * (1 - t) + 0.7 * t + (i === 0 ? 0.8 : 0);
        pts.push(new THREE.Vector3(Math.cos(a) * r, t * H - (i === 0 ? 0.3 : 0), Math.sin(a) * r));
      }
      tube(pts, 0.75, 0.35, 32, 8);
    }
    // core
    tube([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.2, H * 0.5, 0), new THREE.Vector3(0, H, 0.1)], 1.5, 0.6, 12, 10);
    // branches
    const branch = (start, dir, len, r, depth) => {
      const pts = [start.clone()]; let p = start.clone(), d = dir.clone();
      for (let i = 0; i < 4; i++) { d.add(new THREE.Vector3(rng.range(-0.3, 0.3), rng.range(-0.05, 0.25), rng.range(-0.3, 0.3))).normalize(); p = p.clone().addScaledVector(d, len / 4); pts.push(p); }
      tube(pts, r, r * 0.5, 10, 6);
      if (depth <= 0) { tips.push(p.clone()); return; }
      const n = depth > 2 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const nd = d.clone().add(new THREE.Vector3(rng.range(-0.9, 0.9), rng.range(0.0, 0.6), rng.range(-0.9, 0.9))).normalize();
        branch(p, nd, len * rng.range(0.6, 0.78), r * 0.55, depth - 1);
      }
    };
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + rng.range(-0.3, 0.3);
      branch(new THREE.Vector3(Math.cos(a) * 0.7, H * rng.range(0.85, 1.0), Math.sin(a) * 0.7), new THREE.Vector3(Math.cos(a), rng.range(0.4, 0.9), Math.sin(a)).normalize(), rng.range(6, 8), 0.4, 3);
    }
    // roots
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + rng.range(-0.2, 0.2), L = rng.range(6, 11), pts = [];
      for (let i = 0; i <= 5; i++) { const t = i / 5; pts.push(new THREE.Vector3(Math.cos(a + t * 0.4) * (1.8 + t * L), 0.3 * (1 - t) + Math.sin(t * 9) * 0.12 - t * 0.2, Math.sin(a + t * 0.4) * (1.8 + t * L))); }
      tube(pts, 0.55, 0.08, 16, 6);
    }
    const g = mergeGeometries(geos.map((x) => { for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k); return x.index ? x.toNonIndexed() : x; }));
    geos.forEach((x) => x.dispose());
    const bark = rustTextures(256, 77, { rust: 0.3, base: [0.22, 0.2, 0.19], rustCol: [0.12, 0.1, 0.08] });
    const vein = veinTexture(); vein.repeat.set(3, 2);
    this.mat = new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, roughness: 0.85, metalness: 0.05, emissiveMap: vein, emissive: new THREE.Color(0.25, 0.9, 0.1), emissiveIntensity: 0.6 });
    this.root = new THREE.Group(); this.root.position.copy(pos);
    this.mesh = new THREE.Mesh(g, this.mat); this.root.add(this.mesh);
    // blossoms at tips (instanced glowing petals)
    const pg = new THREE.PlaneGeometry(0.5, 0.5);
    this.blossomMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color(1.6, 1.2, 0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const count = tips.length * 14;
    this.blossoms = new THREE.InstancedMesh(pg, this.blossomMat, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    this.bData = [];
    let i = 0;
    for (const t of tips) for (let k = 0; k < 14; k++) {
      const p = t.clone().add(new THREE.Vector3(rng.range(-1.6, 1.6), rng.range(-1.0, 1.2), rng.range(-1.6, 1.6)));
      e.set(rng.range(0, 6), rng.range(0, 6), 0); q.setFromEuler(e);
      this.bData.push({ p, q: q.clone(), s: rng.range(0.6, 1.6), ph: rng.range(0, 6) });
      m.compose(p, q, new THREE.Vector3(0.001, 0.001, 0.001)); this.blossoms.setMatrixAt(i++, m);
    }
    this.root.add(this.blossoms);
    this.tips = tips;
    this.coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(0.4, 1.0, 0.2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.4 }));
    this.coreGlow.scale.setScalar(6); this.coreGlow.position.y = 5; this.root.add(this.coreGlow);
    this.t = 0;
  }
  setLife(k) { this.life = k; }
  update(dt) {
    this.t += dt;
    const L = this.life;
    const sick = new THREE.Color(0.25, 0.9, 0.1), well = new THREE.Color(1.6, 1.1, 0.45);
    this.mat.emissive.copy(sick).lerp(well, L);
    this.mat.emissiveIntensity = (0.5 + Math.sin(this.t * (L > 0.5 ? 1.2 : 3)) * 0.25) * (1 + L * 2);
    this.coreGlow.material.color.copy(sick).lerp(well, L); this.coreGlow.material.opacity = 0.3 + L * 0.5;
    if (L > 0.001 || this._lastL !== L) {
      const m = new THREE.Matrix4(), s = new THREE.Vector3();
      this.bData.forEach((b, i) => {
        const k = Math.max(0, Math.min(1, L * 1.6 - (b.ph / 6) * 0.6));
        s.setScalar(Math.max(0.001, k * b.s * (0.9 + Math.sin(this.t * 2 + b.ph) * 0.1)));
        m.compose(b.p, b.q, s); this.blossoms.setMatrixAt(i, m);
      });
      this.blossoms.instanceMatrix.needsUpdate = true;
      this._lastL = L;
    }
  }
}
