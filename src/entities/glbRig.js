// GLB character rigs that stand in for robotModel.js: same { root, parts, mats, height } shape and an
// animator with the same update(dt, state) call, so player / enemy / boss code works unchanged.
// createRig() falls back to the procedural robot whenever no model is configured, the file did not
// load, or anything in the setup throws.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { buildRobot, RobotAnimator } from './robotModel.js';
import { modelFor, MODEL_ROLES } from './models.js';
import { preloadGLB, cachedGLB } from '../gfx/glb.js';
import { makeRobotWet } from '../gfx/wetrobot.js';
import { loadMoves, movesReady, Body } from '../anim/moves.js';
import { HumanoidAnimator } from '../anim/humanoid.js';

// load every configured model before the entities are built (each load is capped by a timeout)
export async function preloadModels(roles = MODEL_ROLES) {
  const out = {};
  if (roles.some((r) => modelFor(r)?.kit)) await loadMoves();
  const now = roles.filter((r) => !modelFor(r)?.lazy);
  await Promise.all(now.map(async (r) => {
    const m = modelFor(r);
    if (!m) return;
    const g = await preloadGLB(m.url);
    out[r] = g ? { url: m.url, ms: g.loadMs, clips: g.animations.map((a) => a.name) } : { url: m.url, failed: true };
  }));
  return out;
}

// models of the later encounters: fetched one by one once the game is up, or right away when somebody asks for one
export async function ensureModel(role) { const m = modelFor(role); if (!m) return false; if (m.kit) await loadMoves(); return !!(await preloadGLB(m.url)); }
export async function preloadLazy() { for (const r of MODEL_ROLES) if (modelFor(r)?.lazy) await ensureModel(r); }

// role: 'pas7' | 'cakal' | 'hantal' | 'gozcu' | 'siper' | 'kolos'; procOpts: buildRobot options (with mats)
export function createRig(role, procOpts) {
  const cfg = modelFor(role);
  const gltf = cfg && cachedGLB(cfg.url);
  if (gltf) {
    try {
      if (cfg.kit) { if (!movesReady()) throw new Error('hareket kütüphanesi yok'); const rig = buildKitRig(gltf, cfg, procOpts); return { rig, anim: new (cfg.Animator || HumanoidAnimator)(rig, cfg), glb: true }; }
      const rig = buildGlbRig(gltf, cfg, procOpts.mats);
      return { rig, anim: new GlbAnimator(rig, cfg), glb: true };
    } catch (e) {
      console.warn('[glb] rig kurulamadı, prosedürel modele dönülüyor:', role, e && e.message ? e.message : e);
    }
  }
  const rig = buildRobot(procOpts);
  return { rig, anim: new RobotAnimator(rig), glb: false };
}

const DEFAULT_BONES = {
  head: [/^(mixamorig:?)?head$/i, /head(?!.*(end|top))/i],
  chest: [/^(mixamorig:?)?(spine2|upperchest|chest)$/i, /spine0?2|chest/i, /^torso$/i, /spine/i],
  handL: [/^(mixamorig:?)?left_?hand$/i, /hand_?\.?l$/i, /^l_?hand/i, /left.*hand/i],
  handR: [/^(mixamorig:?)?right_?hand$/i, /hand_?\.?r$/i, /^r_?hand/i, /right.*hand/i],
};

function findBone(model, patterns) {
  const all = []; model.traverse((o) => all.push(o));
  for (const p of [].concat(patterns || [])) {
    const re = p instanceof RegExp ? p : new RegExp('^' + String(p) + '$', 'i');
    const hit = all.find((o) => o.isBone && re.test(o.name)) || all.find((o) => !o.isMesh && re.test(o.name));
    if (hit) return hit;
  }
  return null;
}

// an Object3D that rides on `bone` but whose frame is the character's own (+Z forward, metres),
// captured in the bind pose: game code reads world positions / directions from these anchors
function anchorOn(bone, fallbackParent, fallbackPos) {
  const a = new THREE.Object3D();
  if (!bone) { a.position.copy(fallbackPos); fallbackParent.add(a); return a; }
  const p = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
  const want = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
  const local = bone.matrixWorld.clone().invert().multiply(want);
  local.decompose(a.position, a.quaternion, a.scale);
  bone.add(a);
  return a;
}

// strip horizontal root motion once per file (the game moves the entity itself)
function makeInPlace(gltf) {
  if (gltf.userData.inPlace) return; gltf.userData.inPlace = true;
  let rootBone = null;
  gltf.scene.traverse((o) => { if (!rootBone && o.isBone) rootBone = o; });
  const hips = findBone(gltf.scene, [/hips|pelvis/i]) || rootBone;
  const names = new Set([rootBone && rootBone.name, hips && hips.name].filter(Boolean));
  for (const clip of gltf.animations) for (const t of clip.tracks) {
    const [node, prop] = [t.name.slice(0, t.name.lastIndexOf('.')), t.name.slice(t.name.lastIndexOf('.') + 1)];
    if (prop !== 'position' || !names.has(node)) continue;
    const v = t.values, x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
  }
}

