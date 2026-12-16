// Soft steam plumes rising from street vents / manholes: instanced camera-facing puffs with a
// billowy procedural texture. Unlit, but each puff takes its colour from the fog plus the nearest
// neon/lamp at birth, so steam next to a pink sign glows pink (cheap stand-in for real scattering).
import * as THREE from 'three';
import { makeCanvas, toTexture } from './textures.js';

let puffTex = null;
function puffTexture() {
  if (puffTex) return puffTex;
  const S = 128, c = makeCanvas(S, S), x = c.getContext('2d');
  x.clearRect(0, 0, S, S);
  // overlapping soft blobs inside a round falloff -> irregular, cloudy edge
  let seed = 7; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 22; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * S * 0.2, r = S * (0.12 + R() * 0.2);
    const cx = S / 2 + Math.cos(a) * d, cy = S / 2 + Math.sin(a) * d;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  // clamp everything to a soft disc so quads never show edges
  x.globalCompositeOperation = 'destination-in';
  const m = x.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.5);
  m.addColorStop(0, 'rgba(255,255,255,1)'); m.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = m; x.fillRect(0, 0, S, S);
  puffTex = toTexture(c, { srgb: false, repeat: false });
  return puffTex;
}

const _c = new THREE.Color();

export class SteamPlumes {
  constructor(scene, max = 320) {
    this.max = max; this.n = 0; this.rate = 1;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.age = new Float32Array(max); this.life = new Float32Array(max); this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.rot = new Float32Array(max); this.rs = new Float32Array(max); this.amax = new Float32Array(max);
    const base = new THREE.PlaneGeometry(1, 1);
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.iData = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage); // size, alpha, rotation
    this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iData', this.iData); g.setAttribute('iCol', this.iCol);
    g.instanceCount = 0;
    this.uniforms = { tMap: { value: puffTexture() }, uFogDensity: { value: 0.03 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 iPos; attribute vec3 iData; attribute vec3 iCol; uniform float uFogDensity;
        varying vec2 vUv; varying float vA; varying vec3 vC;
        void main(){
          vUv = uv; vC = iCol;
          vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
          float c = cos(iData.z), s = sin(iData.z);
          vec2 q = position.xy * iData.x; mv.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y);
          float d = -mv.z, f = d * uFogDensity;
          // fade near the lens (no screen-filling overdraw) and into the fog far away
          vA = iData.y * smoothstep(0.6, 2.4, d) * exp(-f * f);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D tMap; varying vec2 vUv; varying float vA; varying vec3 vC;
        void main(){ float a = texture2D(tMap, vUv).a * vA; if (a < 0.002) discard; gl_FragColor = vec4(vC, a); }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this._acc = new Map();
  }
  setRate(r) { this.rate = r; this.mesh.visible = r > 0; }
  clear() { this.n = 0; this.geo.instanceCount = 0; this._acc.clear(); }
  // colour: fog-lit grey, pulled toward the nearest light (neon/lamp) within ~9 m
  tint(pool, fog, x, y, z, out) {
    out.copy(fog).multiplyScalar(4).addScalar(0.07);
    if (!pool) return out;
    let best = null, bd = 81;
    for (const e of pool.emitters) {
      if (!e.on || e.priority > 0) continue;
      const dx = e.pos.x - x, dy = (e.pos.y - y) * 0.5, dz = e.pos.z - z, d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = e; }
    }
    if (best) out.lerp(_c.copy(best.color).multiplyScalar(0.7), 0.5 * (1 - bd / 81));
    return out;
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, alpha, color) {
    if (this.n >= this.max) return;
    const i = this.n++, i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = color.r; this.col[i3 + 1] = color.g; this.col[i3 + 2] = color.b;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.amax[i] = alpha;
    this.rot[i] = Math.random() * 6.283; this.rs[i] = (Math.random() - 0.5) * 0.5;
  }
  // a hot burst (steam hazard firing): fast, dense, short
  burst(x, z, pool, fog, k = 1) {
    const c = this.tint(pool, fog, x, 1, z, _c.clone()).multiplyScalar(1.3);
    for (let j = 0; j < 2; j++) this.spawn(x + (Math.random() - 0.5) * 0.4, 0.2, z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5, 3 + Math.random() * 1.5, (Math.random() - 0.5) * 0.5, 1.3 + Math.random() * 0.6, 0.4, 2.0, 0.45 * k, c);
  }
  update(dt, { vents, cam, pool, fog, wind = 0.25 }) {
    // ambient plumes from vents near the camera
    if (vents && this.rate > 0) {
      for (let v = 0; v < vents.length; v++) {
        const p = vents[v], dx = p.x - cam.x, dz = p.z - cam.z;
        if (dx * dx + dz * dz > 1600) continue;
        let a = (this._acc.get(p) || Math.random()) + dt * 2.2 * this.rate;
        while (a >= 1) {
          a -= 1;
          const c = this.tint(pool, fog, p.x, 1.5, p.z, _c);
          this.spawn(p.x + (Math.random() - 0.5) * 0.7, p.y - 0.05, p.z + (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.15, 0.45 + Math.random() * 0.35, (Math.random() - 0.5) * 0.15, 3.5 + Math.random() * 2, 0.5, 2.4 + Math.random() * 1.2, 0.3 + Math.random() * 0.12, c);
        }
        this._acc.set(p, a);
      }
    }
    // simulate + compact
    const P = this.pos, V = this.vel, ip = this.iPos.array, id = this.iData.array, ic = this.iCol.array;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const age = (this.age[i] += dt), L = this.life[i];
      if (age >= L) continue;
      const i3 = i * 3;
      V[i3 + 1] *= 1 - dt * 0.25; V[i3] += wind * dt * 0.3; V[i3] *= 1 - dt * 0.3; V[i3 + 2] *= 1 - dt * 0.3;
      P[i3] += V[i3] * dt; P[i3 + 1] += V[i3 + 1] * dt; P[i3 + 2] += V[i3 + 2] * dt;
      this.rot[i] += this.rs[i] * dt;
      const t = age / L;
      if (w !== i) {
        const w3 = w * 3;
        P[w3] = P[i3]; P[w3 + 1] = P[i3 + 1]; P[w3 + 2] = P[i3 + 2]; V[w3] = V[i3]; V[w3 + 1] = V[i3 + 1]; V[w3 + 2] = V[i3 + 2];
        this.col[w3] = this.col[i3]; this.col[w3 + 1] = this.col[i3 + 1]; this.col[w3 + 2] = this.col[i3 + 2];
        this.age[w] = age; this.life[w] = L; this.s0[w] = this.s0[i]; this.s1[w] = this.s1[i]; this.amax[w] = this.amax[i]; this.rot[w] = this.rot[i]; this.rs[w] = this.rs[i];
      }
      const w3 = w * 3;
      ip[w3] = P[w3]; ip[w3 + 1] = P[w3 + 1]; ip[w3 + 2] = P[w3 + 2];
      id[w3] = this.s0[w] + (this.s1[w] - this.s0[w]) * Math.sqrt(t);
      id[w3 + 1] = this.amax[w] * Math.min(1, t / 0.15) * (1 - t) * (1 - t) * 1.4;
      id[w3 + 2] = this.rot[w];
      ic[w3] = this.col[w3]; ic[w3 + 1] = this.col[w3 + 1]; ic[w3 + 2] = this.col[w3 + 2];
      w++;
    }
    this.n = w; this.geo.instanceCount = w;
    if (w) { this.iPos.needsUpdate = true; this.iData.needsUpdate = true; this.iCol.needsUpdate = true; }
  }
}
