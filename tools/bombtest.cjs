// Flower bombs: golden flowers only as the sealed Kök Çiçeği, every colour gives its bomb, each blast does its job,
// inventory survives a save, touch button throws and chips select. Usage: node tools/bombtest.cjs [url] [shotDir]
const { chromium, devices } = require('playwright');
(async () => {
  const url = process.argv[2] || 'http://localhost:4173/', dir = process.argv[3];
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: 915, height: 412 }, deviceScaleFactor: 1 }), p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'OK  ' : 'FAIL', n, x === '' ? '' : JSON.stringify(x)); };
  await p.goto(url + '?q=' + (dir ? 'medium' : 'low'), { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 90000 });
  if (dir) { await p.waitForTimeout(2500); await p.screenshot({ path: `${dir}/menu.png` }); }
  await p.evaluate(() => {
    const g = game; g.continueGame(); g._loop = g.loop; g.loop = () => {};
    window.T = {
      step(sec, until) { for (let t = 0; t < sec; t += 1 / 60) { if (g.state === 'cine') g.cutscene?.skip(); g.step(1 / 60); g.input.endFrame(); if (until?.()) return t; } return sec; },
      // fresh robots in front of PAS-7 on the open plaza, no other enemy around
      arena(list) { const P = g.player; for (const e of g.enemies) e.dispose(); g.enemies = []; g.bombs.clear(); P.hp = P.maxHp; P.invuln = 1e9; P.setPosition(new g._THREE.Vector3(-36, 0, 50), Math.PI); P.vel.set(0, 0, 0); g.camera.yaw = 0; g.camera.pitch = 0.3; g.camera.snap(P.pos, 0);
        return (this.e = list.map(([t, x, z]) => { const e = new g._Enemy(g, t, new g._THREE.Vector3(-36 + x, 0, 50 - z), { yaw: 0 }); g.enemies.push(e); return e; })); },
      toss(t) { g.bombs.inv = { [t]: 1 }; g.bombs.sel = t; g.bombs.cd = 0; return g.bombs.throwBomb(); },
      boom() { return this.step(2, () => !g.bombs.live.length && !g.bombs.hand); },
      draw() { g.renderer.render(1 / 60, g.time); },
    };
    T.step(3, () => g.state === 'play');
  });
  const shot = async (n) => { if (!dir) return; await p.evaluate(() => T.draw()); await p.screenshot({ path: `${dir}/${n}.png` }); };
  ok('playing', await p.evaluate(() => game.state === 'play'));
  const fl = await p.evaluate(() => ({ types: [...new Set(game.flowers.map((f) => f.type))], kok: game.flowers.filter((f) => f.type === 'kok').map((f) => !!f.sealed) }));
  ok('no common golden flower', !fl.types.includes('isik') && fl.types.length === 9, fl.types); ok('5 Kök Çiçeği sealed', fl.kok.length === 5 && fl.kok.every(Boolean));
  const gain = await p.evaluate(() => { const g = game, out = {}; for (const t of ['ates', 'buz', 'volt', 'kalkan', 'ruzgar', 'yildiz', 'sifa']) { g.bombs.inv = {}; const f = g.flowers.find((q) => q.alive && q.type === t && !q.extra); g.collectFlower(f); out[t] = g.bombs.inv[t]; } return out; });
  ok('each colour gives its bomb', Object.values(gain).every((n) => n === 1), gain);
  const two = [['hantal', -0.8, 7], ['cakal', 1, 7.6], ['hantal', 2.4, 8]], run = (t, list = two) => p.evaluate(([t, list]) => { T.arena(list); T.hp = T.e.map((e) => e.hp); T.toss(t); T.boom(); }, [t, list]);
  await run('ates'); await p.evaluate(() => T.step(0.12)); await shot('ates'); await p.evaluate(() => { T.h1 = T.e[0].hp; T.step(1.5); }); await shot('ates-yer');
  ok('flame: blast and burn', await p.evaluate(() => T.h1 < T.hp[0] && T.e[0].hp < T.h1), await p.evaluate(() => T.e.map((e) => Math.round(e.hp))));
  await run('buz'); await p.evaluate(() => { T.p0 = T.e.map((e) => e.pos.clone()); T.step(1); }); await shot('buz');
  ok('ice: frozen in place', await p.evaluate(() => T.e.filter((e) => e.frozen).length >= 2 && T.e.every((e, i) => !e.frozen || e.pos.distanceTo(T.p0[i]) < 0.6)));
  ok('ice: thaws and fights on', await p.evaluate(() => { T.step(3); return T.e.every((e) => !e.frozen) && !game.bombs.ices.length; }));
  await run('volt', [['hantal', 0, 7], ['hantal', 4.5, 9], ['hantal', 8, 12]]); await p.evaluate(() => T.step(0.11)); await shot('volt'); await p.evaluate(() => T.step(0.5));
  ok('lightning: reaches robots outside the blast', await p.evaluate(() => T.e.every((e, i) => e.hp < T.hp[i])));
  await run('kalkan', [['cakal', -4, 9], ['hantal', 3.5, 10], ['cakal', 0.5, 6.5]]); await p.evaluate(() => { const c = T.e[2].pos; T.d0 = T.e.map((e) => e.pos.distanceTo(c)); T.step(1); T.d1 = T.e.map((e) => e.pos.distanceTo(c)); }); await shot('girdap');
  ok('vortex: pulls in, then bursts', await p.evaluate(() => { const a = T.d1[0] < T.d0[0] - 1; T.step(1); return a && T.e.some((e, i) => e.hp < T.hp[i]); }), await p.evaluate(() => [T.d0, T.d1].map((d) => d.map((v) => +v.toFixed(1)))));
  await run('ruzgar'); const up = await p.evaluate(() => { let m = 0; T.step(0.4, () => { m = Math.max(m, ...T.e.map((e) => e.pos.y)); return false; }); return m; }); await shot('kasirga'); ok('twister: throws robots up', up > 1, +up.toFixed(1));
  await p.evaluate(() => { T.arena([]); const P = game.player; game.bombs.explode('ruzgar', P.pos.clone()); T.top = 0; T.step(1, () => { T.top = Math.max(T.top, P.pos.y); return false; }); }); ok('twister: lifts PAS-7', await p.evaluate(() => T.top > 2.5), await p.evaluate(() => +T.top.toFixed(1)));
  await p.evaluate(() => { T.arena([['hantal', 0, 7], ['hantal', 3, 9], ['hantal', -3, 9]]); T.hp = T.e.map((e) => e.hp); T.toss('yildiz'); T.step(2, () => game.bombs.live.some((q) => q.mini)); T.step(0.25); }); await shot('yildiz'); await p.evaluate(() => T.step(1.2));
  ok('star: shards gone, damage done', await p.evaluate(() => !game.bombs.live.length && T.e.filter((e, i) => e.hp < T.hp[i]).length >= 2));
  await p.evaluate(() => { T.arena([['hantal', 0, 7], ['hantal', 1.6, 7.5]]); game.player.hp = 40; T.toss('sifa'); T.boom(); T.step(0.1); }); await shot('sifa'); ok('heal: gives hp back', await p.evaluate(() => game.player.hp >= 55), await p.evaluate(() => game.player.hp));
  const siper = await p.evaluate(() => { T.arena([['siper', 0, 6]]); const h = T.e[0].hp; T.toss('ates'); T.boom(); return { broke: T.e[0].guardBroken > 0, d: h - T.e[0].hp }; }); ok('breaks the Siper guard', siper.broke && siper.d > 0, siper);
  ok('effects cleaned up', await p.evaluate(() => { T.arena([]); T.step(6); const q = game.bombs; return !q.fx.length && !q.zones.length && !q.ices.length && !q.live.length; }));
  // save / load
  ok('save keeps bombs', await p.evaluate(() => { const g = game; g.bombs.inv = { buz: 2, volt: 3 }; g.bombs.sel = 'volt'; g.saveRun(); const r = JSON.parse(JSON.stringify(g.save.run)); g.startLevel(g.cityIdx, { skipIntro: true, resume: r }); return g.bombs.inv.buz === 2 && g.bombs.inv.volt === 3 && g.bombs.sel === 'volt'; }));
  // guards down: the golden flower opens, can be taken, and only then
  const kok = await p.evaluate(() => { const g = game, y = g.world.yards[0], f = y.kok, P = g.player; T.step(0.1); P.invuln = 1e9; P.setPosition(f.pos.clone().add(new g._THREE.Vector3(3, 0.5, 0))); T.step(0.3); const before = f.sealed && f.root.scale.x < 0.01; for (const e of y.enemies) e.damage(9999); T.step(1.6); const open = !f.sealed && f.root.scale.x > 0.8; P.setPosition(f.pos.clone()); T.step(0.3); return { before, open, taken: y.taken }; });
  ok('Kök Çiçeği blooms when the yard is cleared', kok.before && kok.open && kok.taken, kok);
  ok('a guard outside the barrier is brought back', await p.evaluate(() => { const g = game, y = g.world.yards.find((q) => !q.cleared && !q.roof), P = g.player, e = y.enemies[0], V = g._THREE.Vector3; e.pos.set(y.x + y.rx + 12, 0, y.z); P.setPosition(new V(y.x, 0.5, y.z + 6)); T.step(0.2); const a = y.locked && g.world.inside(y, e.pos, 0); e.pos.set(y.x + y.rx + 12, 0, y.z); e.control(9, true); T.step(3.3); return a && g.world.inside(y, e.pos, 0); }));
  // real touches
  await p.evaluate(() => { T.arena([['hantal', 0, 7]]); game.bombs.inv = { ates: 3, buz: 2, volt: 1, kalkan: 1, ruzgar: 1, yildiz: 1, sifa: 2 }; game.bombs.sel = 'ates'; T.step(0.1); }); await shot('hud');
  const at = (s) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return { x, y, top: !!document.elementFromPoint(x, y)?.closest(s), w: r.width }; }, s);
  const chip = await at('#bombs [data-bomb=buz]'); await p.touchscreen.tap(chip.x, chip.y); ok('chip tap selects', chip.top && await p.evaluate(() => game.bombs.sel === 'buz'), chip);
  const btn = await at('#touch [data-action=bomb]'), cdp = await ctx.newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: btn.x, y: btn.y, id: 1 }] }); await p.evaluate(() => T.step(0.05)); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  ok('button throws', btn.top && await p.evaluate(() => game.bombs.inv.buz === 1), btn);
  if (dir) { await p.evaluate(() => T.step(0.25)); await shot('atis'); await p.setViewportSize({ width: 412, height: 915 }); await p.waitForTimeout(300); await p.evaluate(() => T.step(0.1)); await shot('dikey'); }
  ok('no console errors', !errs.length, errs); console.log(bad ? `FAIL ${bad}` : 'ALL OK'); process.exitCode = bad ? 1 : 0; await b.close();
})();
