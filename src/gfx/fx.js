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

// Velocity-stretched sparks drawn as camera-facing tapered ribbons (instanced quads).
// HDR colours (>1) so the heads bloom; bounce on the ground and cool from white-hot to red.
export class Sparks {
  constructor(scene, max = 1200) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.ml = new Float32Array(max); this.w = new Float32Array(max); this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    this.aA = new Float32Array(max * 3); this.aB = new Float32Array(max * 3); this.aC = new Float32Array(max * 4);
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    q.setIndex([0, 1, 2, 0, 2, 3]);
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.index = q.index; g.setAttribute('position', q.attributes.position);
    this.attA = new THREE.InstancedBufferAttribute(this.aA, 3).setUsage(THREE.DynamicDrawUsage);
    this.attB = new THREE.InstancedBufferAttribute(this.aB, 3).setUsage(THREE.DynamicDrawUsage);
    this.attC = new THREE.InstancedBufferAttribute(this.aC, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aA', this.attA); g.setAttribute('aB', this.attB); g.setAttribute('aC', this.attC);
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 aA; attribute vec3 aB; attribute vec4 aC; varying vec2 vUv; varying vec3 vCol;
        void main(){
          vec3 P = mix(aA, aB, position.x);
          vec3 side = cross(aB - aA, cameraPosition - P); float sl = length(side);
          side = sl > 1e-6 ? side / sl : vec3(0.0, 1.0, 0.0);
          P += side * position.y * aC.w * mix(1.0, 0.35, position.x);
          vUv = position.xy; vCol = aC.rgb;
          gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
        }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vCol;
        void main(){ float a = (1.0 - vUv.y * vUv.y) * mix(1.0, 0.08, vUv.x); gl_FragColor = vec4(vCol * a, a); }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  // opts: width (m), life scale, drag, gravity
  burst(pos, dir, color, n = 16, speed = 9, spread = 1.0, { width = 0.014, life = 1, drag = 0.6, grav = 16 } = {}) {
    for (let k = 0; k < n && this.n < this.max; k++) {
      const i = this.n++;
      const rx = (Math.random() - 0.5) * 2 * spread, ry = Math.random() * spread, rz = (Math.random() - 0.5) * 2 * spread;
      const s = speed * (0.35 + Math.random() * 0.8);
      let vx = dir.x + rx, vy = dir.y + ry + 0.3, vz = dir.z + rz; const l = Math.hypot(vx, vy, vz) || 1;
      this.p[i * 3] = pos.x; this.p[i * 3 + 1] = pos.y; this.p[i * 3 + 2] = pos.z;
      this.v[i * 3] = vx / l * s; this.v[i * 3 + 1] = vy / l * s; this.v[i * 3 + 2] = vz / l * s;
      const hot = 1 + Math.random() * 1.5;
      this.col[i * 3] = color.r * hot; this.col[i * 3 + 1] = color.g * hot; this.col[i * 3 + 2] = color.b * hot;
      this.life[i] = this.ml[i] = (0.25 + Math.random() * 0.5) * life;
      this.w[i] = width * (0.6 + Math.random() * 0.8); this.drag[i] = drag; this.grav[i] = grav;
    }
  }
  update(dt, groundY = 0) {
    let i = 0;
    const P = this.p, V = this.v;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { P[i * 3 + k] = P[j * 3 + k]; V[i * 3 + k] = V[j * 3 + k]; this.col[i * 3 + k] = this.col[j * 3 + k]; }
          this.life[i] = this.life[j]; this.ml[i] = this.ml[j]; this.w[i] = this.w[j]; this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j];
        }
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      V[i * 3] *= d; V[i * 3 + 2] *= d; V[i * 3 + 1] = V[i * 3 + 1] * d - this.grav[i] * dt;
      for (let k = 0; k < 3; k++) P[i * 3 + k] += V[i * 3 + k] * dt;
      if (P[i * 3 + 1] < groundY && V[i * 3 + 1] < 0) { P[i * 3 + 1] = groundY; V[i * 3 + 1] *= -0.3; V[i * 3] *= 0.55; V[i * 3 + 2] *= 0.55; }
      const t = this.life[i] / this.ml[i];
      // tail length follows speed (motion blur), never shorter than ~3 widths
      const sp = Math.hypot(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]) || 1e-3, len = Math.max(sp * 0.03, this.w[i] * 3) / sp;
      for (let k = 0; k < 3; k++) { this.aA[i * 3 + k] = P[i * 3 + k]; this.aB[i * 3 + k] = P[i * 3 + k] - V[i * 3 + k] * len; }
      // cooling: white-hot -> base colour -> dim red
      const heat = t * t;
      this.aC[i * 4] = (this.col[i * 3] * (0.5 + 0.5 * t) + heat * 1.2) * t;
      this.aC[i * 4 + 1] = (this.col[i * 3 + 1] * t + heat * 1.0) * t;
      this.aC[i * 4 + 2] = (this.col[i * 3 + 2] * t * t + heat * 0.8) * t;
      this.aC[i * 4 + 3] = this.w[i];
      i++;
    }
    this.geo.instanceCount = this.n;
    if (this.n) { this.attA.needsUpdate = this.attB.needsUpdate = this.attC.needsUpdate = true; }
  }
  clear() { this.n = 0; this.geo.instanceCount = 0; }
}

