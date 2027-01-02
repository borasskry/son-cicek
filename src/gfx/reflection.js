// Half-res planar reflection for wet ground + material injection.
import * as THREE from 'three';

export class PlanarReflection {
  constructor(renderer, { scale = 0.5, height = 0 } = {}) {
    this.renderer = renderer;
    this.scale = scale;
    this.height = height;
    this.enabled = scale > 0;
    this.camera = new THREE.PerspectiveCamera();
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 0 });
    this.rt.texture.generateMipmaps = true;
    this.rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.textureMatrix = new THREE.Matrix4();
    this.uniforms = {
      tReflect: { value: this.rt.texture },
      uTexMatrix: { value: this.textureMatrix },
      uReflOn: { value: this.enabled ? 1 : 0 },
      uReflTime: { value: 0 },
    };
    this._v = {
      normal: new THREE.Vector3(0, 1, 0), refl: new THREE.Vector3(), cam: new THREE.Vector3(),
      look: new THREE.Vector3(), target: new THREE.Vector3(), rot: new THREE.Matrix4(),
      plane: new THREE.Plane(), clip: new THREE.Vector4(), q: new THREE.Vector4(), view: new THREE.Vector3(),
    };
    this.hidden = []; this.far = [];
  }
  setScale(s) { this.scale = s; this.enabled = s > 0; this.uniforms.uReflOn.value = this.enabled ? 1 : 0; this.resize(); }
  resize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const s = Math.max(this.scale, 0.1);
    this.rt.setSize(Math.max(16, Math.floor(size.x * s)), Math.max(16, Math.floor(size.y * s)));
  }
  update(scene, camera, time) {
    this.uniforms.uReflTime.value = time;
    if (!this.enabled) return;
    const v = this._v, cam = this.camera;
    const planePos = new THREE.Vector3(0, this.height, 0);
    v.cam.setFromMatrixPosition(camera.matrixWorld);
    v.view.subVectors(planePos, v.cam);
    if (v.view.dot(v.normal) > 0) return; // camera below plane
    v.view.reflect(v.normal).negate().add(planePos);
    v.rot.extractRotation(camera.matrixWorld);
    v.look.set(0, 0, -1).applyMatrix4(v.rot).add(v.cam);
    v.target.subVectors(planePos, v.look).reflect(v.normal).negate().add(planePos);
    cam.position.copy(v.view);
    cam.up.set(0, 1, 0).applyMatrix4(v.rot).reflect(v.normal);
    cam.lookAt(v.target);
    cam.far = camera.far; cam.near = camera.near;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.textureMatrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // oblique clip plane
    v.plane.setFromNormalAndCoplanarPoint(v.normal, planePos).applyMatrix4(cam.matrixWorldInverse);
    v.clip.set(v.plane.normal.x, v.plane.normal.y, v.plane.normal.z, v.plane.constant);
    const pm = cam.projectionMatrix.elements;
    v.q.x = (Math.sign(v.clip.x) + pm[8]) / pm[0];
    v.q.y = (Math.sign(v.clip.y) + pm[9]) / pm[5];
    v.q.z = -1.0; v.q.w = (1.0 + pm[10]) / pm[14];
    v.clip.multiplyScalar(2.0 / v.clip.dot(v.q));
    pm[2] = v.clip.x; pm[6] = v.clip.y; pm[10] = v.clip.z + 1.0 - 0.003; pm[14] = v.clip.w;

    for (const o of this.hidden) o.visible = false;
    const far = this.far.filter((o) => o.visible); for (const o of far) o.visible = false; // too distant to matter in a blurred wet street
    const r = this.renderer, prevRT = r.getRenderTarget();
    const fog = scene.fog;
    r.setRenderTarget(this.rt); r.clear();
    r.render(scene, cam);
    r.setRenderTarget(prevRT);
    scene.fog = fog;
    for (const o of this.hidden) o.visible = true;
    for (const o of far) o.visible = true;
  }
}