const _hp = new THREE.Vector3(), _hd = new THREE.Vector3(), _hc = new THREE.Vector3();

export function buildGlbRig(gltf, cfg, mats) {
  if (cfg.inPlace !== false) makeInPlace(gltf);
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const facing = new THREE.Group(); facing.rotation.y = cfg.yaw || 0; body.add(facing);
  const model = cloneSkinned(gltf.scene); facing.add(model);

  // scale to the requested height, feet on y = 0, centred on the entity
  root.updateMatrixWorld(true);
  // skinned bind-pose bounds, computed once per file (precise = per vertex, can be slow on dense meshes)
  const box = gltf.userData.box || (gltf.userData.box = new THREE.Box3().setFromObject(model, true));
  const h = Math.max(1e-4, box.max.y - box.min.y);
  const s = (cfg.height || 1.5) / h;
  model.scale.multiplyScalar(s);
  const c = box.getCenter(new THREE.Vector3());
  model.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  root.updateMatrixWorld(true);

  // per-instance materials: hit flash (emissive) and eye glow are per entity
  const glowMats = [];
  const eyeRef = mats.eyeCol ? mats.eyeCol.r + mats.eyeCol.g + mats.eyeCol.b : 1;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false; o.receiveShadow = false;
    if (o.isSkinnedMesh) o.frustumCulled = false; // bind-pose bounds don't follow the animation
    const conv = (m) => {
      const cm = m.clone();
      if (cm.isMeshStandardMaterial) {
        const glowy = !!cm.emissiveMap || cm.emissive.getHex() !== 0 || /eye|glow|emis|light|core|lamp/i.test(cm.name);
        if (glowy) {
          cm.userData.glowBase = (cm.emissiveIntensity || 1) * (cfg.glow ?? 3);
          cm.emissiveIntensity = cm.userData.glowBase;
          if (cm.emissive.getHex() === 0) cm.emissive.set(0xffffff);
          glowMats.push(cm);
        } else if (mats.body && mats.body.emissive) {
          cm.emissive = mats.body.emissive; // shared Color: the entity's hit flash lights the whole model
        }
        if (cfg.wet !== false && cm.normalMap && o.geometry.attributes.uv) makeRobotWet(cm, 1);
      }
      return cm;
    };
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });

  const H = cfg.height || 1.5;
  const B = { ...DEFAULT_BONES, ...(cfg.bones || {}) };
  const head = anchorOn(findBone(model, B.head), body, new THREE.Vector3(0, H * 0.85, 0.05));
  const chest = anchorOn(findBone(model, B.chest), body, new THREE.Vector3(0, H * 0.62, 0));
  const handL = anchorOn(findBone(model, B.handL), body, new THREE.Vector3(0.3 * H, H * 0.5, 0.1));
  const handR = anchorOn(findBone(model, B.handR), body, new THREE.Vector3(-0.3 * H, H * 0.5, 0.1));

  // eyes: halo sprites (bloom) + anchors for the eye spot light / projectiles
  const eyeGroups = [];
  const eyes = cfg.eyes && cfg.eyes.length ? cfg.eyes : [[0, 0.05, 0.12]];
  for (const [x, y, z] of eyes) {
    const eg = new THREE.Group(); eg.position.set(x, y, z); head.add(eg); eyeGroups.push(eg);
    if (mats.halo && cfg.halo !== false) {
      const hs = (cfg.haloSize ?? 0.3) * H / 1.5;
      const halo = new THREE.Sprite(mats.halo); halo.scale.setScalar(hs); eg.add(halo);
      halo.onBeforeRender = (r, sc, cam) => {
        eg.getWorldPosition(_hp); head.getWorldDirection(_hd); _hc.copy(cam.position).sub(_hp).normalize();
        const k = THREE.MathUtils.smoothstep(_hd.dot(_hc), -0.05, 0.45);
        halo.scale.setScalar(hs * Math.max(k, 1e-4)); halo.updateMatrixWorld();
      };
    }
  }

  const dummy = () => new THREE.Group();
  const limb = (hand) => ({ sh: dummy(), elbow: dummy(), hand });
  const parts = {
    root, body, model, head, chest, eyeGroups, eyes: [],
    hips: dummy(), torso: dummy(), armL: limb(handL), armR: limb(handR),
    legL: { hip: dummy(), knee: dummy(), ankle: dummy() }, legR: { hip: dummy(), knee: dummy(), ankle: dummy() },
  };
  return { root, parts, mats, height: H, opt: {}, glb: true, model, clips: gltf.animations, glowMats, eyeRef };
}

