// In-game pictures: node tools/gameshot.cjs <outDir> [q=medium] [url]   -> menu.png, play.png, run.png, strip-*.png
const { chromium } = require('playwright'); const fs = require('fs');
const [dir = '.', q = 'medium', url = 'http://localhost:4173/', which = 'menu,play,strip'] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const one = async (name, fn) => {
    const p = await b.newPage({ viewport: { width: 1180, height: 560 } });
    p.on('pageerror', (e) => console.log(name, 'ERR', e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|WebGL/.test(m.text())) console.log(name, m.text()); });
    await fn(p); await p.close();
  };
  const jobs = [];
  if (which.includes('menu')) jobs.push(one('menu', async (p) => { await p.goto(`${url}?q=${q}`); await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 50000 }); await p.waitForTimeout(3500); await p.screenshot({ path: dir + '/menu.png' }); console.log('models', JSON.stringify(await p.evaluate(() => game.models))); }));
  const play = (fn) => async (p) => { await p.goto(`${url}?level=6&skip&q=${q}`); await p.waitForFunction(() => window.game && game.state === 'play', null, { timeout: 50000 }); await p.evaluate(() => { game.input.update?.call; window.hold = game.loop; game.loop = () => {}; window.adv = (sec, keys = {}) => { for (let t = 0; t < sec - 1e-6; t += 1 / 60) { game.input.keys = { ...keys }; game.step(1 / 60); } game.input.keys = {}; }; window.draw = () => { game.renderer.render(1 / 60, game.time); }; document.querySelectorAll('#touch').forEach((e) => { e.style.display = 'none'; }); }); await fn(p); };
  if (which.includes('play')) jobs.push(one('play', play(async (p) => { for (const [n, s, k] of [['play', 1, {}], ['run', 1.1, { up: true }]]) { await p.evaluate(([s2, k2]) => { adv(s2, k2); draw(); }, [s, k]); await p.screenshot({ path: `${dir}/${n}.png` }); } })));
  // one of each enemy in the street, seen by the game camera, then each of them attacking / hit
  if (which.includes('foes')) jobs.push(one('foes', play(async (p) => {
    await p.evaluate(() => {
      const P = game.player, E = game._Enemy, f = P.yaw ?? 0; for (const e of game.enemies) { e.root.visible = false; e.shadow.visible = false; e.update = () => {}; } game.enemies.length = 0;
      window.foes = ['cakal', 'hantal', 'gozcu', 'siper'].map((t, i) => { const q = P.pos.clone(), fw = game.camera.cam.getWorldDirection(q.clone()).setY(0).normalize(), e = new E(game, t, q.addScaledVector(fw, 4.2 + (i % 2) * 1.2).add({ x: -fw.z * (i - 1.5) * 2, y: 0, z: fw.x * (i - 1.5) * 2 }), {}); e.yaw = Math.atan2(-fw.x, -fw.z) + 0.25; const pos = e.pos.clone(), yaw = e.yaw; e.st = {}; e.t0 = 0; e.update = function (dt) { this.pos.copy(pos); this.yaw = yaw; this.t0 += dt; const S = { speed: 0, onGround: true, ...this.st }; if (S.attack) S.attack = Math.min(1, this.t0 / 0.9); this.anim.update(dt, S); this.sync(); }; game.enemies.push(e); return e; });
    });
    const shot = async (n, st, sec) => { await p.evaluate(([a, b]) => { foes.forEach((e, i) => { e.st = a[i] || a[0]; e.t0 = 0; }); adv(b); draw(); }, [st, sec]); await p.screenshot({ path: `${dir}/foes-${n}.png` }); };
    await shot('idle', [{}, {}, {}, { block: true }], 1); await shot('attack', [{ attack: 1, attackType: 'lunge' }, { attack: 1, attackType: 'slam' }, { attack: 1, attackType: 'shoot', attackSide: -1 }, { attack: 1, attackType: 'bash' }], 0.42); await shot('dead', [{ dead: true }], 1.6);
  })));
  await Promise.all(jobs); await b.close();
})();
