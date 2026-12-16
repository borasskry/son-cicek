// Procedural neon environment map (PMREM) so metals pick up city colours.
import * as THREE from 'three';

export function makeNeonEnv(renderer, theme) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.bg).multiplyScalar(0.6);
  const box = new THREE.Mesh(new THREE.BoxGeometry(40, 20, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.fog).multiplyScalar(0.8), side: THREE.BackSide }));
  scene.add(box);
  const panel = (color, k, w, h, x, y, z, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
  };
  const n = theme.neon;
  // signs on both sides of the street (street along z)
  for (let i = 0; i < 10; i++) {
    const s = i % 2 ? 1 : -1, z = -18 + i * 4;
    panel(n[i % n.length], 2.2, 1.2, 4 + (i % 3), s * 15, 3 + (i % 4), z, s > 0 ? -Math.PI / 2 : Math.PI / 2);
  }
  panel(theme.lamp, 4, 6, 1, 0, 9, -6, 0); panel(theme.lamp, 4, 6, 1, 0, 9, 10, 0);
  // sky glow strip
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.hemiSky).multiplyScalar(0.9) }));
  sky.rotation.x = Math.PI / 2; sky.position.y = 9.9; scene.add(sky);
  // wet ground glow
  const gr = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.fog).multiplyScalar(0.5) }));
  gr.rotation.x = -Math.PI / 2; gr.position.y = -9.9; scene.add(gr);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.04);
  pm.dispose();
  scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt.texture;
}