// Inject wet reflections into a MeshStandardMaterial.
export function makeWet(material, refl, { strength = 1.0, streak = 1.0, base = 0.15, puddle = 0.64, ripples = 1.0 } = {}) {
  material.userData.wet = true;
  const u = { uWetStrength: { value: strength }, uStreak: { value: streak }, uWetBase: { value: base }, uPuddle: { value: puddle }, uRipple: { value: ripples } };
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, refl.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uTexMatrix;\nvarying vec4 vReflCoord;\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wp4 = modelMatrix * vec4(transformed, 1.0);\nvReflCoord = uTexMatrix * wp4;\nvWPos = wp4.xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tReflect; uniform float uReflOn; uniform float uWetStrength; uniform float uStreak; uniform float uWetBase; uniform float uReflTime;
uniform float uPuddle; uniform float uRipple;
varying vec4 vReflCoord; varying vec3 vWPos;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y); }
// expanding raindrop rings -> horizontal normal gradient
vec2 wRipples(vec2 p, float t) {
  vec2 g = vec2(0.0);
  for (int L = 0; L < 3; L++) {
    float sc = 1.7 + float(L) * 0.83;
    vec2 q = p * sc + float(L) * 7.31;
    vec2 id = floor(q), f = fract(q) - 0.5;
    vec2 c = (vec2(wHash(id), wHash(id + 3.1)) - 0.5) * 0.5;
    float tt = fract(t * (0.8 + 0.3 * wHash(id + 1.7)) + wHash(id + 9.7));
    vec2 d = f - c; float r = length(d), R = tt * 0.42;
    float ring = sin((r - R) * 70.0) * smoothstep(0.07, 0.0, abs(r - R)) * (1.0 - tt) * (1.0 - tt);
    g += d / max(r, 1e-3) * ring;
  }
  return g;
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  // world-space puddles break the texture tiling: dark, mirror-smooth pools
  // + a fine octave so pool edges break up into ragged patches instead of one smooth mirror lake
  float wPn = wNoise(vWPos.xz * 0.13) * 0.55 + wNoise(vWPos.xz * 0.41 + 13.1) * 0.3 + wNoise(vWPos.xz * 1.9 + 5.3) * 0.15;
  float wPud = smoothstep(uPuddle, uPuddle + 0.04, wPn);
  roughnessFactor = mix(roughnessFactor * 0.85, 0.035, wPud);
  diffuseColor.rgb *= mix(1.0, 0.5, wPud);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    float wMask = (1.0 - smoothstep(0.05, 0.5, roughnessFactor)) * uRipple;
    if (wMask > 0.01) {
      vec2 rg = wRipples(vWPos.xz, uReflTime);
      normal = normalize(normal + (viewMatrix * vec4(rg.x, 0.0, rg.y, 0.0)).xyz * 0.35 * wMask);
      normal = mix(normal, nonPerturbedNormal, wPud * 0.4); // pools are flatter than the asphalt grain (some grain shows through)
      normal = normalize(normal + (viewMatrix * vec4(rg.x, 0.0, rg.y, 0.0)).xyz * 0.25 * wPud);
    }
  }`)
      .replace('#include <opaque_fragment>', `
{
  float wet = 1.0 - smoothstep(0.03, 0.7, roughnessFactor);
  vec3 vdir = normalize(vViewPosition);
  float fres = pow(1.0 - clamp(dot(nonPerturbedNormal, vdir), 0.0, 1.0), 4.0);
  vec3 pert = normal - nonPerturbedNormal;
  // rain ripples distortion
  float rip = sin(vWPos.x * 9.0 + uReflTime * 3.0) * sin(vWPos.z * 8.0 - uReflTime * 2.3);
  // asphalt grain breaks the image up (puddles stay crisp: their roughness is ~0.035)
  float wGrain = smoothstep(0.06, 0.3, roughnessFactor);
  vec2 uv = vReflCoord.xy / vReflCoord.w + pert.xy * mix(0.06, 0.11, wGrain) + rip * 0.0015 * wet;
  vec3 rc = vec3(0.0);
  if (uReflOn > 0.5) {
    // long vertical streaks on wet asphalt (reference look) instead of a sharp mirror image
    float spread = mix(0.004, 0.1, roughnessFactor) * uStreak;
    float bias = roughnessFactor * 5.5;
    rc += texture2D(tReflect, uv, bias).rgb * 0.24;
    rc += texture2D(tReflect, uv + vec2(0.0, spread * 0.33), bias).rgb * 0.19;
    rc += texture2D(tReflect, uv - vec2(0.0, spread * 0.33), bias).rgb * 0.19;
    rc += texture2D(tReflect, uv + vec2(0.0, spread * 0.75), bias + 1.0).rgb * 0.14;
    rc += texture2D(tReflect, uv - vec2(0.0, spread * 0.75), bias + 1.0).rgb * 0.14;
    rc += texture2D(tReflect, uv - vec2(0.0, spread * 1.3), bias + 2.0).rgb * 0.10;
  }
  float k = (uWetBase + (1.0 - uWetBase) * wet) * mix(0.35, 1.0, fres) * uWetStrength;
  outgoingLight = outgoingLight * (1.0 - 0.3 * wet) + rc * k;
}
#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'wet2';
  material.needsUpdate = true;
  return material;
}
