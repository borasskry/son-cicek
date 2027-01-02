// Brightness check in the real play camera at phone size: for several spots per level it measures the
// rendered frame's sRGB luminance (mean, share of near-black pixels) and optionally saves screenshots.
// Usage: node tools/lighttest.cjs [levels=1,2,3,4,5, 6 = the open city] [quality=medium] [screenshot dir] [url]
const { chromium } = require('playwright');
const [levels = '1,2,3,4,5', q = 'medium', dir = '', url = 'http://localhost:4173/'] = process.argv.slice(2);
const MIN_MEAN = 62, MIN_PLANT = 42, MAX_DARK = 0.22; // out of 255; share of pixels under 20/255
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 844, height: 390 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const scratch = await b.newPage(); // decodes screenshots
  for (const L of levels.split(',')) {
    await p.goto(`${url}?level=${L}&skip&q=${q}`, { waitUntil: 'load' });
    await p.waitForFunction(() => window.game && game.state === 'play', null, { timeout: 120000 });
    const len = await p.evaluate(() => { for (const e of game.enemies) e.dispose(); game.enemies = []; game.player.takeDamage = () => {}; document.querySelectorAll('#touch,#hud').forEach((e) => { e.style.visibility = 'hidden'; }); return game.def.length || 100; });
    for (const f of L === '6' ? ['market', 'canal', 'factory', 'roofs', 'garden', 'plaza', 'plant'] : [0.02, 0.3, 0.55, 0.8]) {
      await p.evaluate(({ f, len }) => {
        const g = game, pl = g.player, z = -len * f;
        if (g.world && f === 'plant') { const m = g.world.yards.find((y) => y.key === 'factory').mission; pl.setPosition(pl.pos.clone().set(126, 0.2, -72)); g.camera.yaw = Math.PI * 1.5; g.step(0.05); while (g.state === 'cine') { g.cutscene?.skip(); g.step(0.05); } g.camera.snap(pl.pos, Math.PI * 1.5); void m; return; } // the blacked-out power station
        if (g.world) { const c = g.checkpoints.find((q) => q.def.district === f), q = c.root.position, yaw = Math.atan2(-q.x, -q.z); pl.setPosition(pl.pos.clone().set(q.x - 1.5, q.y + 0.05, q.z)); pl.yaw = yaw; g.camera.yaw = yaw + Math.PI; g.camera.snap(pl.pos, yaw + Math.PI); g.boss = null; return; }
        // nearest checkpoint/flower gives a walkable spot on every layout
        const spots = [...(g.def.checkpoints || []), ...(g.def.flowers || [])].map((s) => ({ x: s.x, z: s.z, y: s.y || 0 }));
        const s = f < 0.05 ? (g.def.start || { x: 0, y: 0, z: 2 }) : spots.sort((a, b) => Math.abs(a.z - z) - Math.abs(b.z - z))[0];
        pl.setPosition(pl.pos.clone().set(s.x, (s.y || 0) + 0.05, (s.z ?? 2) + 1.2)); pl.yaw = Math.PI; g.camera.snap(pl.pos, 0); g.def = { ...g.def, cineTriggers: [] }; if (g.boss) { g.boss.activate = () => {}; }
      }, { f, len });
      await p.waitForTimeout(1800);
      const png = (await p.screenshot(dir ? { path: `${dir}/L${L}-${f}.png` } : {})).toString('base64');
      const r = await scratch.evaluate(async (d) => {
        const im = new Image(); im.src = 'data:image/png;base64,' + d; await im.decode();
        const c = document.createElement('canvas'); c.width = 211; c.height = 98; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 211, 98);
        const a = x.getImageData(0, 0, 211, 98).data; const v = []; for (let i = 0; i < a.length; i += 4) v.push(0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2]);
        v.sort((m, n) => m - n); return { mean: +(v.reduce((m, n) => m + n, 0) / v.length).toFixed(1), median: +v[v.length >> 1].toFixed(1), dark: +(v.filter((n) => n < 20).length / v.length).toFixed(2), blown: +(v.filter((n) => n > 245).length / v.length).toFixed(3) };
      }, png);
      const ok = r.mean >= (f === 'plant' ? MIN_PLANT : MIN_MEAN) && r.dark <= MAX_DARK && r.blown < 0.03; if (!ok) process.exitCode = 1;
      console.log(ok ? 'OK  ' : 'FAIL', `L${L}@${f}`, JSON.stringify(r));
    }
  }
  console.log('errors', errs.length ? errs : 'none'); if (errs.length) process.exitCode = 1;
  await b.close();
})();
