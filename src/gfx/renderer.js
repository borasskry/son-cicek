import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode,
  VignetteEffect, NoiseEffect, BlendFunction, ChromaticAberrationEffect, SMAAEffect, SMAAPreset,
} from 'postprocessing';
import { PlanarReflection } from './reflection.js';
import { VolumetricPass, VolumeEffect } from './volumetric.js';

export const QUALITY = {
  low: { label: 'Düşük', pr: 0.75, refl: 0.2, rain: 2500, lights: 4, smaa: false, msaa: 0, bloomRes: 0.5, ripples: 120, chroma: false, texSize: 512, vol: null },
  medium: { label: 'Orta', pr: 1.0, refl: 0.35, rain: 5000, lights: 6, smaa: true, msaa: 0, bloomRes: 0.5, ripples: 250, chroma: true, texSize: 1024, vol: { scale: 0.25, steps: 10, lights: 8 } },
  high: { label: 'Yüksek', pr: 1.5, refl: 0.5, rain: 8000, lights: 8, smaa: true, msaa: 0, bloomRes: 0.5, ripples: 400, chroma: true, texSize: 1024, vol: { scale: 0.33, steps: 14, lights: 10 } },
  ultra: { label: 'Ultra', pr: 2.0, refl: 0.75, rain: 12000, lights: 10, smaa: false, msaa: 4, bloomRes: 0.75, ripples: 600, chroma: true, texSize: 1024, vol: { scale: 0.5, steps: 20, lights: 12 } },
};

export class Renderer {
  constructor(container, quality = 'high') {
    this.container = container;
    const r = (this.renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', antialias: false, stencil: false, depth: false }));
    r.setClearColor(0x05070c, 1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    container.appendChild(r.domElement);
    r.domElement.id = 'game-canvas';
    this.scene = null; this.camera = null;
    this.reflection = new PlanarReflection(r, { scale: 0.5 });
    this.setQuality(quality);
    addEventListener('resize', () => this.resize());
  }
  get canvas() { return this.renderer.domElement; }

  setQuality(q) {
    this.qName = q; this.q = QUALITY[q] || QUALITY.high;
    this.reflection.setScale(this.q.refl);
    this._composerDirty = true;
    this.resize();
  }

  // volumetric fog source: light pool + per-theme tuning
  setVolume(pool, params = {}) { this.volPool = pool; this.volParams = params; if (this.vol) { this.vol.pool = pool; } }
  setScene(scene, camera) { this.scene = scene; this.camera = camera; this._composerDirty = true; }

  _buildComposer() {
    if (this.composer) this.composer.dispose();
    const q = this.q, r = this.renderer;
    const comp = (this.composer = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: q.msaa }));
    comp.addPass(new RenderPass(this.scene, this.camera));
    this.vol = null; const pre = [];
    if (q.vol) {
      this.vol = new VolumetricPass(this.camera, q.vol); this.vol.pool = this.volPool || null;
      comp.addPass(this.vol); pre.push(new VolumeEffect(this.vol.texture));
    }
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.6, luminanceSmoothing: 0.25, intensity: 1.35, radius: 0.72, levels: 8, resolutionScale: q.bloomRes });
    this.tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.vignette = new VignetteEffect({ offset: 0.28, darkness: 0.72 });
    this.noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
    this.noise.blendMode.opacity.value = 0.14;
    comp.addPass(new EffectPass(this.camera, ...pre, this.bloom, this.tone, this.vignette));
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
    const pr = Math.min(devicePixelRatio || 1, this.q.pr) * (this.q.pr < 1 ? 1 : 1);
    this.renderer.setPixelRatio(this.q.pr < 1 ? this.q.pr : pr);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.composer) this.composer.setSize(w, h, false);
    this.reflection.resize();
  }

  render(dt, time) {
    if (!this.scene || !this.camera) return;
    if (this._composerDirty) this._buildComposer();
    this.reflection.update(this.scene, this.camera, time);
    if (this.vol && this.scene.fog) {
      const P = this.vol.params, V = this.volParams || {};
      P.fogColor.copy(this.scene.fog.color);
      P.density = this.scene.fog.density * (V.densityMul ?? 1.0);
      P.strength = V.strength ?? 0.22; P.ambient = V.ambient ?? 0.12;
    }
    this.composer.render(dt);
  }
}
