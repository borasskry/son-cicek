// Screenshot of character GLBs: node tools/modelshot.cjs out.png "m=pas7&a=25,150" [w] [h]  (serves the repo itself)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [out, query = 'm=pas7', w = 1200, h = 800] = process.argv.slice(2), root = path.join(__dirname, '..');
const mime = { '.js': 'text/javascript', '.html': 'text/html', '.glb': 'model/gltf-binary' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h } }); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => (m.type() === 'error' || m.text().startsWith('[[')) && console.log(m.text()));
  await p.goto(`http://localhost:${srv.address().port}/tools/modelview.html?${query}`); await p.waitForFunction(() => window.ready, null, { timeout: 25000 }); await p.screenshot({ path: out }); await b.close(); srv.close();
});
