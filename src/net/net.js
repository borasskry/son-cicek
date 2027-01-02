// Playing the city together, 2 to 4 robots. Whoever opens the room runs the robots and the world (host);
// everyone moves their own PAS-7 and decides for themselves whether they were hit, so controls never lag.
//   guest → host   hi · p (own state) · hit / ctl / launch / parry · fl (flower) · fx · rev
//   host → guest   lobby · go (full state to start from) · s (snapshot: players, robots, boss) · w (world) · ev · hurt · end
// The world message is a complete, repeatable picture (not a change), so a lost or late one does no harm.
import * as THREE from 'three';
import { openLink, newCode } from './link.js';
import { RemotePlayer, SLOTS, F, ARMS } from './remote.js';
import { Timeline, mix, mixAngle, r2 } from './interp.js';
import { promote, TRAIT_IDS, DISCHARGE } from '../game/elites.js';
import { Lobby } from './lobby.js';
import './net.css';

export const MAX_PLAYERS = 4;
const LOST = 90, RETRY = 9, KEEP = 30 * 60e3; // a lost line: seconds to keep trying, seconds between attempts; a room can be returned to for half an hour
const VERSION = 5, HELP_R = 2.1, HELP_T = 2.2, BLEED = 25;
const clampN = (v, a, b) => (Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : a);
const cleanName = (s) => String(s || '').replace(/[\p{C}<>&]/gu, '').trim().slice(0, 14) || 'PAS-7';
// kept for this tab alone (reloads included); two tabs are two players
const tab = (k, v) => { try { if (v !== undefined) sessionStorage.setItem(k, v); return sessionStorage.getItem(k); } catch { return v ?? null; } };
// text from the other side: words, line breaks and bold, nothing else
const rich = (s) => String(s ?? '').slice(0, 300).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/&lt;(\/?b|br)&gt;/g, '<$1>');
const v3 = (a) => new THREE.Vector3(clampN(a?.[0], -999, 999), clampN(a?.[1], -999, 999), clampN(a?.[2], -999, 999));
const arr = (v) => [r2(v.x), r2(v.y), r2(v.z)];
const plain = (o) => { const q = {}; for (const k in o || {}) { const v = o[k]; if (v === true || typeof v === 'string') q[k] = v; else if (typeof v === 'number' && v) q[k] = r2(v); } return q; };
// calls on Combat that only show something or hurt the local player: replayed as they are on the other side
const OPEN = new Set(['broken', 'down', 'airborne', 'launched']), LIGHT = new Set(['jab', 'hook']);
// sounds the other side makes by itself
const OWN = new Set(['explode', 'mend', 'block', 'hit', 'hitHeavy']);
const FX = ['shockwave', 'enemyShoot', 'telegraph', 'rootSpike', 'cue', 'arc', 'lump'];

export class Net {
  constructor(g) {
    this.g = g; this.role = null; this.players = new Map(); this.link = null; this.out = []; this.late = []; this.acc = 0; this.gone = new Map(); this.uid = null; this.lobby = new Lobby(this);
    this.tags = document.createElement('div'); this.tags.id = 'netTags'; document.getElementById('hud').append(this.tags);
  }
  get on() { return !!this.role; }
  get host() { return this.role === 'host'; }
  get guest() { return this.role === 'guest'; }
  get now() { return performance.now() / 1000; }
  get others() { return [...this.players.values()].filter((p) => p.ready); }
  // the host's clock, as near as a guest can tell
  get time() { return this.guest && this.live && this.clockOff !== undefined ? this.now + this.clockOff : this.g.time; }
  get name() { return cleanName(this.g.save.netName); }
  // every robot standing in the world, mine first
  get bodies() { return [this.g.player, ...this.others]; }

  // ---------------------------------------------------------------- opening and closing
  // who I am to the host across reloads and lost lines; the other guests never see it
  get me() { return (this.uid ||= tab('sc-id') || tab('sc-id', [...crypto.getRandomValues(new Uint32Array(3))].map((v) => v.toString(36)).join(''))); }
  // the room I was in a moment ago (the page was reloaded, the phone threw it away)
  get room() { let r = null; try { r = JSON.parse(tab('sc-room')); } catch { /* none */ } r ||= this.g.save.netRoom; return r && !this.on && Date.now() - r.t < KEEP && (r.role !== 'host' || this.g.save.run) ? r : null; }
  remember() { this.g.save.netRoom = { code: this.code, role: this.role, t: Date.now() }; tab('sc-room', JSON.stringify(this.g.save.netRoom)); this.keepT = 60; this.g.writeSave(); }
  forget() { tab('sc-room', 'null'); if (this.g.save.netRoom) { this.g.save.netRoom = null; this.g.writeSave(); } }
  async open(role, code) {
    this.close(); this.role = role; this.code = code || newCode(); this.slot = 0; this.live = false; this.hostId = null; this.lastHost = this.now; this.out = []; this.players.clear(); this.noRun = role === 'guest';
    const kind = this.g.params.get('net'), my = (this.ticket = (this.ticket || 0) + 1);
    let link; try { link = await openLink(this.code, role === 'host', kind); } catch (e) { if (my === this.ticket) { this.role = null; this.lobby.failed(e); } return false; }
    if (my !== this.ticket) { link.close(); return false; }
    this.wire(link); this.hookInput(); this.lobby.refresh(); return true;
  }
  wire(link) {
    this.link = link; link.onMsg = (id, m) => { try { this.receive(id, m); } catch (e) { console.warn('[net] mesaj', m?.k, e); } };
    link.onJoin = (id) => { if (this.guest) this.hello(id); }; link.onLeave = (id) => this.left(id);
    for (const id of link.peers) link.onJoin(id);
  }
  // back: I was in the city already, send me in again
  hello(id) { this.link.send({ k: 'hi', v: VERSION, name: this.name, u: this.me, back: this.live ? 1 : 0 }, id); }
  // guest: nothing from the host. The city stays on screen while the line is tried again and again.
  lose() { if (!this.lost) { this.lost = this.now; this.again = this.now + RETRY; this.lobby.quiet('Bağlantı koptu, yeniden bağlanılıyor…'); } }
  found() { this.lost = 0; this.lobby.quiet(''); }
  async relink() {
    const my = this.ticket, old = this.link; this.again = this.now + RETRY * 1.6; if (this.linking) return; this.linking = true;
    try { old?.close(); const l = await openLink(this.code, false, this.g.params.get('net')); if (my !== this.ticket || !this.lost) { l.close(); return; } this.wire(l); } catch { /* next time */ } finally { this.linking = false; }
  }
  close(tell) {
    this.ticket = (this.ticket || 0) + 1;
    if (this.link) { if (tell) this.link.send({ k: 'end' }); const l = this.link; setTimeout(() => l.close(), tell ? 250 : 0); }
    if (tell) this.forget(); this.lost = 0; this.gone.clear(); this.sleepless(false); this.lobby.quiet('');
    this.link = null; this.unhook(); for (const p of this.players.values()) p.dispose?.(); this.players.clear();
    this.role = null; this.live = false; this.help = null; this.late = []; this.g.noSlow = false; this.g.ui.show('dead', false); this.lobby.refresh();
  }
  // the other side is gone: the city stays as it is and goes on alone
  alone(why) { const inGame = this.live; this.close(); if (inGame) { this.g.ui.toast(why + '<br>Tek başına devam ediyorsun', 4.5); if (this.g.state === 'dead') this.g.deadTimer = Math.min(this.g.deadTimer, 2); } else this.lobby.failed(new Error('gone')); }
  left(id, bye) {
    if (this.guest) { if (id === this.hostId) { if (this.live || this.joining) this.lose(); else { this.hostId = null; this.lobby.refresh(); this.lobby.status('Oda sahibiyle bağlantı koptu, bekleniyor…', true); } } return; }
    const p = this.players.get(id); if (!p) return; if (!bye && p.uid) this.gone.set(p.uid, { slot: p.slot, name: p.name, t: this.now }); p.dispose?.(); this.players.delete(id); this.announce(); if (this.live) this.g.ui.toast(`<b>${p.name}</b> ${bye ? 'ayrıldı' : 'bağlantısı koptu. Dönerse yeri hazır'}`, 2.5);
  }
  roster() { return [{ slot: 0, name: this.host ? this.name : this.hostName }, ...[...this.players.values()].filter((p) => p.slot).map((p) => ({ slot: p.slot, name: p.name }))]; }
  announce() { if (this.host) this.link?.send({ k: 'lobby', v: VERSION, all: this.roster(), live: this.live }); this.lobby.refresh(); }

