// Base of a district mission: what has to happen before its Kök Çiçeği opens. Subclasses keep everything that
// matters in the flat object `this.s` (numbers, strings, arrays), so snap()/restore() work for saves and co-op.
import * as THREE from 'three';
import { disposeTree } from '../core/dispose.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const C = (r, g, b) => new THREE.Color(r, g, b);
const unit = new THREE.BoxGeometry(1, 1, 1);

export class Mission {
  constructor(g, W, y) { this.g = g; this.W = W; this.y = y; this.s = {}; this.done = false; this.running = false; this.things = []; this.ems = []; this.spots = []; this.boxes = []; }
  // --- things this mission puts into the world; all of them go away in dispose()
  add(o) { this.g.scene.add(o); this.things.push(o); return o; }
  drop(o) { const i = this.things.indexOf(o); if (i >= 0) this.things.splice(i, 1); this.g.scene.remove(o); disposeTree(o); }
  light(x, y, z, color, int, dist, opts) { const e = this.g.pool.add(V(x, y, z), color, int, dist, opts); this.ems.push(e); return e; }
  box(...a) { const b = this.g.level.col.addCentered(...a); this.boxes.push(b); return b; }
  mover(...a) { const b = this.g.level.col.addMover(...a); this.boxes.push(b); return b; }
  mesh(parent, mat, x, y, z, sx, sy, sz, geo = unit) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m; }
  // something to press E on: { pos, prompt(), use(), on() }
  spot(o) {
    const root = o.root || new THREE.Group(), it = { kind: 'spot', root, pos: o.pos, playing: false, prompt: () => (!o.on || o.on() ? o.prompt() : ''), interact: () => { if (!o.on || o.on()) o.use(); }, update() {}, dispose() {}, def: { id: o.id || 'spot' } };
    root.position.copy(o.pos); if (!root.parent) this.add(root); this.g.interactables.push(it); this.spots.push(it); return it;
  }
  say(t, who = 'PAS-7', dur = 4.5) { this.g.net.tell(this, 'say', t, dur, who); if (this.here) this.W.say(t, who, dur); }
  toast(t, d) { this.g.net.tell(this, 'toast', t, d); if (this.here) this.g.ui.toast(t, d); }
  near(p, r) { return this.W.anyPlayer((q) => Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < r); }
  // --- a shared city: the host runs update(), a guest shows what arrives (netRestore, fastIn) and asks with act()
  get here() { const p = this.g.player.pos; return !this.g.net.live || Math.hypot(p.x - this.y.x, p.z - this.y.z) < 85; }
  act(name, i) { if (this.g.net.guest) { this.g.audio.play('uiOk'); this.g.net.emit({ k: 'mu', m: this.y.key, a: name, i }); } else this[name](i); }
  acts = []; // names act() may ask the host for
  // cutscene alone; with friends around nobody is stopped: the same events and words, in passing
  scene(shots, cb) {
    const g = this.g; if (!g.net.live) { g.playCutscene(shots, cb); return; }
    let at = 0; shots.forEach((s, i) => { if (s.event) g.after(0.1 + i * 0.6, () => this.events?.[s.event]?.()); for (const [, t, who] of s.sub || []) { g.after(at, () => this.say(t, who || 'PAS-7', 2.4)); at += 2; } });
    g.after(0.2 + shots.length * 0.6, () => { const r = g.resumePlay; g.resumePlay = () => {}; try { cb?.(); } finally { if (Object.hasOwn(g, 'resumePlay')) delete g.resumePlay; void r; } });
  }
  netSnap() { return { ...this.s, done: this.done }; }
  netRestore(s) { const was = { ...this.s, done: this.done }; this.s = { ...this.s, ...s }; delete this.s.done; if (s.done && !this.done) { this.done = true; this.W.hud.clear(this); } this.onNet(was); }
  onNet() {} // guest: react to what changed
  fast() { return null; } // fast-changing numbers, sent with every snapshot while the mission runs
  fastIn() {}
  guest() {}
  finish() { this.done = true; this.running = false; this.W.hud.clear(this); }
  pass() { this.restore({ ...this.snap(), done: true }); this.done = false; this.finish(); } // for the tests: as if it had been played
  // --- to override
  update() {} // per frame while playing
  ambient() {} // per frame in every state (scenery)
  objective() { return ''; }
  target() { return null; } // where the marker points; null = the flower
  icons() { return []; } // [{ x, z, c, r }] on the maps
  onRespawn() {}
  snap() { return { ...this.s, done: this.done }; }
  restore(s) { this.s = { ...this.s, ...s }; delete this.s.done; this.done = !!s.done; }
  dispose() {
    for (const o of this.things) { this.g.scene.remove(o); disposeTree(o); } for (const e of this.ems) this.g.pool.remove(e); for (const b of this.boxes) b.active = false;
    this.g.interactables = this.g.interactables.filter((i) => !this.spots.includes(i)); this.things = []; this.ems = []; this.spots = [];
  }
}

// One strip under the objective that every mission shares: a label, a row of pips, a bar, a timing dial.
export class MissionHud {
  constructor(g) {
    this.g = g; const el = (this.el = document.createElement('div')); el.className = 'mhud';
    el.innerHTML = '<div class="mh-l"></div><div class="mh-p"></div><div class="mh-b"><i></i><s></s><u></u></div>'; document.getElementById('hud').append(el);
    [this.l, this.p, this.b] = el.children; this.last = ''; this.owner = null;
  }
  // { label, pips: [0|1|2...], bar: 0..1, color, zone: [a, b], mark: 0..1 }
  set(owner, o) {
    this.owner = owner; this.keep = 0.4;
    const key = `${o.label}|${o.pips || ''}|${o.color || ''}|${o.zone || ''}|${o.bar === undefined}`;
    if (key !== this.last) {
      this.last = key; this.l.textContent = o.label || ''; this.p.innerHTML = (o.pips || []).map((v) => `<i class="p${v}"></i>`).join('');
      this.b.style.display = o.bar === undefined && !o.zone ? 'none' : ''; this.el.style.setProperty('--mc', o.color || '#ffd27a'); this.b.classList.toggle('dial', !!o.zone);
      if (o.zone) { this.b.children[1].style.left = o.zone[0] * 100 + '%'; this.b.children[1].style.width = (o.zone[1] - o.zone[0]) * 100 + '%'; }
    }
    if (o.bar !== undefined) this.b.children[0].style.transform = `scaleX(${Math.max(0, Math.min(1, o.bar)).toFixed(3)})`; else this.b.children[0].style.transform = 'scaleX(0)';
    if (o.mark !== undefined) this.b.children[2].style.left = (o.mark * 100).toFixed(1) + '%';
    this.el.classList.add('on');
  }
  clear(owner) { if (!owner || owner === this.owner) { this.el.classList.remove('on'); this.owner = null; } }
  update(dt) { if (this.owner && (this.keep -= dt) < 0) this.clear(); } // nobody refreshed it
  dispose() { this.el.remove(); }
}
