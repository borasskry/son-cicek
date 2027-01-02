// Snapshots arrive a few times a second and a little unevenly. Show the world slightly in the past,
// between two known snapshots, so everything moves smoothly.
export class Timeline {
  constructor(hz) { this.list = []; this.off = null; this.delay = 1.4 / hz + 0.035; }
  push(t, data, now) {
    if (!Number.isFinite(t)) return;
    const o = now - t; if (this.off === null || Math.abs(o - this.off) > 3) { this.off = o; this.list = []; } // first packet, or the other side's clock restarted
    this.off = o < this.off ? o : this.off + (o - this.off) * 0.01; // fastest delivery seen, slowly forgotten
    if (this.list.length && t <= this.list[this.list.length - 1].t) return;
    this.list.push({ t, data }); if (this.list.length > 20) this.list.shift();
    this.at = now;
  }
  // [older, newer, 0..1, seconds past the newest snapshot]
  sample(now) {
    const L = this.list; if (!L.length) return null;
    const t = now - this.off - this.delay; while (L.length > 2 && L[1].t <= t) L.shift();
    const a = L[0], b = L[1] || a; if (t >= b.t) return [b.data, b.data, 1, Math.min(0.25, t - b.t)];
    return [a.data, b.data, Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1))), 0];
  }
}
export const mix = (a, b, k) => a + (b - a) * k;
export const mixAngle = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };
export const r2 = (v) => Math.round(v * 100) / 100;
// progress-like numbers glide, switches and names jump; a number that fell has started over
export function mixPose(a, b, k) {
  const o = {};
  for (const n in b) { const x = a[n], y = b[n]; o[n] = typeof y === 'number' && typeof x === 'number' && (y >= x || n !== 'attack') && a.attackType === b.attackType ? mix(x, y, k) : y; }
  return o;
}
