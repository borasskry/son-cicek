import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode,
  VignetteEffect, NoiseEffect, BlendFunction, ChromaticAberrationEffect, SMAAEffect, SMAAPreset, DepthOfFieldEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { PlanarReflection } from './reflection.js';
import { VolumetricPass, VolumeEffect } from './volumetric.js';
import { GradeEffect } from './grade.js';
import { followKey, tagShadows } from './lighting.js';

export const QUALITY = {
  low: { label: 'Düşük', pr: 1.0, refl: 0.2, rain: 2500, lights: 4, smaa: false, msaa: 0, bloomRes: 0.5, ripples: 120, splash: 30, steam: 0.5, shadow: 0, chroma: false, texSize: 512, vol: null, ao: null, dof: false },
  medium: { label: 'Orta', pr: 1.25, refl: 0.35, rain: 5000, lights: 6, smaa: true, msaa: 0, bloomRes: 0.5, ripples: 250, splash: 60, steam: 0.8, shadow: 1024, chroma: true, texSize: 1024, vol: { scale: 0.25, steps: 10, lights: 8 }, ao: { half: true, samples: 8 }, dof: false },
  high: { label: 'Yüksek', pr: 1.5, refl: 0.5, rain: 8000, lights: 8, smaa: true, msaa: 0, bloomRes: 0.5, ripples: 400, splash: 100, steam: 1, shadow: 2048, chroma: true, texSize: 1024, vol: { scale: 0.33, steps: 14, lights: 10 }, ao: { half: true, samples: 12 }, dof: true },
  ultra: { label: 'Ultra', pr: 2.0, refl: 0.75, rain: 12000, lights: 10, smaa: true, msaa: 0, bloomRes: 0.75, ripples: 600, splash: 160, steam: 1.25, shadow: 2048, chroma: true, texSize: 1024, vol: { scale: 0.5, steps: 20, lights: 12 }, ao: { half: false, samples: 16 }, dof: true },
};

