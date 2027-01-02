// Game orchestration: state machine, level flow, scoring, saving.
import * as THREE from 'three';
import { Renderer, QUALITY } from '../gfx/renderer.js';
import { Input } from '../core/input.js';
import { AudioEngine } from '../audio/audio.js';
import { UI } from '../ui/ui.js';
import { LightPool } from '../world/lightpool.js';
import { Rain } from '../world/rain.js';
import { Level } from '../world/level.js';
import { GlowParticles, Sparks, RainSplashes } from '../gfx/fx.js';
import { SteamPlumes } from '../gfx/steam.js';
import { disposeTree } from '../core/dispose.js';
import { Combat } from './combat.js';
import { Bombs } from './bombs.js';
import { Fight } from './fight.js';
import { Workshop } from './workshop.js';
import { promoteSome, promote } from './elites.js';
import { Barrels } from './barrels.js';
import { Puddles } from './puddles.js';
import { Weapons } from './weapons.js';
import { FollowCamera } from './camera.js';
import { Cutscene } from './cutscene.js';
import { Player, PLAYER_LOOK } from '../entities/player.js';
import { robotRustParams } from '../entities/robotModel.js';
import { WET } from '../gfx/wetrobot.js';
import { Enemy } from '../entities/enemy.js';
import { Boss } from '../entities/boss.js';
import { Flower, FLOWER_TYPES } from '../entities/flower.js';
import { NotePickup, HoloProjector, Checkpoint, Wreck } from '../entities/interactables.js';
import { SecretArea } from '../entities/secret.js';
import { buildRobot, robotMaterials } from '../entities/robotModel.js';
import { preloadModels, preloadLazy } from '../entities/glbRig.js';
import { loadProps } from '../world/propkit.js';
import { LEVELS, STORY } from './levels.js';
import { CITY } from './world.js';
import { OpenWorld } from './openworld.js';
import { MiniMap } from '../ui/minimap.js';
import { asphaltTextures, pavementTextures, rustTextures, facadeTextures } from '../gfx/textures.js';
import { damp } from '../core/math.js';
import { getDiff, checkpointLayout, beaconLayout, DIFF_ORDER } from './difficulty.js';
import { DISTRICTS } from '../world/city.js';
import { Achievements } from './achievements.js';
import { SpeedRun } from '../modes/speedrun.js';
import { ArenaMode } from '../modes/arena.js';
import { Trials } from '../modes/trials.js';
import { Parkour } from '../world/parkour.js';
import { Net } from '../net/net.js';

const SETTINGS_KEY = 'soncicek.settings.v1', SAVE_KEY = 'soncicek.save.v1';
const _EYE = new THREE.Vector3(), _EYE2 = new THREE.Vector3(), _EYED = new THREE.Vector3(), _SPARK = new THREE.Color(), _SPARK2 = new THREE.Color(), _DOWN = new THREE.Vector3(0, -0.6, 0);
const DEFAULT_SETTINGS = { quality: 'high', bright: 1, master: 0.8, music: 0.55, sfx: 0.8, sens: 1, invertY: false, shake: true, fps: false, touch: 'auto', touchLayout: 'right', touchSize: 1, haptics: true, timer: false };
// storage can throw (Safari private mode, blocked cookies, quota) or hold garbage: never let it stop the game
const lsGet = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* keep in memory */ } };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// hide a far-off object together with its matrix updates (a robot is ~60 nodes)
const _still = () => {};
const doze = (root, on) => { root.visible = on; if (on) delete root.updateMatrixWorld; else root.updateMatrixWorld = _still; return on; };

