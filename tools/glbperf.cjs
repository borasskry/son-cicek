// Phone-ish cost of GLB characters vs the procedural robots: Pixel 7 emulation, the phone default
// quality (medium), CPU throttled 4× through CDP. Per variant: GLB load time, simulation ms per tick
// (game.step: AI + AnimationMixer — the CPU part a phone actually pays), full frame ms (step + render;
// SwiftShader renders on the CPU here, so only the ratio between variants means anything), draw calls,
// triangles, GPU geometries / textures.
// usage: node tools/glbperf.cjs [url] [level=1]
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:4173/';
const level = +(process.argv[3] || 1);
const ALL = 'pas7=robot-expressive&cakal=robot-expressive&hantal=robot-expressive&gozcu=robot-expressive&siper=robot-expressive&kolos=robot-expressive';
const VARIANTS = [['prosedürel', ''], ['PAS-7 GLB', 'pas7=robot-expressive'], ['tüm karakterler GLB', ALL]];
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const rows = [];
  for (const [name, q] of VARIANTS) {
    const ctx = await b.newContext({ ...devices['Pixel 7'] });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    const cdp = await ctx.newCDPSession(p);
    await p.goto(url + '?q=medium' + (q ? '&' + q : ''), { waitUntil: 'load' });
    await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 180000 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const r = await p.evaluate(async (lv) => {
      const g = game, R = g.renderer.renderer;
      g.startLevel(lv - 1, { skipIntro: true });
      // walk into the first enemies so they are awake and animating
      for (let t = 0; t < 3; t += 1 / 30) { g.input.keys = { up: true }; g.step(1 / 30); if (g.state === 'cine') g.cutscene?.skip(); }
      g.input.keys = {};
      for (const e of g.enemies) if (e.alive) { e.pos.set(g.player.pos.x + (Math.random() - 0.5) * 6, e.pos.y, g.player.pos.z - 3 - Math.random() * 5); e.sync?.(); }
      g.player.invuln = 999;
      const N = 90; let t0 = performance.now();
      for (let i = 0; i < N; i++) { g.input.keys = { attack: i % 12 < 2, left: i % 40 < 20, right: i % 40 >= 20 }; g.step(1 / 30); }
      const stepMs = (performance.now() - t0) / N;
      R.info.autoReset = false; R.info.reset();
      const F = 30; t0 = performance.now();
      for (let i = 0; i < F; i++) { g.step(1 / 30); g.renderer.render(1 / 30, g.time); }
      const frameMs = (performance.now() - t0) / F;
      const out = { stepMs: +stepMs.toFixed(2), frameMs: Math.round(frameMs), calls: Math.round(R.info.render.calls / F), tris: Math.round(R.info.render.triangles / F), geos: R.info.memory.geometries, tex: R.info.memory.textures, glbEnemies: g.enemies.filter((e) => e.glb).length, enemies: g.enemies.length, load: Object.fromEntries(Object.entries(g.models || {}).map(([k, v]) => [k, v.ms])) };
      R.info.autoReset = true; g.input.keys = {};
      return out;
    }, level);
    rows.push({ name, ...r, errors: errs.length });
    await ctx.close();
  }
  await b.close();
  console.log(`Bölüm ${level}, Pixel 7 emülasyonu, kalite Orta, CPU 4× yavaş (SwiftShader: kare süresi yalnız göreli)`);
  for (const r of rows) console.log(JSON.stringify(r));
})();
