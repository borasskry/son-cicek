// Open-world save, continue, death and HUD check. Usage: node tools/worldsave.cjs [url] [screenshot dir]
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:4173/', dir = process.argv[3];
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n, x === '' ? '' : JSON.stringify(x)); };
  const boot = async () => { await p.goto(url + '?q=low', { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 90000 });
    await p.evaluate(() => { const g = game; g._step = g.step.bind(g); window.run = (s) => { for (let i = 0; i < s * 30; i++) { if (g.state === 'cine') g.cutscene?.skip(); g._step(1 / 30); } }; window.at = (x, z, y = 0.2) => { g.player.setPosition(new g._THREE.Vector3(x, y, z)); run(0.1); }; window.sv = () => JSON.parse(localStorage.getItem('soncicek.save.v1')); }); };
  await p.addInitScript(() => { if (!localStorage.getItem('soncicek.save.v1')) localStorage.setItem('soncicek.save.v1', JSON.stringify({ run: { level: 2, cp: 0, flowers: [0], dead: [], score: 10 }, best: {}, notes: [], unlocked: 2 })); });
  await boot();
  ok('a checkpoint from the old corridors is dropped', await p.evaluate(() => { const g = game, r = !g.save.run; g.continueGame(); return r && g.levelIdx === g.cityIdx; }));
  const a = await p.evaluate(() => {
    const g = game; g.newGame(); run(1); g.player.damage = () => {};
    const y = g.world.yards.find((q) => q.key === 'canal'); at(y.x, y.z + y.rz - 4); run(0.3); const locked = y.locked, walls = g.arenaWalls.length;
    for (const e of y.enemies) e.damage(1e5); run(1.5); const freed = y.cleared && !y.locked;
    at(y.kok.pos.x, y.kok.pos.z); run(1.5); const sec = g.secrets[3];
    at(sec.flower.pos.x, sec.flower.pos.z, sec.flower.pos.y); run(1); const secrets = g.secretGot;
    const bc = g.checkpoints[2]; at(bc.root.position.x + 2, bc.z, bc.root.position.y + 0.1); run(0.5); g.world.setTarget('roofs'); g.saveRun();
    return { state: g.state, locked, walls, freed, taken: y.taken, secrets, cp: g.world.cpIdx, lit: bc.active, flowers: g.flowersGot, score: g.score, enemies: g.enemies.filter((e) => !e.dead).length, card: document.querySelector('#levelEnd').classList.contains('show') };
  });
  ok('a yard locks on entry and opens when its guards fall', a.locked && a.walls === 4 && a.freed, a); ok('root flower taken, play goes on with no results screen', a.taken && a.state === 'play' && !a.card);
  ok('beacon lit and remembered', a.lit && a.cp === 2); ok('secret flower counted', a.secrets === 1, a.secrets);
  await boot();
  ok('menu offers to continue', await p.evaluate(() => { const e = document.querySelector('#menu [data-act=continue]'); return getComputedStyle(e).display !== 'none' && e.textContent; }), await p.evaluate(() => document.querySelector('#menu [data-act=continue]').textContent));
  const c = await p.evaluate(() => { const g = game; g.continueGame(); run(0.5); const y = g.world.yards.find((q) => q.key === 'canal'), bp = g.checkpoints[2].root.position; return { state: g.state, taken: g.world.taken, canal: y.taken, goal: g.world.goal, near: +Math.hypot(bp.x - g.player.pos.x, bp.z - g.player.pos.z).toFixed(1), flowers: g.flowersGot, score: g.score, secrets: g.secretGot, enemies: g.enemies.filter((e) => !e.dead).length }; });
  ok('continue restores place, flowers, score, target, kills', c.taken === 1 && c.canal && c.near < 3 && c.goal === 'roofs' && c.flowers === a.flowers && c.score === a.score && c.enemies === a.enemies && c.secrets === a.secrets, c);
  const d = await p.evaluate(() => { const g = game; at(40, 0); g.player.invuln = 0; g.player.shield = 0; g.player.damage(9999, g.player.pos.clone()); run(6); const bp = g.checkpoints[2].root.position; return { state: g.state, hp: g.player.hp, near: +Math.hypot(bp.x - g.player.pos.x, bp.z - g.player.pos.z).toFixed(1), taken: g.world.taken }; });
  ok('after a fall PAS-7 wakes at the last beacon', d.state === 'play' && d.hp > 50 && d.near < 3 && d.taken === 1, d);
  const e = await p.evaluate(() => { const g = game; for (const y of g.world.yards) if (!y.taken) { for (const q of y.enemies) q.damage(1e5); run(0.5); at(y.kok.pos.x, y.kok.pos.z, y.kok.pos.y + 0.1); run(1.5); }
    const t = g.world.taken, goal = g.world.goal; at(0, 20); run(2); const act = g.boss.active, cp = g.checkpoints[g.world.cpIdx].root.position; const r = { t, goal, act, cp: [cp.x, cp.z] }; g.player.hp = 1; g.player.invuln = 0; g.player.damage(9999, g.player.pos.clone()); run(4.5); return { ...r, state: g.state, again: [g.player.pos.x, g.player.pos.z].map(Math.round), boss: g.boss.hp === g.boss.maxHp }; });
  ok('four flowers wake the boss; a defeat restarts at the square', e.t === 4 && e.goal === 'plaza' && e.act && e.state === 'play' && Math.hypot(...e.again) < 40, e);
  const r = await p.evaluate(() => { game.pause(); const q = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom].map(Math.round); }; return { pause: q('#pause'), map: q('.fullmap canvas'), btn: q('.fm-next') }; });
  ok('pause map fits the phone screen', r.pause[3] === 390 && r.map[1] >= 0 && r.btn[3] <= 390, r);
  if (dir) { await p.waitForTimeout(600); await p.screenshot({ path: dir + '/pause.png' }); await p.evaluate(() => { game.resume(); game.toMenu(); game.newGame(); run(1); game.player.damage = () => {}; at(72, 76, 12.5); run(1); const y = game.world.yards.find((q) => q.key === 'roofs'); at(y.x, y.z + 2, y.y + 0.1); run(5); }); await p.waitForTimeout(1500); await p.screenshot({ path: dir + '/wall.png' }); }
  ok('no console errors', !errs.length, errs); process.exitCode = bad ? 1 : 0; await b.close();
})();
