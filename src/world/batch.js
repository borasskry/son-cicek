import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
export function mat4(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

// world-space planar UVs: su/sv = metres per texture tile
export function worldUV(g, su = 4, sv = su) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = p.getX(i) / su; v = p.getZ(i) / su; }
    else if (nx >= nz) { u = p.getZ(i) / su; v = p.getY(i) / sv; }
    else { u = p.getX(i) / su; v = p.getY(i) / sv; }
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

const CELL = 36, LOD_FAR = 40;
export class Batcher {
  constructor() { this.groups = new Map(); this.cells = new Map(); }
  add(geo, mat, matrix, { uv = null, color = null } = {}) {
    const g = geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (matrix) g.applyMatrix4(matrix);
    if (uv) worldUV(g, uv[0], uv[1]);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (color || mat.vertexColors) {
      const c = new THREE.Color(color ?? 0xffffff), arr = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
      if (!g.attributes.color || color) g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    if (!this.groups.has(mat)) this.groups.set(mat, []);
    this.groups.get(mat).push(g);
    return g;
  }
  // detailed props: `hi` up close, `lo` from LOD_FAR on, switched per CELL x CELL metres (three's LOD does it)
  addLod(hi, lo, mat, matrix, o) {
    const e = matrix.elements, x = Math.floor(e[12] / CELL), z = Math.floor(e[14] / CELL), k = x + ',' + z + mat.uuid;
    if (!this.cells.has(k)) this.cells.set(k, { x: (x + 0.5) * CELL, z: (z + 0.5) * CELL, hi: new Batcher(), lo: new Batcher() });
    const c = this.cells.get(k); c.hi.add(hi, mat, matrix, o); if (lo) c.lo.add(lo, mat, matrix, o); // no `lo`: only worth drawing up close
  }
  build(parent, { shadows = false } = {}) {
    const meshes = [];
    for (const c of this.cells.values()) {
      const lod = new THREE.LOD(); lod.position.set(c.x, 0, c.z); parent.add(lod);
      for (const [b, d] of [[c.hi, 0], [c.lo, LOD_FAR]]) {
        const g = new THREE.Group(), [m] = b.build(g, { shadows }); lod.addLevel(g, d, 0.06); if (!m) continue;
        m.geometry.translate(-c.x, 0, -c.z); m.geometry.computeBoundingSphere();
        if (d) { m.userData.shadowTagged = true; m.receiveShadow = true; } // far copies throw no shadow
      }
    }
    this.cells.clear();
    for (const [mat, list] of this.groups) {
      // homogenise attributes
      const hasColor = list.some((g) => g.attributes.color);
      for (const g of list) if (hasColor && !g.attributes.color) {
        const arr = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      }
      // shared vertices stay shared; the few unindexed shapes in the group get a trivial index
      for (const g of list) if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = shadows; m.receiveShadow = shadows;
      parent.add(m); meshes.push(m);
      list.forEach((g) => g.dispose());
    }
    this.groups.clear();
    return meshes;
  }
}
