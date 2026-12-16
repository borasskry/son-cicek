// Usage: node tools/shot.cjs <url> <out.png> [waitMs] [w] [h] [jsBeforeShot]
const { chromium } = require('playwright');
(async () => {
  const [url, out, wait = '6000', w = '1280', h = '720', js = ''] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(+wait);
  if (js) { await page.evaluate(js); await page.waitForTimeout(2500); }
  await page.screenshot({ path: out });
  const info = await page.evaluate(() => { const g = window.game; if (!g) return null; const r = g.renderer.renderer.info; return { state: g.state, calls: r.render.calls, tris: r.render.triangles, geos: r.memory.geometries, tex: r.memory.textures, progs: r.programs?.length }; });
  console.log(JSON.stringify(info));
  console.log(logs.slice(0, 30).join('\n'));
  await browser.close();
})();
