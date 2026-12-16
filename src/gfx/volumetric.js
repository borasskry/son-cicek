// Screen-space volumetric fog: low-res raymarch through the depth buffer that accumulates
// in-scattered light from the nearest neon / lamp emitters (street lamps are downward spot cones
// -> visible light shafts), plus drifting noise-modulated ambient haze. Composited additively
// before bloom/tone mapping by VolumeEffect.
import * as THREE from 'three';
import { Pass, Effect } from 'postprocessing';

const MAXL = 12;

const FRAG = /* glsl */`
#include <packing>
uniform sampler2D tDepth;
uniform mat4 uProjInv; uniform mat4 uViewInv;
uniform vec3 uCamPos; uniform float uNear; uniform float uFar;
uniform vec3 uLPos[MAXL]; uniform vec3 uLCol[MAXL]; uniform float uLSpot[MAXL]; uniform int uCount;
uniform vec3 uFogCol; uniform float uDensity; uniform float uStrength; uniform float uAmbient;
uniform float uTime; uniform float uMaxDist; uniform float uFrame;
varying vec2 vUv;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float density(vec3 p) {
  vec3 q = p * 0.18 + vec3(uTime * 0.07, -uTime * 0.02, uTime * 0.05);
  float n = vnoise(q) * 0.65 + vnoise(q * 2.3 + 7.1) * 0.35;
  float h = exp(-max(p.y, 0.0) * 0.09);          // denser near the ground
  return uDensity * h * (0.35 + 1.3 * n);
}
void main() {
  float d = texture2D(tDepth, vUv).r;
  vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rv = v.xyz / v.w;
  float viewZ = d >= 1.0 ? -uFar : perspectiveDepthToViewZ(d, uNear, uFar);
  float dist = min(length(rv * (viewZ / rv.z)), uMaxDist);
  vec3 dir = normalize((uViewInv * vec4(rv, 0.0)).xyz);
  float stepLen = dist / float(STEPS);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.618034);
  vec3 acc = vec3(0.0); float T = 1.0;
  for (int i = 0; i < STEPS; i++) {
    float t = (float(i) + jitter) * stepLen;
    vec3 p = uCamPos + dir * t;
    float dn = density(p);
    vec3 L = uFogCol * uAmbient;
    for (int k = 0; k < MAXL; k++) {
      if (k >= uCount) break;
      vec3 lv = p - uLPos[k]; float r2 = dot(lv, lv);
      float a = 1.0 / (r2 + 1.1) * max(0.0, 1.0 - r2 * 0.012);
      if (uLSpot[k] > -1.5) { // spot pointing down: soft-edged cone -> light shaft
        float c = -lv.y * inversesqrt(r2 + 1e-4);
        a *= smoothstep(uLSpot[k], uLSpot[k] + 0.18, c) * 2.0 + 0.04;
      }
      L += uLCol[k] * a;
    }
    float s = dn * stepLen * smoothstep(0.5, 6.0, t); // fade fog right at the lens (camera inside a lamp cone)
    acc += L * s * T;
    T *= exp(-s * 0.6);
  }
  gl_FragColor = vec4(acc * uStrength, 1.0);
}`;

