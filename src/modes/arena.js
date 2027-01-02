// Arena / Hayatta Kalma: endless waves of every robot type (Siper included) in the Final's plaza, with
// the boss, story and collectibles stripped out. Between waves three flowers bloom in front of PAS-7:
// walking into one picks it and the other two wither. One life; score + best (score, wave) per
// difficulty in localStorage (guarded).
import { promote, TRAIT_IDS } from '../game/elites.js';
import { trialMode } from './trials.js';
import * as THREE from 'three';
import { LEVELS } from '../game/levels.js';
import { Flower } from '../entities/flower.js';
import './modes.css';

const KEY = 'soncicek.arena.v1';
const BASE = LEVELS.find((L) => L.boss) || LEVELS[LEVELS.length - 1];
export const ARENA_DEF = {
  ...BASE, id: 'arena', name: 'Arena', title: 'Hayatta Kalma', place: 'Merkez Meydanı',
  boss: false, flowers: [], enemies: [], notes: [], holos: [], checkpoints: [], secret: null, wreck: null, arena: null,
  cineTriggers: [], intro: null, outro: null, rain: 1.2,
  objective: (g) => g.arenaMode.objective(),
};
const CHOICES = ['sifa', 'volt', 'kalkan', 'ruzgar', 'yildiz', 'ates', 'buz'];
const CHOICE_NAME = { sifa: 'Şifa', volt: 'Volt', kalkan: 'Kalkan', ruzgar: 'Rüzgâr', yildiz: 'Yıldız', ates: 'Ateş', buz: 'Buz' };

// wave n (1-based): how many robots and which types may appear
export function waveplan(n) {
  const pool = ['cakal'];
  if (n >= 2) pool.push('gozcu');
  if (n >= 3) pool.push('hantal');
  if (n >= 3) pool.push('saatli');
  if (n >= 4) pool.push('siper');
  if (n >= 5) pool.push('vizilti');
  if (n >= 6) pool.push('onarici');
  const count = Math.min(14, 2 + Math.round(n * 1.6));
  const types = n >= 7 || n === 5 ? ['bickin'] : []; // a duellist leads the later waves
  // every type in the pool shows up at least once, the rest is random (Çakal weighted)
  for (const t of pool) if (types.length < count) types.push(t);
  while (types.length < count) types.push(Math.random() < 0.35 ? 'cakal' : pool[Math.floor(Math.random() * pool.length)]);
  return { count, types, hpMul: 1 + 0.07 * (n - 1) };
}

