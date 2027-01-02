// Ways to reach the other players. Every link has the same small face:
//   send(msg, to?)  plain JSON to one peer or to everyone · onMsg(from, msg) · onJoin(id) · onLeave(id) · close()
// The game never talks to a server of its own:
//   rtc    browser to browser (WebRTC). Trystero finds the other side over public relays; game data never touches them.
//   room   inside a claude.ai artifact, where outside connections are blocked: the page's own live room.
//   local  two tabs of one browser (tests, ?net=local).
const APP = 'borasskry.github.io/son-cicek';
const ALPHA = 'ABCDEFGHJKLMNPRSTUVYZ2345679'; // no look-alikes (0/O, 1/I, 8/B …)
export const CODE_LEN = 6;
export const newCode = () => { const r = crypto.getRandomValues(new Uint32Array(CODE_LEN)); return [...r].map((v) => ALPHA[v % ALPHA.length]).join(''); };
export const cleanCode = (s) => String(s || '').toLocaleUpperCase('en-US').replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);

class Link {
  constructor(hz) { this.hz = hz; this.peers = new Set(); this.onMsg = this.onJoin = this.onLeave = () => {}; this.closed = false; }
  _in(id) { if (!this.closed && !this.peers.has(id)) { this.peers.add(id); this.onJoin(id); } }
  _out(id) { if (this.peers.delete(id) && !this.closed) this.onLeave(id); }
  _got(id, m) { if (this.closed || !m || typeof m !== 'object') return; this._in(id); this.onMsg(id, m); }
}

// ---------------------------------------------------------------- same browser
class LocalLink extends Link {
  constructor(code) {
    super(20); this.id = Math.random().toString(36).slice(2, 10); this.ch = new BroadcastChannel('soncicek-' + code);
    this.ch.onmessage = ({ data: d }) => {
      if (d.to && d.to !== this.id) return;
      if (d.k === 'hi') { this._in(d.id); if (!d.to) this.ch.postMessage({ k: 'hi', id: this.id, to: d.id }); } else if (d.k === 'bye') this._out(d.id); else this._got(d.id, d.m);
    };
    this.ch.postMessage({ k: 'hi', id: this.id }); this._bye = () => this.close(); addEventListener('pagehide', this._bye);
  }
  // ?lag=120: a phone-like line, late and uneven but in order
  send(m, to) {
    const d = { id: this.id, to, m: JSON.parse(JSON.stringify(m)) }, lag = +new URLSearchParams(location.search).get('lag') || 0, go = () => { if (!this.closed) this.ch.postMessage(d); };
    if (!lag) { go(); return; } const n = performance.now(); this.at = Math.max(this.at || 0, n + lag * (0.7 + Math.random() * 0.6)); setTimeout(go, this.at - n);
  }
  close() { if (this.closed) return; this.ch.postMessage({ k: 'bye', id: this.id }); this.closed = true; this.ch.close(); removeEventListener('pagehide', this._bye); }
}

// ---------------------------------------------------------------- browser to browser
class RtcLink extends Link {
  constructor(code, host) {
    super(20); this.rooms = []; this.via = new Map(); this.code = code; this.id = 'me';
    // tests bring their own meeting point; only one on this very machine is accepted
    const own = new URLSearchParams(location.search).get('relay'); this.relay = /^ws:\/\/localhost:\d+$/.test(own || '') ? { urls: [own] } : {};
    this._add(() => import('trystero'));
    // a second, unrelated set of meeting points: the host waits at both, a guest goes there when the first stays silent
    const second = () => this._add(() => import('@trystero-p2p/mqtt'));
    if (this.relay.urls) return;
    if (host) second(); else this.t2 = setTimeout(() => { if (!this.peers.size) second(); }, 9000);
  }
  async _add(load) {
    try {
      const { joinRoom } = await load(); if (this.closed) return;
      const room = joinRoom({ appId: APP, password: 'sc-' + this.code, identity: 'none', relayConfig: { warnOnRelayFailure: false, ...this.relay } }, this.code);
      const act = room.makeAction('m'), key = this.rooms.length; this.rooms.push({ room, act });
      const id = (p) => key + ':' + p;
      act.onMessage((m, { peerId }) => this._got(id(peerId), m));
      room.onPeerJoin(({ peerId }) => { this.via.set(id(peerId), [act, peerId]); this._in(id(peerId)); });
      room.onPeerLeave(({ peerId }) => { this.via.delete(id(peerId)); this._out(id(peerId)); });
    } catch (e) { console.warn('[net]', e?.message || e); this.onFail?.(e); }
  }
  send(m, to) { for (const [id, [act, peer]] of this.via) if (!to || id === to) act.send(m, { target: peer }).catch(() => {}); }
  close() { this.closed = true; clearTimeout(this.t2); for (const r of this.rooms) try { r.room.leave(); } catch { /* already gone */ } }
}

// ---------------------------------------------------------------- inside an artifact
const PART = 2600; // characters; the room carries at most 4 KiB per message
class RoomLink extends Link {
  constructor(room) {
    super(9); this.room = room; this.parts = new Map(); this.n = 0; this.id = null;
    this.off = [room.on('sc', (e) => {
      if (e.sameTab) return; const d = e.data; if (!d || (d.to && d.to !== this.me())) return;
      if (d.n === 1) { this._parse(e.peer, d.d); return; }
      const k = e.peer + d.i, p = this.parts.get(k) || this.parts.set(k, []).get(k); if (!(d.p >= 0 && d.p < 64)) return;
      p[d.p] = d.d; if (Object.keys(p).length === d.n) { this.parts.delete(k); this._parse(e.peer, p.join('')); }
      if (this.parts.size > 40) this.parts.delete(this.parts.keys().next().value);
    }), room.onPeers((c) => { for (const p of c.joined) if (!p.sameTab && p.kind === 'viewer') this._in(p.peer); for (const p of c.left) this._out(p.peer); })];
  }
  me() { return this.id ||= this.room.peers().find((p) => p.sameTab)?.peer; }
  _parse(from, s) { try { this._got(from, JSON.parse(s)); } catch { /* a lost part */ } }
  send(m, to) {
    if (this.closed) return;
    const s = JSON.stringify(m), n = Math.max(1, Math.ceil(s.length / PART)), i = ++this.n;
    for (let p = 0; p < n; p++) this.room.emit('sc', { i, p, n, to, d: s.slice(p * PART, (p + 1) * PART) }).catch(() => {});
  }
  close() { this.closed = true; for (const f of this.off) f(); this.room.leave(); }
}

const inArtifact = () => typeof window.claude?.use === 'function';
export async function openLink(code, host, kind) {
  if (kind === 'local') return new LocalLink(code);
  if (inArtifact()) {
    const lobby = await Promise.race([window.claude.use('room'), new Promise((r) => setTimeout(r, 12000, null))]);
    if (!lobby) throw new Error('no-room');
    return new RoomLink(await lobby.join('sc-' + code.toLowerCase()));
  }
  if (typeof RTCPeerConnection === 'undefined') throw new Error('no-rtc');
  return new RtcLink(code, host);
}
