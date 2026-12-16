// Draw calls / triangles for one full frame (incl. reflection + post) per level & quality.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  for (const L of (process.argv[2] || '1,2,3,4,5').split(',')) {
    await page.goto(`http://localhost:4173/?level=${L}&skip&q=${process.argv[3] || 'medium'}`, { waitUntil: 'load' });
    await page.waitForTimeout(8000);
    const r = await page.evaluate(async () => {
      const R = game.renderer.renderer; R.info.autoReset = false; R.info.reset();
      const t0 = performance.now(); let n = 0;
      await new Promise((res) => { const f = () => { n++; if (n < 10) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      const dt = (performance.now() - t0) / 10;
      const out = { calls: Math.round(R.info.render.calls / 10), tris: Math.round(R.info.render.triangles / 10), ms: dt.toFixed(0), lights: game.pool.slots?.length, objs: 0 };
      game.scene.traverse(() => out.objs++);
      R.info.autoReset = true; return out;
    });
    console.log('L' + L, JSON.stringify(r));
  }
  await browser.close();
})();
