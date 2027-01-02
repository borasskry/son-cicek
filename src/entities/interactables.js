// Notes (datapads), hologram projectors and checkpoint beacons.
import * as THREE from 'three';
import { disposeTree } from '../core/dispose.js';
import { glowTexture } from '../gfx/textures.js';

const holoMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uTime: { value: 0 }, uA: { value: 0.35 }, uColor: { value: new THREE.Color(0.35, 0.85, 1.0) } },
  vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY; uniform float uTime;
    void main(){ vec3 p = position; float g = step(0.97, fract(sin(floor(uTime*12.0)*91.7)*437.5)); p.x += g * sin(p.y*40.0) * 0.03;
      vec4 w = modelMatrix * vec4(p,1.0); vY = w.y; vN = normalize(normalMatrix*normal); vec4 mv = viewMatrix * w; vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uTime; uniform float uA; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying float vY;
    void main(){ float f = pow(max(0.0, 1.0 - abs(dot(vN, vV))), 1.6); float scan = 0.55 + 0.45 * step(0.5, fract(vY * 28.0 - uTime * 2.0));
      float flick = 0.85 + 0.15 * sin(uTime * 37.0) * sin(uTime * 13.0);
      float a = (0.25 + f) * scan * flick * uA; gl_FragColor = vec4(uColor * a * 2.2, a); }`,
});

function humanFigure(mat) {
  const g = new THREE.Group();
  const add = (geo, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m; };
  add(new THREE.SphereGeometry(0.11, 16, 12), 0, 1.62, 0);
  add(new THREE.SphereGeometry(0.12, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), 0, 1.66, -0.02); // hair
  add(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10), 0, 1.47, 0);
  add(new THREE.CapsuleGeometry(0.16, 0.38, 6, 12), 0, 1.18, 0);
  add(new THREE.CylinderGeometry(0.2, 0.32, 0.7, 14, 1, true), 0, 0.72, 0); // lab coat
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.045, 0.5, 4, 8), s * 0.22, 1.08, 0.02, 0, s * 0.12);
    add(new THREE.CapsuleGeometry(0.05, 0.62, 4, 8), s * 0.09, 0.4, 0);
  }
  add(new THREE.BoxGeometry(0.12, 0.16, 0.02), 0.2, 0.92, 0.12, -0.6, 0); // tablet
  return g;
}

// MERKEZ speaks as a floating red eye: a lens disc inside a slowly turning ring of data plates
function merkezFigure(mat) {
  const g = new THREE.Group();
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 16), mat); eye.position.y = 1.35; g.add(eye);
  const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), mat); pupil.position.set(0, 1.35, 0.33); g.add(pupil);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.02, 6, 40), mat); ring.position.y = 1.35; g.add(ring); g.userData.ring = ring;
  for (let i = 0; i < 6; i++) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.24), mat); const a = (i / 6) * Math.PI * 2; pl.position.set(Math.cos(a) * 0.75, 1.35 + Math.sin(a * 2) * 0.1, Math.sin(a) * 0.75); pl.lookAt(0, 1.35, 0); ring.add(pl); pl.position.sub(ring.position).setY(pl.position.y - 1.35); }
  return g;
}

export class NotePickup {
  constructor(game, def) {
    this.game = game; this.def = def; this.kind = 'note'; this.found = !!game.save.notes?.includes(def.id) && false;
    this.pos = new THREE.Vector3(def.x, def.y || 0, def.z);
    const root = (this.root = new THREE.Group()); root.position.copy(this.pos);
    const pad = new THREE.Group(); pad.position.y = 0.9; root.add(pad); this.pad = pad;
    pad.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.24), new THREE.MeshStandardMaterial({ color: 0x1a1d22, metalness: 0.8, roughness: 0.4 })));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.6, 2.2) }));
    scr.rotation.x = -Math.PI / 2; scr.position.y = 0.014; pad.add(scr); this.scr = scr;
    pad.rotation.x = 0.6;
    // soft marker column: bright at the silhouette and near the ground, fading upward (a flat
    // additive cone read as a solid pale triangle on screen)
    this.beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0.25, 0.75, 1.1) }, uT: { value: 0 } },
      vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV;
        void main(){ vH = uv.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uT; varying float vH; varying vec3 vN; varying vec3 vV;
        void main(){ float vh_ = clamp(vH, 0.0, 1.0); float fall = pow(max(0.0, 1.0 - vh_), 1.7); float edge = 1.0 - abs(dot(normalize(vN), vV));
          float scan = 0.75 + 0.25 * sin(vh_ * 46.0 - uT * 3.0);
          float a = fall * (0.14 + edge * edge * 0.9) * scan; gl_FragColor = vec4(uColor * a, a); }`,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.35, 2.4, 20, 1, true), this.beamMat);
    beam.position.y = 1.2; root.add(beam); this.beam = beam;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x4fd8ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 }));
    halo.scale.setScalar(0.9); halo.position.y = 0.9; root.add(halo);
    this.em = game.pool.add(new THREE.Vector3(def.x, this.pos.y + 1.0, def.z), '#4fd8ff', 5, 4);
    game.scene.add(root); this.t = Math.random() * 6;
  }
  prompt() { return this.found ? '<kbd>E</kbd> Notu tekrar oku' : '<kbd>E</kbd> Notu oku'; }
  update(dt) { this.t += dt; this.pad.position.y = 0.9 + Math.sin(this.t * 2) * 0.05; this.pad.rotation.y += dt * 0.8; this.beamMat.uniforms.uT.value = this.t; this.beam.visible = !this.found && this.game.state !== 'menu'; }
  interact() { const first = !this.found; this.found = true; this.game.openNote(this.def, first); }
  dispose() { this.game.scene.remove(this.root); this.game.pool.remove(this.em); disposeTree(this.root); }
}

