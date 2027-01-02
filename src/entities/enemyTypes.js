// Robot types: stats, look and attack tables. enemy.js runs them.
//
// Every fight is a question with its own answer:
//   cakal    quick pack hunter        hops away from mashed jabs  -> parry the pounce, or a charged hit
//   hantal   slow, armoured           jabs do not stop it         -> lure its charge into a wall, jump the slam
//   gozcu    keeps its distance       jets away                   -> send its bolts back, shoot it while it aims
//   siper    shield in front          shoves mashers              -> parry the bash, charged hit, or go round
//   saatli   runs in and blows up     -                           -> shoot it early or punch it into the others
//   vizilti  flies out of reach       -                           -> shoot it, jump at it, parry its dive
//   onarici  repairs the others       runs away                   -> take it out first
//   bickin   duellist                 turns jabs aside            -> parry its three-hit string
//
// Attack fields: min/max = distance it is used from, wind = wind-up s, hit = s from strike start to impact, dur = strike s,
// gold = can be parried (gold glint), otherwise red: dodge or jump. next = follow-up while the string lasts.
// kind: melee (arc in front), lunge (body moves, hits on touch), wave (ring to jump), charge (long run, walls stop it),
//       burst / snipe (bolts), fuse (blows itself up), dive (flyer swoops)
const A = (o) => ({ w: 1, hit: 0.1, dur: 0.35, arc: 1.1, reach: 1.7, knock: 5, rec: 0.6, turn: 9, pose: 'hook', side: 1, ...o });

