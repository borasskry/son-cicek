// Procedural canvas textures (PBR-ish maps) — no external assets.
import * as THREE from 'three';
import { RNG, fbm, valueNoise, smoothstep, clamp } from '../core/math.js';

const cache = new Map();
function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

export function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function toTexture(c, { srgb = true, repeat = true, mips = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = mips;
  t.needsUpdate = true;
  return t;
}

// height (Float32Array SxS, wrap) -> normal map canvas
function heightToNormalCanvas(h, S, strength = 2, H = S) {
  const c = makeCanvas(S, H), ctx = c.getContext('2d');
  const img = ctx.createImageData(S, H), d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < S; x++) {
      const xl = (x - 1 + S) % S, xr = (x + 1) % S, yu = (y - 1 + H) % H, yd = (y + 1) % H;
      const dx = (h[y * S + xr] - h[y * S + xl]) * strength;
      const dy = (h[yd * S + x] - h[yu * S + x]) * strength;
      let nx = -dx, ny = dy, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * S + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function drawTiledCracks(ctx, S, rng, count, { width = [0.6, 2.4], len = [40, 160], branch = 0.35, color = '#000' } = {}) {
  ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const walk = (x, y, ang, n, w, depth) => {
    const pts = [[x, y]];
    for (let i = 0; i < n; i++) {
      ang += rng.range(-0.5, 0.5);
      const step = rng.range(4, 10);
      x += Math.cos(ang) * step; y += Math.sin(ang) * step;
      pts.push([x, y]);
      if (depth < 2 && rng.chance(branch * 0.08)) walk(x, y, ang + rng.sign() * rng.range(0.6, 1.3), Math.floor(n * 0.4), w * 0.6, depth + 1);
    }
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      ctx.lineWidth = w; ctx.beginPath();
      pts.forEach(([px, py], i) => { const X = px + ox * S, Y = py + oy * S; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.stroke();
    }
  };
  for (let i = 0; i < count; i++) walk(rng.range(0, S), rng.range(0, S), rng.range(0, Math.PI * 2), rng.int(len[0] / 6, len[1] / 6), rng.range(width[0], width[1]), 0);
}

// ---------- Painted render / cast stone: soft mottling and rain runs, light so that vertex colour decides ----------
export function stoneTexture(S = 256, seed = 31) {
  return cached('stone' + S + '_' + seed, () => {
    const c = makeCanvas(S, S), x = c.getContext('2d'), img = x.createImageData(S, S), d = img.data;
    for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) {
      const n = fbm(xx / S, yy / S, { seed, freq: 6, octaves: 4 }), r = fbm(xx / S, yy / S * 0.2, { seed: seed + 3, freq: 20, octaves: 2 }), g = fbm(xx / S, yy / S, { seed: seed + 7, freq: 48, octaves: 2 });
      const v = Math.min(255, 255 * (0.62 + n * 0.3 - Math.max(0, r - 0.5) * 0.7 + (g - 0.5) * 0.14)), i = (yy * S + xx) * 4; d[i] = v; d[i + 1] = v * 0.985; d[i + 2] = v * 0.96; d[i + 3] = 255;
    }
    x.putImageData(img, 0, 0); return toTexture(c);
  });
}

// ---------- Wet asphalt ----------
export function asphaltTextures(size = 1024, seed = 7) {
  return cached('asphalt' + size + seed, () => {
    const S = size, rng = new RNG(seed);
    const crackC = makeCanvas(S, S), cctx = crackC.getContext('2d');
    cctx.fillStyle = '#fff'; cctx.fillRect(0, 0, S, S);
    drawTiledCracks(cctx, S, rng, Math.round(9 * S / 1024), { width: [0.8, 3.2] });
    // fine hairline cracks
    drawTiledCracks(cctx, S, rng, Math.round(26 * S / 1024), { width: [0.3, 0.9], len: [20, 70] });
    const crackData = cctx.getImageData(0, 0, S, S).data;

    const H = new Float32Array(S * S);
    const col = makeCanvas(S, S), colCtx = col.getContext('2d');
    const colImg = colCtx.createImageData(S, S), cd = colImg.data;
    const rgh = makeCanvas(S, S), rCtx = rgh.getContext('2d');
    const rImg = rCtx.createImageData(S, S), rd = rImg.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S, i = y * S + x;
        const base = fbm(u, v, { seed: seed, freq: 12, octaves: 4 });
        const low = fbm(u, v, { seed: seed + 3, freq: 3, octaves: 3 });
        const pud = smoothstep(0.6, 0.64, fbm(u, v, { seed: seed + 9, freq: 2, octaves: 4, gain: 0.55 })); // fewer baked pools: the rest reads as wet sheen
        const stain = smoothstep(0.55, 0.75, fbm(u, v, { seed: seed + 21, freq: 5, octaves: 3 }));
        const g = valueNoise(x * 0.9, y * 0.9, seed + 5, Math.round(S * 0.9));
        const agg = g > 0.86 ? (g - 0.86) / 0.14 : 0;
        const crack = 1 - crackData[i * 4] / 255;
        let h = base * 0.45 + agg * 0.35 + (g - 0.5) * 0.12 - crack * 0.9;
        h = h * (1 - pud) + 0.2 * pud;
        H[i] = h;
        let c = 0.2 + base * 0.1 + low * 0.08 + agg * 0.14 - stain * 0.05; // sRGB: wet asphalt is ~5% reflective, not black
        c *= 1 - crack * 0.75;
        c *= 1 - pud * 0.45;
        cd[i * 4] = clamp(c * 0.92, 0, 1) * 255; cd[i * 4 + 1] = clamp(c * 0.96, 0, 1) * 255; cd[i * 4 + 2] = clamp(c * 1.08, 0, 1) * 255; cd[i * 4 + 3] = 255;
        let r = 0.36 + base * 0.25 + agg * 0.2 - stain * 0.18 + crack * 0.4 - low * 0.12;
        r = r * (1 - pud) + 0.05 * pud;
        rd[i * 4] = 255; rd[i * 4 + 1] = clamp(r, 0.02, 1) * 255; rd[i * 4 + 2] = 0; rd[i * 4 + 3] = 255;
      }
    }
    colCtx.putImageData(colImg, 0, 0); rCtx.putImageData(rImg, 0, 0);
    const nrm = heightToNormalCanvas(H, S, 3.0);
    return {
      map: toTexture(col), roughnessMap: toTexture(rgh, { srgb: false }), normalMap: toTexture(nrm, { srgb: false }),
    };
  });
}

