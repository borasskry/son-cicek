// Usage: node tools/menucrop.cjs <out.png> [q] [jsBeforeShot]  — menu without UI overlay
const { chromium } = require('playwright');
(async () => {
  const [out, q = 'high', js = ''] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  await page.goto('http://localhost:4173/?q=' + q, { waitUntil: 'load' });
  await page.waitForFunction(() => window.game && window.game.state === 'menu', null, { timeout: 60000 });
  await page.waitForTimeout(5000);
  await page.addStyleTag({ content: '#ui, .menu, #menu, #root { visibility: hidden !important }' });
  if (js) { await page.evaluate(js); await page.waitForTimeout(2500); }
  await page.screenshot({ path: out });
  console.log(logs.join('\n'));
  await browser.close();
})();
