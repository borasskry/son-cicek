// The five district missions across two tabs: the guest does the work, the host's city has to follow, and back.
// Usage: node tools/coopmission.cjs [url] [screenshot dir] [query=net=local] [only=blackout|thief|valves|storm|seed|events]
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:4173/', shots = process.argv[3] && process.argv[3] !== '-' ? process.argv[3] : null, query = process.argv[4] || 'net=local';
let bad = 0; const ok = (c, t, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + t, x); if (!c) bad++; };
(async () => {
  const b_ = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
  const ctx = await b_.newContext({ viewport: { width: 640, height: 320 } }), errs = [];
  const mk = async (n) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(n + ': ' + e.message + (e.stack || '').split('\n')[1])); p.on('console', (m) => { if (m.type() === 'error' || /\[net\]/.test(m.text())) errs.push(n + ': ' + m.text()); });
    await p.goto(url + '?q=low&' + query, { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 120000 });
    // simulation on a timer, pictures only on demand
    await p.evaluate(() => { game.loop = () => {}; game.draw = game.renderer.render.bind(game.renderer); Object.defineProperty(document, 'hidden', { get: () => false }); let l = performance.now(); setInterval(() => { const n = performance.now(); game.step(Math.min(0.05, (n - l) / 1000)); game.input.endFrame(); l = n; }, 16); });
    return p;
  };
  const H = await mk('host'), G = await mk('guest'), wait = (ms) => H.waitForTimeout(ms);
  const until = async (p, f, a, ms = 8000) => { try { await p.waitForFunction(f, a, { timeout: ms, polling: 50 }); return true; } catch { return false; } };
  const shot = async (p, n) => { if (!shots) return; await p.evaluate(() => { game.updateFocus(); game.draw(0.016, game.time); }); await p.screenshot({ path: `${shots}/${n}.png` }); };
  await H.evaluate(() => { game.save.netName = 'Bora'; document.querySelector('.co-name input').value = 'Bora'; game.ui.action('coop'); }); await shot(H, 'menu'); await H.evaluate(() => game.ui.action('coopHost'));
  ok(await until(H, () => game.net.host && game.net.link), 'oda açıldı'); const code = await H.evaluate(() => game.net.code);
  await G.evaluate((c) => { document.querySelector('.co-name input').value = 'Deniz'; game.ui.action('coop'); document.querySelector('.co-code-in').value = c; game.ui.action('coopJoin'); }, code);
  ok(await until(H, () => game.net.roster().length === 2, null, 25000), 'misafir odada görünüyor'); await wait(200); await shot(H, 'oda'); await shot(G, 'bekleme');
  await H.evaluate(() => { game.newGame(); game.cutscene?.skip(); setTimeout(() => game.cutscene?.skip(), 300); });
  ok(await until(G, () => game.net.live && game.state === 'play', null, 30000), 'misafir şehre girdi');
  ok(await until(G, () => game.net.others.length === 1), 'misafir kurucuyu görüyor'); ok(await until(H, () => game.net.others.length === 1), 'kurucu misafiri görüyor');
  // movement
  await G.evaluate(() => { const P = game.player.pos; game.player.setPosition(P.clone().set(-36, 0, 80), 0); }); await wait(900);
  const hp = await H.evaluate(() => game.net.others[0].pos.toArray()); ok(Math.hypot(hp[0] + 36, hp[2] - 80) < 0.3, 'konum eşit', hp.map((v) => v.toFixed(2)).join());
  const only = process.argv[5], run = (k) => !only || only === k;
  await H.evaluate(() => { const g = game; for (const e of g.enemies) { e.pos.set(0, -60, 0); e.update = () => {}; } g.player.invuln = 1e9; });
  const go = (p, x, y, z) => p.evaluate(([x, y, z]) => { const P = game.player; P.setPosition(P.pos.clone().set(x, y, z), 0); P.vel.set(0, 0, 0); P.invuln = 1e9; P.hp = P.maxHp; }, [x, y, z]);
  const M = (k) => `game.world.missions.find((m) => m.y.key === '${k}')`, ev = (p, s) => p.evaluate(s), wf = (p, s, ms) => until(p, s, null, ms), st = (k) => Promise.all([H, G].map((p) => ev(p, `JSON.stringify(${M(k)}.netSnap())`)));
  const both = async (k, t) => { ok(await wf(H, `${M(k)}.done`, 6000) && await wf(G, `${M(k)}.done && game.world.yards.find((y) => y.key === '${k}').cleared`, 6000), t, (await st(k)).join(' ')); };
  if (run('valves')) {
    await go(G, -108, 0.4, -52); const m = M('canal'); await ev(G, `${m}.act('turn', 0)`); ok(await wf(H, `${m}.s.open[0] && ${m}.s.t > 90`), 'misafir vanayı açtı'); ok(await wf(G, `${m}.s.open[0] && game.world.hud.owner === ${m}`), 'süre misafirde görünüyor'); await shot(G, 'vana');
    const r = await Promise.all([H, G].map((p) => ev(p, 'game.world.time'))); ok(Math.abs(r[0] - r[1]) < 0.25, 'ortak saat', r.map((v) => v.toFixed(2)).join());
    await ev(H, `${m}.act('turn', 1)`); await ev(G, `${m}.act('turn', 2)`); await both('canal', 'kanal görevi iki tarafta bitti');
  }
  if (run('thief')) {
    const m = M('market'); await go(G, -72, 0.2, 78); ok(await wf(H, `${m}.s.phase === 1`), 'Saksağan misafiri görünce çaldı'); ok(await wf(G, `${m}.bird && game.enemies.includes(${m}.bird)`), 'Saksağan misafirde de var'); await wait(700);
    const p = await Promise.all([H, G].map((q) => ev(q, `${m}.bird.pos.toArray()`))); ok(Math.hypot(p[0][0] - p[1][0], p[0][2] - p[1][2]) < 2.5, 'aynı yerde', p.map((q) => q.map((v) => v.toFixed(1))).join(' | ')); await shot(G, 'saksagan');
    for (let i = 0; i < 3; i++) { await ev(G, `${m}.bird.damage(10, null, 0, { kind: 'jab' })`); ok(await wf(H, `${m}.s.hp === ${2 - i}`, 3000), `vuruş ${i + 1}`); if (i < 2) await wait(1700); } await both('market', 'çarşı görevi bitti');
    const k = await Promise.all([H, G].map((q) => ev(q, `${m}.y.kok.pos.toArray()`))); ok(Math.hypot(k[0][0] - k[1][0], k[0][2] - k[1][2]) < 0.5, 'çiçek aynı yere düştü');
  }
  if (run('seed')) {
    const m = M('garden'), hx = await ev(H, `[${m}.pl.position.x, ${m}.pl.position.z]`); await go(G, hx[0] + 3, 0.3, hx[1] + 3); await ev(G, `${m}.act('plant')`); ok(await wf(H, `${m}.s.phase === 1`), 'misafir tohumu ekti'); ok(await wf(G, `${m}.bugs.length > 0`, 12000), 'böcekler misafirde'); await wait(600); await shot(G, 'sera');
    await ev(G, `${m}.act('open', 1)`); ok(await wf(G, `${m}.tu[1].on > 0`), 'fıskiye iki tarafta'); await ev(G, `${m}.bugs[0].damage(50, null, 0, { kind: 'jab' })`); ok(await wf(G, 'game.kills > 0', 4000), 'misafir böcek ezdi');
    await ev(H, `${m}.lose()`); ok(await wf(G, `!${m}.s.phase && !game.enemies.some((e) => e.type === 'bocek')`, 4000), 'fide solunca böcekler misafirden de gitti'); await ev(H, `${m}.s.phase = 1, ${m}.win()`); await both('garden', 'sera görevi bitti');
  }
  if (run('storm')) {
    const m = M('roofs'); await go(G, 70, await ev(G, `${m}.an[0].y + 0.1`), 66); await ev(G, `${m}.start(0)`); ok(await ev(G, 'game.player.frozen'), 'misafir anteni ayarlıyor'); await ev(G, `${m}.stop(), ${m}.act('tuned', 0)`); ok(await wf(H, `${m}.s.ant[0]`), 'anten kurucuda'); await wait(400);
    const d = await Promise.all([H, G].map((q) => ev(q, `[${m}.dr[0].x, ${m}.dr[0].z]`))); ok(Math.hypot(d[0][0] - d[1][0], d[0][1] - d[1][1]) < 1, 'projektörler aynı yerde'); await ev(G, `${m}.act('blind', 0)`); ok(await wf(H, `${m}.dr[0].stun > 0`), 'misafir projektörü kör etti'); await shot(G, 'cati');
    await ev(H, `${m}.act('tuned', 1)`); await ev(G, `${m}.act('tuned', 2)`); ok(await wf(G, `${m}.s.phase === 1`), 'fırtına başladı'); await go(G, 82.2, await ev(G, `${m}.rods[0].ring.parent.position.y + 0.1`), 59.5);
    ok(await wf(G, `${m}.s.rod[0] === 1`, 9000), 'yıldırım misafirin yanındaki paratonere düştü'); await ev(H, `${m}.s.rod = [1, 1, 1], ${m}.burst()`); await both('roofs', 'çatı görevi bitti');
  }
  if (run('blackout')) {
    const m = M('factory'), c = await ev(H, `[${m}.doors[0].d.position.x, ${m}.doors[0].d.position.z]`); await go(G, c[0] + 9, 0.3, c[1]); ok(await wf(H, `${m}.s.phase === 1`), 'misafir santrale girdi'); ok(await wf(G, `${m}.s.phase === 1 && ${m}.hunter?.net && game.gate?.includes('attack')`), 'karanlıkta silahları kapandı'); ok(await ev(H, '!game.gate'), 'dışarıdaki kurucunun silahı duruyor');
    ok(await ev(H, `!${m}.doors[0].b.active`) && await ev(G, `${m}.doors[0].b.active`), 'dışarıdaki arkadaş girebiliyor, içerideki çıkamıyor'); await wait(1500); await shot(G, 'karanlik');
    await ev(G, `${m}.hide(${m}.lk[0])`); ok(await wf(H, 'game.net.others[0].hidden'), 'saklandığı görülüyor'); await wait(300); await shot(G, 'dolap'); await ev(G, `${m}.unhide()`);
    for (let i = 0; i < 3; i++) await ev(G, `${m}.act('take', ${i})`); ok(await wf(G, `${m}.carried === 3`), 'sigortalar toplandı'); for (let i = 0; i < 3; i++) { await ev(i === 1 ? H : G, `${m}.act('insert')`); await wait(350); }
    ok(await wf(H, `${m}.s.phase === 2`), 'güç geldi'); ok(await wf(G, '!game.gate && game.enemies.some((e) => e.type === "avci" && e.net)', 5000), 'Avcı misafirde dövüşe hazır'); await wait(500); await shot(G, 'avci'); await ev(H, `${m}.foe.damage(1e6, null, 0, { kind: 'finisher' })`); await both('factory', 'santral görevi bitti');
  }
  if (run('events')) {
    const c = 'game.world.events.cur'; await go(H, -36, 0.1, 50); await go(G, -36, 0.1, 54); await ev(H, `(game.world.events.wait = 1e9, game.world.events.start('kargo'), 1)`); ok(await wf(G, `${c}?.id === 'kargo'`), 'kapsül misafire de düştü');
    const a = await ev(H, `[${c}.at.x, ${c}.at.y, ${c}.at.z]`); ok(await wf(H, `${c}.fall <= 0`) && await wf(G, `${c}.fall <= 0`), 'yere indi'); await go(G, a[0] + 1.6, a[1] + 0.1, a[2] + 1.6); ok(await wf(H, `${c}.open > 0.1`), 'misafir kilidi açıyor'); ok(await wf(G, `game.enemies.filter((e) => typeof e.nid === 'string' && !e.dead).length >= 2 && ${c}.open > 0.15`), 'yağmacılar misafirde'); await shot(G, 'kapsul');
    await ev(H, `${c}.open = 0.98`); ok(await wf(H, `${c}.got > 0`) && await wf(G, `${c}.got > 0 && game.weapons.ground.length > 0`), 'kapsül iki tarafta açıldı'); await ev(H, `${c}.gone = true`); ok(await wf(G, `!${c}`), 'kapsül kalktı');
    await go(H, -36, 0.1, 50); await ev(H, `(() => { const E = game.world.events; for (const e of game.enemies) if (typeof e.nid === 'string') e.update = () => {}; for (let i = 0; i < 9 && E.cur?.id !== 'yaris'; i++) E.start('yaris'); })()`); ok(await wf(G, `${c}?.id === 'yaris'`), 'yarış misafirde'); const b = await ev(H, `[${c}.at.x, ${c}.at.z]`);
    await go(H, b[0] + 1, 0.1, b[1]); await go(G, b[0] - 1, 0.1, b[1]); await wait(300); await ev(G, `${c}.call.use ? ${c}.call.use() : ${c}.call.interact()`); ok(await wf(H, `${c}.phase === 2`, 6000) && await wf(G, `${c}.phase === 2 && ${c}.in`, 6000), 'misafir yarışı başlattı');
    const n = await ev(G, `${c}.route.length`); await wait(300); ok(await wf(H, `/sıradasın/.test(game.world.hud.el?.textContent || document.body.textContent)`), 'sıralama görünüyor'); await shot(G, 'yaris');
    for (let i = 0; i < n; i++) { const r = await ev(G, `${c}.route[${i}] && [${c}.route[${i}].x, ${c}.route[${i}].z]`); await go(G, r[0], 0.1, r[1]); if (!(await wf(G, `${c}.i > ${i}`, 3000))) { ok(0, 'halka ' + i); break; } }
    ok(await wf(H, `${c}.win === 1`) && await wf(G, `${c}.win === 1`), 'misafir yarışı kazandı');
  }
  ok(!errs.length, 'konsol temiz', errs.slice(0, 6).join('\n')); await b_.close(); console.log(bad ? `${bad} sorun` : 'hepsi geçti'); process.exit(bad ? 1 : 0);
})();
