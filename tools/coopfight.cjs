// The fight rules across two tabs: a friend's parry, guard, finisher and thrown bombs must count in the host's city.
// Usage: node tools/coopfight.cjs [url] [screenshot dir] [query=net=local]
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
  // both on the open market street, every other robot out of the way
  const AT = [-36, 0, 94];
  await H.evaluate((A) => { const g = game; for (const e of g.enemies) e.pos.set(0, -60, 0), (e.update = () => {}); g.player.setPosition(g.player.pos.clone().set(A[0], 0, A[2] + 14), 0); g.player.invuln = 1e9; window.put = (t, x, z, o = {}) => { const e = g.spawnEnemy(t, g.player.pos.clone().set(A[0] + x, 0, A[2] + z), { yaw: 0, alert: true }); e.cd = 99; Object.assign(e, o); return e; }; }, AT);
  await G.evaluate((A) => { const P = game.player; P.setPosition(P.pos.clone().set(...A), Math.PI); P.maxHp = P.hp = 1000; P.energy = 100; window.log = []; const o = P.damage; P.damage = function (...a) { const r = o.apply(this, a); window.log.push([r, a[2]?.kind || null, a[0]]); return r; }; }, AT);
  const put = (t, x, z, o) => H.evaluate(([t, x, z, o]) => { window.E = window.put(t, x, z, o); }, [t, x, z, o]);
  const mine = (t) => until(G, (t) => { window.E = game.enemies.filter((e) => e.type === t && typeof e.nid === 'string' && !e.dead).pop(); return !!E; }, t);
  const clear = async () => { await H.evaluate(() => { for (const e of game.enemies) if (typeof e.nid === 'string' && !e.dead) e.damage(1e6, null, 0, { kind: 'finisher' }); }); await wait(300); await G.evaluate((A) => { const P = game.player; P.setPosition(P.pos.clone().set(...A), Math.PI); P.vel.set(0, 0, 0); P.hp = 1000; P.fin = null; window.log.length = 0; }, AT); await wait(1300); };
  ok(await H.evaluate(() => game.noSlow) && await G.evaluate(() => game.noSlow), 'ağır çekim kapalı');
  const dbg = (p) => p.evaluate(() => ({ st: E.state, t: E.t, hp: E.hp, dead: E.dead, p: E.pos.toArray().map((v) => +v.toFixed(1)), me: game.player.pos.toArray().map((v) => +v.toFixed(1)), gb: E.guardBroken, yaw: E.yaw, foe: E.foe?.slot ?? 'ben', st2: game.state }));
  // parry
  await put('cakal', 0, -2.4); ok(await mine('cakal'), 'yeni robot misafirde de çıktı');
  await G.evaluate(() => { window.pt = setInterval(() => { game.player.parryT = 0.3; }, 10); }); await H.evaluate(() => { E.sees = true; E.cd = 0; E.begin('pounce'); });
  ok(await until(G, () => log.some((l) => l[0] === 'parry')), 'misafir savuşturdu', JSON.stringify(await G.evaluate(() => log))); ok(await until(H, () => E.state === 'broken', null, 1500), 'savuşturma kurucuda dengeyi kırdı', await H.evaluate(() => E.state)); await G.evaluate(() => clearInterval(pt));
  ok(await until(G, () => E.state === 'broken' && game.fight.finishable(game.player, 9) === E, null, 1500), 'misafir bitirebileceğini görüyor', JSON.stringify([await dbg(G), await dbg(H)])); await shot(G, 'kirik');
  // finisher
  const s0 = await G.evaluate(() => { const s = game.score; game.player.startFinisher(E); return s; }); ok(await until(H, () => E.dead, null, 3000), 'misafirin bitirişi robotu düşürdü'); ok(await until(G, () => E.dead), 'misafirde de düştü'); ok(await G.evaluate((s) => game.score > s, s0), 'puanı misafir aldı'); await clear();
  // carried weapons are seen by the friend, and the thrown shield counts once
  await G.evaluate(() => game.weapons.take('kilic')); ok(await until(H, () => game.net.others[0].held === 'kilic' && !!game.net.others[0].arm), 'kılıç arkadaşın elinde görünüyor'); await wait(150); if (shots) { await H.evaluate(() => { const q = game.net.others[0], c = game.camera.cam, f = q.forward(); game.updateFocus(); c.position.copy(q.pos).addScaledVector(f, 1.9).setY(q.pos.y + 1.1); c.lookAt(q.pos.x, q.pos.y + 0.65, q.pos.z); c.updateMatrixWorld(); game.draw(0.016, game.time); }); await H.screenshot({ path: `${shots}/kilic.png` }); }
  await put('hantal', 0, -4); await mine('hantal'); const d0 = await H.evaluate(() => E.hp);
  await G.evaluate(() => { const P = game.player; game.weapons.take('kalkan'); P.yaw = Math.PI; game.weapons.hit(P, { fire: 'toss' }); }); ok(await until(H, () => game.weapons.seen.length === 1, null, 2000), 'uçan kalkan kurucuda görünüyor'); ok(await until(H, (d) => E.hp < d, d0, 3000), 'kalkan robota işledi'); ok(await until(G, () => !game.weapons.air.length && game.weapons.n === 4), 'kalkan misafire döndü');
  await G.evaluate(() => game.weapons.drop()); ok(await until(H, () => !game.net.others[0].held && !game.weapons.seen.length), 'silah bırakılınca kayboldu'); await clear();
  // elite robots keep their trait on both sides
  await put('hantal', 0, -4, { still: true }); await H.evaluate(() => game._promote(E, 'zirhli')); await mine('hantal'); ok(await until(G, () => E.elite === 'zirhli' && E.plate && E.halo.visible), 'seçkin robot misafirde de zırhlı');
  await H.evaluate(() => { E.takePoise?.(9999); E.poise = 0; E.trait.broke(E); }); ok(await until(G, () => !E.plate && !E.halo.visible && !E.dead), 'zırhın kırıldığı görülüyor'); await clear();
  await put('cakal', 0, -2, { still: true }); await H.evaluate(() => game._promote(E, 'patlayan')); await mine('cakal'); await until(G, () => E.elite === 'patlayan'); await G.evaluate(() => { window.log.length = 0; E.damage(9999, null, 0, { kind: 'finisher' }); }); await until(G, () => E.dead); await G.evaluate(() => { const P = game.player; P.setPosition(E.pos.clone().setY(0), 0); P.invuln = 0; }); ok(await until(G, () => window.log.some((l) => l[1] === 'boom'), null, 4000), 'kararsız robotun patlaması misafiri vurdu', JSON.stringify(await G.evaluate(() => [window.log, E.dead, E.elite, E.scene0 === game.scene, game.player.pos.distanceTo(E.pos), game.timers.length]))); await clear();
  // barrels and live water: same layout, a friend's blow counts once, everybody sees it
  const lay = (p) => p.evaluate(() => JSON.stringify([game.barrels.list.map((b) => b.home.toArray().map(Math.round)), game.puddles.list.map((b) => b.pos.toArray().map(Math.round))])); ok(await lay(H) === await lay(G) && await H.evaluate(() => game.barrels.list.length > 5), 'variller ve sular iki tarafta aynı yerde');
  const away = (p) => p.evaluate((A) => { const B = game.barrels.list[0], W = game.puddles.list[0]; B.pos.set(A[0], A[1], A[2] - 1.4); W.pos.set(A[0] + 4, A[1], A[2] - 4); W.m.position.set(A[0] + 4, A[1] + 0.03, A[2] - 4); W.rest = 0; }, AT); await away(H); await away(G);
  await put('hantal', 0, -6, { still: true }); await mine('hantal'); await H.evaluate(() => { E.hits = 0; const d = E.damage; E.damage = function (...a) { E.hits++; return d.apply(this, a); }; });
  await G.evaluate(() => { const P = game.player; P.yaw = Math.PI; game.barrels.melee(P, { range: 1.9 }); }); ok(await until(H, () => game.barrels.list[0].fly || game.barrels.list[0].dead, null, 1500), 'misafirin varili kurucuda da uçuyor');
  ok(await until(H, () => game.barrels.list[0].dead && E.hits === 1 && E.hp < E.maxHp, null, 3000), 'varil kurucuda patladı, bir kez saydı', await H.evaluate(() => E.hits)); ok(await until(G, () => game.barrels.list[0].dead && E.hp < E.maxHp, null, 2000), 'misafir patlamayı gördü'); await clear();
  await put('cakal', 4, -4, { still: true }); await mine('cakal'); await wait(400); await G.evaluate(() => game.puddles.zap(E)); ok(await until(H, () => E.state === 'broken' && game.puddles.list[0].rest > 0, null, 2000), 'misafirin atışı sudaki robotu çarptı'); ok(await until(G, () => game.puddles.list[0].rest > 0 && E.state === 'broken', null, 2000), 'akım misafirde de görünüyor'); await clear();
  // guard pose is seen by the friend
  await G.evaluate(() => { game.input.virt = setInterval(() => { game.input.held.guard = true; }, 1); const P = game.player.anim, u = P.update; window.un = () => { P.update = u; clearInterval(game.input.virt); game.input.held.guard = false; }; P.update = (dt, s) => u(dt, { ...s, block: true }); });
  ok(await until(H, () => game.net.others[0].raw?.[10]?.block === true && (game.net.others[0].poses.k > 0.5 || /block/.test(game.net.others[0].anim.upKey)), null, 3000), 'savunma duruşu kurucuda görünüyor'); await G.evaluate(() => un());
  // shield
  await put('siper', 0, -1.6); await mine('siper'); await H.evaluate(() => { E.yaw = 0; E.state = 'chase'; }); await wait(400);
  const b = await G.evaluate(() => { const d = game.player.pos.clone().set(0, 0, -1); return [E.damage(10, d, 3, { kind: 'jab' }), E.yaw]; }); await wait(400); ok(b[0] === 'blocked' && await H.evaluate(() => E.hp === E.maxHp), 'kalkan misafirin yumruğunu durdurdu', b);
  await G.evaluate(() => E.damage(34, game.player.pos.clone().set(0, 0, -1), 10, { kind: 'heavy', breaker: true })); ok(await until(H, () => E.guardBroken > 0, null, 1500), 'ağır vuruş kalkanı kırdı', JSON.stringify([await dbg(G), await dbg(H)])); await clear();
  // a walking bomb: hurts the guest, and robots near it only once
  await put('hantal', 2.2, -1.2); await H.evaluate(() => { window.Z = E; Z.hits = 0; const d = Z.damage; Z.damage = function (...a) { Z.hits++; return d.apply(this, a); }; }); await put('saatli', 0.4, -1); await mine('saatli'); await H.evaluate(() => { E.sees = true; E.begin('fuse'); });
  ok(await until(G, () => log.some((l) => l[1] === 'boom'), null, 4000), 'patlama misafiri vurdu', JSON.stringify(await G.evaluate(() => log))); await wait(500); ok(await H.evaluate(() => Z.hits === 1), 'patlama robota bir kez işledi', await H.evaluate(() => Z.hits)); await clear();
  // flyer and medic
  await put('vizilti', 3, -4); await put('onarici', -1, -7); await H.evaluate(() => { window.O = E; const h = window.put('hantal', -2, -5); h.hp *= 0.5; O.sees = true; }); ok(await until(G, () => { const v = game.enemies.filter((e) => e.type === 'vizilti' && !e.dead).pop(); return v && v.pos.y > 1.2; }), 'Vızıltı havada'); ok(await until(G, () => game.enemies.some((e) => e.mending && !e.dead), null, 4000), 'onarma ışını görünüyor'); await shot(G, 'yeni'); await clear();
  // KOLOS: beam seen and felt, balance shared
  await G.evaluate(() => { const P = game.player; P.setPosition(P.pos.clone().set(2, 0, 18), 3); }); await H.evaluate(() => game.bossIntro()); ok(await until(H, () => game.boss.active), 'KOLOS uyandı'); await until(G, () => game.boss.active); await G.evaluate(() => game.cutscene?.skip()); await until(G, () => game.state === 'play'); await wait(300);
  await G.evaluate(() => { log.length = 0; game.player.invuln = 0; }); await H.evaluate(() => { const B = game.boss; B.cd = 99; B.setState('laser'); }); ok(await until(G, () => game.boss.beam.visible, null, 3000), 'ışın misafirde görünüyor'); await shot(G, 'isin'); ok(await until(G, () => log.some((l) => l[1] === 'laser'), null, 3500), 'ışın misafire değdi');
  await H.evaluate(() => { game.boss.setState('idle'); game.boss.beam.visible = false; game.boss.cd = 99; }); await G.evaluate(() => game.boss.damage(20, null, 0, { kind: 'bomb' })); ok(await until(H, () => game.boss.poise < game.boss.poiseMax, null, 2000), 'KOLOS dengesi azaldı'); await H.evaluate(() => game.boss.takePoise(999)); ok(await until(G, () => game.boss.open && game.fight.finishable(game.player, 40) === game.boss, null, 2000), 'KOLOS açıkta: misafir görüyor');
  ok(!errs.length, 'konsol temiz', errs.slice(0, 6).join('\n')); await b_.close(); console.log(bad ? `${bad} sorun` : 'hepsi geçti'); process.exit(bad ? 1 : 0);
})();
