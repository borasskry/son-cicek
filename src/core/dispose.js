// Free the GPU buffers of an object tree that leaves the scene for good (enemies, flowers, pickups…).
// Geometries and materials only: textures come from shared caches and are reused by the next level.
// Disposing something still shared elsewhere is safe in three.js (it is simply re-uploaded on next use).
export function disposeTree(root) {
  if (!root) return;
  root.traverse((o) => {
    if (o.geometry && !o.isSprite) o.geometry.dispose(); // sprites share one internal quad
    const m = o.material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose();
  });
}
