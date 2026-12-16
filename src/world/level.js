// Level builder: wet neon streets (and later rooftops / plaza)
import * as THREE from 'three';
import { RNG } from '../core/math.js';
import { CollisionWorld } from './collision.js';
import { Batcher, mat4, worldUV } from './batch.js';
import { THEMES } from './themes.js';
import { makeWet } from '../gfx/reflection.js';
import { asphaltTextures, pavementTextures, facadeTextures, rustTextures, shutterTexture, fogNoiseTexture, crackDecalTexture, makeCanvas, toTexture } from '../gfx/textures.js';
import * as P from './props.js';
import { makeNeonEnv } from '../gfx/envmap.js';

let MATS = null;
function shopGlowTex() {
  const c = makeCanvas(64, 128), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(150,150,150,0.8)'); g.addColorStop(1, 'rgba(40,40,40,0.7)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 128);
  // shelves, counter and an abandoned interior
  x.fillStyle = 'rgba(0,0,0,0.6)';
  for (let r = 0; r < 4; r++) x.fillRect(2, 30 + r * 16, 26, 3);
  for (let i = 0; i < 18; i++) x.fillRect(3 + (i * 7) % 24, 22 + Math.floor(i / 4) * 16, 4, 7);
  x.fillRect(34, 80, 28, 48); x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, 0, 64, 10);
  // glass reflections / grime
  x.fillStyle = 'rgba(255,255,255,0.12)'; x.beginPath(); x.moveTo(40, 0); x.lineTo(56, 0); x.lineTo(20, 128); x.lineTo(4, 128); x.fill();
  return toTexture(c, { repeat: false });
}