  // ---------------------------------------------------------------- the game starts / restarts
  // host: called when play begins, guest: after 'go'
  begin(joined) {
    if (!this.on || this.live || (this.guest && !joined)) return; const g = this.g;
    if (!g.world) return; this.live = true; if (this.host) this.sid = Math.random().toString(36).slice(2); this.remember(); this.sleepless(true); this.clock = 0; this.wKey = ''; this.kills = new Set(); this.dynN = 0; this.extraN = 0; this.bossEv = {};
    g.enemies.forEach((e) => { e.nid = e.spawnIdx; }); g.flowers.forEach((f) => this.flowerId(f)); this.hookWorld();
    if (this.host) { for (const [id, p] of this.players) if (!p.root) this.players.set(id, Object.assign(new RemotePlayer(this, id, p.slot, p.name), { uid: p.uid })); for (const [id, p] of this.players) this.admit(id, p); this.announce(); }
  }
  // the level was unloaded (restart, or a guest loading the host's city): bodies go, the room stays
  ended() {
    if (!this.live) return; this.live = false; this.unhook(true); this.out = []; this.late = []; this.help = null;
    for (const [id, p] of this.players) { p.dispose?.(); this.players.set(id, { slot: p.slot, name: p.name, uid: p.uid }); }
  }
  quit() { if (this.on) this.close(true); } // back to the menu: whoever leaves says so
  admit(id, p) {
    const g = this.g, at = g.player.pos;
    this.link.send({ k: 'go', sid: this.sid, slot: p.slot, all: this.roster(), run: g.makeRun(), at: arr(g.player.dead ? g.cp.pos : at), dyn: g.enemies.filter((e) => typeof e.nid === 'string' && !e.dead).map((e) => this.born(e)), boss: g.boss?.active && !g.boss.dead ? 1 : 0 }, id);
    this.wKey = '';
  }
  async enter(m) {
    const g = this.g; if (this.joining || !m.run || g.levels[m.run.level] !== g.city) return;
    // the same city, only the line was lost: no reload, the next picture of the world fills the gap
    if (this.live && m.sid === this.sid && m.slot === this.slot) { this.sync(m.all); for (const d of m.dyn || []) this.birth(d); this.clockOff = undefined; this.late = []; this.found(); this.lobby.status(''); g.ui.toast('Yeniden bağlandın', 2); return; }
    this.found(); this.sid = m.sid; this.joining = true; this.slot = clampN(m.slot, 1, MAX_PLAYERS - 1); this.lobby.status('Şehre giriliyor…'); g.ui.fade(true);
    await new Promise((r) => setTimeout(r, 450)); if (!this.guest) { this.joining = false; g.ui.fade(false); return; }
    try {
      g.startLevel(g.cityIdx, { skipIntro: true, resume: m.run }); this.sync(m.all); this.begin(true);
      for (const d of m.dyn || []) this.birth(d);
      const P = g.player, a = (this.slot / MAX_PLAYERS) * 6.28, s = v3(m.at), t = s.clone().add(new THREE.Vector3(Math.sin(a) * 1.3, 0, Math.cos(a) * 1.3)), y = g.level.col.groundAt(t.x, t.z, s.y + 0.6, 0.2);
      P.setPosition(Math.abs(y - s.y) < 1 ? t.setY(y) : s, P.yaw); P.hp = P.maxHp; g.camera.snap(P.pos, g.camera.yaw);
      if (m.boss) this.bossStarts(true);
      g.ui.toast(`<b>${this.hostName}</b> ile birliktesin`, 3.5);
    } finally { this.joining = false; g.ui.fade(false); }
  }
  sync(all) {
    if (!Array.isArray(all)) return; const seen = new Set();
    for (const q of all.slice(0, MAX_PLAYERS)) {
      const slot = clampN(q.slot, 0, MAX_PLAYERS - 1), name = cleanName(q.name); if (!slot) this.hostName = name; if (slot === this.slot && this.slot) continue;
      seen.add(slot); let p = this.players.get(slot); if (p && p.name !== name) { p.dispose?.(); p = null; }
      if (!p || (this.live || this.joining ? !p.root : false)) this.players.set(slot, this.live || this.joining ? new RemotePlayer(this, slot, slot, name) : { slot, name });
    }
    for (const [s, p] of this.players) if (!seen.has(s)) { p.dispose?.(); this.players.delete(s); }
    this.lobby.refresh();
  }

