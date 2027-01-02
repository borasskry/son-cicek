// Fight system: every verb and every robot's question. Time is driven by the test. Usage: node tools/fighttest.cjs [url]
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = []; let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + m); };
  const open = async () => {
  const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: 915, height: 412 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message + '\n' + e.stack)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low&skip&level=5', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play', null, { timeout: 90000 });
  await p.evaluate(() => {
    const g = game, V = g._THREE.Vector3; g.loop = () => {}; window.Kolos = g.boss.constructor; window.bossAt = [g.boss.home.clone(), g.boss.center.clone()]; g.boss.dispose(); g.boss = null; g.arena = null; g.onBossDefeated = () => {};
    const home = g.player.pos.clone(); window.P = g.player; window.V = V; g.noSlow = true; g.input.lastDevice = 'touch';
    window.run = (n, f) => { for (let i = 0; i < n; i++) { if (f && f(i) === false) return i; g.step(1 / 60); g.input.endFrame(); } return n; };
    window.tap = (a) => (g.input.tap[a] = true); window.hold = (a, v) => (g.input.touchBtn[a] = v);
    // clean stage; robots stand north of the player, both facing each other
    window.stage = (...list) => { for (const e of g.enemies) { e.alive = false; e.dispose(); } g.enemies = []; g.combat.clear(); g.weapons.clear(); g.input.touchBtn = {}; g.input.tap = {}; P.reset(); P.maxHp = 100; P.hp = 100; P.setPosition(home.clone(), Math.PI); g.camera.snap(P.pos, 0); g.state = 'play'; g._lastWind = -9;
      const L = list.map(([t, x, z]) => { const e = g.spawnEnemy(t, home.clone().add(new V(x, 0, z)), { yaw: 0, alert: true }); e.cd = 99; return e; }); run(40); return L; };
  });
  return p; };
  const only = process.argv[3], p = await open();
  const T = async (name, f) => { if (only === 'duel') return; let r; try { r = await p.evaluate(f); } catch (e) { r = { ok: false, err: e.message.slice(0, 300) }; } ok(r.ok, name + ' ' + JSON.stringify(r)); };

  await T('tap string is jab, jab, hook', () => { stage(); const k = []; run(80, (i) => { if (i % 6 === 0) tap('attack'); if (P.atk && P.atk !== stage.a) k.push((stage.a = P.atk).type); }); return { ok: k.join().startsWith('jab,jab,hook'), k }; });
  await T('hold gives heavy / launcher / spin by step', () => { const r = []; for (const n of [0, 1, 2]) { stage(); for (let i = 0; i < n; i++) { tap('attack'); run(1); run(40, () => !!P.atk); } hold('attack', true); run(30); hold('attack', false); run(4); r.push(P.atk?.type); } return { ok: r.join() === 'heavy,uppercut,spin', r }; });
  await T('mashing a jackal makes it hop away', () => { const [e] = stage(['cakal', 0, -1.3]); let hop = false; run(150, (i) => { if (i % 8 === 0) tap('attack'); hop ||= e.state === 'hop'; }); const o = e; return { ok: hop && !e.dead, hp: e.hp, log: window.lg }; });
  await T('a parried pounce breaks the jackal', () => { const [e] = stage(['cakal', 0, -2.2]); e.cd = 0; e.forced = 'pounce'; let r; const o = P.damage; P.damage = function (...a) { const v = o.apply(this, a); if (a[2]) r = v; return v; }; run(160, () => { if (e.atk && e.state !== 'chase' && e.atk.wind + e.atk.hit - (e.state === 'strike' ? e.atk.wind + e.t : e.t) < 0.1 && P.guardGap > 0.5) tap('guard'); return r === undefined; }); delete P.damage; return { ok: r === 'parry' && e.state === 'broken' && P.hp === 100, r, s: e.state }; });
  await T('a finisher throws it into the next robot', () => { const [a, c] = stage(['cakal', 0, -1.4], ['hantal', 2, -5]); a.breakBalance(); const h = c.hp; tap('attack'); run(1); const fin = !!P.fin; run(150); return { ok: fin && a.dead && c.hp < h, hp: [h, c.hp] }; });
  await T('elite traits: fists charge the electric one, armour breaks first, rage speeds up, the unstable one blows up', () => {
    const el = (t, id, z = -1.5) => { const L = stage([t, 0, z]); game.weapons.clear(); P.invuln = 0; game._promote(L[0], id); return L[0]; }, hit = (e, k, n = 5) => e.damage(n, new V(0, 0, -1), 1, { kind: k }), r = {};
    let a = el('hantal', 'elektrikli'); for (let i = 0; i < 3; i++) { hit(a, 'jab'); run(4); } r.zap = a.atkId; const hp0 = P.hp; run(60); r.zapDmg = hp0 - P.hp;
    a = el('hantal', 'zirhli'); a.breakBalance(); r.plate = [a.state, a.plate]; a.breakBalance(); r.then = a.state;
    a = el('bickin', 'ofkeli'); a.hp = a.maxHp * 0.52; hit(a, 'heavy', 20); r.haste = a.haste;
    a = el('cakal', 'patlayan', -1.2); const h = P.hp; a.hp = 1; hit(a, 'heavy', 50); run(40); r.calm = P.hp === h; run(50); r.boom = h - P.hp;
    return { ok: r.zap === 'discharge' && r.zapDmg > 0 && r.plate[0] === 'hurt' && !r.plate[1] && r.then === 'broken' && r.haste > 1 && r.calm && r.boom > 0, ...r };
  });
  await T('a barrel flies where it is hit and goes off on the robots, and only once', () => {
    const [a, c] = stage(['hantal', 0, -6], ['cakal', 1, -6.6]), B = game.barrels; game.weapons.clear(); B.clear(); a.cd = c.cd = 99; const b = B.add(P.pos.clone().add(new V(0, 0, -1.3))), h = [a.hp, c.hp], hp = P.hp;
    tap('attack'); run(70); const r = { dead: b.dead, hurt: [h[0] - a.hp, h[1] - c.hp], me: hp - P.hp }; B.reset(); const back = !b.dead; const b2 = B.add(P.pos.clone().add(new V(5, 0, 0))); B.orb(b2.pos.clone().setY(b2.pos.y + 0.5), 0.2); run(5); const o = b2.dead; B.clear();
    return { ok: r.dead && r.hurt[0] > 20 && r.hurt[1] > 20 && r.me === 0 && back && o, ...r, back, orb: o };
  });
  await T('shooting a robot in the water shocks everybody in it, once per charge', () => {
    const [a, c, d] = stage(['hantal', 0, -6], ['cakal', 1, -6.6], ['cakal', 7, -6]), W = game.puddles; game.barrels.clear(); W.clear(); a.cd = c.cd = d.cd = 99; W.add(a.pos.clone()); const h = [a.hp, c.hp, d.hp], po = a.poise, hp = P.hp;
    const n = W.zap(a), again = W.zap(a), dry = W.zap(d), r = { n, again, dry, hurt: [h[0] - a.hp, h[1] - c.hp, h[2] - d.hp], poise: po - a.poise, light: c.state, me: hp - P.hp }; W.clear();
    return { ok: n === 2 && !again && !dry && r.hurt[0] > 0 && r.hurt[1] > 0 && r.hurt[2] === 0 && c.state === 'broken' && r.me === 0, ...r };
  });
  await T('finishers differ by robot and end with the robot down', () => { const seen = {}, left = []; for (const t of ['cakal', 'cakal', 'gozcu', 'siper', 'bickin', 'hantal', 'hantal']) { const [a] = stage([t, 0, -1.6]); game.weapons.clear(); a.hp = 20; a.breakBalance(); tap('attack'); run(1); const f = P.fin; (seen[t] ||= []).push(f ? f.name + ':' + f.beats.length : 'none'); run(130); if (!a.dead) left.push(t); if (P.fin) left.push('stuck'); } return { ok: !left.length && new Set(Object.values(seen).flat()).size >= 6, seen, left }; });
  await T('a finisher takes a third of a heavy robot', () => { const [a] = stage(['hantal', 0, -1.5]); a.breakBalance(); const h = a.hp; tap('attack'); run(120); return { ok: !a.dead && a.hp < h * 0.6 && a.state !== 'broken', hp: a.hp }; });
  await T('holding guard blocks for energy', () => { const [e] = stage(['cakal', 0, -1.4]); hold('guard', true); run(40); const en = P.energy, r = P.damage(10, e.pos, { gold: true }, e); return { ok: r === 'guard' && P.hp > 96 && P.energy < en, r, hp: P.hp }; });
  await T('red blows go through a guard', () => { const [e] = stage(['hantal', 0, -1.6]); hold('guard', true); run(40); const r = P.damage(20, e.pos, { kind: 'wave' }, e); return { ok: r === true && P.hp <= 80, r, hp: P.hp }; });
  await T('drumming on guard does not parry', () => { stage(); run(30, (i) => { if (i % 6 === 0) tap('guard'); }); return { ok: P.parryT === 0, t: P.parryT }; });
  await T('last-moment dash gives a counter', () => { const [e] = stage(['cakal', 0, -1.6]); e.cd = 0; e.forced = 'rake'; run(200, () => !(e.state === 'windup' && e.atk.wind + e.atk.hit - e.t < 0.2)); tap('dash'); run(2); return { ok: P.counterT > 0, c: P.counterT }; });
  await T('a parried bolt flies back', () => { const [e] = stage(['gozcu', 0, -8]); const h = e.hp; g = game; g.combat.enemyShoot(e, P.pos.clone().add(new V(0, 0.7, -3)), new V(0, 0, 1), { dmg: 10, speed: 11 }); let n = 0; run(120, () => { const q = g.combat.projectiles[0]; if (q && q.owner === 'enemy' && q.pos.distanceTo(P.pos) < 2 && !n++) tap('guard'); }); return { ok: P.hp === 100 && e.hp < h, hp: [P.hp, e.hp] }; });
  await T('a charging Hantal that meets a wall falls over', () => { const [e] = stage(['hantal', 0, -4]); const w = game.level.col; const o = w.resolve; e.begin('charge'); e.setState('strike'); e.t = 0.3; w.resolve = function (q, ...a) { const v = o.call(this, q, ...a); return q === e.pos ? true : v; }; run(2); w.resolve = o; return { ok: e.state === 'broken', s: e.state }; });
  await T('Siper: jab blocked, heavy breaks', () => { const [e] = stage(['siper', 0, -1.5]); e.yaw = 0; const d = new V(0, 0, -1), a = e.damage(10, d, 3, { kind: 'jab' }), h = e.hp; e.damage(34, d, 9, { kind: 'heavy', breaker: true }); return { ok: a === 'blocked' && e.state === 'broken' && e.hp < h, a, s: e.state }; });
  await T('Saatli punched into a crowd blows up there', () => { const [b1, c1, c2] = stage(['saatli', 0, -1.2], ['cakal', 0, -6], ['cakal', 1, -6.5]); const h = c1.hp; tap('attack'); run(120); return { ok: b1.dead && (c1.dead || c1.hp < h) && P.hp === 100, hp: [c1.hp, c2.hp, P.hp] }; });
  await T('Saatli left alone hurts the player', () => { const [b1] = stage(['saatli', 0, -5]); b1.cd = 0; run(240); return { ok: b1.dead && P.hp < 100, hp: P.hp }; });
  await T('Vizilti flies above fists, falls to an air hit', () => { const [e] = stage(['vizilti', 0, -1.2]); const y = e.pos.y - P.pos.y, h = e.hp; e.update = function (dt) { this.present(dt); }; tap('attack'); run(30); const g1 = e.hp === h; tap('jump'); hold('jump', true); run(14); tap('attack'); run(20); return { ok: y > 1.8 && g1 && e.hp < h, y, hp: [h, e.hp] }; });
  await T('Onarici mends the others until it is hit', () => { const [o, c] = stage(['onarici', 0, -7], ['hantal', 1, -4]); c.hp = 50; run(60); const h1 = c.hp; o.damage(5, new V(0, 0, -1), 1, { kind: 'orb', orb: true }); const h2 = c.hp; run(50); return { ok: h1 > 55 && Math.abs(c.hp - h2) < 1, h: [h1, h2, c.hp] }; });
  await T('Bickin turns jabs aside, falls to three parries', () => { const [e] = stage(['bickin', 0, -2.9]); const r = e.damage(10, new V(0, 0, -1), 3, { kind: 'jab' }); e.parried(false); e.parried(false); e.parried(true); return { ok: r === 'blocked' && e.state === 'broken', r, s: e.state }; });
  await T('wall splat', () => { const [e] = stage(['cakal', 0, -3]); const h = e.hp; e.setState('hurt'); e.hitWall(9); return { ok: e.hp < h, hp: e.hp }; });
  await T('varied moves raise the style rank, repeats do not', () => { stage(); const f = game.fight; for (const k of ['parry', 'finisher', 'heavy', 'dodge', 'slam']) f.move(k); const a = f.style; f.reset(); for (let i = 0; i < 5; i++) f.move('jab'); const c = f.style; f.reset(); return { ok: a > 70 && c < 10, a, c }; });
  await T('fallen robots drop parts that reach the player', () => { const [e] = stage(['hantal', 0, -3]); const n = game.save.parts; e.damage(9999, new V(0, 0, -1), 1, {}); run(150); return { ok: game.save.parts > n && !game.workshop.bits.length, got: game.save.parts - n }; });
  await T('workshop sells upgrades in order and keeps them', () => { const w = game.workshop, s = game.save; s.parts = 60; w.count(); const U = [...document.querySelectorAll('#workshop')].length; w.draw(); const lock = document.querySelector('[data-up=deprem]').disabled; document.querySelector('[data-up=yay]').click(); const open = !document.querySelector('[data-up=deprem]').disabled; const r = { ok: U === 1 && lock && open && P.has('yay') && s.parts === 45 && JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => localStorage[k].includes('"ups"')))).ups[0] === 'yay', parts: s.parts }; w.own.clear(); s.ups = []; s.parts = 0; return r; });
  await T('hammer, blade and cannon hit, then break', () => { const r = {}; for (const id of ['cekic', 'kilic', 'top']) { const [e] = stage(['hantal', 0, -1.9]); e.hp = e.maxHp = 9999; game.weapons.take(id); const n = game.weapons.n; let k = 0; run(600, (i) => { if (i % 12 === 0 && game.weapons.id) tap('attack'); return !!game.weapons.id; }); run(40); r[id] = [n, Math.round(9999 - e.hp), game.weapons.id]; } return { ok: Object.values(r).every((v) => v[1] > 60 && v[2] === null), r }; });
  await T('thrown shield bounces between robots and comes back', () => { const L = stage(['cakal', 0, -4], ['cakal', 2, -5.5], ['cakal', -2, -5]); const h = L.map((e) => e.hp); game.weapons.take('kalkan'); tap('attack'); run(150); const r = { ok: L.every((e, i) => e.hp < h[i]) && game.weapons.n === 4 && !game.weapons.air.length, n: game.weapons.n, hp: L.map((e) => e.hp) }; game.weapons.clear(); return r; });
  await T('a finished heavy robot leaves its weapon to pick up', () => { const [e] = stage(['hantal', 0, -2]); e.finished = true; e.damage(9999, new V(0, 0, -1), 0, {}); const n = game.weapons.ground.length; run(50); const q = game.weapons.ground[0]; P.setPosition(q.m.position.clone().setY(P.pos.y)); run(5); const r = { ok: n === 1 && game.weapons.id === 'cekic', id: game.weapons.id }; game.weapons.clear(); return r; });
  await T('a carried shield stops a red blow', () => { const [e] = stage(['hantal', 0, -1.8]); game.weapons.take('kalkan'); hold('guard', true); run(40); const r = P.damage(20, e.pos, { kind: 'wave' }, e); game.weapons.clear(); return { ok: r === 'guard', r }; });
  await T('KOLOS: a thrown lump parried back shakes it, three sweeps in the last phase', () => {
    stage(); const g = game, B = (g.boss = new Kolos(g, bossAt[0], bossAt[1])); g.onBossPhase = () => {}; B.activate(); B.hp = B.maxHp * 0.3; B.lastPhase = 3; const at = (d) => { P.setPosition(B.pos.clone().add(new V(0, 0, d)), Math.PI); P.hp = 100; P.invuln = 0; };
    at(9); B.setState('hurl'); const q0 = B.poise; let n = 0; run(180, () => { const q = g.combat.projectiles.find((p) => p.owner === 'enemy'); if (q && q.pos.distanceTo(P.pos) < 2.6 && !n++) tap('guard'); if (B.state === 'idle') B.cd = 9; return B.poise === q0; });
    const back = q0 - B.poise, hp1 = P.hp; B.poise = B.poiseMax; at(3.4); B.yaw = 0; B.chain = 2; B.setState('sweep'); let par = 0, last = null; const o = B.parried; B.parried = function () { par++; o.call(this); }; run(260, () => { if (B.state === 'idle') B.cd = 9; if (B.state === 'sweep' && B.t > 0.74 && B.t < 0.78 && P.parryT <= 0) tap('guard'); P.vel.set(0, 0, 0); return B.state === 'sweep'; });
    const r = { ok: back > 100 && hp1 === 100 && par === 3, back, par, hp: [hp1, P.hp] }; B.dispose(); g.boss = null; return r; });
  await T('no more than two close attackers', () => { const L = stage(['cakal', 2, -2], ['cakal', -2, -2], ['hantal', 0, 3], ['bickin', 3, 1], ['siper', -3, 1]); L.forEach((e) => (e.cd = 0)); let m = 0; run(600, () => { P.hp = 100; P.dead = false; m = Math.max(m, L.filter((e) => !e.dead && (e.state === 'windup' || e.state === 'strike')).length); }); return { ok: m === 2 || m === 1, m }; });

  // three ways to fight the same four robots: only the fist / a player who answers the glints
  const duel = (p, mode, set) => p.evaluate(([mode, set]) => {
    const g = game, out = []; let seed = 7; const R = Math.random; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < 4; k++) {
      const L = stage(...set); L.forEach((e, i) => (e.cd = 0.5 + i * 0.4)); g.noSlow = false; let held = 0, react = null, rt = 0;
      const n = run(60 * 90, (i) => {
        const e = g.combat.nearestEnemy(P.pos, 40); if (!e || P.dead) return false;
        const to = e.pos.clone().sub(P.pos).setY(0), d = to.length(); to.normalize(); const cy = g.camera.yaw, mx = to.x * Math.cos(cy) - to.z * Math.sin(cy), my = -to.x * Math.sin(cy) - to.z * Math.cos(cy);
        const close = d < 1.9; g.input.touchMove.x = close ? 0 : mx; g.input.touchMove.y = close ? 0 : my;
        if (mode === 'mash') { if (d < 2.6 && i % 9 === 0) tap('attack'); return; }
        // human-like: sees the glint, answers after ~0.17 s
        const th = g.enemies.find((q) => !q.dead && q.cued && (q.state === 'windup' || q.state === 'strike') && q.pos.distanceTo(P.pos) < 6 && q !== react);
        if (th) { react = th; rt = 0.17; } if (rt > 0 && (rt -= 1 / 60) <= 0) { hold('attack', false); held = 0; if (react?.atk) tap(react.atk.gold ? 'guard' : 'dash'); } if (react && rt <= 0 && (react.dead || !react.cued || react.state === 'recover' || react.state === 'chase' || react.state === 'broken')) react = null;
        if (react && rt <= 0) react = react.state === 'windup' || react.state === 'strike' ? react : null;
        if (e.T.fly && e.state !== 'broken') { if (d > 3 && d < 10 && i % 40 === 0) tap('shoot'); return; }
        if (g.fight.finishable(P)) { if (i % 6 === 0) tap('attack'); return; }
        if (held > 0) { if (--held === 0) hold('attack', false); } else if (d < 2.8 && !P.atk && rt <= 0) { hold('attack', true); held = 26; }
      });
      g.input.touchBtn = {}; out.push({ win: g.enemies.every((e) => e.dead), hp: Math.round(P.hp), s: +(n / 60).toFixed(1) }); g.noSlow = true;
    }
    Math.random = R; return { wins: out.filter((o) => o.win).length, hp: Math.round(out.reduce((s, o) => s + o.hp, 0) / 4), s: +(out.reduce((s, o) => s + o.s, 0) / 4).toFixed(1), out: out.map((o) => `${o.win ? '+' : '-'}${o.hp}/${o.s}`).join(' ') };
  }, [mode, set]);
  const SETS = { jackals: [['cakal', 0, -5], ['cakal', 2, -6], ['cakal', -2, -6]], hantal: [['hantal', 0, -5]], siper: [['siper', 0, -4], ['gozcu', 2, -9]], bickin: [['bickin', 0, -5]], mix: [['hantal', 0, -6], ['cakal', 2, -5], ['onarici', 0, -10], ['vizilti', -2, -7]] };
  if (only !== 'moves') {
    const jobs = Object.entries(SETS), pages = [p, ...await Promise.all([1, 2].map(open))];
    await Promise.all(pages.map(async (pg) => { for (let j; (j = jobs.shift());) { const [n, set] = j, m = await duel(pg, 'mash', set), s = await duel(pg, 'skill', set); console.log(`${n}\n  mash  ${JSON.stringify(m)}\n  skill ${JSON.stringify(s)}`); ok(s.wins >= 3 && (s.wins * 100 + s.hp > m.wins * 100 + m.hp + 5) && (m.wins < 4 || s.s < m.s * 0.75), `${n}: answering beats mashing`); } }));
  }
  ok(!errs.length, 'no console errors ' + errs.slice(0, 3).join(' | '));
  await b.close(); process.exit(bad ? 1 : 0);
})();
