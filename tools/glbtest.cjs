// GLB character pipeline test (no Meshy, CC0 test model only):
//  1. default build: PAS-7 and the early robots use our own models; ?glb=0 is procedural and requests no .glb at all
//  2. ?pas7=robot-expressive (meshopt) and ?pas7=robot-expressive-draco: the GLB replaces PAS-7, the
//     AnimationMixer follows the real state machine (idle / walk / run / jump / attack / hurt / dead)
//     through simulated input + game.step, anchors (head, hands, eyes) sit where game code expects them
//  3. a missing / non-GLB file: warning only, procedural fallback, game still plays
//  4. enemies + boss on the test model (?cakal=…&hantal=…&gozcu=…&siper=…&kolos=…)
// usage: node tools/glbtest.cjs [url] [shotDir]
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:4173/';
const shotDir = process.argv[3] || '';
const sep = url.includes('?') ? '&' : '?';

async function run(b, query, fn) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  const errs = [], warns = [], glbReq = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); if (m.type() === 'warning') warns.push(m.text()); });
  p.on('request', (r) => { if (/\.glb(\?|$)/.test(r.url()) || /draco_/.test(r.url())) glbReq.push(r.url().replace(/^.*\//, '')); });
  await p.goto(url + sep + 'q=low' + (query ? '&' + query : ''), { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 120000 });
  const r = await fn(p);
  await p.close();
  return { ...r, errs, warns: warns.filter((w) => /glb/i.test(w)), glbReq };
}

// play a short scripted sequence and report which animation states the GLB animator went through
const PLAY = () => {
  const g = game, P = g.player, inp = g.input, seen = [], log = (k) => { if (seen[seen.length - 1] !== k) seen.push(k); };
  g.startLevel(0, { skipIntro: true });
  const tick = (sec, keys = {}) => { for (let t = 0; t < sec; t += 1 / 30) { inp.keys = { ...keys }; g.step(1 / 30); if (g.state === 'cine') g.cutscene?.skip(); log(P.anim.curKey || (P.glb ? '?' : 'proc')); } inp.keys = {}; };
  tick(1);
  // anchors in the standing idle pose (relative to the robot, metres)
  const R = P.rig, W = new g._THREE.Vector3();
  const rel = (o) => { o.getWorldPosition(W); return [+(W.x - P.pos.x).toFixed(2), +(W.y - P.pos.y).toFixed(2), +(W.z - P.pos.z).toFixed(2)]; };
  const anchors = { head: rel(R.parts.head), handL: rel(R.parts.armL.hand), handR: rel(R.parts.armR.hand), eye0: rel(R.parts.eyeGroups[0]), eyes: R.parts.eyeGroups.length };
  tick(0.6, { up: true });            // accelerating: walk -> run
  tick(1.4, { up: true });
  tick(0.5, { up: true, jump: true }); tick(0.8);
  for (let i = 0; i < 3; i++) { tick(0.12, { attack: true }); tick(0.25); }
  tick(0.6);
  P.invuln = 0; P.damage(5); tick(0.2); tick(1);
  P.invuln = 0; P.damage(999); tick(1.2);
  return {
    glb: !!P.glb, seen,
    actions: P.anim.actions ? Object.keys(P.anim.actions) : null,
    anchors,
    height: R.height, models: g.models, state: g.state,
  };
};

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const out = {}; let fail = [];
  const check = (name, cond, info) => { if (!cond) fail.push(name + (info ? ' ' + JSON.stringify(info) : '')); };

  out.default = await run(b, '', (p) => p.evaluate(PLAY));
  check('default models', out.default.glb === true && ['pas7', 'cakal', 'hantal', 'gozcu', 'siper', 'kolos'].every((r) => out.default.glbReq.includes(r + '.glb')), out.default.glbReq);
  check('default on our model', out.default.glb === true, out.default.models);
  check('default head height', out.default.anchors.head[1] > 0.7 && out.default.anchors.head[1] < 1.5, out.default.anchors);
  check('default hands apart', Math.abs(out.default.anchors.handL[0] - out.default.anchors.handR[0]) > 0.2, out.default.anchors);
  out.off = await run(b, 'glb=0', (p) => p.evaluate(PLAY));
  check('glb=0 procedural', out.off.glb === false, out.off);
  check('glb=0 no glb fetch', out.off.glbReq.length === 0, out.off.glbReq);

  for (const v of ['robot-expressive', 'robot-expressive-draco']) {
    const r = (out[v] = await run(b, 'pas7=' + v, (p) => p.evaluate(PLAY)));
    check(v + ' dies', r.state === 'dead' || r.seen[r.seen.length - 1] === 'dead', r);
    check(v + ' loaded', r.glb === true, r.models);
    for (const st of ['idle', 'run', 'jump', 'attack', 'hurt', 'dead']) check(v + ' state ' + st, r.seen.includes(st), r.seen);
    check(v + ' walk or run', r.seen.includes('walk') || r.seen.includes('run'), r.seen);
    const a = r.anchors;
    check(v + ' head height', a.head[1] > 0.8 && a.head[1] < 1.8, a);
    check(v + ' hands at sides', Math.abs(a.handL[0]) > 0.1 && a.handL[1] > 0.3 && a.handL[1] < 1.2, a);
    check(v + ' eye count', a.eyes === 2, a);
    if (v.includes('draco')) check('draco decoder fetched', r.glbReq.some((u) => /draco_/.test(u)), r.glbReq);
  }

  out.missing = await run(b, 'pas7=models/yok.glb', (p) => p.evaluate(PLAY));
  check('missing -> procedural', out.missing.glb === false, out.missing);
  check('missing -> warned', out.missing.warns.some((w) => /yüklenemedi/.test(w)), out.missing.warns);
  check('missing -> still plays', out.missing.seen.length > 0 && out.missing.state !== 'menu', out.missing);

  // enemies + boss on the test model: level 1 enemies and the final level's KOLOS are built and simulated
  const all = 'pas7=robot-expressive&cakal=robot-expressive&hantal=robot-expressive&gozcu=robot-expressive&siper=robot-expressive&kolos=robot-expressive';
  out.enemies = await run(b, all, (p) => p.evaluate(() => {
    const g = game, res = {};
    for (const lv of [0, 4]) {
      g.startLevel(lv, { skipIntro: true });
      for (let t = 0; t < 4; t += 1 / 30) { g.input.keys = { up: true, attack: t % 0.5 < 0.1 }; g.step(1 / 30); if (g.state === 'cine') g.cutscene?.skip(); }
      g.input.keys = {};
      res[lv] = { enemies: g.enemies.length, glb: g.enemies.filter((e) => e.glb).length, boss: g.boss ? !!g.boss.glb : null, state: g.state };
    }
    return res;
  }));
  check('enemies on glb', out.enemies[0].enemies > 0 && out.enemies[0].glb === out.enemies[0].enemies, out.enemies);
  check('boss on glb', out.enemies[4].boss !== false, out.enemies);

  for (const [k, r] of Object.entries(out)) check(k + ' console errors', r.errs.length === 0, r.errs.slice(0, 5));
  for (const [k, r] of Object.entries(out)) console.log(k, JSON.stringify({ glb: r.glb, seen: r.seen, actions: r.actions, anchors: r.anchors, models: r.models, glbReq: r.glbReq, warns: r.warns, enemies: r[0] ? r : undefined }));

  if (shotDir) {
    // rendered look: menu (kneel pose) and gameplay, test model vs procedural
    for (const [name, q] of [['glb-menu', 'pas7=robot-expressive'], ['proc-menu', '']]) {
      const p = await b.newPage({ viewport: { width: 960, height: 540 } });
      await p.goto(url + sep + 'q=high' + (q ? '&' + q : ''), { waitUntil: 'load' });
      await p.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 120000 });
      await p.waitForTimeout(4000);
      await p.screenshot({ path: `${shotDir}/${name}.png` });
      await p.evaluate(() => { game.startLevel(0, { skipIntro: true }); });
      await p.evaluate(() => new Promise((res) => { let n = 0; const f = () => { game.input.keys = { up: n > 20 && n < 50 }; if (++n < 70) requestAnimationFrame(f); else { game.input.keys = {}; res(); } }; f(); }));
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `${shotDir}/${name.replace('menu', 'play')}.png` });
      await p.close();
    }
  }
  await b.close();
  if (fail.length) { console.log('FAIL\n  ' + fail.join('\n  ')); process.exit(1); }
  console.log('OK glbtest');
})();
