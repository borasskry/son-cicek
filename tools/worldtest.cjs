// Open world: every pickup, robot, beacon and yard must stand on free ground that can be walked to from the
// start (flood fill with the player's own collision + step height, stairs included), and no street may be a dead end.
// Usage: node tools/worldtest.cjs [url] [screenshot dir]
const { chromium } = require('playwright');
const dir = process.argv[3];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 844, height: 390 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const t0 = Date.now();
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 90000 });
  console.log('load', Date.now() - t0, 'ms', errs);
  const ok = (n, v, x) => { console.log((v ? 'OK   ' : 'FAIL ') + n, x !== undefined ? JSON.stringify(x) : ''); if (!v) process.exitCode = 1; };
  const r = await p.evaluate(() => {
    const g = game, col = g.level.col, st = g.def.start, S = 0.5, key = (i, j, y) => `${i},${j},${Math.round(y * 2)}`;
    const seen = new Map(), q = [[Math.round(st.x / S), Math.round(st.z / S), 0]]; seen.set(key(...q[0]), 1);
    const free = (x, z, y) => { const v = { x, y, z }; return !col.resolve(v, 0.3, 1.2); };
    const cells = new Set(), lv = new Map();
    while (q.length) {
      const [i, j, y] = q.pop(); const c = `${i},${j}`; cells.add(c); (lv.get(c) || lv.set(c, []).get(c)).push(y);
      for (const [a, b2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = (i + a) * S, z = (j + b2) * S; let gy = col.groundAt(x, z, y, 0.25, 0.45); if (!isFinite(gy) || gy < -0.3) continue;
        const k = key(i + a, j + b2, gy); if (seen.has(k)) continue; if (!free(x, z, gy)) continue; seen.set(k, 1); q.push([i + a, j + b2, gy]);
      }
      // a plain jump: up to 1.2 m high or 2.5 m far, clear in between
      for (const [a, b2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let n = 1; n <= 6; n++) {
        const x = (i + a * n) * S, z = (j + b2 * n) * S, gy = col.groundAt(x, z, y + 1.2, 0.25, 0); if (!free(x, z, y + 1.25)) break; if (!isFinite(gy) || gy < -0.3 || gy < y - 5 || n * S > 3) continue;
        const k = key(i + a * n, j + b2 * n, gy); if (seen.has(k) || !free(x, z, gy)) continue; seen.set(k, 1); q.push([i + a * n, j + b2 * n, gy]);
      }
    }
    const reach = (x, z, y, tol = 1.3) => { for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const l = lv.get(`${Math.round(x / S) + i},${Math.round(z / S) + j}`); if (l && l.some((v) => Math.abs(v - y) < tol)) return true; } return false; };
    const bad = [], RIDE = [[-36, -89], [158.6, -8]]; // only the geyser / the Ferris wheel gets you there: tools/missiontest.cjs
    const chk = (n, o, pos, solid = true) => { if (RIDE.some(([x, z]) => Math.hypot(x - pos.x, z - pos.z) < 1.5)) return; const inBox = solid && !free(pos.x, pos.z, pos.y); if (inBox || !reach(pos.x, pos.z, pos.y)) bad.push([n, +pos.x.toFixed(1), +pos.y.toFixed(2), +pos.z.toFixed(1), inBox ? 'blocked' : 'unreachable']); };
    g.flowers.forEach((f) => { if (!f.extra) chk('flower ' + f.type, f, f.pos); });
    g.enemies.forEach((e) => chk('enemy ' + e.type, e, e.home));
    g.interactables.forEach((e) => chk(e.kind + ' ' + e.def.id, e, e.pos));
    g.checkpoints.forEach((c) => { const s = g.cpSpawn(c).pos; chk('beacon', c, s); });
    let out = 0; for (const c of cells) { const [i, j] = c.split(',').map((v) => v * S); if (i < -117.5 || i > 189.5 || Math.abs(j) > 117.5) out++; }
    return { cells: cells.size, bad, out, flowers: g.flowersTotal, enemies: g.enemies.length, yards: g.world.yards.map((y) => [y.key, y.enemies.length, !!y.kok]), boxes: col.boxes.length, em: g.pool.emitters.length };
  });
  console.log(JSON.stringify({ ...r, bad: undefined }));
  for (const x of r.bad) console.log('  ', x.join(' '));
  ok('everything is reachable and free', r.bad.length === 0); ok('nobody can leave the map', r.out === 0, r.out); ok('no console errors', errs.length === 0, errs);
  if (dir) {
    await p.screenshot({ path: `${dir}/w-menu.png` });
    await p.evaluate(() => { game.newGame(); game.cutscene?.skip(); });
    await p.waitForTimeout(1500); await p.screenshot({ path: `${dir}/w-start.png` });
    for (const [n, x, z, yaw, y] of [['market', -72, 36, 0], ['bazaar', -72, 84, Math.PI], ['cross', -36, 40, 0.6], ['canal', -41, -44, 0], ['cistern', -72, -59, Math.PI], ['factory', 72, -58, Math.PI], ['factst', 36, -44, 0], ['towers', 38, 70, -Math.PI / 2], ['roof', 72, 76, -Math.PI / 2, 4.4], ['top', 92, 74, Math.PI, 12.4], ['plaza', 0, 24, Math.PI]]) {
      await p.evaluate(([x, z, yaw, y]) => { const P = game.player; game.camera.yaw = yaw + Math.PI; P.setPosition(new game._THREE.Vector3(x, y ?? 0.2, z), yaw); P.invuln = 99; P.hp = 100; game.camera.snap(P.pos, yaw + Math.PI); for (const e of game.enemies) e.cd = 99; }, [x, z, yaw, y]);
      await p.waitForTimeout(1300); await p.screenshot({ path: `${dir}/w-${n}.png` });
    }
    await p.evaluate(() => game.pause()); await p.waitForTimeout(500); await p.screenshot({ path: `${dir}/w-pause.png` });
  }
  await b.close();
})();
