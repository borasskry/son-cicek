// Speedrun timer: level time (the game's own levelTime, counted only while playing) + run total
// across consecutive levels, on-screen timer (Ayarlar → Hız koşusu zamanlayıcısı), best times per
// difficulty in localStorage (guarded: blocked/corrupt storage just means no records).
import './modes.css';

const KEY = 'soncicek.times.v1';
export const fmtTime = (t) => {
  t = Math.max(0, t || 0);
  const m = Math.floor(t / 60), s = Math.floor(t % 60), c = Math.floor((t * 100) % 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
};

export class SpeedRun {
  constructor(g) {
    this.g = g;
    this.data = { best: {}, total: {} };
    try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); if (d && typeof d === 'object') this.data = { best: d.best || {}, total: d.total || {} }; } catch (e) { /* no records */ }
    this.carried = 0;      // time of the levels already finished in this run
    this.fromStart = false; // run began at level 1: a full-game total counts
    this.mode = null;       // 'next' | 'keep' set by nextLevel / retryLevel right before startLevel
    this._t = 0; this._added = 0;
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* storage blocked */ } }
  key(id) { return `${this.g.levelDiff || 'normal'}:${id}`; }
  best(id) { return this.data.best[this.key(id)] || 0; }
  get total() { return this.carried + (this.g.levelTime || 0); }

  // startLevel hook. resume = checkpoint save (carries its own run snapshot)
  levelStart(idx, resume) {
    const m = this.mode; this.mode = null;
    if (resume) { this._added = 0; this.carried = resume.sr?.c || 0; this.fromStart = !!resume.sr?.s; return; }
    // retry from the results screen: the replayed level's time must not count twice
    if (m === 'keep') this.carried = Math.max(0, this.carried - this._added);
    this._added = 0;
    if (m === 'next' || m === 'keep') return;
    this.carried = 0; this.fromStart = idx === 0;
  }
  snap() { return { c: Math.round(this.carried * 100) / 100, s: this.fromStart }; }

  // showResults hook → note for the Süre row + extra rows for the results table
  levelDone(def, t, last) {
    const k = this.key(def.id), prev = this.data.best[k] || 0, rec = !prev || t < prev;
    if (rec) this.data.best[k] = t;
    const note = rec && prev ? '★ yeni en iyi süre' : `en iyi ${fmtTime(rec ? t : prev)}`, rows = [];
    this.carried += t; this._added = t;
    if (last && this.fromStart) {
      const dk = this.g.levelDiff || 'normal', pt = this.data.total[dk] || 0, trec = !pt || this.carried < pt;
      if (trec) this.data.total[dk] = this.carried;
      rows.push(['Toplam süre (tüm oyun)', fmtTime(this.carried) + (trec && pt ? ' · ★ yeni en iyi' : ` · en iyi ${fmtTime(trec ? this.carried : pt)}`)]);
    }
    this.save();
    return { rec, prev, note, rows };
  }

  // per frame: the on-screen timer, refreshed ~12 times a second
  tick(dt) {
    const g = this.g, on = !!g.settings.timer && (g.state === 'play' || g.state === 'dead' || g.state === 'paused');
    if (!this.el) {
      const hud = document.getElementById('hud'); if (!hud) return;
      this.el = document.createElement('div'); this.el.className = 'sr-timer';
      this.el.innerHTML = '<b></b><span></span>'; hud.appendChild(this.el);
    }
    if (this.el.classList.contains('on') !== on) this.el.classList.toggle('on', on);
    if (!on || (this._t -= dt) > 0) return;
    this._t = 0.08;
    const best = g.def ? this.best(g.def.id) : 0;
    this.el.firstChild.textContent = fmtTime(g.levelTime);
    this.el.lastChild.textContent = `toplam ${fmtTime(this.total)}` + (best ? ` · en iyi ${fmtTime(best)}` : '');
    this.el.classList.toggle('behind', !!best && g.levelTime > best);
  }
}