// ---------- Pavement slabs (sidewalk / plazas / roofs) ----------
export function pavementTextures(size = 512, seed = 11, { tone = 0.36, slabs = 4 } = {}) {
  return cached('pave' + size + seed + tone + slabs, () => {
    const S = size, rng = new RNG(seed);
    const H = new Float32Array(S * S);
    const col = makeCanvas(S, S), cctx = col.getContext('2d'), cImg = cctx.createImageData(S, S), cd = cImg.data;
    const rg = makeCanvas(S, S), rctx = rg.getContext('2d'), rImg = rctx.createImageData(S, S), rd = rImg.data;
    const crackC = makeCanvas(S, S), kctx = crackC.getContext('2d');
    kctx.fillStyle = '#fff'; kctx.fillRect(0, 0, S, S);
    drawTiledCracks(kctx, S, rng, 6, { width: [0.4, 1.4], len: [20, 90] });
    const kd = kctx.getImageData(0, 0, S, S).data;
    const cell = S / slabs;
    const slabTone = [];
    for (let i = 0; i < slabs * slabs; i++) slabTone.push(rng.range(-0.025, 0.025));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, i = y * S + x;
      const gx = (x % cell) / cell, gy = (y % cell) / cell;
      const edge = Math.min(gx, 1 - gx, gy, 1 - gy) * cell;
      const groove = 1 - smoothstep(0.5, 2.5, edge);
      const sid = Math.floor(y / cell) * slabs + Math.floor(x / cell);
      const n = fbm(u, v, { seed, freq: 10, octaves: 4 });
      const pud = smoothstep(0.6, 0.66, fbm(u, v, { seed: seed + 4, freq: 2, octaves: 3 }));
      const crack = 1 - kd[i * 4] / 255;
      H[i] = n * 0.3 - groove * 0.8 - crack * 0.6;
      let c = tone + n * 0.12 + slabTone[sid] * 2 - groove * 0.16;
      c *= 1 - crack * 0.6; c *= 1 - pud * 0.35;
      cd[i * 4] = clamp(c, 0, 1) * 255; cd[i * 4 + 1] = clamp(c * 1.0, 0, 1) * 255; cd[i * 4 + 2] = clamp(c * 1.07, 0, 1) * 255; cd[i * 4 + 3] = 255;
      let r = 0.5 + n * 0.25 + groove * 0.3;
      r = r * (1 - pud) + 0.05 * pud;
      rd[i * 4] = 255; rd[i * 4 + 1] = clamp(r, 0.03, 1) * 255; rd[i * 4 + 2] = 0; rd[i * 4 + 3] = 255;
    }
    cctx.putImageData(cImg, 0, 0); rctx.putImageData(rImg, 0, 0);
    return { map: toTexture(col), roughnessMap: toTexture(rg, { srgb: false }), normalMap: toTexture(heightToNormalCanvas(H, S, 2.0), { srgb: false }) };
  });
}

