// Unified input: keyboard + mouse (pointer lock), gamepad, touch.
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyJ: 'attack', KeyK: 'shoot', KeyF: 'shoot', KeyE: 'interact',
  Escape: 'pause', KeyP: 'pause', KeyM: 'pause', Enter: 'confirm', KeyQ: 'recenter', KeyG: 'bomb', KeyR: 'bombNext', KeyC: 'guard', KeyL: 'guard',
};
const ACTIONS = ['up', 'down', 'left', 'right', 'jump', 'dash', 'attack', 'shoot', 'interact', 'pause', 'confirm', 'recenter', 'bomb', 'bombNext', 'guard'];

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = {}; this.prev = {}; this.pressedNow = {};
    for (const a of ACTIONS) { this.held[a] = false; this.prev[a] = false; }
    this.keys = {}; this.mouseBtn = {}; this.padBtn = {}; this.touchBtn = {};
    this.tap = {}; // touch presses not yet seen by update(): a tap shorter than one frame still counts
    this.sprint = false; this.touchSprint = false;
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };
    this.mouseDelta = { x: 0, y: 0 };
    this.sensitivity = 1; this.invertY = false;
    this.locked = false; this.wantLock = false;
    this.lastDevice = 'kbm';
    this.touchMove = { x: 0, y: 0 }; this.touchLook = { x: 0, y: 0 };
    this.enabled = true; this.haptics = true;
    this.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

    addEventListener('keydown', (e) => {
      const a = KEYMAP[e.code];
      if (a) { this.keys[a] = true; if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); }
      this.lastDevice = 'kbm';
    });
    addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (a) this.keys[a] = false; });
    addEventListener('blur', () => { this.keys = {}; this.mouseBtn = {}; this.resetTouch?.(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.resetTouch?.(); }); // a call or app switch swallows touchend
    canvas.addEventListener('mousedown', (e) => {
      if (this.wantLock && !this.locked && !this.isTouch) this._lock();
      if (e.button === 0) this.mouseBtn.attack = true;
      if (e.button === 2) this.mouseBtn.shoot = true;
      if (e.button === 1) { this.mouseBtn.guard = true; e.preventDefault(); }
      this.lastDevice = 'kbm';
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseBtn.attack = false;
      if (e.button === 2) this.mouseBtn.shoot = false;
      if (e.button === 1) this.mouseBtn.guard = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (this.locked) { this.mouseDelta.x += e.movementX; this.mouseDelta.y += e.movementY; }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      // an unlock the game asked for itself (cutscene, menu) is not the player pressing Esc: the event
      // arrives a frame later, when a quickly skipped cutscene may already be back in play
      if (!this.locked && this._selfUnlock) { this._selfUnlock = false; return; }
      if (!this.locked && this.onUnlock) this.onUnlock();
    });
    this._setupTouch();
  }

  _lock() { try { const r = this.canvas.requestPointerLock?.(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* needs gesture */ } }
  requestLock() { this.wantLock = true; if (!this.isTouch) this._lock(); }
  releaseLock() { this.wantLock = false; if (document.pointerLockElement) { this._selfUnlock = true; document.exitPointerLock(); } }

  _setupTouch() {
    const root = document.getElementById('touch');
    if (!root) return;
    this.touchRoot = root; this.touchMode = 'auto';
    this._applyTouch();
    // auto mode: a hybrid laptop / tablet that did not report a coarse pointer turns the overlay on
    // at its first real touch, and a mouse/keyboard player is never bothered by it
    addEventListener('touchstart', () => { if (!this.isTouch) { this.isTouch = true; this._applyTouch(); } }, { passive: true, capture: true });
    const stick = root.querySelector('.stick'), knob = root.querySelector('.knob');
    const home = () => { stick.style.left = ''; stick.style.top = ''; };
    let stickId = null, sx = 0, sy = 0;
    const looks = new Map(); // finger id -> last position; a finger that started on a button can steer the camera too
    const R = 56, DEAD = 0.14, RUN = 1.5; // stick radius in px, dead zone, pull beyond the ring that starts a run
    const buzz = (ms) => { if (this.haptics && navigator.vibrate) try { navigator.vibrate(ms); } catch (err) { /* not allowed */ } };
    const buttonAt = (t) => {
      const hit = t.target.closest?.('[data-action]');
      if (hit) return hit;
      // thumbs land a little off: take the closest button whose edge is within 14 px
      let best = null, bd = 14;
      for (const b of root.querySelectorAll('.tb')) {
        const q = b.getBoundingClientRect(); if (!q.width) continue;
        const d = Math.hypot(t.clientX - q.x - q.width / 2, t.clientY - q.y - q.height / 2) - q.width / 2;
        if (d < bd) { bd = d; best = b; }
      }
      return best;
    };
    const setSprint = (on) => { if (on !== this.touchSprint) { this.touchSprint = on; stick.classList.toggle('run', on); if (on) buzz(12); } };
    root.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        const btn = buttonAt(t);
        if (btn) {
          const a = btn.dataset.action;
          this.touchBtn[a] = true; this.tap[a] = true; btn.classList.add('down'); btn._tid = t.identifier; buzz(8);
          if (!btn.matches('.small, .map-tap')) looks.set(t.identifier, { x: t.clientX, y: t.clientY, slack: 12 });
          continue;
        }
        const stickSide = this.touchLeft ? t.clientX > innerWidth * 0.55 : t.clientX < innerWidth * 0.45;
        if (stickSide && stickId === null) {
          stickId = t.identifier; sx = t.clientX; sy = t.clientY;
          stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; stick.classList.add('show'); buzz(6);
        } else looks.set(t.identifier, { x: t.clientX, y: t.clientY, slack: 0 });
      }
      this.lastDevice = 'touch'; e.preventDefault();
    }, { passive: false });
    root.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          let dx = t.clientX - sx, dy = t.clientY - sy; const l = Math.hypot(dx, dy);
          // the base trails a thumb that wandered far, so reversing direction is always a short move
          const far = R * 1.9;
          if (l > far) { sx += dx * (1 - far / l); sy += dy * (1 - far / l); stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; }
          // pull past the ring (forward half) to run; let it back inside the ring to stop
          const up = -dy / (l || 1);
          setSprint(this.touchSprint ? l > R * 1.1 && up > -0.3 : l > R * RUN && up > 0.2);
          const m = Math.min(1, l / R), k = l > 0 ? 1 / l : 0; dx *= k; dy *= k;
          knob.style.transform = `translate(${dx * m * R}px, ${dy * m * R}px)`;
          const v = m < DEAD ? 0 : Math.pow((m - DEAD) / (1 - DEAD), 0.85); // dead zone removed without a jump in speed
          this.touchMove.x = dx * v; this.touchMove.y = -dy * v;
        } else {
          const q = looks.get(t.identifier); if (!q) continue;
          let dx = t.clientX - q.x, dy = t.clientY - q.y;
          if (q.slack > 0) { if (Math.hypot(dx, dy) < q.slack) continue; q.slack = 0; q.x = t.clientX; q.y = t.clientY; continue; }
          // slow drags aim finely, quick flicks turn far
          const gain = 1.7 + Math.min(1.5, Math.hypot(dx, dy) / 14);
          this.touchLook.x += dx * gain; this.touchLook.y += dy * gain * 0.7;
          q.x = t.clientX; q.y = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const dropStick = () => { stickId = null; this.touchMove.x = this.touchMove.y = 0; setSprint(false); knob.style.transform = ''; stick.classList.remove('show'); home(); };
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) dropStick();
        looks.delete(t.identifier);
        root.querySelectorAll('[data-action]').forEach((b) => { if (b._tid === t.identifier) { this.touchBtn[b.dataset.action] = false; b.classList.remove('down'); b._tid = null; } });
      }
    };
    root.addEventListener('touchend', end); root.addEventListener('touchcancel', end);
    // overlay hidden mid-touch (pause/note): forget fingers so the next touch starts clean
    this.resetTouch = () => {
      dropStick(); looks.clear(); this.touchBtn = {}; this.tap = {};
      root.querySelectorAll('.down').forEach((b) => { b.classList.remove('down'); b._tid = null; });
    };
  }
  // recharge rings on the touch buttons, 0 = just used, 1 = ready
  touchCharge(action, k) {
    if (!this.touchOn || !this.touchRoot) return;
    const c = (this._charge ||= {}), v = Math.round(k * 20) / 20;
    if (c[action] === v) return; c[action] = v;
    const b = this.touchRoot.querySelector(`[data-action=${action}]`); if (!b) return;
    b.style.setProperty('--charge', v); b.classList.toggle('wait', v < 1);
  }

  // short haptic pulse on the device the player is using (phone vibration or gamepad rumble)
  rumble(strength = 0.5, ms = 100) {
    if (!this.haptics) return;
    try {
      if (this.lastDevice === 'touch' && navigator.vibrate) navigator.vibrate(Math.round(ms * (0.5 + strength)));
      else if (this.lastDevice === 'pad' && this.gp?.vibrationActuator) this.gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch?.(() => {});
    } catch (e) { /* not supported */ }
  }
  // 'auto' follows the device (coarse pointer or a first touch), 'on'/'off' are the player's choice
  setTouchMode(m) { this.touchMode = m || 'auto'; this._applyTouch(); }
  // left-handed layout: buttons on the left, stick on the right
  setTouchLayout(side) { this.touchLeft = side === 'left'; document.body.classList.toggle('touch-left', this.touchLeft); }
  setTouchSize(k) { document.getElementById('touch')?.style.setProperty('--ts', k || 1); }
  get touchOn() { return this.touchMode === 'on' || (this.touchMode === 'auto' && this.isTouch); }
  _applyTouch() {
    if (!this.touchRoot) return;
    this.touchRoot.classList.toggle('on', this.touchOn);
    document.body.classList.toggle('touch-ui', this.touchOn);
    if (!this.touchOn) { this.touchBtn = {}; this.tap = {}; this.touchMove.x = this.touchMove.y = 0; }
  }

  update(dt = 1 / 60) {
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    this.gp = gp;
    let gx = 0, gy = 0, glx = 0, gly = 0;
    this.padBtn = {};
    if (gp) {
      const dz = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
      gx = dz(gp.axes[0] || 0); gy = -dz(gp.axes[1] || 0);
      glx = dz(gp.axes[2] || 0); gly = dz(gp.axes[3] || 0);
      const b = (i) => gp.buttons[i] && gp.buttons[i].pressed;
      this.padBtn = {
        jump: b(0), attack: b(2), guard: b(5), shoot: b(1) || b(7), bomb: b(4), bombNext: b(8), dash: b(6) || b(10), interact: b(3),
        pause: b(9), confirm: b(0), recenter: b(11),
        up: b(12), down: b(13), left: b(14), right: b(15),
      };
      if (gx || gy || glx || gly || Object.values(this.padBtn).some(Boolean)) this.lastDevice = 'pad';
    }
    for (const a of ACTIONS) {
      this.prev[a] = this.held[a];
      this.held[a] = this.enabled && !!(this.keys[a] || this.mouseBtn[a] || this.padBtn[a] || this.touchBtn[a] || this.tap[a]);
    }
    this.tap = {};
    this.sprint = this.enabled && (this.touchSprint || this.held.dash); // keep the dash button held to run on
    // ui navigation needs keys even when disabled
    this.rawConfirm = !!(this.keys.confirm || this.padBtn.confirm);
    let mx = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0) + gx + this.touchMove.x;
    let my = (this.held.up ? 1 : 0) - (this.held.down ? 1 : 0) + gy + this.touchMove.y;
    const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
    this.move.x = this.enabled ? mx : 0; this.move.y = this.enabled ? my : 0;
    const s = this.sensitivity;
    const inv = this.invertY ? -1 : 1;
    this.look.x = (this.mouseDelta.x * 0.0025 + this.touchLook.x * 0.0025) * s + glx * 2.6 * s * dt;
    this.look.y = ((this.mouseDelta.y * 0.0025 + this.touchLook.y * 0.0025) * s + gly * 1.8 * s * dt) * inv;
    this.mouseDelta.x = this.mouseDelta.y = 0; this.touchLook.x = this.touchLook.y = 0;
    if (!this.enabled) { this.look.x = this.look.y = 0; }
  }
  pressed(a) { return this.held[a] && !this.prev[a]; }
  // pressed regardless of enabled flag (menus / cutscene skip)
  anyRawPressed(list) { return list.some((a) => (this.keys[a] || this.padBtn[a] || this.touchBtn[a]) && !this._rawPrev?.[a]); }
  endFrame() { this._rawPrev = {}; for (const a of ACTIONS) this._rawPrev[a] = !!(this.keys[a] || this.padBtn[a] || this.touchBtn[a]); }
}
