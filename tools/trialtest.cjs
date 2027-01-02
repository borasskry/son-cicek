// Dövüş Denemeleri: opens the list, plays every trial with the fight bot (simulated input only), checks that each can be
// won, that medals and parts are kept, and that losing ends on a results screen. Usage: node tools/trialtest.cjs [url] [id]
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:4173/', only = process.argv[3];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ids = only ? [only] : ['ayna', 'bovling', 'silahsor', 'cam', 'seckin', 'kalabalik']; let bad = 0; const ok = (v, n) => { console.log((v ? 'OK   ' : 'FAIL ') + n); if (!v) bad++; };
  const run = async (id) => {
    const p = await b.newPage({ viewport: { width: 320, height: 180 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url + '?q=low', { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 90000 }); await p.evaluate(require('./fightbot.cjs'));
    const r = await p.evaluate((id) => {
      const g = game, A = g.arenaMode, I = g.input, P = g.player, out = []; g.loop = () => {}; g.fight.seen = new Set(['gold', 'red', 'mash', 'finish', 'siper', 'bickin', 'onarici', 'vizilti', 'saatli', 'ofkeli', 'elektrikli', 'zirhli', 'patlayan']);
      const parts0 = g.save.parts;
      for (let n = 0; n < 4; n++) {
        if (g.state !== 'menu') g.toMenu(true); document.querySelector('#menu [data-act=arena]').click(); document.querySelector(`#trials [data-trial=${id}]`).click();
        let t = 0; for (; t < 260 && g.state !== 'results'; t += 1 / 30) {
          I.keys = {}; I.touchMove.x = I.touchMove.y = 0;
          if (g.state === 'play' && !P.dead) {
            const near = g.enemies.filter((e) => !e.dead).sort((a, c) => a.pos.distanceTo(P.pos) - c.pos.distanceTo(P.pos))[0], w = g.weapons.ground[0];
            const go = (q) => { const dx = q.x - P.pos.x, dz = q.z - P.pos.z, l = Math.hypot(dx, dz) || 1, y = g.camera.yaw, c = Math.cos(y), s = Math.sin(y); I.touchMove.x = (dx * c - dz * s) / l; I.touchMove.y = (-dx * s - dz * c) / l; };
            if (near) { const d = near.pos.distanceTo(P.pos), busy = fightbot(near, d, 1 / 30, I.keys); if (!busy && near.T.fly && d < 9 && t % 0.5 < 1 / 30) I.keys.shoot = true; if (w && !g.weapons.id) go(w.m.position); else if (d > near.radius + 1) go(near.pos); } else if (w && !g.weapons.id) go(w.m.position);
          }
          g.step(1 / 30); I.endFrame();
        }
        const R = A.run; out.push([R.won ? 'won' : P.dead ? 'died' : 'time', +R.sec.toFixed(1), R.got]);
        if (R.won) break;
      }
      const o = { out, state: g.state, title: document.querySelector('.le-title').textContent, best: g.trials.best(id), paid: g.save.parts - parts0 }; g.toMenu(true); g.trials.open(); o.card = document.querySelector(`#trials [data-trial=${id}] em`).textContent; o.active = A.active; return o;
    }, id);
    ok(r.out.at(-1)[0] === 'won' && r.state === 'results' && r.best && r.paid >= 15 && /sn/.test(r.card) && !r.active && !errs.length, `${id} ${JSON.stringify(r)} ${errs}`); await p.close();
  };
  const jobs = [...ids]; await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await run(j); })); await b.close(); process.exitCode = bad ? 1 : 0; console.log(bad ? 'FAIL' : 'DONE');
})();
