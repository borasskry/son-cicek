// Dövüş Denemeleri: short fights in the arena with one rule each. A medal by time; the first bronze, silver and gold pay parts.
import { WEAPONS } from '../game/weapons.js';

const KEY = 'soncicek.trials.v1', PAY = [15, 20, 30], MEDAL = ['🥉', '🥈', '🥇'], MN = ['Bronz', 'Gümüş', 'Altın'];
const R = (list, n) => Array.from({ length: n }, (_, i) => list[i % list.length]);
// foes: in order of arrival, at most `at` at once; an entry 'tür:seçkin' carries a trait. goal: 'kills' or a count of fight moves.
// times: gold and silver limit in seconds; limit: out of time
export const TRIALS = [
  { id: 'ayna', h: 'Savuştur ve <b>bitir</b>', n: 'Ayna', d: 'Yumruğun işlemez. Yalnız savuşturarak dengelerini kır ve bitir.', foes: ['cakal', 'bickin', 'cakal', 'bickin'], at: 2, times: [80, 120], limit: 180, no: (k, g, i) => (i.orb && k !== 'reflect') || !['finisher', 'reflect', 'wall', 'thrown', 'zap', 'boom', undefined].includes(k) },
  { id: 'bovling', h: 'Robotları <b>savur</b>', n: 'Bovling', d: 'Robotları birbirine ve duvarlara savur. Sekiz isabet yeter.', foes: R(['cakal', 'saatli', 'gozcu', 'cakal', 'saatli'], 40), at: 5, goal: ['thrown', 'wall'], need: 8, unit: 'isabet', times: [30, 55], limit: 150 },
  { id: 'silahsor', h: 'Yerden <b>silah kap</b>', n: 'Cephanelik', d: 'Çıplak yumruk işlemez, yerden silah kap. On robot indir.', foes: R(['cakal', 'hantal', 'gozcu', 'cakal', 'siper'], 10), at: 3, arms: true, times: [60, 95], limit: 210, no: (k, g) => (k === 'jab' || k === 'hook' || k === 'uppercut' || k === 'spin' || k === 'heavy') && !g.player.atk?.weapon },
  { id: 'cam', h: 'Hiç <b>darbe alma</b>', n: 'Cam Gövde', d: 'Tek darbede kırılırsın. Beş robotu dokunulmadan yen.', foes: ['cakal', 'gozcu', 'siper', 'cakal', 'bickin'], at: 2, glass: true, times: [40, 70], limit: 240 },
  { id: 'seckin', h: 'Dört seçkini <b>yen</b>', n: 'Seçkinler', d: 'Dört seçkin robot, dört ayrı soru.', foes: ['hantal:zirhli', 'siper:elektrikli', 'bickin:ofkeli', 'cakal:patlayan'], at: 2, times: [42, 75], limit: 240 },
  { id: 'kalabalik', h: 'Yirmi robotu <b>indir</b>', n: 'Kalabalık', d: 'Yirmi robot, iki dakika. Durma.', foes: R(['cakal', 'cakal', 'saatli', 'gozcu', 'cakal', 'vizilti', 'hantal', 'saatli', 'onarici', 'siper'], 20), at: 6, times: [75, 100], limit: 120 },
];

export class Trials {
  constructor(g) {
    this.g = g; this.data = {}; try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); if (d && typeof d === 'object') this.data = d; } catch (e) { /* no records */ }
    const el = document.createElement('div'); el.id = 'trials'; el.className = 'screen panel'; document.getElementById('pause').after(el); g.ui.el.trials = el; this.el = el;
    el.innerHTML = '<h2>Arena</h2><div class="tr-grid"></div><button class="ws-back">Geri</button>';
    el.querySelector('.ws-back').addEventListener('click', (e) => { e.stopPropagation(); g.audio.play('uiOk'); g.ui.back(); });
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* storage blocked */ } }
  best(id) { const b = this.data[id]; return b && Number.isFinite(b.t) ? b : null; }
  get medals() { return TRIALS.reduce((n, t) => n + (this.best(t.id) ? 1 : 0), 0); }
  open() {
    const g = this.g, grid = this.el.querySelector('.tr-grid'), b = g.arenaMode.best(); grid.innerHTML = '';
    const add = (cls, html, fn) => { const q = document.createElement('button'); q.className = 'ws-up ' + cls; q.innerHTML = html; q.addEventListener('click', (e) => { e.stopPropagation(); g.audio.play('uiOk'); fn(); }); grid.appendChild(q); return q; };
    add('tr-main', `<b>Hayatta Kalma</b><span>Dalga dalga robot, aralarda bir çiçek. Tek can.</span><em>${b.score ? `dalga ${b.wave}` : ''}</em>`, () => g.arenaMode.start()).dataset.trial = 'dalga';
    for (const t of TRIALS) { const r = this.best(t.id); add('', `<b>${t.n}</b><span>${t.d}</span><em>${r ? `${MEDAL[r.m]} ${r.t.toFixed(1)} sn` : `🥇 ${t.times[0]} sn`}</em>`, () => g.arenaMode.start(t)).dataset.trial = t.id; }
    g.ui.open('trials');
  }
  medalFor(t, sec) { return sec <= t.times[0] ? 2 : sec <= t.times[1] ? 1 : 0; }
  // returns what this run was worth
  win(t, sec) {
    const m = this.medalFor(t, sec), old = this.best(t.id), from = old ? old.m + 1 : 0; let pay = 0; for (let i = from; i <= m; i++) pay += PAY[i];
    const rec = !old || sec < old.t; this.data[t.id] = { t: rec ? +sec.toFixed(2) : old.t, m: Math.max(m, old ? old.m : 0) }; this.save();
    if (pay) { this.g.save.parts += pay; this.g.writeSave(); this.g.workshop.count(); } return { m, pay, rec, medal: MEDAL[m], name: MN[m], old };
  }
}

