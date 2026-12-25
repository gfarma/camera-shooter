# Πώς βγαίνουν οι εχθροί

Θέλουν τα `bpy`, `numpy`, `scipy` και `Pillow` του PyPI και το `assimpjs` του npm. Φτιάξε έναν φάκελο `FOES_SRC` με:

- `soldier/`: ο φάκελος `Assets/Avatars/Professions/Military_Male_01` του [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)
- `m113/`: ο φάκελος `data/vehicle/M113/meshes` του [Project Chrono](https://github.com/projectchrono/chrono)
- `tyrant/`: ο φάκελος `models/players/level4` του [Unvanquished](https://github.com/UnvanquishedAssets/res-players_src.dpkdir)
- `animal_wolf.png`, `animal_wolf_grey.png`: από το `art/textures/skins/skeletal` του [0 A.D.](https://github.com/0ad/0ad)
- `wolf_run.glb`, `wolf_attack.glb`, `wolf_death.glb`: `node convert.cjs <art του 0 A.D.> $FOES_SRC`
- `park.exr`: το ομώνυμο φως από τον φάκελο `hdri` του πακέτου [@pmndrs/assets](https://www.npmjs.com/package/@pmndrs/assets) (Poly Haven, CC0)

Μετά, με `export FOES_SRC=...` και έναν άδειο φάκελο `fr`:

```
python textures.py
python animal.py wolf fr 0,1,...,35
python monster.py fr 0,1,...,35
python soldier.py fr 0,1,...,19
python tank.py fr 0,1,...,7
python pack.py fr ../../img
```

Το `pack.py` γράφει το μέγεθος και τα πόδια του κάθε εχθρού. Μπαίνουν στο `js/foes.js`, μαζί με το κεφάλι και την κάννη.

Εκρήξεις, καπνός, λάμψεις, κάλυκες και κουτί ζωής βγαίνουν από το `tools/fx/`. Οι οδηγίες είναι στην αρχή του κάθε αρχείου.
