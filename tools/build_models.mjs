import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { prune, dedup, weld, quantize, resample, textureCompress } from '@gltf-transform/functions'; import sharp from 'sharp'; import fs from 'node:fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), G = '../ph/glb/';
const JOBS = { pistol: ['a8cdd6c2', 'material'], rifle: ['62977bb4', 'arms'], shotgun: ['226237e0', 'material'], sniper: ['b48999a2', 'arms'], knife: ['eb61a59f'], grenade: ['26eda181'] };
for (const [name, [id, arms]] of Object.entries(JOBS)) {
  const doc = await io.read(`${G}${id}/model.glb`), root = doc.getRoot();
  if (name === 'grenade') for (const n of root.listNodes()) if (/\.001/.test(n.getName())) n.dispose(); // το αρχείο έχει δύο, κρατάμε αυτήν με την περόνη
  const info = root.listMaterials().map(m => `${m.getName()}:${['BaseColor', 'Normal', 'MetallicRoughness', 'Occlusion', 'Emissive'].filter(k => m[`get${k}Texture`]()).join('+')}`);
  if (arms && name !== 'pistol') { const m = root.listMaterials().find(m => m.getName() === arms); for (const k of ['BaseColor', 'Normal', 'MetallicRoughness', 'Occlusion', 'Emissive']) m[`set${k}Texture`](null); m.setName('arms'); } // κοινά χέρια: οι υφές τους έρχονται μόνο με το πιστόλι
  else if (arms) root.listMaterials().find(m => m.getName() === arms).setName('arms');
  await doc.transform(dedup(), prune({ keepAttributes: true }), weld(), resample(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 84 }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 }), prune({ keepAttributes: true }));
  await io.write(`out/${name}.glb`, doc); console.log(name.padEnd(8), (fs.statSync(`out/${name}.glb`).size / 1024).toFixed(0) + ' KB', info.join(' | '), root.listTextures().map(t => t.getSize()?.join('x') + ' ' + (t.getImage().length / 1024 | 0) + 'K').join(', '));
}