// ---------- Rusty metal (robot / props) ----------
// G = roughness, B = metalness (three's packing)
// panels: plate grid count (seams + rivets), damage: dents / scorch marks (robots)
export function rustTextures(size = 512, seed = 3, { rust = 0.5, base = [0.55, 0.56, 0.58], rustCol = [0.45, 0.2, 0.08], panels = 0, damage = 0 } = {}) {
  return cached('rust' + size + seed + rust + base + rustCol + panels + damage, () => {
    const S = size, rng = new RNG(seed);
    const H = new Float32Array(S * S);
    const col = makeCanvas(S, S), cctx = col.getContext('2d'), cImg = cctx.createImageData(S, S), cd = cImg.data;
    const rm = makeCanvas(S, S), rctx = rm.getContext('2d'), rImg = rctx.createImageData(S, S), rd = rImg.data;
    // scratches
    const scr = makeCanvas(S, S), sctx = scr.getContext('2d');
    sctx.fillStyle = '#000'; sctx.fillRect(0, 0, S, S);
    sctx.strokeStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 160; i++) {
      const x = rng.range(0, S), y = rng.range(0, S), a = rng.range(0, Math.PI * 2), l = rng.range(5, 40);
      sctx.lineWidth = rng.range(0.4, 1.3); sctx.beginPath(); sctx.moveTo(x, y); sctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); sctx.stroke();
    }
    const sd = sctx.getImageData(0, 0, S, S).data;
    const thr = 1 - rust;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, i = y * S + x;
      const n = fbm(u, v, { seed, freq: 6, octaves: 5 });
      const r0 = fbm(u, v, { seed: seed + 7, freq: 4, octaves: 5, gain: 0.6 });
      // vertical drip streaks
      const drip = fbm(u * 1, v * 0.12, { seed: seed + 13, freq: 18, octaves: 2 });
      // plates: staggered grid of seams with rivets just inside each edge
      let seam = 0, rivet = 0, bleed = 0;
      if (panels) {
        const W = S / panels, gy = v * panels, row = Math.floor(gy), gx = u * panels + (row & 1) * 0.5;
        const px = (gx - Math.floor(gx)) * W, py = (gy - row) * W;
        const e = Math.min(px, W - px, py, W - py);
        seam = 1 - smoothstep(0.7, 2.0, e);
        bleed = 1 - smoothstep(2, 14, e);
        const ins = 6, rs = (W - 2 * ins) / 4;
        const ax = Math.min(Math.abs(px - ins), Math.abs(px - (W - ins))), ay = Math.min(Math.abs(py - ins), Math.abs(py - (W - ins)));
        const along = (q) => { if (q < ins - 3 || q > W - ins + 3) return 99; const m = (((q - ins) % rs) + rs) % rs; return Math.min(m, rs - m); };
        const rd = Math.min(Math.hypot(ax, along(py)), Math.hypot(ay, along(px)));
        rivet = rd < 2.6 ? Math.sqrt(1 - (rd / 2.6) ** 2) : 0;
      }
      // damage: dents and scorch marks
      let dent = 0, burn = 0, heat = 0;
      if (damage) {
        const dn = fbm(u, v, { seed: seed + 50, freq: 5, octaves: 3 });
        dent = smoothstep(0.6, 0.74, dn) * damage;
        const bn = fbm(u, v, { seed: seed + 61, freq: 3, octaves: 4 });
        burn = smoothstep(0.62, 0.78, bn) * damage; heat = smoothstep(0.52, 0.6, bn) * (1 - smoothstep(0.6, 0.68, bn)) * damage;
      }
      const rr = clamp(smoothstep(thr - 0.08, thr + 0.12, r0 + (drip - 0.5) * 0.25 + bleed * 0.22) * (1 - rivet * 0.7), 0, 1);
      const pit = valueNoise(x * 0.5, y * 0.5, seed + 2, S / 2);
      const s = sd[i * 4] / 255 * (1 - rr) * (1 + dent * 2);
      const dirt = fbm(u, v, { seed: seed + 31, freq: 3, octaves: 3 });
      H[i] = n * 0.2 + rr * (0.35 + pit * 0.3) - s * 0.15 - seam * 0.55 + rivet * 0.5 - dent * 0.6;
      const shade = (0.75 + n * 0.4 - dirt * 0.25) * (1 - seam * 0.65) * (1 - burn * 0.7) + rivet * 0.25;
      let R = base[0] * shade, G = base[1] * shade, B = base[2] * shade;
      const rk = 0.6 + pit * 0.6;
      R = R * (1 - rr) + rustCol[0] * rk * rr; G = G * (1 - rr) + rustCol[1] * rk * rr; B = B * (1 - rr) + rustCol[2] * rk * rr;
      R += s * 0.3 + heat * 0.05; G += s * 0.3 - heat * 0.02; B += s * 0.3 + heat * 0.18;
      cd[i * 4] = clamp(R, 0, 1) * 255; cd[i * 4 + 1] = clamp(G, 0, 1) * 255; cd[i * 4 + 2] = clamp(B, 0, 1) * 255; cd[i * 4 + 3] = 255;
      const rough = clamp(0.32 + n * 0.15 + rr * 0.55 - s * 0.2 + dirt * 0.1 + seam * 0.4 - rivet * 0.25 + burn * 0.3, 0.12, 1);
      const metal = clamp(0.95 - rr * 0.85 + rivet * 0.3 - burn * 0.4, 0, 1);
      rd[i * 4] = 255; rd[i * 4 + 1] = rough * 255; rd[i * 4 + 2] = metal * 255; rd[i * 4 + 3] = 255;
    }
    cctx.putImageData(cImg, 0, 0); rctx.putImageData(rImg, 0, 0);
    return { map: toTexture(col), rmMap: toTexture(rm, { srgb: false }), normalMap: toTexture(heightToNormalCanvas(H, S, 2.5), { srgb: false }) };
  });
}

