// Two tabs, one city: opens a room in the first page, joins from the second over the local link and checks that
// players, robots, hits, flowers, bombs, the fallen/help rule, yards and leaving work on both sides.
// Usage: node tools/cooptest.cjs [url] [screenshot dir] [query=net=local]
// Real WebRTC: run tools/nostrrelay.cjs, then pass relay=ws://localhost:7447 as the query.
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
  await shot(H, 'sokak');
  // robots: same place on both sides, they chase the guest too
  await H.evaluate(() => { const g = game; g.player.setPosition(g.player.pos.clone().set(-36, 0, 94), 0); g.player.invuln = 1e9; }); await G.evaluate(() => { game.player.setPosition(game.player.pos.clone().set(-35, 0, 60), 0); game.player.maxHp = game.player.hp = 1e5; });
  ok(await until(H, () => game.enemies[0].foe?.remote && ['chase', 'windup', 'strike', 'recover'].includes(game.enemies[0].state), null, 12000), 'robot misafiri kovalıyor');
  await wait(600); const [e1, e2] = [await H.evaluate(() => game.enemies[0].pos.toArray()), await G.evaluate(() => [...game.enemies[0].pos.toArray(), game.enemies[0].state])]; ok(Math.hypot(e1[0] - e2[0], e1[2] - e2[2]) < 1.6, 'robot iki tarafta aynı yerde', e2[3]);
  ok(await until(G, () => game.player.hp < 1e5, null, 12000), 'robot misafire vurdu'); await shot(G, 'dovus');
  // hits and a kill from the guest
  const h0 = await H.evaluate(() => game.enemies[0].hp); await G.evaluate(() => { const e = game.enemies[0]; e.damage(10, null, 0, {}); });
  ok(await until(H, (h) => game.enemies[0].hp < h, h0), 'misafirin vuruşu işliyor');
  await G.evaluate(() => { const e = game.byN = game.enemies[0]; e.damage(400, null, 0, {}); }); ok(await until(H, () => game.deadSpawns.has(0)), 'kurucuda robot düştü'); ok(await until(G, () => game.byN.dead && !game.byN.alive), 'misafirde robot düştü'); ok(await G.evaluate(() => game.kills === 1), 'puan iki tarafa da');
  // flowers belong to the team
  await G.evaluate(() => { game.bombs.inv = {}; game.collectFlower(game.flowers.find((f) => f.type === 'ates' && f.alive)); }); await wait(500);
  ok(await until(H, () => game.bombs.inv.ates >= 1), 'misafirin çiçeği kurucuya da geldi');
  await H.evaluate(() => game.collectFlower(game.flowers.find((f) => f.type === 'buz' && f.alive))); await wait(500); ok(await until(G, () => game.bombs.inv.buz >= 1) && await G.evaluate(() => game.flowersGot) === await H.evaluate(() => game.flowersGot), 'kurucunun çiçeği misafire de geldi');
  // bombs
  const id = await H.evaluate(() => { const g = game, e = g.enemies.find((q) => q.type === 'hantal' && !q.dead); return e.nid; });
  await G.evaluate((id) => { const g = game, e = g.net.byId(id), P = g.player; P.setPosition(e.home.clone().add({ x: 4, y: 0, z: 0 }), -1.57); g.camera.yaw = Math.PI / 2; }, id); await wait(900);
  const b0 = await H.evaluate((id) => game.net.byId(id).hp, id); await G.evaluate(() => { game.bombs.sel = 'buz'; game.bombs.throwBomb(); });
  ok(await until(H, ([id, h]) => game.net.byId(id).hp < h && game.net.byId(id).frozen, [id, b0]), 'misafirin buz bombası kurucuda dondurdu'); ok(await until(G, (id) => game.net.byId(id).frozen && game.bombs.ices.length, id), 'donma misafirde görünüyor'); await shot(G, 'buz');
  // fallen and helped up
  await G.evaluate(() => { const P = game.player; P.hp = 5; P.maxHp = 100; P.shield = 0; P.invuln = 0; P.damage(50, null); }); ok(await until(H, () => game.net.others[0].dead), 'misafir yere düştü'); await wait(300); await shot(G, 'yerde');
  await H.evaluate(() => { const q = game.net.others[0]; game.player.setPosition(q.pos.clone().add({ x: 1, y: 0, z: 0 }), -1.57); game.player.invuln = 1e9; }); await wait(200); await H.evaluate(() => { game.input.tap.interact = true; game.net.help && (game.net.help.on = true); }); await wait(900); await shot(H, 'kaldir');
  ok(await until(G, () => game.state === 'play' && !game.player.dead && game.player.hp > 0), 'kurucu misafiri kaldırdı');
  // pausing does not stop the other side
  const t0 = await H.evaluate(() => { game.pause(); return game.levelTime; }); await wait(300); ok(await until(G, () => game.net.others[0].away), 'ara verdiği görünüyor'); ok(await H.evaluate(() => game.net.clock > 0 && game.state === 'paused'), 'duraklatma ekranı açık'); await shot(H, 'duraklat'); await H.evaluate(() => game.resume()); void t0;
  // a district flower opens for both (the missions themselves: tools/coopmission.cjs)
  await G.evaluate(() => { game.player.hp = game.player.maxHp = 1e5; }); await H.evaluate(() => game.world.yards[0].mission.finish()); ok(await until(G, () => game.world.yards[0].cleared && !game.world.yards[0].kok.sealed), 'mahalle çiçeği iki tarafta açıldı');
  await G.evaluate(() => game.collectFlower(game.world.yards[0].kok)); ok(await until(H, () => game.world.taken === 1), 'Kök Çiçeği takıma yazıldı');
  // everybody down: the whole team starts again
  await H.evaluate(() => { const P = game.player; P.hp = 1; P.invuln = 0; P.shield = 0; P.damage(50, null); }); await G.evaluate(() => { const P = game.player; P.hp = 1; P.invuln = 0; P.shield = 0; P.damage(50, null); });
  ok(await until(H, () => game.state === 'play' && !game.player.dead, null, 9000) && await until(G, () => game.state === 'play' && !game.player.dead, null, 9000), 'herkes düşünce takım yeniden başladı');
  // boss
  await H.evaluate(() => { for (const y of game.world.yards) { if (!y.mission.done) y.mission.finish(); } }); await wait(700); await H.evaluate(() => { for (const y of game.world.yards) if (!y.taken) game.collectFlower(y.kok); });
  ok(await until(G, () => game.world.ready), 'bütün Kök Çiçekleri iki tarafta');
  await G.evaluate(() => { game.player.hp = game.player.maxHp = 1e5; game.player.setPosition(game.player.pos.clone().set(2, 0, 20), 3); }); ok(await until(H, () => game.boss.active), 'KOLOS uyandı (kurucu uzakta)'); ok(await until(G, () => game.boss.active, null, 9000), 'KOLOS misafirde uyandı');
  await G.evaluate(() => game.cutscene?.skip()); await H.evaluate(() => { game.player.invuln = 1e9; }); ok(await until(G, () => game.boss.net.list.length > 2 && game.state === 'play'), 'KOLOS eşitleniyor'); await wait(1500); await shot(G, 'kolos');
  await G.evaluate(() => game.boss.damage(300, null, 0)); ok(await until(H, () => game.boss.hp < game.boss.maxHp), 'KOLOS hasar aldı');
  await H.evaluate(() => { game.boss.lastPhase = 3; game.boss.damage(1e6); }); ok(await until(G, () => game.boss.dead), 'KOLOS iki tarafta düştü'); ok(await until(G, () => game.state === 'cine', null, 12000), 'final misafirde başladı');
  // leaving
  const run = await G.evaluate(() => JSON.stringify(game.save.run ?? null)); ok(run === 'null', 'misafirin kendi kaydına dokunulmadı'); await H.evaluate(() => game.toMenu()); ok(await until(G, () => !game.net.on), 'oda kapanınca misafir tek başına kaldı');
  if (/mock=room/.test(query)) for (const p of [H, G]) { const r = await p.evaluate(() => window.roomStat); ok(!r.drop && !r.big, 'canlı oda sınırları aşılmadı', JSON.stringify(r)); }
  ok(!errs.length, 'konsol temiz', [...new Set(errs)].slice(0, 8).join('\n  ')); await b.close(); console.log(bad ? `${bad} hata` : 'hepsi geçti'); process.exit(bad ? 1 : 0);
})();
