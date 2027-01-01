// Lit shop interiors: one 512x1024 atlas with four rows (0 grocery, 1 noodle bar, 2 electronics, 3 vending front).
// Mostly neutral so the vertex colour can tint each shop; small colour accents keep the goods readable.
import { RNG } from '../core/math.js';
import { makeCanvas, toTexture } from './textures.js';

export const SHOP_ROWS = 4;
export function shopAtlasTexture() {
  const W = 512, RH = 256, c = makeCanvas(W, RH * SHOP_ROWS), x = c.getContext('2d'), rng = new RNG(31);
  const goods = ['#f4d9a8', '#d9eef4', '#f2a488', '#b9e0b0', '#e8e2f6', '#f6c86a', '#9cc6e6'];
  const room = (wall, floor) => {
    const g = x.createLinearGradient(0, 0, 0, RH); g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, wall); g.addColorStop(0.8, floor); g.addColorStop(1, '#4a443e');
    x.fillStyle = g; x.fillRect(0, 0, W, RH);
  };
  const shelf = (x0, y0, w, rows, gap) => {
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * gap; let px = x0 + 3;
      while (px < x0 + w - 8) { const bw = rng.range(5, 13), bh = rng.range(gap * 0.35, gap * 0.78); x.fillStyle = rng.pick(goods); x.globalAlpha = rng.range(0.6, 1); x.fillRect(px, y - bh, bw, bh); x.globalAlpha = 0.25; x.fillStyle = '#000'; x.fillRect(px + bw - 2, y - bh, 2, bh); px += bw + rng.range(1, 4); }
      x.globalAlpha = 1; x.fillStyle = '#5b5148'; x.fillRect(x0, y, w, 4); x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(x0, y + 4, w, 7);
    }
  };
  const lamps = (n, y) => { for (let i = 0; i < n; i++) { const lx = (i + 0.5) * W / n, g = x.createRadialGradient(lx, y, 2, lx, y, 60); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(lx - 60, y - 60 < 0 ? 0 : y - 60, 120, 120); x.fillStyle = '#3a342e'; x.fillRect(lx - 1, 0, 2, y - 6); } };
  const plant = (px, py, s) => { x.fillStyle = '#3c5a3a'; for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(px + Math.cos(i) * s * 0.5, py - s * 0.6 + Math.sin(i * 2) * s * 0.35, s * 0.34, s * 0.12, i * 0.7, 0, 7); x.fill(); } x.fillStyle = '#6a4636'; x.fillRect(px - s * 0.25, py - s * 0.25, s * 0.5, s * 0.5); };
  // window frame: mullions, a door on the right, base panel, glass glare
  const front = () => {
    x.fillStyle = 'rgba(255,255,255,0.1)'; for (const gx of [40, 210]) { x.beginPath(); x.moveTo(gx + 60, 0); x.lineTo(gx + 110, 0); x.lineTo(gx + 20, RH); x.lineTo(gx - 30, RH); x.fill(); }
    x.fillStyle = '#26221f';
    x.fillRect(0, 0, W, 9); x.fillRect(0, RH - 34, 374, 34); x.fillRect(0, RH - 8, W, 8);
    for (const m of [0, 122, 246, 368, 506]) x.fillRect(m, 0, 7, RH);
    x.fillRect(0, 54, W, 5); x.fillRect(375, RH - 62, 131, 5);
    x.fillStyle = 'rgba(38,40,48,0.42)'; x.fillRect(375, 9, 131, RH - 17);          // door glass: darker than the window
    x.fillStyle = '#d8d2c4'; x.fillRect(384, 142, 5, 40);           // door handle
    x.fillStyle = 'rgba(255,255,255,0.14)'; x.fillRect(0, RH - 34, 374, 3);
    x.fillStyle = '#efe7d2'; x.fillRect(420, 92, 42, 22); x.fillStyle = '#7a2c22'; x.fillRect(426, 98, 30, 4); x.fillRect(426, 105, 20, 3); // door sign
  };
  const row = (i, draw) => { x.save(); x.translate(0, i * RH); x.beginPath(); x.rect(0, 0, W, RH); x.clip(); draw(); x.restore(); };
  row(0, () => { room('#d9cbb2', '#8f8272'); shelf(10, 92, 230, 5, 32); shelf(256, 92, 110, 5, 32); lamps(3, 24); x.fillStyle = '#7a6552'; x.fillRect(120, 178, 150, 50); x.fillStyle = '#a58a6c'; x.fillRect(116, 172, 158, 8); plant(330, 222, 34); front(); });
  row(1, () => {
    room('#c9ab84', '#6e5642'); shelf(20, 84, 340, 2, 26); lamps(4, 40);
    for (let k = 0; k < 4; k++) { x.fillStyle = k % 2 ? '#b8453a' : '#e0d6c0'; x.fillRect(16 + k * 88, 58, 82, 22); x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(30 + k * 88, 66, 50, 4); } // noren
    x.fillStyle = '#5c4230'; x.fillRect(8, 168, 360, 60); x.fillStyle = '#b18455'; x.fillRect(4, 160, 366, 10);
    for (let k = 0; k < 5; k++) { const px = 44 + k * 68; x.fillStyle = '#e9e1d0'; x.beginPath(); x.ellipse(px, 156, 15, 7, 0, 0, 7); x.fill(); x.fillStyle = '#39291f'; x.fillRect(px - 3, 196, 6, 40); x.fillRect(px - 15, 190, 30, 8); }
    for (let k = 0; k < 2; k++) { const px = 110 + k * 150; x.fillStyle = 'rgba(40,32,30,0.85)'; x.beginPath(); x.arc(px, 112, 11, 0, 7); x.fill(); x.fillRect(px - 15, 122, 30, 38); } // cooks
    front();
  });
  row(2, () => {
    room('#b7c4cf', '#5f6872'); lamps(2, 22);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { const px = 16 + k * 90, py = 66 + r * 54; x.fillStyle = '#20242a'; x.fillRect(px, py, 70, 42); const g = x.createLinearGradient(px, py, px + 70, py + 42); g.addColorStop(0, rng.pick(['#8fe6ff', '#ffb0dc', '#ffe0a0', '#b6ffce'])); g.addColorStop(1, rng.pick(['#3a6ad0', '#7a4ac0', '#d0603a'])); x.fillStyle = g; x.fillRect(px + 4, py + 4, 62, 32); x.fillStyle = 'rgba(255,255,255,0.5)'; x.fillRect(px + 8, py + 10 + rng.range(0, 10), rng.range(14, 46), 3); }
    front();
  });
  row(3, () => { // vending: lit product grid + panel
    room('#f0f4f8', '#b8c4d0');
    for (let r = 0; r < 4; r++) { for (let k = 0; k < 9; k++) { const px = 14 + k * 38, py = 18 + r * 44; x.fillStyle = rng.pick(['#d8483a', '#2f8fd8', '#48b060', '#f0b030', '#e8e8f0', '#8a5ad0']); x.fillRect(px, py, 24, 32); x.fillStyle = 'rgba(255,255,255,0.65)'; x.fillRect(px + 3, py + 10, 18, 9); x.fillRect(px + 2, py, 4, 32); } x.fillStyle = '#4a525c'; x.fillRect(8, 52 + r * 44, 350, 5); }
    x.fillStyle = '#2a2f36'; x.fillRect(366, 8, 138, 240); x.fillRect(8, 206, 350, 42); x.fillStyle = '#11151a'; x.fillRect(40, 214, 280, 26); x.fillStyle = '#8fe6ff'; x.fillRect(386, 30, 98, 44); x.fillStyle = '#d8d8d8'; for (let k = 0; k < 9; k++) x.fillRect(392 + (k % 3) * 30, 92 + Math.floor(k / 3) * 24, 22, 16);
  });
  return toTexture(c, { repeat: false });
}
