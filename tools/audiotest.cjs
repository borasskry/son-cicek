// Procedural audio smoke test: every SFX, rain, explore/menu/boss music incl. boss phases.
// Checks: no console errors, signal present, no hard clipping on the master bus.
// usage: node tools/audiotest.cjs [url]
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:4173/';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url + '?q=low', { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'menu', null, { timeout: 60000 });
  await p.evaluate(() => {
    const A = game.audio; A.init(); A.ctx.resume();
    const an = A.ctx.createAnalyser(); an.fftSize = 2048; A.master.connect(an); window.__an = an; window.__peak = 0; window.__rms = 0;
    const buf = new Float32Array(an.fftSize);
    setInterval(() => { an.getFloatTimeDomainData(buf); let pk = 0, s = 0; for (const v of buf) { pk = Math.max(pk, Math.abs(v)); s += v * v; } window.__peak = Math.max(window.__peak, pk); window.__rms = Math.max(window.__rms, Math.sqrt(s / buf.length)); }, 30);
  });
  const names = ['step', 'jump', 'land', 'dash', 'whoosh', 'whooshBig', 'hit', 'hitHeavy', 'zap', 'crackle', 'shoot', 'enemyShoot', 'alert', 'slam', 'lunge', 'explode', 'hurt', 'shieldHit', 'synergy', 'chain', 'roots', 'block', 'shieldBreak', 'deflect', 'empty', 'pickup', 'combo', 'checkpoint', 'ui', 'uiOk', 'holo', 'gate', 'bossRoar', 'laser', 'thunder', 'grow'];
  const ok = (c, m, d) => { console.log((c ? 'OK   ' : 'FAIL ') + m, d === undefined ? '' : JSON.stringify(d)); if (!c) process.exitCode = 1; };
  await p.evaluate(async (names) => {
    const A = game.audio, w = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const n of names) { A.play(n, { x: 2, y: 0, z: 3 }, n === 'pickup' ? 'yildiz' : n === 'step' ? 'metal' : 3); await w(60); }
    for (const t of ['isik', 'sifa', 'volt', 'kalkan', 'ruzgar', 'kok']) { A.play('pickup', null, t); await w(80); }
    for (let i = 0; i < 6; i++) { A.play('step', null, i % 2 ? 'wet' : 'metal'); A.play('hit', null, i * 3); await w(70); }
  }, names);
  const s1 = await p.evaluate(() => ({ peak: __peak, rms: __rms, state: game.audio.ctx.state }));
  ok(s1.rms > 0.005, 'sfx produce signal', s1);
  for (const [mode, opts] of [['explore', { root: 57 }], ['menu', { root: 62 }], ['boss', { root: 50 }]]) {
    await p.evaluate(([mode, opts]) => { const A = game.audio; A.setMusic(mode, opts); A.setIntensity(1); window.__rms = 0; }, [mode, opts]);
    await p.waitForTimeout(2500);
    const r = await p.evaluate(() => ({ rms: __rms, motif: game.audio.music.motif.filter((x) => x != null).length, bpm: game.audio.music.bpm }));
    ok(r.rms > 0.005 && r.motif > 3, mode + ' music plays (own motif)', r);
  }
  for (const ph of [2, 3]) {
    await p.evaluate((ph) => game.audio.setBossPhase(ph), ph); await p.waitForTimeout(1800);
    const r = await p.evaluate(() => ({ phase: game.audio.music.phase, bpm: game.audio.music.bpm }));
    ok(r.phase === ph && r.bpm > 112, 'boss phase ' + ph, r);
  }
  const m1 = await p.evaluate(() => { const a = game.audio.music.motif.join(); game.audio.setMusic('explore', { root: 55 }); return a !== game.audio.music.motif.join(); });
  ok(m1, 'levels get different motifs');
  await p.evaluate(() => { game.audio.setRain(1.4); game.audio.setRain(0); game.audio.setRain(1); });
  const pk = await p.evaluate(() => __peak);
  ok(pk < 1.0, 'no hard clipping on master', { peak: +pk.toFixed(3) });
  ok(errs.length === 0, 'no console errors', errs);
  await b.close();
})();
