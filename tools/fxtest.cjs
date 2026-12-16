const { chromium } = require('playwright');
(async () => {
  const [out, q = 'high'] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = []; page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); }); page.on('pageerror', (e) => logs.push('PAGEERR ' + e.message));
  await page.goto(`http://localhost:4173/?q=${q}`, { waitUntil: 'load' });
  await page.waitForTimeout(6000);
  await page.evaluate(() => game.startLevel(0, { skipIntro: true }));
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => {
    const T = game._THREE, p = game.player.pos;
    const b = new T.Box3().setFromObject(game.player.rig.root);
    const s = new T.Vector3(p.x + 1.2, p.y + 2.2, p.z - 2.5);
    game.ambientSpark(s, 1.4);
    game.sparks.burst(new T.Vector3(p.x - 1, p.y + 0.9, p.z - 2), new T.Vector3(0.3, 0.6, 0.6), new T.Color(2, 1.3, 0.5), 30, 8);
    return { h: b.max.y - p.y, splashN: game.splashes.p.n, sparks: game.sparks.n, lev: game.level.sparkers.length };
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: out });
  console.log(JSON.stringify(info), await page.evaluate(() => [game.splashes.p.n, game.sparks.n]));
  console.log(logs.join('\n'));
  await browser.close();
})();
