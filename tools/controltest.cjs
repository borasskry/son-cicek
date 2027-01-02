// Touch-control details (hold = heavy blow): short taps, camera from a button, run ring, dash buffer, aim assist, hold-to-punch, auto camera.
// Usage: node tools/controltest.cjs [url]
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: 915, height: 412 } });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low&skip&level=1', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play', null, { timeout: 90000 });
  // the test drives time itself: every frame below is one game.step
  await p.evaluate(() => { const g = game; g.loop = () => {}; for (const e of g.enemies) e.dispose(); g.enemies = []; window.run = (n, f) => { for (let i = 0; i < n; i++) { f && f(i); g.step(1 / 60); g.input.endFrame(); } }; run(30); });
  const cdp = await ctx.newCDPSession(p), T = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const at = (a) => p.evaluate((a) => { const r = document.querySelector(`#touch [data-action=${a}]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width]; }, a);
  const [jx, jy, jw] = await at('jump'), [ax, ay] = await at('attack');

  await T('touchStart', [jx, jy, 1]); await T('touchEnd');
  ok(await p.evaluate(() => { run(2); const v = !game.player.onGround; run(60); return v; }), 'a tap that starts and ends between two frames still jumps');
  await T('touchStart', [jx + jw / 2 + 6, jy, 1]); ok(await p.evaluate(() => !!game.input.touchBtn.jump), 'a thumb just off the button still presses it'); await T('touchEnd'); await p.evaluate(() => run(70));

  const y0 = await p.evaluate(() => game.camera.yaw);
  await T('touchStart', [ax, ay, 1]); for (let i = 1; i <= 8; i++) await T('touchMove', [ax - i * 9, ay, 1]);
  const y1 = await p.evaluate(() => { run(1); return game.camera.yaw; }); await T('touchEnd');
  ok(Math.abs(y1 - y0) > 0.15, `dragging from the punch button turns the camera (${(y1 - y0).toFixed(2)} rad)`); await p.evaluate(() => run(60));

  await T('touchStart', [110, 300, 1]); await T('touchMove', [110, 294, 1]); ok(await p.evaluate(() => game.input.touchMove.y === 0), 'dead zone ignores a resting thumb');
  await T('touchMove', [110, 250, 1]); const w = await p.evaluate(() => { run(60); return [game.player.sprinting, Math.hypot(game.player.vel.x, game.player.vel.z)]; });
  await T('touchMove', [110, 200, 1]); const r = await p.evaluate(() => { run(30); return [game.player.sprinting, Math.hypot(game.player.vel.x, game.player.vel.z)]; });
  ok(!w[0] && r[0] && r[1] > w[1] + 1, `pulling past the ring runs (${w[1].toFixed(1)} -> ${r[1].toFixed(1)} m/s)`);
  await p.screenshot({ path: process.argv[3] || '/tmp/controls.png' });
  await T('touchEnd'); ok(await p.evaluate(() => { run(20); return !game.player.sprinting && Math.hypot(game.player.vel.x, game.player.vel.z) < 0.3; }), 'letting go stops');

  ok(await p.evaluate(() => { const P = game.player, I = game.input; P.reset(); run(5); P.dashCd = 0.1; I.tap.dash = true; run(1); const a = P.dashT > 0; run(8); return !a && P.dashT > 0; }), 'a dash pressed just before the recharge fires when ready'); await p.evaluate(() => run(60));

  const V = `const g = game, P = g.player, V = g._THREE.Vector3; g.input.lastDevice = 'touch'; P.maxHp = P.hp = 1e5; for (const e of g.enemies) e.dispose(); const mk = (x, z) => { const e = new g._Enemy(g, 'hantal', P.pos.clone().add(new V(x, 0, z)), {}); e.update = () => {}; g.enemies.push(e); return e; }; g.enemies = [];`;
  ok(await p.evaluate(`(() => { ${V} P.yaw = Math.PI; g.camera.yaw = 0; let hit = false; for (const [x, z] of [[0, 4], [-4, 1], [4, 1]]) { g.enemies = []; mk(x, z); const d = g.combat.aimDirection(P, g.camera), l = Math.hypot(x, z); hit = hit || (d.x * x + d.z * z) / l > 0.9; } return hit; })()`), 'shots find a robot behind the camera view');
  ok(await p.evaluate(`(() => { ${V} const e = mk(0, -3.1), h = e.hp, z = P.pos.z; g.input.tap.attack = true; run(25); return e.hp < h && P.pos.z < z - 0.5; })()`), 'a punch steps in to a robot just out of reach');
  ok(await p.evaluate(`(() => { ${V} const e = mk(0, -1.3); e.hp = e.maxHp = 1e4; let n = 0; const o = P.startHeavy; P.startHeavy = function () { n++; return o.call(this); }; g.input.touchBtn.attack = true; run(40); const wait = P.chg > 0; g.input.touchBtn.attack = false; run(40); delete P.startHeavy; return wait && n === 1 && e.hp < 1e4 - 20; })()`), 'holding the button winds up one heavy blow');
  ok(await p.evaluate(`(() => { ${V} g.input.lastDevice = 'touch'; const y = g.camera.yaw; g.camera.idle = 5; for (let i = 0; i < 40; i++) { g.input.touchMove.y = -1; run(1); } g.input.touchMove.y = 0; const d = Math.abs(g.camera.yaw - y); return d < 0.5; })()`), 'running toward the camera does not spin it');
  await p.evaluate(() => { game.input.touchBtn.attack = true; game.input.touchMove.x = 1; window.dispatchEvent(new Event('blur')); });
  ok(await p.evaluate(() => !game.input.touchBtn.attack && game.input.touchMove.x === 0), 'switching apps releases every finger');
  ok(!errs.length, 'no console errors ' + errs.slice(0, 3).join(' | '));
  await b.close(); process.exit(bad ? 1 : 0);
})();
