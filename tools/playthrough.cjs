// Full playthrough bot: plays each level from its intro until the game flows into the next part (credits after the last) through the real game
// simulation (game.step, no rendering, fixed 1/30 s ticks) with simulated input only — no teleports.
// It walks the route, fights, collects nearby flowers, reads lore, jumps gaps, and fights KOLOS.
// usage: node tools/playthrough.cjs [url] [levels=1,2,3,4,5] [difficulty=normal]
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:4173/';
const levels = (process.argv[3] || '1,2,3,4,5').split(',').map((n) => +n - 1);
const diff = process.argv[4] || 'normal';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url + (url.includes('?') ? '&' : '?') + 'q=low', { waitUntil: 'load' }); // url may carry its own params (e.g. ?pas7=…)
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 90000 });
  await p.evaluate(require('./fightbot.cjs'));
  await p.evaluate(() => {
    const g = game, T = g._THREE;
    window.__bot = {
      start(lv, diff) {
        g.save.difficulty = diff; g.startLevel(lv, {});
        if (!g._pauseWrapped) { const op = g.pause.bind(g); g._pauseWrapped = true; g.pause = () => { __bot.log.push('pause() ' + new Error().stack.split('\n').slice(2, 4).map((l) => l.trim().split(' ')[1]).join('<-')); op(); }; }
        this.lv = lv; this.t = 0; this.best = 1e9; this.bestT = 0; this.unstick = 0; this.detour = 0; this.dF = null; this.side = 1; this.atkT = 0; this.log = []; this.lastState = ''; this.read = new Set();
      },
      dirTo(x, z) { const P = g.player; const dx = x - P.pos.x, dz = z - P.pos.z, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l, l]; },
      press(k) { g.input.keys[k] = true; },
      lane(z) {
        const d = g.def;
        if (d.roofs) { let r = d.roofs.find(([cx, zs, len]) => z <= zs + 0.5 && z >= zs - len - 0.5); if (!r) r = d.roofs.find(([cx, zs]) => zs < z) || d.roofs[d.roofs.length - 1]; return r[0]; }
        if (d.canal) return 4;
        return 0;
      },
      tick(dt) {
        const P = g.player, inp = g.input; this.t += dt;
        inp.keys = {}; inp.touchMove.x = 0; inp.touchMove.y = 0;
        if (g.state !== this.lastState) { this.log.push(`${this.t.toFixed(0)}s ${g.state}`); this.lastState = g.state; }
        if (g.state === 'cine') { if (this.t % 1 < dt) g.cutscene?.skip(); }
        else if (g.state === 'note') g.closeNote();
        else if (g.state === 'paused') { this.log.push(`${this.t.toFixed(0)}s pause (headless pointer-lock event) -> resume`); g.resume(); }
        else if (g.state === 'play' && !P.dead) {
          let tx, tz, mode = 'route';
          const foes = g.enemies.filter((e) => !e._botIgnore && !e.dead && e.alive !== false && Math.abs(e.pos.y - P.pos.y) < 2.2 && e.pos.distanceTo(P.pos) < 8);
          const boss = g.boss && g.boss.active && !g.boss.dead ? g.boss : null;
          const foe = foes.sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0];
          const fl = g.flowers.filter((f) => f.alive && !f.t.goal && f.grow > 0.5 && Math.abs(f.pos.y - P.pos.y) < 0.8 && f.pos.z < P.pos.z + 3 && f.pos.distanceTo(P.pos) < 6)[0];
          const lore = g.interactables.find((it) => !this.read.has(it) && it.pos.distanceTo(P.pos) < 9 && it.pos.z < P.pos.z + 4 && Math.abs(it.pos.y - P.pos.y) < 1);
          if (boss) { tx = boss.pos.x; tz = boss.pos.z; mode = 'boss'; }
          else if (foe) { tx = foe.pos.x; tz = foe.pos.z; mode = 'fight'; }
          else if (lore) { tx = lore.pos.x; tz = lore.pos.z; mode = 'lore'; if (lore.pos.distanceTo(P.pos) < 1.4) { this.press('interact'); this.read.add(lore); } }
          else if (fl) { tx = fl.pos.x; tz = fl.pos.z; mode = 'flower'; }
          else {
            const goal = g.level.spawns.goal;
            if (P.pos.z - goal.z < 10) { tx = goal.x; tz = goal.z; } else { tz = P.pos.z - 6; tx = this.lane(tz); }
          }
          let [dx, dz, dist] = this.dirTo(tx, tz);
          // a fight that never ends is a finding: log the enemy once and move on
          if (mode === 'fight') {
            if (foe !== this.fT) { this.fT = foe; this.fStart = this.t; this.fHp = foe.hp; }
            else if (this.t - this.fStart > 25) {
              this.log.push(`${this.t.toFixed(0)}s LONG FIGHT ${foe.type} st=${foe.state} pos=${foe.pos.x.toFixed(1)},${foe.pos.y.toFixed(2)},${foe.pos.z.toFixed(1)} hp ${Math.round(this.fHp)}->${Math.round(foe.hp)} me=${P.pos.x.toFixed(1)},${P.pos.y.toFixed(2)},${P.pos.z.toFixed(1)}`);
              foe._botIgnore = true; this.fT = null;
            }
          }
          const tgt = mode === 'boss' ? boss : mode === 'fight' ? foe : null;
          const reach = tgt ? (tgt.radius || 0.5) + 1.5 : 0;
          // KOLOS: back off from stomps/sweeps, circle during roots/barrage/laser, punish while stunned
          let evading = false;
          if (mode === 'boss') {
            const st = boss.state, bt = boss.t;
            if ((st === 'stomp' && bt < 1.05) || (st === 'sweep' && bt < 0.95)) {
              if (dist < 6.2) { dx = -dx; dz = -dz; evading = true; if ((st === 'stomp' && bt > 0.6) || (st === 'sweep' && bt > 0.5)) this.press('dash'); }
            } else if (st === 'roots' || st === 'barrage' || st === 'laser' || st === 'summon') {
              const k = dist < 7 ? -0.5 : dist > 11 ? 0.5 : 0; const ox = -dz * this.side + dx * k, oz = dx * this.side + dz * k; dx = ox; dz = oz; evading = true;
              if (st === 'laser' && P.onGround && Math.random() < 0.08) this.press('jump');
              if (st === 'roots' && Math.random() < 0.03) this.press('dash');
              if (Math.random() < 0.004) this.side = -this.side;
              if (P.energy > 30 && Math.random() < 0.04) { P.yaw = Math.atan2(boss.pos.x - P.pos.x, boss.pos.z - P.pos.z); this.press('shoot'); }
            }
          }
          if (tgt && dist < 9 && !(mode === 'boss' && evading)) fightbot(tgt, dist, dt, inp.keys);
          if (evading) { /* movement already chosen */ }
          else if (tgt && dist < reach) {
            // in range: face it, punch on a rhythm, dash away now and then
            P.yaw = Math.atan2(dx, dz);
            dx *= 0.15; dz *= 0.15;
          } else if (mode === 'boss' && dist > 9 && P.energy > 30 && Math.random() < 0.05) this.press('shoot');
          // a Gözcü keeps its distance: shoot energy orbs at it while closing in
          else if (mode === 'fight' && foe.T?.ranged && dist < 14 && P.energy > 20 && Math.random() < 0.06) { P.yaw = Math.atan2(dx, dz); this.press('shoot'); }
          // approaching a foe without getting closer (pocketed behind a crate/container, ranged Gözcü out of
          // reach): back off, then go round on one side; flip sides on each retry, give up after 4 tries
          if (mode === 'fight' && !evading && dist >= reach && this.detour <= 0) {
            if (foe !== this.dF) { this.dF = foe; this.dBest = dist; this.dT = this.t; this.dTries = 0; }
            if (dist < this.dBest - 0.4) { this.dBest = dist; this.dT = this.t; }
            if (this.t - this.dT > 1.5) {
              this.detour = 1.6; this.dTries++; this.side = -this.side; this.dT = this.t; this.dBest = dist;
              this.log.push(`${this.t.toFixed(0)}s detour #${this.dTries} round ${foe.type} at ${P.pos.x.toFixed(1)},${P.pos.z.toFixed(1)}`);
              if (this.dTries > 4) { foe._botIgnore = true; this.dF = null; this.detour = 0; this.log.push(`${this.t.toFixed(0)}s gave up on ${foe.type}`); }
            }
          }
          if (dist < reach) this.detour = 0; // made it round: fight
          if (this.detour > 0 && mode === 'fight' && !evading) {
            this.detour -= dt;
            const px = -dz * this.side, pz = dx * this.side, back = this.detour > 1.0;
            const mx = back ? -dx * 0.8 + px * 0.4 : px + dx * 0.35, mz = back ? -dz * 0.8 + pz * 0.4 : pz + dz * 0.35, ml = Math.hypot(mx, mz) || 1;
            dx = mx / ml; dz = mz / ml;
            if (!back && P.onGround && Math.random() < 0.04) this.press('jump');
            this.dT = this.t;
          } else if (mode !== 'fight') this.detour = 0;
          // stuck detection on the route
          const prog = mode === 'route' ? P.pos.z : this.best;
          if (prog < this.best - 0.4) { this.best = prog; this.bestT = this.t; }
          if (mode !== 'route') this.bestT = this.t;
          if (this.t - this.bestT > 3 && this.unstick <= 0) { this.unstick = 1.2; this.side = -this.side; this.bestT = this.t; this.log.push(`${this.t.toFixed(0)}s stuck at ${P.pos.x.toFixed(1)},${P.pos.z.toFixed(1)}`); }
          if (this.unstick > 0) { this.unstick -= dt; dx = this.side; dz = -0.6; if (P.onGround) this.press('jump'); }
          // gaps / water ahead: jump, and dash at the top
          if (P.onGround) {
            for (const k of [1.0, 1.8]) {
              const gy = g.level.col.groundAt(P.pos.x + dx * k, P.pos.z + dz * k, P.pos.y + 0.3, 0.2);
              if (!isFinite(gy) || gy < P.pos.y - 1.0) { this.press('jump'); this.gapJump = true; break; }
            }
          } else if (this.gapJump && P.vel.y < 1) { this.press('dash'); this.gapJump = false; }
          if (P.onGround && !this.gapJump) this.gapJump = false;
          const cy = g.camera.yaw;
          const fx = -Math.sin(cy), fz = -Math.cos(cy), rx = Math.cos(cy), rz = -Math.sin(cy);
          inp.touchMove.x = dx * rx + dz * rz; inp.touchMove.y = dx * fx + dz * fz;
        }
        g.step(dt); inp.endFrame();
      },
      run(n, dt) { for (let i = 0; i < n; i++) { this.tick(dt); if (this.done()) break; } return this.status(); },
      done() { return g.levelIdx !== this.lv || g.state === 'roll'; },
      status() { const P = g.player; return { done: this.done(), t: +this.t.toFixed(0), state: g.state, z: +P.pos.z.toFixed(1), x: +P.pos.x.toFixed(1), hp: Math.round(P.hp), deaths: g.deaths, kills: g.kills, flowers: `${g.flowersGot}/${g.flowersTotal}`, lore: g.loreFound, boss: g.boss ? Math.round(g.boss.hp) : null }; },
    };
  });
  for (const lv of levels) {
    await p.evaluate(([lv, diff]) => __bot.start(lv, diff), [lv, diff]);
    let st, wall = Date.now();
    for (let k = 0; k < 120; k++) {
      st = await p.evaluate(() => __bot.run(450, 1 / 30));
      if (st.done || st.t > 1200) break;
    }
    const log = await p.evaluate(() => __bot.log.slice(-14));
    const counts = await p.evaluate(() => ({ detours: __bot.log.filter((l) => / detour /.test(l)).length, gaveUp: __bot.log.filter((l) => /gave up/.test(l)).length, longFights: __bot.log.filter((l) => /LONG FIGHT/.test(l)).length }));
    console.log(`L${lv + 1} ${st.done ? 'DONE' : 'NOT DONE'} ${JSON.stringify(st)} wall ${((Date.now() - wall) / 1000).toFixed(0)}s ${JSON.stringify(counts)}`);
    console.log('   ' + log.join(' | '));
  }
  console.log('errors', errs.length ? [...new Set(errs)].slice(0, 10) : 'none');
  await b.close();
})();
