// Achievements: hooks unlock, persistence survives reload, corrupt/blocked storage does not crash, menu panel lists them.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const url = (process.argv[2] || 'http://localhost:4173/') + '?q=low';
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  const r = await p.evaluate(() => {
    const out = {};
    game.ach.reset();
    game.startLevel(0, { skipIntro: true });
    game.foundSynergy('storm'); game.foundSynergy('bolt'); out.syn2 = game.ach.has('rezonans');
    game.foundSynergy('gale'); out.syn3 = game.ach.has('rezonans');
    for (let i = 0; i < 25; i++) game.addCombo ? game.addCombo(1) : null;
    out.comboFn = typeof game.addCombo;
    // level end with no damage, all flowers
    game.damageTaken = 0; game.flowersGot = game.flowersTotal; game.deaths = 0;
    game.showResults();
    out.kusursuz = game.ach.has('kusursuz'); out.bahcivan = game.ach.has('bahcivan'); out.paslanmaz = game.ach.has('paslanmaz');
    out.count = game.ach.count;
    return out;
  });
  console.log(JSON.stringify(r));
  await p.waitForTimeout(600);
  await p.screenshot({ path: '/tmp/claude-0/s/569045002552/scratchpad/achpop.png' });
  // persistence
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  const c2 = await p.evaluate(() => game.ach.count);
  console.log('after reload count', c2, c2 === r.count ? 'OK' : 'FAIL');
  await p.evaluate(() => document.querySelector('#menu [data-act=achievements]').click());
  await p.waitForTimeout(500);
  await p.screenshot({ path: '/tmp/claude-0/s/569045002552/scratchpad/achpanel.png' });
  // corrupt storage
  await p.evaluate(() => { localStorage.setItem('soncicek.ach.v1', '{broken'); localStorage.setItem('soncicek.save.v1', 'null'); localStorage.setItem('soncicek.settings.v1', '[1,2'); });
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  console.log('corrupt storage ok, count', await p.evaluate(() => game.ach.count));
  // blocked storage
  const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errs.push('p2 ' + e.message));
  await p2.addInitScript(() => { const bad = () => { throw new Error('blocked'); }; Object.defineProperty(window, 'localStorage', { get: () => ({ getItem: bad, setItem: bad, removeItem: bad }) }); });
  await p2.goto(url, { waitUntil: 'load' });
  await p2.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  const ok2 = await p2.evaluate(() => { game.ach.unlock('kombo'); game.writeSave(); game.setSetting('fps', true); return game.ach.has('kombo'); });
  console.log('blocked storage ok', ok2 ? 'OK' : 'FAIL');
  console.log('errors', errs.length ? errs : 'none');
  await b.close();
})();
