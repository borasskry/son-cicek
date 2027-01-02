// Open-world playthrough bot: simulated input only, no teleports. Visits the five districts in the order given,
// fights the guards, takes each Kök Çiçeği, walks back to the square, beats KOLOS and reaches the credits.
// Fails if anything but the player's own legs (or a respawn / a fall into water) ever moves PAS-7.
// Usage: node tools/worldplay.cjs [url] [order=roofs,market,factory,canal,garden] [difficulty=normal]
const { chromium } = require('playwright');
const order = (process.argv[3] || 'roofs,market,factory,canal,garden').split(','), diff = process.argv[4] || 'normal';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); else if (/^\s*\d+s |^ {3}died/.test(m.text())) console.log(m.text()); });
  await p.goto((process.argv[2] || 'http://localhost:4173/') + '?q=low', { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 90000 });
  await p.evaluate(require('./fightbot.cjs'));
  await p.evaluate(([order, diff]) => {
    const g = game; g.save.difficulty = diff; g.newGame(); g.renderer.render = () => {}; g.loop = () => {}; // simulation only
    const S = 0.5, col = () => g.level.col, free = (x, z, y) => !col().resolve({ x, y, z }, 0.36, 1.2);
    const K = (i, j, y) => `${i},${j},${Math.round(y * 2)}`;
    // shortest path over walk steps and short jumps (A* with a bucket queue; jumps cost extra)
    const route = (from, to, tol) => {
      const s = [Math.round(from.x / S), Math.round(from.z / S), from.y], dist = new Map([[K(...s), 0]]), prev = new Map(), B = [], done = new Set(), ti = Math.round(to.x / S), tj = Math.round(to.z / S), H = (i, j) => 2 * (Math.abs(i - ti) + Math.abs(j - tj));
      B[H(s[0], s[1])] = [s];
      for (let f = 0; f < B.length; f++) for (const n of B[f] || []) {
        const [i, j, y] = n, k = K(...n); if (done.has(k)) continue; done.add(k); const c = dist.get(k);
        if (Math.hypot(i * S - to.x, j * S - to.z) < tol && Math.abs(y - to.y) < 1.6) { const out = []; let q = k; while (q) { const e = prev.get(q); out.unshift(e ? e.n : s); q = e?.p; } return out; }
        const go = (m, cost, jump) => { const k2 = K(...m), d = c + cost; if ((dist.get(k2) ?? 1e9) <= d) return; dist.set(k2, d); prev.set(k2, { p: k, n: [...m, jump] }); (B[Math.max(f, d + H(m[0], m[1]))] ||= []).push(m); };
        for (const [a, e] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = (i + a) * S, z = (j + e) * S, gy = col().groundAt(x, z, y, 0.2, 0.45);
          if (isFinite(gy) && gy > -0.3 && y - gy < 6 && free(x, z, gy)) go([i + a, j + e, gy], 2 + (free(x + S, z, gy) && free(x - S, z, gy) && free(x, z + S, gy) && free(x, z - S, gy) ? 0 : 3), false);
          for (let q = 2; q <= 6; q++) { const X = (i + a * q) * S, Z = (j + e * q) * S; if (!free(X, Z, y + 1.25)) break; const h = col().groundAt(X, Z, y + 1.1, 0.15, 0); if (isFinite(h) && h > -0.3 && h > y - 3 && free(X, Z, h)) go([i + a * q, j + e * q, h], 14 + q * 2, true); }
        }
      }
      return null;
    };
    const fell = g.onPlayerFell.bind(g); g.onPlayerFell = () => { if (g.player.dead) return; B.falls = (B.falls || 0) + 1; B.fallAt = [g.player.pos.x, g.player.pos.z].map(Math.round).join(); fell(); };
    const hurt = g.player.damage.bind(g.player); g.player.damage = (n, from, ...a) => { const r = hurt(n, from, ...a); if (r === true) B.hurt = `${n} from ${from ? [from.x, from.z].map(Math.round) : '?'}`; return r; };
    const SQUARE = { x: 0, y: 0, z: 14 };
    window.B = {
      t: 0, log: Object.assign([], { push(s) { this[this.length] = s; console.log(s); } }), order: [...order], tele: [], path: null, deaths: 0, kok: [], atk: 0, stuck: 0,
      tick(dt) {
        const P = g.player, I = g.input; this.t += dt; I.keys = {}; I.touchMove.x = I.touchMove.y = 0;
        if (g.state !== this.ls) { this.log.push(`${this.t.toFixed(0)}s ${g.state}`); if (g.state === 'dead') { this.deaths++; this.log.push(`   died at ${P.pos.x.toFixed(0)},${P.pos.z.toFixed(0)} falls ${this.falls || 0} ${this.fallAt || ''} last hit ${this.hurt}`); } this.ls = g.state; this.path = null; }
        if (g.state === 'cine') { if (this.t % 1 < dt) g.cutscene?.skip(); return; }
        if (g.state === 'paused') g.resume(); if (g.state !== 'play' || P.dead) return;
        const W = g.world, n = W.taken; if (n !== this.n) { this.n = n; if (n) { this.kok.push(`${this.t.toFixed(0)}s`); this.log.push(`${this.t.toFixed(0)}s kok ${n}/5`); } this.path = null; }
        while (this.order.length && W.yards.find((y) => y.key === this.order[0]).taken) this.order.shift();
        const y = this.order.length ? W.yards.find((q) => q.key === this.order[0]) : null, boss = g.boss.active && !g.boss.dead && W.ready ? g.boss : null;
        // the district missions have their own test (tools/missiontest.cjs); this bot walks there and counts them as done
        if (y?.mission && !y.mission.done && Math.hypot(y.kok.pos.x - P.pos.x, y.kok.pos.z - P.pos.z) < 34) { const m = y.mission; m.restore({ ...m.snap(), done: true }); m.done = false; m.finish(); this.log.push(`${this.t.toFixed(0)}s mission ${y.key} passed on`); this.path = null; }
        const foe = g.enemies.filter((e) => !e.dead && !(y?.locked && !y.enemies.includes(e)) && Math.abs(e.pos.y - P.pos.y) < 1.5 && e.pos.distanceTo(P.pos) < (y && y.locked ? 30 : 7) && (e.sees || e.state !== 'patrol' || (y && y.locked))).sort((a, c) => a.pos.distanceTo(P.pos) - c.pos.distanceTo(P.pos))[0];
        let dx, dz, d, jump = false;
        const aim = (x, z) => { dx = x - P.pos.x; dz = z - P.pos.z; d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; };
        const sight = (q) => col().raycast(P.pos.clone().setY(P.pos.y + 0.6), q.clone().setY(P.pos.y + 0.6).sub(P.pos.clone().setY(P.pos.y + 0.6)).normalize(), q.distanceTo(P.pos), 'solid') >= q.distanceTo(P.pos) - 0.8;
        // water or a drop between us: walk around (or jump where the route says so) instead of straight at it
        const gap = (q) => { const n = Math.ceil(q.distanceTo(P.pos)); for (let i = 1; i < n; i++) { const v = P.pos.clone().lerp(q, i / n); if (!(col().groundAt(v.x, v.z, P.pos.y, 0.1) > P.pos.y - 3)) return true; } return false; };
        // a fight that goes nowhere: walk on, like a person would (and say which robot it was)
        if (foe && foe === this.ff) { if ((this.fft += dt) > 25) { this.skip = foe; this.skipT = this.t + 20; this.fft = 0; this.log.push(`${this.t.toFixed(0)}s walked away from ${foe.type} ${foe.state} hp ${foe.hp | 0} d ${foe.pos.distanceTo(P.pos).toFixed(1)}`); this.path = null; } } else { this.ff = foe; this.fft = 0; }
        const near = boss || (foe && !(foe === this.skip && this.t < this.skipT) && sight(foe.pos) && !gap(foe.pos) ? foe : null);
        if (near && (boss || near.pos.distanceTo(P.pos) < 9)) {
          aim(near.pos.x, near.pos.z); const r = boss ? 2.6 : 1.7, tell = near.state === 'windup' || (boss && ['stomp', 'laser', 'roots', 'sweep'].includes(near.state) && near.t > 0.5);
          if (d < 10 && d > 2.5 && this.t > (this.bt || 0) && g.bombs?.sel) { this.bt = this.t + 1.5; I.keys.bomb = true; this.thrown = (this.thrown || 0) + 1; }
          if (d < r + 0.3) { if (d < r - 0.5) dx = dz = 0; }
          else if (d < 12 && P.energy > 30 && this.t % 0.5 < dt) I.keys.shoot = true;
          const busy = fightbot(near, d, dt, I.keys);
          if (boss && tell && !busy && this.t % 0.9 < 0.4) { if (boss && near.state === 'stomp') I.keys.jump = true; else { I.keys.dash = this.t % 0.9 < dt; const s = dx; dx = -dz; dz = s; } }
          this.path = null; // re-plan after the fight
        } else {
          const goal = (foe && y?.locked) ? foe.pos : y ? y.kok.pos : SQUARE;
          if (!this.path && this.t < (this.nextPlan || 0)) return;
          if (!this.path || this.goalK !== goal || this.t - this.pt > 20) { this.nextPlan = this.t + 1; const p0 = performance.now(); this.path = route(P.pos, goal, goal === foe?.pos ? 1.6 : 0.6); this.goalK = goal; this.pt = this.t; this.i = 1; const ms = performance.now() - p0; if (ms > 1500) this.log.push(`${this.t.toFixed(0)}s slow plan ${ms | 0} ms`); if (!this.path) { this.log.push(`${this.t.toFixed(0)}s NO PATH ${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)} -> ${y?.key} ${goal === foe?.pos ? foe.type : 'goal'} ${[goal.x, goal.y, goal.z].map((v) => v.toFixed(1))}`); if (goal === foe?.pos) return; /* a guard knocked outside is recalled within 3 s */ this.bad = true; P.setPosition(P.pos.clone().setX(P.pos.x + 0.5)); return; } }
          while (this.i < this.path.length - 1 && Math.hypot(this.path[this.i][0] * S - P.pos.x, this.path[this.i][1] * S - P.pos.z) < 0.45 && P.onGround) this.i++;
          const w = this.path[Math.min(this.i, this.path.length - 1)]; aim(w[0] * S, w[1] * S); jump = w[3];
          if (jump && (P.onGround || P.vel.y > 0)) I.keys.jump = !P.onGround || this.t % 0.2 < 0.1;
        }
        const cy = g.camera.yaw, c = Math.cos(cy), s = Math.sin(cy), k = near || d > 0.5 || jump ? 1 : 0.6; I.touchMove.x = (dx * c - dz * s) * k; I.touchMove.y = (-dx * s - dz * c) * k;
        // stuck? plan again, hop
        if (!this.sp || this.t - this.st > 2) { if (this.sp && this.sp.distanceTo(P.pos) < 0.5 && !near) { this.stuck++; this.path = null; I.keys.jump = true; this.log.push(`${this.t.toFixed(0)}s stuck ${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)}`); } this.sp = P.pos.clone(); this.st = this.t; }
      },
      run(sec, dt = 1 / 30) {
        const end = this.t + sec;
        while (this.t < end && g.state !== 'roll' && g.state !== 'menu') {
          const P = g.player, a = P.pos.clone(), st = g.state, hp = P.hp; this.tick(dt); g.step(dt); g.input.endFrame();
          const m = P.pos.distanceTo(a); if (m > 2 && st === 'play' && g.state === 'play' && P.hp === hp) this.tele.push([+this.t.toFixed(1), +m.toFixed(1), st, [a.x, a.z].map(Math.round), [P.pos.x, P.pos.z].map(Math.round)]);
        }
        return { t: Math.round(this.t), state: g.state, pos: [P2(g.player.pos.x), P2(g.player.pos.y), P2(g.player.pos.z)], taken: g.world?.taken };
      },
    };
    const P2 = (v) => +v.toFixed(1);
  }, [order, diff]);
  const t0 = Date.now(); let r, k = 0;
  do { r = await p.evaluate(() => B.run(5)); if (k++ % 12 === 0) console.log(JSON.stringify(r), Math.round((Date.now() - t0) / 1000) + 's wall'); } while (r.state !== 'roll' && r.state !== 'menu' && r.t < 1100 && Date.now() - t0 < 170000);
  const o = await p.evaluate(() => ({ log: B.log, tele: B.tele, deaths: B.deaths, stuck: B.stuck, flowers: game.flowersGot, kills: game.kills, bombs: B.thrown || 0, left: game.world?.yards.filter((y) => !y.cleared).map((y) => [y.key, y.locked, ...y.enemies.filter((e) => !e.dead).map((e) => [e.type, e.state, +(e.ctlT || 0).toFixed(1), e.pos.toArray().map((v) => +v.toFixed(1)).join(), e.home.toArray().map((v) => +v.toFixed(1)).join()].join(' '))]), bad: !!B.bad, lvl: game.levelIdx === game.cityIdx }));
  console.log(JSON.stringify({ order, diff, r, ...o, log: undefined, wall: Date.now() - t0 }), errs);
  const ok = r.state === 'roll' && !o.tele.length && !o.bad && o.lvl && !errs.length; console.log(ok ? 'OK' : 'FAIL'); process.exitCode = ok ? 0 : 1;
  await b.close();
})();
