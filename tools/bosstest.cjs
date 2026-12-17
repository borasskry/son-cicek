// Boss smoke test on level 5: trigger intro, fight with invuln player, screenshots.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('GPU stall'))) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
  await page.goto(`http://localhost:4173/?level=5&skip&q=low`, { waitUntil: 'load' });
  await page.waitForTimeout(9000);
  const stat = () => page.evaluate(() => { const g = game, p = g.player, b = g.boss; return { state: g.state, pos: [p.pos.x.toFixed(1), p.pos.z.toFixed(1)], hp: Math.round(p.hp), boss: b && { st: b.state, hp: Math.round(b.hp), ph: b.phase, act: b.active, dead: b.dead }, enemies: g.enemies.filter(e => !e.dead).length, score: g.score, t: g.time.toFixed(1), timers: (g.timers || []).map((x) => x.t.toFixed(1)) }; });
  console.log('start', JSON.stringify(await stat()));
  await page.evaluate(() => { const P = game.player; P.setPosition(new P.pos.constructor(0, 0, -24)); });
  await page.waitForTimeout(1500);
  console.log('intro', JSON.stringify(await stat()));
  await page.screenshot({ path: 'docs/screens/boss-intro.png' });
  await page.waitForTimeout(4500);
  console.log('after intro', JSON.stringify(await stat()));
  await page.screenshot({ path: 'docs/screens/boss-fight.png' });
  // god mode & fight: teleport near boss and spam attacks
  for (let r = 0; r < 14; r++) {
    await page.evaluate(() => { const P = game.player, b = game.boss; P.hp = P.maxHp; P.energy = 100; const d = P.pos.clone().sub(b.pos); d.y = 0; if (d.length() > 3) { d.setLength(2.6); P.setPosition(b.pos.clone().add(d)); } });
    for (let i = 0; i < 8; i++) { await page.keyboard.press('KeyJ'); await page.waitForTimeout(120); }
    await page.keyboard.down('KeyK'); await page.waitForTimeout(300); await page.keyboard.up('KeyK');
    await page.evaluate(() => { const b = game.boss; if (b.active && !b.dead) b.damage(60); });
    for (let k = 0; k < 10 && (await page.evaluate(() => game.state)) === 'cine'; k++) { await page.keyboard.press('Enter'); await page.waitForTimeout(600); }
    console.log('r' + r, JSON.stringify(await stat()));
    if (r === 6) await page.screenshot({ path: 'docs/screens/boss-mid.png' });
    if (await page.evaluate(() => game.boss.dead)) break;
  }
  await page.waitForTimeout(+(process.env.ENDWAIT || 6000));
  console.log('end', JSON.stringify(await stat()), await page.evaluate(() => game.time.toFixed(1)));
  await page.screenshot({ path: 'docs/screens/boss-end.png' });
  await page.waitForTimeout(4000);
  console.log('end2', JSON.stringify(await stat()));
  await page.screenshot({ path: 'docs/screens/boss-end2.png' });
  console.log(logs.slice(0, 20).join('\n'));
  await browser.close();
})();