  // ---------------------------------------------------------------- messages
  receive(id, m) {
    if (this.host) return this.fromGuest(id, m);
    if (m.k === 'lobby' || m.k === 'go' || m.k === 'no') {
      if (this.hostId && this.hostId !== id && !this.lost) return;
      if (m.k === 'no') { this.close(); this.lobby.failed(new Error(m.why === 'v' ? 'version' : 'full')); return; }
      if (m.v && m.v !== VERSION) { this.close(); this.lobby.failed(new Error('version')); return; }
      this.hostId = id; this.lastHost = this.now; this.sync(m.all); if (m.k === 'go') this.enter(m); else if (this.lost) { this.lost = this.now; this.again = this.now + RETRY * 3; } return;
    }
    if (id !== this.hostId) return; this.lastHost = this.now;
    if (m.k === 'who') { this.hello(id); return; } if (this.lost && m.k === 's') this.found();
    if (m.k === 'end') return this.alone('Oda sahibi oyunu kapattı.');
    if (!this.live) return;
    if (m.k === 's') {
      if (Number.isFinite(m.c)) { const o = m.c - this.now; this.clockOff = this.clockOff === undefined || Math.abs(o - this.clockOff) > 1 ? o : Math.max(o, this.clockOff + (o - this.clockOff) * 0.02); }
      if (m.v && this.g.world) { const c = this.g.world.events.cur; if (c?.net === m.v[0]) c.fastIn(m.v.slice(1)); }
      if (m.h && this.g.world) for (const [k, a, hud] of m.h) { const M = this.mission(k); if (!M) continue; if (a) M.fastIn(a); M._hud = hud; M._hudT = this.now + 0.5; }
      for (const [slot, s] of m.p || []) { const p = this.players.get(slot); if (p?.root) p.push(m.t, s, this.now); }
      for (const e of m.e || []) { const r = this.byId(e[0]); if (r?.net) r.net.push(m.t, e, this.now); }
      if (m.b && this.g.boss?.net) this.g.boss.net.push(m.t, m.b, this.now);
      // blows, sparks and sounds wait until the robots are seen doing them (positions are shown a little late)
      if (m.ev || m.w) this.late.push({ at: this.now + this.lag(), ev: m.ev, w: m.w });
    } else if (m.ev) for (const e of m.ev) this.event(e);
  }
  lag() { return 1.4 / this.link.hz + 0.02; }
  catchUp() { while (this.live && this.late.length && this.late[0].at <= this.now) { const q = this.late.shift(); for (const e of q.ev || []) { try { this.event(e); } catch (x) { console.warn('[net] olay', e?.k, x); } if (!this.live) return; } if (q.w) this.world(q.w); } }
  fromGuest(id, m) {
    let p = this.players.get(id);
    if (m.k === 'hi') {
      if (m.v !== VERSION) { this.link.send({ k: 'no', why: 'v' }, id); return; }
      const uid = typeof m.u === 'string' ? m.u.slice(0, 40) : ''; if (p && m.back && this.live) this.admit(id, p);
      if (!p) {
        // the same robot on a new line: its old body goes, its place and colour stay
        const k = this.gone.has(uid) ? uid : [...this.gone].find(([, q]) => q.name === cleanName(m.name))?.[0]; let was = this.gone.get(k)?.slot; for (const [o, q] of this.players) if (uid && q.uid === uid) { was = q.slot; q.dispose?.(); this.players.delete(o); } this.gone.delete(k);
        const used = new Set([...this.players.values()].map((q) => q.slot)), held = new Set([...this.gone.values()].filter((q) => this.now - q.t < 120).map((q) => q.slot)), free = [1, 2, 3].filter((s) => !used.has(s)), slot = free.includes(was) ? was : free.find((s) => !held.has(s)) || free[0]; if (!slot) { this.link.send({ k: 'no', why: 'full' }, id); return; }
        p = this.live ? new RemotePlayer(this, id, slot, cleanName(m.name)) : { slot, name: cleanName(m.name) }; p.uid = uid; p.seen = this.now; this.players.set(id, p); this.g.audio.play('uiOk');
        if (this.live) { this.g.ui.toast(`<b>${p.name}</b> ${was ? 'geri döndü' : 'katıldı'}`, 3); this.admit(id, p); }
      }
      this.announce(); return;
    }
    if (!p) { if (m.k === 'p' && !(this.whoT > this.now)) { this.whoT = this.now + 1; this.link.send({ k: 'who' }, id); } return; } // someone I had given up on
    p.seen = this.now; if (!this.live || !p.root) return;
    if (m.k === 'end') { this.left(id, true); return; }
    if (m.p) p.push(m.t, m.p, this.now);
    for (const e of (m.ev || []).slice(0, 80)) this.event(e, p);
  }
  // one-off happenings. From a guest they also go on to the other guests when they are worth seeing there.
  event(e, from) {
    const g = this.g, pass = () => { if (from) this.emit({ ...e, by: from.slot }); };
    switch (e.k) {
      case 'hit': if (from) this.hitFrom(from, e); break;
      case 'launch': { const r = from && this.byId(e.id); if (r && !r.dead) this.as(from, () => r.launch?.(v3(e.d), clampN(e.v, 0, 40), !!e.x)); break; }
      // a friend has started a finishing blow: the robot stays open until it lands
      case 'hold': { const r = from && this.byId(e.id), d = clampN(e.d, 0.5, 2.5) + 0.5; if (r && !r.dead) { if (r.brokenFor && r.state === 'broken') r.brokenFor = Math.max(r.brokenFor, r.t + d); if (r.stunFor && r.open) r.stunFor = Math.max(r.stunFor, r.t + d); } break; }
      case 'pts': if (!from && e.to === this.slot) g.addScore(clampN(e.n, 0, 999), String(e.l || ''), v3(e.p), String(e.c)); break;
      case 'pop': if (!from && e.to === this.slot) { const r = this.byId(e.id); if (r?.say) { r._sayT = 0; r.say(String(e.s), String(e.c), 0.3); if (e.s === 'KAÇTI') g.fight?.teach('mash', r); } } break;
      case 'parry': { const r = from && this.byId(e.id); if (r && !r.dead) this.as(from, () => r.parried?.(!!e.f)); break; }
      case 'fl': { const f = this.flowerById(e.id); if (f?.alive && (!from || !g.world.canTake || g.world.canTake(f))) this.pick(f); break; }
      case 'shot': if (e.by !== this.slot) { this.allyShot(e); pass(); } break;
      case 'bomb': if (e.by !== this.slot) { if (from || this.guest) g.bombs.spawn(String(e.t), v3(e.p), v3(e.v), v3(e.to)); pass(); } break;
      case 'disc': if (e.by !== this.slot) { const who = from || this.players.get(e.by); if (who) g.weapons.ghost(who, v3(e.d).normalize(), this.byId(e.to)); pass(); } break;
      case 'slam': if (e.by !== this.slot) { this.ring(v3(e.p)); pass(); } break;
      case 'rev': if (e.to === this.slot) this.revived(from ? from.name : this.nameOf(e.by)); else pass(); break;
      case 'say': if (e.by !== this.slot) { this.lobby.bubble(from || this.players.get(e.by), clampN(e.n, 0, 7)); pass(); } break;
      // from the host only
      case 'fx': if (!from && FX.includes(e.f)) { this.replay = true; try { g.combat[e.f]?.(...e.a.map((a) => this.unpack(a))); } finally { this.replay = false; } } break;
      case 'snd': if (!from) g.audio.play(String(e.n), v3(e.p), e.a); break;
      case 'born': if (!from) this.birth(e); break;
      case 'die': if (!from) { const r = this.byId(e.id); if (r && !r.dead) { this.kills.add(e.id); r.hp = 0; r.die(); } } break;
      case 'hurt': if (!from && e.to === this.slot) g.player.damage(clampN(e.n, 0, 200), e.p ? v3(e.p) : null, e.i || undefined, e.s === 'boss' ? g.boss : this.byId(e.s)); break;
      case 'boss': if (!from) this.bossStarts(false); break;
      case 'mu': { const M = from && this.mission(e.m); if (M?.acts.includes(e.a)) { this.as(from, () => M[e.a](clampN(e.i, 0, 9), from)); } break; }
      case 'ms': if (!from) { const M = this.mission(e.m); if (e.a === 'slick') M?.slick?.(v3(e.p)); else if (e.a === 'out' && e.to === this.slot) M?.out?.(); } break;
      case 'olay': if (from && e.a === 'go') g.world?.events.cur?.go?.(); break;
      case 'rp': if (e.by !== this.slot) { g.world?.events.cur?.passed?.(from ? from.slot : clampN(e.by, 0, 3), clampN(e.i, 0, 20)); pass(); } break;
      case 'env': if (e.w === 'zap' || e.w === 'ask') g.puddles.heard(e, from); else { g.barrels.heard(e, v3(e.p), v3(e.d), from); if (e.w === 'go') pass(); } break; // barrels and live water
      case 'shout': if (!from) g.ui.toast(rich(e.t), 2); break;
      case 'tell': if (!from) this.told(e); break;
      case 'phase': if (!from) { if (g.boss) { g.boss.lastPhase = e.n; this.phase((n) => g.onBossPhase(n), e.n); } } break;
      case 'wipe': if (!from) this.wipe(); break;
    }
  }
  emit(e) { if (this.live) this.out.push(e); }
  nameOf(slot) { return slot === 0 ? this.hostName : this.players.get(slot)?.name || 'Arkadaşın'; }
  near(p, r) { const q = this.g.player.pos; return Math.hypot(p.x - q.x, p.z - q.z) < r; }

