// In-engine cinematic: camera moves between keyframes with subtitles.
import * as THREE from 'three';
import { easeInOut } from '../core/math.js';

export class Cutscene {
  constructor(game, shots, onDone) {
    this.g = game; this.shots = shots; this.onDone = onDone; this.i = -1; this.t = 0; this.done = false;
    this.p0 = new THREE.Vector3(); this.p1 = new THREE.Vector3(); this.l0 = new THREE.Vector3(); this.l1 = new THREE.Vector3();
    this.next();
  }
  next() {
    this.i++; this.t = 0; this.subI = 0;
    if (this.i >= this.shots.length) return this.finish();
    const s = this.shots[this.i];
    const off = s.rel ? this.g.level.spawns.goal : null;
    const P = (a) => new THREE.Vector3(...a).add(off || new THREE.Vector3());
    this.p0.copy(P(s.cam[0])); this.l0.copy(P(s.cam[1]));
    this.p1.copy(P((s.to || s.cam)[0])); this.l1.copy(P((s.to || s.cam)[1]));
    if (s.setup) this.g.cineSetup(s.setup, s);
    this.g.ui.subtitle(null);
  }
  update(dt) {
    if (this.done) return;
    const s = this.shots[this.i];
    this.t += dt;
    const k = easeInOut(Math.min(1, this.t / s.dur));
    const cam = this.g.camera.cam;
    cam.position.lerpVectors(this.p0, this.p1, k);
    const l = new THREE.Vector3().lerpVectors(this.l0, this.l1, k);
    cam.up.set(0, 1, 0); cam.lookAt(l);
    if (s.roll) cam.rotation.z += s.roll * Math.sin(k * Math.PI);
    const subs = s.sub || [];
    while (this.subI < subs.length && this.t >= subs[this.subI][0]) { const [, text, speaker] = subs[this.subI]; this.g.ui.subtitle(text, speaker); this.subI++; }
    if (s.event && !s._fired && this.t >= (s.eventAt || 0)) { s._fired = true; this.g.cineEvent(s.event); }
    if (this.t >= s.dur) { for (const sh of this.shots) if (sh === s) sh._fired = false; this.next(); }
  }
  skip() { if (!this.done) { for (const s of this.shots.slice(this.i)) if (s.event && !s._fired) this.g.cineEvent(s.event); this.finish(); } }
  finish() { if (this.done) return; this.done = true; for (const s of this.shots) s._fired = false; this.g.ui.subtitle(null); this.onDone && this.onDone(); }
}
