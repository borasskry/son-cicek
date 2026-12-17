// Difficulty test: for each preset, load every level and check checkpoint count, player HP, enemy HP, damage scaling.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 800, height: 450 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  const out = await p.evaluate(async () => {
    const res = [];
    for (const d of ['kolay', 'normal', 'zor']) {
      game.save.difficulty = d;
      for (let i = 0; i < game.levels.length; i++) {
        game.startLevel(i, { skipIntro: true });
        const P = game.player, e = game.enemies[0];
        const hp0 = P.hp; P.invuln = 0; P.shield = 0; P.damage(20, null); const took = hp0 - P.hp; P.hp = P.maxHp; P.dead = false;
        res.push({ d, lvl: i + 1, cps: game.checkpoints.map((c) => Math.round(c.z)).join(','), maxHp: P.maxHp, took, enemyHp: e ? Math.round(e.maxHp) + ' ' + e.type : '-', boss: game.boss ? game.boss.maxHp : '' });
      }
    }
    return res;
  });
  for (const r of out) console.log(JSON.stringify(r));
  // resume keeps the run's difficulty
  const rs = await p.evaluate(() => {
    game.save.difficulty = 'kolay'; game.startLevel(0, { skipIntro: true });
    game.player.pos.z = game.checkpoints[1].z - 1; for (let i = 0; i < 3; i++) game.updatePlay ? 0 : 0;
    game.saveRun(1); const run = { ...game.save.run };
    game.save.difficulty = 'zor'; game.toMenu(); game.continueGame();
    return { runDiff: run.diff, levelDiff: game.levelDiff, cps: game.checkpoints.length, active: game.checkpoints.filter((c) => c.active).length, maxHp: game.player.maxHp };
  });
  console.log('resume', JSON.stringify(rs), rs.levelDiff === 'kolay' && rs.active === 2 ? 'OK' : 'FAIL');
  console.log('errors', errs.length ? errs : 'none');
  await b.close();
})();
