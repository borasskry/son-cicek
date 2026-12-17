// Speedrun timer: on-screen timer toggle, best level time per difficulty, run total across levels,
// retry-from-results does not double count, checkpoint resume keeps the run total, full-game best.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  const ok = (name, v, extra) => { console.log((v ? 'OK   ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); if (!v) process.exitCode = 1; };
  const r = await p.evaluate(() => {
    const g = game, o = {};
    localStorage.removeItem('soncicek.times.v1'); g.speed.data = { best: {}, total: {} };
    g.setSetting('timer', true);
    g.newGame(); g.cutscene?.skip?.(); if (g.state !== 'play') g.beginPlay();
    for (let i = 0; i < 30; i++) g.step(1 / 30); // ~1 s of play
    const el = document.querySelector('.sr-timer');
    o.timerShown = !!el && el.classList.contains('on') && getComputedStyle(el).display !== 'none';
    o.timerText = el?.textContent;
    g.levelTime = 61.5; g.showResults();
    o.row1 = [...document.querySelectorAll('#levelEnd .le-rows > *')].map((x) => x.textContent).join('|').match(/Süre\|[^|]+/)?.[0];
    o.best1 = g.speed.best(1); o.carried1 = g.speed.carried;
    g.retryLevel(); o.afterRetry = g.speed.carried;          // replaying level 1 from results: back to 0
    g.levelTime = 55; g.showResults(); o.best1b = g.speed.best(1); o.carried1b = g.speed.carried;
    g.nextLevel(); g.cutscene?.skip?.(); o.carriedL2 = g.speed.carried; o.fromStart = g.speed.fromStart;
    g.levelTime = 12.25; g.saveRun(0); const run = JSON.parse(JSON.stringify(g.save.run));
    g.toMenu(); g.startLevel(1, { skipIntro: true, resume: run }); o.resumed = g.speed.carried; o.resumedTotal = +g.speed.total.toFixed(2);
    g.startLevel(2, { skipIntro: true }); o.chapterReset = g.speed.carried; o.chapterFromStart = g.speed.fromStart;
    // full run total on the final level
    g.speed.carried = 600; g.speed.fromStart = true; g.startLevel(4, { skipIntro: true }); g.speed.carried = 600; g.speed.fromStart = true;
    g.levelTime = 100; g.showResults();
    o.total = g.speed.data.total[g.levelDiff || 'normal'];
    o.totalRow = [...document.querySelectorAll('#levelEnd .le-rows > *')].map((x) => x.textContent).join('|').match(/Toplam süre[^|]*\|[^|]+/)?.[0];
    o.stored = JSON.parse(localStorage.getItem('soncicek.times.v1'));
    g.setSetting('timer', false); g.toMenu();
    return o;
  });
  ok('timer visible while playing', r.timerShown, r.timerText);
  ok('results row shows time + best', /1:01\.50/.test(r.row1 || ''), r.row1);
  ok('best level time stored', Math.abs(r.best1 - 61.5) < 0.01 && r.carried1 === 61.5);
  ok('retry from results does not double count', r.afterRetry === 0, r.afterRetry);
  ok('faster time becomes best', Math.abs(r.best1b - 55) < 0.01, r.best1b);
  ok('next level carries run time', r.carriedL2 === 55 && r.fromStart, { c: r.carriedL2, s: r.fromStart });
  ok('checkpoint resume keeps run total', r.resumed === 55 && r.resumedTotal === 67, { c: r.resumed, t: r.resumedTotal });
  ok('chapter select starts a fresh total', r.chapterReset === 0 && !r.chapterFromStart);
  ok('full-game best total', r.total === 700 && /11:40\.00/.test(r.totalRow || ''), r.totalRow);
  ok('persisted', !!r.stored?.best && Object.keys(r.stored.best).length >= 2, r.stored);
  // blocked storage must not break the game
  await p.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  const blocked = await p.evaluate(() => { game.startLevel(0, { skipIntro: true }); game.levelTime = 10; game.showResults(); return game.state; });
  ok('blocked storage still shows results', blocked === 'results');
  ok('no console errors', errs.length === 0, errs);
  await b.close();
})();
