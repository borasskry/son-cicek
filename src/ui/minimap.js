// Minimap (HUD, turns with the camera), the full map (pause screen, tap a district to mark it) and the
// on-screen marker that points at the marked destination.
import { PITCH, EDGE, HALF, WATER, DISTRICTS, WEST, EAST } from '../world/city.js';
import { PLANT } from '../world/plant.js';
import { HALL, WHEEL } from '../world/garden.js';
import { NUM } from '../game/openworld.js';

const S = 2; // base map pixels per metre
const SPAN = EAST - WEST, NORTH = -SPAN / 2; // the city is wider than it is deep: a square window around it
const SIZE = SPAN * S;
const px = (v) => (v - WEST) * S, pz = (v) => (v - NORTH) * S;

function baseMap() {
  const c = document.createElement('canvas'); c.width = c.height = SIZE; const x = c.getContext('2d');
  x.fillStyle = '#0a101b'; x.fillRect(0, 0, SIZE, SIZE);
  const rect = (x0, x1, z0, z1) => x.fillRect(px(x0), pz(z0), (x1 - x0) * S, (z1 - z0) * S);
  x.fillStyle = '#39465c'; rect(-EDGE, EDGE, -EDGE, EDGE); rect(EDGE, EAST, -EDGE, EDGE);
  for (const D of Object.values(DISTRICTS)) if (D.sx && D.sx < 2) { x.fillStyle = D.color + '26'; rect(Math.min(0, D.sx * EDGE), Math.max(0, D.sx * EDGE), Math.min(0, D.sz * EDGE), Math.max(0, D.sz * EDGE)); }
  x.fillStyle = DISTRICTS.factory.color + '26'; rect(EDGE, EAST, -EDGE, -36); x.fillStyle = DISTRICTS.garden.color + '26'; rect(EDGE, EAST, -36, EDGE);
  x.fillStyle = DISTRICTS.plaza.color + '40'; rect(-30, 30, -30, 30);
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    if (!i && !j) continue;
    const cx = i * PITCH, cz = j * PITCH, corner = i && j, d = corner ? 10 : 14, q = HALF - d;
    x.fillStyle = '#141b29'; rect(cx - HALF, cx + HALF, cz - HALF, cz + HALF);
    x.fillStyle = '#46546d';
    if (corner && i > 0 && j > 0) { x.fillStyle = '#332b4d'; rect(cx - 25, cx - 7, cz + 7, cz + 25); rect(cx - 4, cx + 7, cz + 9, cz + 25); rect(cx + 7, cx + 25, cz - 25, cz + 5); x.fillStyle = '#46546d'; rect(cx - HALF, cx - 19, cz - 4, cz); rect(cx - 4, cx, cz - HALF, cz - 19); continue; }
    rect(cx - q, cx + q, cz - q, cz + q);
    if (corner || i) { rect(cx - HALF, cx + HALF, cz - 3, cz + 3); }
    if (corner || j) { rect(cx - 3, cx + 3, cz - HALF, cz + HALF); }
    if (!corner) { const up = i + j > 0; if (i) rect(cx + 5, cx + 11, up ? cz - HALF : cz, up ? cz : cz + HALF); else rect(up ? cx - HALF : cx, up ? cx : cx + HALF, cz + 5, cz + 11); }
  }
  x.fillStyle = '#1f9fb0'; for (const w of WATER) rect(w[0], w[1], w[2], w[3]);
  x.fillStyle = '#46546d'; rect(-72 - 2, -72 + 2, -111, -105); rect(-74, -70, -39, -33); rect(-111, -105, -74, -70); rect(-39, -33, -74, -70);
  // the eastern column: power station, fairground, greenhouse
  x.fillStyle = '#141b29'; rect(PLANT.x - PLANT.half, PLANT.x + PLANT.half, PLANT.z - PLANT.half, PLANT.z + PLANT.half); x.strokeStyle = DISTRICTS.factory.color; x.lineWidth = 2; x.strokeRect(px(PLANT.x - PLANT.half), pz(PLANT.z - PLANT.half), PLANT.half * 2 * S, PLANT.half * 2 * S);
  x.strokeStyle = '#ff9ad8'; x.lineWidth = 3; x.beginPath(); x.arc(px(WHEEL.x), pz(WHEEL.z), 9 * S, 0, 7); x.stroke(); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; x.beginPath(); x.moveTo(px(WHEEL.x + Math.cos(a) * 9), pz(WHEEL.z + Math.sin(a) * 9)); x.lineTo(px(WHEEL.x - Math.cos(a) * 9), pz(WHEEL.z - Math.sin(a) * 9)); x.stroke(); }
  x.fillStyle = '#24452f'; rect(HALL.x - HALL.half, HALL.x + HALL.half, HALL.z - HALL.half, HALL.z + HALL.half); x.strokeStyle = DISTRICTS.garden.color; x.lineWidth = 2; x.strokeRect(px(HALL.x - HALL.half), pz(HALL.z - HALL.half), HALL.half * 2 * S, HALL.half * 2 * S);
  x.fillStyle = '#9be37a'; x.beginPath(); x.arc(px(0), pz(0), 7 * S, 0, 7); x.fill();
  return c;
}

