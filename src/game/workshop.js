// Atölye: robots drop parts (parça), parts buy lasting changes to how PAS-7 fights. Three branches, three steps each.
import * as THREE from 'three';
import './workshop.css';

export const UPGRADES = [
  { b: 'YUMRUK', list: [
    { id: 'yay', n: 'Yaylı dirsek', d: 'Ağır vuruş çok daha çabuk dolar.', c: 15 },
    { id: 'deprem', n: 'Deprem', d: 'Tam dolu ağır vuruş çevredeki robotları da sarsar.', c: 35 },
    { id: 'zincir', n: 'Zincirleme', d: 'Bitiriş hamlesi yakındaki robotların dengesini bozar.', c: 60 },
  ] },
  { b: 'SAVUNMA', list: [
    { id: 'refleks', n: 'Çelik refleks', d: 'Savuşturma için daha uzun zamanın olur.', c: 15 },
    { id: 'zirh', n: 'Kalın gövde', d: 'Gövde dayanıklılığı 25 artar.', c: 35 },
    { id: 'kivilcim', n: 'Kıvılcım kalkanı', d: 'Her savuşturma çevredeki robotları çarpar.', c: 60 },
  ] },
  { b: 'ÇEKİRDEK', list: [
    { id: 'pil', n: 'Geniş pil', d: 'Enerji atışı üçte bir daha az harcar.', c: 15 },
    { id: 'zaman', n: 'Durgun yağmur', d: 'Kıl payı kaçışta zaman daha uzun yavaşlar.', c: 35 },
    { id: 'hasat', n: 'Hasat', d: 'Düşen her robot gövdeni biraz onarır.', c: 60 },
  ] },
];
const geo = new THREE.OctahedronGeometry(0.075), mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.5, 0.45) });

export class Workshop {
  constructor(g) {
    this.g = g; const s = g.save; s.parts = Math.max(0, s.parts | 0); if (!Array.isArray(s.ups)) s.ups = [];
    this.bits = []; this.own = new Set(s.ups);
    const fl = document.querySelector('.flowers'); this.hud = document.createElement('div'); this.hud.className = 'parts'; fl?.after(this.hud);
    const el = document.createElement('div'); el.id = 'workshop'; el.className = 'screen panel'; document.getElementById('pause').after(el); g.ui.el.workshop = el;
    el.innerHTML = '<h2>Atölye</h2><div class="ws-parts"></div><div class="ws-grid"></div><button class="ws-back">Geri</button>';
    el.querySelector('.ws-back').addEventListener('click', (e) => { e.stopPropagation(); g.audio.play('uiOk'); g.ui.back(); });
    this.btn = document.createElement('button'); this.btn.textContent = 'Atölye'; document.querySelector('#pause [data-act=resume]').after(this.btn);
    this.btn.addEventListener('click', (e) => { e.stopPropagation(); g.audio.play('uiOk'); this.draw(); g.ui.open('workshop'); });
    this.el = el; this.count();
  }
  has(id) { return this.own.has(id); }
  get next() { return UPGRADES.map((B) => B.list.find((u) => !this.has(u.id))).filter(Boolean); }
  count() { const n = this.g.save.parts, can = this.next.some((u) => u.c <= n); this.hud.innerHTML = `⚙ <b>${n}</b>`; this.hud.classList.toggle('can', can); this.btn.innerHTML = 'Atölye' + (can ? ' <small class="ws-new">yeni parça takılabilir</small>' : ''); return can; }
  clear() { for (const q of this.bits) this.g.scene.remove(q.m); this.bits = []; }
  draw(focus) {
    const s = this.g.save, grid = this.el.querySelector('.ws-grid'); grid.innerHTML = ''; this.el.querySelector('.ws-parts').innerHTML = `⚙ <b>${s.parts}</b> parça <span>Robotlar düştükçe parça bırakır, gösterişli dövüş daha çok düşürür.</span>`;
    for (const B of UPGRADES) {
      const col = document.createElement('div'); col.innerHTML = `<h3>${B.b}</h3>`; let open = true;
      for (const u of B.list) {
        const own = this.has(u.id), b = document.createElement('button'); b.className = 'ws-up' + (own ? ' own' : open ? '' : ' lock'); b.disabled = own || !open || s.parts < u.c; b.dataset.up = u.id;
        b.innerHTML = `<b>${u.n}</b><span>${u.d}</span><em>${own ? '✓ takılı' : open ? `⚙ ${u.c}` : 'önce üstteki'}</em>`; if (!own) open = false;
        b.addEventListener('click', (e) => { e.stopPropagation(); this.buy(u); }); col.appendChild(b);
      }
      grid.appendChild(col);
    }
    if (focus) this.g.ui.focusFirst('workshop');
  }
  buy(u) {
    const s = this.g.save, P = this.g.player; if (this.has(u.id) || s.parts < u.c) return false;
    s.parts -= u.c; this.own.add(u.id); s.ups = [...this.own]; if (u.id === 'zirh') { P.maxHp += 25; P.hp += 25; }
    this.g.writeSave(); this.g.audio.play('synergy'); this.count(); this.draw(true); return true;
  }
  // parts burst out of a fallen robot and find their way to PAS-7
  drop(e) {
    const g = this.g, n = Math.max(1, Math.round((e.T?.points || 100) / 90)) * (e.elite ? 2 : 1) + (g.fight.rank ? 1 : 0), c = e.chestPos();
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo, mat), a = Math.random() * 6.28, r = 1.5 + Math.random() * 2.5; m.position.copy(c); g.scene.add(m); this.bits.push({ m, v: new THREE.Vector3(Math.cos(a) * r, 3 + Math.random() * 2.5, Math.sin(a) * r), t: -Math.random() * 0.25, y: e.pos.y + 0.12 }); }
    if (this.has('hasat')) { const P = g.player; if (!P.dead) P.hp = Math.min(P.maxHp, P.hp + 5); }
  }
  update(dt) {
    if (!this.bits.length) return; const g = this.g, P = g.player, to = P.pos.clone().setY(P.pos.y + 0.7); let got = 0;
    this.bits = this.bits.filter((q) => {
      q.t += dt; const p = q.m.position; q.m.rotation.y += dt * 9;
      if (q.t < 0.7) { q.v.y -= 14 * dt; p.addScaledVector(q.v, dt); if (p.y < q.y) { p.y = q.y; q.v.multiplyScalar(0.5); q.v.y *= -0.8; } return true; }
      const d = to.clone().sub(p), l = d.length(), s = (4 + (q.t - 0.7) * 26) * dt; if (l > s + 0.25) { p.addScaledVector(d, s / l); return true; }
      g.scene.remove(q.m); got++; return false;
    });
    if (got) {
      const had = this.hud.classList.contains('can'); g.save.parts += got; g.audio.play('part'); this.hud.classList.remove('bump'); void this.hud.offsetWidth; this.hud.classList.add('bump');
      if (this.count() && !had) { g.writeSave(); g.ui.toast('Yeterince parça var: duraklatıp <b>Atölye</b>ye gir', 3); }
      if (!this.bits.length) g.writeSave();
    }
  }
}