// ---------- Building facades ----------
// Tile = 8m x 16m (4 floors). Returns map, emissiveMap, roughnessMap
export function facadeTextures(variant = 0, seed = 1) {
  return cached('facade' + variant + '_' + seed, () => {
    const W = 512, Hh = 1024, rng = new RNG(seed * 31 + variant);
    const c = makeCanvas(W, Hh), x = c.getContext('2d');
    const e = makeCanvas(W, Hh), ex = e.getContext('2d');
    const r = makeCanvas(W, Hh), rx = r.getContext('2d');
    const styles = [
      { wall: [124, 128, 138], win: 'grid', cols: 3 },
      { wall: [142, 98, 84], win: 'grid', cols: 4 },
      { wall: [92, 102, 120], win: 'strip', cols: 1 },
      { wall: [136, 132, 116], win: 'grid', cols: 2 },
    ];
    const st = styles[variant % styles.length];
    x.fillStyle = `rgb(${st.wall})`; x.fillRect(0, 0, W, Hh);
    ex.fillStyle = '#000'; ex.fillRect(0, 0, W, Hh);
    rx.fillStyle = 'rgb(255,220,0)'; rx.fillRect(0, 0, W, Hh);
    // noise grime
    const img = x.getImageData(0, 0, W, Hh), d = img.data;
    for (let yy = 0; yy < Hh; yy++) for (let xx = 0; xx < W; xx++) {
      const n = fbm(xx / W, yy / Hh * 2, { seed: seed + variant, freq: 8, octaves: 4 });
      const streak = fbm(xx / W, yy / Hh * 0.15, { seed: seed + 5, freq: 32, octaves: 2 });
      const k = 0.65 + n * 0.55 - Math.max(0, streak - 0.5) * 0.8;
      const i = (yy * W + xx) * 4;
      d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
    }
    x.putImageData(img, 0, 0);
    // relief canvas (grey = wall plane) drawn alongside the colour, turned into a normal map at the end
    const hc = makeCanvas(W, Hh), hx = hc.getContext('2d'); hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, Hh);
    const both = (dark, hgt, rx0, ry0, rw, rh) => { x.fillStyle = dark; x.fillRect(rx0, ry0, rw, rh); hx.fillStyle = hgt; hx.fillRect(rx0, ry0, rw, rh); };
    if (variant % 4 === 1) { // brick courses
      for (let yy = 0, k = 0; yy < Hh; yy += 8, k++) {
        for (let xx = (k % 2) * -10; xx < W; xx += 20) { x.fillStyle = rng.chance(0.5) ? `rgba(255,210,180,${rng.range(0, 0.13)})` : `rgba(30,10,10,${rng.range(0, 0.22)})`; x.fillRect(xx, yy, 19, 7); both('rgba(30,24,24,0.45)', '#5c5c5c', xx + 19, yy, 1, 8); }
        both('rgba(30,24,24,0.45)', '#5c5c5c', 0, yy + 7, W, 1);
      }
    } else if (variant % 4 === 2) { for (let xx = 0; xx < W; xx += 32) { both('rgba(10,14,20,0.5)', '#484848', xx, 0, 2, Hh); x.fillStyle = 'rgba(255,255,255,0.07)'; x.fillRect(xx + 2, 0, 3, Hh); } } // metal cladding
    else { for (let xx = 0; xx < W; xx += W / 4) both('rgba(10,10,14,0.4)', '#404040', xx, 0, 3, Hh); for (let yy = 0; yy < Hh; yy += 128) both('rgba(10,10,14,0.4)', '#404040', 0, yy, W, 3); } // cast panels
    const floorH = Hh / 4;
    const warm = ['#ffb46b', '#ffcf8a', '#ff9a5a'], cool = ['#7fe0ff', '#9fb8ff', '#d8f0ff'], pink = ['#ff7ad9', '#ff5fa8'];
    for (let f = 0; f < 4; f++) {
      const y0 = f * floorH;
      // ledge
      both('rgba(0,0,0,0.3)', '#606060', 0, y0 + floorH - 10, W, 10);
      both('rgba(255,255,255,0.14)', '#c8c8c8', 0, y0 + floorH - 22, W, 12);
      const drawWin = (wx, wy, ww, wh) => {
        const lit = rng.chance(0.22);
        // rain streaks under the sill, light surround, sill, recessed pane
        const sg = x.createLinearGradient(0, wy + wh, 0, wy + wh + 60); sg.addColorStop(0, 'rgba(20,20,26,0.4)'); sg.addColorStop(1, 'rgba(20,20,26,0)'); x.fillStyle = sg;
        for (let q = 0; q < 4; q++) x.fillRect(wx + rng.range(0, ww - 8), wy + wh, rng.range(4, 12), 60);
        both(`rgb(${st.wall.map((v) => Math.min(255, v * 1.22 | 0))})`, '#b0b0b0', wx - 9, wy - 9, ww + 18, wh + 18);
        both(`rgb(${st.wall.map((v) => Math.min(255, v * 1.45 | 0))})`, '#f0f0f0', wx - 14, wy + wh + 5, ww + 28, 8);
        both('#2b2f38', '#303030', wx - 3, wy - 3, ww + 6, wh + 6);
        const g = x.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, '#6c86a8'); g.addColorStop(0.5, '#41546e'); g.addColorStop(1, '#28323f'); // sky mirrored in the glass
        x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
        rx.fillStyle = 'rgb(255,30,0)'; rx.fillRect(wx, wy, ww, wh);
        if (lit) {
          const pal = rng.chance(0.6) ? warm : rng.chance(0.7) ? cool : pink;
          const cc = rng.pick(pal);
          const k = rng.range(0.35, 1);
          // interior: ceiling light falloff + floor shadow
          const ig = ex.createLinearGradient(wx, wy, wx, wy + wh);
          ig.addColorStop(0, cc); ig.addColorStop(0.55, cc); ig.addColorStop(1, '#2a1a10');
          ex.globalAlpha = k; ex.fillStyle = ig; ex.fillRect(wx, wy, ww, wh);
          const rg = ex.createRadialGradient(wx + ww * rng.range(0.3, 0.7), wy + wh * 0.15, 2, wx + ww / 2, wy + wh * 0.3, ww * 0.7);
          rg.addColorStop(0, 'rgba(255,255,255,0.35)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
          ex.fillStyle = rg; ex.fillRect(wx, wy, ww, wh);
          // blinds / curtains / silhouettes
          ex.globalAlpha = 1; ex.fillStyle = 'rgba(0,0,0,0.6)';
          const t = rng.next();
          if (t < 0.35) { const drop = rng.range(0.2, 0.9); for (let b = 0; b < wh * drop; b += 6) ex.fillRect(wx, wy + b, ww, 3); }
          else if (t < 0.65) { ex.fillRect(wx, wy, ww * rng.range(0.15, 0.4), wh); ex.fillRect(wx + ww * rng.range(0.65, 0.85), wy, ww, wh); }
          else { // furniture / plant silhouettes
            ex.fillRect(wx + rng.range(0, ww * 0.5), wy + wh * 0.62, ww * rng.range(0.25, 0.5), wh * 0.38);
            if (rng.chance(0.5)) { ex.beginPath(); ex.arc(wx + ww * rng.range(0.6, 0.85), wy + wh * 0.55, ww * 0.1, 0, Math.PI * 2); ex.fill(); }
          }
          ex.fillStyle = 'rgba(0,0,0,0.85)'; ex.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); ex.fillRect(wx, wy + wh * 0.4, ww, 2);
          x.fillStyle = cc; x.globalAlpha = 0.35 * k; x.fillRect(wx, wy, ww, wh); x.globalAlpha = 1;
        } else if (rng.chance(0.25)) {
          // broken window
          x.strokeStyle = 'rgba(160,180,200,0.25)'; x.lineWidth = 1;
          x.beginPath(); const cx = wx + rng.range(0, ww), cy = wy + rng.range(0, wh);
          for (let k = 0; k < 6; k++) { x.moveTo(cx, cy); x.lineTo(cx + rng.range(-ww, ww), cy + rng.range(-wh, wh)); }
          x.stroke();
        }
        // frame
        x.strokeStyle = 'rgba(24,26,32,0.9)'; x.lineWidth = 4; x.strokeRect(wx, wy, ww, wh);
        x.beginPath(); x.moveTo(wx + ww / 2, wy); x.lineTo(wx + ww / 2, wy + wh); x.stroke();
      };
      if (st.win === 'grid') {
        const cols = st.cols, cw = W / cols;
        for (let k = 0; k < cols; k++) drawWin(k * cw + cw * 0.18, y0 + floorH * 0.22, cw * 0.64, floorH * 0.5);
      } else {
        // long strip windows split into panes
        const panes = 6, pw = (W - 40) / panes;
        for (let k = 0; k < panes; k++) drawWin(20 + k * pw + 3, y0 + floorH * 0.3, pw - 6, floorH * 0.38);
      }
      // AC units
      if (rng.chance(0.5)) {
        const ax = rng.range(20, W - 90), ay = y0 + floorH * 0.78;
        both('#9aa0a8', '#ffffff', ax, ay, 70, 40); x.fillStyle = '#2a2d31';
        for (let k = 0; k < 6; k++) x.fillRect(ax + 6, ay + 5 + k * 6, 58, 2);
      }
    }
    // pipes
    if (rng.chance(0.7)) {
      const px = rng.pick([12, W - 26]);
      both('#5a606a', '#e0e0e0', px, 0, 14, Hh); x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(px + 3, 0, 3, Hh);
      rx.fillStyle = 'rgb(255,120,0)'; rx.fillRect(px, 0, 14, Hh);
    }
    const hd = hx.getImageData(0, 0, W, Hh).data, HF = new Float32Array(W * Hh); for (let i = 0; i < HF.length; i++) HF[i] = hd[i * 4] / 255;
    return {
      normalMap: toTexture(heightToNormalCanvas(HF, W, 2.2, Hh), { srgb: false }),
      map: toTexture(c), emissiveMap: toTexture(e), roughnessMap: toTexture(r, { srgb: false }),
    };
  });
}

