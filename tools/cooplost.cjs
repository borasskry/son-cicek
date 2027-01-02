// Lost lines: a phone that slept, a dropped connection, a reloaded page on either side. Everybody has to find back.
// Usage: node tools/cooplost.cjs [url] [screenshot dir] [query=net=local]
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

  const boot = async (p) => { await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 60000 }); await p.evaluate(() => { game.loop = () => {}; game.draw = game.renderer.render.bind(game.renderer); let l = performance.now(); setInterval(() => { const n = performance.now(); game.step(Math.min(0.1, (n - l) / 1000)); game.input.endFrame?.(); l = n; }, 33); }); };
  await H.evaluate(() => { game.player.invuln = 1e9; const e = game.enemies.find((q) => typeof q.nid === 'number' && !q.dead); window.K = e.nid; });
  // 1. the host gave the guest up, the guest comes back from sleep on the same line
  await H.evaluate(() => { const n = game.net; n.left([...n.players.keys()][0]); }); ok(await until(H, () => game.net.others.length === 1 && game.net.others[0].slot === 1, null, 5000), 'uyuyan misafir geri döndü, rengi aynı');
  // 2. the guest's line breaks; something happens meanwhile
  const sid = await G.evaluate(() => { const l = game.net.link; if (l.ch) { l.ch.close(); l.closed = true; } else l.close(); game.net.lastHost = -99; window.L = game.level; return game.net.sid; }); ok(await until(G, () => game.net.lost > 0), 'misafir kopukluğu fark etti'); await shot(G, 'koptu');
  await H.evaluate(() => { const e = game.enemies.find((q) => q.nid === K); e.damage(1e6, null, 0, { kind: 'finisher' }); }); ok(await G.evaluate(() => game.state === 'play' && game.net.live), 'şehir ekranda kaldı');
  ok(await until(G, () => !game.net.lost && game.net.now - game.net.lastHost < 1, null, 40000), 'kendiliğinden yeniden bağlandı'); ok(await G.evaluate((s) => game.net.sid === s && game.level === L, sid), 'şehir baştan yüklenmedi'); const k = await H.evaluate(() => K); ok(await until(G, (k) => !game.enemies.some((e) => e.nid === k && !e.dead), k), 'arada ölen robot misafirde de gitti'); ok(await H.evaluate(() => game.net.players.size === 1 && game.net.others[0].slot === 1), 'tek gövde, aynı renk');
  // 3. the guest's page is reloaded
  await boot(G); await G.evaluate(() => game.ui.action('coop')); ok(await G.evaluate(() => !document.querySelector('[data-act=coopReturn]').classList.contains('hidden')), 'geri dön düğmesi var'); await shot(G, 'geridon');
  await G.evaluate(() => game.ui.action('coopReturn')); ok(await until(G, () => game.net.live && game.state === 'play', null, 20000), 'misafir sayfayı yenileyince geri döndü'); ok(await until(H, () => game.net.players.size === 1 && game.net.others[0]?.slot === 1), 'yeri ve rengi duruyordu');
  // 4. the host's page is reloaded
  await H.evaluate(() => game.saveRun()); await boot(H); await G.evaluate(() => { game.net.lastHost = -99; }); await H.evaluate(() => { game.ui.action('coop'); return game.ui.action('coopReturn'); }); ok(await until(H, () => game.net.host && game.net.live && game.state === 'play', null, 20000), 'kurucu odayı aynı kodla açtı');
  ok(await until(G, (s) => game.net.sid !== s && !game.net.joining && game.net.live && !game.net.lost && game.state === 'play', sid, 30000), 'misafir kendiliğinden geri girdi', JSON.stringify(await Promise.all([H, G].map((p) => p.evaluate(() => { const n = game.net; return [n.role, n.code, n.live, n.joining, n.lost, n.now, n.hostId, n.sid, [...(n.link?.peers || [])], [...n.players].map(([k, p]) => [k, p.slot, p.uid, !!p.root]), n.slot, game.state]; }))))); ok(await until(H, () => game.net.others.length === 1), 'kurucu misafiri görüyor'); await wait(600);
  const q = await Promise.all([H.evaluate(() => game.net.others[0].pos.toArray()), G.evaluate(() => game.player.pos.toArray())]); ok(Math.hypot(q[0][0] - q[1][0], q[0][2] - q[1][2]) < 0.5, 'konum yine eşit', JSON.stringify([q, await G.evaluate(() => [game.state, game.player.dead, game.net.lost, game.net.hostId, [...game.net.players.keys()]]), await H.evaluate(() => [game.net.others.map((o) => [o.slot, o.raw?.slice(0, 10), o.line.list.length, game.net.now - o.line.at]), [...game.net.players.keys()], game.player.pos.toArray()])]));
  // 5. leaving on purpose is final
  await G.evaluate(() => game.toMenu()); ok(await until(H, () => game.net.players.size === 0 && !game.net.gone.size), 'bilerek ayrılan bekletilmiyor'); ok(await G.evaluate(() => !game.net.room), 'geri dön düğmesi kalktı');
  ok(!errs.length, 'konsol temiz', errs.slice(0, 6).join('\n')); await b_.close(); console.log(bad ? `${bad} sorun` : 'hepsi geçti'); process.exit(bad ? 1 : 0);
})();