  // ---------------------------------------------------------------- hooks into a loaded city
  hookInput() {
    if (this.vis) return; // a hidden tab stops drawing; the host's city must keep running for the others
    this.vis = () => {
      if (document.hidden && this.host && this.live && !this.worker) { this.worker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)']))); this.worker.onmessage = () => { if (document.hidden) this.g.step(0.05); }; } else if (!document.hidden) { this.stopWorker(); if (this.live) this.sleepless(true); }
    };
    document.addEventListener('visibilitychange', this.vis);
  }
  // a phone that dims its screen drops everybody out
  sleepless(on) {
    if (!on) { this.awake_?.release?.().catch(() => {}); this.awake_ = null; return; }
    if (!document.hidden) navigator.wakeLock?.request('screen').then((l) => { if (this.live) this.awake_ = l; else l.release(); }).catch(() => {});
  }
  stopWorker() { this.worker?.terminate(); this.worker = null; }
  hookWorld() {
    const g = this.g, P = g.player, A = P.anim, me = this; this.undo = [];
    const wrap = (o, k, fn) => { const own = Object.hasOwn(o, k), was = o[k]; if (typeof was !== 'function') return; o[k] = fn(was.bind(o)); this.undo.push(() => { if (own) o[k] = was; else delete o[k]; }); };
    // what my own robot's animation is fed each frame is what the others need to draw it
    wrap(A, 'update', (go) => (dt, s) => { const land = Math.max(me.pose?.land || 0, s.land || 0); me.pose = plain(s); if (land) me.pose.land = r2(land); return go(dt, s); });
    wrap(g.combat, 'playerShoot', (go) => (pl, dir, ...r) => { const q = go(pl, dir, ...r); me.emit({ k: 'shot', by: me.slot, p: arr(pl.pos), d: [dir.x, dir.y, dir.z].map(r2), b: pl.overcharge > 0 ? 1 : 0 }); return q; });
    wrap(g.combat, 'playerSlam', (go) => (pl, ...r) => { me.emit({ k: 'slam', by: me.slot, p: arr(pl.pos) }); return go(pl, ...r); });
    wrap(g.bombs, 'release', (go) => (h) => { let sp; const b = g.bombs, was = b.spawn; b.spawn = (t, p, v, to, mini) => { if (!mini) sp = { k: 'bomb', by: me.slot, t, p: arr(p), v: arr(v), to: arr(to) }; return was.call(b, t, p, v, to, mini); }; try { go(h); } finally { delete b.spawn; } if (sp) me.emit(sp); });
    wrap(P, 'startFinisher', (go) => (e) => { const r = go(e); if (me.guest && P.fin) me.emit({ k: 'hold', id: e === g.boss ? 'boss' : e.nid, d: r2(P.fin.dur) }); return r; });
    // what a friend's blow earns is theirs to see
    wrap(g, 'addScore', (go) => (n, l, p, c) => { if (me.actor && !me.felled) { if (p) me.emit({ k: 'pts', to: me.actor.slot, n: r2(n), l, p: arr(p), c }); return 0; } return go(n, l, p, c); });
    if (g.fight) for (const f of ['move', 'teach']) wrap(g.fight, f, (go) => (...a) => (me.actor ? false : go(...a)));
    if (this.guest) wrap(g.combat, 'blast', (go) => (...a) => { const c = g.combat, was = Object.hasOwn(c, 'targets') ? c.targets : null; c.targets = () => []; try { return go(...a); } finally { if (was) c.targets = was; else delete c.targets; } }); // the host counts what it does to robots
    if (this.host) {
      for (const f of FX) wrap(g.combat, f, (go) => (...a) => { if (!me.deep) me.emit({ k: 'fx', f, a: a.map((v) => me.pack(v)) }); me.deep = (me.deep || 0) + 1; try { return go(...a); } finally { me.deep--; } });
      wrap(g.audio, 'play', (go) => (n, pos, a) => { if ((me.simming || me.actor) && !me.deep && pos?.isVector3 && (me.onMission || !OWN.has(n))) me.emit({ k: 'snd', n, p: arr(pos), ...(typeof a === 'number' || typeof a === 'string' ? { a } : {}) }); return go(n, pos, a); });
      wrap(g, 'bossIntro', (go) => () => { me.emit({ k: 'boss' }); if (me.near(g.boss.center, 45) && g.state === 'play') go(); else me.bossStarts(true, true); });
      wrap(g, 'onBossPhase', (go) => (ph) => { me.emit({ k: 'phase', n: ph }); me.phase(go, ph); });
      wrap(g, 'onEnemyKilled', (go) => (e) => { if (e.nid != null) { me.emit({ k: 'die', id: e.nid }); } const w = me.felled; me.felled = true; try { return go(e); } finally { me.felled = w; } });
      if (g.boss) this.tough(g.boss, 0.7);
    } else if (g.boss) this.mirror(g.boss, true);
    g.enemies.forEach((e) => this.adopt(e)); this.hookMissions();
    wrap(g.combat, 'healBeam', (go) => (...a) => { me.deep = (me.deep || 0) + 1; try { return go(...a); } finally { me.deep--; } });
  }
  unhook(keep) {
    for (const f of (this.undo || []).reverse()) f(); this.undo = null; this.stopWorker();
    for (const e of [...this.g.enemies, this.g.boss]) if (e) { for (const k of ['update', 'damage', 'control', 'launch', 'parried', 'say', 'net']) delete e[k]; delete e.nid; }
    if (this.vis && !keep) { document.removeEventListener('visibilitychange', this.vis); this.vis = null; }
    for (const w of this.g.arenaWalls || []) if (w.box) w.box.active = true;
  }
  adopt(e) { if (this.guest) this.mirror(e); else this.tough(e, 0.5); }
  // more hands, sturdier robots
  tough(e, per) {
    const go = e.damage, say = e.say; e.damage = (n, dir, kn, info) => go.call(e, info?.kind === 'finisher' ? n : n / (1 + per * this.others.length), dir, kn, info);
    if (say) e.say = (s, c, gap) => { if (this.actor) this.emit({ k: 'pop', to: this.actor.slot, id: e.nid, s, c: c || '#ffb86b' }); else say.call(e, s, c, gap); };
  }
  // run something on behalf of a friend: their points, no pause or shake over here
  as(from, fn) { const g = this.g, hs = g.stopT; this.actor = from; try { return fn(); } finally { this.actor = null; g.stopT = hs; } }
  born(e) { return { k: 'born', id: e.nid, t: e.type, p: arr(e.pos), y: r2(e.yaw), m: r2(e.maxHp), h: r2(e.hp), x: e.big ? 1 : 0 }; }
  birth(d) {
    const g = this.g; if (this.byId(d.id) || g.enemies.length > 160) return; let e;
    const own = { saksagan: 'market', bocek: 'garden' }[d.t];
    try { e = own ? this.mission(own)?.puppet({ p: v3(d.p).toArray(), x: d.x }) : new g._Enemy(g, String(d.t), v3(d.p), { yaw: +d.y || 0 }); } catch { return; }
    if (!e) return; e.nid = String(d.id); e.maxHp = +d.m || e.maxHp; e.hp = +d.h || e.hp; g.enemies.push(e); this.adopt(e);
    if (!own) g.glow.burst(e.chestPos(), new THREE.Color(0.5, 1.6, 0.3), 24, 3, 0.7, 0.2);
  }
  byId(id) { if (id === 'boss') return this.g.boss; const E = this.g.enemies; if (this._ix?.src !== E || this._ix.n !== E.length) { this._ix = new Map(E.map((e) => [e.nid, e])); this._ix.src = E; this._ix.n = E.length; } return this._ix.get(id); }
  flowerId(f) { return f.spawnIdx ?? (f.nid ||= 'x' + this.extraN++); }
  flowerById(id) { return this.g.flowers.find((f) => this.flowerId(f) === id); }
  pack(v) { return v?.isVector3 ? { v: arr(v) } : v?.isColor ? { c: [v.r, v.g, v.b].map(r2) } : v === this.g.boss && v ? { e: 'boss' } : v?.nid != null ? { e: v.nid } : v?.T ? { o: { T: { dmg: v.T.dmg } } } : typeof v === 'object' ? { o: plain(v) } : { o: v }; }
  unpack(a) { return a?.v ? v3(a.v) : a?.c ? new THREE.Color(...a.c) : a && 'e' in a ? this.byId(a.e) || { T: { dmg: 12 } } : a?.o; }

