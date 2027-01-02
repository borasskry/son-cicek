// A tiny in-memory Nostr relay so the real browser-to-browser link can be tested without the internet.
// Usage: NODE_PATH=<dir with ws> node tools/nostrrelay.cjs [port=7447]
const { WebSocketServer } = require('ws'); const subs = new Map();
new WebSocketServer({ port: +process.argv[2] || 7447 }).on('connection', (s) => {
  subs.set(s, new Map()); s.on('close', () => subs.delete(s));
  s.on('message', (d) => {
    const [t, a, ...f] = JSON.parse(d);
    if (t === 'REQ') { subs.get(s).set(a, f); s.send(JSON.stringify(['EOSE', a])); } else if (t === 'CLOSE') subs.get(s).delete(a);
    else if (t === 'EVENT') { s.send(JSON.stringify(['OK', a.id, true, ''])); for (const [o, m] of subs) for (const [id, fs] of m) if (fs.some((q) => (!q.kinds || q.kinds.includes(a.kind)) && Object.entries(q).every(([k, v]) => k[0] !== '#' || a.tags.some((g) => g[0] === k[1] && v.includes(g[1]))))) o.send(JSON.stringify(['EVENT', id, a])); }
  });
});
