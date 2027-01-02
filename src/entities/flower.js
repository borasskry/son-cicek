// Magical glowing flowers that shed motes of light.
import * as THREE from 'three';
import { disposeTree } from '../core/dispose.js';
import { glowTexture } from '../gfx/textures.js';
import { mergeStatic } from '../gfx/merge.js';

export const FLOWER_TYPES = {
  ates: { name: 'Ateş Çiçeği', petal: '#ff3b2a', edge: '#ffb3a6', core: '#ffd9d0', glow: '#ff4a30', points: 100, petals: 6, size: 1, light: '#ff5a3a' },
  buz: { name: 'Buz Çiçeği', petal: '#cfe4ff', edge: '#7ff0ff', core: '#eafcff', glow: '#9fe2ff', points: 100, petals: 6, size: 1, light: '#a8dcff' },
  yildiz: { name: 'Yıldız Çiçeği', petal: '#ff6fd8', edge: '#ffe0ff', core: '#ffffff', glow: '#ff5fd0', points: 500, petals: 8, size: 1.15, light: '#ff5fd0' },
  sifa: { name: 'Şifa Çiçeği', petal: '#7dff9a', edge: '#e0ffe8', core: '#f0fff0', glow: '#5dff8a', points: 50, heal: 35, petals: 5, size: 1, light: '#5dff8a' },
  volt: { name: 'Volt Çiçeği', petal: '#3f66ff', edge: '#c3d2ff', core: '#e0e8ff', glow: '#3f6dff', points: 50, power: 'overcharge', petals: 5, size: 1.05, light: '#4a78ff' },
  gizli: { name: 'Gizli Çiçek', petal: '#d6b4ff', edge: '#ffffff', core: '#fff0ff', glow: '#b77bff', points: 750, petals: 9, size: 1.15, light: '#b77bff' },
  ruzgar: { name: 'Rüzgâr Çiçeği', petal: '#9dfff0', edge: '#ffffff', core: '#f0fffb', glow: '#6affd6', points: 50, power: 'wind', petals: 7, size: 1.05, light: '#6affd6' },
  kalkan: { name: 'Kalkan Çiçeği', petal: '#a57bff', edge: '#e8dcff', core: '#ffffff', glow: '#9a6bff', points: 50, power: 'shield', petals: 6, size: 1.05, light: '#9a6bff' },
  kok: { name: 'Kök Çiçeği', petal: '#ffc62e', edge: '#fff0b0', core: '#fff2b8', glow: '#ffcf4a', points: 1000, petals: 9, size: 2.3, light: '#ffd27a', goal: true },
};

// Lily-like petal: narrow pointed blade that opens outward and recurves at the tip.
function petalGeometry(L = 0.24, W = 0.075, bend = 1.5, cup = 2.4) {
  const g = new THREE.PlaneGeometry(1, 1, 4, 12);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i) + 0.5;
    const w = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.7)), 0.85) * W * (1 - v * 0.3);
    const x = u * 2 * w;
    const a = Math.pow(v, 1.6) * bend; // straight at the base, curling near the tip
    let y = (L / bend) * Math.sin(a) + v * L * 0.35, z = (L / bend) * (1 - Math.cos(a));
    z -= (x * x) * cup * 4 * (1 - v * 0.6);
    p.setXYZ(i, x, y, z);
    const e = Math.pow(Math.min(1, Math.abs(u) * 2), 3);
    col[i * 3] = v; col[i * 3 + 1] = e; col[i * 3 + 2] = Math.abs(u) * 2; // packed: along, edge, across
  }
  g.setAttribute('aPack', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const PETAL = petalGeometry();
const LEAF = petalGeometry(0.24, 0.042, 1.9, 0.5); // long blade that arcs out and droops
const STAMEN = [0.11, 0.135].map((h) => new THREE.CylinderGeometry(0.0025, 0.0025, h, 4));
const ANTHER = new THREE.SphereGeometry(0.008, 6, 4);

function petalMaterial(t) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    uniforms: { uBase: { value: new THREE.Color(t.core) }, uPetal: { value: new THREE.Color(t.petal) }, uEdge: { value: new THREE.Color(t.edge) }, uInt: { value: 1.0 }, uTime: { value: 0 } },
    vertexShader: `attribute vec3 aPack; varying vec3 vP; uniform float uTime;
      void main(){ vP = aPack; vec3 p = position; p.x += sin(uTime*2.0 + position.y*20.0) * 0.004 * aPack.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }`,
    fragmentShader: `uniform vec3 uBase; uniform vec3 uPetal; uniform vec3 uEdge; uniform float uInt; uniform float uTime; varying vec3 vP;
      void main(){
        // warm glowing heart at the base -> pale translucent blade -> bright luminous rim
        // (rim is a thin band: a wide cyan mix washed the whole blade out to pale blue-white)
        // body kept dimmer than heart and rim so bloom doesn't melt the petals into one blob
        vec3 c = mix(uBase * 1.3, uPetal * 0.62, smoothstep(0.0, 0.5, vP.x));
        float rim = smoothstep(0.72, 1.0, vP.z) * 0.85 + smoothstep(0.82, 1.0, vP.x) * 0.55;
        c = mix(c, uEdge * 1.35, clamp(rim, 0.0, 0.9));
        float vein = (1.0 - smoothstep(0.0, 0.12, vP.z)) * smoothstep(0.1, 0.5, vP.x) * 0.35;
        float a = mix(0.5, 0.95, max(rim, 1.0 - smoothstep(0.0, 0.35, vP.x)));
        gl_FragColor = vec4(c * (uInt + vein) * (0.88 + 0.12*sin(uTime*3.0)), a); }`,
  });
}

