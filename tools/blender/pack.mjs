// Shrinks the character GLBs in place: meshopt compression, small normals and UVs. Positions stay floats (the game reads
// them in metres). Needs: npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
// usage: node tools/blender/pack.mjs public/models/pas7.glb …
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path';
const req = createRequire(process.env.PACK_MODULES ? path.join(process.env.PACK_MODULES, 'x.js') : import.meta.url), load = (n) => import(req.resolve(n));
const { NodeIO } = await load('@gltf-transform/core'), { ALL_EXTENSIONS, EXTMeshoptCompression } = await load('@gltf-transform/extensions'), { quantize, reorder, weld, simplify, simplifyPrimitive } = await load('@gltf-transform/functions'), { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = await load('meshoptimizer');
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
// triangle budgets: the player is on screen all the time, common enemies come in packs
const BUDGET = { props: 15500, pas7: 20000, kolos: 17000, cakal: 8500, saatli: 9000, vizilti: 4000 };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
  const a = fs.statSync(f).size, doc = await io.read(f);
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const q = p.getAttribute('POSITION'), x = q.getArray(); for (let i = 0; i < x.length; i++) x[i] = Math.round(x[i] * 16384) / 16384; }
  let tris = 0; const count = () => { tris = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3; return tris; };
  const want = BUDGET[path.basename(f, '.glb')] || 10000, had = count(); if (had > want * 1.05) await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: want / had, error: 0.004 })); count();
  if (path.basename(f) === 'props.glb') { // a coarse copy of every prop for the distance (material 'lo'), see Batcher.addLod
    const mesh = doc.getRoot().listMeshes()[0], src = mesh.listPrimitives().find((p) => p.getMaterial().getName() === 'body'), lo = src.clone(); lo.setIndices(src.getIndices().clone()).setMaterial(doc.createMaterial('lo'));
    for (const k of lo.listSemantics()) lo.setAttribute(k, lo.getAttribute(k).clone());
    { // bolts, louvres, fan blades: islands under 35 cm are not worth a triangle at 34 m
      const P = lo.getAttribute('POSITION'), ix = lo.getIndices().getArray(), key = new Map(), id = [], up = []; const v = [0, 0, 0], find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
      for (let i = 0; i < P.getCount(); i++) { P.getElement(i, v); const k = v.map((x) => Math.round(x * 2000)).join(); if (!key.has(k)) { key.set(k, up.length); up.push(up.length); } id[i] = key.get(k); }
      for (let i = 0; i < ix.length; i += 3) { const a = find(id[ix[i]]); up[find(id[ix[i + 1]])] = a; up[find(id[ix[i + 2]])] = a; }
      const box = new Map(); for (let i = 0; i < P.getCount(); i++) { const r = find(id[i]); P.getElement(i, v); const b = box.get(r) || [9e9, 9e9, 9e9, -9e9, -9e9, -9e9]; for (let q = 0; q < 3; q++) { b[q] = Math.min(b[q], v[q]); b[q + 3] = Math.max(b[q + 3], v[q]); } box.set(r, b); }
      const keep = []; for (let i = 0; i < ix.length; i += 3) { const b = box.get(find(id[ix[i]])); if (Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) > 0.35) keep.push(ix[i], ix[i + 1], ix[i + 2]); }
      lo.getIndices().setArray(new Uint32Array(keep));
    }
    mesh.addPrimitive(lo); simplifyPrimitive(lo, { simplifier: MeshoptSimplifier, ratio: 0.2, error: 0.004 }); console.log('lo', lo.getIndices().getCount() / 3);
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(NORMAL|TEXCOORD_0|JOINTS_0|WEIGHTS_0)$/, quantizeNormal: 8, quantizeTexcoord: 13 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(f, doc); console.log(path.basename(f), (a / 1024) | 0, '->', (fs.statSync(f).size / 1024) | 0, 'KB', had, '->', tris, 'tris');
}
