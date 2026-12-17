// Persistent checkpoint: light a beacon, reload, "Devam Et" resumes there. Usage: node tools/savetest.cjs
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error') logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
  const ok = (c, m) => console.log((c ? 'OK  ' : 'FAIL') + ' ' + m);
  await page.goto(`http://localhost:4173/?level=3&skip&q=low`, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.removeItem('soncicek.save.v1'));
  await page.waitForFunction(() => window.game && game.state === 'play', null, { timeout: 60000 });
  const before = await page.evaluate(() => {
    const g = game, V = g._THREE.Vector3, P = g.player;
    g.flowers.forEach((f) => (f.grow = 1));
    for (const f of g.flowers.filter((f) => f.pos.z > -55 && !f.t.goal)) { P.setPosition(f.pos.clone()); g.updatePlay(0.016, 0.016); }
    const e = g.enemies.find((e) => e.home.z > -50); const killedIdx = e.spawnIdx; e.damage(9999);
    g.score += 0; P.setPosition(new V(0, 0, -61), Math.PI); g.updatePlay(0.016, 0.016);
    return { got: g.flowersGot, killedIdx, score: g.score, run: JSON.parse(localStorage.getItem('soncicek.save.v1')).run };
  });
  ok(before.run && before.run.cp === 0 && before.run.flowers.length === before.got, 'checkpoint writes save.run ' + JSON.stringify({ cp: before.run?.cp, fl: before.run?.flowers.length, got: before.got, dead: before.run?.dead }));
  await page.goto(`http://localhost:4173/?q=low`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 60000 });
  const label = await page.evaluate(() => document.querySelector('#menu [data-act=continue]').textContent);
  ok(/kontrol noktası 1/.test(label), 'menu shows resume label: ' + label);
  await page.evaluate(() => document.querySelector('#menu [data-act=continue]').click());
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => { const g = game; return { state: g.state, lv: g.levelIdx, z: g.player.pos.z, got: g.flowersGot, score: g.score, hasKilled: g.enemies.some((e) => e.spawnIdx === 0), cpActive: g.checkpoints[0].active, n: g.enemies.length, total: g.def.enemies.length }; });
  console.log(JSON.stringify(after));
  ok(after.state === 'play' && after.lv === 2, 'resumed into level 3');
  ok(Math.abs(after.z - -60) < 2, 'at checkpoint 1 (z ' + after.z.toFixed(1) + ')');
  ok(after.got === before.got && after.score === before.score, 'flowers and score restored');
  ok(after.n === after.total - 1 && after.cpActive, 'killed robot stays gone, beacon lit');
  // retry clears the run
  await page.evaluate(() => game.retryLevel());
  await page.waitForTimeout(500);
  ok(!(await page.evaluate(() => JSON.parse(localStorage.getItem('soncicek.save.v1')).run)), 'restarting the level clears the checkpoint save');
  ok(!logs.length, 'no console errors');
  console.log(logs.slice(0, 10).join('\n'));
  await browser.close();
})();
