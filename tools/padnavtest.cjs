// Gamepad menu navigation: settings selects / sliders / checkboxes are reachable and changeable with a (stubbed) gamepad.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => {
    const btns = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    window.__pad = { connected: true, id: 'stub', index: 0, axes: [0, 0, 0, 0], buttons: btns, mapping: 'standard' };
    // a "tap" is held for exactly one poll (headless frames can take seconds after a quality change)
    navigator.getGamepads = () => {
      const snap = { ...window.__pad, buttons: window.__pad.buttons.map((x) => ({ ...x })) };
      if (window.__tap != null) { window.__pad.buttons[window.__tap].pressed = false; window.__tap = null; }
      return [snap];
    };
  });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  // press a pad button until cond() holds, then release
  const press = async (i, cond, arg) => {
    await p.evaluate((i) => { __pad.buttons[i].pressed = true; window.__tap = i; }, i);
    await p.waitForFunction(cond, arg, { timeout: 20000 });
    await p.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
  };
  const state = () => p.evaluate(() => { const u = game.ui, c = u.buttons()[u._focusIdx || 0]; return { cur: u.current, idx: u._focusIdx || 0, set: c?.dataset.set || null, act: c?.dataset.act || null }; });
  const ok = (name, v, extra) => { console.log((v ? 'OK   ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); if (!v) process.exitCode = 1; };
  // walk the main menu down to Ayarlar and open it
  for (let n = 0; n < 12; n++) {
    const s = await state(); if (s.act === 'settings') break;
    await press(13, (i) => (game.ui._focusIdx || 0) !== i, s.idx).catch(() => {});
  }
  ok('focus reached Ayarlar', (await state()).act === 'settings');
  await press(0, () => game.ui.current === 'settings');
  let s = await state(); ok('settings opens on first control', s.set === 'quality', s);
  await p.evaluate(() => { window.__calls = []; const o = game.ui.adjust.bind(game.ui); game.ui.adjust = (i, d) => { __calls.push([i.dataset.set, d, performance.now() | 0]); o(i, d); }; });
  const q0 = await p.evaluate(() => game.settings.quality);
  await press(15, (q) => game.settings.quality !== q, q0);
  const q1 = await p.evaluate(() => game.settings.quality);
  ok('right changes select', q1 !== q0, { q0, q1, calls: await p.evaluate(() => __calls) });
  await press(14, (q) => game.settings.quality === q, q0);
  ok('left changes it back', (await p.evaluate(() => game.settings.quality)) === q0);
  // down to master volume slider
  while ((await state()).set !== 'master') await press(13, (i) => game.ui._focusIdx !== i, (await state()).idx);
  const m0 = await p.evaluate(() => game.settings.master);
  await press(14, (m) => game.settings.master !== m, m0);
  const m1 = await p.evaluate(() => game.settings.master);
  ok('left lowers slider', m1 < m0, { m0, m1 });
  // down to a checkbox, toggle with A
  while ((await state()).set !== 'shake') await press(13, (i) => game.ui._focusIdx !== i, (await state()).idx);
  const sh0 = await p.evaluate(() => game.settings.shake);
  await press(0, (v) => game.settings.shake !== v, sh0);
  ok('A toggles checkbox', (await p.evaluate(() => game.settings.shake)) !== sh0);
  const lbl = await p.evaluate(() => document.querySelector('#settings label.focus')?.textContent.trim());
  ok('focused row highlighted', /sarsıntı/.test(lbl || ''), lbl);
  // last stop is Geri, A goes back
  while ((await state()).act !== 'back') await press(13, (i) => game.ui._focusIdx !== i, (await state()).idx);
  await press(0, () => game.ui.current === 'menu');
  ok('Geri returns to menu', true);
  ok('no console errors', errs.length === 0, errs);
  await b.close();
})();