export class Renderer {
  constructor(container, quality = 'high') {
    this.container = container;
    const r = (this.renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', antialias: false, stencil: false, depth: false }));
    r.setClearColor(0x05070c, 1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; // drawn once per frame (see render)
    container.appendChild(r.domElement);
    r.domElement.id = 'game-canvas';
    this.scene = null; this.camera = null;
    this.reflection = new PlanarReflection(r, { scale: 0.5 });
    this.setQuality(quality);
    addEventListener('resize', () => this.resize());
  }
  get canvas() { return this.renderer.domElement; }

  setQuality(q) {
    this.qName = q; this.q = QUALITY[q] || QUALITY.high; this.resScale = 1;
    this.reflection.setScale(this.q.refl);
    this._setShadows(this.q.shadow);
    this._composerDirty = true;
    this.resize();
  }

  // shadows on/off changes every lit program, so materials are flagged for a rebuild
  _setShadows(size) {
    const sm = this.renderer.shadowMap, on = size > 0;
    if (sm.enabled !== on) { sm.enabled = on; this.scene?.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); }
  }
  // player's brightness setting (1 = as designed)
  setBrightness(v) { this.brightness = v; if (this.grade) this.grade.brightness = v; }

  // volumetric fog source: light pool + per-theme tuning
  setVolume(pool, params = {}) { this.volPool = pool; this.volParams = params; if (this.vol) { this.vol.pool = pool; } }
  // depth of field target (world units); damped each frame
  setFocus(dist, range, bokeh) { this.focus = { dist, range, bokeh }; }
  setScene(scene, camera) { this.scene = scene; this.camera = camera; this._composerDirty = true; }

  _buildComposer() {
    if (this.composer) this.composer.dispose();
    const q = this.q, r = this.renderer;
    const comp = (this.composer = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: q.msaa }));
    comp.addPass(new RenderPass(this.scene, this.camera));
    this.ao = null;
    if (q.ao) {
      const sz = r.getDrawingBufferSize(new THREE.Vector2());
      const ao = (this.ao = new N8AOPostPass(this.scene, this.camera, sz.x, sz.y));
      Object.assign(ao.configuration, { aoRadius: 2.0, distanceFalloff: 1.0, intensity: 3.6, aoSamples: q.ao.samples, denoiseSamples: 6, denoiseRadius: 8, halfRes: q.ao.half, color: new THREE.Color(0, 0, 0), gammaCorrection: false });
      comp.addPass(ao);
    }
    this.vol = null; const pre = [];
    if (q.vol) {
      this.vol = new VolumetricPass(this.camera, q.vol); this.vol.pool = this.volPool || null;
      comp.addPass(this.vol); pre.push(new VolumeEffect(this.vol.texture));
    }
    this.dof = null;
    if (q.dof) {
      // fog must be composited before the DOF blur samples the frame
      if (pre.length) { comp.addPass(new EffectPass(this.camera, ...pre)); pre.length = 0; }
      this.dof = new DepthOfFieldEffect(this.camera, { focusDistance: 4, focusRange: 6, bokehScale: 1.2, resolutionScale: 0.5 });
      pre.push(this.dof);
    }
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.0, luminanceSmoothing: 0.35, intensity: 1.15, radius: 0.72, levels: 8, resolutionScale: q.bloomRes });
    this.tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.vignette = new VignetteEffect({ offset: 0.3, darkness: 0.42 });
    this.grade = new GradeEffect(); this.grade.brightness = this.brightness ?? 1;
    this.noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
    this.noise.blendMode.opacity.value = 0.07;
    comp.addPass(new EffectPass(this.camera, ...pre, this.bloom, this.tone, this.grade, this.vignette));
    if (q.smaa) comp.addPass(new EffectPass(this.camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM })));
    const last = [];
    if (q.chroma) { this.chroma = new ChromaticAberrationEffect({ offset: new THREE.Vector2(0.0007, 0.0005), radialModulation: true, modulationOffset: 0.25 }); last.push(this.chroma); }
    last.push(this.noise);
    comp.addPass(new EffectPass(this.camera, ...last));
    this._composerDirty = false;
    this.resize();
  }

  resize() {
    const w = this.container.clientWidth || innerWidth, h = this.container.clientHeight || innerHeight;
    // resScale: dynamic resolution (0.6–1) driven by the game's 60 fps governor
    const pr = Math.min(devicePixelRatio || 1, this.q.pr) * (this.resScale ?? 1);
    this.renderer.setPixelRatio(Math.max(0.5, pr));
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.composer) this.composer.setSize(w, h, false);
    this.reflection.resize();
  }

  // 60 fps governor: called every frame with the raw frame time. Lowers the render resolution in
  // 10% steps (down to 60%) while frames stay slow and raises it again once there is headroom.
  // Resizes at most every 2 s (render targets are reallocated), so it never oscillates per frame.
  govern(rawMs) {
    if (rawMs > 250) return; // tab switch / hitch
    const g = this._gov || (this._gov = { ema: 16.7, slow: 0, fast: 0, cool: 3 });
    g.ema += (rawMs - g.ema) * 0.05; g.cool -= rawMs / 1000;
    const sec = rawMs / 1000;
    if (g.ema > 19) { g.slow += sec; g.fast = 0; } else if (g.ema < 14.5) { g.fast += sec; g.slow = 0; } else { g.slow = 0; g.fast = 0; }
    if (g.cool > 0) return;
    const s = this.resScale ?? 1;
    if (g.slow > 1.5 && s > 0.6) this.setResScale(s - 0.1);
    else if (g.fast > 5 && s < 1) this.setResScale(s + 0.1);
  }
  setResScale(v) {
    this.resScale = Math.round(Math.min(1, Math.max(0.6, v)) * 10) / 10;
    const g = this._gov; if (g) { g.cool = 2; g.slow = 0; g.fast = 0; }
    this.resize();
  }

  render(dt, time) {
    if (!this.scene || !this.camera) return;
    if (this._composerDirty) this._buildComposer();
    const key = this.scene.userData.key;
    if (this.renderer.shadowMap.enabled && key) {
      const n = this.q.shadow;
      if (key.shadow.mapSize.x !== n) { key.shadow.mapSize.set(n, n); key.shadow.map?.dispose(); key.shadow.map = null; }
      if (!((this._tagT = (this._tagT ?? 0) - dt) > 0)) { this._tagT = 0.5; tagShadows(this.scene); } // new enemies, flowers…
      followKey(key, this.camera, n);
      this.renderer.shadowMap.needsUpdate = true; // the first pass (reflection or main) draws it, the rest reuse it
    }
    this.reflection.update(this.scene, this.camera, time);
    if (this.dof && this.focus) {
      const c = this.dof.cocMaterial, f = this.focus, k = Math.min(1, dt * 4);
      c.focusDistance += (f.dist - c.focusDistance) * k; c.focusRange += (f.range - c.focusRange) * k;
      this.dof.bokehScale += (f.bokeh - this.dof.bokehScale) * k;
    }
    if (this.vol && this.scene.fog) {
      const P = this.vol.params, V = this.volParams || {};
      P.fogColor.copy(this.scene.fog.color);
      P.density = this.scene.fog.density * (V.densityMul ?? 1.0);
      P.strength = V.strength ?? 0.22; P.ambient = V.ambient ?? 0.12;
    }
    this.composer.render(dt);
  }
}
