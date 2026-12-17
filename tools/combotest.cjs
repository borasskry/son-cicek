// Flower powers / combo checks. Usage: node tools/combotest.cjs
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error') logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
  const ok = (c, m) => console.log((c ? 'OK  ' : 'FAIL') + ' ' + m);
  await page.goto(`http://localhost:4173/?level=4&skip&q=low`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.game && game.state === 'play', null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  const ev = (f) => page.evaluate(f);
  // wind flower
  const w = await ev(() => { game.flowers.forEach((f) => (f.grow = 1)); const g = game, f = g.flowers.find((f) => f.type === 'ruzgar'); g.player.setPosition(f.pos.clone()); g.updatePlay(0.016, 0.016); return g.player.wind; });
  ok(w > 10, 'Rüzgâr flower grants wind ' + w);
  // double jump: jump, then jump again in the air
  const dj = await ev(() => {
    const g = game, P = g.player, fake = (jump) => ({ pressed: (n) => jump && n === 'jump', held: { jump }, move: { x: 0, y: 0 } });
    P.update(1 / 60, fake(true), g.camera); // ground jump
    for (let i = 0; i < 12; i++) P.update(1 / 60, fake(false), g.camera);
    const vy1 = P.vel.y, air = !P.onGround;
    P.update(1 / 60, fake(true), g.camera); // jump again in the air
    return { vy1, vy2: P.vel.y, air };
  });
  ok(dj.air && dj.vy2 > dj.vy1 + 2, 'double jump in the air ' + JSON.stringify(dj));
  await page.waitForTimeout(1500);
  // chain: three flowers in quick succession
  const ch = await ev(() => { const g = game; const fs = g.flowers.filter((f) => f.alive && !f.t.goal).slice(0, 3); for (const f of fs) { g.player.setPosition(f.pos.clone()); g.updatePlay(0.016, 0.016); } return { chain: g.chain, max: g.maxChain }; });
  ok(ch.chain >= 3, 'flower chain counts up ' + JSON.stringify(ch));
  // air slam over a Siper breaks its guard
  const sl = await ev(async () => {
    const g = game, V = g._THREE.Vector3, P = g.player;
    const s = g.enemies.find((e) => e.type === 'siper'); for (const e of g.enemies) if (e !== s) e.damage(9999);
    s.setState('chase'); P.setPosition(s.pos.clone().add(new V(0, 2.6, 1.2)), Math.PI); P.vel.set(0, 0, 0); P.onGround = false;
    const h0 = s.hp; P.startSlam();
    for (let i = 0; i < 60 && P.slamming; i++) { P.update(1 / 60, g.input, g.camera); }
    return { h0, h1: s.hp, broken: s.state, guardBroken: s.guardBroken };
  });
  ok(sl.h1 < sl.h0 && sl.guardBroken > 0, 'air slam damages and breaks guard ' + JSON.stringify(sl));
  // synergy storm zaps a nearby enemy
  const sy = await ev(() => {
    const g = game, V = g._THREE.Vector3, P = g.player;
    for (const o of g.enemies) o.damage(9999); const e = new g._Enemy(g, 'hantal', P.pos.clone().add(new V(2, 0, 0)), {}); g.enemies.push(e); e.setState('chase');
    P.overcharge = 5; P.shield = 5; const h0 = e.hp;
    for (let i = 0; i < 90; i++) g.combat.synergyTick(P, 1 / 60);
    const r = { syn: g.combat.synergy(P), h0, h1: e.hp }; P.overcharge = 0; P.shield = 0; e.damage(9999); return r;
  });
  ok(sy.syn === 'storm' && sy.h1 < sy.h0, 'Volt+Kalkan synergy zaps ' + JSON.stringify(sy));
  // dash strike
  const ds = await ev(() => { const g = game, P = g.player; P.dashT = 0.1; P.atk = null; P.startAttack(-1); return { dmg: P.atk.dmg, dash: !!P.atk.dashStrike }; });
  ok(ds.dash && ds.dmg === 20, 'dash strike ' + JSON.stringify(ds));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: process.argv[2] || 'combo.png' });
  ok(!logs.length, 'no console errors');
  console.log(logs.slice(0, 10).join('\n'));
  await browser.close();
})();