export class Flower {
  constructor(game, type, pos, opts = {}) {
    this.game = game; this.type = type; this.t = FLOWER_TYPES[type];
    this.pos = pos.clone(); this.alive = true; this.time = Math.random() * 10; this.grow = 0;
    const T = this.t, root = (this.root = new THREE.Group());
    root.position.copy(pos); root.scale.setScalar(0.001);
    const S = T.size * (opts.scale || 1); this.size = S;
    const stemCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.03, 0.12, 0.01), new THREE.Vector3(-0.02, 0.26, -0.01), new THREE.Vector3(0.01, 0.4, 0)]);
    const stemMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#2b6a4c').lerp(new THREE.Color(T.edge), 0.2) }); // dark teal, as in the reference
    const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 12, 0.008, 5), stemMat);
    const flower = (this.flower = new THREE.Group()); flower.add(stem); flower.scale.setScalar(S); root.add(flower);
    // seen from a few metres the colour has to read at once: a coloured flower is its own hue down to the heart
    const hue = new THREE.Color(T.glow), deep = (c, k) => new THREE.Color(c).lerp(hue, k);
    this.mat = petalMaterial({ petal: T.petal, core: deep(T.core, 0.8), edge: deep(T.edge, T.goal ? 0.6 : 0.5) });
    const leafMat = petalMaterial({ core: '#123d2a', petal: '#2c8a5c', edge: T.edge }); leafMat.uniforms.uInt.value = 0.9;
    this.leafMat = leafMat;
    for (const [y, a] of [[0.1, 1.45], [0.17, -1.8]]) {
      const lf = new THREE.Mesh(LEAF, leafMat); lf.position.y = y; lf.rotation.set(0.75, a, 0); flower.add(lf);
    }
    const head = (this.head = new THREE.Group()); head.position.y = 0.4; flower.add(head);
    for (let i = 0; i < T.petals; i++) {
      const p = new THREE.Mesh(PETAL, this.mat); p.rotation.order = 'YXZ'; p.rotation.y = (i / T.petals) * Math.PI * 2; p.rotation.x = 0.52; head.add(p);
    }
    const inner = new THREE.Group(); head.add(inner); inner.rotation.y = 0.4; inner.scale.setScalar(0.6);
    for (let i = 0; i < Math.ceil(T.petals / 2); i++) { const p = new THREE.Mesh(PETAL, this.mat); p.rotation.order = 'YXZ'; p.rotation.y = (i / Math.ceil(T.petals / 2)) * Math.PI * 2; p.rotation.x = 0.1; inner.add(p); }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), new THREE.MeshBasicMaterial({ color: deep(T.core, 0.6).multiplyScalar(1.9) })); // ×5 bloomed into a white ball hiding the petals
    core.position.y = 0.03; head.add(core);
    // stamens with glowing anthers
    const stamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(T.core).lerp(new THREE.Color(T.goal ? '#ffc86b' : T.glow), 0.5).multiplyScalar(1.7) });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2, r = 0.03, h = 0.11 + (i % 2) * 0.025;
      const st = new THREE.Mesh(STAMEN[i % 2], stamMat);
      st.position.set(Math.cos(a) * r * 0.5, 0.03 + h / 2, Math.sin(a) * r * 0.5); st.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); head.add(st);
      const an = new THREE.Mesh(ANTHER, stamMat); an.position.set(Math.cos(a) * (r * 0.5 + h * 0.34), 0.03 + h * 0.95, Math.sin(a) * (r * 0.5 + h * 0.34)); head.add(an);
    }
    const halo = (this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(T.glow), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.6 })));
    const Sg = T.size * Math.sqrt(opts.scale || 1); // glow grows slower than the flower itself
    halo.scale.setScalar(0.75 * Sg); halo.position.y = 0.44 * S; root.add(halo);
    const groundGlow = (this.groundGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color(T.glow).multiplyScalar(0.6), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })));
    groundGlow.rotation.x = -Math.PI / 2; groundGlow.position.y = 0.02; groundGlow.scale.setScalar(1.8 * Sg); root.add(groundGlow);
    this.color = new THREE.Color(T.glow);
    this.moteColor = new THREE.Color(T.glow).multiplyScalar(1.6);
    // the hero (big) flower sits right next to the kneeling robot: keep its light low and soft so it
    // warms the ground and the reaching hand, not the robot's whole face (reference lighting)
    const hero = (opts.scale || 1) > 1;
    this.emitter = game.pool.add(new THREE.Vector3(pos.x, pos.y + (hero ? 0.28 : 0.5) * S, pos.z), T.light, (hero ? 2 : 9) * Sg, hero ? 1.15 : 6 * Sg, { priority: 2 });
    this.moteT = 0;
    mergeStatic(root, { head: this.head, flower: this.flower, halo: this.halo, groundGlow: this.groundGlow });
    game.scene.add(root);
  }
  update(dt) {
    if (!this.alive) return;
    this.time += dt;
    if (this.sealed) { this.grow = 0; this.root.scale.setScalar(0.001); this.emitter.mult = 0; return; } // not in bloom yet (guarded Kök Çiçeği)
    this.grow = Math.min(1, this.grow + dt * 0.8);
    const g = 1 - Math.pow(1 - this.grow, 3);
    this.root.scale.setScalar(g);
    this.mat.uniforms.uTime.value = this.time; this.leafMat.uniforms.uTime.value = this.time;
    this.head.rotation.y += dt * 0.4;
    this.flower.rotation.z = Math.sin(this.time * 1.3) * 0.06;
    this.flower.rotation.x = Math.sin(this.time * 0.9) * 0.05;
    const pulse = 0.85 + Math.sin(this.time * 3) * 0.15;
    this.halo.material.opacity = 0.22 * pulse; this.emitter.mult = pulse;
    // motes
    this.moteT -= dt;
    const fx = this.game.glow;
    if (this.moteT <= 0 && fx) {
      this.moteT = (this.game.state === 'menu' ? 0.018 : 0.05) / this.size;
      const a = Math.random() * Math.PI * 2, r = 0.05 + Math.random() * 0.35 * this.size;
      const p = this.root.position;
      fx.spawn(p.x + Math.cos(a) * r, p.y + 0.3 + Math.random() * 0.3 * this.size, p.z + Math.sin(a) * r,
        Math.cos(a + 1.5) * 0.25, 0.25 + Math.random() * 0.4, Math.sin(a + 1.5) * 0.25, this.moteColor, 1.6 + Math.random() * 1.5, 0.025 + Math.random() * 0.045, 0.3, 0.05);
    }
  }
  collect() {
    this.alive = false;
    this.game.pool.remove(this.emitter);
    const p = this.root.position.clone(); p.y += 0.4;
    this.game.glow.burst(p, this.moteColor, 60, 3.5, 1.1, 0.12, -1);
    this.game.scene.remove(this.root);
  }
  dispose() { if (this.alive) { this.game.pool.remove(this.emitter); this.game.scene.remove(this.root); } this.alive = false; if (!this._freed) { this._freed = true; disposeTree(this.root); } }
}
