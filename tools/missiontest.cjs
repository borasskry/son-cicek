// The five district missions, each played through by a small bot with the player's own input (it is only put down at
// the start of each part). Also: what is saved comes back, and dying or running out of time never locks a mission.
// Usage: node tools/missiontest.cjs [blackout,thief,valves,storm,seed,rides] [url] [screenshot dir]
const { chromium } = require('playwright');
const ALL = ['blackout', 'thief', 'valves', 'storm', 'seed', 'rides'];
const [list = ALL.join(','), url = 'http://localhost:4173/', dir] = process.argv.slice(2);
const KEY = { blackout: 'factory', thief: 'market', valves: 'canal', storm: 'roofs', seed: 'garden', rides: 'garden' };

function helpers() {
  const g = game; g.newGame(); g.loop = () => {}; g.fight.noSlow = true;
  const M = (window.M = {
    V: g._THREE.Vector3, P: g.player,
    step(sec, fn) { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { if (g.state === 'cine') g.cutscene?.skip(); g.step(1 / 30); g.input.endFrame(); if (fn && fn(i / 30)) return i / 30; } return sec; },
    put(x, y, z, yaw = 0) { this.P.setPosition(new this.V(x, y, z), yaw); this.P.vel.set(0, 0, 0); g.camera.yaw = yaw + Math.PI; g.camera.snap(this.P.pos, yaw + Math.PI); },
    steer(x, z) { const P = this.P, dx = x - P.pos.x, dz = z - P.pos.z, d = Math.hypot(dx, dz) || 1, c = Math.cos(g.camera.yaw), s = Math.sin(g.camera.yaw); g.input.touchMove.x = (dx * c - dz * s) / d; g.input.touchMove.y = (-dx * s - dz * c) / d; return d; },
    stop() { g.input.touchMove.x = g.input.touchMove.y = 0; g.input.keys = {}; },
    key(k) { g.input.keys[k] = true; this.step(1 / 30); g.input.keys[k] = false; this.step(1 / 30); },
    // jump from stone to stone: each stone is a function giving { x, z, ready? }
    hop(stones) { const P = this.P; for (const k of stones) { this.step(10, () => { const t = k(); this.steer(t.x, t.z); if (P.onGround && Math.max(Math.abs(t.x - P.pos.x), Math.abs(t.z - P.pos.z)) < 4.2 && (!t.ready || t.ready())) { g.input.keys.jump = true; return true; } this.stop(); }); this.step(1.5, (t) => { const q = k(); if (this.steer(q.x, q.z) < 0.3) g.input.touchMove.x = g.input.touchMove.y = 0; g.input.keys.jump = t < 0.3; return t > 0.3 && P.onGround && Math.hypot(q.x - P.pos.x, q.z - P.pos.z) < 0.5; }); this.stop(); } },
  });
  M.step(0.5);
}
const TESTS = {
  blackout() {
    const g = game, P = M.P, out = [], ok = (n, v, x) => out.push([n, !!v, x]);
    M.put(125.6, 0.2, -72, Math.PI / 2); M.step(1); const h = X.hunter;
    ok('doors shut, power gone', X.s.phase === 1 && X.doors[0].b.active && g.gate?.includes('attack')); g.input.keys.attack = true; M.step(0.2); g.input.keys.attack = false; ok('no weapons in the dark', !P.atk);
    const ring = (x, z) => { for (let a = 0; a < 6.3; a += 0.4) { const q = X.grid.nearest ? { x: x + Math.cos(a) * 1.2, z: z + Math.sin(a) * 1.2 } : 0; if (!g.level.col.resolve({ x: q.x, y: 0.2, z: q.z }, 0.3, 1.2)) return q; } return { x, z }; };
    // every fuse can be walked to
    ok('fuses, generator and lockers can be reached', X.fz.every((f) => X.grid.path(P.pos, f.it.pos)) && X.lk.every((l) => X.grid.path(P.pos, { x: l.x + l.dx * 1.25, z: l.z + l.dz * 1.25 })));
    // caught in the open, then dead: back at the door with the fuses kept
    M.put(150, 0.2, -78); h.pos.set(147, 0.15, -78); h.yaw = Math.PI / 2; h.set('patrol'); const t = M.step(6, () => h.state === 'chase'); ok('it sees you', h.state === 'chase', t); M.step(5, () => P.hp < 100); ok('it hurts', P.hp < 100, P.hp);
    for (let i = 0; i < 3; i++) {
      P.hp = 100; P.invuln = 99; h.reset(); const q = ring(X.fz[i].it.pos.x, X.fz[i].it.pos.z); M.put(q.x, 0.2, q.z); M.step(0.2); M.key('interact'); ok(`fuse ${i + 1} taken`, X.s.f[i] === 1);
      if (i === 0) {
        P.invuln = 0; P.damage(999, h.pos); M.step(6, () => !P.dead); ok('death keeps the fuse and returns inside', !P.dead && X.s.f[0] === 1 && Math.abs(P.pos.x - 124) < 3, P.pos.toArray()); P.invuln = 99;
        const l = X.lk[0]; M.put(l.x + l.dx * 1.25, 0.2, l.z + l.dz * 1.25); M.step(0.2); M.key('interact'); M.step(0.3); ok('hidden in the locker', P.hidden); h.pos.set(l.x + l.dx * 3, 0.15, l.z + l.dz * 3); h.yaw = Math.atan2(-l.dx, -l.dz); h.set('look'); M.step(2); ok('not found in there', h.state !== 'chase' && P.hidden, h.state); M.step(0.3); M.key('interact'); M.step(0.2); ok('out again', !P.hidden && !P.frozen);
      }
      M.put(139.9, 0.2, -72, Math.PI / 2); M.step(0.2); M.key('interact'); ok(`fuse ${i + 1} in`, X.s.f[i] === 2);
    }
    M.step(1); ok('power back, hunter can be fought', X.s.phase === 2 && X.foe && !g.gate); X.foe.damage(9999, new M.V(1, 0, 0), 1, { kind: 'finisher' }); M.step(2); ok('doors open again', X.done && !X.doors[0].b.active && !X.doors[1].b.active);
    return out;
  },
  thief() {
    const g = game, P = M.P, out = [], ok = (n, v, x) => out.push([n, !!v, x]); g.enemies.length = 0; M.put(-72, 0.2, 58); M.step(4, () => { M.steer(-72, 68); return X.s.phase; }); M.stop(); ok('stolen in front of you', X.s.phase === 1 && X.bird);
    // standing still it is never caught and it does not leave the district
    M.step(12); ok('waits in the market', X.bird.pos.x < -25 && X.bird.pos.z > 25, X.bird.pos.toArray().map(Math.round));
    let pp = [], n = 0; const t = M.step(200, () => { if (X.done) return true; const b = X.bird; if (n++ % 10 === 0) pp = X.grid.path(P.pos, b.pos) || []; while (pp.length && Math.hypot(pp[0].x - P.pos.x, pp[0].z - P.pos.z) < 0.5) pp.shift(); const d = b.pos.distanceTo(P.pos), q = d < 3 ? b.pos : pp[0] || b.pos; M.steer(q.x, q.z); g.input.sprint = true; g.input.keys.dash = n % 40 === 0; g.input.keys.attack = d < 1.9 && n % 8 < 2; P.hp = 100; }); M.stop();
    ok('caught after three hits', X.done, t); ok('the flower grows where it fell', Math.hypot(X.y.kok.pos.x - X.s.x, X.y.kok.pos.z - X.s.z) < 0.1); M.step(5); M.step(4, () => { M.steer(X.y.kok.pos.x, X.y.kok.pos.z); return X.y.taken; }); ok('and can be taken', X.y.taken); return out;
  },
  valves() {
    const g = game, P = M.P, out = [], ok = (n, v, x) => out.push([n, !!v, x]); g.enemies.length = 0; const at = () => P.pos.toArray().map((v) => +v.toFixed(1));
    const A = () => { M.put(-108, 0.3, -71); M.step(0.5); M.hop([0, 1, 2, 3].map((i) => () => ({ x: X.rafts[i].b.minX + 0.95, z: X.rafts[i].z, ready: () => Math.abs(X.rafts[i].b.minX + 0.95 - P.pos.x) < 0.9 })).concat([() => ({ x: -108, z: -53.4, ready: () => Math.abs(P.pos.x + 108) < 0.9 })])); M.step(0.2); M.key('interact'); };
    const B = () => { M.put(-70.6, 0.3, -108, Math.PI / 2); M.step(0.5); M.hop([0, 1, 2, 3, 4].map((i) => () => ({ x: X.planks[i].x, z: -108 })).concat([() => ({ x: -52.6, z: -108 })])); M.step(0.2); M.key('interact'); };
    const G = () => { M.put(-36, 0.3, -84.2, Math.PI); let my = 0; M.step(8, () => { my = Math.max(my, P.pos.y); if (P.pos.y > 4.2) M.steer(-36, -88.6); else M.stop(); return my > 4.5 && P.onGround; }); M.stop(); M.step(0.2); M.key('interact'); };
    B(); ok('planks', X.s.open[1], at()); ok('the clock starts', X.s.t > 90); M.put(-100, 0.2, -90); M.step(96); ok('too slow: valves close, no lock-out', !X.s.open.some(Boolean) && X.s.t <= 0);
    A(); ok('rafts', X.s.open[0], at()); P.hp = 100; B(); ok('planks again', X.s.open[1], at()); P.hp = 100; G(); ok('geyser', X.s.open[2], at()); M.step(3); ok('cistern drained', X.done && X.y.cleared); return out;
  },
  storm() {
    const g = game, P = M.P, out = [], ok = (n, v, x) => out.push([n, !!v, x]); g.enemies.length = 0; const d = X.dr[0]; M.put(d.x, 4.5, d.z); M.step(4); ok('the searchlight calls lightning', P.hp < 100, P.hp);
    for (let i = 0; i < 3; i++) { P.hp = 100; P.invuln = 99; const go = () => { M.put(X.an[i].x, X.an[i].y + 0.1, X.an[i].z + 1.15, Math.PI); M.step(0.2); M.key('interact'); }; go(); M.step(30, () => { const T = X.tune; if (!T) { if (X.s.ant[i]) return true; go(); return; } const m = Math.abs(((T.t * 2) % 2) - 1); g.input.keys.interact = T.grace < 0 && m > T.a + 0.02 && m < T.b - 0.02 && !g.input.keys.interact; }); M.stop(); ok(`antenna ${i + 1}`, X.s.ant[i] && !P.frozen); }
    M.step(1); P.invuln = 0; P.hp = 100; M.put(88, 12.5, 66, Math.PI); const t = M.step(60, () => { const i = X.s.rod.indexOf(0); if (i < 0) return true; const r = X.rods[i], b = X.bolts[0], s = r.x > 88 ? -1 : 1; if (b && b.t < 1) M.steer(r.x + s * 5, r.z + 1); else if (M.steer(r.x + s * 1.6, r.z) < 0.4) M.stop(); }); M.stop(); ok('three rods charged without a hit taken by a careful player', X.done && P.hp > 60, [t, P.hp]); return out;
  },
  seed() {
    const g = game, P = M.P, out = [], ok = (n, v, x) => out.push([n, !!v, x]); const plant = () => { M.put(144, 0.2, 74.4, Math.PI); M.step(0.3); M.key('interact'); M.step(0.2); };
    plant(); ok('planted', X.s.phase === 1); M.put(144, 0.2, 84); M.step(90, () => !X.s.phase); ok('left alone it dies, and can be planted again', !X.s.phase && !X.done && !X.bugs.length);
    plant(); const t = M.step(170, (t) => {
      if (X.done || !X.s.phase) return true; if (P.hp < 30) P.hp = 100; let b = null, bd = 99; for (const q of X.bugs) { const d = Math.hypot(q.pos.x - 144, q.pos.z - 72) + q.pos.distanceTo(P.pos) * 0.5; if (d < bd) { bd = d; b = q; } } g.input.keys.attack = false; if (!b) { M.stop(); return; }
      const d = b.pos.distanceTo(P.pos), A = Math.atan2(P.pos.x - 144, P.pos.z - 72), B = Math.atan2(b.pos.x - 144, b.pos.z - 72), D = Math.atan2(Math.sin(B - A), Math.cos(B - A)); if (Math.abs(D) > 0.5 && d > 1.3) { const a = A + Math.sign(D) * 0.5, R = Math.max(2.9, Math.min(4, Math.hypot(P.pos.x - 144, P.pos.z - 72))); M.steer(144 + Math.sin(a) * R, 72 + Math.cos(a) * R); } else M.steer(b.pos.x, b.pos.z); if (d < 1.5) g.input.keys.attack = Math.floor(t * 30) % 8 < 2;
    }); M.stop(); ok('kept alive with fists alone', X.done, [t, Math.round(X.s.hp)]); return out;
  },
  rides() {
    const g = game, P = M.P, out = [], ok = (n, v, x) => out.push([n, !!v, x]); g.enemies.length = 0; M.put(146, 0.2, -8, 0.9); M.step(0.3); const mv = g.level.wheel.cabins.map((c) => c.box); let lo; M.step(25, () => { lo = mv.slice().sort((a, b) => a.maxY - b.maxY)[0]; return lo.maxY < 0.7; }); M.put((lo.minX + lo.maxX) / 2, lo.maxY + 0.1, (lo.minZ + lo.maxZ) / 2); let top = 0; M.step(60, () => { top = Math.max(top, P.pos.y); return top > 5 && P.pos.y < top - 0.2; }); ok('the wheel carries you up', top > 22.5, top); M.step(2, () => M.steer(158.6, -8) < 0.3); M.stop(); ok('the secret up there', P.pos.y > 21 && !g.secrets.some((s) => s.def?.district === 'garden' && s.flower?.alive), P.pos.toArray()); return out;
  },
};
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const one = async (name) => {
    const p = await (await b.newContext({ viewport: { width: 640, height: 300 } })).newPage(), errs = [], lines = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(url + '?q=low', { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 120000 });
    await p.evaluate(helpers); await p.evaluate((k) => { window.X = game.world.yards.find((y) => y.key === k).mission; }, KEY[name]);
    const r = await p.evaluate(TESTS[name]);
    for (const [n, v, x] of r) { lines.push(`${v ? 'OK   ' : 'FAIL '}${name}: ${n}${x === undefined ? '' : ' ' + JSON.stringify(x)}`); if (!v) process.exitCode = 1; }
    if (name !== 'rides') { // saved and loaded again
      const s = await p.evaluate(() => { const a = game.world.snap(); game.world.restore(JSON.parse(JSON.stringify(a))); M.step(0.5); return [X.done, X.y.cleared]; }); const v = s[0] && s[1]; lines.push(`${v ? 'OK   ' : 'FAIL '}${name}: survives save and load`); if (!v) process.exitCode = 1;
    }
    if (dir) { await p.evaluate(() => game.renderer.render(1 / 60, game.time)); await p.screenshot({ path: `${dir}/mission-${name}.png` }); }
    if (errs.length) { lines.push(`FAIL ${name}: errors ${errs.join(' | ').slice(0, 600)}`); process.exitCode = 1; } console.log(lines.join('\n')); await p.close();
  };
  const q = list.split(','); await Promise.all(Array.from({ length: 3 }, async () => { while (q.length) { const n = q.shift(); await one(n).catch((e) => { console.log('FAIL', n, e.message.slice(0, 400)); process.exitCode = 1; }); } }));
  await b.close();
})();