// ---- our own characters (tools/blender): one skinned body, one bone per rigid part, named helper bones
const HUMAN = ['hips', 'spine', 'chest', 'head', ...['l', 'r'].flatMap((s) => ['upperarm', 'lowerarm', 'wrist', 'hand', 'upperleg', 'lowerleg', 'foot', 'toes'].map((b) => b + s))];
const bodyMats = new WeakMap(); // gltf material -> wet, prepared material (cloned per robot: the hit flash is its own)
function kitBodyMaterial(src) {
  if (!bodyMats.has(src)) { const m = src.clone(); m.userData.kit = true; m.envMapIntensity = 1.35; bodyMats.set(src, m); }
  return bodyMats.get(src).clone();
}
export function buildKitRig(gltf, cfg, o) {
  const mats = o.mats, root = new THREE.Group(), body = new THREE.Group(), scaler = new THREE.Group(); root.add(body);
  const k = (cfg.size || 1) * (o.scale && cfg.refScale ? o.scale / cfg.refScale : 1); scaler.scale.setScalar(k); body.add(scaler);
  const model = cloneSkinned(gltf.scene); scaler.add(model); root.updateMatrixWorld(true);
  const by = {}; model.traverse((x) => { by[x.name.replace(/\./g, '')] = x; });
  let bodyMesh = null; const bodyMat = [];
  const box = gltf.userData.box || (gltf.userData.box = new THREE.Box3().setFromObject(gltf.scene, true));
  model.traverse((m) => {
    if (!m.isMesh) return;
    const n = m.material.name;
    if (n === 'body') {
      bodyMesh = m; const mt = (m.material = kitBodyMaterial(m.material)); if (mats.body?.emissive) mt.emissive = mats.body.emissive; if (o.tint) mt.color.set(o.tint); if (cfg.wet !== false) makeRobotWet(mt, cfg.wet ?? 1, 'bind', 1.5 / (box.max.y || 1.5)); bodyMat.push(mt);
    } else m.material = n === 'eye' ? mats.eye : n === 'battery' ? (by.battMat = mats.glow.clone()) : mats.glow;
    m.castShadow = m.receiveShadow = false;
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, box.max.y * 0.5, 0), box.max.y * 0.95); // animated bounds, roughly
  });
  const bones = HUMAN.map((n) => by[n]), human = bones.every(Boolean);
  const fit = human ? gltf.userData.fit || (gltf.userData.fit = new Body(cfg.rig || 'medium', bones, bodyMesh.geometry, bodyMesh.skeleton.bones)) : null;
  const eyeGroups = [0, 1, 2, 3, 4].map((i) => by['eye' + i]).filter(Boolean);
  if (mats.halo) for (const eg of eyeGroups) {
    const hs = (cfg.haloSize ?? 0.24), halo = new THREE.Sprite(mats.halo); halo.scale.setScalar(hs); halo.position.z = 0.035; eg.add(halo);
    halo.onBeforeRender = (r, sc, cam) => { eg.getWorldPosition(_hp); eg.getWorldDirection(_hd); _hc.copy(cam.position).sub(_hp).normalize(); halo.scale.setScalar(hs * Math.max(THREE.MathUtils.smoothstep(_hd.dot(_hc), -0.05, 0.45), 1e-4)); halo.updateMatrixWorld(); };
  }
  const D = () => new THREE.Group(), pick = (n) => by[n] || D();
  const parts = {
    root, body, model, head: pick('head'), chest: pick('chest'), hips: pick('hips'), torso: pick('spine'), eyeGroups, eyes: [], muzzle: by.muzzle, core: by.core, antennaTip: by.ant,
    armL: { sh: pick('upperarml'), elbow: pick('lowerarml'), hand: pick('handl') }, armR: { sh: pick('upperarmr'), elbow: pick('lowerarmr'), hand: pick('handr') },
    legL: { hip: pick('upperlegl'), knee: pick('lowerlegl'), ankle: pick('footl') }, legR: { hip: pick('upperlegr'), knee: pick('lowerlegr'), ankle: pick('footr') },
  };
  if (by.batt) { // the player's health gauge scales and moves this; keep its zero where the game expects it
    const p = by.batt.parent, holder = D(); holder.position.copy(by.batt.position); p.add(holder); holder.add(by.batt); by.batt.position.set(0, 0, 0);
    parts.battery = { scale: by.batt.scale, position: { y: 0 } }; parts.batteryH = 0.11; parts.batteryMat = by.battMat || mats.glow.clone();
  }
  return { root, parts, mats, height: box.max.y * k, opt: { scale: k, legLen: 0.22 }, glb: true, kit: true, hasShield: !!by.shield, model, bones, extra: by, fit, k, bodyMat };
}

