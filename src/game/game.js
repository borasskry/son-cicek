// Game orchestration: state machine, level flow, scoring, saving.
import * as THREE from 'three';
import { Renderer, QUALITY } from '../gfx/renderer.js';
import { Input } from '../core/input.js';
import { AudioEngine } from '../audio/audio.js';
import { UI } from '../ui/ui.js';
import { LightPool } from '../world/lightpool.js';
import { Rain } from '../world/rain.js';
import { Level } from '../world/level.js';
import { GlowParticles, Sparks } from '../gfx/fx.js';
import { Combat } from './combat.js';
import { FollowCamera } from './camera.js';
import { Cutscene } from './cutscene.js';
import { Player } from '../entities/player.js';
import { Enemy } from '../entities/enemy.js';
import { Flower, FLOWER_TYPES } from '../entities/flower.js';
import { NotePickup, HoloProjector, Checkpoint } from '../entities/interactables.js';
import { LEVELS, STORY } from './levels.js';
import { asphaltTextures, pavementTextures, rustTextures, facadeTextures } from '../gfx/textures.js';

const SETTINGS_KEY = 'soncicek.settings.v1', SAVE_KEY = 'soncicek.save.v1';
const DEFAULT_SETTINGS = { quality: 'high', master: 0.8, music: 0.55, sfx: 0.8, sens: 1, invertY: false, shake: true, fps: false };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export class Game {
  constructor() {
    this.params = new URLSearchParams(location.search);
    this.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
    if (this.params.get('q')) this.settings.quality = this.params.get('q');
    if (!localStorage.getItem(SETTINGS_KEY) && matchMedia('(pointer: coarse)').matches) this.settings.quality = 'low';
    this.save = { unlocked: 0, best: {}, notes: [], lastLevel: 0, ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') };
    this.levels = LEVELS;
    this.state = 'loading'; this.time = 0; this.stopT = 0;
    this.renderer = new Renderer(document.getElementById('view'), this.settings.quality);
    this.scene = new THREE.Scene();
    this.camera = new FollowCamera();
    this.renderer.setScene(this.scene, this.camera.cam);
    this.scene.add(this.camera.fill);
    this.input = new Input(this.renderer.canvas);
    this.audio = new AudioEngine();
    this.ui = new UI(this);
    this.applySettings();
    this.enemies = []; this.flowers = []; this.interactables = []; this.checkpoints = [];
    window.game = this;
    const unlockAudio = () => { this.audio.init(); };
    addEventListener('pointerdown', unlockAudio); addEventListener('keydown', unlockAudio); addEventListener('touchstart', unlockAudio);
    this.input.onUnlock = () => { if (this.state === 'play' && !this.input.isTouch) this.pause(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') this.pause(); });
  }

  get q() { return QUALITY[this.settings.quality] || QUALITY.high; }

  async init() {
    const steps = [
      ['Asfalt dökülüyor…', () => asphaltTextures(this.q.texSize)],
      ['Kaldırımlar ıslanıyor…', () => pavementTextures(512, 11)],
      ['Pas tutuyor…', () => { rustTextures(512, 3, { rust: 0.36, base: [0.6, 0.6, 0.6], rustCol: [0.42, 0.22, 0.1] }); rustTextures(256, 8, { rust: 0.35, base: [0.18, 0.19, 0.21], rustCol: [0.3, 0.14, 0.06] }); }],
      ['Pencereler yanıyor…', () => { for (let v = 0; v < 4; v++) facadeTextures(v, 1); }],
      ['Neonlar titriyor…', () => { facadeTextures(0, 7); facadeTextures(2, 7); }],
    ];
    for (let i = 0; i < steps.length; i++) { this.ui.setLoading(i / (steps.length + 1), steps[i][0]); await nextFrame(); await nextFrame(); steps[i][1](); }
    this.pool = new LightPool(this.scene, this.q.lights);
    this.rain = new Rain(this.scene, this.q.rain, this.q.ripples);
    this.glow = new GlowParticles(this.scene, 3000);
    this.sparks = new Sparks(this.scene, 900);
    this.combat = new Combat(this);
    this.player = new Player(this);
    this.ui.setLoading(0.9, 'Yağmur başlıyor…'); await nextFrame();
    this.loadLevel(0);
    this.ui.setLoading(1, 'Hazır'); await nextFrame();
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
    this.ui.show('loading', false);
    const lv = this.params.get('level');
    if (lv) { this.startLevel(Math.max(0, Math.min(this.levels.length - 1, +lv - 1)), { skipIntro: this.params.has('skip') }); }
    else this.toMenu(true);
  }

  // ---------------- settings / save ----------------
  setSetting(k, v) { this.settings[k] = v; localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); this.applySettings(k); }
  applySettings(changed) {
    const s = this.settings;
    this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    this.input.sensitivity = s.sens; this.input.invertY = s.invertY;
    this.camera.shakeEnabled = s.shake;
    if (!s.fps) this.ui.fps('');
    if (changed === 'quality') {
      this.renderer.setQuality(s.quality);
      this.pool?.setCount(this.q.lights);
      this.rain?.build(this.q.rain, this.q.ripples);
    }
  }
  writeSave() { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); }

  // ---------------- level management ----------------
  clearLevel() {
    for (const e of this.enemies) e.dispose(); for (const f of this.flowers) f.dispose();
    for (const i of this.interactables) i.dispose(); for (const c of this.checkpoints) c.dispose();
    this.boss?.dispose?.(); this.boss = null;
    this.enemies = []; this.flowers = []; this.interactables = []; this.checkpoints = [];
    this.combat?.clear(); this.glow?.clear(); this.sparks?.clear();
    this.arenaWalls?.forEach((w) => this.scene.remove(w.mesh)); this.arenaWalls = [];
    this.kokCage && this.scene.remove(this.kokCage); this.kokCage = null;
    if (this.level) this.level.dispose();
    this.ui.holoSub(null);
  }
  loadLevel(idx) {
    this.clearLevel();
    this.levelIdx = idx;
    const def = this.levels[idx];
    this.def = def;
    this.envCache = this.envCache || {};
    this.level = new Level(def, { scene: this.scene, refl: this.renderer.reflection, pool: this.pool, quality: this.q, renderer: this.renderer.renderer, envCache: this.envCache }).build();
    this.rain.uniforms.uIntensity.value = def.rain ?? 1;
    this.rain.uniforms.uGround.value = def.groundY ?? 0;
    this.renderer.reflection.height = def.groundY ?? 0;
    this.audio.setRain(def.rain ?? 1);
    // player
    if (!this.player.root.parent) this.player.addTo(this.scene);
    this.player.reset();
    const sp = this.level.spawns;
    this.player.setPosition(sp.player.pos, sp.player.yaw ?? Math.PI);
    this.camera.yaw = 0; this.camera.pitch = 0.25; this.camera.snap(this.player.pos, 0);
    this.spawnEntities();
    this.score = 0; this.combo = 0; this.comboT = 0; this.maxCombo = 0; this.kills = 0; this.deaths = 0; this.damageTaken = 0; this.levelTime = 0;
    this.flowersGot = 0; this.flowersTotal = this.flowers.length; this.loreFound = 0;
    this.cp = { pos: sp.player.pos.clone(), yaw: Math.PI };
    this.arena = def.arena ? { ...def.arena, locked: false, cleared: false } : null;
    if (this.arena) this.setupArena();
    this.renderer.setScene(this.scene, this.camera.cam);
  }
  spawnEntities() {
    const sp = this.level.spawns;
    for (const f of sp.flowers) this.flowers.push(new Flower(this, f.type, new THREE.Vector3(f.x, f.y || 0, f.z)));
    for (const e of sp.enemies) this.enemies.push(new Enemy(this, e.type, new THREE.Vector3(e.x, e.y || 0, e.z), { patrol: e.patrol, yaw: e.yaw ?? 0, dormant: e.dormant }));
    for (const n of sp.notes) this.interactables.push(new NotePickup(this, n));
    for (const h of sp.holos) this.interactables.push(new HoloProjector(this, h));
    for (const c of sp.checkpoints) this.checkpoints.push(new Checkpoint(this, c));
  }
  setupArena() {
    const a = this.arena;
    a.enemies = this.enemies.filter((e) => Math.abs(e.home.z - a.z) < a.radius + 2);
    const kok = this.flowers.find((f) => f.type === 'kok');
    if (kok && a.enemies.length) {
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 2.6, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.4, 0.2), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, wireframe: true }));
      cage.position.copy(kok.pos).setY(1.3); this.scene.add(cage); this.kokCage = cage;
    }
  }
  lockArena() {
    const a = this.arena; a.locked = true;
    const mk = (z) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(18, 7), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.2, 0.15), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
      mesh.position.set(0, 3.5, z); this.scene.add(mesh);
      const box = this.level.col.add(-9, 0, z - 0.3, 9, 8, z + 0.3, { cam: false, walk: false });
      return { mesh, box };
    };
    this.arenaWalls = [mk(a.z + a.radius + 1)];
    this.ui.toast('VİRÜS BARİYERİ! Bölgeyi temizle');
    this.audio.play('gate'); this.audio.setIntensity(1);
  }
  unlockArena(cleared) {
    for (const w of this.arenaWalls || []) { this.scene.remove(w.mesh); w.box.active = false; }
    this.arenaWalls = []; this.arena.locked = false;
    if (cleared) {
      this.arena.cleared = true;
      if (this.kokCage) { this.scene.remove(this.kokCage); this.kokCage = null; }
      this.ui.toast('Bariyer çöktü — Kök Çiçeği serbest!'); this.audio.play('checkpoint');
    }
  }

  // ---------------- flow ----------------
  toMenu(first = false) {
    this.input.releaseLock();
    if (this.levelIdx !== 0 || !first) this.loadLevel(0);
    this.state = 'menu'; this.cutscene = null;
    this.ui.setHUD(false); this.ui.cine(false); this.ui.setRoot('menu'); this.ui.setMenuInfo(this.save, this.levels);
    document.getElementById('touch').classList.remove('play');
    this.cineSetup('kneel');
    this.menuT = 0;
    this.audio.setMusic('menu', { root: 57 }); this.audio.setIntensity(0);
  }
  newGame() { this.startLevel(0, { fromMenu: this.levelIdx === 0 }); }
  continueGame() { this.startLevel(Math.min(this.save.lastLevel ?? this.save.unlocked, this.levels.length - 1)); }
  startLevel(idx, { skipIntro = false, fromMenu = false } = {}) {
    this.ui.setRoot(null);
    if (!(fromMenu && idx === this.levelIdx)) this.loadLevel(idx);
    this.save.lastLevel = idx; this.writeSave();
    this.audio.setMusic('explore', this.def.music || {});
    const intro = STORY[this.def.intro];
    if (intro && !skipIntro) this.playCutscene(intro, () => this.beginPlay());
    else this.beginPlay();
  }
  beginPlay() {
    this.state = 'play'; this.cutscene = null;
    this.player.kneel = false; this.player.frozen = false;
    this.ui.cine(false); this.ui.setHUD(true); this.ui.setRoot(null);
    document.getElementById('touch').classList.add('play');
    this.camera.cine = null; this.camera.yaw = 0; this.camera.pitch = 0.25; this.camera.snap(this.player.pos);
    this.input.requestLock();
    this.ui.chapterCard(this.def, true); setTimeout(() => this.ui.chapterCard(this.def, false), 3500);
    this.updateObjective();
  }
  playCutscene(shots, done) {
    this.state = 'cine'; this.ui.setHUD(false); this.ui.cine(true); this.ui.setRoot(null);
    this.camera.cine = true; this.input.releaseLock();
    document.getElementById('touch').classList.remove('play');
    this.cutscene = new Cutscene(this, shots, () => { this.camera.cine = null; done && done(); });
  }
  cineSetup(kind) {
    const d = this.def, p = this.player;
    if (kind === 'kneel' && d.heroCrack) {
      p.kneel = true; p.frozen = true;
      const f = new THREE.Vector3(d.heroCrack.x, 0, d.heroCrack.z);
      p.setPosition(new THREE.Vector3(f.x + 0.72, 0, f.z - 0.28), -Math.PI / 2 + 0.42);
    }
    if (kind === 'stand') { p.kneel = false; }
  }
  cineEvent(ev) { if (this.onCineEvent) this.onCineEvent(ev); }
  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused'; this.input.releaseLock(); this.ui.setRoot('pause');
    const m = Math.floor(this.levelTime / 60), s = Math.floor(this.levelTime % 60);
    this.ui.pauseStats(`${this.def.name} · ${this.def.title} — ${m}:${String(s).padStart(2, '0')} · Çiçek ${this.flowersGot}/${this.flowersTotal}`);
  }
  resume() { if (this.state !== 'paused') return; this.state = 'play'; this.ui.setRoot(null); this.input.requestLock(); }
  openNote(def, first) {
    this.state = 'note'; this.input.releaseLock(); this.ui.showNote(def); this.audio.play('holo');
    if (first) { this.addScore(150, 'Not bulundu', this.player.pos.clone().setY(1.6)); this.foundLore(def.id); }
  }
  closeNote() { this.state = 'play'; this.ui.setRoot(null); this.input.requestLock(); }
  foundLore(id) { this.loreFound++; if (!this.save.notes.includes(id)) { this.save.notes.push(id); this.writeSave(); } }
  nextLevel() { const n = this.levelIdx + 1; if (n < this.levels.length) this.startLevel(n); else this.toMenu(); }
  retryLevel() { this.startLevel(this.levelIdx, { skipIntro: true }); }

  // ---------------- scoring ----------------
  comboMult() { return 1 + Math.min(3, Math.floor(this.combo / 5) * 0.5); }
  addCombo(n = 1) {
    const before = this.comboMult();
    this.combo += n; this.comboT = 3; this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (this.comboMult() > before) { this.audio.play('combo', null, Math.round(this.comboMult() * 4)); this.ui.toast('KOMBO x' + this.comboMult().toFixed(1).replace('.0', ''), 1.2); }
  }
  addScore(n, label, worldPos, color = '#ffe9b8') {
    const v = Math.round(n * this.comboMult());
    this.score += v;
    if (worldPos) { const s = this.toScreen(worldPos); if (s) this.ui.popup(`+${v}${label ? ' ' + label : ''}`, s.x, s.y, color); }
    return v;
  }
  toScreen(p) {
    const v = p.clone().project(this.camera.cam);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }
  hitStop(t) { this.stopT = Math.max(this.stopT, t); }

  // ---------------- events ----------------
  onEnemyKilled(e) {
    this.kills++; this.addCombo(2);
    this.addScore(e.T ? e.T.points : 500, e.T ? e.T.name : '', e.chestPos(), '#ff9ab0');
    this.hitStop(0.09);
  }
  onPlayerHit() { this.combo = 0; this.comboT = 0; this.damageTaken++; }
  onPlayerDied() {
    this.deaths++; this.state = 'dead'; this.deadTimer = 2.4;
    this.ui.show('dead', true); this.audio.setIntensity(0);
  }
  onPlayerFell() {
    if (this.player.dead) return;
    const p = this.player;
    p.hp -= 20; this.ui.flashDamage(); this.audio.play('hurt');
    if (p.hp <= 0) { p.hp = 0; p.dead = true; this.onPlayerDied(); return; }
    p.setPosition(p.safePos.clone().add(new THREE.Vector3(0, 0.5, 0))); p.vel.set(0, 0, 0);
  }
  respawn() {
    const p = this.player;
    p.reset(); p.setPosition(this.cp.pos, this.cp.yaw);
    this.camera.snap(p.pos, this.camera.yaw);
    for (const e of this.enemies) if (!e.dead) { e.pos.copy(e.home); e.hp = e.maxHp; e.setState('patrol'); e.hitTaken = false; e.bar.visible = false; e.vel.set(0, 0, 0); }
    this.combat.clear();
    if (this.arena && this.arena.locked) this.unlockArena(false);
    this.boss?.reset?.();
    this.ui.show('dead', false); this.state = 'play';
    this.ui.toast('Kontrol noktasından devam');
  }
  levelComplete() {
    this.state = 'cine';
    const outro = STORY[this.def.outro];
    const finish = () => this.showResults();
    if (outro) this.playCutscene(outro, finish); else finish();
  }
  showResults() {
    this.state = 'results'; this.input.releaseLock(); this.ui.setHUD(false); this.ui.cine(false);
    const d = this.def, t = this.levelTime;
    const par = d.par || 300;
    const timeBonus = Math.max(0, Math.round((par - t) * 8));
    const flowerBonus = this.flowersGot >= this.flowersTotal ? 1500 : 0;
    const noDeath = this.deaths === 0 ? 1000 : 0;
    const comboBonus = this.maxCombo * 20;
    const total = this.score + timeBonus + flowerBonus + noDeath + comboBonus;
    const prev = this.save.best[d.id] || 0;
    const rec = total > prev;
    if (rec) this.save.best[d.id] = total;
    this.save.unlocked = Math.max(this.save.unlocked, Math.min(this.levelIdx + 1, this.levels.length - 1));
    this.save.lastLevel = Math.min(this.levelIdx + 1, this.levels.length - 1);
    this.writeSave();
    const mm = Math.floor(t / 60), ss = Math.floor(t % 60);
    this.ui.showResults({
      kicker: d.name.toUpperCase() + ' TAMAMLANDI', title: d.title,
      rows: [['Puan', this.score.toLocaleString('tr-TR')], ['Çiçekler', `${this.flowersGot}/${this.flowersTotal}` + (flowerBonus ? ' (+1.500)' : '')], ['Etkisiz robotlar', this.kills], ['En uzun kombo', `${this.maxCombo} (+${comboBonus})`],
        ['Süre', `${mm}:${String(ss).padStart(2, '0')} (+${timeBonus})`], ['Devre dışı kalma', this.deaths + (noDeath ? ' (+1.000)' : '')], ['Bulunan kayıtlar', this.loreFound]],
      total, best: rec ? '★ Yeni rekor!' : `En iyi: ${prev.toLocaleString('tr-TR')}`, hasNext: this.levelIdx + 1 < this.levels.length,
    });
    this.audio.setMusic('menu', { root: (d.music?.root ?? 57) });
  }

  // ---------------- per-frame ----------------
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    this.frameDt = dt;
    const inp = this.input;
    inp.update();
    // menus
    if (['menu', 'paused', 'note', 'results'].includes(this.state)) this.ui.navigate(inp);
    if (this.state === 'play' && inp.pressed('pause')) this.pause();
    else if (this.state === 'paused' && inp.anyRawPressed(['pause'])) this.resume();
    else if (this.state === 'note' && (inp.anyRawPressed(['interact', 'pause']))) this.closeNote();
    if (this.state === 'cine' && inp.anyRawPressed(['jump', 'confirm', 'pause'])) this.cutscene?.skip();

    const sim = this.stopT > 0 ? dt * 0.04 : dt;
    this.stopT = Math.max(0, this.stopT - dt);
    this.time += dt;

    if (this.state === 'play' || this.state === 'dead') this.updatePlay(sim, dt);
    else if (this.state === 'cine') { this.cutscene?.update(dt); this.updateAmbient(dt); this.player.update(dt, inp, this.camera); }
    else if (this.state === 'menu') { this.updateMenuCam(dt); this.updateAmbient(dt); this.player.update(dt, inp, this.camera); }
    else if (this.state === 'results') { this.updateMenuCam(dt, true); this.updateAmbient(dt); }
    // world
    this.level.update(dt, this.time);
    const camPos = this.camera.cam.position;
    this.rain.update(dt, camPos, this.time);
    this.pool.update(dt, this.player.pos, this.time);
    this.glow.update(sim); this.sparks.update(sim, this.level.def.groundY ?? 0);
    Object.assign(this.audio.listener, { x: this.player.pos.x, z: this.player.pos.z, yaw: this.camera.yaw + Math.PI });
    this.renderer.render(dt, this.time);
    if (this.settings.fps) {
      this._fpsA = (this._fpsA || 0) + dt; this._fpsN = (this._fpsN || 0) + 1;
      if (this._fpsA > 0.5) { this.ui.fps(Math.round(this._fpsN / this._fpsA)); this._fpsA = 0; this._fpsN = 0; }
    }
    inp.endFrame();
  }
  updateAmbient(dt) {
    for (const f of this.flowers) f.update(dt);
    for (const i of this.interactables) i.update(dt);
    for (const c of this.checkpoints) c.update(dt);
    if (this.kokCage) this.kokCage.rotation.y += dt;
  }
  updateMenuCam(dt, slow) {
    this.menuT = (this.menuT || 0) + dt * (slow ? 0.5 : 1);
    const d = this.def, f = d.heroCrack ? new THREE.Vector3(d.heroCrack.x, 0, d.heroCrack.z) : this.player.pos;
    const a = 0.12 + Math.sin(this.menuT * 0.08) * 0.22;
    const cam = this.camera.cam, R = 2.35 + Math.sin(this.menuT * 0.05) * 0.2;
    cam.position.set(f.x + 0.2 + Math.sin(a) * R, 0.62 + Math.sin(this.menuT * 0.11) * 0.08, f.z + Math.cos(a) * R);
    cam.lookAt(f.x + 0.05, 0.62, f.z - 0.4);
  }
  updatePlay(dt, rawDt) {
    const p = this.player, inp = this.input;
    if (this.state === 'play') this.levelTime += rawDt;
    p.update(dt, inp, this.camera);
    this.camera.update(rawDt, p, inp, this.level.col);
    for (const e of this.enemies) e.update(dt);
    this.enemies = this.enemies.filter((e) => e.alive);
    this.boss?.update(dt);
    this.combat.update(dt);
    this.updateAmbient(dt);
    if (this.state === 'dead') {
      this.deadTimer -= rawDt;
      if (this.deadTimer <= 0) this.respawn();
    }
    // combo decay
    if (this.comboT > 0) { this.comboT -= rawDt; if (this.comboT <= 0) this.combo = 0; }
    // flowers
    for (const f of this.flowers) {
      if (!f.alive || f.grow < 0.5 || p.dead) continue;
      const dx = f.pos.x - p.pos.x, dz = f.pos.z - p.pos.z, dy = f.pos.y - p.pos.y;
      if (dx * dx + dz * dz < (f.t.goal ? 1.6 : 0.9) && Math.abs(dy) < 1.4) this.collectFlower(f);
    }
    // interactables
    let near = null, nd = 1.7;
    for (const it of this.interactables) { const d = it.pos.distanceTo(p.pos); if (d < nd) { nd = d; near = it; } }
    this.ui.prompt(near && this.state === 'play' ? near.prompt() : '');
    if (near && this.state === 'play' && inp.pressed('interact')) near.interact();
    // checkpoints
    for (const c of this.checkpoints) if (!c.active && p.pos.z < c.z && !p.dead) {
      if (c.activate()) { this.cp = { pos: new THREE.Vector3(c.root.position.x - 1.2, c.root.position.y, c.z), yaw: Math.PI }; this.ui.toast('Kontrol noktası'); this.audio.play('checkpoint'); p.hp = Math.min(p.maxHp, p.hp + 25); }
    }
    // arena
    const a = this.arena;
    if (a && !a.cleared) {
      const alive = a.enemies.filter((e) => !e.dead).length;
      if (!a.locked && p.pos.z < a.z + a.radius && alive > 0 && !p.dead) this.lockArena();
      if (alive === 0 && a.enemies.length) this.unlockArena(true);
      if (!a.enemies.length) a.cleared = true;
    }
    // music intensity
    const chasing = this.enemies.some((e) => !e.dead && ['chase', 'windup', 'strike', 'alert', 'recover', 'hurt'].includes(e.state));
    this.audio.setIntensity(chasing || (a && a.locked) ? 1 : 0);
    this.updateObjective();
    this.ui.updateHUD(this);
  }
  collectFlower(f) {
    const T = f.t, p = this.player;
    if (T.goal && this.arena && !this.arena.cleared) { if (!this._cageMsgT || this.time - this._cageMsgT > 3) { this._cageMsgT = this.time; this.ui.toast('Virüs kafesi! Önce bölgeyi temizle'); } return; }
    f.collect(); this.flowersGot++;
    this.audio.play('pickup', null, f.type);
    this.addCombo(1);
    const pos = f.pos.clone().setY(f.pos.y + 0.8);
    this.addScore(T.points, T.name, pos, '#' + new THREE.Color(T.glow).getHexString());
    if (T.heal) { p.hp = Math.min(p.maxHp, p.hp + T.heal); this.ui.toast('Gövde onarıldı +' + T.heal); }
    if (T.power === 'overcharge') { p.overcharge = 12; p.energy = p.maxEnergy; this.ui.toast('VOLT! 12 sn sınırsız enerji'); }
    if (T.power === 'shield') { p.shield = 10; this.ui.toast('KALKAN! 10 sn koruma'); }
    p.energy = Math.min(p.maxEnergy, p.energy + 15);
    if (T.goal) { this.ui.prompt(''); setTimeout(() => this.levelComplete(), 600); this.state = 'cine'; this.player.frozen = true; }
  }
  updateObjective() {
    let t;
    const a = this.arena;
    if (a && a.locked) t = `Virüslü robotları temizle — <b>${a.enemies.filter((e) => !e.dead).length}</b> kaldı`;
    else if (this.def.objective) t = this.def.objective(this);
    else t = 'Çiçekleri topla ve sokağın sonundaki <b>Kök Çiçeği</b>ne ulaş';
    if (t !== this._obj) { this._obj = t; this.ui.objective(t); }
  }
}
