// Particle systems: glow motes (points) and velocity-stretched sparks (lines). CPU-simulated pools.
import * as THREE from 'three';
import { glowTexture } from './textures.js';

export class GlowParticles {
  constructor(scene, max = 3000) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.c = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max); this.size = new Float32Array(max); this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    this.aSize = new Float32Array(max); this.aAlpha = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.aSize, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.aAlpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr); g.setAttribute('color', this.colAttr); g.setAttribute('aSize', this.sizeAttr); g.setAttribute('aAlpha', this.alphaAttr);
    const m = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: glowTexture() }, uScale: { value: 600 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      vertexShader: `attribute float aSize; attribute float aAlpha; uniform float uScale; varying vec3 vC; varying float vA;
        void main(){ vC = color; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D tMap; varying vec3 vC; varying float vA;
        void main(){ float a = texture2D(tMap, gl_PointCoord).r * vA; gl_FragColor = vec4(vC * a, a); }`,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; scene.add(this.points);
    // point size must follow the *current* target height (main buffer, low-res reflection RT, mobile DPR)
    this.points.onBeforeRender = (r, sc, cam) => {
      const rt = r.getRenderTarget(); const h = rt ? rt.height : r.domElement.height;
      m.uniforms.uScale.value = h * cam.projectionMatrix.elements[5] * 0.5 * 0.87; m.uniformsNeedUpdate = true;
    };
    g.setDrawRange(0, 0);
  }
  spawn(x, y, z, vx, vy, vz, color, life = 1, size = 0.2, drag = 1, grav = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.c[i * 3] = color.r; this.c[i * 3 + 1] = color.g; this.c[i * 3 + 2] = color.b;
    this.life[i] = life; this.maxLife[i] = life; this.size[i] = size; this.drag[i] = drag; this.grav[i] = grav;
  }
  burst(pos, color, n = 20, speed = 3, life = 0.6, size = 0.15, grav = -4) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, b = Math.random() * 2 - 1, r = Math.sqrt(1 - b * b), s = speed * (0.4 + Math.random() * 0.6);
      this.spawn(pos.x, pos.y, pos.z, Math.cos(a) * r * s, b * s, Math.sin(a) * r * s, color, life * (0.6 + Math.random() * 0.6), size * (0.5 + Math.random()), 2, grav);
    }
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[j * 3 + k]; this.v[i * 3 + k] = this.v[j * 3 + k]; this.c[i * 3 + k] = this.c[j * 3 + k]; }
          this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.size[i] = this.size[j]; this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j];
        }
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= d; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d + this.grav[i] * dt; this.v[i * 3 + 2] *= d;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.aAlpha[i] = Math.min(1, t * 2.5) * Math.min(1, (1 - t) * 8);
      this.aSize[i] = this.size[i] * (0.4 + 0.6 * t);
      i++;
    }
    this.points.geometry.setDrawRange(0, this.n);
    this.posAttr.needsUpdate = this.colAttr.needsUpdate = this.sizeAttr.needsUpdate = this.alphaAttr.needsUpdate = true;
  }
  clear() { this.n = 0; }
}

export class Sparks {
  constructor(scene, max = 800) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.life = new Float32Array(max); this.ml = new Float32Array(max);
    this.pos = new Float32Array(max * 6); this.c = new Float32Array(max * 6);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.cAttr = new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr); g.setAttribute('color', this.cAttr);
    const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.lines = new THREE.LineSegments(g, m); this.lines.frustumCulled = false; scene.add(this.lines);
    g.setDrawRange(0, 0);
  }
  burst(pos, dir, color, n = 16, speed = 9, spread = 1.0) {
    for (let k = 0; k < n && this.n < this.max; k++) {
      const i = this.n++;
      const rx = (Math.random() - 0.5) * 2 * spread, ry = Math.random() * spread, rz = (Math.random() - 0.5) * 2 * spread;
      const s = speed * (0.35 + Math.random() * 0.8);
      let vx = dir.x + rx, vy = dir.y + ry + 0.3, vz = dir.z + rz; const l = Math.hypot(vx, vy, vz) || 1;
      this.p.set([pos.x, pos.y, pos.z], i * 3); this.v.set([vx / l * s, vy / l * s, vz / l * s], i * 3);
      const hot = Math.random();
      this.col.set([color.r * (1 + hot), color.g * (1 + hot), color.b * (1 + hot)], i * 3);
      this.life[i] = this.ml[i] = 0.25 + Math.random() * 0.45;
    }
  }
  update(dt, groundY = 0) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const j = --this.n;
        if (i !== j) { for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[j * 3 + k]; this.v[i * 3 + k] = this.v[j * 3 + k]; this.col[i * 3 + k] = this.col[j * 3 + k]; } this.life[i] = this.life[j]; this.ml[i] = this.ml[j]; }
        continue;
      }
      this.v[i * 3 + 1] -= 18 * dt;
      for (let k = 0; k < 3; k++) this.p[i * 3 + k] += this.v[i * 3 + k] * dt;
      if (this.p[i * 3 + 1] < groundY && this.v[i * 3 + 1] < 0) { this.p[i * 3 + 1] = groundY; this.v[i * 3 + 1] *= -0.35; this.v[i * 3] *= 0.6; this.v[i * 3 + 2] *= 0.6; }
      const t = this.life[i] / this.ml[i], len = 0.025;
      for (let k = 0; k < 3; k++) { this.pos[i * 6 + k] = this.p[i * 3 + k]; this.pos[i * 6 + 3 + k] = this.p[i * 3 + k] - this.v[i * 3 + k] * len; }
      for (let k = 0; k < 3; k++) { this.c[i * 6 + k] = this.col[i * 3 + k] * t; this.c[i * 6 + 3 + k] = this.col[i * 3 + k] * t * 0.2; }
      i++;
    }
    this.lines.geometry.setDrawRange(0, this.n * 2);
    this.posAttr.needsUpdate = this.cAttr.needsUpdate = true;
  }
  clear() { this.n = 0; }
}
