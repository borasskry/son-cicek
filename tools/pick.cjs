// Usage: node tools/pick.cjs <url> waitMs x,y x,y ...  -> prints object names/material at pixel
const { chromium } = require('playwright');
(async () => {
  const [url, wait, ...pts] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(url); await page.waitForTimeout(+wait);
  const r = await page.evaluate((pts) => {
    const g = window.game, THREE = g._THREE; const out = [];
    for (const p of pts) {
      const [x, y] = p.split(',').map(Number);
      const rc = new THREE.Raycaster(); rc.setFromCamera({ x: x / 640 - 1, y: 1 - y / 360 }, g.camera.cam);
      const hits = rc.intersectObjects(g.scene.children, true).filter(h => h.object.isMesh).slice(0, 2);
      out.push(p + ' => ' + hits.map(h => `${h.object.type}:${h.object.name}|mat=${(h.object.material && (h.object.material.name || h.object.material.type))}|map=${h.object.material?.map?.image?.width}|em=${h.object.material?.emissiveMap?.image?.width}|col=${h.object.material?.color?.getHexString?.()}|geo=${h.object.geometry.type}|inst=${h.object.isInstancedMesh}|d=${h.distance.toFixed(1)}`).join(' ; '));
    }
    return out;
  }, pts);
  console.log(r.join('\n'));
  await browser.close();
})();
