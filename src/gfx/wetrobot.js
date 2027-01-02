// Rain-wet robot metal: beaded droplets, drops sliding down with glossy trails, and
// glossier up-facing surfaces. Injected into MeshStandardMaterial (needs a normalMap for uv + tbn).
import { Color } from 'three';
// rim: sky light catching the silhouette, set per district (gfx/lighting.js), so robots stand out from the dark street
export const WET = { time: { value: 0 }, rim: { value: new Color(0.3, 0.36, 0.48) } };

const HEAD = /* glsl */ `
uniform float uWetTime;
uniform float uWetAmt;
varying float vWetUp;
float wH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// xy: outward slope for the normal, z: water mask, w: trail mask
vec4 wDrops(vec2 uv, float t) {
  vec4 o = vec4(0.0);
  // static beads
  vec2 g = uv * vec2(10.0, 10.0);
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = wH(id);
  vec2 c = (vec2(wH(id + 1.3), wH(id + 7.1)) - 0.5) * 0.55;
  float r = mix(0.09, 0.22, wH(id + 3.7)) * step(0.3, h);
  vec2 d = f - c;
  float m = 1.0 - smoothstep(r * 0.55, r, length(d));
  o.xy += d / max(r, 1e-3) * m; o.z += m;
  // sliding drops in columns (v decreases = downwards on robot parts)
  vec2 g2 = uv * vec2(7.0, 1.6);
  float col = floor(g2.x), hc = wH(vec2(col, 3.7));
  float act = step(0.45, hc);
  float y = fract(g2.y + t * (0.18 + hc * 0.35) + hc * 10.0);
  vec2 f2 = vec2(fract(g2.x) - 0.5 - (hc - 0.5) * 0.4, y - 0.5);
  vec2 e = vec2(f2.x, f2.y * 0.22);
  float r2 = 0.12;
  float m2 = (1.0 - smoothstep(r2 * 0.5, r2, length(e))) * act;
  o.xy += vec2(e.x, e.y * 2.0) / r2 * m2; o.z += m2;
  // wet trail above the drop
  o.w = (1.0 - smoothstep(0.02, 0.06, abs(f2.x))) * smoothstep(0.0, 0.05, f2.y) * (1.0 - smoothstep(0.05, 0.5, f2.y)) * act;
  return o;
}
`;

// space 'uv': droplets follow the texture (tiling metal). 'bind': they follow the body itself, for atlas-textured robots
export function makeRobotWet(material, amount = 1, space = 'uv', scale = 1) {
  const bind = space === 'bind', UV = bind ? 'vWetUv' : 'vNormalMapUv';
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uWetTime = WET.time;
    sh.uniforms.uWetAmt = { value: amount }; if (bind) { sh.uniforms.uWetScale = { value: scale }; sh.uniforms.uRim = WET.rim; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWetUp;' + (bind ? '\nvarying vec2 vWetUv; uniform float uWetScale;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + (bind ? `\n  vWetUv = vec2(atan(position.x, position.z) * 0.45, position.y * 1.15) * uWetScale;` : ''))
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n  vWetUp = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD + (bind ? '\nvarying vec2 vWetUv; uniform vec3 uRim;' : ''))
      .replace('#include <opaque_fragment>', (bind ? '  { float rimF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); outgoingLight += uRim * (rimF * rimF * rimF) * (0.3 + 0.7 * wUp); }\n' : '') + '#include <opaque_fragment>')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  vec4 wD = wDrops(${UV}, uWetTime);
  // fade sub-pixel droplets out instead of letting them shimmer
  float wAA = 1.0 - smoothstep(0.25, 0.6, length(fwidth(${UV} * 10.0)));
  float wUp = clamp(vWetUp * 0.5 + 0.5, 0.0, 1.0);
  float wMask = clamp(wD.z, 0.0, 1.0) * wAA * uWetAmt;
  float wTrail = wD.w * wAA * uWetAmt;
  // a wet film, not a mirror: up-facing metal at ~0.14 reflected the street so cleanly the skull read as glass
  roughnessFactor = max(roughnessFactor * mix(0.95, 0.7, wUp * uWetAmt), 0.3);
  roughnessFactor = mix(roughnessFactor, 0.06, max(wMask, wTrail * 0.6));
  diffuseColor.rgb *= 1.0 - 0.18 * uWetAmt * wUp;
  vec2 wSlope = wD.xy * wAA * uWetAmt * 0.9;`)
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale;\n  mapN.xy = mix(mapN.xy, wSlope, clamp(wMask * 1.3, 0.0, 1.0));');
  };
  material.customProgramCacheKey = () => 'rwet' + (bind ? 'b' : '');
  return material;
}
