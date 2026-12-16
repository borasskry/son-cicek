// node tools/enemyshot.cjs out.png [level] [q] — close-up of enemies in front of the player
const { chromium } = require('playwright');
(async () => {
  const [out, level = '0', q = 'high'] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = []; page.on('pageerror', (e) => logs.push('PAGEERR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); });
  await page.goto(`http://localhost:4173/?q=${q}`, { waitUntil: 'load' });
  await page.waitForTimeout(6000);
  await page.evaluate((l) => game.startLevel(+l, { skipIntro: true }), level);
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    const T = game._THREE, P = game.player;
    // line up one of each type 3.5 m ahead of the player, facing the camera
    const types = ['hantal', 'cakal', 'gozcu'];
    const live = game.enemies.filter((e) => e.alive);
    types.forEach((ty, i) => {
      const e = live.find((x) => x.type === ty && !x._used) || live.find((x) => !x._used); if (!e) return; e._used = true;
      e.pos.set(P.pos.x - 1.6 + i * 1.6, P.pos.y, P.pos.z - 3.2); e.yaw = 0; e.update = function (dt) { this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; this.anim.update(dt, { speed: 0, onGround: true }); };
    });
    for (const e of live) if (!e._used) { e.root.visible = false; e.alive = false; }
  });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: out });
  console.log(logs.join('\n'));
  await browser.close();
})();
