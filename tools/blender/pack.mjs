// Shrinks the character GLBs in place: meshopt compression, small normals and UVs. Positions stay floats (the game reads
// them in metres). Needs: npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
// usage: node tools/blender/pack.mjs public/models/pas7.glb …
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path';
const req = createRequire(process.env.PACK_MODULES ? path.join(process.env.PACK_MODULES, 'x.js') : import.meta.url), load = (n) => import(req.resolve(n));
const { NodeIO } = await load('@gltf-transform/core'), { ALL_EXTENSIONS, EXTMeshoptCompression } = await load('@gltf-transform/extensions'), { quantize, reorder, weld, simplify } = await load('@gltf-transform/functions'), { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = await load('meshoptimizer');
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
// triangle budgets: the player is on screen all the time, common enemies come in packs
const BUDGET = { props: 26000, pas7: 20000, kolos: 17000, cakal: 8500, saatli: 9000, vizilti: 4000 };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
  const a = fs.statSync(f).size, doc = await io.read(f);
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const q = p.getAttribute('POSITION'), x = q.getArray(); for (let i = 0; i < x.length; i++) x[i] = Math.round(x[i] * 16384) / 16384; }
  let tris = 0; const count = () => { tris = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3; return tris; };
  const want = BUDGET[path.basename(f, '.glb')] || 10000, had = count(); if (had > want * 1.05) await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: want / had, error: 0.004 })); count();
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(NORMAL|TEXCOORD_0|JOINTS_0|WEIGHTS_0)$/, quantizeNormal: 8, quantizeTexcoord: 13 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(f, doc); console.log(path.basename(f), (a / 1024) | 0, '->', (fs.statSync(f).size / 1024) | 0, 'KB', had, '->', tris, 'tris');
}
