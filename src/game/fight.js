// Fight rules on the player's side: what makes one button not enough.
//   style      varied moves raise a rank (and the score), repeating one lowers its worth
//   openings   a robot whose balance breaks can be finished; parries and last-moment dodges make openings
//   lessons    the first time a question comes up, time nearly stops and the answer is shown
import { trialMode } from '../modes/trials.js';
import * as THREE from 'three';
import './fight.css';

export const RANKS = [[95, 'ÇİÇEK', '#ffd24a'], [75, 'PARLAK', '#ff9ad8'], [52, 'KESKİN', '#9ad8ff'], [30, 'ISLAK', '#7dffb0'], [12, 'PASLI', '#d8a070']];
const WORTH = { jab: 3, hook: 5, heavy: 13, uppercut: 14, spin: 12, slam: 14, dash: 10, orb: 6, parry: 18, dodge: 16, finisher: 20, wall: 14, thrown: 18, barrel: 14, water: 14, bomb: 12, reflect: 14, blade: 8, throw: 12 };
const T = () => document.body.classList.contains('touch-ui');
const key = (touch, kb) => (T() ? `<b>${touch}</b>` : `<b>${kb}</b>`);
// key: [text, touch button to light up, seconds of slow time]
const LESSONS = {
  gold: [() => `SARI parıltı: tam şimdi ${key('SAVUN', 'C')}`, 'guard', 2.4],
  red: [() => `KIRMIZI parıltı savunulmaz: ${key('ATIL', 'Shift')} ya da zıpla`, 'dash', 2.2],
  finish: [() => `Dengesi kırıldı! Yaklaş ve ${key('BİTİR', 'J')}`, 'attack', 1.6],
  mash: [() => `Yumruğunu ezberlediler: ${key('VUR', 'J')} <b>basılı tut</b>, ağır vur`, 'attack', 0],
  siper: [() => 'Siper önden kapalı: <b>ağır vur</b> ya da arkasına geç', null, 0],
  bickin: [() => `Bıçkın yumruğu çevirir: her vuruşunu ${key('SAVUN', 'C')} ile karşıla`, 'guard', 0],
  onarici: [() => 'Onarıcı diğerlerini iyileştiriyor: <b>önce onu</b> al', null, 0],
  vizilti: [() => `Vızıltı yukarıda: ${key('ATIŞ', 'K')} ya da zıplayıp vur`, 'shoot', 0],
  ofkeli: [() => 'ÖFKELİ robot yarı canda hızlanır: önce <b>dengesini kır</b>', null, 0],
  elektrikli: [() => 'ELEKTRİKLİ: üst üste yumruk atma, <b>ağır vur</b> ya da ateş et', null, 0],
  zirhli: [() => 'ZIRHLI: dengesini <b>iki kez</b> kırman gerek', null, 0],
  patlayan: [() => 'KARARSIZ düşünce patlar: <b>uzaklaş</b> ya da diğerlerine fırlat', null, 0],
  varil: [() => `Varile vur, robotların üstüne uçsun. ${key('ATIŞ', 'K')} ile uzaktan da patlar`, 'attack', 0],
  su: [() => `Robot suya basınca ${key('ATIŞ', 'K')}: elektrik hepsini çarpar`, 'shoot', 0],
  saatli: [() => 'Saatli patlar: uzaktan vur ya da <b>diğerlerine yumrukla</b>', 'attack', 0],
};

