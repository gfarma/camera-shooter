# Πώς βγαίνουν οι εχθροί

Θέλουν το `bpy` και το `Pillow` του PyPI και το `assimpjs` του npm. Φτιάξε έναν φάκελο `FOES_SRC` με:

- `soldier/`: ο φάκελος `Assets/Avatars/Professions/Military_Male_01` του [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)
- `m113/`: ο φάκελος `data/vehicle/M113/meshes` του [Project Chrono](https://github.com/projectchrono/chrono)
- `animal_wolf.png`, `animal_wolf_grey.png`: από το `art/textures/skins/skeletal` του [0 A.D.](https://github.com/0ad/0ad)
- `wolf_run.glb`, `wolf_attack.glb`, `wolf_death.glb`: `node convert.cjs <art του 0 A.D.> $FOES_SRC`

Μετά, με `export FOES_SRC=...` και έναν άδειο φάκελο `fr`:

```
python textures.py
python animal.py wolf fr 0,1,...,23
python animal.py shep fr 0,1,...,23
RES=500 python soldier.py fr 0,1,...,14
python tank.py fr 0,1,...,7
python pack.py fr ../../img
```

Μέγεθος, πόδια, κεφάλι και κάννη του κάθε εχθρού είναι στο `js/foes.js`.
