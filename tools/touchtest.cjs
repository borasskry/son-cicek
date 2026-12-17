// Touch controls smoke test: phone emulation, overlay auto-on, joystick moves the player, buttons fire actions.
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: 915, height: 412 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?level=1&skip', { waitUntil: 'load' });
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
  // settings: off hides overlay
  await p.evaluate(() => game.setSetting('touch', 'off'));
  const off = await p.evaluate(() => getComputedStyle(document.getElementById('touch')).display);
  console.log('off ->', off, off === 'none' ? 'OK' : 'FAIL');
  await p.evaluate(() => game.setSetting('touch', 'auto'));
  console.log('errors', errs.length ? errs : 'none');
  await b.close();
})();