export class HoloProjector {
  constructor(game, def) {
    this.game = game; this.def = def; this.kind = 'holo'; this.found = false; this.playing = false;
    this.pos = new THREE.Vector3(def.x, def.y || 0, def.z);
    const root = (this.root = new THREE.Group()); root.position.copy(this.pos);
    root.add(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.16, 20), new THREE.MeshStandardMaterial({ color: 0x23272d, metalness: 0.85, roughness: 0.35 })));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.015, 6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.5, 2.2) }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.09; root.add(ring);
    this.mat = holoMat();
    if (def.merkez) { this.mat.uniforms.uColor.value.setRGB(1.0, 0.18, 0.22); ring.material.color.setRGB(2.4, 0.3, 0.35); }
    this.fig = def.merkez ? merkezFigure(this.mat) : humanFigure(this.mat); this.fig.position.y = 0.1; this.fig.scale.setScalar(0.95); root.add(this.fig);
    this.fig.rotation.y = def.yaw ?? (def.x > 0 ? -Math.PI / 2 : Math.PI / 2);
    this.em = game.pool.add(new THREE.Vector3(def.x, this.pos.y + 1.3, def.z), def.merkez ? '#ff3344' : '#4fd8ff', 7, 6);
    game.scene.add(root); this.t = 0; this.line = -1; this.lineT = 0;
  }
  prompt() { return this.playing ? '<kbd>E</kbd> Kaydı geç' : this.def.merkez ? '<kbd>E</kbd> MERKEZ kaydını oynat' : '<kbd>E</kbd> Hologram kaydını oynat'; }
  update(dt) {
    this.t += dt; this.mat.uniforms.uTime.value = this.t;
    if (this.fig.userData.ring) { this.fig.userData.ring.rotation.y += dt * 0.6; this.fig.userData.ring.rotation.x = Math.sin(this.t * 0.7) * 0.3; }
    this.mat.uniforms.uA.value += ((this.playing ? 1.0 : 0.3) - this.mat.uniforms.uA.value) * Math.min(1, dt * 3);
    if (this.playing) {
      this.lineT -= dt;
      if (this.lineT <= 0) {
        this.line++;
        if (this.line >= this.def.lines.length) { this.playing = false; this.game.ui.holoSub(null); }
        else { const l = this.def.lines[this.line]; this.lineT = 2.2 + l.length * 0.045; this.game.ui.holoSub(`${this.def.speaker} · KAYIT ${this.line + 1}/${this.def.lines.length}`, l, this.def.merkez); }
      }
      const d = this.game.player.pos.distanceTo(this.pos);
      if (d > 14) { this.playing = false; this.game.ui.holoSub(null); }
    }
  }
  interact() {
    if (this.playing) { this.lineT = 0; return; } // E again: next line
    const first = !this.found; this.found = true; this.playing = true; this.line = -1; this.lineT = 0;
    this.game.audio.play('holo');
    if (first) { this.game.addScore(250, 'Hologram kaydı', this.pos.clone().setY(1.6)); this.game.foundLore(this.def.id); }
  }
  dispose() { this.game.scene.remove(this.root); this.game.pool.remove(this.em); if (this.playing) this.game.ui.holoSub(null); disposeTree(this.root); }
}