// ---------- Neon sign ----------
export function neonSignTexture(text, color = '#3ff', { vertical = false, frame = true, bg = 'rgba(4,6,10,0.92)', font = 'bold' } = {}) {
  return cached('neon' + text + color + vertical + frame + bg, () => {
    const chars = [...text];
    const W = vertical ? 128 : Math.max(256, chars.length * 92 + 60);
    const H = vertical ? Math.max(256, chars.length * 104 + 50) : 160;
    const c = makeCanvas(W, H), x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.lineJoin = 'round';
    const tube = (fn) => {
      x.strokeStyle = color; x.shadowColor = color;
      x.shadowBlur = 18; x.lineWidth = 9; x.globalAlpha = 0.55; fn('stroke');
      x.shadowBlur = 6; x.lineWidth = 5; x.globalAlpha = 1; fn('stroke');
      x.shadowBlur = 0; x.strokeStyle = '#fff'; x.lineWidth = 1.8; x.globalAlpha = 0.85; fn('stroke');
      x.globalAlpha = 1;
    };
    if (frame) tube(() => { x.strokeRect(10, 10, W - 20, H - 20); });
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `${font} ${vertical ? 86 : 104}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    const drawText = () => {
      if (vertical) chars.forEach((ch, i) => x.strokeText(ch, W / 2, 50 + i * 104 + 30));
      else x.strokeText(text, W / 2, H / 2 + 4);
    };
    tube(drawText);
    // fill faint
    x.fillStyle = color; x.globalAlpha = 0.25;
    if (vertical) chars.forEach((ch, i) => x.fillText(ch, W / 2, 50 + i * 104 + 30)); else x.fillText(text, W / 2, H / 2 + 4);
    x.globalAlpha = 1;
    const t = toTexture(c, { repeat: false });
    t.userData = { aspect: W / H };
    return t;
  });
}

// ---------- Glow sprite & misc ----------
export function glowTexture() {
  return cached('glow', () => {
    const S = 128, c = makeCanvas(S, S), x = c.getContext('2d');
    const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.15, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    return toTexture(c, { srgb: false, repeat: false });
  });
}

export function blobShadowTexture() {
  return cached('blob', () => {
    const S = 128, c = makeCanvas(S, S), x = c.getContext('2d');
    const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.5, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    return toTexture(c, { srgb: false, repeat: false });
  });
}

// Corrugated shop shutter with graffiti
// Roller shutters: 1024x1024 atlas, four doors (2x2) with different dirt and graffiti (0 and 3 stay clean).
export const SHUTTER_TILES = 4;
export function shutterTexture(seed = 1) {
  return cached('shutter' + seed, () => {
    const W = 512, H = 512, rng = new RNG(seed), c = makeCanvas(W * 2, H * 2), x = c.getContext('2d');
    const base = [['#b4bcc6', '#747c88', '#9aa2ae'], ['#a8b4b0', '#6a7874', '#8e9c98'], ['#b8aea4', '#7c7268', '#a0958a'], ['#9ca8ba', '#616c7e', '#828fa2']];
    const cols = ['#ff3fa4', '#2ff3ff', '#ffe14d', '#8cff5a', '#ffffff'];
    const tag = (word, grad, rot) => {
      x.font = '900 150px "Arial Black", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
      x.save(); x.translate(W * 0.5, H * 0.58); x.rotate(rot); x.scale(0.8, 1);
      const tg = x.createLinearGradient(0, -80, 0, 80); grad.forEach((g, k) => tg.addColorStop(k / (grad.length - 1), g));
      x.strokeStyle = '#1c1a2c'; x.lineWidth = 26; x.strokeText(word, 0, 0); x.strokeStyle = '#eef6ff'; x.lineWidth = 12; x.strokeText(word, 0, 0); x.fillStyle = tg; x.fillText(word, 0, 0); x.restore();
    };
    for (let v = 0; v < 4; v++) {
      x.save(); x.translate((v % 2) * W, (v >> 1) * H); x.beginPath(); x.rect(0, 0, W, H); x.clip();
      for (let y = 0; y < H; y += 14) {
        const g = x.createLinearGradient(0, y, 0, y + 14); base[v].forEach((k, n) => g.addColorStop(n / 2, k));
        x.fillStyle = g; x.fillRect(0, y, W, 14);
      }
      for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${rng.int(90, 130)},${rng.int(52, 76)},${rng.int(30, 45)},${rng.range(0.06, 0.2)})`; x.beginPath(); x.ellipse(rng.range(0, W), rng.range(H * 0.4, H), rng.range(6, 40), rng.range(30, 110), 0, 0, Math.PI * 2); x.fill(); }
      if (v === 1) tag('ÇİÇEK', ['#ffe14d', '#ff5fa4', '#5a4de0'], -0.09);
      if (v === 2) tag('PAS-7', ['#8cff5a', '#2fc8e0', '#2a58c8'], 0.06);
      for (let k = 0; k < (v === 0 ? 2 : v === 3 ? 0 : 1); k++) {
        x.strokeStyle = rng.pick(cols); x.lineWidth = rng.range(4, 8); x.lineCap = 'round'; x.globalAlpha = 0.6;
        x.beginPath(); let px = rng.range(40, W - 260), py = rng.range(150, H - 90); x.moveTo(px, py);
        for (let i = 0; i < 9; i++) { px += rng.range(10, 30); py += rng.range(-45, 45); x.quadraticCurveTo(px - 20, py + rng.range(-50, 50), px, py); }
        x.stroke(); x.globalAlpha = 1;
      }
      if (v === 3) { x.fillStyle = '#e6c83c'; x.fillRect(W * 0.36, H * 0.36, 150, 74); x.fillStyle = '#22242a'; x.font = '900 44px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('KAPALI', W * 0.36 + 75, H * 0.36 + 40, 136); }
      // side rails, bottom bar, handle
      x.fillStyle = '#3c424c'; x.fillRect(0, 0, 12, H); x.fillRect(W - 12, 0, 12, H); x.fillRect(0, H - 26, W, 26); x.fillStyle = '#c8ccd2'; x.fillRect(W / 2 - 30, H - 18, 60, 7);
      x.restore();
    }
    return toTexture(c, { repeat: false });
  });
}

