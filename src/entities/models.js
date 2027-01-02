import { QuadAnimator, DroneAnimator } from '../anim/quad.js';

// Character model manifest: which GLB (if any) replaces each procedural robot.
// Our own characters come from tools/blender (see ASSETS.md). If a file does not load, or the role is `null`,
// the game falls back to the procedural robot in robotModel.js.
//
// Entry fields:
//   url        path under public/ (e.g. 'models/pas7.glb'); meshopt / Draco compressed GLBs are fine
//   height     target standing height in metres (the model is scaled to it from its bounding box)
//   yaw        extra rotation (rad) if the model's forward is not +Z
//   clips      game state -> clip name (or list of candidates, first found wins):
//              idle, walk, run, jump, attack, attackL, attackR, uppercut, slam, shoot, hurt, dead, kneel
//              missing states fall back (hurt -> idle, slam/shoot/uppercut -> attack, kneel -> idle …)
//   walkSpeed / runSpeed  ground speed (m/s) at which the walk / run clip plays at 1×
//   bones      optional name patterns for anchors: head, chest, handL, handR (auto-detected otherwise)
//   eyes       eye positions (m) relative to the head bone, in the model's facing frame: [[x, y, z], …]
//              -> halo sprites + the eye spot light anchor (bloom does the glow)
//   glow       emissive multiplier for materials that are emissive in the file (eyes, cores, veins)
//   wet        apply the rain-wet shader to textured PBR materials (needs normal map + UVs)
//   lazy       fetched in the background after the start (ensureModel(role) in glbRig.js waits for it)
//   kit        modelled by tools/blender (skinned body + helper bones), moved by src/anim; `rig` picks the clip set,
//              `style` the gait, `refScale` the game's scale option at which the file is shown in its own size
export const MODELS = {
  pas7: { kit: true, url: 'models/pas7.glb', refScale: 1, haloSize: 0.26 },
  cakal: { kit: true, url: 'models/cakal.glb', refScale: 0.95, size: 0.86, haloSize: 0.16, Animator: QuadAnimator },
  hantal: { kit: true, url: 'models/hantal.glb', refScale: 1.6, size: 0.93, rig: 'large', haloSize: 0.34 },
  gozcu: { kit: true, url: 'models/gozcu.glb', refScale: 1.2, size: 0.95, haloSize: 0.4, style: { guard: 'aim1' } },
  siper: { kit: true, url: 'models/siper.glb', refScale: 1.3, size: 1, haloSize: 0.16 },
  kolos: { kit: true, url: 'models/kolos.glb', refScale: 3.1, rig: 'large', haloSize: 0.9 },
  // newer faces (rigs for the combat and mission code): runner with a bomb, mechanic, duellist, drone, the hunter
  saatli: { kit: true, lazy: true, url: 'models/saatli.glb', haloSize: 0.2 },
  onarici: { kit: true, lazy: true, url: 'models/onarici.glb', haloSize: 0.16 },
  bickin: { kit: true, lazy: true, url: 'models/bickin.glb', haloSize: 0.13, style: { guard: 'guard' } },
  vizilti: { kit: true, lazy: true, url: 'models/vizilti.glb', haloSize: 0.26, Animator: DroneAnimator },
  saksagan: { kit: true, lazy: true, url: 'models/saksagan.glb', refScale: 1.05, haloSize: 0.2 }, // the market thief (tail on the spring bones)
  avci: { kit: true, lazy: true, url: 'models/avci.glb', haloSize: 0.14, style: { idle: 'zIdle', walk: 'zWalk', hunch: 0.1 } },
};

// CC0 test models for verifying the pipeline only (public/models/test/LICENSE.md). Never a default:
// opened with a URL parameter, e.g. ?pas7=robot-expressive or ?cakal=robot-expressive-draco
const ROBOT_EXPRESSIVE = {
  height: 1.5, yaw: 0, walkSpeed: 2.2, runSpeed: 5.5,
  clips: { idle: 'Idle', walk: 'Walking', run: 'Running', jump: 'Jump', attack: 'Punch', hurt: 'No', dead: 'Death', kneel: 'Sitting' },
  bones: { head: /^Head$/, chest: /^Torso$/, handL: /^Palm2\.L$/, handR: /^Palm2\.R$/ },
  eyes: [[-0.075, 0.07, 0.17], [0.075, 0.07, 0.17]],
  glow: 3,
};
export const TEST_MODELS = {
  'robot-expressive': { ...ROBOT_EXPRESSIVE, url: 'models/test/robot-expressive.glb' },
  'robot-expressive-draco': { ...ROBOT_EXPRESSIVE, url: 'models/test/robot-expressive-draco.glb' },
};

// resolve the active entry for a role: URL override (?pas7=<test id | path.glb | 0>) > manifest.
// ?glb=0 turns every GLB off (procedural everywhere), e.g. for A/B screenshots.
export function modelFor(role) {
  let q = null;
  try { q = new URLSearchParams(location.search); } catch { /* not in a browser */ }
  if (q && q.get('glb') === '0') return null;
  const o = q && q.get(role);
  if (o === '0' || o === 'off') return null;
  if (o && TEST_MODELS[o]) return TEST_MODELS[o];
  if (o && /^[\w./-]+\.glb$/.test(o) && !o.includes('..')) return { ...(MODELS[role] || ROBOT_EXPRESSIVE), url: o };
  return MODELS[role];
}
export const MODEL_ROLES = Object.keys(MODELS);