// K-1: MERKEZ's failed first KOLOS body, slumped against the factory wall (bölüm 3 story prop)
export class Wreck {
  constructor(game, def, build) {
    this.game = game;
    const side = def.side ?? (Math.sign(-def.x) || 1), rig = build(); this.rig = rig; const root = (this.root = rig.root);
    root.position.set(def.x, -0.2, def.z); root.rotation.set(-0.15, Math.PI / 2 * side, 0.35 * -side);
    const P = rig.parts;
    P.hips.position.y = 0.2; P.torso.rotation.x = -0.5; P.legL.hip.rotation.x = -1.5; P.legR.hip.rotation.x = -1.2; P.legR.knee.rotation.x = 0.6;
    P.armL.sh.rotation.x = 0.3; P.armL.sh.rotation.z = 0.5; P.armR.sh.rotation.x = -0.4; P.armR.elbow.rotation.x = -0.6; P.head.rotation.set(0.5, 0.3, 0.4);
    for (const e of P.eyeGroups) e.scale.y = 0.15;
    rig.mats.eye.color.setRGB(0.15, 0.4, 0.08); rig.mats.glow.color.setRGB(0.12, 0.3, 0.06);
    this.em = game.pool.add(new THREE.Vector3(def.x + side * 1.6, 2.2, def.z + 0.8), '#7dff3a', 9, 7, { flicker: 0.5 });
    game.scene.add(root); this.t = 0;
  }
  update(dt) {
    this.t += dt;
    if (Math.random() < dt * 0.8) { const c = this.root.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2)); this.game.sparks.burst(c, new THREE.Vector3(0, -0.5, 0), new THREE.Color(1.8, 1.2, 0.5), 8, 2.5, 1); }
  }
  dispose() { this.game.scene.remove(this.root); this.game.pool.remove(this.em); disposeTree(this.root); }
}

export class Checkpoint {
  constructor(game, def, x = 7.4) {
    this.game = game; this.def = def; this.z = def.z; this.active = false;
    this.pos = new THREE.Vector3(def.x ?? 0, def.y ?? 0, def.z);
    const root = (this.root = new THREE.Group()); root.position.set(def.px ?? x, def.y ?? 0, def.z);
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.9, 0.3) });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), new THREE.MeshStandardMaterial({ color: 0x222, metalness: 0.9, roughness: 0.4 }));
    pole.position.y = 1.1; root.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), this.mat); lamp.position.y = 2.25; root.add(lamp);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.015, 6, 24), this.mat); ring.position.y = 1.6; ring.rotation.x = Math.PI / 2; root.add(ring); this.ring = ring;
    this.em = game.pool.add(new THREE.Vector3(root.position.x, root.position.y + 2.2, def.z), '#ff8a3a', 4, 4);
    game.scene.add(root);
  }
  activate() {
    if (this.active) return false;
    this.active = true; this.mat.color.setRGB(0.5, 1.6, 2.4); this.em.color.set('#4fd8ff');
    return true;
  }
  update(dt) { this.ring.rotation.z += dt * 2; this.ring.position.y = 1.6 + Math.sin(performance.now() * 0.002) * 0.1; }
  dispose() { this.game.scene.remove(this.root); this.game.pool.remove(this.em); disposeTree(this.root); }
}
