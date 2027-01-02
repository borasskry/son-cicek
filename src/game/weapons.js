// Weapons torn off fallen robots: a few powerful uses, then they break. VUR swings (or throws) whatever PAS-7 carries.
import * as THREE from 'three';
import { loose } from '../world/propkit.js';

const swing = (o) => ({ side: 1, heavy: true, stop: 0.09, knock: 8, ...o });
export const WEAPONS = {
  cekic: { from: 'hantal', name: 'Hantal çekici', icon: '🔨', uses: 4, tip: 'yere indir', atk: () => swing({ type: 'chop', kind: 'heavy', dur: 0.62, hitAt: 0.42, dmg: 42, range: 2.7, knock: 12, stop: 0.13, round: true, breaker: true, ring: true }) },
  kilic: { from: 'bickin', name: 'Bıçkın kılıcı', icon: '⚔', uses: 12, tip: 'uzun menzil', atk: (n) => swing({ type: n % 3 === 2 ? 'stab' : 'hook', kind: 'blade', side: 1, dur: 0.27, hitAt: 0.36, dmg: 21, range: 2.2, knock: 4, stop: 0.05 }) },
  kalkan: { from: 'siper', name: 'Siper kalkanı', icon: '🛡', uses: 5, tip: 'fırlat, seker', atk: () => swing({ type: 'throw', dur: 0.4, hitAt: 0.35, dmg: 0, range: 0, fire: 'toss' }) },
  top: { from: 'gozcu', name: 'Gözcü topu', icon: '☄', uses: 7, tip: 'dengeyi bozar', atk: () => swing({ type: 'shoot', side: -1, dur: 0.36, hitAt: 0.2, dmg: 0, range: 0, fire: 'bolt' }) },
};
const BY = Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [w.from, k]));

const steel = () => new THREE.MeshStandardMaterial({ color: '#8d99a6', metalness: 0.9, roughness: 0.35 });
const glow = (c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(...c) });
// modelled in tools/blender/props.py; [paint, glow]. Without the file the simple shapes below stand in
const LOOK = { cekic: ['#b5502a', [2.2, 0.9, 0.3]], kilic: ['#8a2a3c', [2.4, 0.4, 0.6]], kalkan: ['#47708f', [2.0, 1.4, 0.4]], top: ['#5f7d4a', [0.9, 2.2, 0.5]] }, KIT = {};
function build(id) {
  const g = new THREE.Group(), L = LOOK[id], K = (KIT[id] ||= loose('w_' + id, L[0])); if (K && !K.lit) K.lit = glow(L[1]);
  if (K) { for (const [geo, mat] of [[K.geo, K.mat], [K.glow, K.lit], [K.eye, K.lit]]) if (geo) { const m = new THREE.Mesh(geo, mat); m.castShadow = geo === K.geo; m.userData.shared = true; g.add(m); } return g; }
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = true; g.add(m); return m; }, S = steel(), D = new THREE.MeshStandardMaterial({ color: '#2b3036', metalness: 0.7, roughness: 0.5 });
  if (id === 'cekic') { add(new THREE.CylinderGeometry(0.028, 0.034, 0.95, 10), D, 0, -0.3); add(new THREE.BoxGeometry(0.44, 0.24, 0.24), S, 0, -0.8); for (const x of [-0.23, 0.23]) add(new THREE.CylinderGeometry(0.135, 0.135, 0.05, 16), D, x, -0.8, 0, 0, Math.PI / 2); add(new THREE.BoxGeometry(0.3, 0.035, 0.25), glow([2.2, 0.9, 0.3]), 0, -0.8, 0.005); }
  else if (id === 'kilic') { add(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), D, 0, 0.02); add(new THREE.BoxGeometry(0.16, 0.025, 0.05), D, 0, -0.07); add(new THREE.BoxGeometry(0.055, 0.82, 0.012), S, 0, -0.5); add(new THREE.BoxGeometry(0.01, 0.8, 0.018), glow([2.4, 0.4, 0.6]), 0.025, -0.5); }
  else if (id === 'kalkan') { add(new THREE.CylinderGeometry(0.33, 0.36, 0.05, 6), S, 0, 0, 0, Math.PI / 2); add(new THREE.TorusGeometry(0.34, 0.022, 6, 6), D, 0, 0, 0.01); add(new THREE.CylinderGeometry(0.08, 0.1, 0.06, 12), glow([2.0, 1.4, 0.4]), 0, 0, 0.03, Math.PI / 2); }
  else { add(new THREE.CylinderGeometry(0.1, 0.13, 0.5, 14), S, 0, -0.15, 0.02); add(new THREE.TorusGeometry(0.1, 0.022, 8, 18), D, 0, -0.4, 0.02, Math.PI / 2); add(new THREE.SphereGeometry(0.075, 12, 8), glow([0.9, 2.2, 0.5]), 0, -0.4, 0.02); }
  return g;
}
// puts weapon `id` into the hand of any PAS-7 (also a friend's)
export function arm(rig, id) {
  const mesh = build(id), A = rig.parts, hand = (id === 'top' ? A.armR : A.armL)?.hand || A.chest; // the arm that leads the swing (top: the shooting arm)
  hand.add(mesh); mesh.scale.setScalar(({ kalkan: 1, top: 0.8 })[id] || 1.3);
  if (rig.kit) grip(mesh, rig, hand, id); else if (id === 'kalkan') mesh.position.set(0, 0, 0.12); else if (id !== 'top') mesh.rotation.x = -0.9;
  rig.armed = { id, mesh }; mesh.userData.rig = rig; return mesh; // (the animator holds it up)
}
const lower = (mesh) => { const r = mesh.userData.rig; if (r?.armed?.mesh === mesh) r.armed = null; };
export const disarm = (mesh) => { lower(mesh); mesh.removeFromParent(); free(mesh); };
// modelled rigs: the hand bone has its own axes, so aim the weapon in the bind pose (arms straight out to the sides)
function grip(mesh, rig, hand, id) {
  let sk = null; rig.model.traverse((o) => { if (o.isSkinnedMesh && o.skeleton.bones.includes(hand)) sk = o.skeleton; });
  const q = new THREE.Quaternion().setFromEuler(id === 'top' ? new THREE.Euler(0, 0, -Math.PI / 2) : new THREE.Euler(-Math.PI / 2, 0, 0));
  if (sk) mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().extractRotation(sk.boneInverses[sk.bones.indexOf(hand)])).multiply(q); else mesh.quaternion.copy(q);
}
const free = (o) => o.traverse((m) => { if (m.isMesh && !m.userData.shared) { m.geometry.dispose(); m.material.dispose(); } });

