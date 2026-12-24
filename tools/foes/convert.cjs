// Λύκος του 0 A.D. από Collada σε glb, γιατί το Blender 5 δεν διαβάζει πια .dae: node convert.cjs <0ad/binaries/data/mods/public/art> <FOES_SRC>
const fs = require('fs'), [art, out] = process.argv.slice(2);
require('assimpjs')().then((aj) => {
  for (const [name, file] of [['wolf_run', 'wolf_run'], ['wolf_attack', 'wolf_attack_01'], ['wolf_death', 'wolf_death_01']]) {
    const list = new aj.FileList();
    list.AddFile(`${name}.dae`, fs.readFileSync(`${art}/animation/quadraped/${file}.dae`));
    const r = aj.ConvertFileList(list, 'glb2');
    if (!r.IsSuccess()) throw new Error(`${name}: ${r.GetErrorCode()}`);
    fs.writeFileSync(`${out}/${name}.glb`, r.GetFile(0).GetContent());
  }
});
