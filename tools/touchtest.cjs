// Touch controls smoke test: phone emulation, overlay auto-on, joystick moves the player, buttons fire actions.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: 915, height: 412 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low&skip&level=' + (process.argv[4] || 1), { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'play', null, { timeout: 90000 });
  const on = await p.evaluate(() => ({ cls: document.getElementById('touch').className, vis: getComputedStyle(document.getElementById('touch')).display }));
  console.log('overlay', JSON.stringify(on));
  if (!/on/.test(on.cls) || on.vis === 'none') console.log('FAIL overlay not visible');
  const cdp = await ctx.newCDPSession(p);
  const z0 = await p.evaluate(() => game.player.pos.z);
  // drag the joystick upward (forward)
  const pt = (x, y, id = 0) => ({ x, y, id });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(100, 300)] });
  for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(100, 300 - i * 10)] }); }
  const mv = await p.evaluate(() => ({ ...game.input.touchMove }));
  console.log('touchMove', JSON.stringify(mv));
  await p.waitForTimeout(2500);
  const z1 = await p.evaluate(() => game.player.pos.z);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  console.log('moved dz', (z1 - z0).toFixed(2), Math.abs(z1 - z0) > 0.2 ? 'OK' : 'FAIL');
  // buttons
  for (const a of ['jump', 'attack', 'dash']) {
    const r = await p.evaluate((a) => { const e = document.querySelector(`#touch [data-action=${a}]`).getBoundingClientRect(); return { x: e.x + e.width / 2, y: e.y + e.height / 2 }; }, a);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(r.x, r.y, 1)] });
    const held = await p.evaluate((a) => game.input.touchBtn[a], a);
    await p.waitForTimeout(120);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    console.log('button', a, held ? 'OK' : 'FAIL');
  }
  await p.waitForTimeout(400);
  await p.screenshot({ path: process.argv[3] || '/tmp/touch.png' });
  // pause via the II button, then the pause menu must be tappable (overlay must not cover it)
  const pr = await p.evaluate(() => { const e = document.querySelector('#touch .tb[data-action=pause]').getBoundingClientRect(); return { x: e.x + e.width / 2, y: e.y + e.height / 2 }; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(pr.x, pr.y, 3)] });
  await p.waitForFunction(() => game.state === 'paused', null, { timeout: 20000 }).catch(() => {});
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const ps = await p.evaluate(() => { const b = document.querySelector('#pause [data-act=resume]').getBoundingClientRect(); const x = b.x + b.width / 2, y = b.y + b.height / 2; const top = document.elementFromPoint(x, y); return { state: game.state, x, y, top: top && (top.closest('button')?.dataset.act || top.id || top.className) }; });
  console.log('pause menu', JSON.stringify(ps), ps.state === 'paused' && ps.top === 'resume' ? 'OK' : 'FAIL');
  await p.touchscreen.tap(ps.x, ps.y);
  await p.waitForTimeout(500);
  const st = await p.evaluate(() => game.state);
  console.log('resume by tap', st, st === 'play' ? 'OK' : 'FAIL');
  // note panel close button reachable
  await p.evaluate(() => game.openNote(game.level.def.notes[0]));
  await p.waitForTimeout(300);
  const nb = await p.evaluate(() => { const b = document.querySelector('#note [data-act=closeNote]'); if (!b) return null; const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: top?.closest('button')?.dataset.act }; });
  if (nb) { await p.touchscreen.tap(nb.x, nb.y); await p.waitForTimeout(400); }
  const ns = await p.evaluate(() => game.state);
  console.log('note close by tap', JSON.stringify(nb), ns, ns === 'play' ? 'OK' : 'FAIL');
  // settings: off hides overlay
  await p.evaluate(() => game.setSetting('touch', 'off'));
  const off = await p.evaluate(() => getComputedStyle(document.getElementById('touch')).display);
  console.log('off ->', off, off === 'none' ? 'OK' : 'FAIL');
  await p.evaluate(() => game.setSetting('touch', 'auto'));
  console.log('errors', errs.length ? errs : 'none');
  await b.close();
})();
