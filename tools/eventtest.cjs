// The small city events (src/game/events.js), each started by hand and played through by a bot.
// Usage: node tools/eventtest.cjs [kargo,kurtar,yaris,av,auto] [url] [screenshot dir]
const { chromium } = require('playwright');
const [list = 'kargo,kurtar,yaris,av,auto', url = 'http://localhost:4173/', dir] = process.argv.slice(2);
function helpers() {
  const g = game; g.newGame(); g.loop = () => {}; g.fight.noSlow = true; const V = g._THREE.Vector3, P = g.player;
  window.M = {
    step(sec, fn) { for (let i = 0; i < sec * 30; i++) { if (g.state === 'cine') g.cutscene?.skip(); g.step(1 / 30); g.input.endFrame(); if (fn && fn(i / 30)) return i / 30; } return sec; },
    put(x, y, z, yaw = 0) { P.setPosition(new V(x, y, z), yaw); P.vel.set(0, 0, 0); g.camera.yaw = yaw + Math.PI; g.camera.snap(P.pos, yaw + Math.PI); },
    steer(x, z) { const dx = x - P.pos.x, dz = z - P.pos.z, d = Math.hypot(dx, dz) || 1, c = Math.cos(g.camera.yaw), s = Math.sin(g.camera.yaw); g.input.touchMove.x = (dx * c - dz * s) / d; g.input.touchMove.y = (-dx * s - dz * c) / d; return d; },
    walk(t) { const p = g.world.events.grid.path(P.pos, t); return p?.length ? this.steer(p[0].x, p[0].z) : this.steer(t.x, t.z); },
    stop() { g.input.touchMove.x = g.input.touchMove.y = 0; g.input.keys = {}; g.input.touchSprint = false; }, key(k) { g.input.keys[k] = true; this.step(1 / 30); g.input.keys[k] = false; this.step(1 / 30); },
  };
  for (const e of g.enemies) e.dispose(); g.enemies = []; M.put(-36, 0.1, 50); M.step(0.5); window.E = g.world.events;
}
const TESTS = {
  kargo() {
    const g = game, P = g.player, out = [], ok = (n, v, x) => out.push([n, !!v, x]); const t0 = performance.now(); void E.grid; ok('city grid is quick to sample', performance.now() - t0 < 1500, Math.round(performance.now() - t0));
    const c = E.start('kargo'); ok('falls nearby', c && c.d > 15 && c.d < 48, c?.d); if (!c) return out; const parts = g.save.parts; M.step(3); ok('lands', c.fall <= 0 && Math.abs(c.root.position.y - c.at.y) < 0.01); ok('objective and marker', /erzak/.test(g.world.objective()) && E.target() === c.at);
    const w = M.step(40, () => { M.walk(c.at); return c.d < 2.5; }); M.stop(); ok('can be walked to', c.d < 2.6, w); P.damage = () => false; M.step(14, () => c.got); ok('opens while you stand there', c.got); ok('raiders came', c.foes.length === 4, c.foes.map((e) => e.type)); M.step(3); ok('pays', g.save.parts >= parts + 9 && g.weapons.ground.length > 0 || g.weapons.id, [g.save.parts - parts, g.weapons.ground.length]); M.step(4); ok('over', !E.cur); return out;
  },
  kurtar() {
    const g = game, P = g.player, out = [], ok = (n, v, x) => out.push([n, !!v, x]); const c = E.start('kurtar'); if (!c) { ok('starts', 0); return out; } M.step(5); ok('is being hurt', c.hp < 0.98, c.hp); P.hp = 50; P.damage = () => false; for (const e of c.foes) e.damage(9999, new P.pos.constructor(1, 0, 0), 1, {}); M.step(0.5); ok('joins', E.pal && !E.cur);
    M.put(c.at.x + 3, 0.1, c.at.z); M.step(9); ok('mends', P.hp > 55, P.hp); const s = P.pos.clone(); M.step(7, () => { M.walk({ x: -36, z: s.z > 0 ? s.z - 30 : s.z + 30 }); }); M.stop(); M.step(2); const d = Math.hypot(E.pal.pos.x - P.pos.x, E.pal.pos.z - P.pos.z); ok('follows', d < 4 && P.pos.distanceTo(s) > 8, [d, P.pos.distanceTo(s)]);
    const e = g.spawnEnemy('cakal', P.pos.clone().add(new P.pos.constructor(0, 0, 3)), { alert: true }), hp = e.hp; P.hp = P.maxHp; M.step(8); ok('shocks a robot', e.hp < hp, [hp, e.hp]); E.pal.left = 0.1; M.step(0.5); ok('says goodbye', !E.pal); return out;
  },
  yaris() {
    const g = game, P = g.player, out = [], ok = (n, v, x) => out.push([n, !!v, x]); let c; for (let i = 0; i < 5 && !c; i++) c = E.start('yaris'); if (!c) { ok('starts', 0); return out; } M.step(0.2); M.put(c.at.x + 1, 0.1, c.at.z); M.step(0.3); M.key('interact'); ok('accepted', c.phase === 1, c.route.length); M.step(3.2);
    const t = M.step(90, () => { const r = c.route[c.i]; if (r) M.walk(r); g.input.touchSprint = true; return c.phase !== 2; }); M.stop(); ok('a runner who never stops wins', c.phase === 3 && c.i >= c.route.length, [t, c.i, c.j, c.route.length]); M.step(5); ok('over', !E.cur);
    M.put(-36, 0.1, 50); E.last = []; c = null; for (let i = 0; i < 5 && !c; i++) c = E.start('yaris'); M.put(c.at.x + 1, 0.1, c.at.z); M.step(0.3); M.key('interact'); M.step(80, () => c.phase === 3 || c.gone); ok('standing still loses', c.phase === 3 && c.i < c.route.length, [c.i, c.j]); return out;
  },
  av() {
    const g = game, P = g.player, out = [], ok = (n, v, x) => out.push([n, !!v, x]); const c = E.start('av'); if (!c) { ok('starts', 0); return out; } const t = M.step(25, () => P.hp < 100); ok('finds and hurts someone who waits', P.hp < 100, t); P.damage = () => false; ok('music is tense', E.tense);
    const q = { x: P.pos.x, z: P.pos.z }, goal = [[-36, 100], [-36, -30], [-100, 36], [30, 36]].map(([x, z]) => ({ x, z })).sort((a, b) => Math.hypot(b.x - c.h.pos.x, b.z - c.h.pos.z) - Math.hypot(a.x - c.h.pos.x, a.z - c.h.pos.z))[0]; const u = M.step(60, () => { M.walk(goal); g.input.touchSprint = true; return c.over; }); M.stop(); ok('can be outrun or outlasted', c.over, [u, c.left, c.h.state]); M.step(3); ok('over', !E.cur); void q; return out;
  },
  auto() { // left alone in the street, something happens by itself; never inside a district's yard
    const g = game, P = g.player, out = [], ok = (n, v, x) => out.push([n, !!v, x]); P.damage = () => false; const t = M.step(60, () => E.cur); ok('comes by itself', E.cur?.id === 'kargo', t); E.stop(); E.wait = 1; M.put(-72, 0.2, -72); M.step(6); ok('not in a yard', !E.cur); M.put(-36, 0.1, 50); E.wait = 0.5; M.step(20, () => E.cur); ok('another kind next', E.cur && E.cur.id !== 'kargo' && E.cur.id !== 'av', E.cur?.id); M.put(150, 0.2, 36); M.step(0.5); ok('walk away and it passes', !E.cur); const s = g.scene.children.length; for (let i = 0; i < 6; i++) { M.put(-36, 0.1, 50); E.start(['kargo', 'kurtar', 'av'][i % 3]); M.step(0.3); E.stop(); } for (const e of g.enemies) e.dispose(); g.enemies = []; M.step(1); ok('nothing left behind', g.scene.children.length <= s + 2, [s, g.scene.children.length]); return out;
  },
};
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  await Promise.all(list.split(',').map(async (name) => {
    const p = await (await b.newContext({ viewport: { width: 844, height: 390 } })).newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message + (e.stack || '').split('\n')[1])); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(url + '?q=low', { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 120000 }); await p.evaluate(helpers);
    const r = await p.evaluate(TESTS[name]).catch((e) => [['threw', false, e.message.slice(0, 400)]]); for (const [n, v, x] of r) { console.log(`${v ? 'OK   ' : 'FAIL '}${name}: ${n}${x === undefined ? '' : ' ' + JSON.stringify(x)}`); if (!v) process.exitCode = 1; }
    if (dir && name !== 'auto') {
      await p.evaluate((name) => { E.stop(); E.adopt(null); for (const e of game.enemies) e.dispose(); game.enemies = []; M.put(-36, 0.1, 50); let c; for (let i = 0; i < 6 && !c; i++) c = E.start(name); const a = c.at, k = name === 'av' ? 7 : 5; M.step(name === 'kargo' ? 3 : 0.3); const t = name === 'av' ? c.h.pos : a; let q = null; for (let s = 0; s < 6.3 && !q; s += 0.5) { const x = t.x + Math.sin(s) * k, z = t.z + Math.cos(s) * k; if (E.grid.free(...E.grid.cell(x, z))) q = [x, z]; } M.put(q[0], 0.1, q[1], Math.atan2(t.x - q[0], t.z - q[1])); if (name === 'yaris') { c.phase = 2; c.i = 0; } M.step(0.4); game.renderer.render(1 / 60, game.time); }, name);
      await p.screenshot({ path: `${dir}/olay-${name}.png` });
    }
    if (errs.length) { console.log(`FAIL ${name}: errors ${errs.join(' | ').slice(0, 600)}`); process.exitCode = 1; } await p.close();
  }));
  await b.close();
})();
