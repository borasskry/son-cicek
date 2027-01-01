// PAS-7: the player robot — movement, combat, health.
import * as THREE from 'three';
import { robotMaterials } from './robotModel.js';
import { createRig } from './glbRig.js';
export const PLAYER_LOOK = { seed: 3, rust: 0.44, base: [0.56, 0.57, 0.58], rustCol: [0.46, 0.21, 0.08], damage: 0.25, eyeBoost: 4.2, haloOpacity: 0.6, haloScale: 3.8 };
import { blobShadowTexture } from '../gfx/textures.js';
import { dampAngle, clamp } from '../core/math.js';

const ATTACKS = [
  { type: 'jab', side: 1, dur: 0.3, hitAt: 0.35, dmg: 12, range: 1.45, knock: 3, stop: 0.045 },
  { type: 'jab', side: -1, dur: 0.3, hitAt: 0.35, dmg: 14, range: 1.45, knock: 3.5, stop: 0.05 },
  { type: 'uppercut', side: 1, dur: 0.52, hitAt: 0.38, dmg: 26, range: 2.3, knock: 7, stop: 0.11, zap: true },
];
// attack out of a dash: a long lunging straight punch
const DASH_STRIKE = { type: 'jab', side: 1, dur: 0.34, hitAt: 0.3, dmg: 20, range: 1.9, knock: 7, stop: 0.08, dashStrike: true };
// attack in the air: dive and hit the ground (breaks Siper guards, hits everything around)
const AIR_SLAM = { type: 'slam', dmg: 28, range: 2.6, knock: 8, stop: 0.12, slam: true };

