// Cinematic split-tone grade applied after tone mapping: slightly muted saturation,
// cool teal shadows, warm highlights (the reference art's look). Cheap, one pass, merged into an EffectPass.
import { Effect } from 'postprocessing';
import { Uniform, Vector3 } from 'three';

const frag = /* glsl */ `
uniform float uSat;
uniform vec3 uShadow;
uniform vec3 uHigh;
uniform float uSplit;
uniform float uGamma;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  // linear-space thresholds; multiplicative tints keep black at black (no milky lift)
  float sh = 1.0 - smoothstep(0.0, 0.18, l);
  float hi = smoothstep(0.12, 0.7, l);
  c *= mix(vec3(1.0), uShadow, sh * uSplit);
  c *= mix(vec3(1.0), uHigh, hi * uSplit);
  c = pow(max(c, 0.0), vec3(uGamma)); // player brightness: lifts mid-tones, keeps black and white in place
  outputColor = vec4(max(c, 0.0), inputColor.a);
}`;

export class GradeEffect extends Effect {
  constructor({ saturation = 1.0, shadow = [0.88, 1.0, 1.14], highlight = [1.08, 1.01, 0.9], split = 1.0 } = {}) {
    super('GradeEffect', frag, {
      uniforms: new Map([
        ['uSat', new Uniform(saturation)],
        ['uShadow', new Uniform(new Vector3(...shadow))],
        ['uHigh', new Uniform(new Vector3(...highlight))],
        ['uSplit', new Uniform(split)],
        ['uGamma', new Uniform(1)],
      ]),
    });
  }
  set brightness(v) { this.uniforms.get('uGamma').value = 1 / Math.max(0.4, v); }
}