  // ---------------------------------------------------------------- robots on a guest: shown, not simulated
  mirror(e, boss) {
    const me = this, id = boss ? 'boss' : e.nid; e.net = new Timeline(this.link.hz);
    e.update = (dt) => me.show(e, dt, boss);
    e.damage = (n, dir, knock = 3, info = {}) => {
      if (e.dead || (boss && !e.active)) return;
      // the same rule as on the host, so a blocked punch feels blocked at once
      const turns = e.T?.duel && !['strike', 'hurt', 'patrol'].includes(e.state) && (LIGHT.has(info.kind) || info.orb);
      if (!boss && !e.frozen && !OPEN.has(e.state) && e.frontal?.(dir) && ((e.guarding?.() && !info.breaker) || turns)) { me.sendHit(id, n, dir, knock, info); e.flash = 0.3; e.turnT = me.g.time + 0.28; me.g.audio.play('block', e.pos); e.say?.('BLOK'); me.g.fight?.teach(e.type, e); return 'blocked'; }
      e.flash = boss ? 0.8 : 1; me.sendHit(id, n, dir, knock, info); e.hitAt = me.now;
    };
    e.control = () => {}; e.launch = (dir, v = 13, x) => me.emit({ k: 'launch', id, d: arr(dir), v: r2(v), x: x ? 1 : 0 }); e.parried = (f = !e.atk?.next) => me.emit({ k: 'parry', id, f: f ? 1 : 0 });
  }
  shout(t) { if (this.host && this.live) this.emit({ k: 'shout', t }); }
  // carried weapons: what flies out of a friend's hand
  disc(d, to) { if (this.live) this.emit({ k: 'disc', by: this.slot, d: arr(d), to: to === this.g.boss && to ? 'boss' : to?.nid ?? -1 }); }
  bolt(P, d) { if (this.live) this.emit({ k: 'shot', by: this.slot, p: arr(P.pos), d: [d.x, d.y, d.z].map(r2), b: 1 }); }
  sendHit(id, n, dir, knock, info) { this.emit({ k: 'hit', id, n: r2(n), d: dir ? arr(dir) : 0, kn: r2(knock), i: plain(info) }); }
  hitFrom(from, e) {
    const r = this.byId(e.id); if (!r || r.dead) return; r.aggro = from; r.aggroT = this.now + 3;
    const i = e.i || {}; this.as(from, () => r.damage(clampN(e.n, 0, i.kind === 'finisher' ? 9999 : 400), e.d ? v3(e.d) : null, clampN(e.kn, 0, 60), i));
    if (!r.dead && r.T && (i.kind === 'gale' || (i.kind === 'slam' && r.T.mass < 2.5))) r.vel.y = i.kind === 'gale' ? 5 : 4;
  }
  // something every side draws by itself: not sent
  own(fn) { this.deep = (this.deep || 0) + 1; try { fn(); } finally { this.deep--; } }
  // robot row = [id, x, y, z, yaw, vx, vz, state, t, hp, attackP, flags, poise, attack, aim, mending, elite trait]
  row(e) { return [e.nid, r2(e.pos.x), r2(e.pos.y), r2(e.pos.z), r2(e.yaw), r2(e.vel.x), r2(e.vel.z), e.state, r2(e.t || 0), Math.round(e.hp), r2(e.attackP || 0), (e.frozen ? 1 : 0) | (e.ctlT > 0 ? 2 : 0) | (e.guardBroken > 0 ? 4 : 0) | (e.sees ? 8 : 0) | (e.turnT > this.g.time ? 32 : 0) | (e.haste ? 64 : 0) | (e.plate ? 128 : 0), Math.round(e.poise ?? 0), e.atk ? e.atkId : 0, r2(e.aim || 0), e.mending?.nid ?? -1, TRAIT_IDS.indexOf(e.elite) + 1]; }
  show(e, dt, boss) {
    e.flash = Math.max(0, e.flash - dt * (boss ? 7 : 4));
    if (e.dead) { this.showDead(e, dt, boss); return; }
    const q = e.net.sample(this.now); if (!q) { if (e.present) e.present(dt); return; }
    const [a, b, k, ahead] = q, jump = Math.hypot(a[1] - b[1], a[3] - b[3]) > 5, K = jump ? 1 : k;
    if (this.g.player.fin?.e !== e) e.pos.set(mix(a[1], b[1], K) + b[5] * ahead, mix(a[2], b[2], K), mix(a[3], b[3], K) + b[6] * ahead); e.yaw = mixAngle(a[4], b[4], K); e.vel.set(b[5], 0, b[6]);
    const same = a[7] === b[7] && b[8] >= a[8]; if (e.state !== b[7]) { e.state = String(b[7]); e.didHit = false; e.brokenFor = 0; this.turned(e, boss); } e.t = same ? mix(a[8], b[8], k) + ahead : b[8] + ahead;
    const hp = b[9]; if (hp < e.hp - 0.5) { if (!(this.now - e.hitAt < 0.5)) { e.flash = Math.max(e.flash, 0.7); if (this.near(e.pos, 25)) this.g.audio.play('hit', e.pos); } }
    if (e.maxHp && e.fillBar && hp < e.maxHp) e.showBar(); e.hp = hp; e.attackP = same && b[10] >= a[10] ? mix(a[10], b[10], k) : b[10]; e.ctlT = b[11] & 2 ? 0.2 : 0; if (e.guardBroken !== undefined) e.guardBroken = b[11] & 4 ? 1 : 0; e.sees = !!(b[11] & 8); if (e.poise !== undefined) e.poise = b[12];
    const ice = !!(b[11] & 1); if (ice && !e.frozen) { e.frozen = true; this.g.bombs.iceOn?.(e); } e.frozen = ice;
    if (boss) { e.open = !!(b[11] & 16); e.atkP = e.attackP; e.push?.(); this.beam(e, b[14]); e.present(dt, e.attackP, b[13] || 'slam'); return; }
    if (b[16] && !e.elite) { const h = e.hp; promote(e, TRAIT_IDS[b[16] - 1]); e.hp = h; } if (e.elite) { e.haste = b[11] & 64 ? 1.45 : 0; const plate = !!(b[11] & 128); if (e.plate && !plate && this.near(e.pos, 25)) this.g.audio.play('shieldBreak', e.pos); e.plate = plate; if (e.elite === 'zirhli') e.halo.visible = plate; }
    e.atk = (b[13] && (b[13] === 'discharge' ? DISCHARGE : e.T.attacks?.[b[13]])) || null; e.atkId = b[13]; e.aim = b[14] || 0; if (b[11] & 32) e.turnT = Math.max(e.turnT || 0, this.g.time + 0.1);
    e.mending = b[15] !== -1 && b[15] !== undefined ? this.byId(b[15]) || null : null;
    if (e.mending && (e.beamT = (e.beamT || 0) - dt) <= 0) { e.beamT = 0.09; this.g.combat.healBeam?.(e, e.mending); this.g.fight?.teach('onarici', e); }
    e.present?.(dt);
  }
  // a robot changed what it is doing: the moments worth seeing
  turned(e, boss) {
    const g = this.g; if (!this.near(e.pos, 30)) return;
    if ((e.state === 'broken' && !boss) || (boss && e.state === 'stunned')) { g.sparks.burst(e.chestPos(), new THREE.Vector3(0, 1, 0), new THREE.Color(2.2, 1.7, 0.6), 24, 7); if (!boss && this.near(e.pos, 7)) g.fight?.teach('finish', e); }
  }
  beam(e, a) {
    const on = typeof a === 'number' && e.state === 'laser'; if (!e.beam) return; e.beam.visible = on; if (!on) return;
    const eye = new THREE.Vector3(); e.rig.parts.eyeGroups[0].getWorldPosition(eye); e.beam.position.set(eye.x, 0.75, eye.z); e.beam.rotation.y = a; e.beam.scale.set(1 + Math.sin(this.g.time * 50) * 0.2, 1, 1);
  }
  showDead(e, dt, boss) { if (boss) { delete e.update; e.update(dt); this.mirrorBossDead = true; return; } e.deadT += dt; if (e.explode && e.deadT > (e.T.bomb ? 0 : 0.8) && e.alive) e.explode(); else e.present?.(dt); }

