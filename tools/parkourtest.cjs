// Parkour route (Bölüm 1): its boxes do not overlap existing level geometry, and PAS-7 can run it with
// simulated input + real physics (walk -Z, jump at gap edges / steps) and collect the bonus flower.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  const ok = (name, v, extra) => { console.log((v ? 'OK   ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); if (!v) process.exitCode = 1; };
  const r = await p.evaluate(() => {
    const g = game, o = {};
    g.startLevel(0, { skipIntro: true });
    for (const e of g.enemies) e.dispose(); g.enemies = []; if (g.arena) g.arena.enemies = [];
    const K = g.parkour; o.has = !!K;
    // overlap with level geometry (ignore the ground slabs and our own boxes)
    const own = new Set(K.cols), hits = [];
    for (const c of K.cols) for (const bx of g.level.col.boxes) {
      if (own.has(bx) || !bx.active || bx.maxY <= 0.2) continue;
      if (c.minX < bx.maxX - 0.02 && c.maxX > bx.minX + 0.02 && c.minZ < bx.maxZ - 0.02 && c.maxZ > bx.minZ + 0.02 && c.minY < bx.maxY && c.maxY > bx.minY) hits.push([bx.minX, bx.minY, bx.minZ, bx.maxX, bx.maxY, bx.maxZ].map((v) => +v.toFixed(2)));
    }
    o.overlaps = hits;
    o.total = g.flowersTotal; o.extra = K.flower.extra;
    const P = g.player, fp = K.rewardPos, b0 = K.def.boxes[0];
    P.setPosition(new g._THREE.Vector3(b0[0], b0[1], b0[2] + 2), Math.PI); P.vel.set(0, 0, 0);
    K.flower.grow = 1;
    let jump = false, lastJ = -99, minY = 9;
    const inp = () => ({ pressed: (n) => n === 'jump' && jump, held: { jump }, move: { x: 0, y: 1 } });
    const col = g.level.col;
    for (let i = 0; i < 600; i++) {
      jump = false;
      if (P.onGround && i - lastJ > 8) {
        const aheadY = col.groundAt(P.pos.x, P.pos.z - 0.7, P.pos.y + 0.3, 0.15);
        const stepUp = col.groundAt(P.pos.x, P.pos.z - 0.6, P.pos.y + 1.0, 0.15) > P.pos.y + 0.3;
        if (aheadY < P.pos.y - 0.4 || stepUp) { jump = true; lastJ = i; }
      }
      P.invuln = 9; P.update(1 / 60, inp(), { yaw: 0 });
      if (i > 60) minY = Math.min(minY, P.pos.y);
      if (Math.hypot(P.pos.x - fp.x, P.pos.z - fp.z) < 0.4 && Math.abs(P.pos.y - fp.y) < 0.5) break;
    }
    o.pos = [P.pos.x, P.pos.y, P.pos.z].map((v) => +v.toFixed(2)); o.fell = minY < 1.5 && P.pos.y < 2;
    P.vel.set(0, 0, 0);
    return o;
  });
  const got = await p.evaluate(() => { for (let i = 0; i < 20; i++) game.step(1 / 30); return ({ got: !game.parkour.flower.alive, done: !!game.parkour.done, flowersGot: game.flowersGot }); });
  ok('parkour built in Bölüm 1', r.has);
  ok('no overlap with level geometry', r.overlaps.length === 0, r.overlaps);
  ok('bonus flower is extra (level total unchanged)', r.extra && r.total === 16, { total: r.total });
  ok('route can be run to the top', !r.fell && Math.abs(r.pos[1] - 3.05) < 0.3, r.pos);
  ok('bonus flower collected', got.got && got.done && got.flowersGot === 0, got);
  await p.screenshot({ path: (process.argv[3] || '/tmp') + '/parkour.png', timeout: 60000 }).catch(() => console.log('(screenshot skipped: slow headless frame)'));
  ok('no console errors', errs.length === 0, errs);
  await b.close();
})();