export class Fight {
  constructor(game) {
    this.g = game; this.style = 0; this.recent = []; this.rank = null; this.slowT = 0; this.slowK = 1; this.noSlow = false; this.lessonT = 0;
    const s = game.save; if (!Array.isArray(s.fightSeen)) s.fightSeen = []; this.seen = new Set(s.fightSeen);
    const c = document.querySelector('.combo'); if (c) { this.el = document.createElement('div'); this.el.className = 'style-rank'; c.after(this.el); }
    this.btn = document.querySelector('#touch [data-action=attack]'); this.btnText = this.btn?.querySelector('i');
  }
  reset() { this.g.weapons?.clear(); this.g.barrels?.reset(); this.g.puddles?.reset(); this.style = 0; this.recent = []; this.slowT = 0; this.readT = 0; this.endLesson(); }
  // ---------------------------------------------------------------- time
  slow(sec, k = 0.3) { if (this.noSlow) return; this.slowT = Math.max(this.slowT, sec); this.slowK = k; }
  scale(dt) { if (this.slowT <= 0) return dt; this.slowT -= dt; return dt * this.slowK; }
  // ---------------------------------------------------------------- style
  move(kind) {
    const w = WORTH[kind]; if (!w) return;
    if (this.g.arenaMode?.trial) trialMode.onMove(this.g.arenaMode, kind);
    const same = this.recent.filter((k) => k === kind).length;
    this.style = Math.min(110, this.style + w / (1 + same * 1.2)); this.recent.push(kind); if (this.recent.length > 6) this.recent.shift(); this.idle = 0;
  }
  hurt() { this.style *= 0.45; }
  get mult() { return 1 + (this.rank ? (RANKS.length - RANKS.indexOf(this.rank)) * 0.1 : 0); }
  // ---------------------------------------------------------------- lessons
  teach(k, e) {
    const L = LESSONS[k]; if (!L || this.seen.has(k) || this.lessonT > 0 || this.g.state !== 'play') return false;
    if (e && Math.hypot(e.pos.x - this.g.player.pos.x, e.pos.z - this.g.player.pos.z) > 14) return false;
    this.seen.add(k); this.g.save.fightSeen = [...this.seen]; this.g.writeSave();
    const [text, btn, slow] = L; this.g.ui.toast(text(), slow ? 3.4 : 4.2); this.lessonT = slow ? slow : 2.5; this.lessonBtn = btn && document.querySelector(`#touch [data-action=${btn}]`); this.lessonKey = slow ? btn : null;
    this.lessonBtn?.classList.add('teach'); if (slow) this.slow(slow, 0.1);
    return true;
  }
  // a press that answers the slow-motion lesson always works
  taught() { const ok = this.lessonT > 0 && this.lessonKey === 'guard'; if (ok) { this.slowT = 0; this.endLesson(); } return ok; }
  endLesson() { this.lessonBtn?.classList.remove('teach'); this.lessonBtn = null; this.lessonKey = null; this.lessonT = 0; }
  onCue(e, color) { this.teach(color, e); }
  onBroken(e) {
    const g = this.g; g.addScore(50, 'Denge kırıldı', e.chestPos(), '#ffe08a');
    if (Math.hypot(e.pos.x - g.player.pos.x, e.pos.z - g.player.pos.z) < 7) this.teach('finish', e);
  }
  // ---------------------------------------------------------------- openings
  // the staggered robot a tap of VUR would finish
  finishable(pl, r = 2.7) {
    let best = null, bd = r;
    for (const e of this.g.combat.targets()) {
      if (e.state !== (e === this.g.boss ? 'stunned' : 'broken') || (e === this.g.boss && !e.open) || Math.abs(e.pos.y - pl.pos.y) > 1.6) continue;
      const d = Math.hypot(e.pos.x - pl.pos.x, e.pos.z - pl.pos.z) - (e.radius || 0.5); if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  // dashing away as a blow or a bolt is about to land
  closeCall(pl) {
    const g = this.g;
    for (const e of g.enemies) {
      if (e.dead || !e.atk || Math.hypot(e.pos.x - pl.pos.x, e.pos.z - pl.pos.z) > (e.atk.kind === 'charge' || e.atk.kind === 'lunge' || e.atk.kind === 'dive' ? 4.6 : 3.4)) continue;
      const left = e.atk.wind + e.atk.hit - e.t;
      if ((e.state === 'windup' && left < 0.26) || (e.state === 'strike' && !e.didHit && e.t < e.atk.dur)) return e;
    }
    for (const p of g.combat.projectiles) if (p.owner === 'enemy') { const dx = pl.pos.x - p.pos.x, dz = pl.pos.z - p.pos.z, d = Math.hypot(dx, dz); if (d < 2.4 && (dx * p.vel.x + dz * p.vel.z) > 0) return p; }
    const b = g.boss; if (b?.striking?.() && Math.hypot(b.pos.x - pl.pos.x, b.pos.z - pl.pos.z) < 7.5) return b;
    return null;
  }
  // ---------------------------------------------------------------- per frame (real time)
  update(dt) {
    const g = this.g, P = g.player;
    if (this.lessonT > 0) { this.lessonT -= dt; if (this.lessonKey && this.lessonKey !== 'guard' && g.input.pressed(this.lessonKey)) { this.slowT = 0; this.endLesson(); } else if (this.lessonT <= 0) this.endLesson(); }
    if (g.boss?.active) (this.bossBar ||= document.querySelector('.bossbar'))?.style.setProperty('--poise', Math.max(0, g.boss.open ? 0 : g.boss.poise / g.boss.poiseMax).toFixed(2));
    this.idle = (this.idle || 0) + dt; this.style = Math.max(0, this.style - dt * (this.idle > 2.5 ? 14 : 3.5));
    const r = RANKS.find(([v]) => this.style >= v) || null;
    if (r !== this.rank) { const up = r && (!this.rank || r[0] > this.rank[0]); this.rank = r; if (this.el) { this.el.textContent = r ? r[1] : ''; this.el.style.color = r ? r[2] : ''; this.el.classList.toggle('on', !!r); if (up) { this.el.classList.remove('up'); void this.el.offsetWidth; this.el.classList.add('up'); g.audio.play('combo', null, 4 + RANKS.length - RANKS.indexOf(r)); } } }
    const fin = g.state === 'play' && !P.dead && !P.fin && this.finishable(P) ? 1 : 0;
    if (fin !== this._fin && this.btn) { this._fin = fin; this.btn.classList.toggle('finish', !!fin); if (this.btnText) this.btnText.textContent = fin ? 'BİTİR' : 'VUR'; }
    if (g.state === 'play') for (const e of g.enemies) if (!e.dead && (e.type === 'vizilti' || e.type === 'saatli') && e.state === 'chase' && !this.seen.has(e.type)) this.teach(e.type, e);
  }
  parryFx(pl, at, strong) {
    const g = this.g, c = pl.pos.clone().setY(pl.pos.y + 0.85).addScaledVector(pl.forward(), 0.5); void at;
    g.sparks.burst(c, new THREE.Vector3(0, 1, 0), new THREE.Color(2.4, 1.8, 0.7), strong ? 30 : 16, 9); g.glow.burst(c, new THREE.Color(1.8, 1.4, 0.5), 16, 3.5, 0.3, 0.25, 0); g.combat.flash(c, new THREE.Color(1.9, 1.5, 0.7), strong ? 2.2 : 1.4);
    g.audio.play('parry'); g.camera.addShake(0.2); g.input.rumble?.(0.6, 60); g.hitStop(strong ? 0.1 : 0.05); if (strong) this.slow(0.35, 0.35);
  }
}