  // ---------------------------------------------------------------- who a robot goes for (host)
  foe(e) {
    const P = this.g.player; if (!this.host || !this.live || !this.players.size) return P;
    if (e.foeT > this.now && e._foe && !e._foe.dead && (e._foe === P || this.players.get(e._foe.id) === e._foe)) return e._foe;
    e.foeT = this.now + 0.4 + Math.random() * 0.3; let best = P, bd = 1e9;
    for (const q of this.bodies) { let d = Math.hypot(q.pos.x - e.pos.x, q.pos.z - e.pos.z) + Math.abs(q.pos.y - e.pos.y) * 2; if (q.dead) d += 500; if (q === e._foe) d -= 2; if (q === e.aggro && e.aggroT > this.now) d -= 5; if (d < bd) { bd = d; best = q; } }
    return (e._foe = best);
  }
  hurt(p, n, from, info, src) { this.emit({ k: 'hurt', to: p.slot, n: r2(n), p: from ? arr(from) : 0, i: info ? plain(info) : 0, s: src ? (src === this.g.boss ? 'boss' : src.nid) : undefined }); }

  // ---------------------------------------------------------------- missions: the host runs them, guests watch and ask
  mission(key) { return this.g.world?.missions?.find((m) => m.y.key === key); }
  hot() {
    const g = this.g, out = []; for (const M of g.world?.missions || []) if (!M.done && g.world.awake(M.y, 75)) { const a = M.fast(), h = M._hudT > this.now ? M._hud : 0; if (a || h) out.push([M.y.key, a || 0, h]); }
    return out.length ? out : undefined;
  }
  tell(M, w, t, d, who) { if (this.host && this.live && !this.hush) this.emit({ k: 'tell', m: M.y.key, w, t, d, who }); }
  told(e) { const M = this.mission(e.m), t = rich(e.t); if (M?.here) { if (e.w === 'say') this.g.world.say(t, rich(e.who), clampN(e.d, 1, 8)); else this.g.ui.toast(t, clampN(e.d, 1, 8)); } }
  hookMissions() {
    const W = this.g.world, H = W?.hud, me = this; if (!H) return; const set = H.set;
    H.set = function (M, o) { if (me.host) { M._hud = { ...o, bar: o.bar === undefined ? undefined : r2(o.bar), mark: undefined }; M._hudT = me.now + 0.3; } if (M.here) set.call(H, M, o); }; this.undo.push(() => { delete H.set; });
  }
  guestHud() {
    const g = this.g, H = g.world?.hud; if (!H) return;
    for (const M of g.world.missions) if (M._hud && M._hudT > this.now && !M.done && M.here && !M.tune) { const h = M._hud; H.set(M, { label: g.player.hidden && M.in ? 'Saklanıyorsun' : String(h.label || ''), color: /^#[0-9a-f]{3,8}$/i.test(h.color) ? h.color : undefined, pips: Array.isArray(h.pips) ? h.pips.slice(0, 9).map((v) => clampN(v, 0, 3)) : undefined, bar: h.bar }); }
  }

  // ---------------------------------------------------------------- the world: one picture, applied as often as it comes
  picture() {
    const g = this.g, W = g.world, b = g.boss;
    return { d: [...this.deadIds()], f: g.flowers.filter((f) => !f.alive).map((f) => this.flowerId(f)), y: W.yards.map((y) => (y.locked ? 1 : 0) | (y.cleared ? 2 : 0) | (y.taken ? 4 : 0)), s: g.secrets.map((s) => (s.broken ? 1 : 0)), k: g.barrels.used, b: b ? (b.active ? 1 : 0) | (b.dead ? 2 : 0) : 0, m: Object.fromEntries(W.missions.map((m) => [m.y.key, m.netSnap()])), a: g.enemies.filter((e) => typeof e.nid === 'string' && e.alive).map((e) => e.nid), v: W.events.desc() };
  }
  deadIds() { const g = this.g; for (const e of g.enemies) if (e.dead && e.nid != null) this.kills.add(e.nid); for (const i of g.deadSpawns) this.kills.add(i); return this.kills; }
  world(w) {
    const g = this.g, W = g.world; if (!W) return;
    if (Array.isArray(w.k)) g.barrels.gone(w.k);
    for (const id of w.d || []) { this.kills.add(id); const e = this.byId(id); if (e && !e.dead) { e.dead = true; e.alive = false; e.dispose(); if (typeof id === 'number') g.deadSpawns.add(id); } }
    g.enemies = g.enemies.filter((e) => e.alive);
    (w.y || []).forEach((v, i) => {
      const y = W.yards[i]; if (!y) return;
      if (v & 2 && !y.cleared) { y.locked = y.locked || !!(g.arena === y); W.unlock(y, true); } else if (v & 1 && !y.locked && !y.cleared) W.lock(y); else if (!(v & 1) && y.locked && !(v & 2)) W.unlock(y, false);
    });
    for (const id of w.f || []) { const f = this.flowerById(id); if (f?.alive) this.pick(f); }
    (w.s || []).forEach((v, i) => { if (v && g.secrets[i] && !g.secrets[i].broken) g.secrets[i].breakBarricade(!this.near(g.secrets[i].bar || g.player.pos, 40)); });
    for (const M of W.missions) { const s = w.m?.[M.y.key]; if (s) { const key = JSON.stringify(s); if (M._netKey !== key) { M._netKey = key; M.netRestore(s); } } }
    W.events.built(w.v);
    // robots that left without falling (a thief, bugs after a lost round)
    if (w.a) { const A = new Set(w.a); g.enemies = g.enemies.filter((e) => { if (typeof e.nid !== 'string' || e.dead || A.has(e.nid)) return true; e.alive = false; e.dispose(); return false; }); }
    if (w.b & 2 && g.boss && !g.boss.dead) { const b = g.boss; b.hp = 0; b.dead = true; b.deadT = 0; b.active = true; if (b.beam) b.beam.visible = false; g.onBossDefeated(b); }
  }
  // a flower belongs to the whole team: everyone gets its gift
  pick(f) { this.picking = true; try { this.g.collectFlower(f); } finally { this.picking = false; } }
  picked(f) { if (this.live && !this.picking) this.emit({ k: 'fl', id: this.flowerId(f) }); }
  // whoever is not at the square keeps playing: no cutscene pulls them out of what they are doing
  phase(go, n) { const g = this.g, far = !this.near(g.boss.center, 40) || g.state !== 'play'; if (far) g.playCutscene = () => {}; try { go(n); } finally { if (far) delete g.playCutscene; } }
  bossStarts(late, tell = !late) {
    const g = this.g, b = g.boss; if (!b || b.active || b.dead) return;
    if (!late && this.near(b.center, 45) && g.state === 'play') { g.bossIntro(); return; }
    b.activate(); g.arena = { locked: true, cleared: false, enemies: [] }; g.arenaWalls = g.world.bossWalls(); this.walls(); if (tell) g.ui.toast('KOLOS uyandı! Arkadaşın <b>Merkez Meydanı</b>’nda', 4);
  }
  // a barrier holds in whoever is fighting; a friend who is still outside may walk in and help
  walls() {
    const g = this.g, a = g.arena, W = g.world; if (!a || !g.arenaWalls?.length || !W) return;
    const p = g.player.pos, inside = a.key ? W.inside(a, p, 0.2) : Math.max(Math.abs(p.x), Math.abs(p.z)) < 28.2; for (const w of g.arenaWalls) w.box.active = inside;
  }

  // ---------------------------------------------------------------- what the others do, shown here
  allyShot(e) {
    const g = this.g, p = v3(e.p), d = v3(e.d).normalize(), start = p.setY(p.y + 0.75).addScaledVector(d, 0.35); if (!this.near(start, 60)) return;
    const o = g.combat.makeOrb(start, d.clone().multiplyScalar(24), 'ally', 0, new THREE.Color(SLOTS[clampN(e.by ?? 1, 0, 3)].css).multiplyScalar(1.2), e.b ? 1.4 : 1); let l = 50;
    for (const t of g.combat.targets()) { const c = t.chestPos().sub(start), s = c.dot(d); if (s > 0 && s < l && c.addScaledVector(d, -s).length() < (t.radius || 0.5) + 0.5) l = s; }
    o.life = Math.min(2.2, l / 24); g.audio.play('shoot', start);
  }
  ring(c) {
    if (!this.near(c, 50)) return; const g = this.g, col = new THREE.Color(0.25, 0.7, 1.8);
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })); mesh.rotation.x = -Math.PI / 2; mesh.position.copy(c).setY(c.y + 0.08); g.scene.add(mesh);
    g.combat.waves.push({ mesh, t: 0, radius: 3.2, dmg: 0, pos: c.clone(), hit: true, friendly: true }); g.glow.burst(c.clone().setY(c.y + 0.2), col, 20, 4, 0.5, 0.15, -2); g.audio.play('slam', c);
  }