export const ENEMY_TYPES = {
  hantal: {
    name: 'Hantal', hp: 190, poise: 140, walk: 1.2, run: 2.5, sight: 12, cooldown: 1.5, scale: 1.6, points: 300, radius: 0.6, height: 2.0, mass: 3, armor: true, patience: 3, react: 'stomp',
    attacks: {
      slam: A({ kind: 'wave', pose: 'slam', max: 2.6, wind: 0.8, hit: 0.02, dmg: 22, r: 2.9, turn: 3, rec: 0.9 }),
      backhand: A({ kind: 'melee', gold: true, pose: 'hook', max: 2.3, reach: 2.5, arc: 1.5, wind: 0.62, dmg: 18, knock: 9, rec: 0.7 }),
      charge: A({ kind: 'charge', pose: 'charge', min: 5, max: 12, w: 2, wind: 0.85, hit: 0, dur: 1.25, speed: 9.5, dmg: 26, knock: 12, turn: 5, rec: 1.1 }),
      stomp: A({ kind: 'wave', pose: 'slam', w: 0, max: 3, wind: 0.5, hit: 0.02, dmg: 18, r: 2.6, turn: 2, rec: 0.7 }),
    },
    model: { chestW: 0.56, chestH: 0.42, chestD: 0.38, headR: 0.17, eyes: 1, eyeR: 0.07, shoulderPads: true, armLen: 0.24, foreR: 0.09, armR: 0.055, rust: 0.78, eyeColor: '#ff3a2a', glowColor: '#8cff3a', virus: true, spikes: true, ears: false, antenna: false, seed: 21, base: [0.45, 0.47, 0.45] },
  },
  cakal: {
    name: 'Çakal', hp: 70, poise: 58, walk: 2.0, run: 6.2, sight: 14, cooldown: 1.0, scale: 0.95, points: 150, radius: 0.38, height: 1.2, mass: 1, patience: 2, react: 'hop', counter: 'pounce',
    attacks: {
      pounce: A({ kind: 'lunge', gold: true, pose: 'lunge', min: 1.6, max: 4.2, w: 2, wind: 0.46, speed: 11, dmg: 10, rec: 0.6 }),
      rake: A({ kind: 'melee', gold: true, max: 1.7, reach: 1.9, wind: 0.42, hit: 0.1, dur: 0.24, dmg: 8, step: 4, next: 'rake2' }),
      rake2: A({ kind: 'melee', gold: true, w: 0, max: 3, side: -1, reach: 1.9, wind: 0.3, hit: 0.1, dmg: 10, step: 5, rec: 0.7 }),
    },
    model: { chestW: 0.32, chestH: 0.3, chestD: 0.26, headR: 0.17, eyes: 2, eyeR: 0.045, eyeGap: 0.08, hunch: 0.55, claws: true, armLen: 0.27, rust: 0.72, eyeColor: '#ff2a2a', glowColor: '#a4ff3a', virus: true, ears: false, backpack: false, seed: 33, base: [0.5, 0.48, 0.46] },
  },
  gozcu: {
    name: 'Gözcü', hp: 62, poise: 40, walk: 1.4, run: 2.9, sight: 18, keepDist: 8, cooldown: 1.9, scale: 1.2, points: 200, radius: 0.42, height: 1.6, ranged: true, mass: 1.5, patience: 2, react: 'hop', counter: 'burst',
    attacks: {
      burst: A({ kind: 'burst', gold: true, pose: 'shoot', side: -1, min: 3, max: 13, w: 2, wind: 0.7, hit: 0, dur: 0.5, n: 3, dmg: 9, speed: 11 }),
      snipe: A({ kind: 'snipe', gold: true, pose: 'shoot', side: -1, min: 6, max: 16, wind: 1.35, hit: 0, dmg: 24, speed: 24, rec: 0.9, weak: true }),
      kick: A({ kind: 'melee', gold: true, pose: 'kick', max: 1.7, wind: 0.45, dmg: 8, knock: 12 }),
    },
    model: { cannonHead: true, eyes: 1, eyeR: 0.1, cannon: true, rust: 0.66, eyeColor: '#ff3355', glowColor: '#a4ff3a', virus: true, antenna: false, seed: 45, base: [0.42, 0.45, 0.5] },
  },
  // shield bearer: blocks hits and orbs from the front; a charged hit, an air slam, a parried bash or a hit from behind gets through
  siper: {
    name: 'Siper', hp: 90, poise: 90, walk: 1.3, run: 2.7, sight: 13, cooldown: 1.4, scale: 1.3, points: 250, radius: 0.5, height: 1.7, mass: 2.2, guard: true, turn: 5, patience: 2, react: 'shove',
    attacks: {
      bash: A({ kind: 'lunge', gold: true, pose: 'bash', max: 3, w: 2, wind: 0.55, speed: 7.5, dmg: 14, knock: 10, rec: 0.8 }),
      sweep: A({ kind: 'melee', pose: 'spin', max: 2.2, reach: 2.6, arc: 3.2, wind: 0.8, dmg: 18, knock: 8, rec: 1 }),
      shove: A({ kind: 'lunge', gold: true, pose: 'bash', w: 0, max: 3, wind: 0.34, speed: 7, dmg: 10, knock: 12, rec: 0.7 }),
    },
    model: { chestW: 0.48, chestH: 0.4, chestD: 0.34, headR: 0.16, eyes: 2, eyeR: 0.04, eyeGap: 0.07, shoulderPads: true, armLen: 0.22, foreR: 0.08, armR: 0.05, rust: 0.7, eyeColor: '#ffb22a', glowColor: '#8cff3a', virus: true, ears: false, antenna: false, seed: 57, base: [0.4, 0.42, 0.46] },
  },
  saatli: {
    name: 'Saatli', hp: 20, poise: 0, walk: 2.2, run: 5.4, sight: 15, cooldown: 0, scale: 0.72, points: 120, radius: 0.34, height: 0.95, mass: 0.7, bomb: true, free: true,
    attacks: { fuse: A({ kind: 'fuse', pose: 'stun', max: 1.9, wind: 0.75, hit: 0, r: 2.9, dmg: 26, turn: 4 }) },
    model: { chestW: 0.4, chestH: 0.34, chestD: 0.36, headR: 0.15, eyes: 1, eyeR: 0.075, armLen: 0.16, rust: 0.6, eyeColor: '#ff7a1a', glowColor: '#ff5a1a', virus: true, ears: false, antenna: true, seed: 63, base: [0.62, 0.42, 0.24] },
  },
  vizilti: {
    name: 'Vızıltı', hp: 36, poise: 22, walk: 2, run: 4.5, sight: 17, keepDist: 6, cooldown: 1.7, scale: 1, points: 180, radius: 0.42, height: 0.6, mass: 0.8, ranged: true, fly: 2.35,
    attacks: {
      dive: A({ kind: 'dive', gold: true, pose: 'lunge', min: 0, max: 8, w: 2, wind: 0.6, dur: 0.75, speed: 12, dmg: 12, knock: 6, rec: 0.9 }),
      bolts: A({ kind: 'burst', gold: true, pose: 'shoot', min: 3, max: 12, wind: 0.6, hit: 0, dur: 0.35, n: 2, dmg: 7, speed: 10 }),
    },
    model: { eyeColor: '#ff3ad0', glowColor: '#ff3ad0', rust: 0.5, seed: 71, base: [0.4, 0.42, 0.5] },
  },
  onarici: {
    name: 'Onarıcı', hp: 58, poise: 38, walk: 1.7, run: 4.0, sight: 16, keepDist: 8, cooldown: 1.6, scale: 1.1, points: 260, radius: 0.4, height: 1.55, mass: 1.3, ranged: true, healer: true, patience: 2, react: 'hop',
    attacks: { spark: A({ kind: 'melee', gold: true, pose: 'stab', max: 1.8, reach: 2, wind: 0.5, dmg: 9, knock: 9 }) },
    model: { chestW: 0.3, chestH: 0.42, chestD: 0.24, headR: 0.18, eyes: 2, eyeR: 0.05, eyeGap: 0.08, armLen: 0.26, legLen: 0.26, rust: 0.4, eyeColor: '#6dffb0', glowColor: '#35ff9a', virus: true, antenna: true, seed: 83, base: [0.72, 0.66, 0.36] },
  },
  bickin: {
    name: 'Bıçkın', hp: 170, poise: 128, walk: 1.9, run: 4.6, sight: 16, cooldown: 1.2, scale: 1.25, points: 700, radius: 0.42, height: 1.7, mass: 1.9, duel: true, turn: 9, patience: 2, react: 'riposte',
    attacks: {
      stab: A({ kind: 'melee', gold: true, pose: 'stab', max: 2.6, w: 3, reach: 2.3, wind: 0.5, hit: 0.1, dur: 0.22, dmg: 9, step: 6, next: 'cut' }),
      cut: A({ kind: 'melee', gold: true, pose: 'hook', side: -1, w: 0, max: 4, reach: 2.3, wind: 0.3, hit: 0.1, dur: 0.22, dmg: 9, step: 5, next: 'chop' }),
      chop: A({ kind: 'melee', gold: true, pose: 'chop', w: 0, max: 4, reach: 2.4, wind: 0.55, hit: 0.1, dmg: 16, step: 7, knock: 9, rec: 1.0 }),
      dashcut: A({ kind: 'lunge', pose: 'stab', min: 3.2, max: 7.5, w: 1.5, wind: 0.75, dur: 0.45, speed: 15, dmg: 20, knock: 8, rec: 0.9 }),
      riposte: A({ kind: 'melee', gold: true, pose: 'hook', w: 0, max: 3, reach: 2.3, wind: 0.34, hit: 0.1, dmg: 12, step: 5, knock: 7, rec: 0.6 }),
    },
    model: { chestW: 0.34, chestH: 0.38, chestD: 0.24, headR: 0.17, eyes: 2, eyeR: 0.04, eyeGap: 0.075, armLen: 0.27, legLen: 0.27, rust: 0.3, shoulderPads: true, eyeColor: '#ff2a4a', glowColor: '#ff2a4a', virus: true, ears: false, antenna: false, backpack: false, seed: 95, base: [0.2, 0.2, 0.24] },
  },
};

// how much balance (denge) a hit takes; anything not listed takes none
export const POISE = { jab: 8, hook: 15, dash: 18, orb: 9, heavy: 48, uppercut: 36, spin: 26, slam: 42, zap: 16, bomb: 60, gale: 6, thrown: 50, wall: 35, boom: 60, reflect: 45, quake: 22, blade: 17, disc: 40 };
export const LIGHT = new Set(['jab', 'hook']);