// Wooden crate boards (tileable, 1 tile = 1 m)
export function plankTexture() {
  return cached('plank', () => {
    const S = 256, c = makeCanvas(S, S), x = c.getContext('2d'), rng = new RNG(19);
    for (let k = 0; k < 4; k++) {
      const v = rng.range(0.85, 1.1), y = k * 64; x.fillStyle = `rgb(${168 * v | 0},${124 * v | 0},${82 * v | 0})`; x.fillRect(0, y, S, 64);
      for (let i = 0; i < 26; i++) { x.fillStyle = rng.chance(0.5) ? `rgba(70,42,20,${rng.range(0.06, 0.25)})` : `rgba(240,200,150,${rng.range(0.04, 0.14)})`; x.fillRect(0, y + rng.range(2, 60), S, rng.range(1, 3)); }
      x.fillStyle = 'rgba(28,16,8,0.85)'; x.fillRect(0, y, S, 4); x.fillStyle = 'rgba(255,225,180,0.25)'; x.fillRect(0, y + 4, S, 2);
      x.fillStyle = '#3c3a3a'; for (const nx of [16, 240]) { x.beginPath(); x.arc(nx, y + 34, 4, 0, 7); x.fill(); }
    }
    return toTexture(c);
  });
}

// Hologram scanline texture
export function scanlineTexture() {
  return cached('scan', () => {
    const c = makeCanvas(4, 64), x = c.getContext('2d');
    for (let y = 0; y < 64; y++) { const v = y % 4 < 2 ? 255 : 90; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, y, 4, 1); }
    return toTexture(c, { srgb: false });
  });
}