export class Player {
  constructor(game) {
    this.game = game;
    this.mats = robotMaterials(PLAYER_LOOK);
    // GLB from models.js when configured and loaded, else the procedural PAS-7
    ({ rig: this.rig, anim: this.anim, glb: this.glb } = createRig('pas7', { mats: this.mats, scale: 1, haloScale: PLAYER_LOOK.haloScale }));
    this.root = this.rig.root;
    this.radius = 0.32; this.height = 1.2;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = Math.PI;
    this.maxHp = 100; this.maxEnergy = 100;
    const shadow = (this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 })));
    shadow.rotation.x = -Math.PI / 2; shadow.scale.setScalar(1.0);
    this.eyeLight = new THREE.PointLight('#4fd8ff', 1.6, 3.5, 2);
    this.eyeLight.position.set(0, 1.05, 0.45);
    this.root.add(this.eyeLight);
    // shield bubble
    this.shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(0.85, 24, 16), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uA: { value: 0 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float uTime; uniform float uA; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.5); float hex = step(0.92, fract(vP.y*12.0 + uTime)) * 0.4;
          float a = (f + hex * f) * uA; gl_FragColor = vec4(vec3(0.6,0.45,1.0) * a * 2.0, a); }`,
    }));
    this.shieldMesh.position.y = 0.6; this.root.add(this.shieldMesh); this.shieldMesh.visible = false;
    this.reset();
  }
  addTo(scene) { scene.add(this.root); scene.add(this.shadow); }
  reset() {
    this.hp = this.maxHp; this.energy = this.maxEnergy; this.vel.set(0, 0, 0);
    this.onGround = true; this.coyote = 0; this.jumpBuf = 0; this.airDash = true;
    this.dashT = 0; this.dashCd = 0; this.dashDir = new THREE.Vector3();
    this.atk = null; this.atkT = 0; this.combo = 0; this.comboWindow = 0; this.queued = false;
    this.invuln = 0; this.hurtT = 0; this.shield = 0; this.overcharge = 0; this.wind = 0; this.shootCd = 0;
    this.sinceDash = 9; this.slamming = false; this.slamCd = 0; this.airJumps = 0; this.synT = 0; this.dashHits = null;
    this.dead = false; this.deadT = 0; this.kneel = false; this.safePos = this.pos.clone(); this.safeT = 0;
    this.stepT = 0; this.landT = 0; this.frozen = false;
    this.dashBuf = 0; this.sprinting = false; this.fightT = 0; this.focus = null; this.glideT = 0; this.visYaw = this.yaw;
    this.shootAnim = 0; this.throwAnim = 0; this.flipT = 0; this.landHit = 0; this.slamLandT = 0; this.stepN = 0;
  }
  get fighting() { return this.fightT > 0; }
  setPosition(p, yaw) { this.pos.copy(p); this.safePos.copy(p); if (yaw !== undefined) this.yaw = yaw; this.visYaw = this.yaw; this.syncRoot(); }
  syncRoot() {
    this.root.position.copy(this.pos); this.root.rotation.y = this.visYaw;
    const g = this.game.level.col.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.1, 0.1);
    const gy = isFinite(g) ? g : -100;
    this.shadow.position.set(this.pos.x, gy + 0.02, this.pos.z);
    const hgt = this.pos.y - gy; this.shadow.material.opacity = clamp(0.85 - hgt * 0.25, 0.1, 0.85);
    this.shadow.scale.setScalar(1.0 + hgt * 0.15);
  }
  forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  update(dt, input, cam) {
    const g = this.game, col = g.level.col;
    this.invuln = Math.max(0, this.invuln - dt); this.hurtT = Math.max(0, this.hurtT - dt);
    this.shield = Math.max(0, this.shield - dt); this.overcharge = Math.max(0, this.overcharge - dt); this.wind = Math.max(0, this.wind - dt);
    this.sinceDash += dt; this.slamCd = Math.max(0, this.slamCd - dt);
    this.shootCd = Math.max(0, this.shootCd - dt); this.dashCd = Math.max(0, this.dashCd - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    if (!this.dead) this.energy = Math.min(this.maxEnergy, this.energy + dt * 9);
    if (this.dead) { this.deadT += dt; this.vel.x *= 0.9; this.vel.z *= 0.9; }

    const ctl = !this.dead && !this.frozen;
    // move input relative to camera
    const fwd = new THREE.Vector3(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
    const right = new THREE.Vector3(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
    const wish = new THREE.Vector3().addScaledVector(right, ctl ? input.move.x : 0).addScaledVector(fwd, ctl ? input.move.y : 0);
    const wishLen = Math.min(1, wish.length());
    if (wishLen > 0.01) wish.normalize();

    this.wish = wishLen > 0.2 ? wish : null;
    this.fightT = Math.max(0, this.fightT - dt);
    if (this.focus && (this.focus.dead || !this.fighting)) this.focus = null;

    // attack
    if (ctl && input.pressed('attack')) {
      const above = this.pos.y - col.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.1, this.radius);
      if (!this.onGround && above > 0.9 && !this.slamming && this.slamCd <= 0) this.startSlam();
      else if (this.slamming) { /* already diving */ }
      else if (!this.atk && (this.dashT > 0 || this.sinceDash < 0.18)) this.startAttack(-1);
      else if (!this.atk) this.startAttack(this.comboWindow > 0 ? (this.combo + 1) % 3 : 0);
      else this.queued = true;
    }
    if (ctl && this.atk && input.held.attack && this.atkT > this.atk.dur * 0.6) this.queued = true; // hold to keep swinging
    if (this.atk) {
      this.atkT += dt;
      const p = this.atkT / this.atk.dur;
      if (!this.atk.hit && p >= this.atk.hitAt) { this.atk.hit = true; g.combat.playerMelee(this, this.atk); }
      if (p >= 1) {
        const step = this.atk.step;
        this.atk = null; this.combo = step; this.comboWindow = 0.45;
        if (this.queued) { this.queued = false; this.startAttack((step + 1) % 3); }
      }
    }
    // shoot
    if (ctl && (input.held.shoot) && this.shootCd <= 0) {
      const cost = this.overcharge > 0 ? 0 : 22;
      if (this.energy >= cost) {
        this.energy -= cost; this.shootCd = this.overcharge > 0 ? 0.16 : 0.42;
        const dir = g.combat.aimDirection(this, cam);
        this.yaw = Math.atan2(dir.x, dir.z);
        g.combat.playerShoot(this, dir);
        this.shootAnim = 0.25; this.fightT = Math.max(this.fightT, 1.2);
      } else if (input.pressed('shoot')) g.audio.play('empty');
    }
    this.shootAnim = Math.max(0, (this.shootAnim || 0) - dt);
    if (this.throwAnim > 0) { if (!this.atk && !this.shootAnim) this.yaw = dampAngle(this.yaw, cam.yaw + Math.PI, 16, dt); this.throwAnim = Math.max(0, this.throwAnim - dt); }
    // dash (a press just before it has recharged still counts)
    this.dashBuf = ctl && input.pressed('dash') ? 0.18 : Math.max(0, this.dashBuf - dt);
    if (ctl && this.dashBuf > 0 && this.dashCd <= 0 && !this.slamming && (this.onGround || this.airDash)) {
      this.dashBuf = 0; this.glideT = 0; this.dashT = 0.2; this.dashCd = 0.65; this.invuln = Math.max(this.invuln, 0.25); this.dashHits = new Set();
      if (!this.onGround) this.airDash = false;
      this.dashDir.copy(wishLen > 0.1 ? wish : this.forward());
      this.yaw = Math.atan2(this.dashDir.x, this.dashDir.z);
      g.audio.play('dash'); g.camera.addShake(0.12);
      this.atk = null;
    }
    // horizontal velocity
    // running on: stick pulled past its ring, or the dash button kept held
    this.sprinting = ctl && !!input.sprint && wishLen > 0.6 && !this.atk && this.dashT <= 0 && !this.shootAnim && (this.onGround || this.sprinting);
    const speed = 5.2 * (this.wind > 0 ? 1.35 : 1) * (this.sprinting ? 1.32 : 1);
    if (this.slamming) {
      // diving: no steering, straight down fast
      this.vel.x *= 0.85; this.vel.z *= 0.85; this.vel.y = Math.min(this.vel.y, -18);
    } else if (this.dashT > 0) {
      this.dashT -= dt; if (this.dashT <= 0) this.sinceDash = 0;
      if (this.overcharge > 0 && this.wind > 0) g.combat.lightningStep(this);
      this.vel.x = this.dashDir.x * 17; this.vel.z = this.dashDir.z * 17; this.vel.y = Math.max(this.vel.y, 0);
      if (Math.random() < 0.9) g.glow.spawn(this.pos.x, this.pos.y + 0.6, this.pos.z, 0, 0.2, 0, new THREE.Color(0.4, 0.85, 1.6), 0.35, 0.35, 1);
    } else if (this.glideT > 0 && this.atk) {
      // short step that closes the gap to the robot being punched
      this.glideT -= dt; this.vel.x = this.glide.x; this.vel.z = this.glide.z;
      if (this.glideT <= 0) { this.vel.x *= 0.2; this.vel.z *= 0.2; }
    } else {
      const atkSlow = this.atk ? 0.25 : 1;
      const tx = wish.x * speed * wishLen * atkSlow, tz = wish.z * speed * wishLen * atkSlow;
      const accel = this.onGround ? (wishLen > 0.1 ? 14 : 18) : 6; // stops a little faster than it starts
      this.vel.x += (tx - this.vel.x) * Math.min(1, accel * dt);
      this.vel.z += (tz - this.vel.z) * Math.min(1, accel * dt);
      if (wishLen > 0.1 && !this.atk && !this.shootAnim) this.yaw = dampAngle(this.yaw, Math.atan2(wish.x, wish.z), 14, dt);
      if (this.atk && this.atk.lunge) { this.vel.x += this.atk.lunge.x * dt * 30; this.vel.z += this.atk.lunge.z * dt * 30; }
    }
    // jump
    this.coyote = this.onGround ? 0.12 : this.coyote - dt;
    this.jumpBuf = ctl && input.pressed('jump') ? 0.13 : this.jumpBuf - dt;
    const jumpV = this.wind > 0 ? 9.4 : 7.6;
    if (this.jumpBuf > 0 && this.coyote > 0) {
      this.vel.y = jumpV; this.onGround = false; this.coyote = 0; this.jumpBuf = 0; g.audio.play('jump');
      this.airJumps = this.wind > 0 ? 1 : 0;
    } else if (ctl && this.jumpBuf > 0.12 && !this.onGround && this.airJumps > 0 && !this.slamming) {
      // wind flower: one extra jump in the air
      this.airJumps--; this.vel.y = jumpV * 0.9; this.jumpBuf = 0; this.flipT = 0.45; g.audio.play('jump');
      g.glow.burst(this.pos.clone().setY(this.pos.y + 0.2), new THREE.Color(0.6, 1.6, 1.3), 18, 2.5, 0.4, 0.12, -1);
    }
    if (!(input.held.jump) && this.vel.y > 2.5) this.vel.y -= 30 * dt; // variable jump height
    // gravity
    if (this.dashT <= 0) this.vel.y -= 22 * dt;
    // integrate
    const prevY = this.pos.y, fallV = this.vel.y;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    col.resolve(this.pos, this.radius, this.height);
    this.pos.y += this.vel.y * dt;
    const ground = col.groundAt(this.pos.x, this.pos.z, Math.max(prevY, this.pos.y), this.radius);
    const wasGround = this.onGround;
    if (this.pos.y <= ground && this.vel.y <= 0) {
      this.pos.y = ground; this.vel.y = 0; this.onGround = true; this.airDash = true;
      if (this.slamming) { this.slamming = false; this.slamCd = 0.5; this.slamLandT = 0.38; g.combat.playerSlam(this, AIR_SLAM); g.input.rumble?.(0.7, 90); }
      if (!wasGround) { this.landHit = clamp((-fallV - 2) / 12, 0.15, 1); g.audio.play('land'); g.glow.burst(new THREE.Vector3(this.pos.x, ground + 0.05, this.pos.z), new THREE.Color(0.3, 0.45, 0.7), 8, 1.5, 0.4, 0.08, -2); }
    } else if (wasGround && this.vel.y <= 0 && this.pos.y - ground < 0.3) { this.pos.y = ground; this.vel.y = 0; this.onGround = true; }
    else this.onGround = false;
    // safe pos tracking
    this.safeT -= dt;
    if (this.onGround && this.safeT <= 0) { this.safePos.copy(this.pos); this.safeT = 0.5; }
    if (this.pos.y < col.killY) g.onPlayerFell();
    // footsteps
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && hs > 1 && this.dashT <= 0) {
      this.stepT -= dt * (hs / 5.2);
      // the sound falls on the frame the animated foot lands; GLB clips have no step counter and keep the timer
      const n = this.anim.steps, hit = n !== undefined ? n !== this.stepN : this.stepT <= 0;
      if (hit) {
        this.stepN = n; this.stepT = 0.29; g.audio.play('step', null, ground > 0.2 ? 'metal' : 'wet');
        if (this.sprinting) g.glow.burst(new THREE.Vector3(this.pos.x, ground + 0.04, this.pos.z), new THREE.Color(0.25, 0.4, 0.62), 4, 1.3, 0.3, 0.06, -2);
      }
    }
    this.flipT = Math.max(0, this.flipT - dt); this.slamLandT = Math.max(0, this.slamLandT - dt);
    g.input.touchCharge?.('dash', clamp(1 - this.dashCd / 0.65, 0, 1));
    g.input.touchCharge?.('shoot', this.overcharge > 0 ? 1 : clamp(this.energy / 22, 0, 1));
    // the body turns fast but never snaps
    this.visYaw = this.frozen || this.kneel ? this.yaw : dampAngle(this.visYaw, this.yaw, 24, dt);
    // visuals
    this.syncRoot();
    this.shieldMesh.visible = this.shield > 0;
    this.shieldMesh.material.uniforms.uA.value = Math.min(1, this.shield) * (0.8 + Math.sin(g.time * 20) * 0.05);
    this.shieldMesh.material.uniforms.uTime.value = g.time;
    const eb = this.overcharge > 0 ? 5.5 : 3.2;
    this.mats.eye.color.copy(this.mats.eyeCol).multiplyScalar(this.dead ? 0.3 : eb * (this.hurtT > 0 ? 0.5 : 1));
    this.eyeLight.intensity = this.dead ? 0.1 : (this.overcharge > 0 ? 3 : 1.6);
    if (this.overcharge > 0 && Math.random() < 0.5) {
      const h = this.rig.parts.armL.hand, w = new THREE.Vector3(); h.getWorldPosition(w);
      g.sparks.burst(w, new THREE.Vector3(0, 1, 0), new THREE.Color(0.4, 0.8, 2), 1, 3, 1.5);
    }
    if (this.wind > 0 && Math.random() < 0.35 && this.onGround && hs > 1) g.glow.spawn(this.pos.x, this.pos.y + 0.15, this.pos.z, -this.vel.x * 0.1, 0.4, -this.vel.z * 0.1, new THREE.Color(0.5, 1.5, 1.2), 0.5, 0.12, 1, 0);
    if (!this.dead) g.combat.synergyTick(this, dt);
    // flicker when invulnerable after hit
    this.rig.parts.body.visible = !(this.invuln > 0 && this.hurtT > 0 && Math.floor(g.time * 30) % 2 === 0);
    // back battery = health gauge
    const P = this.rig.parts;
    if (P.battery) {
      const k = Math.max(0.04, this.hp / this.maxHp);
      P.battery.scale.y = k; P.battery.position.y = -0.01 - P.batteryH * (1 - k) / 2;
      const low = k < 0.3 ? 0.5 + 0.5 * Math.sin(g.time * 12) : 1;
      P.batteryMat.color.setRGB(0.3 + (1 - k) * 2.6, 0.85 * k * 3 + 0.2, (k * 3) * low);
    }
    const camLook = new THREE.Vector3(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
    let lookYaw = Math.atan2(camLook.x, camLook.z) - this.visYaw;
    while (lookYaw > Math.PI) lookYaw -= Math.PI * 2; while (lookYaw < -Math.PI) lookYaw += Math.PI * 2;
    lookYaw = clamp(lookYaw, -0.8, 0.8) * (hs < 0.5 ? 0.6 : 0.2);
    if (this.focus && !this.kneel) lookYaw = clamp(Math.atan2(Math.sin(Math.atan2(this.focus.pos.x - this.pos.x, this.focus.pos.z - this.pos.z) - this.visYaw), Math.cos(Math.atan2(this.focus.pos.x - this.pos.x, this.focus.pos.z - this.pos.z) - this.visYaw)), -1, 1);
    let attack = 0, attackType = 'shoot', attackSide = -1;
    if (this.slamming) { attack = 0.2; attackType = 'slam'; }
    else if (this.atk) { attack = Math.max(0.001, this.atkT / this.atk.dur); attackType = this.atk.type; attackSide = this.atk.side; }
    else if (this.throwAnim > 0) { attack = clamp(1 - this.throwAnim / 0.4, 0.001, 1); attackType = 'throw'; }
    else if (this.shootAnim > 0) attack = clamp(1 - this.shootAnim / 0.25, 0.001, 1);
    this.anim.update(dt, {
      speed: this.dashT > 0 ? 6 : hs, onGround: this.onGround, vy: this.vel.y, dash: this.dashT > 0,
      attack, attackType, attackSide, hitAt: this.atk ? this.atk.hitAt : 0, lunging: !!this.atk?.dashStrike,
      land: this.landHit, slamDive: this.slamming, slamLand: this.slamLandT / 0.38, flip: this.flipT > 0 ? 1 - this.flipT / 0.45 : 0,
      guard: this.fighting || this.comboWindow > 0, fidget: !this.frozen && !this.fighting,
      hurt: this.hurtT > 0, dead: this.dead, kneel: this.kneel, lookYaw: this.kneel ? 0.32 : lookYaw, lookPitch: this.kneel ? 0.16 : cam.pitch * -0.3, tilt: this.kneel ? 0.14 : 0,
    });
    this.landHit = 0;
  }
  startSlam() {
    this.slamming = true; this.atk = null; this.queued = false;
    this.vel.y = Math.min(this.vel.y, 2); // a tiny hang before the dive
    this.game.audio.play('whooshBig');
  }
  startAttack(step) {
    const a = step < 0 ? DASH_STRIKE : ATTACKS[step];
    this.atk = { ...a, step, t: 0, hit: false };
    this.atkT = 0; this.queued = false;
    // go for the robot the stick points at; a little out of reach is fine, the punch steps in
    const thumbs = this.game.input?.lastDevice !== 'kbm', tgt = this.game.combat.meleeTarget(this, this.wish || this.forward(), thumbs ? 3.9 : 3.2);
    this.glideT = 0;
    if (tgt) {
      const d = tgt.pos.clone().sub(this.pos).setY(0), gap = d.length() - (tgt.radius || 0.5) - 0.75;
      this.yaw = Math.atan2(d.x, d.z); this.focus = tgt; this.fightT = 1.6;
      if (this.onGround && gap > 0.1 && step >= 0) { this.glideT = this.atk.dur * this.atk.hitAt; this.glide = d.normalize().multiplyScalar(Math.min(gap, 1.9) / this.glideT); }
    } else if (this.wish) this.yaw = Math.atan2(this.wish.x, this.wish.z);
    this.atk.lunge = this.forward().multiplyScalar(step < 0 ? 0.55 : step === 2 ? 0.25 : 0.15);
    if (step < 0) { this.atk.step = 0; this.sinceDash = 9; }
    this.game.audio.play(step === 2 || step < 0 ? 'whooshBig' : 'whoosh');
  }
  damage(n, from) {
    if (this.dead || this.invuln > 0) return false;
    const g = this.game;
    if (this.shield > 0) { g.audio.play('shieldHit'); g.glow.burst(this.pos.clone().setY(this.pos.y + 0.7), new THREE.Color(0.7, 0.5, 1.6), 20, 3, 0.4, 0.1); this.invuln = 0.3; return false; }
    n = Math.max(1, Math.round(n * (g.diff?.dmg ?? 1)));
    this.hp -= n; this.invuln = 0.75; this.hurtT = 0.35;
    if (from) { const d = this.pos.clone().sub(from).setY(0).normalize(); this.vel.x += d.x * 6; this.vel.z += d.z * 6; this.vel.y = Math.max(this.vel.y, 2.5); }
    g.camera.addShake(0.45); g.hitStop(0.07); g.ui.flashDamage(); g.audio.play('hurt'); g.input.rumble?.(Math.min(1, 0.3 + n / 40), 110);
    g.sparks.burst(this.pos.clone().setY(this.pos.y + 0.8), new THREE.Vector3(0, 1, 0), new THREE.Color(1.6, 0.9, 0.4), 18, 6);
    g.onPlayerHit();
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.deadT = 0; this.atk = null; g.onPlayerDied(); }
    return true;
  }
}