  // ---------------------------------------------------------------- down, helped up, or back at the beacon
  get anyoneUp() { return this.others.some((p) => !p.dead && !p.away); }
  down() { const g = this.g; g.deadTimer = this.anyoneUp ? BLEED : 3; this.downT = 0; this.lobby.down(true); }
  downTick(dt) {
    const g = this.g; this.downT += dt;
    if (this.host && !this.wiping && !this.bodies.some((p) => !p.dead)) { this.wiping = true; g.after(1.6, () => { this.wiping = false; if (this.live && !this.bodies.some((p) => !p.dead)) { this.emit({ k: 'wipe' }); this.wipe(); } }); }
    this.lobby.downText(Math.ceil(Math.max(0, g.deadTimer)), this.anyoneUp);
    if (this.downT > 1.2 && g.input.anyRawPressed(['interact', 'confirm'])) this.giveUp();
  }
  giveUp() { if (this.g.state === 'dead') this.g.deadTimer = 0; }
  // my own way back; the fight goes on for the others
  respawn() {
    if (!this.live || this.full) return false; const g = this.g, p = g.player;
    p.reset(); p.setPosition(g.cp.pos, g.cp.yaw); g.camera.snap(p.pos, g.cp.yaw + Math.PI); for (const M of g.world.missions) { if (M.in) M.unhide(); M.stop?.(); } this.stand(); g.ui.toast('Kontrol noktasındasın. Arkadaşların haritada', 3); return true;
  }
  wipe() { this.full = true; try { this.g.respawn(); } finally { this.full = false; } this.stand(); }
  stand() { const g = this.g; g.ui.show('dead', false); this.lobby.down(false); g.state = 'play'; g.player.invuln = 2; }
  revived(name) { const g = this.g, p = g.player; if (!p.dead) return; const at = p.pos.clone(), cp = g.cp; p.reset(); p.setPosition(at, p.yaw); g.cp = cp; p.hp = Math.round(p.maxHp * 0.45); this.stand(); g.audio.play('checkpoint'); g.ui.toast(`<b>${name || 'Arkadaşın'}</b> seni kaldırdı!`, 2.6); g.glow.burst(at.setY(at.y + 0.8), new THREE.Color(0.5, 1.4, 2), 40, 3, 0.9, 0.12, -1); }
  // standing next to a fallen friend: hold on for a moment
  helping(dt) {
    const g = this.g, P = g.player; let who = null, d = HELP_R; if (!P.dead && g.state === 'play') for (const q of this.others) if (q.dead) { const l = q.pos.distanceTo(P.pos); if (l < d) { d = l; who = q; } }
    if (!who) { this.help = null; return false; }
    if (this.help?.who !== who) this.help = { who, t: 0, on: false };
    const H = this.help; if (g.input.pressed('interact')) H.on = true; if (H.on) { H.t += dt; if (Math.random() < 0.4) g.sparks.burst(who.chestPos(), new THREE.Vector3(0, 1, 0), new THREE.Color(0.5, 1.2, 2), 2, 3); }
    const nm = document.createElement('span'); nm.textContent = who.name;
    g.ui.prompt(H.on ? `${nm.innerHTML} kaldırılıyor · %${Math.min(99, Math.round((H.t / HELP_T) * 100))}` : `<kbd>E</kbd> ${nm.innerHTML} yerde: kaldır`); g.ui.touchReady(true);
    if (H.t >= HELP_T) { this.emit({ k: 'rev', to: who.slot, by: this.slot }); this.help = null; g.addScore(200, 'Yardım!', who.chestPos(), '#9ad8ff'); }
    return true;
  }

