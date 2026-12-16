// Automated smoke test: walk, fight, collect, screenshot. Usage: node tools/playtest.cjs [level] [outPrefix]
const { chromium } = require('playwright');
(async () => {
  const [level = '1', prefix = 'docs/screens/pt'] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('GPU stall'))) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
  await page.goto(`http://localhost:4173/?level=${level}&skip&q=low`, { waitUntil: 'load' });
  await page.waitForTimeout(9000);
  const stat = () => page.evaluate(() => { const g = game, p = g.player; return { state: g.state, pos: [p.pos.x.toFixed(1), p.pos.y.toFixed(2), p.pos.z.toFixed(1)], hp: p.hp, score: g.score, kills: g.kills, flowers: g.flowersGot, enemies: g.enemies.length, combo: g.combo }; });
  console.log('start', JSON.stringify(await stat()));
  await page.keyboard.down('KeyW'); await page.waitForTimeout(2500); await page.keyboard.up('KeyW');
  console.log('walk', JSON.stringify(await stat()));
  await page.keyboard.press('Space'); await page.waitForTimeout(300);
  console.log('jump', JSON.stringify(await stat()));
  // teleport next to first enemy and fight
  await page.evaluate(() => { const e = game.enemies[0]; const P = game.player; P.setPosition(e.pos.clone().add(new P.pos.constructor(0, 0, 1.2)), Math.PI); game.camera.snap(P.pos, 0); });
  for (let i = 0; i < 12; i++) { await page.keyboard.press('KeyJ'); await page.waitForTimeout(140); }
  await page.screenshot({ path: prefix + '-fight.png' });
  console.log('fight', JSON.stringify(await stat()));
  await page.keyboard.down('KeyK'); await page.waitForTimeout(800); await page.keyboard.up('KeyK');
  await page.keyboard.press('ShiftLeft'); await page.waitForTimeout(500);
  console.log('shoot', JSON.stringify(await stat()));
  // collect flowers by teleporting
  await page.evaluate(() => { for (const f of game.flowers) if (f.alive && !f.t.goal) { game.player.setPosition(f.pos.clone()); game.updatePlay(0.016, 0.016); } });
  console.log('collect', JSON.stringify(await stat()));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: prefix + '-after.png' });
  // fall test: drop player below killY
  // move (not setPosition: that also resets safePos, so the respawn would land below the kill plane too)
  await page.evaluate(() => { const P = game.player; P.pos.y = game.level.col.killY - 1; });
  await page.waitForTimeout(2500);
  console.log('fall', JSON.stringify(await stat()), await page.evaluate(() => game.deaths));
  for (let i = 0; i < 20 && (await page.evaluate(() => game.state)) !== 'play'; i++) await page.waitForTimeout(1000);
  // kill all enemies (arenas) then go to goal
  await page.evaluate(() => { for (const e of game.enemies) e.damage(9999); });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const f = game.flowers.find((f) => f.t.goal); if (f) { game.player.setPosition(f.pos.clone().add(new f.pos.constructor(0, 0, 0.3))); } });
  await page.waitForTimeout(4000);
  console.log('goal', JSON.stringify(await stat()), await page.evaluate(() => ({ arena: game.arena && game.arena.locked, goalAlive: game.flowers.find((f) => f.t.goal)?.alive })));
  for (let i = 0; i < 12 && (await page.evaluate(() => game.state)) === 'cine'; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1200); }
  console.log('end', JSON.stringify(await stat()));
  await page.screenshot({ path: prefix + '-end.png' });
  console.log(logs.slice(0, 20).join('\n'));
  await browser.close();
})();
