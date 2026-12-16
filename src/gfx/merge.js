// Collapse static sibling meshes that share a material into one mesh per (parent, material).
// Hierarchy (animated joints) is kept; only leaf meshes directly under the same parent are merged.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function collectRefs(v, set, depth = 0) {
  if (!v || depth > 3) return;
  if (v.isObject3D) { set.add(v); return; }
  if (Array.isArray(v)) { v.forEach((x) => collectRefs(x, set, depth + 1)); return; }
  if (typeof v === 'object' && !v.isMaterial && !v.isColor) for (const k in v) collectRefs(v[k], set, depth + 1);
}

export function mergeStatic(root, refs = null) {
  const keep = new Set(); if (refs) collectRefs(refs, keep);
  const groups = [];
  root.traverse((o) => { if (o.children.length) groups.push(o); });
  let removed = 0;
  for (const parent of groups) {
    const buckets = new Map();
    for (const c of parent.children) {
      if (!c.isMesh || c.isInstancedMesh || c.isSkinnedMesh || c.children.length || keep.has(c) || !c.visible) continue;
      if (Array.isArray(c.material) || c.geometry.morphAttributes?.position) continue;
      const k = c.material.uuid + (c.castShadow ? 's' : '') + c.renderOrder;
      (buckets.get(k) || buckets.set(k, []).get(k)).push(c);
    }
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const geos = [];
      for (const m of list) {
        m.updateMatrix();
        let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aPack'].includes(name)) g.deleteAttribute(name);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        g.applyMatrix4(m.matrix);
        geos.push(g);
      }
      const names = Object.keys(geos[0].attributes).sort().join();
      if (!geos.every((g) => Object.keys(g.attributes).sort().join() === names)) { geos.forEach((g) => g.dispose()); continue; }
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, list[0].material);
      mesh.castShadow = list[0].castShadow; mesh.renderOrder = list[0].renderOrder; mesh.frustumCulled = list.every((m) => m.frustumCulled);
      for (const m of list) parent.remove(m); // source geometries may be shared module constants: never dispose here
      parent.add(mesh); removed += list.length - 1;
    }
  }
  return removed;
}
