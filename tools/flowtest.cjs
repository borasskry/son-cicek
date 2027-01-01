// Seamless flow: finishing a part shows no results screen; the game fades into the next part by itself,
// the HUD score carries on, progress is saved, and the finale leads to the credits.
// Usage: node tools/flowtest.cjs [url] [screenshot dir]
const { chromium } = require('playwright');
const dir = process.argv[3];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 844, height: 390 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 90000 });
  const ok = (n, v, x) => { console.log((v ? 'OK   ' : 'FAIL ') + n, x !== undefined ? JSON.stringify(x) : ''); if (!v) process.exitCode = 1; };
  const shot = async (n) => { if (dir) await p.screenshot({ path: `${dir}/flow-${n}.png` }); };
  await p.evaluate(() => {
    localStorage.removeItem('soncicek.save.v1'); game.newGame(); game.cutscene?.skip();
    window.__seen = []; new MutationObserver(() => { if (getComputedStyle(document.getElementById('levelEnd')).display !== 'none') __seen.push(game.levelIdx); }).observe(document.getElementById('levelEnd'), { attributes: true });
  });
  let carried = 0;
  for (let lv = 0; lv < 4; lv++) {
    // real path: clear the arena, walk onto the goal flower, let the loop do the rest
    const score = await p.evaluate(() => {
      const g = game; for (const e of g.enemies) e.dispose(); g.enemies = []; g.arena.enemies = []; g.arena.cleared = true; g.score = 1000;
      const k = g.flowers.find((f) => f.t.goal); k.grow = 1; g.player.setPosition(k.pos.clone()); g.updatePlay(0.016, 0.016); return g.score;
    });
    carried += score;
    await p.waitForFunction(() => game.cutscene && !game.cutscene.done, null, { timeout: 30000 });
    if (lv === 0) await shot('1-outro');
    await p.evaluate(() => game.cutscene.skip());
    if (lv === 0) { await p.waitForFunction(() => document.getElementById('fade').classList.contains('on')); await shot('2-fade'); }
    await p.waitForFunction((n) => game.levelIdx === n, lv + 1, { timeout: 60000 });
    await p.waitForFunction(() => !document.getElementById('fade').classList.contains('on'), null, { timeout: 30000 });
    await p.waitForTimeout(900);
    if (lv === 0) await shot('3-next-intro');
    await p.evaluate(() => game.cutscene?.skip());
    await p.waitForTimeout(1500);
    const s = await p.evaluate(() => ({ state: game.state, lv: game.levelIdx, carry: game.scoreCarry, hud: document.querySelector('.score b').textContent, unlocked: game.save.unlocked, last: game.save.lastLevel, fade: getComputedStyle(document.getElementById('fade')).opacity }));
    if (lv === 0) await shot('4-next-play');
    ok(`part ${lv + 1} flows into ${lv + 2}`, s.state === 'play' && s.lv === lv + 1 && s.carry === carried && s.unlocked === lv + 1 && s.last === lv + 1 && +s.fade === 0, s);
  }
  // checkpoint resume keeps the carried score; going to the menu and starting fresh drops it
  const r = await p.evaluate(() => { game.saveRun(0); game.toMenu(); const m = game.scoreCarry; game.continueGame(); return { m, c: game.scoreCarry, lv: game.levelIdx }; });
  ok('checkpoint resume keeps the score', r.m === 0 && r.c === carried && r.lv === 4, r);
  await p.evaluate(() => { game.boss.active = true; game.boss.dead = true; game.levelComplete(); });
  await p.waitForTimeout(500); await p.evaluate(() => game.cutscene.skip()); await p.waitForTimeout(1200);
  const f = await p.evaluate(() => ({ state: game.state, roll: document.getElementById('roll').classList.contains('on'), seen: __seen }));
  await shot('5-credits');
  ok('finale goes to the credits', f.state === 'roll' && f.roll, f);
  await p.evaluate(() => game.endRoll());
  ok('credits lead to the menu', await p.evaluate(() => game.state === 'menu'));
  ok('results screen never appeared', f.seen.length === 0, f.seen);
  ok('no console errors', errs.length === 0, errs);
  await b.close();
})();