export function makeMaterials(refl, q) {
  if (MATS) return MATS;
  const asp = asphaltTextures(q.texSize);
  const pave = pavementTextures(512, 11);
  const rust = rustTextures(512, 3, { rust: 0.45 });
  const rustDark = rustTextures(256, 8, { rust: 0.35, base: [0.18, 0.19, 0.21], rustCol: [0.3, 0.14, 0.06] });
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const ground = makeWet(std({ map: asp.map, roughnessMap: asp.roughnessMap, normalMap: asp.normalMap, normalScale: new THREE.Vector2(1.1, 1.1) }), refl, { strength: 1.15 });
  const sidewalk = makeWet(std({ map: pave.map, roughnessMap: pave.roughnessMap, normalMap: pave.normalMap, color: 0xb0b4bc }), refl, { strength: 0.8 });
  const facades = [0, 1, 2, 3].map((v) => {
    const f = facadeTextures(v, 1);
    return std({ map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.5, roughnessMap: f.roughnessMap, metalness: 0.15 });
  });
  const farFacades = [0, 2].map((v) => {
    const f = facadeTextures(v, 7);
    return std({ map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.1, color: 0x606878, roughness: 0.9 });
  });
  MATS = {
    ground, sidewalk, facades, farFacades,
    darkMetal: std({ map: rustDark.map, roughnessMap: rustDark.rmMap, metalnessMap: rustDark.rmMap, normalMap: rustDark.normalMap, metalness: 1, roughness: 1 }),
    paintMetal: std({ map: rust.map, roughnessMap: rust.rmMap, normalMap: rust.normalMap, vertexColors: true, metalness: 0.35, roughness: 1 }),
    crate: std({ map: rust.map, roughnessMap: rust.rmMap, normalMap: rust.normalMap, color: 0x9a7a5a, metalness: 0.2, roughness: 1 }),
    concrete: std({ map: pave.map, normalMap: pave.normalMap, roughness: 0.85, color: 0x8a8e96 }),
    plastic: std({ vertexColors: true, color: 0x222428, roughness: 0.25, metalness: 0.1 }),
    fabric: std({ vertexColors: true, roughness: 0.8 }),
    cable: std({ color: 0x050506, roughness: 0.35, metalness: 0.3 }),
    bulb: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(5, 5, 5) }),
    shopGlow: new THREE.MeshBasicMaterial({ vertexColors: true, map: shopGlowTex(), color: new THREE.Color(0.55, 0.55, 0.55) }),
    shutter: std({ map: shutterTexture(2), roughness: 0.6, metalness: 0.5 }),
    carPaint: std({ map: rust.map, roughnessMap: rust.rmMap, normalMap: rust.normalMap, vertexColors: true, metalness: 0.6, roughness: 0.8 }),
    glass: std({ color: 0x05070a, roughness: 0.05, metalness: 0.9 }),
    rubber: std({ color: 0x0a0a0a, roughness: 0.9 }),
    tail: new THREE.MeshBasicMaterial({ color: 0x400808 }),
    trim: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3, 3, 3) }),
    marking: std({ color: 0x8a8462, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }),
    cone: new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uInt: { value: 0.11 } },
      vertexShader: `varying vec3 vC; varying float vY; varying float vF; varying vec3 vW;
        void main(){ vC = color; vY = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0);
          vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-mv.xyz)));
          vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform float uInt; varying vec3 vC; varying float vY; varying float vF; varying vec3 vW;
        void main(){ float a = pow(vY, 1.6) * pow(vF, 2.0) * uInt;
          a *= 0.75 + 0.25 * sin(vW.y * 3.0 + uTime * 2.0 + vW.x);
          gl_FragColor = vec4(vC * a, a); }`,
    }),
    fogCard: new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, tNoise: { value: fogNoiseTexture() }, uColor: { value: new THREE.Color('#2a4a7a') }, uAlpha: { value: 0.07 } },
      vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; uniform sampler2D tNoise; uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; varying vec3 vW;
        void main(){ float n = texture2D(tNoise, vW.xz * 0.03 + vec2(uTime*0.01, uTime*0.004) + vW.y*0.02).r;
          float n2 = texture2D(tNoise, vW.xy * 0.02 - vec2(uTime*0.012, 0.0)).r;
          float e = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
          float a = n * n2 * e * uAlpha; gl_FragColor = vec4(uColor * a, a); }`,
    }),
  };
  return MATS;
}

export class Level {
  constructor(def, ctx) {
    this.def = def; this.ctx = ctx;
    this.theme = THEMES[def.theme] || THEMES.market;
    this.group = new THREE.Group(); this.group.name = 'level';
    this.col = new CollisionWorld();
    this.signs = []; this.lamps = []; this.steam = []; this.updaters = [];
    this.spawns = { player: { pos: new THREE.Vector3(0, 0, 4), yaw: Math.PI }, flowers: [], enemies: [], notes: [], holos: [], checkpoints: [], goal: null };
  }

  build() {
    const { scene, refl, pool, quality } = this.ctx;
    const th = this.theme;
    this.mats = makeMaterials(refl, quality);
    this.mats.fogCard.uniforms.uColor.value.set(th.mist);
    scene.fog = new THREE.FogExp2(th.fog, th.fogDensity);
    scene.background = new THREE.Color(th.bg);
    if (this.ctx.envCache[this.def.theme] === undefined) this.ctx.envCache[this.def.theme] = makeNeonEnv(this.ctx.renderer, th);
    scene.environment = this.ctx.envCache[this.def.theme];
    scene.environmentIntensity = this.def.envIntensity ?? 0.55;
    this.hemi = new THREE.HemisphereLight(th.hemiSky, th.hemiGround, th.hemiInt);
    this.group.add(this.hemi);
    this.moon = new THREE.DirectionalLight(th.moon, 0.55);
    this.moon.position.set(-20, 40, 20);
    this.group.add(this.moon);
    pool.clear();
    const B = this.B = {
      batch: new Batcher(), cones: new Batcher(), col: this.col, mats: this.mats, pool, group: this.group,
      rng: new RNG(this.def.seed || 1), theme: th, signs: this.signs, lamps: this.lamps, steam: this.steam,
    };
    if (this.def.layout === 'street') this.buildStreet(B);
    const meshes = B.batch.build(this.group);
    B.cones.build(this.group);
    for (const m of meshes) if (m.material.userData.wet) refl.hidden.push(m);
    scene.add(this.group);
    return this;
  }

  // keep props away from gameplay spawns
  _reserved(x, z, r = 2.2) {
    for (const list of [this.def.flowers, this.def.enemies, this.def.notes, this.def.holos]) for (const s of list || []) if (Math.hypot(s.x - x, s.z - z) < r) return true;
    return false;
  }

  buildStreet(B) {
    const d = this.def, th = this.theme, rng = B.rng, M = this.mats;
    const L = d.length, hw = 6, bx = 9, z0 = 16, z1 = -L - 12;
    const len = z0 - z1;
    // ground: road + sidewalks
    const road = new THREE.PlaneGeometry(hw * 2, len, 1, 1); road.rotateX(-Math.PI / 2);
    road.translate(0, 0, (z0 + z1) / 2);
    worldUV(road, 7, 7);
    const roadMesh = new THREE.Mesh(road, M.ground); this.group.add(roadMesh); this.ctx.refl.hidden.push(roadMesh);
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(bx - hw, 0.18, len); g.translate(s * (hw + bx) / 2, -0.09 + 0.15, (z0 + z1) / 2);
      worldUV(g, 3, 3);
      const m = new THREE.Mesh(g, M.sidewalk); this.group.add(m); this.ctx.refl.hidden.push(m);
      P.addBox(B, M.concrete, s * (hw + 0.1), -0.05, (z0 + z1) / 2, 0.22, 0.24, len, 0, { uv: [1, 1] });
      B.col.add(s > 0 ? hw : -bx, -1, z1, s > 0 ? bx : -hw, 0.15, z0);
    }
    B.col.add(-hw, -1, z1, hw, 0, z0);
    // lane markings (dashed)
    for (let z = z0 - 2; z > z1; z -= 6) {
      if (rng.chance(0.25)) continue;
      B.batch.add(P.PROP_GEO.box, M.marking, mat4(0, 0.005, z, 0, 0.16, 0.01, 2.6));
    }
    // end walls
    for (const [zz, face] of [[z0 + 1, 1], [z1 - 1, -1]]) {
      P.addBox(B, M.facades[2], 0, 0, zz + face * 6, bx * 2 + 2, 34, 12, 0, { uv: [8, 16], collide: true });
    }
    // buildings
    const signWords = [...th.words], vWords = [...th.vwords];
    for (const s of [-1, 1]) {
      let z = z0;
      while (z > z1) {
        const w = rng.range(7, 15);
        if (rng.chance(0.1) && z < z0 - 10 && z > z1 + 10) {
          // alley gap with dark back wall
          const gw = 3.2;
          P.addBox(B, M.facades[rng.int(0, 3)], s * (bx + 9), 0, z - gw / 2, 2, 28, gw, 0, { uv: [8, 16], collide: true });
          B.col.add(s > 0 ? bx : -bx - 8, 0, z - gw, s > 0 ? bx + 8 : -bx, 30, z, {});
          B.pool.add(new THREE.Vector3(s * (bx + 3), 3, z - gw / 2), rng.pick(th.neon), 6, 6);
          z -= gw; continue;
        }
        const h = rng.range(14, 38), depth = rng.range(9, 14), cz = z - w / 2, cx = s * (bx + depth / 2);
        const v = rng.int(0, 3);
        P.addBox(B, M.facades[v], cx, 0, cz, depth, h, w, 0, { uv: [8, 16], collide: true });
        // parapet + roof clutter
        P.addBox(B, M.darkMetal, cx, h, cz, depth + 0.3, 0.5, w + 0.3, 0, { uv: [2, 2] });
        // storefront
        const lit = rng.chance(0.45);
        const sc = rng.pick(th.neon);
        P.shopfront(B, s * bx, cz, s, Math.min(w - 1.6, 6.5), lit, sc);
        if (rng.chance(0.6 * th.signDensity * 1.2)) P.wallSign(B, s * bx, 4.6, cz, s, signWords[rng.int(0, signWords.length - 1)], rng.pick(th.neon), w - 2);
        if (rng.chance(th.signDensity)) {
          const n = rng.chance(0.3) ? 2 : 1;
          for (let k = 0; k < n; k++) P.verticalSign(B, s * (bx - 0.75), rng.range(4.2, 8.5) + k * 0.5, cz + (n === 2 ? (k ? 1 : -1) * w * 0.25 : rng.range(-w / 4, w / 4)), s, vWords[rng.int(0, vWords.length - 1)], rng.pick(th.neon));
        }
        // vertical neon trim on building edge
        if (rng.chance(0.35)) B.batch.add(P.PROP_GEO.box, M.trim, mat4(s * (bx + 0.05), h / 2 + 2, z - 0.1, 0, 0.08, h - 4, 0.08), { color: rng.pick(th.neon) });
        // AC units & fire escape bits
        for (let k = 0; k < 3; k++) if (rng.chance(0.5)) P.acUnit(B, s * bx, rng.range(5, h - 3), cz + rng.range(-w / 3, w / 3), s);
        if (rng.chance(0.3)) {
          for (let fy = 5; fy < h - 3; fy += 4) {
            P.addBox(B, M.darkMetal, s * (bx - 0.6), fy, cz, 1.2, 0.08, Math.min(4, w - 2), 0, {});
            P.addBox(B, M.darkMetal, s * (bx - 1.15), fy, cz, 0.05, 1.0, Math.min(4, w - 2), 0, {});
          }
        }
        z -= w;
      }
    }
    // background towers
    for (let i = 0; i < 26; i++) {
      const s = i % 2 ? 1 : -1, x = s * rng.range(30, 80), z = rng.range(z1 - 40, z0 + 20);
      const w = rng.range(10, 22), h = rng.range(40, 120);
      P.addBox(B, M.farFacades[i % 2], x, 0, z, w, h, w, 0, { uv: [8, 16] });
      if (rng.chance(0.5)) B.batch.add(P.PROP_GEO.box, M.trim, mat4(x - s * w / 2, h / 2, z, 0, 0.3, h * 0.9, 0.3), { color: rng.pick(th.neon) });
    }
    for (let i = 0; i < 6; i++) {
      const x = rng.range(-40, 40), h = rng.range(60, 140), w = rng.range(14, 24);
      P.addBox(B, M.farFacades[i % 2], x, 0, z1 - rng.range(30, 70), w, h, w, 0, { uv: [8, 16] });
    }
    // lamps
    let side = 1;
    for (let z = z0 - 6; z > z1 + 4; z -= rng.range(16, 22)) { P.lampPost(B, side * 7.3, z, side, th.lamp); side = -side; }
    // cables
    for (let z = z0 - 3; z > z1; z -= rng.range(5, 11) / th.cableDensity) {
      const n = rng.int(1, 3);
      for (let k = 0; k < n; k++) {
        const a = new THREE.Vector3(-bx, rng.range(7, 15), z + rng.range(-1, 1));
        const b = new THREE.Vector3(bx, rng.range(7, 15), z + rng.range(-3, 3));
        P.cable(B, a, b, rng.range(0.8, 2.8), rng.range(0.02, 0.05));
      }
      if (rng.chance(0.25)) { // longitudinal cable bundle
        const sx = rng.sign() * rng.range(6, 8.8), y = rng.range(6, 11);
        P.cable(B, new THREE.Vector3(sx, y, z), new THREE.Vector3(sx + rng.range(-1, 1), y + rng.range(-1, 1), z - rng.range(8, 14)), rng.range(0.4, 1.2), 0.04);
      }
    }
    // street props
    for (let z = z0 - 8; z > z1 + 6; z -= rng.range(5, 9) / th.propDensity) {
      const s = rng.sign(), t = rng.next();
      let x = s * rng.range(7.5, 8.3);
      if (this._reserved(x, z)) continue;
      if (t < 0.18) P.dumpster(B, x, z, s > 0 ? Math.PI / 2 : -Math.PI / 2);
      else if (t < 0.36) P.trashBags(B, x, z);
      else if (t < 0.48) { P.crate(B, x, 0.15, z, 1.0); if (rng.chance(0.5)) P.crate(B, x, 1.15, z + 0.1, 0.8, 0.3); }
      else if (t < 0.58) P.barrel(B, x, z);
      else if (t < 0.66) P.vending(B, s * 8.5, z, s, rng.pick(th.neon));
      else if (t < 0.76) { x = s * rng.range(2.5, 4); if (!this._reserved(x, z, 4)) P.car(B, x, z, rng.range(-0.3, 0.3) + (rng.chance(0.5) ? Math.PI : 0)); }
      else if (t < 0.84) { x = s * rng.range(1, 4); if (!this._reserved(x, z, 3)) P.barrier(B, x, z, rng.range(-0.5, 0.5)); }
      else if (t < 0.9) { P.cone(B, s * rng.range(1, 5), z); P.cone(B, s * rng.range(1, 5), z + 1); }
      else P.steamVent(B, rng.range(-4, 4), z);
    }
    // explicit level props
    for (const p of this.def.props || []) {
      if (p.t === 'crate') P.crate(B, p.x, p.y || 0, p.z, p.s || 1, p.ry || 0);
      if (p.t === 'car') P.car(B, p.x, p.z, p.ry || 0);
      if (p.t === 'barrier') P.barrier(B, p.x, p.z, p.ry || 0);
      if (p.t === 'platform') P.addBox(B, M.darkMetal, p.x, p.y || 0, p.z, p.w, p.h, p.d, 0, { collide: true, uv: [2, 2] });
    }
    // hero crack decal
    if (d.heroCrack) {
      const g = new THREE.PlaneGeometry(3.5, 3.5); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: crackDecalTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
      m.position.set(d.heroCrack.x, 0.01, d.heroCrack.z); m.rotation.y = 0.4; this.group.add(m);
    }
    // fog cards & ground mist
    const fc = M.fogCard;
    for (let z = z0 - 10; z > z1; z -= 24) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 16), fc); m.position.set(0, 6, z); this.group.add(m);
    }
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(18, len), fc); mist.rotation.x = -Math.PI / 2; mist.position.set(0, 0.35, (z0 + z1) / 2); this.group.add(mist);
    this.ctx.refl.hidden.push(mist);
    // spawns
    this.spawns.player.pos.set(d.start?.x ?? 0, 0, d.start?.z ?? 6);
    this.spawns.flowers = d.flowers || [];
    this.spawns.enemies = d.enemies || [];
    this.spawns.notes = d.notes || [];
    this.spawns.holos = d.holos || [];
    this.spawns.checkpoints = d.checkpoints || [];
    this.spawns.goal = d.goal ? new THREE.Vector3(d.goal.x, 0, d.goal.z) : new THREE.Vector3(0, 0, -L + 4);
    this.bounds = { z0, z1 };
  }

  update(dt, time) {
    const M = this.mats;
    M.cone.uniforms.uTime.value = time; M.fogCard.uniforms.uTime.value = time;
    for (const s of this.signs) {
      if (!s.flicker) continue;
      const t = time * 9 + s.em.phase;
      const off = Math.sin(t) * Math.sin(t * 2.3) * Math.sin(t * 0.7) > 0.55 * (1 - s.flicker);
      const k = off ? 0.2 : s.base;
      s.mat.color.setScalar(k); s.em.mult = off ? 0.1 : 1;
    }
    for (const u of this.updaters) u(dt, time);
  }

  dispose() {
    this.ctx.scene.remove(this.group);
    this.ctx.refl.hidden.length = 0;
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !Object.values(this.mats).includes(o.material)) o.material.dispose?.(); });
  }
}
