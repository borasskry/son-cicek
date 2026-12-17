// Character model manifest: which GLB (if any) replaces each procedural robot.
// `null` = keep the procedural model. Meshy models land here one by one (see ASSETS.md);
// until a file is listed AND loads, the game uses robotModel.js exactly as before.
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
export const MODELS = {
  pas7: null,
  cakal: null,
  hantal: null,
  gozcu: null,
  siper: null,
  kolos: null,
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