export class Game {
  constructor() {
    this.params = new URLSearchParams(location.search);
    const storedSettings = lsGet(SETTINGS_KEY);
    this.settings = { ...DEFAULT_SETTINGS, ...(storedSettings || {}) };
    if (this.params.get('q')) this.settings.quality = this.params.get('q');
    if (!storedSettings && matchMedia('(pointer: coarse)').matches) this.settings.quality = 'medium'; // phones: Orta + dynamic resolution
    this.save = { unlocked: 0, best: {}, notes: [], lastLevel: 0, ...(lsGet(SAVE_KEY) || {}) };
    if (!Array.isArray(this.save.notes)) this.save.notes = [];
    if (!this.save.best || typeof this.save.best !== 'object') this.save.best = {};
    // the story is the city; the older straight levels stay as test benches (?level=1..5) and the arena's square
    this.levels = [...LEVELS, CITY]; this.cityIdx = LEVELS.length; this.city = CITY; this.secrets = [];
    this.state = 'loading'; this.time = 0; this.stopT = 0;
    this.renderer = new Renderer(document.getElementById('view'), this.settings.quality);
    this.scene = new THREE.Scene();
    this.camera = new FollowCamera();
    this.renderer.setScene(this.scene, this.camera.cam);
    this.scene.add(this.camera.fill);
    this.input = new Input(this.renderer.canvas);
    this.audio = new AudioEngine();
    this.ui = new UI(this);
    this.map = new MiniMap(this);
    this.speed = new SpeedRun(this);
    this.arenaMode = new ArenaMode(this); this.trials = new Trials(this);
    this.ach = new Achievements(this);
    this.net = new Net(this);
    this.applySettings();
    this.enemies = []; this.flowers = []; this.interactables = []; this.checkpoints = [];
    window.game = this; this._THREE = THREE; this._Enemy = Enemy; this._promote = promote;
    const unlockAudio = () => { this.audio.init(); };
    addEventListener('pointerdown', unlockAudio); addEventListener('keydown', unlockAudio); addEventListener('touchstart', unlockAudio);
    this.input.onUnlock = () => { if (this.state === 'play' && !this.input.isTouch) this.pause(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') this.pause(); });
  }

  get secret() { return this.secrets[0] || null; }
  get q() { return QUALITY[this.settings.quality] || QUALITY.high; }
  // difficulty in effect for the loaded level (a resumed run keeps its own); menu choice lives in the save
  get diff() { return getDiff(this.levelDiff || this.save.difficulty); }
  get diffChoice() { return getDiff(this.save.difficulty); }
  cycleDifficulty() {
    const i = DIFF_ORDER.indexOf(this.save.difficulty || 'normal');
    this.save.difficulty = DIFF_ORDER[(i + 1) % DIFF_ORDER.length]; this.writeSave();
    return getDiff(this.save.difficulty);
  }

  async init() {
    const steps = [
      ['Asfalt dökülüyor…', () => asphaltTextures(this.q.texSize)],
      ['Kaldırımlar ıslanıyor…', () => pavementTextures(512, 11)],
      ['Pas tutuyor…', () => { rustTextures(512, 3, robotRustParams(PLAYER_LOOK)); rustTextures(512, 3, { rust: 0.45 }); rustTextures(256, 8, { rust: 0.35, base: [0.36, 0.38, 0.42], rustCol: [0.42, 0.22, 0.12] }); }],
      ['Pencereler yanıyor…', () => { for (let v = 0; v < 4; v++) facadeTextures(v, 1); }],
      ['Neonlar titriyor…', () => { facadeTextures(0, 7); facadeTextures(2, 7); }],
    ];
    for (let i = 0; i < steps.length; i++) { this.ui.setLoading(i / (steps.length + 1), steps[i][0]); await nextFrame(); await nextFrame(); steps[i][1](); }
    this.pool = new LightPool(this.scene, this.q.lights);
    this.rain = new Rain(this.scene, this.q.rain, this.q.ripples);
    this.glow = new GlowParticles(this.scene, 3000);
    this.sparks = new Sparks(this.scene, 1200);
    this.splashes = new RainSplashes(this.scene); this.splashes.setRate(this.q.splash || 0);
    this.steam = new SteamPlumes(this.scene); this.steam.setRate(this.q.steam ?? 1);
    this.combat = new Combat(this); this.bombs = new Bombs(this); this.fight = new Fight(this); this.workshop = new Workshop(this); this.weapons = new Weapons(this); this.puddles = new Puddles(this); this.barrels = new Barrels(this);
    // GLB characters (models.js): loaded before the entities exist; a failed or slow file leaves the
    // procedural robot in place (preloadModels never throws, each file has its own timeout)
    this.ui.setLoading(0.85, 'Robotlar uyanıyor…'); await nextFrame();
    [this.models] = await Promise.all([preloadModels(), loadProps()]);
    this.player = new Player(this);
    this.ui.setLoading(0.9, 'Yağmur başlıyor…'); await nextFrame();
    const lv = this.params.get('level');
    if (!lv && this.save.run && this.save.run.level !== this.cityIdx) delete this.save.run; // a checkpoint from the old corridors: start in the city
    this.loadLevel(lv ? Math.max(0, Math.min(this.levels.length - 1, +lv - 1)) : this.cityIdx);
    // compile the scene's shaders while the loading screen is still up (parallel where the GPU driver
    // supports it), instead of freezing on the first visible frame. The eye spot is created first so
    // the light count (part of every program's key) doesn't change right after.
    this.updateEyeLight();
    this.ui.setLoading(0.95, 'Işıklar ısınıyor…'); await nextFrame();
    try {
      const r = this.renderer.renderer;
      if (r.compileAsync) await Promise.race([r.compileAsync(this.scene, this.camera.cam), new Promise((res) => setTimeout(res, 8000))]);
    } catch (e) { console.warn('shader precompile skipped', e); }
    this.ui.setLoading(1, 'Hazır'); await nextFrame();
    this.last = performance.now();
    this._hideLoadingAfterFrame = true; // hidden once the first frame (post chain compile) is on screen
    requestAnimationFrame((t) => this.loop(t)); setTimeout(preloadLazy, 4000); // the rarer robots arrive while the menu is up
    if (lv) { this.startLevel(Math.max(0, Math.min(this.levels.length - 1, +lv - 1)), { skipIntro: this.params.has('skip') }); }
    else { this.toMenu(true); this.net.lobby.arrive(); }
  }

  // ---------------- settings / save ----------------
  setSetting(k, v) { this.settings[k] = v; if (k === 'quality') this.settings.qualityUser = true; lsSet(SETTINGS_KEY, this.settings); this.applySettings(k); }
  // Adaptive quality: the desktop default (Yüksek) can be too heavy for integrated GPUs. Once the game
  // has settled, sample real frame times; if the median is slower than ~45 fps even after dynamic
  // resolution (renderer.govern) has done what it can, step one level down
  // (at most twice). Never overrides a quality the player picked (settings or ?q=), never goes up.
  autoQuality(rawMs) {
    if (this._aqDone || this.settings.qualityUser || this.params.get('q')) return;
    if (this.state !== 'menu' && this.state !== 'play') { this._aqS = null; return; }
    const a = this._aqS || (this._aqS = { skip: 3, t: [] });
    if (a.skip > 0) { a.skip -= Math.min(rawMs, 100) / 1000; return; }
    a.t.push(rawMs);
    if (a.t.length < 120) return;
    const med = a.t.sort((x, y) => x - y)[a.t.length >> 1];
    this._aqS = null;
    const order = ['low', 'medium', 'high', 'ultra'], i = order.indexOf(this.settings.quality);
    if (med > 22 && i > 0 && (this.renderer.resScale ?? 1) <= 0.7) {
      const q = order[i - 1];
      this.settings.quality = q; lsSet(SETTINGS_KEY, this.settings); this.applySettings('quality');
      this._aqMsg = `Grafik kalitesi otomatik olarak “${QUALITY[q].label}” yapıldı — Ayarlar'dan değiştirebilirsin`;
      if (this.state === 'play') { this.ui.toast(this._aqMsg, 4.5); this._aqMsg = null; } // else shown when play starts (toast lives in the HUD)
      this._aqSteps = (this._aqSteps || 0) + 1;
      if (this._aqSteps >= 2) this._aqDone = true;
    } else if (med <= 22 || i === 0) this._aqDone = true; // fast enough (or nothing lower): stop sampling
    // else: slow, but dynamic resolution still has room; sample again after it has stepped down
  }
  applySettings(changed) {
    const s = this.settings;
    this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    this.input.sensitivity = s.sens; this.input.invertY = s.invertY;
    this.input.setTouchMode?.(s.touch); this.input.setTouchLayout?.(s.touchLayout); this.input.setTouchSize?.(s.touchSize); this.input.haptics = s.haptics !== false;
    this.camera.shakeEnabled = s.shake; this.renderer.setBrightness(s.bright ?? 1);
    if (!s.fps) this.ui.fps('');
    if (changed === 'quality') {
      this.renderer.setQuality(s.quality);
      this.pool?.setCount(this.q.lights);
      this.rain?.build(this.q.rain, this.q.ripples);
      this.splashes?.setRate(this.q.splash || 0); this.steam?.setRate(this.q.steam ?? 1);
    }
  }
  writeSave() { lsSet(SAVE_KEY, this.save); }

  // ---------------- level management ----------------
  clearLevel() {
    this.net.ended();
    this.world?.dispose(); this.world = null;
    for (const s of this.secrets) s.dispose(); this.secrets = [];
    this.parkour?.dispose(); this.parkour = null;
    for (const e of this.enemies) e.dispose(); for (const f of this.flowers) f.dispose();
    for (const i of this.interactables) i.dispose(); for (const c of this.checkpoints) c.dispose();
    this.boss?.dispose?.(); this.boss = null;
    for (const f of this.decor || []) f.dispose(); this.decor = [];
    this.enemies = []; this.flowers = []; this.interactables = []; this.checkpoints = [];
    this.barrels?.clear(); this.puddles?.clear();
    this.combat?.clear(); this.bombs?.clear(); this.glow?.clear(); this.sparks?.clear(); this.splashes?.clear();
    this.arenaWalls?.forEach((w) => { this.scene.remove(w.mesh); disposeTree(w.mesh); }); this.arenaWalls = [];
    if (this.kokCage) { this.scene.remove(this.kokCage); disposeTree(this.kokCage); } this.kokCage = null;
    if (this.level) this.level.dispose();
    this.ui.holoSub(null);
  }
  loadLevel(idx) {
    this.timers = []; this.workshop.clear(); this.weapons.clear();
    this.clearLevel();
    this.levelIdx = idx;
    const def = this.arenaMode?.active ? this.arenaMode.def : this.levels[idx];
    this.def = def;
    this.envCache = this.envCache || {};
    this.level = new Level(def, { scene: this.scene, refl: this.renderer.reflection, pool: this.pool, quality: this.q, renderer: this.renderer.renderer, envCache: this.envCache }).build();
    if (this.steam) { this.steam.clear(); this.renderer.reflection.hidden.push(this.steam.mesh); this.steam.uniforms.uFogDensity.value = this.scene.fog?.density ?? 0.03; }
    this.renderer.setVolume(this.pool, this.level.theme.vol || {});
    this.level.onSpark = (p, k) => this.ambientSpark(p, k);
    this.rain.uniforms.uIntensity.value = def.rain ?? 1;
    this.rain.uniforms.uGround.value = def.groundY ?? 0;
    this.renderer.reflection.height = def.groundY ?? 0;
    this.audio.setRain(def.rain ?? 1);
    // player
    if (!this.player.root.parent) this.player.addTo(this.scene);
    this.levelDiff = this._runDiff || this.save.difficulty || 'normal'; this._runDiff = null;
    this.player.maxHp = this.diff.playerHp + (this.workshop.has('zirh') ? 25 : 0);
    this.player.reset();
    const sp = this.level.spawns;
    this.player.setPosition(sp.player.pos, sp.player.yaw ?? Math.PI);
    this.camera.yaw = 0; this.camera.pitch = 0.25; this.camera.snap(this.player.pos, 0);
    this.decor = [];
    this.spawnEntities();
    this.bombs.restore(null);
    this.score = 0; this.combo = 0; this.comboT = 0; this.maxCombo = 0; this.kills = 0; this.deaths = 0; this.damageTaken = 0; this.levelTime = 0;
    this.flowersGot = 0; this.flowersTotal = this.flowers.filter((f) => !f.extra).length; this.secretGot = 0; this.loreFound = 0; this.chain = 0; this.maxChain = 0; this.lastFlowerT = -99; this.deadSpawns = new Set();
    this.cp = { pos: sp.player.pos.clone(), yaw: Math.PI };
    this.treeTween = null; this.weather = null; this.cineDone = new Set(); this.lightT = 5; this.flashK = 0; this.weatherHemi = 1;
    if (def.boss) {
      const C = new THREE.Vector3(def.center.x, 0, def.center.z);
      this.boss = new Boss(this, C.clone().add(new THREE.Vector3(0, 0, 9)), C);
      this.level.tree?.setLife(0);
    }
    this.arena = def.arena ? { ...def.arena, locked: false, cleared: false } : null;
    if (this.arena) this.setupArena();
    if (def.world) this.world = new OpenWorld(this);
    this.renderer.setScene(this.scene, this.camera.cam);
  }
  // spawn height: given, or whatever one stands on there
  spawnY(s) { if (s.y !== undefined || !this.def.world) return s.y || 0; const y = this.level.col.groundAt(s.x, s.z, 1.2, 0.2); return isFinite(y) ? y : 0; }
  spawnEntities() {
    const sp = this.level.spawns;
    sp.flowers.forEach((f, i) => { const fl = new Flower(this, f.type, new THREE.Vector3(f.x, this.spawnY(f), f.z), { scale: f.scale }); fl.spawnIdx = i; fl.district = f.district; this.flowers.push(fl); });
    sp.enemies.forEach((e, i) => { const en = new Enemy(this, e.type, new THREE.Vector3(e.x, this.spawnY(e), e.z), { patrol: e.patrol, yaw: e.yaw ?? 0, dormant: e.dormant }); en.spawnIdx = i; this.enemies.push(en); });
    if (!this.net?.guest && this.diff.id !== 'kolay' && (this.world || this.levelIdx > 0)) promoteSome(this.enemies, this.diff.id === 'zor' ? 5 : 7, this.world ? 6 : 2, this.levelIdx || 0);
    if (!this.def.boss || this.def.world) { this.puddles.scatter(); this.barrels.scatter(); }
    for (const n of sp.notes) this.interactables.push(new NotePickup(this, { ...n, y: this.spawnY(n) }));
    for (const h of sp.holos) this.interactables.push(new HoloProjector(this, { ...h, y: this.spawnY(h) }));
    const cps = this.def.world ? beaconLayout(this.def.beacons, this.diff.cp).map((b) => ({ ...b, px: b.x, y: this.spawnY(b) })) : checkpointLayout(sp.checkpoints, this.diff.cp, { startZ: sp.player.pos.z, col: this.level.col, hazards: this.level.hazards, arena: this.def.arena });
    for (const c of cps) this.checkpoints.push(new Checkpoint(this, c));
    if (this.def.parkour) this.parkour = new Parkour(this, this.def.parkour);
    const secrets = this.def.world ? Object.entries(this.def.districts).map(([k, d]) => [DISTRICTS[k].id, d.secret]) : this.def.secret ? [[this.def.id, this.def.secret]] : [];
    for (const [id, sd] of secrets) { const s = new SecretArea(this, sd); s.spawnFlower().secretId = id; this.secrets.push(s); }
    const wreck = this.def.wreck || this.def.districts?.factory.wreck;
    if (wreck) {
      const mats = robotMaterials({ seed: 92, rust: 0.95, base: [0.3, 0.31, 0.3], eyeColor: '#7dff3a', glowColor: '#7dff3a', panels: 6, damage: 1 });
      this.decor.push(new Wreck(this, wreck, () => buildRobot({ mats, scale: 2.6, chestW: 0.7, chestH: 0.5, chestD: 0.45, headR: 0.2, eyes: 1, eyeR: 0.11, shoulderPads: true, spikes: true, virus: true, armLen: 0.3, foreR: 0.11, armR: 0.065, legLen: 0.26, ears: false, antenna: false })));
    }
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
    for (const w of this.arenaWalls || []) { this.scene.remove(w.mesh); disposeTree(w.mesh); w.box.active = false; }
    this.arenaWalls = []; this.arena.locked = false;
    if (cleared) {
      this.arena.cleared = true;
      if (this.kokCage) { this.scene.remove(this.kokCage); disposeTree(this.kokCage); this.kokCage = null; }
      this.ui.toast('Bariyer çöktü — Kök Çiçeği serbest!'); this.audio.play('checkpoint');
    }
  }

  // ---------------- flow ----------------
  toMenu(first = false) {
    this.net.quit();
    this.arenaMode?.stop();
    this.scoreCarry = 0; this.ui.fade(false);
    this.input.releaseLock(); this.camera.resetLens();
    if (this.levelIdx !== this.cityIdx || !first) this.loadLevel(this.cityIdx);
    this.state = 'menu'; this.cutscene = null;
    this.ui.setHUD(false); this.ui.cine(false); this.ui.setRoot('menu'); this.ui.setMenuInfo(this.save, this.levels);
    document.getElementById('touch').classList.remove('play');
    this.cineSetup('kneel');
    this.menuT = 0;
    this.audio.setMusic('menu', { root: 57 }); this.audio.setIntensity(0);
  }
  newGame() { this.startLevel(this.cityIdx, { fromMenu: this.levelIdx === this.cityIdx }); }
  continueGame() {
    const run = this.save.run;
    if (run && this.levels[run.level]) this.startLevel(run.level, { skipIntro: true, resume: run });
    else this.newGame();
  }
  startLevel(idx, { skipIntro = false, fromMenu = false, resume = null } = {}) {
    this.arenaMode?.stop();
    this.ui.setRoot(null);
    // the HUD score keeps counting from one part to the next (best scores stay per part)
    const flow = this.speed.mode;
    if (flow === 'next') this.scoreCarry += this.score; else if (flow !== 'keep') this.scoreCarry = resume?.carry || 0;
    this._runDiff = resume ? (resume.diff || 'normal') : null;
    // a menu-preloaded level was built for whatever difficulty was set then: rebuild if it changed
    if (resume || !(fromMenu && idx === this.levelIdx) || this.levelDiff !== (this.save.difficulty || 'normal')) this.loadLevel(idx);
    if (resume) this.applyRun(resume); else delete this.save.run;
    this.speed.levelStart(idx, resume);
    this.save.lastLevel = idx; this.writeSave();
    this.audio.setMusic('explore', this.def.music || {});
    const intro = STORY[this.def.intro];
    if (intro && !skipIntro) this.playCutscene(intro, () => this.beginPlay());
    else { this.beginPlay(); if (resume) this.ui.toast(this.world ? 'Kaldığın yerden devam' : `Kontrol noktası ${resume.cp + 1} — kaldığın yerden devam`, 3); }
  }
  // persistent checkpoint: what the level looked like when the beacon was lit
  saveRun(cpIdx) {
    if (this.arenaMode?.active || this.net.noRun) return; // a guest walks in someone else's city: their own save stays as it was
    this.save.run = this.makeRun(cpIdx); this.writeSave();
  }
  makeRun(cpIdx = this.world?.cpIdx ?? -1) {
    const p = this.player;
    return {
      level: this.levelIdx, cp: cpIdx, score: this.score, carry: this.scoreCarry, kills: this.kills, deaths: this.deaths, time: Math.round(this.levelTime), lore: this.loreFound,
      flowers: this.flowers.filter((f) => !f.alive && f.spawnIdx != null).map((f) => f.spawnIdx), dead: [...this.deadSpawns],
      cine: [...this.cineDone], maxCombo: this.maxCombo, maxChain: this.maxChain, hp: Math.max(40, Math.round(p.hp)), diff: this.levelDiff, dmg: this.damageTaken, sec: { b: !!this.secret?.broken, g: this.secretGot || 0 }, sr: this.speed.snap(), bombs: this.bombs.snap(), world: this.world?.snap(),
    };
  }
  applyRun(r) {
    for (const f of this.flowers) if (r.flowers?.includes(f.spawnIdx)) { f.dispose(); this.flowersGot++; }
    for (const e of this.enemies) if (r.dead?.includes(e.spawnIdx)) { e.dead = true; e.alive = false; e.dispose(); this.deadSpawns.add(e.spawnIdx); }
    this.enemies = this.enemies.filter((e) => e.alive);
    const a = this.arena;
    if (a && a.enemies?.length && a.enemies.every((e) => e.dead)) { a.cleared = true; if (this.kokCage) { this.scene.remove(this.kokCage); disposeTree(this.kokCage); this.kokCage = null; } }
    Object.assign(this, { score: r.score || 0, kills: r.kills || 0, deaths: r.deaths || 0, levelTime: r.time || 0, loreFound: r.lore || 0, maxCombo: r.maxCombo || 0, maxChain: r.maxChain || 0, damageTaken: r.dmg ?? 1 });
    this.bombs.restore(r.bombs); this.cineDone = new Set(r.cine || []);
    if (this.world) { this.world.restore(r.world || {}); this.secretGot = r.sec?.g || 0; }
    else if (this.secret && r.sec) {
      if (r.sec.b) this.secret.breakBarricade(true);
      if (r.sec.g && this.secret.flower?.alive) { this.secret.flower.dispose(); this.secretGot = 1; }
    }
    if (!this.world) this.checkpoints.forEach((c, i) => { if (i <= r.cp) { c.activate(); this.cp = this.cpSpawn(c); } });
    const P = this.player; P.setPosition(this.cp.pos, this.cp.yaw); P.hp = Math.min(P.maxHp, r.hp || P.maxHp);
    this.ui._scoreShown = this.score + this.scoreCarry;
  }
  cpSpawn(c) { const x = c.root.position.x - 1.2; return { pos: new THREE.Vector3(x, c.root.position.y, c.z), yaw: this.world ? Math.atan2(-x, -c.z) : Math.PI }; }
  beginPlay() {
    this.state = 'play'; this.cutscene = null;
    this.player.kneel = false; this.player.frozen = false;
    this.ui.cine(false); this.ui.setHUD(true); this.ui.setRoot(null);
    document.getElementById('touch').classList.add('play');
    this.camera.cine = null; this.camera.yaw = this.world ? this.player.yaw + Math.PI : 0; this.camera.pitch = 0.25; this.camera.snap(this.player.pos);
    this.input.requestLock();
    if (!this.world) { this.ui.chapterCard(this.def, true); setTimeout(() => this.ui.chapterCard(this.def, false), 3500); } // the city announces its districts itself
    if (this._aqMsg) { this.ui.toast(this._aqMsg, 4.5); this._aqMsg = null; }
    this.updateObjective(); this.net.begin();
  }
  playCutscene(shots, done) {
    this.state = 'cine'; this.ui.setHUD(false); this.ui.cine(true); this.ui.setRoot(null);
    this.camera.cine = true; this.camera.resetLens(); this.input.releaseLock();
    document.getElementById('touch').classList.remove('play');
    this.cutscene = new Cutscene(this, shots, () => { this.camera.cine = null; done && done(); });
  }
  cineSetup(kind) {
    const d = this.def, p = this.player;
    if (kind === 'kneel' && d.heroCrack) {
      p.kneel = true; p.frozen = true;
      const f = new THREE.Vector3(d.heroCrack.x, 0, d.heroCrack.z);
      // kneel behind-right of the flower, facing it (3/4 to a camera in front, as in the reference art)
      const rp = new THREE.Vector3(f.x + 0.7, 0, f.z - 0.46);
      p.setPosition(rp, Math.atan2(f.x - rp.x, f.z - rp.z) + 0.4);
    }
    if (kind === 'stand') { p.kneel = false; }
  }
  cineEvent(ev) { this.cineEventHandler(ev); }
  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused'; this.input.releaseLock(); this.ui.setRoot('pause'); this.map.drawFull();
    const m = Math.floor(this.levelTime / 60), s = Math.floor(this.levelTime % 60);
    this.ui.pauseStats(`${this.world ? '' : `${this.def.name} · ${this.def.title} — `}${m}:${String(s).padStart(2, '0')} · Çiçek ${this.flowersGot}/${this.flowersTotal}${this.secretGot ? ' · ❁ gizli çiçek' : ''} · ${this.diff.label}`);
  }
  resume() { if (this.state !== 'paused') return; this.state = 'play'; this.ui.setRoot(null); this.input.requestLock(); }
  openNote(def, first) {
    this.state = 'note'; this.input.releaseLock(); this.ui.showNote(def); this.audio.play('holo');
    if (first) { this.addScore(150, 'Not bulundu', this.player.pos.clone().setY(1.6)); this.foundLore(def.id); }
  }
  closeNote() { this.state = 'play'; this.ui.setRoot(null); this.input.requestLock(); }
  foundLore(id) {
    this.loreFound++;
    if (!this.save.notes.includes(id)) { this.save.notes.push(id); this.writeSave(); if (!this.ach.has('arsivci')) this.after(0.4, () => this.ui.toast(`Arşive eklendi · ${this.ach.progress('arsivci')}`, 2.6)); }
    this.ach.checkArchive();
  }
  foundSynergy(s) { this.ach.synergy(s); }
  secretIds() { return Object.values(DISTRICTS).map((d) => d.id); }
  foundSecret(id = this.def.id) {
    this.secretGot++;
    const sv = this.save;
    if (!Array.isArray(sv.secrets)) sv.secrets = [];
    if (!sv.secrets.includes(id)) { sv.secrets.push(id); this.writeSave(); }
    const ids = this.secretIds(), n = ids.length;
    this.ui.toast(`<b>Gizli çiçek bulundu!</b> (${sv.secrets.length}/${n})`, 3.2);
    this.glow.burst(this.player.pos.clone().setY(this.player.pos.y + 1), new THREE.Color(1.2, 0.7, 2.2), 40, 3.5, 0.9, 0.12, -1);
    if (ids.every((i) => sv.secrets.includes(i))) this.ach.unlock('gizli');
  }
  nextLevel() { const n = this.levelIdx + 1; if (n < this.cityIdx) { this.speed.mode = 'next'; this.startLevel(n); } else this.toMenu(); }
  playRoll() {
    this.state = 'roll'; this.rollT = 0;
    const total = Object.values(this.save.best).reduce((a, b) => a + b, 0);
    this.ui.roll(true, total);
    this.audio.setMusic('menu', { root: 62, prog: [[0, 4, 7, 11], [5, 9, 12, 16], [-3, 0, 4, 7], [7, 11, 14, 17]] });
  }
  endRoll() { this.ui.roll(false); this.toMenu(); }
  retryLevel() { if (this.arenaMode?.active) return this.arenaMode.restart(); this.speed.mode = 'keep'; this.startLevel(this.levelIdx, { skipIntro: true }); }

  // ---------------- scoring ----------------
  comboMult() { return 1 + Math.min(3, Math.floor(this.combo / 5) * 0.5); }
  addCombo(n = 1) {
    const before = this.comboMult();
    this.combo += n; this.comboT = 3; this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (this.combo >= 25) this.ach.unlock('kombo');
    if (this.comboMult() > before) { this.audio.play('combo', null, Math.round(this.comboMult() * 4)); this.ui.toast('KOMBO x' + this.comboMult().toFixed(1).replace('.0', ''), 1.2); }
  }
  addScore(n, label, worldPos, color = '#ffe9b8') {
    const v = Math.round(n * this.comboMult() * (this.fight?.mult ?? 1));
    this.score += v;
    if (worldPos) { const s = this.toScreen(worldPos); if (s) this.ui.popup(`+${v}${label ? ' ' + label : ''}`, s.x, s.y, color); }
    return v;
  }
  toScreen(p) {
    const v = p.clone().project(this.camera.cam);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }
  // slow motion for everyone (off when noSlow is set, as in a shared world)
  slow(sec, k) { this.fight.slow(sec, k); }
  set noSlow(v) { this.fight.noSlow = !!v; }
  get noSlow() { return this.fight.noSlow; }
  // every robot that appears during play comes through here. opts: { yaw, patrol, dormant, hpMul, alert }
  spawnEnemy(type, pos, opts = {}) {
    const e = new Enemy(this, type, pos, opts); this.enemies.push(e);
    if (opts.alert) { e.hitTaken = true; e.lastSeen.copy(this.player.pos); e.setState('alert'); }
    return e;
  }
  hitStop(t) { this.stopT = Math.max(this.stopT, t); }

  // ---------------- events ----------------
  onEnemyKilled(e) {
    if (e.spawnIdx != null) this.deadSpawns?.add(e.spawnIdx);
    this.kills++; this.addCombo(2);
    this.addScore(e.T ? e.T.points : 500, e.T ? e.T.name : '', e.chestPos(), '#ff9ab0');
    this.hitStop(0.09); this.workshop.drop(e); this.weapons.fallen(e);
  }
  onPlayerHit() { this.combo = 0; this.comboT = 0; this.damageTaken++; }
  onPlayerDied() {
    this.deaths++; this.state = 'dead'; this.deadTimer = 2.4;
    this.ui.show('dead', true); this.audio.setIntensity(0); if (this.net.live) this.net.down();
  }
  onPlayerFell() {
    if (this.player.dead) return;
    const p = this.player;
    p.hp -= 20; this.ui.flashDamage(); this.audio.play('hurt');
    if (p.hp <= 0) { p.hp = 0; p.dead = true; this.onPlayerDied(); return; }
    p.setPosition(p.safePos.clone().add(new THREE.Vector3(0, 0.5, 0))); p.vel.set(0, 0, 0);
  }
  respawn() {
    if (this.arenaMode?.active) return this.player.dead ? this.arenaMode.finish() : this.arenaMode.restart(); // one life
    if (this.net.respawn()) return; // friends are still fighting: only this robot goes back
    const p = this.player;
    p.reset(); p.setPosition(this.cp.pos, this.cp.yaw);
    this.camera.snap(p.pos, this.world ? this.cp.yaw + Math.PI : this.camera.yaw);
    this.world?.onRespawn();
    for (const e of this.enemies) if (!e.dead && e.home) { e.pos.copy(e.home); e.hp = e.maxHp; e.setState('patrol'); e.hitTaken = false; e.bar.visible = false; e.vel.set(0, 0, 0); }
    this.combat.clear(); this.bombs.clear();
    if (this.arena && this.arena.locked) { if (this.world && this.arena.key) this.world.unlock(this.arena, false); else this.unlockArena(false); }
    this.boss?.reset?.();
    this.ui.show('dead', false); this.state = 'play';
    this.ui.toast('Kontrol noktasından devam');
  }
  levelComplete() {
    this.state = 'cine';
    // power-ups end with the level: the shield bubble otherwise framed the outro and the results screen
    const P = this.player; P.shield = 0; P.overcharge = 0; P.wind = 0; P.shieldMesh.visible = false;
    if (this.boss && this.boss.dead) this.boss.vanish();
    const outro = STORY[this.def.outro];
    const finish = () => { this.finishLevel(); this.advance(); };
    if (outro) this.playCutscene(outro, finish); else finish();
  }
  // silent bookkeeping at the end of a part: best score, times, achievements, progress (no results screen)
  finishLevel() {
    const d = this.def, t = this.levelTime;
    const par = d.par || 300;
    const timeBonus = Math.max(0, Math.round((par - t) * 8));
    const flowersAll = this.flowersTotal > 0 && this.flowersGot >= this.flowersTotal;
    const base = this.score + timeBonus + (this.flowersGot >= this.flowersTotal ? 1500 : 0) + (this.deaths === 0 ? 1000 : 0)
      + this.maxCombo * 20 + (this.maxChain >= 3 ? this.maxChain * 60 : 0);
    const total = Math.round(base * this.diff.score), last = this.cityIdx - 1;
    if (this.world) this.ach.unlock('kolos'); else this.ach.levelDone({ damage: this.damageTaken, flowersAll, deaths: this.deaths, diff: this.levelDiff, boss: !!d.boss });
    if (total > (this.save.best[d.id] || 0)) this.save.best[d.id] = total;
    if (!this.world) { this.save.unlocked = Math.max(this.save.unlocked, Math.min(this.levelIdx + 1, last)); this.save.lastLevel = Math.min(this.levelIdx + 1, last); }
    if (!this.net.noRun) delete this.save.run;
    this.writeSave();
    this.speed.levelDone(d, t, this.levelIdx >= last);
  }
  // flow straight on: the next part loads behind a short fade to black; after the finale, the credits
  advance() {
    if (this.levelIdx + 1 >= this.cityIdx) { this.ui.cine(false); this.ui.setHUD(false); this.playRoll(); return; }
    this.state = 'cine'; this.ui.fade(true);
    this.after(0.65, () => { this.nextLevel(); this.after(0.15, () => this.ui.fade(false)); }); // let the new scene draw first
  }

  // hide detail that the fog already swallows (draw calls are counted twice: main + reflection pass)
  distanceCull() {
    const c = this.camera.cam.position;
    for (const e of this.enemies) { const dx = e.pos.x - c.x, dz = e.pos.z - c.z, v = dx * dx + dz * dz < 3000; doze(e.root, v); e.shadow.visible = v; if (v && this.world && dx * dx + dz * dz > 700) this.renderer.reflection.far.push(e.root); }
    for (const f of this.flowers) if (f.alive) { const dx = f.pos.x - c.x, dz = f.pos.z - c.z; f.flower.visible = dx * dx + dz * dz < 2000; }
  }
  // game-time timers (frame-rate independent of wall clock; cleared on level load)
  after(sec, fn) { (this.timers || (this.timers = [])).push({ t: sec, fn }); }
  tickTimers(dt) {
    if (!this.timers || !this.timers.length) return;
    const due = [];
    for (const tm of this.timers) { tm.t -= dt; if (tm.t <= 0) due.push(tm); }
    if (due.length) { this.timers = this.timers.filter((tm) => tm.t > 0); due.forEach((tm) => tm.fn()); }
  }

  // ---------------- per-frame ----------------
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    const rawMs = now - this.last;
    let dt = Math.min(0.05, rawMs / 1000); this.last = now;
    this.autoQuality(rawMs);
    if ((this.state === 'play' || this.state === 'menu') && !this.params.get('q')) this.renderer.govern(rawMs); // ?q= = fixed benchmark
    this.step(dt);
    this.renderer.render(dt, this.time);
    if (this._hideLoadingAfterFrame) { this._hideLoadingAfterFrame = false; this.ui.show('loading', false); }
    if (this.settings.fps) {
      this._fpsA = (this._fpsA || 0) + dt; this._fpsN = (this._fpsN || 0) + 1;
      if (this._fpsA > 0.5) { { const rs = this.renderer.resScale ?? 1; this.ui.fps(Math.round(this._fpsN / this._fpsA) + (rs < 1 ? ` · %${Math.round(rs * 100)}` : '')); } this._fpsA = 0; this._fpsN = 0; }
    }
    this.input.endFrame();
  }
  // one simulation tick without rendering (the loop renders after it; tools/playthrough.cjs calls it directly)
  step(dt) {
    this.frameDt = dt;
    // the touch overlay covers the whole screen: only while actually playing, never over pause/note/results
    const tp = this.state === 'play' || this.state === 'dead';
    const tEl = this._touchEl || (this._touchEl = document.getElementById('touch'));
    if (tEl.classList.contains('play') !== tp) { tEl.classList.toggle('play', tp); if (!tp) this.input.resetTouch?.(); }
    const inp = this.input;
    inp.update(dt);
    if (this.gate) for (const a of this.gate) inp.held[a] = false; // actions a mission has switched off (power cut, hiding)
    // menus
    if (['menu', 'paused', 'note', 'results'].includes(this.state)) this.ui.navigate(inp);
    if (this.state === 'play' && inp.pressed('pause')) this.pause();
    else if (this.state === 'paused' && inp.anyRawPressed(['pause'])) this.resume();
    else if (this.state === 'note' && (inp.anyRawPressed(['interact', 'pause']))) this.closeNote();
    if (this.state === 'cine' && inp.anyRawPressed(['jump', 'confirm', 'pause'])) this.cutscene?.skip();
    if (this.state === 'roll') { this.rollT += dt; if (this.rollT > 43 || (this.rollT > 1 && inp.anyRawPressed(['jump', 'confirm', 'pause']))) this.endRoll(); }

    const sim = this.stopT > 0 ? dt * 0.04 : this.state === 'play' ? this.fight.scale(dt) : dt;
    if ((this.state !== 'paused' && this.state !== 'note') || this.net.busy) this.tickTimers(dt);
    this.stopT = Math.max(0, this.stopT - dt);
    this.time += dt;

    if (this.net.busy) { const fz = this.player.frozen; this.player.frozen = true; this.updatePlay(sim, dt); this.player.frozen = fz; } // a menu does not stop a shared city
    else if (this.state === 'play' || this.state === 'dead') this.updatePlay(sim, dt);
    else if (this.state === 'cine') { this.cutscene?.update(dt); this.updateAmbient(dt); this.player.update(dt, inp, this.camera); }
    else if (this.state === 'menu') { this.updateMenuCam(dt); this.updateAmbient(dt); this.player.update(dt, inp, this.camera); }
    else if (this.state === 'results' || this.state === 'roll') { this.updateMenuCam(dt, true); this.updateAmbient(dt); }
    this.net.update(dt);
    this.speed.tick(dt);
    this.arenaMode.update(dt);
    // world
    this.level.update(dt, this.time);
    this.world?.update2(dt); this.map.update(dt);
    this.distanceCull();
    const camPos = this.camera.cam.position;
    this.rain.update(dt, camPos, this.time);
    this.steam.update(sim, { vents: this.level.steam, cam: camPos, pool: this.pool, fog: this.scene.fog.color });
    this.updateSplashes(sim, camPos);
    this.updateEyeLight();
    this.pool.update(dt, this.player.pos, this.time);
    this.glow.update(sim); this.sparks.update(sim, this.level.def.groundY ?? 0);
    Object.assign(this.audio.listener, { x: this.player.pos.x, z: this.player.pos.z, yaw: this.camera.yaw + Math.PI });
    WET.time.value = this.time;
    this.updateFocus(); this.bombs.hud();
  }
  // shorting lamp/neon: shower of sparks + flash + crackle (only near the camera)
  ambientSpark(p, k = 1) {
    const c = this.camera.cam.position, dx = p.x - c.x, dz = p.z - c.z;
    if (dx * dx + dz * dz > 1600 || this.state === 'paused') return;
    const col = _SPARK.setRGB(2.4, 1.5, 0.55);
    this.sparks.burst(p, _DOWN, col, Math.round(22 * k), 3.2, 1.3, { width: 0.011, life: 1.5, drag: 0.4, grav: 11 });
    this.glow.spawn(p.x, p.y, p.z, 0, 0, 0, _SPARK2.setRGB(2.2, 1.8, 1.2), 0.1, 0.6 * k, 1, 0);
    if (dx * dx + dz * dz < 400) this.audio.play('crackle', p);
  }
  // the robot's eyes cast a soft blue cone ahead: lights enemies' faces and the wet ground.
  // A spot (not a point) so the robot's own wet back never catches it.
  updateEyeLight() {
    if (!this.eyeSpot) {
      this.eyeSpot = new THREE.SpotLight('#5cc8ff', 0, 11, 0.62, 0.7, 1.6);
      this.scene.add(this.eyeSpot, this.eyeSpot.target);
      // play-camera fill: the third-person view sees PAS-7 from behind, where no street light reaches —
      // a soft cool light above/behind the camera keeps its silhouette and wet rust readable (like the reference)
      this.camFill = new THREE.PointLight('#9db8e8', 0, 4.6, 1.5);
      this.scene.add(this.camFill);
    }
    {
      const P = this.player, C = this.camera.cam.position, F = this.camFill;
      const on = (this.state === 'play' || this.state === 'dead') && P.rig.root.visible;
      _EYE.set(C.x - P.pos.x, 0, C.z - P.pos.z); const l = _EYE.length() || 1;
      F.position.set(P.pos.x + (_EYE.x / l) * 1.6, P.pos.y + 2.1, P.pos.z + (_EYE.z / l) * 1.6);
      F.intensity += ((on ? 5 : 0) - F.intensity) * 0.2;
    }
    const P = this.player, h = P.rig.parts.head.getWorldPosition(_EYE), fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
    // battery glow: soft fill behind the robot so its back and the wet ground around it read in dark levels
    if (!this.backGlow || !this.pool.emitters.includes(this.backGlow)) this.backGlow = this.pool.add(new THREE.Vector3(), '#4fd8ff', 4, 5, { priority: 3, noFog: true });
    this.backGlow.pos.set(P.pos.x - fx * 1.4, P.pos.y + 0.25, P.pos.z - fz * 1.4);
    this.backGlow.on = P.rig.root.visible && P.hp > 0 && this.state !== 'menu';
    // follow the eyes' real direction (kneel/look pitch) and sit well in front of the face, so the
    // cone never grazes the robot's own (wet, glossy) skull
    const L = this.eyeSpot, eg = P.rig.parts.eyeGroups;
    if (P.kneel && (this.state === 'menu' || this.state === 'results' || this.state === 'roll' || this.state === 'cine')) {
      // posed shots: the same spot becomes a soft cool fill from above-front-left (city sky glow in the
      // reference) so the robot reads as grey steel, with the flower adding only a warm accent below
      const c = P.rig.parts.head.getWorldPosition(_EYE);
      L.color.set('#a9c8ff'); L.angle = 0.5; L.penumbra = 1; L.decay = 1.2; L.distance = 8;
      L.position.set(c.x - 1.3, c.y + 1.9, c.z + 2.1);
      L.target.position.set(c.x, c.y - 0.45, c.z); L.target.updateMatrixWorld();
      L.intensity = 12; return;
    }
    L.color.set('#5cc8ff'); L.angle = 0.62; L.penumbra = 0.7; L.decay = 1.6; L.distance = 11;
    eg[0].getWorldPosition(_EYE); if (eg[1]) eg[1].getWorldPosition(_EYE2).add(_EYE).multiplyScalar(0.5); else _EYE2.copy(_EYE);
    eg[0].parent.getWorldDirection(_EYED); _EYED.y -= 0.14; _EYED.normalize();
    L.position.copy(_EYE2).addScaledVector(_EYED, 0.22);
    L.target.position.copy(_EYE2).addScaledVector(_EYED, 4); L.target.updateMatrixWorld();
    L.intensity = P.rig.root.visible && P.hp > 0 ? 60 : 0;
  }
  updateSplashes(dt, camPos) {
    const bodies = this._bodies || (this._bodies = []); bodies.length = 0;
    const pl = this.player;
    if (pl.rig.root.visible) bodies.push({ pos: pl.pos, h: 1.6, r: 0.24, k: 1 });
    for (const e of this.enemies) {
      if (!e.alive || !e.root.visible) continue;
      const dx = e.pos.x - camPos.x, dz = e.pos.z - camPos.z;
      if (dx * dx + dz * dz < 200) bodies.push({ pos: e.pos, h: e.T?.height ?? 1.4, r: e.radius * 0.6, k: 0.7 });
    }
    this.splashes.update(dt, { intensity: this.rain.uniforms.uIntensity.value, cam: camPos, focus: pl.pos, col: this.level.col, pool: this.pool, bodies });
  }
  // depth of field: keep the robot sharp; shallow focus in menu/results, wide in play
  updateFocus() {
    const cp = this.camera.cam.position, p = this.player.pos;
    const d = Math.hypot(p.x - cp.x, p.y + 0.5 - cp.y, p.z - cp.z);
    const st = this.state;
    if (st === 'menu' && this.flowers[0]) {
      // keep both the kneeling robot and the hero flower sharp, blur the street behind
      const f = this.flowers[0].pos, df = Math.hypot(f.x - cp.x, f.y + 0.4 - cp.y, f.z - cp.z);
      this.renderer.setFocus(d * 0.45 + df * 0.55, Math.abs(d - df) / 2 + 1.8, 1.8);
    } else if (st === 'menu' || st === 'results' || st === 'roll') this.renderer.setFocus(d, 2.2, 2.6);
    else if (st === 'cine') this.renderer.setFocus(d, 4.5, 1.8);
    else this.renderer.setFocus(d, 16, 1.1);
  }
  updateAmbient(dt) {
    const W = this.world, near = (o) => !W || doze(o.root, W.awake(o.pos)); // the far side of the city sleeps
    for (const f of this.flowers) if (!f.alive || near(f)) f.update(dt);
    for (const i of this.interactables) if (near(i) || i.playing) i.update(dt);
    for (const c of this.checkpoints) if (near(c)) c.update(dt);
    for (const s of this.secrets) s.update(dt);
    this.barrels.update(dt); this.puddles.update(dt);
    this.parkour?.update(dt);
    if (this.kokCage) this.kokCage.rotation.y += dt;
    for (const f of this.decor || []) f.update(dt);
    this.updateWeather(dt);
  }
  updateMenuCam(dt, slow) {
    this.menuT = (this.menuT || 0) + dt * (slow ? 0.5 : 1);
    const d = this.def, f = d.heroCrack ? new THREE.Vector3(d.heroCrack.x, 0, d.heroCrack.z) : this.player.pos;
    // low camera in front; scene framed in the right half (menu UI lives on the left)
    const a = 0.05 + Math.sin(this.menuT * 0.07) * 0.09;
    const cam = this.camera.cam, R = 2.15 + Math.sin(this.menuT * 0.05) * 0.1;
    cam.position.set(f.x + 0.15 + Math.sin(a) * R, 0.4 + Math.sin(this.menuT * 0.11) * 0.04, f.z + Math.cos(a) * R);
    const side = this.state === 'menu' ? -0.75 : -0.2;
    this._menuSide = damp(this._menuSide ?? side, side, 2, dt);
    cam.lookAt(f.x + this._menuSide + Math.sin(a) * 0.4, 0.52, f.z - 0.35);
  }
  updatePlay(dt, rawDt) {
    const p = this.player, inp = this.input;
    if (this.state === 'play') this.levelTime += rawDt;
    this.fight.update(rawDt); this.workshop.update(rawDt); this.weapons.update(dt);
    p.update(dt, inp, this.camera);
    this.camera.update(rawDt, p, inp, this.level.col);
    const W = this.world;
    this.net.simming = true;
    for (const e of this.enemies) if (!W || e.dead || W.awake(e.pos)) e.update(dt);
    this.enemies = this.enemies.filter((e) => e.alive);
    const bossSim = this.boss && (!W || W.awake(this.boss.pos, 52)), bossNear = bossSim && (!this.net.live || this.net.near(this.boss.pos, 52)), bossOn = bossNear && this.boss.active && !this.boss.dead; // walk away and KOLOS stays with the tree
    this.bossNear = bossNear; if (bossSim || this.boss?.dead) this.boss.update(dt);
    this.net.simming = false;
    this.camera.distBoost = damp(this.camera.distBoost, bossOn ? 2.4 : W?.camBoost || 0, 1.5, rawDt);
    this.camera.lookUp = damp(this.camera.lookUp, bossOn ? 0.9 : 0, 1.5, rawDt);
    this.combat.update(dt); this.bombs.update(dt);
    this.updateAmbient(dt);
    if (this.state === 'dead') {
      this.deadTimer -= rawDt;
      if (this.net.live) this.net.downTick(rawDt);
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
    const helping = this.net.live && this.net.helping(rawDt);
    for (const it of this.interactables) { if (it.kind === 'spot' && !it.prompt()) continue; const d = it.pos.distanceTo(p.pos); if (d < nd) { nd = d; near = it; } }
    if (!helping) { this.ui.prompt(near && this.state === 'play' ? near.prompt() : ''); this.ui.touchReady(!!(near && this.state === 'play')); }
    if (near && !helping && this.state === 'play' && inp.pressed('interact')) near.interact();
    if (W) W.update(rawDt); // open world: beacons, yards and the heart of the city work by place, in any order
    // checkpoints
    if (!W) for (const c of this.checkpoints) if (!c.active && p.pos.z < c.z && !p.dead) {
      if (c.activate()) {
        this.cp = this.cpSpawn(c); this.ui.toast('Kontrol noktası — ilerleme kaydedildi'); this.audio.play('checkpoint'); p.hp = Math.min(p.maxHp, p.hp + this.diff.cpHeal);
        this.glow.burst(c.root.position.clone().setY(1.6), new THREE.Color(0.4, 1.2, 2), 40, 3.5, 0.9, 0.12, -1);
        this.saveRun(this.checkpoints.indexOf(c));
      }
    }
    // story beats along the way (once per level visit; not replayed after a respawn)
    if (this.state === 'play' && !p.dead) for (const [i, tr] of (this.def.cineTriggers || []).entries()) {
      if (!this.cineDone.has(i) && p.pos.z < tr.z) { this.cineDone.add(i); p.vel.set(0, 0, 0); this.playCutscene(tr.shots, () => this.resumePlay()); break; }
    }
    // arena
    const a = this.arena;
    if (a && !W && !a.cleared) {
      const alive = a.enemies.filter((e) => !e.dead).length;
      if (!a.locked && p.pos.z < a.z + a.radius && alive > 0 && !p.dead) this.lockArena();
      if (alive === 0 && a.enemies.length) this.unlockArena(true);
      if (!a.enemies.length) a.cleared = true;
    }
    // hazards
    for (const h of this.level.hazards) {
      const cyc = (this.time + h.phase) % h.period, on = cyc < 0.9, warn = cyc > h.period - 0.6;
      if ((on || warn) && Math.random() < (on ? 0.9 : 0.25)) for (let k = 0; k < (on ? 3 : 1); k++) this.glow.spawn(h.pos.x + (Math.random() - 0.5) * 0.4, 0.2, h.pos.z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.6, on ? 4 + Math.random() * 2 : 1, (Math.random() - 0.5) * 0.6, on ? new THREE.Color(0.35, 0.33, 0.3) : new THREE.Color(0.6, 0.25, 0.1), 0.9, on ? 0.9 : 0.3, 1.2, 0);
      if (on && Math.random() < dt * 14) this.steam.burst(h.pos.x, h.pos.z, this.pool, this.scene.fog.color);
      if (on && !h.was) this.audio.play('dash', h.pos);
      h.was = on;
      if (on && !p.dead && Math.hypot(p.pos.x - h.pos.x, p.pos.z - h.pos.z) < 0.9 && p.pos.y < 2.5) p.damage(12, h.pos);
    }
    // final boss trigger
    if (!W && this.boss && !this.boss.active && !this.boss.dead && p.pos.z < this.def.center.z + this.def.radius + 1) this.bossIntro();
    // music intensity
    const chasing = this.enemies.some((e) => !e.dead && ['chase', 'windup', 'strike', 'alert', 'recover', 'hurt'].includes(e.state));
    this.audio.setIntensity(chasing || W?.active?.tense || W?.events.tense || (a && a.locked) || bossOn ? 1 : 0);
    if (this.boss && this.boss.active && !this.boss.dead) this.audio.setBossPhase(this.boss.phase);
    this.updateObjective();
    this.ui.updateHUD(this);
  }
  collectFlower(f) {
    const T = f.t, p = this.player;
    if (T.goal && (this.world ? !this.world.canTake(f) : this.arena && !this.arena.cleared)) { if (!this._cageMsgT || this.time - this._cageMsgT > 3) { this._cageMsgT = this.time; this.ui.toast('Virüs kafesi! Önce bölgeyi temizle'); } return; }
    this.net.picked(f);
    f.collect(); if (!f.extra) this.flowersGot++;
    if (f.secret) this.foundSecret(f.secretId);
    this.audio.play('pickup', null, f.type);
    this.addCombo(1);
    const pos = f.pos.clone().setY(f.pos.y + 0.8);
    this.addScore(T.points, T.name, pos, '#' + new THREE.Color(T.glow).getHexString());
    const say = [], bomb = this.bombs.gain(f.type, f.arenaChoice ? 2 : 1);
    if (T.heal) { p.hp = Math.min(p.maxHp, p.hp + T.heal); say.push('Gövde onarıldı +' + T.heal); }
    if (T.power === 'overcharge') { p.overcharge = 12; p.energy = p.maxEnergy; say.push('VOLT! 12 sn sınırsız enerji'); }
    if (T.power === 'shield') { p.shield = 10; say.push('KALKAN! 10 sn koruma'); }
    if (T.power === 'wind') { p.wind = 12; say.push('RÜZGÂR! 12 sn hız ve ikinci zıplama'); }
    if (bomb) say.push(bomb);
    if (say.length && !f.secret) this.ui.toast(say.join('<br>'), bomb.includes('<b>') ? 3.4 : 2);
    // flower chain: pick flowers in quick succession for a growing bonus
    if (!T.goal) {
      this.chain = this.time - (this.lastFlowerT ?? -99) < 4.5 ? this.chain + 1 : 1; this.lastFlowerT = this.time;
      this.maxChain = Math.max(this.maxChain, this.chain);
      if (this.chain >= 5) this.ach.unlock('zincir');
      if (this.chain >= 2) {
        const b = this.addScore(50 * (this.chain - 1), 'ZİNCİR x' + this.chain, pos.clone().setY(pos.y + 0.5), '#ffe08a');
        this.audio.play('chain', null, Math.min(12, this.chain * 2));
        if (this.chain === 3 || this.chain === 5 || this.chain === 8) this.ui.toast(`ÇİÇEK ZİNCİRİ x${this.chain}!`, 1.4);
        void b;
      }
    }
    p.energy = Math.min(p.maxEnergy, p.energy + 15);
    if (this.world) { if (T.goal) this.world.onKok(f); else if (!f.extra) this.world.checkFlower(f); return; } // pick it and walk on
    if (T.goal) { this.ui.prompt(''); this.after(0.6, () => this.levelComplete()); this.state = 'cine'; this.player.frozen = true; }
  }
  bossIntro() {
    const b = this.boss, C = b.center, d = this.def;
    const z = C.z + d.radius + 3, W = this.world;
    this.arena = { locked: true, cleared: false, enemies: [] };
    if (W) { W.atHeart(); this.arenaWalls = W.bossWalls(); }
    else {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.2, 0.15), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    mesh.position.set(0, 4, z); this.scene.add(mesh);
    this.arenaWalls = [{ mesh, box: this.level.col.add(-7, 0, z - 0.3, 7, 9, z + 0.3, { cam: false, walk: false }) }];
    }
    this.audio.setMusic('boss', { root: 50 });
    const bp = b.pos;
    this.playCutscene([
      { cam: [[bp.x + 6, 1.2, bp.z + 9], [bp.x, 3, bp.z]], to: [[bp.x + 3, 2, bp.z + 7], [bp.x, 3.6, bp.z]], dur: 3.6, sub: [[0.2, 'KOLOS uyanıyor.'], [1.6, 'GERİ DÖN, BAKIM ÜNİTESİ. VERİMSİZSİN.', 'MERKEZ']], event: 'roar', eventAt: 1.2 },
    ], () => this.resumePlay());
  }
  resumePlay() {
    this.state = 'play'; this.cutscene = null; this.camera.cine = null;
    this.ui.cine(false); this.ui.setHUD(true); this.input.requestLock();
    document.getElementById('touch').classList.add('play');
    this.camera.snap(this.player.pos, this.camera.yaw);
  }
  // KOLOS crosses 66% / 33%: brief beat with MERKEZ's voice, then helper flowers sprout at the arena edge
  onBossPhase(ph) {
    const b = this.boss, C = b.center, bp = b.pos;
    this.combat.clear(); this.bombs.clear();
    const lines = ph === 2
      ? [[0.2, 'HASAR TESPİT EDİLDİ. KÖK AĞI DEVREDE.', 'MERKEZ'], [2.2, 'Kökleri silah gibi kullanıyor. Yerdeki yeşil halkalardan uzak durmalıyım.', 'PAS-7']]
      : [[0.2, 'NEDEN DİRENİYORSUN? SEN BİR ARAÇSIN.', 'MERKEZ'], [2.2, 'Ben bir bahçıvanım. Bahçıvanlar yabani otları temizler.', 'PAS-7']];
    const side = Math.sign(bp.x - C.x) || 1;
    this.playCutscene([{ cam: [[bp.x + side * 5, 1.4, bp.z + 7], [bp.x, 3.2, bp.z]], to: [[bp.x + side * 3.5, 2.2, bp.z + 5.5], [bp.x, 3.6, bp.z]], dur: 4.4, sub: lines, event: 'bossPhase', eventAt: 0.3 }], () => this.resumePlay());
    const types = ph === 2 ? ['sifa', 'volt'] : ['sifa', 'kalkan', 'ruzgar'];
    types.forEach((t, i) => {
      const a = Math.PI * 0.5 + (i - (types.length - 1) / 2) * 0.9 + (ph === 3 ? Math.PI : 0);
      const f = new Flower(this, t, C.clone().add(new THREE.Vector3(Math.cos(a) * 14, 0, Math.sin(a) * 14)));
      f.extra = true; this.flowers.push(f);
    });
    this.after(4.6, () => this.ui.toast(ph === 2 ? 'Meydanın kenarında yeni çiçekler açtı' : 'Son çiçekler açtı — KOLOS zayıflıyor!', 2.6));
  }
  onBossDefeated(b) {
    this.addScore(b.T.points, 'KOLOS', b.chestPos(), '#c6ff8a'); this.kills++;
    this.ui.toast('KOLOS DÜŞTÜ', 3); this.audio.play('bossRoar'); this.hitStop(0.3); this.camera.addShake(1);
    for (const e of this.enemies) if (!e.dead) e.damage(999);
    this.audio.setMusic('none');
    this.after(4.2, () => { if (this.def.boss) { this.unlockArena(false); this.levelComplete(); } });
  }
  updateWeather(dt) {
    const L = this.level;
    // lightning
    if ((this.world ? this.world.storm() : this.def.lightning) && this.weather?.kind !== 'clear') {
      this.lightT -= dt;
      if (this.lightT <= 0) { this.lightT = 6 + Math.random() * 9; this.flashK = 1; this._flash2 = 0.18; setTimeout(() => this.audio.play('thunder'), 300 + Math.random() * 900); }
      if (this._flash2 > 0) { this._flash2 -= dt; if (this._flash2 <= 0) this.flashK = 0.8; }
    }
    this.flashK = Math.max(0, this.flashK - dt * 6);
    const In = this.world?.indoor || 0, dim = this.world?.dim ?? 1; // under a roof: less sky, no moon
    L.hemi.intensity = L.theme.hemiInt * (this.weatherHemi || 1) * (1 - In * (1 - dim)) + this.flashK * 3.5;
    L.moon.intensity = L.theme.moonInt * (1 - In * 0.85) + this.flashK * 3;
    // tree revival tween
    if (this.treeTween && L.tree) {
      const tw = this.treeTween; tw.t += dt; const k = Math.min(1, tw.t / tw.dur);
      L.tree.setLife(k);
      if (L.treeEmitter) { L.treeEmitter.color.set('#7dff3a').lerp(new THREE.Color('#ffd27a'), k); L.treeEmitter.intensity = 30 + k * 50; }
      if (Math.random() < 0.6) { const tp = L.tree.tips[Math.floor(Math.random() * L.tree.tips.length)].clone().add(L.tree.pos); this.glow.spawn(tp.x, tp.y, tp.z, (Math.random() - 0.5), -0.3 - Math.random() * 0.5, (Math.random() - 0.5), new THREE.Color(1.6, 1.1, 0.5), 3, 0.25, 0.2, -0.2); }
    }
    // clearing weather
    if (this.weather?.kind === 'clear') {
      const w = this.weather; w.t += dt; const k = Math.min(1, w.t / 6);
      this.rain.uniforms.uIntensity.value = (1 - k) * (this.def.rain ?? 1);
      this.scene.fog.color.copy(w.fog0).lerp(new THREE.Color('#a08a96'), k);
      this.scene.fog.density = w.den0 * (1 - k * 0.55);
      this.scene.background.copy(w.bg0).lerp(new THREE.Color('#8a86b0'), k);
      this.weatherHemi = 1 + k * 0.3;
      L.hemi.color.copy(new THREE.Color(L.theme.hemiSky)).lerp(new THREE.Color('#ffc8a0'), k);
    }
  }
  cineEventHandler(ev) {
    for (const m of this.world?.missions || []) if (m.events?.[ev]) { m.events[ev](); return; }
    const L = this.level, C = L.tree ? L.tree.pos : this.player.pos;
    if (ev === 'roar') { this.boss?.activate(); }
    if (ev === 'bossPhase') { this.audio.play('bossRoar'); this.camera.addShake(0.6); const b = this.boss; if (b) this.glow.burst(b.chestPos(), new this._THREE.Color(0.5, 1.6, 0.3), 60, 6, 1, 0.3, -1); }
    if (ev === 'plant') {
      const n = this.world?.total || 4;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.4;
        const f = new Flower(this, 'kok', C.clone().add(new THREE.Vector3(Math.sin(a) * 3.2, 0, Math.cos(a) * 3.2)));
        this.decor.push(f); this.glow.burst(f.pos.clone().setY(0.5), new THREE.Color(1.6, 1.3, 0.6), 40, 3, 1, 0.15, -1);
      }
      this.audio.play('pickup', null, 'kok');
    }
    if (ev === 'bloom') { this.treeTween = { t: 0, dur: 6 }; this.audio.play('grow'); this.audio.setMusic('menu', { root: 62, prog: [[0, 4, 7, 11], [5, 9, 12, 16], [-3, 0, 4, 7], [7, 11, 14, 17]] }); }
    if (ev === 'clear') { this.weather = { kind: 'clear', t: 0, fog0: this.scene.fog.color.clone(), den0: this.scene.fog.density, bg0: this.scene.background.clone() }; this.audio.setRain(0); }
    if (ev === 'sit') { const p = this.player; p.dead = false; p.kneel = true; p.frozen = true; p.setPosition(new THREE.Vector3(C.x + 0.6, 0, C.z + 7.6), 0.5); }
  }
  updateObjective() {
    let t;
    const a = this.arena;
    if (this.boss && this.boss.active && !this.boss.dead && this.bossNear !== false) t = `KOLOS’u durdur — şok dalgalarının üstünden <b>zıpla</b>, sersemlediğinde <b>çekirdeğine</b> vur`;
    else if (a && a.locked) t = `Virüslü robotları temizle — <b>${a.enemies.filter((e) => !e.dead).length}</b> kaldı`;
    else if (this.world) t = this.world.objective();
    else if (this.def.objective) t = this.def.objective(this);
    else if (this.boss && this.boss.active && !this.boss.dead) t = `KOLOS’u durdur — şok dalgalarının üstünden <b>zıpla</b>, sersemlediğinde <b>çekirdeğine</b> vur`;
    else if (this.def.boss) t = 'Meydana ilerle: <b>Kalp Ağacı</b>';
    else t = 'Çiçekleri topla ve yolun sonundaki <b>Kök Çiçeği</b>ne ulaş';
    if (t !== this._obj) { this._obj = t; this.ui.objective(t); }
  }
}