// Rain splashes: CPU-spawned crowns of tiny droplets on the real walkable surface under each drop,
// tinted by the nearest neon so splashes catch the street colours.
const _sc = new THREE.Color(), _sc2 = new THREE.Color();
export class RainSplashes {
  constructor(scene) { this.p = new GlowParticles(scene, 2400); this.acc = 0; this.rate = 0; this.base = new THREE.Color(0.75, 0.88, 1.15); }
  setRate(r) { this.rate = r; }
  splash(x, y, z, color, scale = 1) {
    const P = this.p;
    P.spawn(x, y + 0.03, z, 0, 0.3, 0, _sc2.copy(color).multiplyScalar(0.32), 0.12, 0.13 * scale, 1, 0);
    const n = 3 + ((Math.random() * 4) | 0);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, h = (0.35 + Math.random() * 0.75) * scale, vy = (1.0 + Math.random() * 1.3) * Math.sqrt(scale);
      P.spawn(x, y + 0.02, z, Math.cos(a) * h, vy, Math.sin(a) * h, color, (2 * vy) / 9.8, (0.045 + Math.random() * 0.035) * scale, 0.4, -9.8);
    }
  }
  tint(pool, x, y, z) {
    _sc.copy(this.base);
    if (!pool) return _sc;
    let best = null, bd = 64;
    for (const e of pool.emitters) { if (!e.on || e.priority > 0) continue; const dx = e.pos.x - x, dz = e.pos.z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = e; } }
    if (best) _sc.lerp(best.color, 0.65 * (1 - bd / 64)).multiplyScalar(1.5);
    return _sc;
  }
  // focus: point the camera looks at; col: collision world for surface heights
  update(dt, { intensity, cam, focus, col, pool, bodies }) {
    const P = this.p;
    if (this.rate > 0 && intensity > 0.05) {
      this.acc += this.rate * intensity * dt;
      let guard = 0;
      while (this.acc >= 1 && guard++ < 40) {
        this.acc -= 1;
        const r = Math.sqrt(Math.random()) * 11, a = Math.random() * Math.PI * 2;
        const x = focus.x + Math.cos(a) * r, z = focus.z + Math.sin(a) * r;
        const y = col.groundAt(x, z, cam.y + 40, 0.02, 0);
        if (!isFinite(y) || y > cam.y + 6) continue;
        // right under the lens a splash turns into a huge white bokeh disc (menu camera sits 2 m from the robot)
        const cx = x - cam.x, cy = y - cam.y, cz = z - cam.z; if (cx * cx + cy * cy + cz * cz < 2.25) continue;
        this.splash(x, y, z, this.tint(pool, x, y, z), 0.9 + Math.random() * 0.3);
      }
      // drops bursting on top of robots (head/shoulders)
      if (bodies) for (const b of bodies) {
        if (Math.random() > dt * 9 * intensity * b.k) continue;
        const a = Math.random() * Math.PI * 2, r = Math.random() * b.r;
        const x = b.pos.x + Math.cos(a) * r, z = b.pos.z + Math.sin(a) * r;
        this.splash(x, b.pos.y + b.h * (0.92 + Math.random() * 0.08), z, this.tint(pool, x, b.pos.y, z), 0.4);
      }
    } else this.acc = 0;
    P.update(dt);
  }
  clear() { this.p.clear(); this.acc = 0; }
}
