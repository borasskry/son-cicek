// One place that turns a THEMES entry into the scene's look: fog, sky colour, environment map, sky fill
// (hemisphere) and the key light (moon / lit clouds) with a shadow map that follows the camera.
// Everything a district can tune lives in its theme, so any map builder can call setupLook().
import * as THREE from 'three';
import { makeNeonEnv } from './envmap.js';
import { WET } from './wetrobot.js';

export const SHADOW_RANGE = 20; // metres around the focus point that get real shadows
const KEY_DIR = new THREE.Vector3(-0.42, 0.84, 0.36).normalize();

export function setupLook({ scene, group, theme: th, key, renderer, envCache }) {
  scene.fog = new THREE.FogExp2(th.fog, th.fogDensity);
  scene.background = new THREE.Color(th.bg);
  if (envCache[key] === undefined) envCache[key] = makeNeonEnv(renderer, th);
  scene.environment = envCache[key];
  scene.environmentIntensity = th.envInt ?? 0.6;
  const hemi = new THREE.HemisphereLight(th.hemiSky, th.hemiGround, th.hemiInt);
  const moon = new THREE.DirectionalLight(th.moon, th.moonInt);
  moon.position.copy(KEY_DIR).multiplyScalar(40);
  moon.castShadow = true; // whether shadows are drawn is the renderer's (quality) decision
  const c = moon.shadow.camera; c.left = c.bottom = -SHADOW_RANGE; c.right = c.top = SHADOW_RANGE; c.near = 12; c.far = 70;
  moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.04; moon.shadow.intensity = 0.8;
  WET.rim.value.set(th.hemiSky).multiplyScalar(th.rim ?? 0.6);
  group.add(hemi, moon, moon.target);
  scene.userData.key = moon;
  return { hemi, moon };
}

const _f = new THREE.Vector3(), _c = new THREE.Vector3();
// Centre the shadow frustum just ahead of the camera, snapped to shadow texels so edges don't crawl.
export function followKey(light, camera, mapSize) {
  camera.getWorldDirection(_f); _f.y = 0; _f.normalize();
  _c.setFromMatrixPosition(camera.matrixWorld).addScaledVector(_f, SHADOW_RANGE * 0.55);
  const t = (SHADOW_RANGE * 2 / mapSize) * 8;
  _c.set(Math.round(_c.x / t) * t, Math.round((_c.y - 1.5) / 2) * 2, Math.round(_c.z / t) * t);
  light.target.position.copy(_c); light.target.updateMatrixWorld();
  light.position.copy(_c).addScaledVector(KEY_DIR, 40);
}

// Opaque lit meshes cast and receive; buildings and ground only receive (material.userData.noCast),
// otherwise a 30 m facade would put the whole street in shadow.
export function tagShadows(scene) {
  scene.traverse((o) => {
    if (!o.isMesh || o.userData.shadowTagged) return;
    o.userData.shadowTagged = true;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m?.isMeshStandardMaterial) return;
    o.receiveShadow = true;
    o.castShadow = !m.transparent && !m.userData.noCast;
  });
}