export class Weapons {
  constructor(g) {
    this.g = g; this.id = null; this.n = 0; this.mesh = null; this.ground = []; this.air = []; this.seen = []; this.k = 0;
    this.btn = document.querySelector('#touch [data-action=attack]'); this.icon = this.btn?.firstChild;
    this.badge = document.createElement('u'); this.badge.className = 'ammo'; this.btn?.appendChild(this.badge);
    this.hud = document.createElement('div'); this.hud.className = 'weapon-hud'; document.querySelector('.parts')?.after(this.hud);
  }
  ui() { const W = WEAPONS[this.id]; if (this.icon) this.icon.nodeValue = W ? W.icon : '✊'; this.badge.textContent = W ? this.n : ''; this.btn?.classList.toggle('armed', !!W); this.hud.innerHTML = W ? `${W.icon} ${W.name} <b>${this.n}</b>` : ''; }
  clear() { this.drop(); for (const q of [...this.ground, ...this.air, ...this.seen]) { this.g.scene.remove(q.m); free(q.m); } this.ground = []; this.air = []; this.seen = []; }
  drop() { if (this.mesh) { lower(this.mesh); this.mesh.removeFromParent(); free(this.mesh); this.mesh = null; } this.id = null; this.n = 0; this.ui(); }
  take(id) {
    const P = this.g.player, W = WEAPONS[id]; this.drop(); this.id = id; this.n = W.uses; this.mesh = arm(P.rig, id);
    this.ui(); this.g.audio.play('guardUp'); this.g.audio.play('checkpoint'); this.g.ui.toast(`${W.name}: ${W.tip}`, 2.4);
  }
  spend() { if (--this.n <= 0) { const P = this.g.player, c = P.pos.clone().setY(P.pos.y + 0.9); this.g.sparks.burst(c, new THREE.Vector3(0, 1, 0), new THREE.Color(1.6, 1.5, 1.4), 24, 6); this.g.audio.play('shieldBreak'); this.drop(); } else this.ui(); }
  // what VUR does right now; null = bare fists. The shield can't be thrown again until it is back.
  attack() { return this.id && !this.air.length ? { ...WEAPONS[this.id].atk(this.k++), weapon: this.id } : null; }
  // the moment the swing lands
  // a friend's shield in flight: looks only, their own game does the damage
  ghost(who, dir, to) {
    const m = build('kalkan'), p = who.pos.clone().setY(who.pos.y + 0.8); m.position.copy(p); m.rotation.x = Math.PI / 2; this.g.scene.add(m);
    this.seen.push({ m, t: 0, to: to && !to.dead ? to : null, dir, hit: new Set(), back: false, who }); this.g.audio.play('whooshBig', p);
  }
  hit(P, a) {
    const g = this.g;
    if (a.fire === 'toss') {
      const t = g.combat.meleeTarget(P, P.wish || P.forward(), 13), m = build('kalkan'), p = P.pos.clone().setY(P.pos.y + 0.8); m.position.copy(p); m.rotation.x = Math.PI / 2; g.scene.add(m); if (this.mesh) this.mesh.visible = false;
      const q = { m, t: 0, to: t, dir: t ? t.chestPos().sub(p).normalize() : P.forward(), hit: new Set(), back: false, who: P }; this.air.push(q); g.net.disc(q.dir, t); g.audio.play('whooshBig'); g.fight.move('throw'); return;
    }
    if (a.fire === 'bolt') {
      const d = g.combat.aimDirection(P, g.camera), p = P.pos.clone().setY(P.pos.y + 0.8).addScaledVector(d, 0.5); P.yaw = Math.atan2(d.x, d.z);
      const q = g.combat.makeOrb(p, d.clone().multiplyScalar(24), 'player', 32, new THREE.Color(0.7, 2, 0.4), 1.7); q.back = true; g.audio.play('enemyShoot'); g.audio.play('shoot'); g.camera.addShake(0.25); g.net.bolt(P, d); this.spend(); return;
    }
    g.combat.playerMelee(P, a);
    if (a.ring) { g.combat.ringFx(P.pos, a.range + 0.4, new THREE.Color(2, 1.1, 0.4)); g.audio.play('slam'); g.camera.addShake(0.4); }
    this.spend();
  }
  // a beaten robot leaves what it fought with
  fallen(e) {
    const id = BY[e.type]; if (!id || !(e.finished || e.elite || Math.random() < 0.3) || this.ground.length > 3) return;
    this.place(id, e.pos);
  }
  place(id, at) {
    const m = build(id), y = this.g.level.col.groundAt(at.x, at.z, at.y + 0.5, 0.2); if (!isFinite(y)) { free(m); return; }
    m.position.set(at.x, y + 0.9, at.z); this.g.scene.add(m); this.ground.push({ id, m, t: 0, y: y + 0.75 });
  }
  update(dt) {
    const g = this.g, P = g.player;
    this.ground = this.ground.filter((q) => {
      q.t += dt; q.m.rotation.y += dt * 2.2; q.m.position.y = q.y + Math.sin(q.t * 3) * 0.08; q.m.visible = q.t < 18 || Math.sin(q.t * 18) > 0;
      if (Math.random() < dt * 9) g.glow.spawn(q.m.position.x + (Math.random() - 0.5) * 0.5, q.y - 0.5, q.m.position.z + (Math.random() - 0.5) * 0.5, 0, 0.9, 0, new THREE.Color(1.5, 1.1, 0.4), 0.8, 0.12, 1, 0);
      const take = q.t > 0.5 && !P.dead && !P.atk && (!this.id || this.id === q.id) && !this.air.length && Math.hypot(P.pos.x - q.m.position.x, P.pos.z - q.m.position.z) < 1.1 && Math.abs(P.pos.y - q.y) < 1.5;
      if (take || q.t > 22) { g.scene.remove(q.m); free(q.m); if (take) this.take(q.id); return false; }
      return true;
    });
    const fly = (q) => {
      q.t += dt; const P = q.who, real = P === g.player, p = q.m.position; q.m.rotation.z += dt * 22;
      const aim = q.back ? P.pos.clone().setY(P.pos.y + 0.8) : q.to && !q.to.dead ? q.to.chestPos() : null; if (aim) q.dir.lerp(aim.sub(p).normalize(), Math.min(1, dt * (q.back ? 20 : 12))).normalize();
      p.addScaledVector(q.dir, 19 * dt); g.glow.spawn(p.x, p.y, p.z, 0, 0, 0, new THREE.Color(1.4, 1.1, 0.5), 0.25, 0.22, 0);
      if (!q.back) {
        for (const e of g.combat.targets()) {
          if (q.hit.has(e) || e.chestPos().distanceTo(p) > (e.radius || 0.5) + 0.55) continue;
          q.hit.add(e); if (real) e.damage(24, q.dir.clone().setY(0).normalize(), 7, { kind: 'disc', breaker: true }); g.sparks.burst(p, q.dir.clone().negate(), new THREE.Color(2.2, 1.6, 0.6), 18, 8); g.audio.play('block', p); g.audio.play('hitHeavy', p); if (real) { g.hitStop(0.05); g.addCombo(1); }
          q.to = null; let bd = 8; if (q.hit.size < 4) for (const o of g.combat.targets()) { const l = o.pos.distanceTo(e.pos); if (!q.hit.has(o) && l < bd) { bd = l; q.to = o; } }
          if (q.to) q.dir.copy(q.to.chestPos().sub(p).normalize()); else q.back = true; break;
        }
        if (!q.back && (q.t > 1.6 || (!q.to && (q.t > 0.5 || g.level.col.raycast(p, q.dir, 0.6, 'solid') < 0.5)))) q.back = true;
      }
      if ((q.back && p.distanceTo(P.pos.clone().setY(P.pos.y + 0.8)) < 0.7) || q.t > 5) { g.scene.remove(q.m); free(q.m); if (!real) return false; if (this.mesh) this.mesh.visible = true; if (this.id === 'kalkan') this.spend(); g.audio.play('guardUp'); return false; }
      return true;
    };
    this.air = this.air.filter(fly); this.seen = this.seen.filter(fly);
  }
}
