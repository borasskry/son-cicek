// Arena / Hayatta Kalma: menu entry starts the plaza without boss/story, waves spawn on valid ground with
// growing type pools (Siper from wave 4), cleared wave offers 3 flowers and picking one withers the others,
// death ends the run on a results screen, best score is stored and shown in the menu, retry restarts.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  const ok = (name, v, extra) => { console.log((v ? 'OK   ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); if (!v) process.exitCode = 1; };
  const r = await p.evaluate(() => {
    const g = game, A = g.arenaMode, o = { waves: [] };
    try { localStorage.removeItem('soncicek.arena.v1'); } catch (e) {} A.data = {};
    g.save.run = { level: 2, cp: 1, score: 1234, diff: 'normal' }; g.writeSave(); // a story checkpoint must survive the arena
    document.querySelector('#menu [data-act=arena]').click(); document.querySelector('#trials [data-trial=dalga]').click();
    o.start = { state: g.state, id: g.def.id, boss: !!g.boss, enemies: g.enemies.length, flowers: g.flowers.length, hud: document.querySelector('.arena-hud')?.classList.contains('on') };
    const P = g.player;
    const run = (sec) => { for (let i = 0; i < sec * 30; i++) { P.invuln = 9; P.hp = P.maxHp; g.step(1 / 30); } };
    for (let w = 1; w <= 5; w++) {
      run(4.5 + 0.5 * w); // rest + staggered spawns
      const es = A.waveEnemies;
      const bad = es.filter((e) => (e.T.fly ? e.pos.y < 0.1 || e.pos.y > e.T.fly + 0.6 : Math.abs(e.pos.y) > 0.6) || g.level.col.resolve(e.pos.clone(), 0.3, 1.2));
      o.waves.push({ wave: A.wave, n: A.spawned, pending: A.pending, types: [...new Set(es.map((e) => e.type))].sort().join(','), bad: bad.length, badAt: bad.map((e) => [e.type, e.state, ...e.pos.toArray().map((v) => +v.toFixed(2))].join()), chasing: A.spawned - es.filter((e) => e.state === 'patrol').length, hud: document.querySelector('.arena-hud')?.textContent });
      for (const e of es) for (let k = 0; k < 3; k++) e.damage(9999, new g._THREE.Vector3(0, 0, 1), 3, { breaker: true }); // Siper: crack the guard first
      run(1.5);
      if (w === 1) {
        o.choose = { phase: A.phase, choices: A.choices.length, types: A.choices.map((f) => f.type), obj: document.querySelector('.objective')?.textContent };
        const f = A.choices[1]; f.grow = 1; P.setPosition(f.pos.clone(), Math.PI); P.vel.set(0, 0, 0);
        run(0.5);
        o.picked = { phase: A.phase, left: g.flowers.filter((x) => x.arenaChoice && x.alive).length, type: f.type, got: !f.alive };
      } else { run(14.5); }
    }
    o.score = g.score;
    // die: one life, results screen
    P.invuln = 0; P.damage(99999, P.pos.clone().add(new g._THREE.Vector3(0, 0, 1)));
    for (let i = 0; i < 120; i++) g.step(1 / 30);
    o.end = { state: g.state, kicker: document.querySelector('.le-kicker')?.textContent, title: document.querySelector('.le-title')?.textContent, best: document.querySelector('.le-best')?.textContent, total: document.querySelector('.le-total')?.textContent, hud: document.querySelector('.arena-hud')?.classList.contains('on') };
    o.stored = JSON.parse(localStorage.getItem('soncicek.arena.v1') || 'null');
    o.save = { run: g.save.run?.level === 2 && g.save.run?.score === 1234 };
    g.retryLevel(); o.retry = { state: g.state, wave: A.wave, active: A.active, id: g.def.id, hp: P.hp, max: P.maxHp };
    g.toMenu(); o.menu = { active: A.active, id: g.def.id, label: document.querySelector('#menu [data-act=arena]').textContent };
    // the story levels are untouched after an arena run
    g.startLevel(4, { skipIntro: true }); o.final = { id: g.def.id, boss: !!g.boss, flowers: g.flowers.length };
    g.toMenu();
    return o;
  });
  ok('arena starts in the plaza without boss/story', r.start.state === 'play' && r.start.id === 'arena' && !r.start.boss && r.start.enemies === 0 && r.start.hud, r.start);
  for (const w of r.waves) ok(`wave ${w.wave} spawned on valid ground, hunting`, w.n === w.pending && w.bad === 0 && w.chasing === w.n, w);
  ok('Gözcü from wave 2, Hantal from 3, Siper from 4', /gozcu/.test(r.waves[1].types) && /hantal/.test(r.waves[2].types) && /siper/.test(r.waves[3].types));
  ok('cleared wave offers 3 flowers', r.choose.phase === 'choose' && r.choose.choices === 3, r.choose);
  ok('picking one withers the others', r.picked.got && r.picked.left === 0 && r.picked.phase === 'rest', r.picked);
  ok('death ends the run on results', r.end.state === 'results' && /ARENA/.test(r.end.kicker) && !r.end.hud, r.end);
  ok('best stored', r.stored && r.stored.normal && r.stored.normal.score > 0 && r.stored.normal.wave === 5, r.stored);
  ok('story checkpoint save untouched', r.save.run, r.save);
  ok('retry restarts the arena', r.retry.state === 'play' && r.retry.wave === 0 && r.retry.active && r.retry.id === 'arena' && r.retry.hp === r.retry.max, r.retry);
  ok('menu shows best, mode off', !r.menu.active && r.menu.id === 'sehir' && /en iyi/.test(r.menu.label), r.menu);
  ok('Final level intact afterwards', r.final.id === 5 && r.final.boss && r.final.flowers > 0, r.final);
  ok('no console errors', errs.length === 0, errs);
  await p.screenshot({ path: '/tmp/claude-0/s/569045002552/arena-menu.png' });
  await b.close();
})();