const ONE_SHOT = new Set(['jump', 'attack', 'attackL', 'attackR', 'uppercut', 'slam', 'shoot', 'hurt', 'dead']);
const FALLBACK = {
  idle: ['idle'], walk: ['walk', 'run', 'idle'], run: ['run', 'walk', 'idle'], jump: ['jump', 'idle'],
  attackL: ['attackL', 'attack'], attackR: ['attackR', 'attack'], uppercut: ['uppercut', 'attack'],
  slam: ['slam', 'attack', 'jump'], shoot: ['shoot', 'attack', 'idle'], attack: ['attack', 'idle'],
  hurt: ['hurt', 'idle'], dead: ['dead', 'idle'], kneel: ['kneel', 'idle'],
};
const AUTO = { idle: /idle|stand/i, walk: /walk/i, run: /run|sprint/i, jump: /jump/i, attack: /punch|attack|hit_?1|strike/i, hurt: /hurt|damage|hit_?react|gethit/i, dead: /death|dead|die/i };

// AnimationMixer driven by the same state object as RobotAnimator.update()
export class GlbAnimator {
  constructor(rig, cfg) {
    this.rig = rig; this.cfg = cfg;
    this.mixer = new THREE.AnimationMixer(rig.model);
    this.actions = {}; this.cur = null; this.curKey = '';
    const byName = (n) => rig.clips.find((c) => c.name === n) || rig.clips.find((c) => c.name.toLowerCase() === String(n).toLowerCase());
    for (const [state, names] of Object.entries(cfg.clips || {})) {
      const clip = [].concat(names).map(byName).find(Boolean);
      if (clip) this.actions[state] = this.mixer.clipAction(clip);
    }
    for (const [state, re] of Object.entries(AUTO)) {
      if (this.actions[state]) continue;
      const clip = rig.clips.find((c) => re.test(c.name));
      if (clip) this.actions[state] = this.mixer.clipAction(clip);
    }
    for (const [k, a] of Object.entries(this.actions)) if (ONE_SHOT.has(k)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    this.state = '';
    this.switchTo('idle', 0);
  }
  resolve(st) { for (const k of FALLBACK[st] || [st]) if (this.actions[k]) return k; return null; }
  switchTo(st, fade = 0.15) {
    const key = this.resolve(st);
    this.state = st;
    if (!key || key === this.curKey) return;
    const act = this.actions[key], prev = this.cur;
    act.reset(); act.enabled = true; act.setEffectiveWeight(1); act.timeScale = 1; act.play();
    if (prev && fade > 0) act.crossFadeFrom(prev, fade, false); else if (prev) prev.stop();
    this.cur = act; this.curKey = key;
  }
  update(dt, s) {
    const cfg = this.cfg;
    let st = 'idle', drive = -1;
    const run = cfg.runSpeed || 5, walk = cfg.walkSpeed || 2;
    if (s.dead) st = 'dead';
    else if (s.kneel) st = 'kneel';
    else if (s.attack > 0) {
      st = s.attackType === 'slam' ? 'slam' : s.attackType === 'shoot' ? 'shoot' : s.attackType === 'uppercut' ? 'uppercut' : s.attackSide > 0 ? 'attackL' : 'attackR';
      drive = Math.min(1, s.attack);
    } else if (s.hurt) st = 'hurt';
    else if (!s.onGround) st = 'jump';
    else if (s.speed > (walk + run) / 2) st = 'run';
    else if (s.speed > 0.3) st = 'walk';
    if (st !== this.state) this.switchTo(st, st === 'dead' ? 0.25 : drive >= 0 ? 0.08 : 0.18);
    const a = this.cur;
    if (a) {
      if (drive >= 0) { a.timeScale = 0; a.time = drive * a.getClip().duration; } // pose follows the gameplay hit timing
      else if (this.curKey === 'walk') a.timeScale = THREE.MathUtils.clamp(s.speed / walk, 0.5, 2);
      else if (this.curKey === 'run') a.timeScale = THREE.MathUtils.clamp(s.speed / run, 0.6, 1.8);
      else a.timeScale = 1;
    }
    this.mixer.update(dt);
    // emissive parts follow the entity's eye brightness (dim when dead, flare on wind-up / overcharge)
    const R = this.rig, e = R.mats.eye && R.mats.eye.color;
    if (e && R.glowMats.length) {
      const k = THREE.MathUtils.clamp((e.r + e.g + e.b) / (R.eyeRef * 3.2), 0.05, 3);
      for (const m of R.glowMats) m.emissiveIntensity = m.userData.glowBase * k;
    }
    if (R.mats.halo && e) R.mats.halo.opacity = THREE.MathUtils.clamp((e.r + e.g + e.b) / (R.eyeRef * 3.2), 0.05, 1.5) * (cfg.haloOpacity ?? 0.6);
  }
}