  // ---------------------------------------------------------------- per frame
  mine() {
    const g = this.g, P = g.player, W = g.weapons, st = g.state, away = st === 'paused' || st === 'note' || (document.hidden && !this.worker);
    return [r2(P.pos.x), r2(P.pos.y), r2(P.pos.z), r2(P.visYaw ?? P.yaw), r2(P.vel.x), r2(P.vel.y), r2(P.vel.z), Math.round(P.hp), P.maxHp, (P.dead ? F.dead : 0) | (P.shield > 0 ? F.shield : 0) | (P.overcharge > 0 ? F.volt : 0) | (P.wind > 0 ? F.wind : 0) | (away ? F.away : 0) | (P.hidden ? F.hide : 0) | (P.sprinting ? F.run : 0) | ((ARMS.indexOf(W.air.length ? null : W.id) + 1) << 9), this.pose || {}];
  }
  // false: this player's game stands still (menu, note) but the shared city must not
  get busy() { return this.live && (this.g.state === 'paused' || this.g.state === 'note'); }
  update(dt) {
    if (!this.link) return; const g = this.g, now = this.now; if ((this.keepT = (this.keepT ?? 60) - dt) < 0) this.remember();
    if (this.guest && !this.live && !this.joining && !((this.hiT = (this.hiT || 0) - dt) > 0)) { this.hiT = 3; if (this.link.peers.size) this.hello(this.hostId || undefined); }
    if (!this.live) return;
    for (const p of this.players.values()) p.update?.(dt, now);
    this.catchUp(); if (!this.live) return; g.noSlow = this.players.size > 0; this.walls(); this.lobby.hud(dt);
    if (this.host) {
      for (const e of g.enemies) if (e.nid == null && !e.dead) { e.nid = 'd' + this.dynN++; this._ix = null; this.adopt(e); this.emit(this.born(e)); }
      for (const [id, p] of this.players) if (p.seen && now - p.seen > 12) this.left(id);
    } else {
      this.guestHud(); const q = now - this.lastHost; if (!this.lost) { this.lobby.quiet(q > 2.5 ? 'Oda sahibi bekleniyor…' : ''); if (q > 10) this.lose(); }
      if (this.lost) { if (now - this.lost > LOST) { this.alone('Oda sahibiyle bağlantı koptu.'); return; } if (now > this.again) this.relink(); this.out.length = 0; return; }
    }
    this.clock += dt; if ((this.acc += dt) < 1 / this.link.hz) return; this.acc = Math.min(this.acc - 1 / this.link.hz, 1 / this.link.hz);
    const t = Math.round(now * 1000) / 1000, ev = this.out.splice(0);
    if (this.guest) { this.link.send({ k: 'p', t, p: this.mine(), ev: ev.length ? ev : undefined }, this.hostId); if (this.pose) this.pose.land = 0; return; }
    if (!this.players.size) return;
    const e = g.enemies.filter((q) => !q.dead && q.nid != null && (!g.world || g.world.awake(q.pos))).map((q) => this.row(q)), b = g.boss;
    const m = { k: 's', t, c: r2(g.time), h: this.hot(), v: g.world?.events.desc() ? [g.world.events.n, ...g.world.events.cur.fast()] : undefined, p: [[0, this.mine()], ...this.others.filter((q) => q.raw).map((q) => [q.slot, q.raw])], e, ev: ev.length ? ev : undefined };
    if (b?.active && !b.dead) m.b = ['boss', r2(b.pos.x), r2(b.pos.y), r2(b.pos.z), r2(b.yaw), r2(b.vel.x), r2(b.vel.z), b.state, r2(b.t), Math.round(b.hp), r2(b.atkP || 0), b.open ? 16 : 0, Math.round(b.poise || 0), b.atkType || 'slam', b.beam?.visible ? r2(b.beam.rotation.y) : null];
    this.wT = (this.wT || 0) + 1; if (this.wT % 4 === 0) { const w = this.picture(), k = JSON.stringify(w); if (k !== this.wKey || !(this.wNext > now)) { this.wKey = k; this.wNext = now + 2.5; m.w = w; } }
    this.link.send(m); if (this.pose) this.pose.land = 0;
  }
}
