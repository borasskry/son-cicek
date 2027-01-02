// Secret areas: for every level drive the player (simulated input, real physics) into the secret and collect
// its flower. Alleys must be sealed until the barricade is hit. Prints per-level screenshots.
const { chromium } = require('playwright');
const shotDir = process.argv[3] || '/tmp';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  for (let lv = 0; lv < 5; lv++) {
    const r = await p.evaluate((lv) => {
      const g = game; g.startLevel(lv, { skipIntro: true });
      for (const e of g.enemies) e.dispose(); g.enemies = []; if (g.arena) g.arena.enemies = [];
      const P = g.player, S = g.secret, fp = S.flowerPos, out = { lvl: lv + 1, kind: S.def.kind };
      let jumpNext = false;
      const inp = (mx, my) => ({ pressed: (n) => n === 'jump' && jumpNext, held: { jump: jumpNext }, move: { x: mx, y: my } });
      S.flower.grow = 1; let stopAtFlower = false;
      const near = () => Math.hypot(P.pos.x - fp.x, P.pos.z - fp.z) < 0.45 && Math.abs(P.pos.y - fp.y) < 0.5;
      const step = (mx, my, n, jumpRule) => { for (let i = 0; i < n; i++) { if (stopAtFlower && near()) break; jumpNext = jumpRule ? jumpRule(i) : false; P.invuln = 9; P.update(1 / 60, inp(mx, my), { yaw: 0 }); } };
      g.camera.yaw = 0;
      if (S.def.kind === 'alley') {
        const a = S.alley, s = a.s;
        P.setPosition(new g._THREE.Vector3(s * (a.bx - 1.4), 0.15, a.z), 0); P.vel.set(0, 0, 0);
        step(s, 0, 90);
        out.blocked = Math.abs(P.pos.x) < a.bx + 0.3;
        g.combat.playerMelee(P, { type: 'jab', dmg: 10, range: 1.5, knock: 3 });
        out.broken = S.broken; stopAtFlower = true;
        step(s, 0, 150);
        out.reachX = +P.pos.x.toFixed(2);
      } else if (lv === 3) {
        P.setPosition(new g._THREE.Vector3(5.2, 0, fp.z), 0); P.vel.set(0, 0, 0); stopAtFlower = true;
        step(1, 0, 150, (i) => P.onGround && P.pos.x > 5.7 && P.pos.x < 6.6);
      } else { // crate steps (Bölüm 2, Final): walk -Z from just behind the first crate, hopping up
        const c0 = S.def.boxes[0]; P.setPosition(new g._THREE.Vector3(c0[0], c0[1], c0[2] + 2), Math.PI); P.vel.set(0, 0, 0); stopAtFlower = true;
        let last = -99; step(0, 1, 240, (i) => { if (P.pos.z < fp.z + 0.2) return false; if (P.onGround && i - last > 14) { last = i; return true; } return false; });
      }
      out.pos = [P.pos.x, P.pos.y, P.pos.z].map((v) => +v.toFixed(2)).join(',');
      out.flower = [fp.x, fp.y, fp.z].join(',');
      out.dist = +Math.hypot(P.pos.x - fp.x, P.pos.z - fp.z).toFixed(2);
      P.vel.set(0, 0, 0);
      return out;
    }, lv);
    await p.waitForTimeout(2500); // let the real loop run the pickup check
    const got = await p.evaluate(() => ({ got: game.secretGot, saved: (game.save.secrets || []).length, dead: game.player.dead }));
    await p.evaluate(() => { const P = game.player; game.camera.snap(P.pos, 0); });
    await p.screenshot({ path: `${shotDir}/secret-${lv + 1}.png` });
    console.log(JSON.stringify({ ...r, ...got }), got.got === 1 && (r.kind !== 'alley' || (r.blocked && r.broken)) ? 'OK' : 'FAIL');
  }
  // the sixth one exists only in the city: on top of the Ferris wheel's platform
  const last = await p.evaluate(() => { const g = game; g.startLevel(g.cityIdx, { skipIntro: true }); const s = g.secrets.find((q) => !g.save.secrets.includes(q.flower.secretId)); if (!s) return null; g.player.setPosition(s.flowerPos.clone()); for (let i = 0; i < 60; i++) g.step(1 / 60); return s.flower.secretId; });
  console.log('city secret', last, last ? 'OK' : 'FAIL');
  const ach = await p.evaluate(() => game.ach.has('gizli'));
  console.log('achievement gizli', ach ? 'OK' : 'FAIL');
  console.log('errors', errs.length ? errs : 'none');
  await b.close();
})();