export class VolumetricPass extends Pass {
  constructor(camera, { scale = 0.33, steps = 12, lights = 10 } = {}) {
    super('VolumetricPass');
    this.needsSwap = false; this.needsDepthTexture = true;
    this.viewCam = camera; this.scale = scale; this.maxLights = Math.min(MAXL, lights);
    this.pool = null; this.frame = 0;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.rt.texture.name = 'Volumetric';
    this.rtB = this.rt.clone(); this.rtB.texture.name = 'VolumetricBlur';
    // low-res 13-tap blur: hides the jittered march pattern before upsampling
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tIn: { value: this.rt.texture }, uTexel: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: `uniform sampler2D tIn; uniform vec2 uTexel; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tIn, vUv).rgb * 0.16; float w = 0.16;
          for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236 + 0.26; float r = (i < 6) ? 1.3 : 2.6; float k = (i < 6) ? 0.09 : 0.05;
            c += texture2D(tIn, vUv + vec2(cos(a), sin(a)) * uTexel * r).rgb * k; w += k; }
          gl_FragColor = vec4(c / w, 1.0); }`,
      depthWrite: false, depthTest: false,
    });
    this.blurScene = new THREE.Scene();
    const bm = new THREE.Mesh(Pass.fullscreenGeometry, this.blurMat); bm.frustumCulled = false; this.blurScene.add(bm);
    this.params = { density: 0.05, strength: 0.6, ambient: 0.5, maxDist: 55, fogColor: new THREE.Color('#1a2840') };
    const lp = [], lc = [], ls = [];
    for (let i = 0; i < MAXL; i++) { lp.push(new THREE.Vector3()); lc.push(new THREE.Vector3()); ls.push(-2); }
    this.fullscreenMaterial = new THREE.ShaderMaterial({
      defines: { STEPS: steps, MAXL },
      uniforms: {
        tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, uViewInv: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() }, uNear: { value: 0.1 }, uFar: { value: 400 },
        uLPos: { value: lp }, uLCol: { value: lc }, uLSpot: { value: ls }, uCount: { value: 0 },
        uFogCol: { value: new THREE.Color() }, uDensity: { value: 0.05 }, uStrength: { value: 0.6 }, uAmbient: { value: 0.5 },
        uTime: { value: 0 }, uMaxDist: { value: 55 }, uFrame: { value: 0 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: FRAG, depthWrite: false, depthTest: false,
    });
    this._sorted = [];
  }
  get texture() { return this.rtB.texture; }
  setDepthTexture(t) { this.fullscreenMaterial.uniforms.tDepth.value = t; }
  setSize(w, h) { const W = Math.max(1, Math.round(w * this.scale)), H = Math.max(1, Math.round(h * this.scale)); this.rt.setSize(W, H); this.rtB.setSize(W, H); this.blurMat.uniforms.uTexel.value.set(1 / W, 1 / H); }
  render(renderer, inputBuffer) {
    const u = this.fullscreenMaterial.uniforms, cam = this.viewCam, P = this.params;
    u.uProjInv.value.copy(cam.projectionMatrixInverse); u.uViewInv.value.copy(cam.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(cam.matrixWorld); u.uNear.value = cam.near; u.uFar.value = cam.far;
    u.uDensity.value = P.density; u.uStrength.value = P.strength; u.uAmbient.value = P.ambient; u.uMaxDist.value = P.maxDist;
    u.uFogCol.value.copy(P.fogColor);
    const time = performance.now() / 1000; u.uTime.value = time; u.uFrame.value = (this.frame = (this.frame + 1) % 64);
    // nearest emitters to the camera
    let n = 0;
    if (this.pool) {
      const cp = u.uCamPos.value, list = this._sorted; list.length = 0;
      for (const e of this.pool.emitters) {
        if (!e.on || e.noFog) continue;
        const d = e.pos.distanceToSquared(cp); if (d > 2500) continue;
        e._vd = d; list.push(e);
      }
      list.sort((a, b) => a._vd - b._vd);
      for (const e of list) {
        if (n >= this.maxLights) break;
        let f = e.mult ?? 1;
        if (e.flicker) { const t = time * 13 + e.phase; f *= Math.sin(t) * Math.sin(t * 2.7) > 0.85 * (1 - e.flicker) ? 0.15 : 1; }
        const I = e.intensity * f * (e.fog ?? 1);
        if (I <= 0.01) continue;
        u.uLPos.value[n].copy(e.pos); u.uLCol.value[n].set(e.color.r * I, e.color.g * I, e.color.b * I);
        u.uLSpot.value[n] = e.spot ?? -2; n++;
      }
    }
    u.uCount.value = n;
    renderer.setRenderTarget(this.rt);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(this.rtB);
    renderer.render(this.blurScene, this.camera);
  }
  dispose() { this.rt.dispose(); this.rtB.dispose(); super.dispose(); }
}

// Additive composite (small blur hides the low-res dither pattern).
export class VolumeEffect extends Effect {
  constructor(texture) {
    super('VolumeEffect', /* glsl */`
      uniform sampler2D tVolume; uniform vec2 uTexel;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 v = texture2D(tVolume, uv).rgb * 0.2;
        vec2 o1 = uTexel * 1.2, o2 = uTexel * vec2(2.2, -0.6);
        v += texture2D(tVolume, uv + o1).rgb * 0.1; v += texture2D(tVolume, uv - o1).rgb * 0.1;
        v += texture2D(tVolume, uv + vec2(-o1.x, o1.y)).rgb * 0.1; v += texture2D(tVolume, uv + vec2(o1.x, -o1.y)).rgb * 0.1;
        v += texture2D(tVolume, uv + o2).rgb * 0.1; v += texture2D(tVolume, uv - o2).rgb * 0.1;
        v += texture2D(tVolume, uv + vec2(o2.y, o2.x)).rgb * 0.1; v += texture2D(tVolume, uv - vec2(o2.y, o2.x)).rgb * 0.1;
        v = v / (1.0 + max(v.r, max(v.g, v.b)) * 1.4); // soft cap: never wash the frame out
        outputColor = vec4(inputColor.rgb + v, inputColor.a);
      }`, { uniforms: new Map([['tVolume', new THREE.Uniform(texture)], ['uTexel', new THREE.Uniform(new THREE.Vector2(0.002, 0.002))]]) });
    this.tex = texture;
  }
  update() { const im = this.tex.image; if (im && im.width) this.uniforms.get('uTexel').value.set(1 / im.width, 1 / im.height); }
}
