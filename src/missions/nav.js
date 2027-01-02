// Small walkability grid with A*, for actors that have to find their way round corners.
export class NavGrid {
  constructor(x0, z0, w, h, s, ok) { Object.assign(this, { x0, z0, w, h, s, ok }); }
  // sampled from the collision world: cells whose ground is about `y` and where a body of radius r fits
  static fromCol(col, x0, x1, z0, z1, { s = 1, y = 0.1, r = 0.45, height = 1.3, slack = 0.3 } = {}) {
    const w = Math.ceil((x1 - x0) / s), h = Math.ceil((z1 - z0) / s), ok = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * s, z = z0 + (j + 0.5) * s, g = col.groundAt(x, z, y + 0.1, 0.2);
      if (Math.abs(g - y) < slack && !col.resolve({ x, y: g, z }, r, height)) ok[j * w + i] = 1;
    }
    return new NavGrid(x0, z0, w, h, s, ok);
  }
  cell(x, z) { return [Math.floor((x - this.x0) / this.s), Math.floor((z - this.z0) / this.s)]; }
  free(i, j) { return i >= 0 && j >= 0 && i < this.w && j < this.h && !!this.ok[j * this.w + i]; }
  at(i, j) { return { x: this.x0 + (i + 0.5) * this.s, z: this.z0 + (j + 0.5) * this.s }; }
  nearest(x, z, max = 6) {
    const [ci, cj] = this.cell(x, z); if (this.free(ci, cj)) return [ci, cj];
    for (let r = 1; r <= max; r++) { let b = null, bd = 1e9; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r && this.free(ci + i, cj + j) && i * i + j * j < bd) { bd = i * i + j * j; b = [ci + i, cj + j]; } if (b) return b; }
    return null;
  }
  // straight walk between two points without touching a blocked cell
  clear(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / (this.s * 0.4));
    for (let k = 1; k < n; k++) { const [i, j] = this.cell(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n); if (!this.free(i, j)) return false; }
    return true;
  }
  // list of points from a to b (a excluded), corners only; cost(x, z) may make some places unattractive
  path(a, b, cost = null) {
    const A = this.nearest(a.x, a.z), B = this.nearest(b.x, b.z); if (!A || !B) return null;
    const { w, h } = this, N = w * h, g = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), heap = [], start = A[1] * w + A[0], end = B[1] * w + B[0];
    const push = (i, f) => { let k = heap.push([f, i]) - 1; while (k) { const q = (k - 1) >> 1; if (heap[q][0] <= heap[k][0]) break; [heap[q], heap[k]] = [heap[k], heap[q]]; k = q; } };
    const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let m = k; const c = 2 * k + 1; if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (c + 1 < heap.length && heap[c + 1][0] < heap[m][0]) m = c + 1; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return t; };
    g[start] = 0; push(start, 0);
    while (heap.length) {
      const [, c] = pop(); if (c === end) break;
      const ci = c % w, cj = (c / w) | 0; if (from[c] === -2) continue;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue; const i = ci + di, j = cj + dj; if (!this.free(i, j) || (di && dj && !(this.free(i, cj) && this.free(ci, j)))) continue;
        const n = j * w + i; let st = di && dj ? 1.414 : 1; if (cost) { const p = this.at(i, j); st += cost(p.x, p.z); }
        if (g[c] + st < g[n] - 1e-4) { g[n] = g[c] + st; from[n] = c; push(n, g[n] + Math.hypot(i - B[0], j - B[1])); }
      }
    }
    if (g[end] >= 1e9) return null;
    const pts = []; for (let c = end; c !== start && c >= 0; c = from[c]) pts.push(this.at(c % w, (c / w) | 0)); pts.reverse();
    const out = []; let cur = { x: a.x, z: a.z }; // string pulling
    for (let k = 0; k < pts.length; k++) if (k === pts.length - 1 || !this.clear(cur, pts[k + 1])) { out.push(pts[k]); cur = pts[k]; }
    return out;
  }
}
