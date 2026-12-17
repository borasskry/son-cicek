// Enemy AI checks: spawn ground, shield block/break, search state, melee slots. Usage: node tools/aitest.cjs
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error') logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
  const ok = (c, m) => console.log((c ? 'OK  ' : 'FAIL') + ' ' + m);
  for (const lv of [3, 4]) {
    await page.goto(`http://localhost:4173/?level=${lv}&skip&q=low`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.game && game.state === 'play', null, { timeout: 60000 });
    const bad = await page.evaluate(() => game.enemies.filter((e) => !(game.level.col.groundAt(e.home.x, e.home.z, e.home.y + 1, 0.1) > -5)).map((e) => `${e.type}@${e.home.x},${e.home.z}`));
    ok(!bad.length, `L${lv} every enemy spawns on ground ${bad.join(' ')}`);
  }
  // shield tests on level 3
  const r = await page.evaluate(async () => {
    const g = game, V = g._THREE.Vector3, P = g.player;
    for (const e of g.enemies) e.damage(9999);
    await new Promise((r) => setTimeout(r, 1500));
    const mk = (type, x, z) => { const e = new (g._Enemy)(g, type, new V(x, P.pos.y, z), { yaw: 0 }); g.enemies.push(e); return e; };
    const out = {};
    // siper facing +z, player in front at +z
    const s = mk('siper', P.pos.x, P.pos.z - 1.6); s.yaw = 0; s.setState('chase');
    const hp0 = s.hp;
    const dir = new V(0, 0, -1); // from player toward enemy
    out.block = s.damage(14, dir, 3, {});
    out.hpAfterBlock = s.hp === hp0;
    out.breaker = s.damage(26, dir, 7, { breaker: true });
    out.brokenState = s.state; out.hpAfterBreak = s.hp < hp0;
    s.damage(14, dir, 3, {}); out.hitWhileBroken = s.hp < hp0 - 13;
    // from behind (dir along its facing)
    const s2 = mk('siper', P.pos.x + 3, P.pos.z - 1.6); s2.yaw = 0; const h2 = s2.hp; s2.damage(10, new V(0, 0, 1), 3, {}); out.backHit = s2.hp < h2;
    s.damage(9999); s2.damage(9999);
    // melee slots: 4 jackals near the player
    const js = [0, 1, 2, 3].map((i) => mk('cakal', P.pos.x + Math.sin(i * 1.6) * 2.5, P.pos.z + Math.cos(i * 1.6) * 2.5));
    js.forEach((e) => { e.setState('chase'); e.cd = 0; });
    let maxBusy = 0;
    for (let i = 0; i < 120; i++) { for (const e of js) e.update(1 / 60); const busy = js.filter((e) => !e.dead && (e.state === 'windup' || e.state === 'strike')).length; maxBusy = Math.max(maxBusy, busy); P.hp = 100; P.invuln = 1; }
    out.maxBusy = maxBusy;
    js.forEach((e) => e.damage(9999));
    // search: chase with player hidden far away
    const c = mk('hantal', P.pos.x, P.pos.z - 4); c.setState('chase');
    P.pos.z += 60; c.seeT = 0;
    for (let i = 0; i < 400 && c.state !== 'search'; i++) c.update(1 / 30);
    out.searchState = c.state;
    P.pos.z -= 60;
    c.damage(9999);
    return out;
  });
  console.log(JSON.stringify(r));
  ok(r.block === 'blocked' && r.hpAfterBlock, 'Siper blocks a frontal jab');
  ok(r.brokenState === 'broken' && r.hpAfterBreak, 'Uppercut breaks the guard');
  ok(r.hitWhileBroken, 'Hits land while the guard is broken');
  ok(r.backHit, 'Hits from behind land');
  ok(r.maxBusy <= 2, 'At most 2 melee attackers at once (max ' + r.maxBusy + ')');
  ok(r.searchState === 'search', 'Lost player -> search state');
  await page.waitForTimeout(1500);
  ok(!logs.length, 'no console errors');
  console.log(logs.slice(0, 10).join('\n'));
  await browser.close();
})();