export class MiniMap {
  constructor(g) {
    this.g = g; this.t = 0;
    this.el = document.querySelector('.minimap'); this.cv = this.el.querySelector('canvas'); this.full = document.querySelector('.fullmap canvas'); this.wp = document.querySelector('.waypoint');
    this.full.addEventListener('click', (e) => {
      const r = this.full.getBoundingClientRect(), k = SPAN / r.width, x = (e.clientX - r.left) * k + WEST, z = (e.clientY - r.top) * k + NORTH;
      this.pick(Math.abs(x) < 34 && Math.abs(z) < 34 ? 'plaza' : x > 112 ? (z < -36 ? 'factory' : 'garden') : Object.values(DISTRICTS).find((D) => D.sx && D.sx < 2 && D.sx * x >= 0 && D.sz * z >= 0)?.key);
    });
    document.querySelector('.fullmap .fm-next').addEventListener('click', (e) => { e.stopPropagation(); this.cycle(); });
  }
  get on() { return !!this.g.world; }
  pick(key) { const w = this.g.world; if (!w || !key) return; w.setTarget(key); this.g.audio.play('uiOk'); this.drawFull(); }
  // gamepad / keyboard: step through what is left
  cycle() {
    const w = this.g.world; if (!w) return;
    const list = [...w.yards.filter((y) => !y.taken).map((y) => y.key), 'plaza'];
    this.pick(list[(list.indexOf(w.goal) + 1) % list.length]);
  }
  icons(x, scale, rot = 0) {
    const g = this.g, w = g.world, put = (wx, wz, fn) => { x.save(); x.translate(px(wx), pz(wz)); x.rotate(-rot); x.scale(1 / scale, 1 / scale); fn(); x.restore(); };
    const dot = (r, c, ring) => { x.beginPath(); x.arc(0, 0, r, 0, 7); x.fillStyle = c; x.fill(); if (ring) { x.lineWidth = 1.5; x.strokeStyle = ring; x.stroke(); } };
    for (const m of w.missions || []) if (!m.done) for (const i of m.icons?.() || []) put(i.x, i.z, () => dot(i.r || 3.5, i.c, '#0a1420'));
    const ev = w.events.target(); if (ev) put(ev.x, ev.z, () => { dot(6.5 + Math.sin(g.time * 5), '#ffb45a', '#fff2d8'); });
    for (const c of g.checkpoints) put(c.root.position.x, c.root.position.z, () => { x.fillStyle = c.active ? '#6fe0ff' : '#8a94a8'; x.fillRect(-2.2, -2.2, 4.4, 4.4); });
    for (const y of w.yards) put(y.kok.pos.x, y.kok.pos.z, () => {
      if (y.taken) { dot(5, '#4a5a48', '#9be37a'); return; }
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; x.beginPath(); x.arc(Math.cos(a) * 4.6, Math.sin(a) * 4.6, 3.4, 0, 7); x.fillStyle = '#ffd27a'; x.fill(); } dot(3, '#fff6dc');
      if (w.goal === y.key) { x.beginPath(); x.arc(0, 0, 12, 0, 7); x.lineWidth = 2; x.strokeStyle = '#ffd27a'; x.stroke(); }
    });
    if (w.goal === 'plaza') put(0, 0, () => { x.beginPath(); x.arc(0, 0, 13, 0, 7); x.lineWidth = 2; x.strokeStyle = '#b6ff8a'; x.stroke(); });
    for (const q of g.net.others) put(q.pos.x, q.pos.z, () => dot(q.dead ? 5.5 : 4.5, q.dead ? '#ff7a5a' : q.css, '#0a1420'));
    const p = g.player;
    put(p.pos.x, p.pos.z, () => { x.rotate(rot + Math.PI - p.yaw); x.beginPath(); x.moveTo(0, -8); x.lineTo(5.5, 6); x.lineTo(0, 3); x.lineTo(-5.5, 6); x.closePath(); x.fillStyle = '#eafcff'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#0a1420'; x.stroke(); });
  }
  fit(cv) { const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect(), n = Math.round(r.width * d); if (n && cv.width !== n) cv.width = cv.height = n; return [cv.getContext('2d'), cv.width, d]; }
  drawFull() {
    if (!this.on) return; this.base ||= baseMap();
    const [x, n, d] = this.fit(this.full), k = n / SIZE; if (!n) return;
    x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, SIZE, SIZE); x.drawImage(this.base, 0, 0);
    this.icons(x, k / d);
    x.setTransform(d, 0, 0, d, 0, 0); x.textAlign = 'center'; x.font = '600 11px "Segoe UI", system-ui, sans-serif';
    const w = this.g.world, m = (v, o = WEST) => ((v - o) / SPAN) * (n / d);
    for (const D of Object.values(DISTRICTS)) { const y = D.sx ? D.sz * 72 - 33 : 24; x.lineWidth = 3; x.strokeStyle = '#060a12'; x.fillStyle = D.color; x.strokeText(D.title, m(D.sx * 72), m(y, NORTH) + 4); x.fillText(D.title, m(D.sx * 72), m(y, NORTH) + 4); }
    document.querySelector('.fm-info').innerHTML = w.ready ? `${NUM[w.total]} Kök Çiçeği de sende. Kalp Ağacı’na dön.` : `Kök Çiçekleri ${w.taken}/${w.total} · İşaretli: <b>${DISTRICTS[w.goal].title}</b>`;
  }
  drawMini() {
    this.base ||= baseMap();
    const g = this.g, [x, n, d] = this.fit(this.cv), p = g.player.pos, k = (n / 110) / S, rot = g.camera.yaw; if (!n) return; // 110 m across
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, n, n); x.save(); x.beginPath(); x.arc(n / 2, n / 2, n / 2 - 1, 0, 7); x.clip(); x.fillStyle = '#0a0f19'; x.fillRect(0, 0, n, n);
    x.translate(n / 2, n / 2); x.rotate(rot); x.scale(k, k); x.translate(-px(p.x), -pz(p.z)); x.drawImage(this.base, 0, 0);
    this.icons(x, k / d, rot);
    x.restore();
    // marked destination on the rim when it is off the map
    const t = g.world.events.target() || g.world.goalOf(g.world.goal), dx = t.x - p.x, dz = t.z - p.z, l = Math.hypot(dx, dz);
    if (l > 52) { const a = Math.atan2(dz, dx) + rot, r = n / 2 - 7 * d; x.save(); x.translate(n / 2 + Math.cos(a) * r, n / 2 + Math.sin(a) * r); x.rotate(a); x.beginPath(); x.moveTo(6 * d, 0); x.lineTo(-4 * d, 5 * d); x.lineTo(-4 * d, -5 * d); x.closePath(); x.fillStyle = '#ffd27a'; x.fill(); x.restore(); }
  }
  // screen marker: over the destination when it is in view, on the screen edge otherwise
  marker() {
    const g = this.g, w = g.world, ev = w.events.target(), key = ev ? '' : w.goal, t = ev || w.goalOf(key), p = g.player.pos, l = Math.hypot(t.x - p.x, t.z - p.z), show = g.state === 'play' && l > 9 && !(g.arena && g.arena.locked);
    this.wp.classList.toggle('on', show); if (!show) return;
    const v = t.clone().setY(t.y + (key === 'plaza' ? 9 : 3)).project(g.camera.cam), W = innerWidth, H = innerHeight, m = Math.min(70, W * 0.1);
    let x = v.x, y = -v.y; if (v.z > 1) { x = -x; y = -y; const s = 2 / Math.max(0.001, Math.abs(x), Math.abs(y)); x *= s; y *= s; } // behind: push to the edge
    const X = Math.max(m, Math.min(W - Math.max(m, 235), (x * 0.5 + 0.5) * W)), Y = Math.max(H * (X < W * 0.38 ? 0.34 : 0.24), Math.min(H * 0.7, (y * 0.5 + 0.5) * H));
    this.wp.style.transform = `translate(${X.toFixed(1)}px, ${Y.toFixed(1)}px) translate(-50%, -50%)`;
    const txt = `${Math.round(l)} m`; if (txt !== this._d) { this._d = txt; this.wp.lastElementChild.textContent = txt; }
  }
  update(dt) {
    const on = this.on; if (on !== this._on) { this._on = on; document.body.classList.toggle('world', on); this.wp.classList.remove('on'); }
    if (!on) return;
    this.marker();
    if ((this.t -= dt) > 0 || g0(this.g)) return; this.t = 0.05; this.drawMini();
  }
}
const g0 = (g) => g.state !== 'play' && g.state !== 'dead';