export class ArenaMode {
  constructor(g) {
    this.g = g; this.active = false; this.def = ARENA_DEF;
    this.data = {};
    try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); if (d && typeof d === 'object') this.data = d; } catch (e) { /* no records */ }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* storage blocked */ } }
  best(diff = this.g.save.difficulty || 'normal') { const b = this.data[diff]; return b && typeof b === 'object' ? b : { score: 0, wave: 0 }; }
  get center() { const d = this.def; return new THREE.Vector3(d.center.x, 0, d.center.z); }

  start(trial = null) {
    const g = this.g; this.trial = trial; this.run = null; this.def = trial ? { ...ARENA_DEF, title: trial.n } : ARENA_DEF;
    g.ui.setRoot(null);
    this.active = true; this.over = false;
    g._runDiff = null;
    g.loadLevel(g.levels.length - 1); // loadLevel takes ARENA_DEF while active
    this.wave = 0; this.phase = 'rest'; this.restT = 3.5; this.choices = []; this.picked = null; this.waveEnemies = [];
    this.alertT = 0; this.diffKey = g.levelDiff || 'normal';
    const C = this.center, P = g.player;
    P.setPosition(C.clone().add(new THREE.Vector3(0, 0, 11)), Math.PI);
    g.cp = { pos: P.pos.clone(), yaw: Math.PI }; g.barrels.clear(); g.puddles.clear(); if (!this.trial) { g.barrels.ring(C, 6, 9.5); for (const x of [-5, 5]) g.puddles.add(C.clone().setX(C.x + x)); }
    g.audio.setMusic('explore', this.def.music || {});
    g.beginPlay();
    if (trial) trialMode.begin(this, trial); else g.ui.toast('ARENA: dalgalar arasında bir çiçek seç. Tek can!', 3.5);
    this.hud(true);
  }
  stop() {
    if (!this.active) return;
    this.active = false; this.hud(false);
  }

  spawnOne(type, elite) {
    const g = this.g, pos = this.spawnPoint(), e = g.spawnEnemy(type, pos, { yaw: Math.atan2(g.player.pos.x - pos.x, g.player.pos.z - pos.z), elite, alert: true });
    g.glow.burst(pos.clone().setY(1), new THREE.Color(0.4, 1.4, 0.25), 24, 3, 0.7, 0.1, -1); return e;
  }
  // ground point on a ring around the plaza center, away from the player
  spawnPoint() {
    const g = this.g, C = this.center, P = g.player.pos, col = g.level.col;
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 7;
      const x = C.x + Math.sin(a) * r, z = C.z + Math.cos(a) * r;
      if (Math.hypot(x - P.x, z - P.z) < 8) continue;
      const gy = col.groundAt(x, z, 3, 0.5);
      if (!(gy > -0.5 && gy < 0.5)) continue; // no floor (groundAt gives -Infinity) or on a prop
      const p = new THREE.Vector3(x, gy, z);
      if (col.resolve(p.clone(), 0.7, 1.6)) continue; // overlaps a wall / prop / the tree
      return p;
    }
    return C.clone().add(new THREE.Vector3(0, 0, -12));
  }
  spawnWave() {
    const g = this.g;
    this.wave++; this.phase = 'fight';
    const plan = waveplan(this.wave); g.barrels.reset();
    this.waveEnemies = []; this.spawned = 0;
    plan.types.forEach((type, i) => {
      g.after(i * 0.45, () => {
        if (!this.active || this.over) return;
        const pos = this.spawnPoint();
        const e = g.spawnEnemy(type, pos, { yaw: Math.atan2(g.player.pos.x - pos.x, g.player.pos.z - pos.z) });
        e.maxHp = Math.round(e.maxHp * plan.hpMul); e.hp = e.maxHp;
        e.lastSeen.copy(g.player.pos); e.setState('alert');
        if (this.wave >= 3 && (i === 1 || (this.wave >= 6 && i === 4) || (this.wave >= 9 && i % 3 === 0))) promote(e, TRAIT_IDS[(this.wave + i) % TRAIT_IDS.length]);
        this.waveEnemies.push(e); this.spawned++;
        g.glow.burst(pos.clone().setY(1), new THREE.Color(0.4, 1.4, 0.25), 24, 3, 0.7, 0.1, -1);
      });
    });
    this.pending = plan.count;
    g.audio.play('gate'); g.audio.setIntensity(1);
    g.ui.toast(`DALGA ${this.wave} — ${plan.count} robot`, 2.2);
  }
  offerFlowers() {
    const g = this.g, P = g.player, C = this.center;
    const pool = [...CHOICES]; const pick = [];
    if (P.hp < P.maxHp * 0.5) { pick.push('sifa'); pool.splice(pool.indexOf('sifa'), 1); } // low hp: healing always on offer
    while (pick.length < 3) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    // a row of three, 3 m in front of the player toward the plaza center
    const dir = C.clone().sub(P.pos).setY(0); if (dir.lengthSq() < 4) dir.set(0, 0, -1); dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    this.choices = pick.map((type, i) => {
      const p = P.pos.clone().addScaledVector(dir, 3).addScaledVector(side, (i - 1) * 2.4);
      const gy = g.level.col.groundAt(p.x, p.z, P.pos.y + 2, 0.3); p.y = Number.isFinite(gy) ? gy : P.pos.y;
      const f = new Flower(g, type, p, { scale: 1.1 }); f.extra = true; f.arenaChoice = true;
      g.flowers.push(f); return f;
    });
    this.phase = 'choose'; this.restT = 14;
    g.ui.toast(`Bir çiçek seç: <b>${pick.map((t) => CHOICE_NAME[t]).join(' · ')}</b>`, 4);
  }
  clearChoices(except) {
    const g = this.g;
    for (const f of this.choices) if (f !== except && f.alive) { f.dispose(); f.alive = false; }
    g.flowers = g.flowers.filter((f) => f.alive);
    this.choices = [];
  }

  update(dt) {
    const g = this.g;
    if (!this.active) return;
    if (g.state === 'dead' && !this.over) { this.over = true; g.deadTimer = 1e9; g.after(2.2, () => this.finish()); }
    if (this.over || g.state !== 'play') return;
    if (this.trial) { trialMode.update(this, dt); this.hudUpdate(); return; }
    if (this.phase === 'fight') {
      this.waveEnemies = this.waveEnemies.filter((e) => !e.dead);
      // spawns are staggered: the wave is over once all of them came and went
      if (this.spawned >= this.pending && !this.waveEnemies.length) {
        const bonus = 250 * this.wave;
        g.addScore(bonus, `Dalga ${this.wave} temizlendi`, g.player.pos.clone().setY(g.player.pos.y + 2), '#9fe7ff');
        g.audio.play('checkpoint'); g.audio.setIntensity(0);
        g.player.hp = Math.min(g.player.maxHp, g.player.hp + 10);
        this.offerFlowers();
      }
      // a plaza is wide: robots that lost PAS-7 are pointed back at it
      if ((this.alertT -= dt) <= 0) {
        this.alertT = 1;
        for (const e of this.waveEnemies) if (e.state === 'patrol' || e.state === 'search') { e.lastSeen.copy(g.player.pos); e.setState('alert'); }
      }
    } else if (this.phase === 'choose') {
      const got = this.choices.find((f) => !f.alive);
      this.restT -= dt;
      if (got || this.restT <= 0) { this.clearChoices(got); this.phase = 'rest'; this.restT = 3; }
    } else if (this.phase === 'rest') {
      if ((this.restT -= dt) <= 0) this.spawnWave();
    }
    this.hudUpdate();
  }
  objective() {
    if (this.trial) return this.trial.h;
    if (this.phase === 'choose') return 'Bir çiçeğin üstüne yürü ve <b>seç</b> — diğerleri solar';
    if (this.phase === 'rest') return `Hazırlan — <b>dalga ${this.wave + 1}</b> geliyor`;
    return `Dalga ${this.wave}: <b>robotları etkisiz bırak</b>`;
  }

  finish() {
    const g = this.g; if (this.trial) { if (this.run) trialMode.finish(this); return; }
    if (!this.active) return;
    g.ui.show('dead', false);
    g.state = 'results'; g.input.releaseLock(); g.ui.setHUD(false);
    const waves = Math.max(0, this.wave - (this.phase === 'fight' ? 1 : 0)); // waves fully cleared
    const D = g.diff, total = Math.round(g.score * D.score);
    const prev = this.best(this.diffKey), rec = total > prev.score;
    if (rec || waves > prev.wave) { this.data[this.diffKey] = { score: Math.max(total, prev.score), wave: Math.max(waves, prev.wave) }; this.save(); }
    const mm = Math.floor(g.levelTime / 60), ss = Math.floor(g.levelTime % 60);
    g.ui.showResults({
      kicker: 'ARENA — HAYATTA KALMA', title: `Dalga ${this.wave}`,
      rows: [['Temizlenen dalga', `${waves}` + (waves > prev.wave && prev.wave ? ' (★ yeni en iyi)' : '')], ['Etkisiz robotlar', g.kills], ['En uzun kombo', g.maxCombo],
        ['Süre', `${mm}:${String(ss).padStart(2, '0')}`], ['Zorluk', D.label + (D.score !== 1 ? ` (puan ×${String(D.score).replace('.', ',')})` : '')]],
      total, best: rec ? '★ Yeni arena rekoru!' : `En iyi: ${prev.score.toLocaleString('tr-TR')} · dalga ${prev.wave}`,
    });
    g.audio.setMusic('menu', { root: this.def.music?.root ?? 50 }); g.audio.setIntensity(0);
    this.hud(false); this.refreshMenu();
  }

  // main menu button: best run on the selected difficulty
  refreshMenu() {
    const b = document.querySelector('#menu [data-act=arena]'); if (!b) return;
    const best = this.best();
    b.innerHTML = 'Arena' + (best.score ? `<small class="arena-sub">en iyi ${best.score.toLocaleString('tr-TR')} · dalga ${best.wave}</small>` : '<small class="arena-sub">hayatta kalma ve denemeler</small>');
  }
  // pause menu "Kontrol noktasından" / "Bölümü yeniden başlat" and the results "Tekrar" restart the arena
  restart() { this.start(this.trial); }

  hud(on) {
    if (!this.el) {
      const hud = document.getElementById('hud'); if (!hud) return;
      this.el = document.createElement('div'); this.el.className = 'arena-hud'; this.el.innerHTML = '<label></label><div class="bar"><i></i></div>'; hud.appendChild(this.el);
    }
    this.el.classList.toggle('on', on);
    this.el.parentNode?.classList.toggle('arena-on', on); // no level flowers to count in the arena
  }
  hudUpdate() {
    if (!this.el) return;
    if (this.trial) { const q = trialMode.text(this); if (this._txt !== q) { this._txt = q; this.el.firstChild.textContent = q; } this.el.lastChild.firstChild.style.transform = `scaleX(${trialMode.bar(this).toFixed(3)})`; this.el.classList.toggle('rest', this.run.lead > 0); return; }
    const alive = this.waveEnemies.length + Math.max(0, (this.pending || 0) - (this.spawned || 0));
    const txt = this.phase === 'fight' ? `DALGA ${this.wave} · ${alive} robot` : this.phase === 'choose' ? `DALGA ${this.wave} TEMİZ · çiçek seç` : `DALGA ${this.wave + 1} · ${Math.ceil(Math.max(0, this.restT))}`;
    if (this._txt !== txt) { this._txt = txt; this.el.firstChild.textContent = txt; }
    // bar: robots left in the wave / time left to choose / countdown to the next wave
    const k = this.phase === 'fight' ? alive / Math.max(1, this.pending || 1) : this.phase === 'choose' ? Math.max(0, this.restT) / 14 : Math.max(0, this.restT) / 3.5;
    this.el.lastChild.firstChild.style.transform = `scaleX(${Math.min(1, k).toFixed(3)})`;
    this.el.classList.toggle('rest', this.phase !== 'fight');
  }
}
