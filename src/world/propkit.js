// Street furniture modelled in tools/blender/props.py: one GLB, one shared atlas, one bone per prop.
// takeApart() turns it into plain geometries (metres, each around its own origin) that the world batcher merges, so a
// whole street of cars, lamps and crates is still one draw call per chunk. Vertex colour tints only the paint: the
// colour map's alpha says how much of a texel is paint (rust, bare steel, glass rims and decals keep their colours).
// Without the file (?glb=0, load failure) has() is false and props.js builds its simple shapes.
import * as THREE from 'three';
import { preloadGLB } from '../gfx/glb.js';

const URL_ = 'models/props.glb';
let KIT = null, mat = null;
export const has = () => !!KIT;
export const piece = (name) => KIT && KIT[name];
export const propMaterial = () => mat;

export function tintPaint(m) {
  m.vertexColors = true;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_fragment>', 'vec4 texel = texture2D(map, vMapUv); diffuseColor.rgb *= texel.rgb;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, texel.a);');
  };
  m.customProgramCacheKey = () => 'tint-paint';
  return m;
}

export function takeApart(gltf) {
  const kit = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const g = o.geometry, ix = g.index.array, J = g.attributes.skinIndex, bones = o.skeleton.bones, kind = o.material.name;
    if (kind === 'body') mat ||= tintPaint(o.material.clone());
    const by = bones.map(() => []);
    for (let i = 0; i < ix.length; i += 3) by[J.getX(ix[i])].push(ix[i], ix[i + 1], ix[i + 2]);
    const v = new THREE.Vector3();
    by.forEach((list, b) => {
      if (!list.length) return;
      const c = new THREE.Vector3().setFromMatrixPosition(bones[b].matrixWorld), map = new Map(), idx = [], P = [], N = [], U = [];
      for (const i of list) {
        if (!map.has(i)) {
          map.set(i, map.size); v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.bindMatrix); P.push(v.x - c.x, v.y - c.y, v.z - c.z);
          v.fromBufferAttribute(g.attributes.normal, i).normalize(); N.push(v.x, v.y, v.z); U.push(g.attributes.uv.getX(i), g.attributes.uv.getY(i));
        }
        idx.push(map.get(i));
      }
      // slivers come out of the exporter without a normal, and normalize(0) in a shader is NaN (a black frame through bloom)
      const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
      for (let t = 0; t < idx.length; t += 3) for (let q = 0; q < 3; q++) {
        const i = idx[t + q] * 3; if (N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2] > 0.5) continue;
        A.fromArray(P, idx[t] * 3); B.fromArray(P, idx[t + 1] * 3).sub(A); D.fromArray(P, idx[t + 2] * 3).sub(A); B.cross(D); if (B.lengthSq() > 0) B.normalize(); else B.set(0, 1, 0); B.toArray(N, i);
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); out.setIndex(idx);
      (kit[bones[b].name] ||= {})[kind] = out;
    });
  });
  return kit;
}

export async function loadProps() {
  let off = false; try { const q = new URLSearchParams(location.search); off = q.get('glb') === '0' || q.get('props') === '0'; } catch { /* not in a browser */ }
  if (KIT || off) return has();
  const g = await preloadGLB(URL_);
  if (g) { try { KIT = takeApart(g); } catch (e) { KIT = null; console.warn('[props]', e.message); } }
  return has();
}

// a prop as its own little object (things that move: the beetles): { geo, eye, glow, mat }, paint tinted with `color`
export function loose(name, color = 0xffffff) {
  const k = piece(name); if (!k) return null;
  const geo = k.body.clone(), c = new THREE.Color(color), a = new Float32Array(geo.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return { geo, eye: k.eye, glow: k.glow, mat };
}
