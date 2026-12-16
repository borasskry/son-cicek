// Fixed number of real point lights assigned to the nearest emitters each frame.
import * as THREE from 'three';

export class LightPool {
  constructor(scene, count = 8) {
    this.scene = scene; this.emitters = []; this.slots = [];
    this.setCount(count);
    this._t = 0;
  }
  setCount(n) {
    for (const s of this.slots) this.scene.remove(s.light);
    this.slots = [];
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      this.scene.add(l);
      this.slots.push({ light: l, em: null, k: 0 });
    }
  }
  clear() { this.emitters = []; for (const s of this.slots) { s.em = null; s.k = 0; s.light.intensity = 0; } }
  add(pos, color, intensity = 20, distance = 12, opts = {}) {
    const e = { pos: pos.clone ? pos.clone() : new THREE.Vector3(...pos), color: new THREE.Color(color), intensity, distance, flicker: opts.flicker || 0, phase: Math.random() * 100, priority: opts.priority || 0, on: true, mult: 1, spot: opts.spot, fog: opts.fog, noFog: opts.noFog };
    this.emitters.push(e); return e;
  }
  remove(e) { const i = this.emitters.indexOf(e); if (i >= 0) this.emitters.splice(i, 1); }
  update(dt, focus, time) {
    this._t -= dt;
    if (this._t <= 0) {
      this._t = 0.2;
      for (const e of this.emitters) e._d = e.on ? e.pos.distanceToSquared(focus) - e.priority * 400 : 1e12;
      const sorted = this.emitters.filter((e) => e.on).sort((a, b) => a._d - b._d).slice(0, this.slots.length);
      const want = new Set(sorted);
      const free = [];
      for (const s of this.slots) { if (s.em && want.has(s.em)) { want.delete(s.em); s.next = undefined; } else free.push(s); }
      for (const s of free) { s.next = want.size ? want.values().next().value : null; if (s.next) want.delete(s.next); }
    }
    for (const s of this.slots) {
      if (s.next !== undefined && s.next !== s.em) {
        s.k = Math.max(0, s.k - dt * 6);
        if (s.k <= 0) { s.em = s.next; s.next = undefined; if (s.em) { s.light.position.copy(s.em.pos); s.light.color.copy(s.em.color); s.light.distance = s.em.distance; } }
      } else if (s.em) s.k = Math.min(1, s.k + dt * 4);
      if (s.em) {
        let f = 1;
        if (s.em.flicker) { const t = time * 13 + s.em.phase; f = Math.sin(t) * Math.sin(t * 2.7) > 0.85 * (1 - s.em.flicker) ? 0.15 : 1; }
        s.light.position.copy(s.em.pos);
        s.light.intensity = s.em.intensity * s.k * f * s.em.mult * (s.em.on ? 1 : 0);
      } else s.light.intensity = 0;
    }
  }
}
