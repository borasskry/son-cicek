// The "Birlikte Oyna" screen and everything the shared city adds to the HUD: name tags, friends' health,
// the fallen screen, connection notices.
import { cleanCode, CODE_LEN } from './link.js';
import { SLOTS } from './remote.js';
import * as THREE from 'three';
const $ = (s, r = document) => r.querySelector(s);
const WHY = {
  gone: 'Oda kapandı.', full: 'Oda dolu: en çok 4 kişi oynayabilir.', version: 'Oyunlarınızın sürümü farklı. İkiniz de sayfayı yenileyin.',
  'no-room': 'Bu önizlemede bağlantı kurulamadı. Birlikte oynamak için oyunun web sitesini açın.', 'no-rtc': 'Bu tarayıcı birlikte oynamayı desteklemiyor. Chrome ile dene.',
};
const SAY = ['Gel!', 'Yardım!', 'Teşekkürler!', 'Hadi!'];
const _v = new THREE.Vector3();

export class Lobby {
  constructor(net) {
    this.net = net; this.g = net.g; this.el = $('#coop'); this.in = $('.co-name input'); this.codeIn = $('.co-code-in');
    this.team = document.createElement('div'); this.team.className = 'net-team'; $('.hud-tl').append(this.team);
    this.note = document.createElement('div'); this.note.className = 'net-quiet'; this.note.textContent = 'Oda sahibi bekleniyor…'; $('#hud').append(this.note);
    this.in.value = this.g.save.netName || '';
    this.in.addEventListener('change', () => { this.g.save.netName = this.in.value.trim().slice(0, 14); this.g.writeSave(); });
    this.codeIn.addEventListener('input', () => { this.codeIn.value = cleanCode(this.codeIn.value); });
    this.codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.action('coopJoin'); });
    for (const i of [this.in, this.codeIn]) for (const t of ['keydown', 'keyup']) i.addEventListener(t, (e) => e.stopPropagation()); // typing W is not walking
    const code = cleanCode(this.g.params.get('oda')); if (code.length === CODE_LEN) this.invite = code;
  }
  status(t, bad) { const s = $('.co-status'); s.textContent = t || ''; s.classList.toggle('bad', !!bad); }
  failed(e) { clearTimeout(this.slow); this.refresh(); this.status(WHY[e?.message] || 'Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.', true); }
  // an invitation link opens straight on this screen with the code filled in
  arrive() { if (!this.invite) return; this.codeIn.value = this.invite; this.invite = null; this.g.ui.open('coop'); this.refresh(); this.status('Davet edildin. Adını yaz ve Katıl’a dokun.'); }
  async action(a) {
    const g = this.g, net = this.net;
    if (a === 'coop') { g.ui.open('coop'); this.refresh(); this.status(''); return; }
    if (a === 'coopBack') { if (net.on) { net.close(true); this.status(''); } else g.ui.back(); return; }
    if (a === 'coopReturn') {
      const r = net.room; if (!r) { this.refresh(); return; } this.codeIn.value = r.code; if (r.role === 'guest') { this.action('coopJoin'); return; }
      this.status('Oda yeniden açılıyor…'); if (await net.open('host', r.code)) { this.status(''); g.continueGame(); } return;
    }
    if (a === 'coopGiveUp') { net.giveUp(); return; }
    if (a === 'coopShare') { this.share(); return; }
    if (a === 'coopHost') { this.keepName(); this.status('Oda açılıyor…'); if (await net.open('host')) this.status('Kodu arkadaşlarına söyle ya da davet et. Beklemeden başlayabilirsin, sonradan da katılabilirler.'); return; }
    if (a === 'coopJoin') {
      const c = cleanCode(this.codeIn.value); if (c.length !== CODE_LEN) { this.status(`Kod ${CODE_LEN} harf ya da rakamdan oluşur.`, true); this.codeIn.focus(); return; }
      this.keepName(); this.codeIn.blur(); this.status('Oda aranıyor…');
      if (await net.open('guest', c)) { clearTimeout(this.slow); this.slow = setTimeout(() => { if (net.guest && !net.hostId) this.status('Hâlâ aranıyor. Kodu kontrol et; arkadaşının oyunu açık olmalı. Mobil veride olmuyorsa Wi-Fi dene.', true); }, 15000); }
      return;
    }
    if (a === 'coopNew') g.newGame(); if (a === 'coopContinue') g.continueGame();
  }
  keepName() { this.g.save.netName = this.in.value.trim().slice(0, 14); this.g.writeSave(); }
  url() { const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('oda', this.net.code); return u.href; }
  async share() {
    const code = this.net.code; if (!code) return; const inPage = typeof window.claude?.use === 'function', text = `Son Çiçek'te odama katıl! Kod: ${code}`, done = (t) => { this.status(t); if (this.net.live) this.g.ui.toast(t, 2.5); };
    try { if (navigator.share && !inPage) { await navigator.share({ title: 'Son Çiçek', text, url: this.url() }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(inPage ? code : `${text}\n${this.url()}`); done('Davet kopyalandı. Arkadaşına yapıştır.'); } catch { done(`Kodu arkadaşına söyle: ${code}`); }
  }
  refresh() {
    if (!this.el) return; const net = this.net, on = net.on, p = $('.co-pause');
    this.el.classList.toggle('in-room', on && (net.host || !!net.hostId)); this.el.classList.toggle('busy', on); this.el.classList.toggle('guest', net.guest);
    $('[data-act=coopBack]').textContent = on ? (net.host ? 'Odayı Kapat' : 'Vazgeç') : 'Geri';
    const r = net.room, b = $('[data-act=coopReturn]'); b.classList.toggle('hidden', !r); if (r) b.textContent = `Odaya geri dön · ${r.code}`;
    $('.co-code').textContent = net.code || ''; $('[data-act=coopContinue]').classList.toggle('hidden', !this.g.save.run);
    const list = $('.co-list'); list.replaceChildren();
    if (on) for (const q of net.roster()) { const li = document.createElement('li'); li.style.setProperty('--c', SLOTS[q.slot]?.css); li.textContent = q.name || '…'; if (!q.slot) { const s = document.createElement('small'); s.textContent = 'oda sahibi'; li.append(s); } list.append(li); }
    if (net.guest && net.hostId && !net.joining) { clearTimeout(this.slow); this.status(`${net.hostName || 'Oda sahibi'} oyunu başlatınca şehre gireceksin.`); }
    p.classList.toggle('on', on); p.firstElementChild.textContent = on ? `Oda ${net.code} · ${net.roster().length}/4 kişi` : '';
    document.body.classList.toggle('coop', on); this.key = '';
  }
  // ---------------------------------------------------------------- in the city
  hud(dt) {
    const g = this.g, net = this.net, cam = g.camera.cam, W = innerWidth, H = innerHeight, show = g.state === 'play' || g.state === 'dead', P = g.player.pos;
    for (const q of net.players.values()) {
      if (!q.tag) continue; const on = show && q.ready; q.tag.classList.toggle('on', on); if (!on) continue;
      _v.copy(q.pos).setY(q.pos.y + (q.dead ? 1 : 1.75)).project(cam); let x = _v.x, y = -_v.y; const back = _v.z > 1; if (back) { x = -x; y = 1; }
      const off = back || Math.abs(x) > 0.94 || Math.abs(y) > 0.9, d = Math.hypot(q.pos.x - P.x, q.pos.z - P.z), X = Math.max(54, Math.min(W - 54, (x * 0.5 + 0.5) * W)), Y = Math.max(54, Math.min(H * (off ? 0.62 : 0.9), (y * 0.5 + 0.5) * H));
      q.tag.style.transform = `translate(${X.toFixed(1)}px, ${Y.toFixed(1)}px) translate(-50%, -100%)`; q.tag.classList.toggle('off', off); q.tag.classList.toggle('down', q.dead);
      q.tag.children[1].style.transform = `scaleX(${Math.max(0, q.hp / q.maxHp)})`;
      const t = q.sayT > net.now ? q.say : q.dead ? 'YERDE' : q.away ? 'ara verdi' : d > 18 ? `${Math.round(d)} m` : ''; if (t !== q._t) { q._t = t; q.tag.children[2].textContent = t; }
    }
    if ((this.teamT = (this.teamT || 0) - dt) > 0) return; this.teamT = 0.15;
    const list = net.others, key = list.map((q) => q.slot + q.name).join('|');
    if (key !== this.key) { this.key = key; this.team.replaceChildren(...list.map((q) => { const e = document.createElement('div'); e.style.setProperty('--c', SLOTS[q.slot].css); const b = document.createElement('b'); b.textContent = q.name; e.append(b, document.createElement('i')); return e; })); }
    list.forEach((q, i) => { const e = this.team.children[i]; if (!e) return; e.lastElementChild.style.setProperty('--k', q.dead ? 0 : Math.max(0, Math.min(1, q.hp / q.maxHp))); e.classList.toggle('down', q.dead); });
  }
  bubble(p, n) { if (p?.tag && SAY[n]) { p.say = SAY[n]; p.sayT = this.net.now + 3; } }
  quiet(t) { if (t) this.note.textContent = t; this.note.classList.toggle('on', !!t); }
  down(on) { document.body.classList.toggle('net-down', on); $('#dead').classList.toggle('coop-down', on); if (!on) { $('.dead-sub').textContent = 'Yeniden başlatılıyor…'; this._d = ''; } }
  downText(sec, hope) { const t = hope ? `Arkadaşın yanına gelip seni kaldırabilir · ${sec}` : 'Yeniden başlatılıyor…'; if (t !== this._d) { this._d = t; $('.dead-sub').textContent = t; $('#dead').classList.toggle('coop-down', hope); } }
}