// Fog noise for haze cards (grayscale, tileable)
export function fogNoiseTexture() {
  return cached('fognoise', () => {
    const S = 256, c = makeCanvas(S, S), x = c.getContext('2d'), img = x.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
      const n = fbm(xx / S, y / S, { seed: 99, freq: 3, octaves: 5, gain: 0.55 });
      const v = clamp((n - 0.3) * 1.8, 0, 1) * 255, i = (y * S + xx) * 4;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    return toTexture(c, { srgb: false });
  });
}

// Crack decal with alpha (hero crack where the first flower grows)
export function crackDecalTexture(seed = 5) {
  // RGBA (lit by scene lights): pale chipped asphalt rim around a black fissure, so the crack reads
  // on the flower-lit wet ground instead of vanishing as black-on-black
  return cached('crackdecal2-' + seed, () => {
    const S = 512, rng = new RNG(seed), c = makeCanvas(S, S), x = c.getContext('2d');
    x.clearRect(0, 0, S, S); x.lineCap = 'round'; x.lineJoin = 'round';
    const lines = [];
    const walk = (px, py, a, n, w) => {
      let pts = [[px, py, w]];
      for (let i = 0; i < n; i++) {
        a += rng.range(-0.45, 0.45); px += Math.cos(a) * 9; py += Math.sin(a) * 9; pts.push([px, py, w]);
        if (rng.chance(0.12) && w > 1.2) { lines.push(pts); pts = [[px, py, w]]; walk(px, py, a + rng.sign() * rng.range(0.5, 1.2), Math.floor(n * 0.5), w * 0.55); }
        w *= 0.975;
      }
      lines.push(pts);
    };
    walk(S / 2, S / 2, 0, 26, 9); walk(S / 2, S / 2, Math.PI, 26, 9); walk(S / 2, S / 2, Math.PI / 2 + 0.3, 14, 5);
    const stroke = (style, extra, jitter) => {
      x.strokeStyle = style;
      for (const pts of lines) for (let i = 1; i < pts.length; i++) {
        x.lineWidth = pts[i][2] + extra + (jitter ? rng.range(-1, 2) : 0); x.beginPath(); x.moveTo(pts[i - 1][0], pts[i - 1][1]); x.lineTo(pts[i][0], pts[i][1]); x.stroke();
      }
    };
    stroke('rgba(16,15,14,0.6)', 5, true);     // chipped edge: darker than the wet asphalt, not chalk
    stroke('rgba(64,60,55,0.2)', 1.5, true);    // faint broken lip catching light
    stroke('rgba(4,3,3,0.97)', 0, false);       // the fissure
    // dark soil pocket where the flower grows
    const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, 30);
    g.addColorStop(0, 'rgba(6,4,3,0.95)'); g.addColorStop(1, 'rgba(6,4,3,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S);
    return toTexture(c, { srgb: true, repeat: false });
  });
}
