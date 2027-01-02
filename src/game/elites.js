// Seçkin robotlar: any robot can carry one trait that changes the question it asks. Worth more parts, always leaves its weapon.
import * as THREE from 'three';
import { makeCanvas, toTexture } from '../gfx/textures.js';

const C = (r, g, b) => new THREE.Color(r, g, b), UP = new THREE.Vector3(0, 1, 0);
// wave-like attack the electric one answers fists with
export const DISCHARGE = { kind: 'wave', pose: 'stun', wind: 0.62, hit: 0.02, dur: 0.3, dmg: 14, r: 2.7, turn: 2, rec: 0.9, knock: 7, side: 1, arc: 7, reach: 2.7, w: 0 };
export const TRAITS = {
  // below half health it stops being careful: faster feet, shorter pauses
  ofkeli: {
    name: 'Öfkeli', color: C(2.4, 0.35, 0.15), hp: 1.2,
    hit(e) { if (!e.haste && e.hp < e.maxHp * 0.5 && e.hp > 0) { e.haste = 1.45; e.say('ÖFKELENDİ!', '#ff7a5a', 0); e.game.audio.play('alert', e.pos); e.game.combat.ringFx(e.pos, 2.2, C(2.2, 0.5, 0.2)); } },
  },
  // fists charge it up; at the third it lets go
  elektrikli: {
    name: 'Elektrikli', color: C(0.35, 1.3, 2.6), hp: 1,
    hit(e, kind) {
      if (kind !== 'jab' && kind !== 'hook' && kind !== 'blade') { if (kind) e.volts = 0; return; }
      e.volts = (e.volts || 0) + 1; e.game.sparks.burst(e.chestPos(), UP, C(0.5, 1.4, 2.6), 8 + e.volts * 6, 5);
      if (e.volts >= 3 && e.state !== 'broken' && e.state !== 'windup' && e.state !== 'strike' && !e.ctlT) { e.volts = 0; e.begin('discharge', DISCHARGE); e.game.audio.play('zap', e.pos); }
    },
  },
  // an outer plate: half damage, and the first broken balance only breaks the plate
  zirhli: {
    name: 'Zırhlı', color: C(1.5, 1.55, 1.7), hp: 1,
    init(e) { e.plate = true; if (e.halo) e.halo.visible = true; },
    take: (e, n) => (e.plate ? n * 0.5 : n),
    broke(e) {
      if (!e.plate) return false;
      e.plate = false; e.poise = e.poiseMax; e.atk = null; e.hurtFor = 0.6; e.setState('hurt'); e.say('ZIRHI KIRILDI!', '#ffe9a0', 0);
      const g = e.game; g.audio.play('shieldBreak', e.pos); g.sparks.burst(e.chestPos(), UP, C(2, 1.9, 1.7), 46, 10, 1.4); g.camera.addShake(0.35); g.hitStop(0.08); if (e.halo) e.halo.visible = false; return true;
    },
  },
  // what is left of it goes off a moment later: get away, or finish it into the others
  patlayan: {
    name: 'Kararsız', color: C(2.5, 1.1, 0.1), hp: 0.9,
    die(e) {
      const g = e.game, p = e.pos.clone(); g.net.own(() => { g.combat.telegraph(p, 3.1, 1.15, C(1.9, 0.6, 0.1)); g.audio.play('cueRed', p); }); // everyone draws it where the robot fell
      g.after(1.15, () => { if (g.state !== 'menu' && g.scene === e.scene0) g.combat.blast(p, 3.1, 24, e); });
    },
  },
};
export const TRAIT_IDS = Object.keys(TRAITS);

let ringGeo = null; const names = new Map();
function nameTag(id) {
  if (!names.has(id)) {
    const c = makeCanvas(256, 48), x = c.getContext('2d'), t = TRAITS[id]; x.font = '700 30px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 7; x.strokeStyle = 'rgba(0,0,0,.75)'; x.strokeText(t.name.toLocaleUpperCase('tr'), 128, 25); x.fillStyle = '#' + t.color.clone().multiplyScalar(1 / Math.max(t.color.r, t.color.g, t.color.b)).lerp(C(1, 1, 1), 0.35).getHexString(); x.fillText(t.name.toLocaleUpperCase('tr'), 128, 25);
    names.set(id, toTexture(c, { repeat: false }));
  }
  return names.get(id);
}
export function promote(e, id) {
  const t = TRAITS[id]; if (!t || e.elite || e.T.bomb || e.T.fly) return e;
  e.elite = id; e.trait = t; e.maxHp *= t.hp; e.hp = e.maxHp; e.scene0 = e.game.scene; t.init?.(e);
  // a turning broken ring on the ground and its name over the bar
  const g = (ringGeo ||= [0, 1, 2].map((i) => new THREE.RingGeometry(0.86, 1, 14, 1, i * 2.094, 1.5)));
  e.halo = new THREE.Group(); const m = new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (const q of g) e.halo.add(new THREE.Mesh(q.clone(), m)); e.halo.rotation.x = -Math.PI / 2; e.halo.position.y = 0.05; e.halo.scale.setScalar(e.radius * 1.5 + 0.2); e.root.add(e.halo);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTag(id), transparent: true, depthTest: false })); s.scale.set(1.15, 0.216, 1); s.position.y = 0.2; s.renderOrder = 11; e.bar.add(s);
  return e;
}
export function drawElite(e, dt) {
  const t = e.trait, g = e.game; if (e.state === 'chase' && !g.fight.seen.has(e.elite) && e.pos.distanceToSquared(g.player.pos) < 50) g.fight.teach(e.elite, e);
  if (e.halo) { e.halo.rotation.z += dt * (e.haste ? 5 : 1.4); if (e.dead) e.halo.visible = false; }
  if (!e.dead && e.pos.distanceToSquared(g.player.pos) < 400 && Math.random() < dt * (e.haste ? 22 : 7)) g.glow.spawn(e.pos.x + (Math.random() - 0.5) * e.radius * 1.6, e.pos.y + 0.2 + Math.random() * e.T.height * 0.7, e.pos.z + (Math.random() - 0.5) * e.radius * 1.6, 0, 1, 0, t.color, 0.6, 0.1, 1, 0);
}
// a few of the robots already standing in a level or a wave, never the ones met first
export function promoteSome(list, every, from = 0, seed = 0) {
  let n = 0; list.filter((e) => !e.T.bomb && !e.T.fly && !e.T.healer).forEach((e, i) => { if (i >= from && (i - from) % every === 0) promote(e, TRAIT_IDS[(n++ + seed) % TRAIT_IDS.length]); });
}
