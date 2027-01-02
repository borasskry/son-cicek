// Axis-aligned box world with a coarse XZ grid, ground queries, push-out and raycasts.
const CELL = 8;

export class CollisionWorld {
  constructor() { this.boxes = []; this.grid = new Map(); this.killY = -30; this.movers = []; }
  key(i, j) { return i * 73856093 ^ j * 19349663; }
  add(minX, minY, minZ, maxX, maxY, maxZ, opts = {}) {
    const b = { minX, minY, minZ, maxX, maxY, maxZ, solid: opts.solid !== false, walk: opts.walk !== false, cam: opts.cam !== false, tag: opts.tag || '', ref: opts.ref || null, active: true };
    this.boxes.push(b);
    const i0 = Math.floor(minX / CELL), i1 = Math.floor(maxX / CELL), j0 = Math.floor(minZ / CELL), j1 = Math.floor(maxZ / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j); let c = this.grid.get(k); if (!c) this.grid.set(k, (c = [])); c.push(b);
    }
    return b;
  }
  addCentered(x, y, z, sx, sy, sz, opts) { return this.add(x - sx / 2, y, z - sz / 2, x + sx / 2, y + sy, z + sz / 2, opts); }
  // boxes that move (rafts, cabins): kept out of the grid, always looked at. moveTo() carries whoever stands on top.
  addMover(x, y, z, sx, sy, sz, opts) {
    const b = this.add(x - sx / 2, y, z - sz / 2, x + sx / 2, y + sy, z + sz / 2, opts);
    for (const c of this.grid.values()) { const i = c.indexOf(b); if (i >= 0) c.splice(i, 1); }
    this.movers.push(b); return b;
  }
  moveTo(b, x, y, z, riders = []) {
    const dx = x - (b.minX + b.maxX) / 2, dy = y - b.minY, dz = z - (b.minZ + b.maxZ) / 2;
    for (const r of riders) if (r.onGround !== false && Math.abs(r.pos.y - b.maxY) < 0.12 && r.pos.x > b.minX - 0.15 && r.pos.x < b.maxX + 0.15 && r.pos.z > b.minZ - 0.15 && r.pos.z < b.maxZ + 0.15) { r.pos.x += dx; r.pos.y += dy; r.pos.z += dz; }
    b.minX += dx; b.maxX += dx; b.minY += dy; b.maxY += dy; b.minZ += dz; b.maxZ += dz;
  }
  near(x, z, r = 1) {
    const out = new Set();
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const c = this.grid.get(this.key(i, j)); if (c) for (const b of c) if (b.active) out.add(b); }
    for (const b of this.movers) if (b.active && x > b.minX - r - 1 && x < b.maxX + r + 1 && z > b.minZ - r - 1 && z < b.maxZ + r + 1) out.add(b);
    return out;
  }
  // highest walkable top under (x,z) not above y+step
  groundAt(x, z, y, r = 0.25, step = 0.45) {
    let best = -Infinity;
    for (const b of this.near(x, z, r)) {
      if (!b.walk) continue;
      if (x > b.minX - r * 0.6 && x < b.maxX + r * 0.6 && z > b.minZ - r * 0.6 && z < b.maxZ + r * 0.6 && b.maxY <= y + step && b.maxY > best) best = b.maxY;
    }
    return best;
  }
  // push circle (x,z,r) at feet y with height h out of solid boxes; returns {x,z,hit}
  resolve(p, r, h, step = 0.45) {
    let hit = false;
    for (let it = 0; it < 2; it++) {
      for (const b of this.near(p.x, p.z, r + 0.5)) {
        if (!b.solid) continue;
        if (b.maxY <= p.y + step || b.minY >= p.y + h) continue;
        const cx = Math.max(b.minX, Math.min(p.x, b.maxX)), cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
        let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        hit = true;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = r - d; p.x += (dx / d) * push; p.z += (dz / d) * push; }
        else {
          // inside: push along smallest axis
          const ox1 = p.x - b.minX + r, ox2 = b.maxX - p.x + r, oz1 = p.z - b.minZ + r, oz2 = b.maxZ - p.z + r;
          const m = Math.min(ox1, ox2, oz1, oz2);
          if (m === ox1) p.x -= ox1; else if (m === ox2) p.x += ox2; else if (m === oz1) p.z -= oz1; else p.z += oz2;
        }
      }
    }
    return hit;
  }
  // ray vs boxes (camera / line of sight); returns distance or Infinity
  raycast(o, d, maxDist, filter = 'cam') {
    let best = maxDist;
    const ex = o.x + d.x * maxDist, ez = o.z + d.z * maxDist;
    const cx = (o.x + ex) / 2, cz = (o.z + ez) / 2, rr = Math.hypot(ex - o.x, ez - o.z) / 2 + 1;
    for (const b of this.near(cx, cz, rr)) {
      if (filter === 'cam' && !b.cam) continue;
      if (filter === 'solid' && !b.solid) continue;
      let tmin = 0, tmax = best;
      const axes = [[o.x, d.x, b.minX, b.maxX], [o.y, d.y, b.minY, b.maxY], [o.z, d.z, b.minZ, b.maxZ]];
      let ok = true;
      for (const [oo, dd, mn, mx] of axes) {
        if (Math.abs(dd) < 1e-9) { if (oo < mn || oo > mx) { ok = false; break; } continue; }
        let t1 = (mn - oo) / dd, t2 = (mx - oo) / dd; if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) { ok = false; break; }
      }
      if (ok && tmin < best) best = tmin;
    }
    return best;
  }
}
