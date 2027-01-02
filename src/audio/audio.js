// Procedural Web Audio: rain ambience, synthesized SFX and a generative synth score.
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ready = false; this.vol = { master: 0.8, music: 0.55, sfx: 0.8 };
    this.listener = { x: 0, y: 0, z: 0, yaw: 0 };
    this.music = { mode: 'none', step: 0, next: 0, intensity: 0, targetIntensity: 0, root: 57, bpm: 84 };
    this.lastPlay = {};
  }
  init() {
    if (this.ready) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.vol.master;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(this.master);
    this.mus = ctx.createGain(); this.mus.gain.value = this.vol.music; this.mus.connect(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = 0.9; this.amb.connect(this.master);
    // reverb
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(3.2, 2.2);
    this.verbOut = ctx.createGain(); this.verbOut.gain.value = 0.55; this.verb.connect(this.verbOut).connect(this.master);
    // delay for arps
    this.delay = ctx.createDelay(1.5); this.delay.delayTime.value = 0.357;
    this.delayFb = ctx.createGain(); this.delayFb.gain.value = 0.38;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2400;
    this.delay.connect(dlp).connect(this.delayFb).connect(this.delay);
    this.delayOut = ctx.createGain(); this.delayOut.gain.value = 0.35; dlp.connect(this.delayOut).connect(this.mus);
    this.noiseBuf = this.makeNoise(2);
    this.musicBus = ctx.createGain(); this.musicBus.connect(this.mus);
    const mv = ctx.createGain(); mv.gain.value = 0.35; this.musicBus.connect(mv).connect(this.verb);
    this.startRain();
    this.ready = true;
    this.timer = setInterval(() => this.schedule(), 25);
    this.setVolumes(this.vol);
  }
  impulse(sec, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
  makeNoise(sec) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  setVolumes(v) {
    Object.assign(this.vol, v);
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.mus.gain.setTargetAtTime(this.vol.music, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.amb.gain.setTargetAtTime(0.9 * this.vol.sfx, t, 0.05);
  }
  // ---------- ambience ----------
  startRain() {
    const ctx = this.ctx;
    const mk = (type, f, q, g) => {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.7 + Math.random() * 0.6;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const gn = ctx.createGain(); gn.gain.value = g;
      src.connect(fl).connect(gn).connect(this.amb); src.start();
      return gn;
    };
    // two decorrelated high layers panned apart = wide stereo rain; mid layer breathes with gusts
    const pan = (gn, v) => { if (!ctx.createStereoPanner) return gn; gn.disconnect(); const p = ctx.createStereoPanner(); p.pan.value = v; gn.connect(p).connect(this.amb); return gn; };
    this.rainHi = mk('bandpass', 3800, 0.4, 0.16); pan(this.rainHi, -0.55);
    this.rainHi2 = mk('bandpass', 4600, 0.45, 0.16); pan(this.rainHi2, 0.55);
    this.rainMid = mk('bandpass', 1200, 0.5, 0.12);
    this.rainLo = mk('lowpass', 260, 0.7, 0.22);
    this.gust = ctx.createGain(); this.gust.gain.value = 1; // multiplies the whole rain bed
    this.amb.disconnect(); this.amb.connect(this.gust).connect(this.master);
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.06; lfoG.gain.value = 0.22;
    lfo.connect(lfoG).connect(this.gust.gain); lfo.start();
    this.patterT = 0;
    this.rainLevel = 1;
    this.dripT = 0;
  }
  setRain(k) { this.rainLevel = k; if (!this.ready) return; const t = this.ctx.currentTime; this.rainHi.gain.setTargetAtTime(0.16 * k, t, 0.5); this.rainHi2.gain.setTargetAtTime(0.16 * k, t, 0.5); this.rainMid.gain.setTargetAtTime(0.12 * k, t, 0.5); this.rainLo.gain.setTargetAtTime(0.22 * Math.max(0.3, k), t, 0.5); }
  // ---------- helpers ----------
  env(g, t, a, peak, d, sus = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + d); }
  osc(type, f0, f1, dur, vol, t, out, { a = 0.005, filter = null, detune = 0 } = {}) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); o.detune.value = detune;
    this.env(g, t, a, vol, dur);
    let n = o; if (filter) { n = n.connect(filter); }
    n.connect(g).connect(out); o.start(t); o.stop(t + a + dur + 0.05);
    return o;
  }
  noise(dur, vol, t, out, type = 'bandpass', f0 = 1000, f1 = f0, q = 1, a = 0.003) {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f0, t); if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); fl.Q.value = q;
    const g = ctx.createGain(); this.env(g, t, a, vol, dur);
    s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * 1.5); s.stop(t + a + dur + 0.05);
  }
  spatial(pos) {
    const ctx = this.ctx, g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pos) {
      const dx = pos.x - this.listener.x, dz = pos.z - this.listener.z, d = Math.hypot(dx, dz);
      g.gain.value = Math.min(1, 6 / Math.max(6, d)) * (d > 40 ? 0 : 1);
      if (p) { const ang = Math.atan2(dx, dz) - this.listener.yaw; p.pan.value = Math.max(-0.8, Math.min(0.8, -Math.sin(ang))); }
    }
    if (p) { g.connect(p).connect(this.sfx); } else g.connect(this.sfx);
    return g;
  }
  play(name, pos = null, arg) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (this.lastPlay[name] && now - this.lastPlay[name] < 0.03) return;
    this.lastPlay[name] = now;
    const t = now + 0.005, out = this.spatial(pos), wet = this.verb;
    const R = Math.random;
    switch (name) {
      case 'step': {
        // alternating feet (slightly different pitch), metal clank on platforms, splash on wet asphalt
        this.foot = !this.foot; const k = this.foot ? 1 : 0.9, metal = arg === 'metal', wetK = metal ? 0.3 : Math.min(1.4, this.rainLevel);
        this.noise(0.05, 0.12, t, out, 'bandpass', (1500 + R() * 800) * k, 900, 1.2);
        this.osc('sine', 130 * k, 55, 0.06, 0.18, t, out);
        this.osc('sine', 2400 + R() * 600, 2200, 0.05, 0.02, t, out);
        if (metal) { this.osc('square', 420 * k + R() * 40, 380, 0.07, 0.035, t, out, { filter: this.bp(1700, 6) }); this.osc('sine', 2900 * k, 2850, 0.16, 0.018, t, wet); }
        if (wetK > 0.1) { this.noise(0.09, 0.07 * wetK, t + 0.012, out, 'bandpass', 2600 + R() * 900, 5200, 1.4, 0.004); this.noise(0.05, 0.03 * wetK, t + 0.05, out, 'highpass', 6000, 6000, 0.7); }
        if (R() < 0.25) this.osc('sine', 700 + R() * 200, 1000, 0.05, 0.008, t + 0.02, out); // servo
        break;
      }
      case 'jump': this.osc('sine', 260, 620, 0.14, 0.15, t, out); this.noise(0.12, 0.05, t, out, 'bandpass', 800, 2500, 2); break;
      case 'land': this.osc('sine', 110, 45, 0.12, 0.3, t, out); this.noise(0.08, 0.12, t, out, 'lowpass', 1800, 400, 0.7); this.noise(0.1, 0.06, t, out, 'highpass', 3500, 3500, 0.7); break;
      case 'dash': this.noise(0.25, 0.2, t, out, 'bandpass', 500, 3000, 2.5, 0.02); this.osc('sawtooth', 140, 380, 0.2, 0.04, t, out, { filter: this.lp(1200) }); break;
      case 'whoosh': this.noise(0.14, 0.12, t, out, 'bandpass', 700, 2200, 3, 0.01); break;
      case 'whooshBig': this.noise(0.22, 0.18, t, out, 'bandpass', 400, 2600, 3, 0.02); this.osc('sawtooth', 90, 300, 0.2, 0.05, t, out, { filter: this.lp(900) }); break;
      case 'hit': {
        // metal-on-metal: pitch varies per hit and climbs a little with the combo (arg)
        const up = Math.pow(2, Math.min(7, arg || 0) / 24) * (0.94 + R() * 0.12);
        this.noise(0.08, 0.3, t, out, 'lowpass', 3000, 500, 0.8); this.osc('square', 190 * up, 60, 0.1, 0.18, t, out, { filter: this.lp(1500) });
        this.osc('sine', (1300 + R() * 200) * up, 1250 * up, 0.22, 0.05, t, out); this.osc('sine', 1870 * up, 1800 * up, 0.18, 0.035, t, wet);
        this.noise(0.03, 0.12, t, out, 'highpass', 5000, 5000, 0.8, 0.001); // spark crack
        break;
      }
      case 'hitHeavy':
        this.noise(0.15, 0.4, t, out, 'lowpass', 4000, 300, 0.8); this.osc('sine', 140, 40, 0.25, 0.45, t, out);
        this.osc('sawtooth', 800, 1600, 0.12, 0.06, t, out, { filter: this.bp(2000, 4) }); this.osc('sine', 980, 960, 0.4, 0.05, t, wet);
        break;
      case 'zap': for (let i = 0; i < 5; i++) this.osc('square', 300 + R() * 1500, 80 + R() * 600, 0.06, 0.06, t + i * 0.035, out, { filter: this.bp(2500, 2) }); this.noise(0.3, 0.12, t, out, 'highpass', 2500, 6000, 1); break;
      case 'crackle': for (let i = 0; i < 6; i++) { const d = R() * 0.22; this.noise(0.012 + R() * 0.02, 0.07 + R() * 0.06, t + d, out, 'highpass', 3000 + R() * 3000, 5000, 0.8, 0.001); } this.osc('square', 120, 60, 0.09, 0.025, t, out, { filter: this.lp(700) }); break;
      case 'shoot': this.osc('sine', 1100, 180, 0.18, 0.2, t, out); this.osc('square', 520, 90, 0.12, 0.05, t, out, { filter: this.lp(1800) }); this.noise(0.06, 0.08, t, out, 'highpass', 3000, 3000, 1); break;
      case 'enemyShoot': this.osc('square', 340, 120, 0.3, 0.12, t, out, { filter: this.lp(900) }); this.osc('sine', 90, 50, 0.3, 0.2, t, out); break;
      case 'alert': this.osc('square', 880, 880, 0.07, 0.06, t, out, { filter: this.lp(2200) }); this.osc('square', 620, 620, 0.1, 0.06, t + 0.09, out, { filter: this.lp(2200) }); break;
      case 'slam': this.osc('sine', 70, 28, 0.6, 0.7, t, out); this.noise(0.5, 0.35, t, out, 'lowpass', 900, 80, 0.8); this.noise(0.2, 0.1, t, wet, 'bandpass', 2000, 600, 1); break;
      case 'lunge': this.osc('sawtooth', 500, 1400, 0.18, 0.07, t, out, { filter: this.bp(1500, 3) }); this.noise(0.15, 0.1, t, out, 'bandpass', 1500, 3000, 3); break;
      case 'explode':
        this.noise(0.9, 0.5, t, out, 'lowpass', 2500, 60, 0.7); this.osc('sine', 90, 25, 0.7, 0.6, t, out);
        for (let i = 0; i < 6; i++) this.noise(0.03, 0.15, t + 0.08 + R() * 0.4, out, 'highpass', 3000, 3000, 1);
        this.noise(0.8, 0.12, t, wet, 'lowpass', 1200, 200, 0.7);
        break;
      case 'bombThrow': this.noise(0.2, 0.14, t, out, 'bandpass', 600, 2400, 3, 0.02); this.osc('sine', 420, 760, 0.16, 0.07, t, out); break;
      case 'bombMini': this.noise(0.25, 0.22, t, out, 'lowpass', 3200, 200, 0.8); this.osc('sine', 190 + R() * 60, 50, 0.2, 0.25, t, out); this.osc('sine', NOTE(88 + (R() * 8 | 0)), NOTE(88), 0.3, 0.04, t, wet); break;
      case 'bomb':
        this.noise(0.6, 0.38, t, out, 'lowpass', 2200, 70, 0.7); this.osc('sine', 110, 30, 0.5, 0.5, t, out);
        if (arg === 'ates') this.noise(1.6, 0.16, t + 0.1, out, 'bandpass', 500, 240, 0.8, 0.1);
        else if (arg === 'buz') for (let i = 0; i < 7; i++) this.osc('sine', 2200 + R() * 2600, 2000 + R() * 1800, 0.3, 0.035, t + i * 0.03, wet);
        else if (arg === 'volt') for (let i = 0; i < 6; i++) this.osc('square', 400 + R() * 1600, 90 + R() * 500, 0.07, 0.06, t + i * 0.03, out, { filter: this.bp(2600, 2) });
        else if (arg === 'kalkan') this.osc('sawtooth', 320, 45, 1.4, 0.12, t, out, { filter: this.lp(700), a: 0.1 });
        else if (arg === 'ruzgar') this.noise(1.2, 0.26, t, out, 'bandpass', 300, 1900, 2.2, 0.15);
        else if (arg === 'sifa') [0, 4, 7, 12].forEach((s, i) => this.osc('sine', NOTE(76 + s), NOTE(76 + s), 0.5, 0.06, t + i * 0.05, wet));
        else [0, 7, 12].forEach((s, i) => this.osc('triangle', NOTE(84 + s), NOTE(84 + s), 0.35, 0.05, t + i * 0.04, wet));
        break;
      case 'iceBreak': for (let i = 0; i < 6; i++) this.osc('sine', 2600 + R() * 2800, 1800 + R() * 1200, 0.14, 0.04, t + R() * 0.1, out); this.noise(0.18, 0.14, t, out, 'highpass', 3500, 5000, 1); break;
      case 'hurt': this.osc('square', 240, 90, 0.25, 0.14, t, out, { filter: this.lp(1600) }); this.noise(0.12, 0.2, t, out, 'bandpass', 1200, 400, 1.5); this.osc('sine', 2600, 1800, 0.1, 0.04, t, out); break;
      case 'shieldHit': this.osc('sine', 1500, 1500, 0.5, 0.12, t, out); this.osc('sine', 2250, 2250, 0.4, 0.06, t, wet); break;
      case 'synergy': [0, 7, 12, 16, 19].forEach((st, i) => { this.osc('triangle', NOTE(67 + st), NOTE(67 + st), 0.5, 0.06, t + i * 0.05, wet); }); this.osc('sawtooth', NOTE(43), NOTE(55), 0.6, 0.05, t, out, { filter: this.lp(1200) }); break;
      case 'chain': this.osc('sine', NOTE(84 + (arg || 0)), NOTE(84 + (arg || 0)), 0.25, 0.06, t, this.sfx); this.osc('sine', NOTE(91 + (arg || 0)), NOTE(91 + (arg || 0)), 0.3, 0.04, t + 0.06, wet); break;
      case 'roots': this.noise(0.35, 0.3, t, out, 'lowpass', 1400, 200, 0.9); this.osc('sawtooth', 160, 50, 0.3, 0.08, t, out, { filter: this.lp(800) }); this.noise(0.15, 0.08, t, out, 'bandpass', 2500, 800, 2); break;
      case 'block': this.osc('square', 900, 700, 0.08, 0.07, t, out, { filter: this.bp(1800, 4) }); this.osc('sine', 2400, 2300, 0.18, 0.05, t, wet); this.noise(0.05, 0.12, t, out, 'highpass', 4000, 4000, 1); break;
      case 'shieldBreak': this.noise(0.4, 0.3, t, out, 'bandpass', 3000, 600, 1.5); this.osc('square', 600, 90, 0.4, 0.1, t, out, { filter: this.lp(2000) }); this.osc('sine', 1900, 1200, 0.5, 0.05, t, wet); break;
      case 'deflect': this.osc('triangle', 1800, 2600, 0.25, 0.15, t, out); this.osc('sine', 3600, 3600, 0.3, 0.05, t, wet); break;
      // fight language: gold glint rings high and clean, red growls low
      case 'cueGold': this.osc('sine', 2100, 2600, 0.16, 0.11, t, out); this.osc('sine', 3150, 3900, 0.2, 0.05, t, wet); break;
      case 'cueRed': this.osc('sawtooth', 150, 95, 0.3, 0.16, t, out, { filter: this.lp(900) }); this.osc('square', 310, 210, 0.22, 0.05, t, out, { filter: this.bp(700, 3) }); break;
      case 'guardUp': this.osc('square', 520, 760, 0.05, 0.04, t, out, { filter: this.bp(1500, 3) }); this.noise(0.05, 0.05, t, out, 'highpass', 3000, 3000, 1); break;
      case 'parry': this.noise(0.05, 0.35, t, out, 'highpass', 4500, 4500, 0.8, 0.001); [1780, 2670, 4020].forEach((f, i) => this.osc('sine', f, f * 0.99, 0.55 - i * 0.12, 0.12 - i * 0.03, t, i ? wet : out)); this.osc('sine', 180, 60, 0.14, 0.3, t, out); break;
      case 'closeCall': this.noise(0.5, 0.14, t, out, 'bandpass', 3000, 300, 2, 0.01); this.osc('sine', 900, 220, 0.5, 0.09, t, wet); break;
      case 'charged': this.osc('sine', 660, 1320, 0.14, 0.1, t, out); this.osc('triangle', 1320, 2640, 0.16, 0.04, t + 0.04, wet); break;
      case 'stagger': this.noise(0.25, 0.22, t, out, 'bandpass', 1800, 300, 1.2); this.osc('sawtooth', 420, 55, 0.5, 0.12, t, out, { filter: this.lp(1300) }); this.osc('sine', 1560, 1500, 0.5, 0.06, t, wet); break;
      case 'finishUp': this.noise(0.35, 0.16, t, out, 'bandpass', 300, 2400, 2, 0.15); this.osc('sawtooth', 70, 240, 0.35, 0.07, t, out, { filter: this.lp(900) }); break;
      case 'finisher': this.noise(0.35, 0.5, t, out, 'lowpass', 5000, 150, 0.8); this.osc('sine', 110, 28, 0.6, 0.7, t, out); this.osc('sine', 740, 720, 0.7, 0.07, t, wet); this.noise(0.05, 0.3, t, out, 'highpass', 4000, 4000, 1, 0.001); break;
      case 'bullrush': this.osc('sawtooth', 60, 130, 1, 0.16, t, out, { filter: this.lp(600) }); this.noise(0.9, 0.14, t, out, 'lowpass', 700, 300, 1, 0.1); break;
      case 'part': this.osc('triangle', 1760 + R() * 300, 2400, 0.07, 0.05, t, this.sfx); break;
      case 'mend': this.osc('sine', 700, 1050, 0.3, 0.05, t, out); this.osc('sine', 1400, 2100, 0.3, 0.02, t + 0.05, wet); break;
      case 'empty': this.osc('square', 200, 180, 0.04, 0.05, t, out, { filter: this.lp(900) }); break;
      case 'pickup': {
        const scale = [0, 3, 5, 7, 10, 12, 15, 17, 19];
        const n = arg === 'yildiz' || arg === 'gizli' ? 7 : arg === 'kok' ? 9 : 4, base = arg === 'sifa' ? 72 : arg === 'volt' ? 74 : arg === 'kalkan' ? 69 : arg === 'ruzgar' ? 79 : arg === 'gizli' ? 81 : 76;
        for (let i = 0; i < n; i++) {
          const f = NOTE(base + scale[i % scale.length]);
          this.osc('sine', f, f, 0.6, 0.1, t + i * 0.06, this.sfx); this.osc('triangle', f * 2, f * 2, 0.4, 0.03, t + i * 0.06, wet);
        }
        // bloom breath: soft filtered air swell + low sub under the chime
        this.noise(0.7, 0.05, t, wet, 'bandpass', 600, 3200, 1.2, 0.18); this.osc('sine', NOTE(base - 24), NOTE(base - 24), 0.8, 0.06, t, this.sfx, { a: 0.04 });
        if (arg === 'volt' || arg === 'kalkan' || arg === 'sifa' || arg === 'ruzgar') this.osc('sawtooth', NOTE(base - 12), NOTE(base), 0.6, 0.05, t, out, { filter: this.lp(1400) });
        break;
      }
      case 'combo': this.osc('triangle', NOTE(84 + (arg || 0)), NOTE(84 + (arg || 0)), 0.15, 0.05, t, this.sfx); break;
      case 'checkpoint': [0, 4, 7, 12].forEach((s, i) => this.osc('sine', NOTE(72 + s), NOTE(72 + s), 0.9, 0.08, t + i * 0.1, wet)); break;
      case 'ui': this.osc('sine', 1200, 1000, 0.05, 0.06, t, this.sfx); break;
      case 'uiOk': this.osc('sine', 880, 1320, 0.12, 0.08, t, this.sfx); break;
      case 'holo': for (let i = 0; i < 4; i++) this.osc('sine', 600 + i * 220, 800 + i * 220, 0.25, 0.04, t + i * 0.05, wet); this.noise(0.3, 0.05, t, out, 'bandpass', 3000, 1000, 4); break;
      case 'gate': this.osc('sawtooth', 60, 120, 1.2, 0.15, t, out, { filter: this.lp(600) }); this.noise(1.2, 0.12, t, wet, 'lowpass', 800, 200, 1); break;
      case 'bossRoar':
        this.osc('sawtooth', 70, 40, 1.4, 0.3, t, out, { filter: this.lp(500) }); this.osc('square', 110, 55, 1.2, 0.1, t, out, { filter: this.lp(800) });
        this.noise(1.4, 0.25, t, out, 'bandpass', 300, 120, 2); this.noise(1.2, 0.1, t, wet, 'lowpass', 1000, 100, 1);
        break;
      case 'laser': this.osc('sawtooth', 220, 200, 1.0, 0.08, t, out, { filter: this.bp(900, 3) }); this.osc('sine', 1800, 1700, 1.0, 0.03, t, out); break;
      case 'thunder': this.noise(2.5, 0.5, t, this.amb, 'lowpass', 400, 60, 0.7, 0.05); this.noise(0.4, 0.3, t, this.amb, 'lowpass', 2000, 300, 0.7); break;
      // missions: the hunter, the power station, valves and clocks
      case 'stomp': this.osc('sine', 82, 34, 0.24, 0.55, t, out); this.noise(0.09, 0.16, t, out, 'lowpass', 1100, 160, 0.9); this.osc('square', 190, 120, 0.05, 0.03, t + 0.05, out, { filter: this.bp(700, 4) }); break;
      case 'screech': this.osc('sawtooth', 340, 1180, 0.32, 0.12, t, out, { filter: this.bp(1500, 5) }); this.osc('sawtooth', 1240, 260, 0.75, 0.12, t + 0.28, out, { filter: this.bp(1900, 4) }); this.osc('square', 77, 49, 0.95, 0.14, t, out, { filter: this.lp(420) }); this.noise(0.9, 0.09, t + 0.1, wet, 'bandpass', 2600, 700, 2); break;
      case 'avciHear': this.osc('square', 240, 300, 0.1, 0.07, t, out, { filter: this.bp(900, 5) }); this.osc('square', 300, 210, 0.16, 0.07, t + 0.14, out, { filter: this.bp(900, 5) }); break;
      case 'heart': for (const d of [0, 0.15]) this.osc('sine', 62, 38, 0.15, (d ? 0.28 : 0.42) * (0.35 + 0.65 * (arg || 0)), t + d, this.sfx); break;
      case 'siren': for (let i = 0; i < 2; i++) this.osc('triangle', 520, 780, 0.28, 0.11, t + i * 0.32, out); break;
      case 'powerDown': this.osc('sawtooth', 320, 24, 1.5, 0.16, t, this.sfx, { filter: this.lp(900) }); this.osc('sine', 120, 20, 1.7, 0.4, t, this.sfx); this.noise(0.15, 0.2, t, out, 'highpass', 2500, 5000, 0.8); break;
      case 'powerUp': { const k = 1 + (arg || 1) * 0.16; this.osc('sawtooth', 30, 170 * k, 1.1, 0.12, t, this.sfx, { filter: this.lp(1100) }); this.osc('sine', 40, 110 * k, 1.1, 0.3, t, this.sfx); this.noise(0.5, 0.08, t, wet, 'bandpass', 400, 2600, 2, 0.1); break; }
      case 'valve': for (let i = 0; i < 5; i++) this.osc('sawtooth', 430 + R() * 120, 300 + R() * 90, 0.16, 0.045, t + i * 0.2, out, { filter: this.bp(1300, 7) }); this.noise(1.3, 0.14, t + 0.5, out, 'bandpass', 700, 2600, 1, 0.3); break;
      case 'door': this.osc('square', 150, 90, 0.07, 0.1, t, out, { filter: this.lp(800) }); this.noise(0.16, 0.14, t, out, 'bandpass', 900, 350, 2); break;
      case 'tick': this.osc('square', 1150, 1150, 0.035, 0.07, t, this.sfx, { filter: this.bp(1600, 3) }); break;
      case 'grow': for (let i = 0; i < 12; i++) { const f = NOTE(60 + [0, 4, 7, 11, 12, 16, 19, 23][i % 8] + Math.floor(i / 8) * 12); this.osc('sine', f, f, 1.6, 0.06, t + i * 0.12, wet); } break;
    }
  }
  lp(f) { const b = this.ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; return b; }
  bp(f, q) { const b = this.ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; return b; }

  // ---------- music ----------
  setMusic(mode, opts = {}) {
    const m = this.music;
    if (m.mode === mode && m.root === (opts.root ?? m.root)) return;
    m.mode = mode; m.root = opts.root ?? 57; m.bpm = opts.bpm ?? (mode === 'boss' ? 112 : mode === 'menu' ? 72 : 84);
    m.step = 0; if (this.ready) m.next = this.ctx.currentTime + 0.1; m.phase = 1;
    // per-level lead motif: a short pentatonic phrase seeded from the root, so every level has its own tune
    let seed = (m.root * 9301 + (mode === 'boss' ? 77 : 0)) % 233280; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    const penta = [0, 3, 5, 7, 10, 12, 15];
    m.motif = Array.from({ length: 16 }, (_, i) => (i % 2 === 0 || rnd() < 0.35) && rnd() < 0.75 ? penta[Math.floor(rnd() * penta.length)] : null);
    m.prog = opts.prog || (mode === 'boss' ? [[0, 3, 7], [-4, 0, 3], [-2, 2, 5], [-5, -2, 2]] : [[0, 3, 7, 10], [-4, 0, 3, 7], [-9, -5, -2, 3], [-7, -3, 0, 5]]);
  }
  setIntensity(k) { this.music.targetIntensity = k; }
  // boss phases 1–3: faster tempo, driving bass, extra percussion
  setBossPhase(p) { const m = this.music; if (m.mode !== 'boss' || m.phase === p) return; m.phase = p; m.bpm = [112, 112, 122, 132][p] || 112; if (p > 1 && this.ready) this.play('gate'); }
  drive() { // soft-clip curve for the boss bass
    if (this._drive) return this._drive;
    const ws = this.ctx.createWaveShaper(), n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * 3.5); }
    ws.curve = c; const g = this.ctx.createGain(); g.gain.value = 0.6; ws.connect(g).connect(this.musicBus);
    return (this._drive = ws);
  }
  schedule() {
    if (!this.ready) return;
    const ctx = this.ctx, m = this.music;
    // rain drips
    this.dripT -= 0.025;
    // roof/awning patter: occasional heavier drops hitting metal, panned randomly
    this.patterT -= 0.025;
    if (this.patterT < 0 && this.rainLevel > 0.5) {
      this.patterT = 0.3 + Math.random() * 1.2; const t = ctx.currentTime + 0.01, g = this.spatial(null);
      g.gain.value = 0.5; this.osc('sine', 900 + Math.random() * 1400, 500, 0.05, 0.02 * this.rainLevel, t, this.amb); this.noise(0.03, 0.025 * this.rainLevel, t, this.amb, 'bandpass', 3000 + Math.random() * 2000, 2000, 3, 0.001);
    }
    if (this.dripT < 0 && this.rainLevel > 0.2) { this.dripT = 0.05 + Math.random() * 0.25; const t = ctx.currentTime + 0.01; this.osc('sine', 2000 + Math.random() * 3000, 800, 0.03, 0.006 * this.rainLevel, t, this.amb); }
    m.intensity += (m.targetIntensity - m.intensity) * 0.02;
    if (m.mode === 'none') return;
    if (m.next < ctx.currentTime) m.next = ctx.currentTime + 0.05;
    const spb = 60 / m.bpm / 4; // 16th
    while (m.next < ctx.currentTime + 0.15) { this.step(m, m.next, spb); m.next += spb; m.step++; }
  }
  step(m, t, spb) {
    const s = m.step % 64, bar = Math.floor(m.step / 16) % m.prog.length, chord = m.prog[bar], root = m.root;
    const out = this.musicBus;
    // pad at bar start
    if (s % 16 === 0) {
      for (const iv of chord) for (const det of [-8, 7]) {
        const f = NOTE(root + iv); const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        const fl = this.ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(400, t); fl.frequency.linearRampToValueAtTime(900 + m.intensity * 900, t + spb * 8); fl.frequency.linearRampToValueAtTime(400, t + spb * 16);
        const g = this.ctx.createGain(); const dur = spb * 16;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.022, t + spb * 4); g.gain.setValueAtTime(0.022, t + dur - spb * 2); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.3);
        o.connect(fl).connect(g).connect(out); o.start(t); o.stop(t + dur + 0.4);
      }
    }
    // bass
    if (m.mode !== 'menu' && (s % 8 === 0 || (m.mode === 'boss' && s % 4 === 2) || (s % 16 === 10 && m.intensity > 0.3))) {
      const f = NOTE(root - 24 + chord[0]);
      const fl = this.lp(220 + m.intensity * 400);
      this.osc('sawtooth', f, f, spb * 3, 0.07 + m.intensity * 0.05, t, out, { filter: fl, a: 0.01 });
      this.osc('sine', f, f, spb * 3, 0.12, t, out, { a: 0.01 });
    }
    // arp
    const arpOn = m.mode === 'menu' ? s % 4 === 0 : s % 2 === 0;
    if (arpOn) {
      const pat = [0, 1, 2, 3, 2, 1, 3, 2];
      const iv = chord[pat[(s / 2) % pat.length | 0] % chord.length] + (s % 32 > 15 ? 12 : 0);
      const f = NOTE(root + 12 + iv);
      const g = this.ctx.createGain(); g.gain.value = 1;
      this.osc('triangle', f, f, spb * 1.5, m.mode === 'menu' ? 0.03 : 0.022, t, this.delay);
      this.osc('triangle', f, f, spb * 1.5, m.mode === 'menu' ? 0.03 : 0.022, t, out);
    }
    // drums with intensity
    const I = m.mode === 'boss' ? Math.max(0.7, m.intensity) : m.intensity;
    if (I > 0.15) {
      if (s % 8 === 0 || (m.mode === 'boss' && s % 8 === 6)) { this.osc('sine', 150, 40, 0.25, 0.25 * I, t, out); }
      if (s % 8 === 4) this.noise(0.15, 0.08 * I, t, out, 'bandpass', 1800, 1200, 0.8);
      if (s % 2 === 0) this.noise(0.03, (s % 4 === 2 ? 0.03 : 0.015) * I, t, out, 'highpass', 7000, 7000, 0.7);
    }
    // lead motif: calm exploring plays it softly through the delay; boss plays it an octave down, gritty
    if (m.mode !== 'menu' && s % 2 === 0) {
      const n = m.motif?.[(s / 2) % 16 | 0];
      const play = m.mode === 'boss' ? (m.phase >= 2 && s % 4 === 0) : m.intensity < 0.6 && (m.step >> 6) % 2 === 1;
      if (n != null && play) {
        const f = NOTE(root + (m.mode === 'boss' ? 12 : 24) + n);
        if (m.mode === 'boss') this.osc('sawtooth', f, f, spb * 2, 0.025, t, out, { filter: this.lp(1800), a: 0.01 });
        else { this.osc('sine', f, f, spb * 3, 0.028, t, this.delay, { a: 0.02 }); this.osc('triangle', f, f, spb * 3, 0.018, t, out, { a: 0.02 }); }
      }
    }
    if (m.mode === 'boss') {
      // driven 8th bass + offbeat stabs + 16th hats; phase 3 adds a snare roll into each phrase
      if (s % 2 === 0) { const f = NOTE(root - 24 + chord[0] + (s % 8 === 6 ? 12 : 0)); this.osc('sawtooth', f, f, spb * 1.6, 0.05 + m.phase * 0.012, t, this.drive(), { a: 0.005 }); }
      if (m.phase >= 2 && s % 8 === 4) for (const iv of chord) { const f = NOTE(root + iv); this.osc('square', f, f, spb * 0.9, 0.012, t, out, { filter: this.lp(2200) }); }
      if (m.phase >= 2) this.noise(0.02, s % 2 ? 0.012 : 0.02, t, out, 'highpass', 8000, 8000, 0.7, 0.001);
      if (m.phase >= 3 && s % 16 >= 12) this.noise(0.08, 0.03 + (s % 16 - 12) * 0.012, t, out, 'bandpass', 1900, 1300, 0.8);
    }
    // occasional high bell
    if (s % 32 === 30 && Math.random() < 0.5) { const f = NOTE(root + 24 + chord[Math.floor(Math.random() * chord.length)]); this.osc('sine', f, f, 1.5, 0.025, t, this.verb); }
  }
}