// one trial inside the arena: what differs from the endless waves
export const trialMode = {
  begin(A, t) {
    const g = A.g; A.run = { t, sec: 0, next: 0, live: [], got: 0, armsT: 0.5, lead: 2.6 }; A.phase = 'trial';
    if (t.glass) { g.player.hp = 1; }
  },
  need: (t) => t.need || t.foes.length,
  update(A, dt) {
    const g = A.g, r = A.run, t = r.t, P = g.player; if (r.done) return;
    if (r.lead > 0) { r.lead -= dt; if (r.lead <= 0) { g.audio.play('gate'); g.audio.setIntensity(1); } return; }
    r.sec += dt; if (t.glass && P.hp > 1) P.hp = 1;
    const fell = r.live.filter((e) => e.dead).length; r.live = r.live.filter((e) => !e.dead); if (!t.goal) r.got += fell;
    if ((r.gap = (r.gap || 0) - dt) <= 0 && r.live.length < t.at && r.next < t.foes.length) { const [type, elite] = t.foes[r.next++].split(':'); r.live.push(A.spawnOne(type, elite)); r.gap = 0.5; }
    if (t.arms && !g.weapons.id && !g.weapons.ground.length && (r.armsT -= dt) <= 0) { const ids = Object.keys(WEAPONS), a = P.yaw + 0.6; g.weapons.place(ids[(r.armsN = (r.armsN || 0) + 1) % ids.length], P.pos.clone().add({ x: Math.sin(a) * 2.4, y: 0, z: Math.cos(a) * 2.4 })); r.armsT = 1.2; }
    if ((A.alertT -= dt) <= 0) { A.alertT = 1; for (const e of r.live) if (e.state === 'patrol' || e.state === 'search') { e.lastSeen.copy(P.pos); e.setState('alert'); } }
    if (r.got >= this.need(t)) { r.done = true; r.won = true; g.slow(0.5, 0.3); g.audio.play('synergy'); g.after(1.3, () => this.finish(A)); } else if (r.sec >= t.limit) { r.done = true; g.ui.toast('Süre doldu', 1.5); g.after(1, () => this.finish(A)); }
  },
  onMove(A, kind) { const r = A.run; if (r && r.t.goal?.includes(kind) && !(r.lead > 0) && !r.done) { r.got++; A.g.audio.play('part'); } },
  finish(A) {
    const g = A.g, r = A.run, t = r.t; if (!A.active || r.shown) return; r.shown = true;
    g.ui.show('dead', false); g.state = 'results'; g.input.releaseLock(); g.ui.setHUD(false); A.hud(false);
    const w = r.won ? g.trials.win(t, r.sec) : null, b = g.trials.best(t.id), nx = w && w.m < 2 ? t.times[w.m === 1 ? 0 : 1] : t.times[b ? (b.m >= 1 ? 0 : 1) : 1];
    g.ui.showResults({
      kicker: 'DÖVÜŞ DENEMESİ', title: w ? `${w.medal} ${t.n}` : `${t.n}: olmadı`,
      rows: [['Süre', `${r.sec.toFixed(1)} sn`], [t.unit ? 'İsabet' : 'Robot', `${Math.min(r.got, this.need(t))} / ${this.need(t)}`], ['En uzun kombo', g.maxCombo], ...(w?.pay ? [['Kazanılan parça', `⚙ ${w.pay}`]] : [])],
      total: Math.round(g.score), best: w ? (w.m === 2 ? (w.rec ? '★ Yeni en iyi süre!' : `En iyi: ${b.t.toFixed(1)} sn`) : `${MN[w.m + 1]} madalya: ${nx} saniyenin altı`) : `Hedef: ${t.unit ? `${this.need(t)} ${t.unit}` : 'hepsini yen'}, ${t.limit} saniye içinde`,
    });
    g.audio.setMusic('menu', { root: A.def.music?.root ?? 50 }); g.audio.setIntensity(0); A.refreshMenu();
  },
  text(A) { const r = A.run, t = r.t; return r.lead > 0 ? `${t.n.toLocaleUpperCase('tr')} · ${Math.ceil(r.lead)}` : `${Math.min(r.got, this.need(t))}/${this.need(t)} · ${r.sec.toFixed(0)} sn`; },
  bar(A) { const r = A.run; return r.lead > 0 ? 1 : Math.max(0, 1 - r.sec / r.t.limit); },
};
