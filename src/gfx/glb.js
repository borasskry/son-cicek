// GLB loading: GLTFLoader with Draco + meshopt decoders, loaded lazily (no cost until a model is
// actually configured), one cached parse per URL. A missing / broken / slow file resolves to null
// and logs a warning — callers then keep the procedural model, the game never breaks on assets.
let loaderP = null;
const cache = new Map(); // url -> Promise<gltf|null>

function base() {
  // vite injects BASE_URL ('/son-cicek/' in production, './' in test builds)
  try { return import.meta.env.BASE_URL || './'; } catch { return './'; }
}
export function assetUrl(path) { return /^(https?:|blob:|data:|\/)/.test(path) ? path : base() + path; }

function getLoader() {
  if (!loaderP) loaderP = (async () => {
    const [{ GLTFLoader }, { DRACOLoader, DRACO_GLTF_CONFIG }, { MeshoptDecoder }] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/loaders/DRACOLoader.js'),
      import('three/addons/libs/meshopt_decoder.module.js'),
    ]);
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    // glTF-only wasm decoder; vite bundles it from three/examples/jsm/libs/draco/gltf (fetched on first use)
    draco.setDecoderPath(DRACO_GLTF_CONFIG); // { js, wasm }: the wasm decoder (setDecoderConfig is deprecated)
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(MeshoptDecoder);
    return loader;
  })();
  return loaderP;
}

export function loadGLB(path, { timeout = 20000 } = {}) {
  const url = assetUrl(path);
  if (cache.has(url)) return cache.get(url);
  const p = (async () => {
    const t0 = performance.now();
    try {
      const loader = await getLoader();
      const gltf = await Promise.race([
        loader.loadAsync(url),
        new Promise((_, rej) => setTimeout(() => rej(new Error('zaman aşımı ' + timeout + ' ms')), timeout)),
      ]);
      gltf.loadMs = Math.round(performance.now() - t0);
      return gltf;
    } catch (e) {
      console.warn('[glb] yüklenemedi, prosedürel modele dönülüyor:', url, e && e.message ? e.message : e);
      return null;
    }
  })();
  cache.set(url, p);
  return p;
}

// synchronous lookup of an already-settled load (null when absent, failed or still pending)
const settled = new Map();
export async function preloadGLB(path, opts) { const g = await loadGLB(path, opts); settled.set(assetUrl(path), g); return g; }
export function cachedGLB(path) { return settled.get(assetUrl(path)) || null; }
