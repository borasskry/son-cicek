// Draw calls and triangles of one frame at several spots of the open city, phone size and quality.
// usage: node tools/cityperf.cjs [query, e.g. props=0] [quality=medium] [url]
const { chromium } = require('playwright'); const [ex = '', q = 'medium', url = 'http://localhost:4173/'] = process.argv.slice(2);
const SPOTS = { carsi: [-36, 40, 0], kavsak: [-34, 34, 2.4], fabrika: [36, -60, 0], kanal: [-40, -60, 0.4], kule: [36, 60, 0], meydan: [10, 24, 2.2] };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 420, height: 200 } });
  await p.goto(`${url}?level=6&skip&q=${q}&${ex}`); await p.waitForFunction(() => window.game && game.state === 'play', null, { timeout: 90000 });
  const r = await p.evaluate((S) => {
    const g = game, R = g.renderer.renderer, out = {}; g.loop = () => {}; R.info.autoReset = false;
    for (const [n, [x, z, yaw]] of Object.entries(S)) { g.player.setPosition(g.player.pos.clone().set(x, 0.2, z)); g.camera.yaw = yaw; g.camera.snap?.(g.player.pos, yaw); for (let i = 0; i < 3; i++) g.step(1 / 30); R.info.reset(); g.renderer.render(1 / 30, g.time); out[n] = [R.info.render.calls, Math.round(R.info.render.triangles / 1000)]; }
    return out;
  }, SPOTS);
  console.log((ex || 'şimdi').padEnd(10), 'çizim / bin üçgen:', JSON.stringify(r)); await b.close();
})();
