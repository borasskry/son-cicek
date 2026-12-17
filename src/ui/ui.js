// DOM overlay: menus, HUD, cinematic subtitles, notes, results.
import { ACHIEVEMENTS } from '../game/achievements.js';
import { getDiff } from '../game/difficulty.js';
const $ = (s, r = document) => r.querySelector(s);

export class UI {
  constructor(game) {
    this.g = game; this.stack = [];
    this.el = {
      loading: $('#loading'), menu: $('#menu'), chapters: $('#chapters'), archive: $('#archive'), achievements: $('#achievements'), settings: $('#settings'), controls: $('#controls'), credits: $('#credits'),
      hud: $('#hud'), pause: $('#pause'), note: $('#note'), levelEnd: $('#levelEnd'), dead: $('#dead'), cine: $('#cine'), card: $('#chapterCard'), fade: $('#fade'), damage: $('#damage'),
    };
    this.hud = {
      hp: $('.hp .bar i'), hpGhost: $('.hp .bar s'), en: $('.en .bar i'), powers: $('.powers'), score: $('.score b'), combo: $('.combo'), mult: $('.combo .mult'), cnt: $('.combo .cnt'), ctimer: $('.combo .ctimer i'),
      flowers: $('.flowers b'), ftot: $('.flowers .tot'), objective: $('.objective'), prompt: $('.prompt'), boss: $('.bossbar'), bossFill: $('.bossbar .bar i'), bossLabel: $('.bossbar label'),
      popups: $('.popups'), toast: $('.toast'), fps: $('.fps'), holo: $('.holo-sub'),
    };
    document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.g.audio.play('uiOk'); this.action(b.dataset.act, b); }));
    document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('mouseenter', () => this.g.audio.play('ui')));
    document.querySelectorAll('[data-set]').forEach((inp) => inp.addEventListener('input', () => this.applySetting(inp)));
    // touch players have no Space/Enter: the skip label itself is a tap target
    const skip = $('#cine .skip');
    skip?.addEventListener('click', (e) => { e.stopPropagation(); if (this.g.state === 'cine') this.g.cutscene?.skip(); });
    // credits: a tap skips too (touch players have no Space/Enter)
    $('#roll')?.addEventListener('click', () => { if (this.g.state === 'roll' && this.g.rollT > 1) this.g.endRoll(); });
    this._scoreShown = 0;
  }
  show(name, on = true) { this.el[name].classList.toggle('show', on); }
  only(name) { for (const k of ['menu', 'chapters', 'archive', 'achievements', 'settings', 'controls', 'credits', 'pause', 'note', 'levelEnd', 'dead']) this.show(k, k === name); }
  open(name) { this.stack.push(this.current); this.current = name; this.only(name); this.focusFirst(name); }
  back() { const prev = this.stack.pop(); this.current = prev; if (prev) { this.only(prev); this.focusFirst(prev); } else this.only(null); }
  setRoot(name) { this.stack = []; this.current = name; this.only(name); this.focusFirst(name); }
  focusFirst(name) { const el = this.el[name]; if (!el) return; this._focusIdx = 0; this.updateFocus(); }
  // settings controls ([data-set]) are focus stops too, so a gamepad can reach them
  buttons() { const el = this.el[this.current]; return el ? [...el.querySelectorAll('button:not(.hidden):not([disabled]), [data-set]')] : []; }
  updateFocus() {
    const bs = this.buttons();
    bs.forEach((b, i) => { const on = i === this._focusIdx; b.classList.toggle('focus', on); if (b.dataset.set) b.closest('label')?.classList.toggle('focus', on); });
    bs[this._focusIdx]?.closest('label')?.scrollIntoView?.({ block: 'nearest' });
  }
  // left/right (or confirm) changes a settings control in place
  adjust(inp, dir) {
    if (inp.type === 'checkbox') inp.checked = !inp.checked;
    else if (inp.type === 'range') {
      const step = +inp.step || 0.05, min = +inp.min, max = +inp.max;
      inp.value = String(Math.min(max, Math.max(min, Math.round((+inp.value + dir * step) / step) * step)));
    } else if (inp.tagName === 'SELECT') {
      const n = inp.options.length; inp.selectedIndex = (inp.selectedIndex + dir + n) % n;
    } else return;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    this.g.audio.play('ui');
  }
  // gamepad / keyboard menu navigation
  navigate(input) {
    if (!this.current) return;
    const bs = this.buttons(); if (!bs.length) return;
    const k = input.keys, p = input.padBtn;
    const up = k.up || p.up, down = k.down || p.down;
    const t = performance.now();
    if ((up || down) && (!this._navT || t - this._navT > 180)) {
      this._navT = t; this._focusIdx = ((this._focusIdx || 0) + (down ? 1 : -1) + bs.length) % bs.length; this.updateFocus(); this.g.audio.play('ui');
    }
    if (!up && !down) this._navT = 0;
    const cur = bs[this._focusIdx || 0];
    const left = k.left || p.left, right = k.right || p.right;
    if (cur?.dataset.set && (left || right)) {
      // hold-to-repeat; the clock restarts after the change, so a slow apply (quality rebuild) cannot skip options
      const wait = this._adjN ? (cur.type === 'range' ? 90 : 260) : 420;
      if (!this._adjT || t - this._adjT > wait) { const first = !this._adjT; this.adjust(cur, right ? 1 : -1); this._adjT = performance.now(); this._adjN = first ? 0 : 1; }
    } else { this._adjT = 0; this._adjN = 0; }
    const conf = (k.confirm || p.confirm || p.jump);
    if (conf && !this._conf && cur) { if (cur.dataset.set) { if (cur.type !== 'range') this.adjust(cur, 1); } else cur.click(); }
    this._conf = conf;
  }
  action(act, btn) {
    const g = this.g;
    switch (act) {
      case 'new': g.newGame(); break;
      case 'continue': g.continueGame(); break;
      case 'chapters': this.fillChapters(); this.open('chapters'); break;
      case 'arena': g.arenaMode.start(); break;
      case 'archive': this.fillArchive(); this.open('archive'); break;
      case 'achievements': this.fillAchievements(); this.open('achievements'); break;
      case 'settings': this.fillSettings(); this.open('settings'); break;
      case 'controls': this.open('controls'); break;
      case 'credits': this.open('credits'); break;
      case 'difficulty': this.setDiffLabel(g.cycleDifficulty()); this.g.ui.setMenuInfo(g.save, g.levels); break;
      case 'back': this.back(); break;
      case 'resume': g.resume(); break;
      case 'restartCp': g.resume(); g.respawn(); break;
      case 'restartLevel': g.retryLevel(); break;
      case 'quit': g.toMenu(); break;
      case 'closeNote': g.closeNote(); break;
      case 'next': g.nextLevel(); break;
      case 'roll': g.playRoll(); break;
      case 'retry': g.retryLevel(); break;
      case 'chapter': g.startLevel(+btn.dataset.idx); break;
    }
  }
  fillChapters() {
    const list = $('.chapter-list'); list.innerHTML = '';
    const save = this.g.save;
    $('#chapters h2').innerHTML = `Bölümler <small class="ch-diff">Zorluk: ${this.g.diffChoice.label}</small>`;
    this.g.levels.forEach((L, i) => {
      const b = document.createElement('button');
      b.dataset.act = 'chapter'; b.dataset.idx = i;
      const best = save.best[L.id] || 0;
      b.innerHTML = `<span class="cn">${L.name.toUpperCase()}</span><span class="ct">${L.title}</span><span class="cp">${L.place}</span><span class="cs">${best ? 'En iyi: ' + best.toLocaleString('tr-TR') : ''}</span>${L.secret ? `<span class="csec${(save.secrets || []).includes(L.id) ? ' got' : ''}">${(save.secrets || []).includes(L.id) ? '❁ Gizli çiçek bulundu' : '❁ Gizli çiçek: ?'}</span>` : ''}`;
      if (i > save.unlocked) b.disabled = true;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.g.audio.play('uiOk'); this.action('chapter', b); });
      list.appendChild(b);
    });
  }
  // every note and hologram record in story order; found ones can be re-read from the menu
  fillArchive() {
    const list = $('.arc-list'); list.innerHTML = '';
    const found = new Set(this.g.save.notes || []);
    let n = 0, got = 0;
    const show = (e, L) => {
      const holo = !!e.lines;
      $('.arc-kicker').textContent = `${L.name.toUpperCase()} · ${L.place.toUpperCase()} · ${holo ? (e.merkez ? 'MERKEZ KAYDI' : 'HOLOGRAM KAYDI') : 'NOT'}`;
      $('.arc-title').textContent = holo ? e.speaker : e.title;
      const t = $('.arc-text'); t.classList.toggle('merkez', !!e.merkez);
      t.textContent = holo ? e.lines.map((l) => '“' + l + '”').join('\n\n') : e.text;
      this.g.audio.play('holo');
    };
    this.g.levels.forEach((L) => {
      const h = document.createElement('div'); h.className = 'arc-head'; h.textContent = `${L.name} — ${L.title}`; list.appendChild(h);
      for (const e of [...(L.notes || []), ...(L.holos || [])]) {
        n++; const ok = found.has(e.id); if (ok) got++;
        const b = document.createElement('button'); b.className = 'arc-item' + (e.lines ? ' holo' : '') + (e.merkez ? ' merkez' : '');
        b.innerHTML = ok ? `<span class="ai-ic">${e.lines ? '◉' : '▤'}</span>${e.lines ? e.speaker + ' · ' + e.id.toUpperCase() : e.title}` : '<span class="ai-ic">?</span>Bulunmadı';
        if (!ok) b.disabled = true;
        b.addEventListener('click', (ev) => { ev.stopPropagation(); list.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); show(e, L); });
        b.addEventListener('focus', () => show(e, L));
        list.appendChild(b);
      }
    });
    $('.arc-count').textContent = `${got}/${n}`;
    $('.arc-kicker').textContent = ''; $('.arc-title').textContent = ''; $('.arc-text').textContent = got ? 'Bir kayıt seç.' : 'Henüz kayıt bulunmadı. Bölümlerdeki notları ve hologram projektörlerini ara.';
  }
  fillAchievements() {
    const A = this.g.ach, list = $('.ach-list'); list.innerHTML = '';
    for (const a of ACHIEVEMENTS) {
      const got = A.has(a.id), pr = A.progress(a.id);
      const d = document.createElement('div'); d.className = 'ach-item' + (got ? ' got' : '');
      const when = got ? new Date(A.data.got[a.id]).toLocaleDateString('tr-TR') : '';
      d.innerHTML = `<span class="ach-ic">${a.icon}</span><span class="ach-tx"><b>${a.name}</b><span>${a.desc}</span></span><span class="ach-st">${got ? '✓ ' + when : pr || 'Kilitli'}</span>`;
      list.appendChild(d);
    }
    $('.ach-count').textContent = `${A.count}/${ACHIEVEMENTS.length}`;
  }
  // unlock banner: lives outside the HUD so it also shows over the results screen
  achievement(a) {
    const el = $('#achPop'); if (!el) return;
    (this._achQ || (this._achQ = [])).push(a);
    if (this._achBusy) return;
    const next = () => {
      const x = this._achQ.shift(); if (!x) { this._achBusy = false; return; }
      this._achBusy = true;
      el.querySelector('.ap-ic').textContent = x.icon; el.querySelector('.ap-n').textContent = x.name;
      el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
      setTimeout(() => { el.classList.remove('on'); setTimeout(next, 450); }, 3600);
    };
    next();
  }
  fillSettings() {
    const s = this.g.settings;
    document.querySelectorAll('[data-set]').forEach((inp) => { const v = s[inp.dataset.set]; if (inp.type === 'checkbox') inp.checked = !!v; else inp.value = v; });
  }
  applySetting(inp) {
    const k = inp.dataset.set; const v = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value;
    this.g.setSetting(k, v);
  }
  // ---------- HUD ----------
  setHUD(on) { this.el.hud.classList.toggle('show', on); }
  updateHUD(g) {
    const p = g.player, h = this.hud;
    const hpk = Math.max(0, p.hp / p.maxHp);
    h.hp.style.transform = `scaleX(${hpk})`; h.hpGhost.style.transform = `scaleX(${hpk})`;
    h.en.style.transform = `scaleX(${p.energy / p.maxEnergy})`;
    this.el.damage.classList.toggle('low', hpk < 0.3 && !p.dead);
    // score roll
    this._scoreShown += (g.score - this._scoreShown) * 0.2; if (Math.abs(g.score - this._scoreShown) < 1) this._scoreShown = g.score;
    h.score.textContent = Math.round(this._scoreShown).toLocaleString('tr-TR');
    const cm = g.comboMult();
    h.combo.classList.toggle('on', g.combo >= 2);
    h.mult.textContent = 'x' + cm.toFixed(1).replace('.0', '');
    h.cnt.textContent = g.combo + ' KOMBO';
    h.ctimer.style.transform = `scaleX(${Math.max(0, g.comboT / 3)})`;
    h.flowers.textContent = g.flowersGot; h.ftot.textContent = g.flowersTotal;
    let pw = '';
    if (p.overcharge > 0) pw += `<span style="color:#7fd8ff">VOLT ${Math.ceil(p.overcharge)}</span>`;
    if (p.shield > 0) pw += `<span style="color:#b9a0ff">KALKAN ${Math.ceil(p.shield)}</span>`;
    if (p.wind > 0) pw += `<span style="color:#8affdf">RÜZGÂR ${Math.ceil(p.wind)}</span>`;
    const syn = g.combat.synergy(p);
    if (syn) pw += `<span class="syn">${{ storm: 'FIRTINA KALKANI', bolt: 'YILDIRIM ADIMI', gale: 'KASIRGA' }[syn]}</span>`;
    if (pw !== this._pw) { h.powers.innerHTML = pw; this._pw = pw; }
    if (g.boss && !g.boss.dead && g.boss.active) { h.boss.classList.add('on'); h.bossFill.style.transform = `scaleX(${Math.max(0, g.boss.hp / g.boss.maxHp)})`; } else h.boss.classList.remove('on');
  }
  objective(t) { this.hud.objective.innerHTML = t; this.hud.objective.style.display = t ? '' : 'none'; }
  touchReady(on) { if (on !== this._tr) { this._tr = on; document.querySelector('#touch [data-action=interact]')?.classList.toggle('ready', on); } }
  prompt(t) { if (t) this.hud.prompt.innerHTML = t; this.hud.prompt.classList.toggle('on', !!t); }
  toast(t, dur = 2.2) {
    const el = this.hud.toast; el.innerHTML = t; el.classList.add('on');
    clearTimeout(this._toastT); this._toastT = setTimeout(() => el.classList.remove('on'), dur * 1000);
  }
  popup(text, x, y, color = '#fff') {
    const d = document.createElement('div'); d.className = 'popup'; d.textContent = text; d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.color = color;
    this.hud.popups.appendChild(d); setTimeout(() => d.remove(), 1150);
  }
  flashDamage() { const d = this.el.damage; d.style.transition = 'none'; d.style.opacity = 0.9; requestAnimationFrame(() => { d.style.transition = 'opacity .5s'; d.style.opacity = ''; }); }
  fps(v) { this.hud.fps.textContent = v ? v + ' FPS' : ''; }
  holoSub(speaker, text, red) { const h = this.hud.holo; if (!text) { h.classList.remove('on'); return; } h.innerHTML = `<b>${speaker}</b>${text}`; h.classList.toggle('merkez', !!red); h.classList.add('on'); }
  // ---------- cinematic ----------
  cine(on) { this.el.cine.classList.toggle('show', on); requestAnimationFrame(() => this.el.cine.classList.toggle('bars', on)); if (!on) this.subtitle(null); }
  subtitle(text, speaker) { const s = $('#cine .sub'); if (!text) { s.classList.remove('on'); return; } s.innerHTML = (speaker ? `<b>${speaker}</b>` : '') + text; s.classList.add('on'); }
  chapterCard(L, on) { if (on) { $('.cc-num').textContent = L.name.toUpperCase(); $('.cc-title').textContent = L.title; $('.cc-place').textContent = L.place; } this.el.card.classList.toggle('on', on); }
  fade(on) { this.el.fade.classList.toggle('on', on); }
  setLoading(k, txt) { $('.loadbar i').style.width = Math.round(k * 100) + '%'; if (txt) $('.loadtxt').textContent = txt; }
  // ---------- note & results ----------
  showNote(n) { $('.note-title').textContent = n.title; $('.note-text').textContent = n.text; this.setRoot('note'); }
  showResults(r) {
    $('.le-kicker').textContent = r.kicker; $('.le-title').textContent = r.title;
    $('.le-rows').innerHTML = r.rows.map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('');
    $('.le-total').textContent = r.total.toLocaleString('tr-TR');
    $('.le-best').textContent = r.best;
    $('#levelEnd [data-act=next]').classList.toggle('hidden', !r.hasNext);
    $('#levelEnd [data-act=roll]').classList.toggle('hidden', !r.final);
    this.setRoot('levelEnd');
  }
  setMenuInfo(save, levels) {
    this.g.arenaMode?.refreshMenu();
    const cont = $('#menu [data-act=continue]');
    cont.classList.toggle('hidden', !(save.unlocked > 0 || save.lastLevel > 0 || save.run));
    const r = save.run, L = levels[Math.min(save.lastLevel ?? 0, levels.length - 1)];
    const rd = r && r.diff && r.diff !== (save.difficulty || 'normal') ? ` (${getDiff(r.diff).label})` : '';
    cont.innerHTML = 'Devam Et' + (L ? `<small class="cont-sub">${L.name} · ${L.title}${r && r.level === levels.indexOf(L) ? ` — kontrol noktası ${r.cp + 1}${rd}` : ''}</small>` : '');
    this.setDiffLabel(this.g.diffChoice);
    const ab = $('#menu [data-act=achievements]');
    if (ab && this.g.ach) ab.innerHTML = `Başarımlar <small class="ach-mini">${this.g.ach.count}/${ACHIEVEMENTS.length}</small>`;
    const total = Object.values(save.best).reduce((a, b) => a + b, 0);
    $('.hiscore').textContent = total ? `EN YÜKSEK TOPLAM SKOR · ${total.toLocaleString('tr-TR')}` : '';
  }
  setDiffLabel(d) {
    const b = $('#menu [data-act=difficulty]'); if (!b || !d) return;
    b.dataset.diff = d.id;
    b.innerHTML = `Zorluk: <b>${d.label}</b><small class="cont-sub">${d.desc}</small>`;
  }
  roll(on, total) {
    const el = document.getElementById('roll');
    if (on) { el.querySelector('.roll-total').textContent = total ? `TOPLAM SKOR · ${total.toLocaleString('tr-TR')}` : ''; this.only(null); this.current = null; }
    el.classList.remove('on'); if (on) { void el.offsetWidth; el.classList.add('on'); }
  }
  pauseStats(t) { $('.pause-stats').textContent = t; }
}
