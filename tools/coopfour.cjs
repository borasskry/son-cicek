// Four tabs in one city (and a fifth at the door): places, colours, shared robots and flowers, leaving, falling together.
// Usage: node tools/coopfour.cjs [url] [screenshot dir] [query=net=local]   (query mock=room also checks the live room's limits)
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:4173/', shots = process.argv[3] && process.argv[3] !== '-' ? process.argv[3] : null, query = process.argv[4] || 'net=local';
// a stand-in for the live room of a claude.ai page (query mock=room): same calls, same limits (4 KiB a message, about 40 a second, burst 80)
const mockRoom = () => {
  const me = 'p' + Math.random().toString(36).slice(2, 8), stat = (window.roomStat = { sent: 0, drop: 0, big: 0 }); let tok = 80, last = performance.now();
  const join = async (name) => {
    const ch = new BroadcastChannel('room-' + name), subs = [], watch = [], peers = new Map([[me, { peer: me, sameTab: true, isMe: true, kind: 'viewer' }]]), tell = (joined, left) => watch.forEach((f) => f({ peers: [...peers.values()], joined, left, updated: [] }));
    const add = (id) => { if (!peers.has(id)) { const q = { peer: id, sameTab: false, isMe: false, kind: 'viewer' }; peers.set(id, q); tell([q], []); } };
    ch.onmessage = ({ data: d }) => { if (d.k === 'hi') { add(d.id); if (!d.re) ch.postMessage({ k: 'hi', id: me, re: 1 }); } else if (d.k === 'bye') { const q = peers.get(d.id); if (q) { peers.delete(d.id); tell([], [q]); } } else subs.forEach(([t, f]) => t === d.t && f({ peer: d.id, sameTab: false, kind: 'viewer', topic: t, data: d.d })); };
    ch.postMessage({ k: 'hi', id: me });
    return Object.freeze({ name, peers: () => [...peers.values()], on: (t, f) => { const e = [t, f]; subs.push(e); return () => subs.splice(subs.indexOf(e), 1); }, onPeers: (f) => { watch.push(f); queueMicrotask(() => f({ peers: [...peers.values()], joined: [...peers.values()], left: [], updated: [] })); return () => watch.splice(watch.indexOf(f), 1); },
      emit: async (t, d) => { const n = performance.now(); tok = Math.min(80, tok + (n - last) * 0.04); last = n; if (new TextEncoder().encode(JSON.stringify(d)).length > 4096) { stat.big++; throw new Error('invalid_argument'); } if (tok < 1) { stat.drop++; return; } tok--; stat.sent++; subs.forEach(([q, f]) => q === t && f({ peer: me, sameTab: true, kind: 'viewer', topic: t, data: d })); ch.postMessage({ id: me, t, d: JSON.parse(JSON.stringify(d)) }); },
      leave: async () => { ch.postMessage({ k: 'bye', id: me }); ch.close(); } });
  };
  window.claude = { use: async (n) => (n === 'room' ? Object.freeze({ join }) : null) };
};
let bad = 0; const ok = (c, t, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + t, x); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
  const ctx = await b.newContext({ viewport: { width: 640, height: 320 } }), errs = [];
  const mk = async (n) => {
    const p = await ctx.newPage(); if (/mock=room/.test(query)) await p.addInitScript(mockRoom); p.on('pageerror', (e) => errs.push(n + ': ' + e.message + (e.stack || '').split('\n')[1])); p.on('console', (m) => { if (m.type() === 'error' || /\[net\]/.test(m.text())) errs.push(n + ': ' + m.text()); });
    await p.goto(url + '?q=low&' + query, { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 120000 });
    // simulation on a timer, pictures only on demand
    await p.evaluate(() => { game.loop = () => {}; game.draw = game.renderer.render.bind(game.renderer); Object.defineProperty(document, 'hidden', { get: () => false }); let l = performance.now(); setInterval(() => { const n = performance.now(); game.step(Math.min(0.05, (n - l) / 1000)); game.input.endFrame(); l = n; }, 33); });
    return p;
  };
  const H = await mk('host'), wait = (ms) => H.waitForTimeout(ms), G = []; for (const n of ['Deniz', 'Ece', 'Can', 'Su']) G.push(await mk(n)); const five = G.pop(), all = [H, ...G];
  const until = async (p, f, a, ms = 15000) => { try { await p.waitForFunction(f, a, { timeout: ms, polling: 50 }); return true; } catch { return false; } }, every = async (ps, f, a, ms) => (await Promise.all(ps.map((p) => until(p, f, a, ms)))).every(Boolean);
  const shot = async (p, n) => { if (!shots) return; await p.evaluate(() => { game.updateFocus(); game.draw(0.016, game.time); }); await p.screenshot({ path: `${shots}/${n}.png` }); };
  const join = (p, name, c) => p.evaluate(([name, c]) => { document.querySelector('.co-name input').value = name; game.ui.action('coop'); document.querySelector('.co-code-in').value = c; game.ui.action('coopJoin'); }, [name, c]);
  await H.evaluate(() => { document.querySelector('.co-name input').value = 'Bora'; game.ui.action('coop'); game.ui.action('coopHost'); }); await until(H, () => game.net.host && game.net.link); const code = await H.evaluate(() => game.net.code);
  await join(G[0], 'Deniz', code); await join(G[1], 'Ece', code); ok(await until(H, () => game.net.roster().length === 3, null, 25000), 'iki misafir odada'); await shot(H, 'd-oda');
  await H.evaluate(() => { game.newGame(); game.cutscene?.skip(); setTimeout(() => game.cutscene?.skip(), 300); }); ok(await every(G.slice(0, 2), () => game.net.live && game.state === 'play', null, 30000), 'ikisi şehre girdi');
  await join(G[2], 'Can', code); ok(await until(G[2], () => game.net.live && game.state === 'play', null, 30000), 'dördüncü oyuncu oyun sürerken girdi');
  ok(await every(all, () => game.net.others.length === 3), 'herkes üç arkadaşını görüyor'); const sl = await Promise.all(all.map((p) => p.evaluate(() => game.net.slot ?? 0))); ok(new Set(sl).size === 4, 'dört ayrı renk', sl.join());
  await join(five, 'Su', code); ok(await until(five, () => !game.net.live && !game.net.joining && !game.net.link, null, 25000) && await H.evaluate(() => game.net.players.size === 3), 'beşinci oyuncu alınmadı', await five.evaluate(() => document.querySelector('.co-note, .co-msg, [class*=co-] [role=status]')?.textContent || ''));
  // everybody in one street, fighting
  await Promise.all(all.map((p, i) => p.evaluate((i) => { const P = game.player; P.setPosition(P.pos.clone().set(-38 + i * 1.6, 0, 62), 0); P.maxHp = P.hp = 1e5; }, i))); await wait(1500);
  for (const p of all) { const q = await p.evaluate(() => [game.net.slot ?? 0, game.net.others.map((o) => [o.slot, +o.pos.x.toFixed(2)])]); ok(q[1].every(([s, x]) => Math.abs(x - (-38 + sl.indexOf(s) * 1.6)) < 2.2), 'yerler doğru', JSON.stringify(q)); }
  const t0 = await Promise.all(all.map((p) => p.evaluate(() => window.roomStat?.sent ?? 0))), at = Date.now();
  const ids = await H.evaluate(() => game.enemies.filter((e) => typeof e.nid === 'number' && !e.dead).slice(0, 3).map((e) => e.nid)); await Promise.all(G.map((p, i) => p.evaluate((id) => { game.net.byId(id)?.damage(1e5, null, 0, { kind: 'finisher' }); }, ids[i])));
  ok(await every(all, (ids) => ids.every((id) => { const e = game.net.byId(id); return !e || e.dead; }), ids), 'üç misafirin düşürdüğü robotlar herkeste düştü');
  await G[1].evaluate(() => game.collectFlower(game.flowers.find((f) => f.type === 'ates' && f.alive))); await wait(900); const fl = await Promise.all(all.map((p) => p.evaluate(() => game.flowersGot))); ok(new Set(fl).size === 1, 'çiçek herkese yazıldı', fl.join()); await wait(4000); for (const [i, p] of all.entries()) await shot(p, 'd-sokak' + i);
  if (/mock=room/.test(query)) for (const [i, p] of all.entries()) { const r = await p.evaluate(() => window.roomStat); ok(!r.drop && !r.big, 'canlı oda sınırları aşılmadı', JSON.stringify(r) + ' saniyede ' + ((r.sent - t0[i]) / (Date.now() - at) * 1000).toFixed(1)); }
  // one leaves, the free place is taken by the fifth; the rest keep playing
  await G[0].evaluate(() => game.toMenu()); ok(await every([H, G[1], G[2]], () => game.net.others.length === 2), 'ayrılan herkeste kayboldu'); await five.evaluate(() => game.ui.action('coop')); await join(five, 'Su', code); ok(await until(five, () => game.net.live && game.state === 'play' && game.net.others.length === 3, null, 30000), 'boşalan yere yeni oyuncu girdi');
  // two fall, one helps; then all fall
  const now = [H, G[1], G[2], five], fall = () => { const P = game.player; P.hp = 1; P.invuln = 0; P.shield = 0; P.damage(50, null); }; await G[1].evaluate(fall); await wait(600); ok(await every(now, () => game.state === 'play' || game.player.dead) && await H.evaluate(() => !game.player.dead), 'biri düşünce oyun sürüyor'); await H.evaluate(fall); await G[2].evaluate(fall); await five.evaluate(fall);
  ok(await every(now, () => game.state === 'play' && !game.player.dead && game.player.hp > 1, null, 15000), 'dördü de düşünce takım yeniden başladı');
  await H.evaluate(() => game.toMenu()); ok(await every([G[1], G[2], five], () => !game.net.on, null, 15000), 'oda kapanınca herkes ayrıldı');
  ok(!errs.length, 'konsol temiz', [...new Set(errs)].slice(0, 8).join('\n  ')); await b.close(); console.log(bad ? `${bad} hata` : 'hepsi geçti'); process.exit(bad ? 1 : 0);
})();
