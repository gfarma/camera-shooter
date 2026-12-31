# Μοντέλα και ήχοι

## Όπλα

Οι εικόνες στον φάκελο `img/` βγήκαν με το `tools/render_weapons.py` σε Blender από τα παρακάτω μοντέλα. Αλλαγές: νέος φωτισμός, κλίμακα και γωνία λήψης. Από την M67 χρησιμοποιείται η μία από τις δύο χειροβομβίδες του αρχείου.

| Όπλο | Μοντέλο | Δημιουργός | Άδεια |
|---|---|---|---|
| Τουφέκι | [SLR AR-15](https://sketchfab.com/3d-models/slr-ar-15-429b6ef8516b46dca8992e78c4bf7a55) | AlexFinsher | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Πιστόλι | [Beretta M9A1](https://sketchfab.com/3d-models/beretta-m9a1-94b88255551048d7990252946b5195be) | Hung Do | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Καραμπίνα | [Remington 870 (PBR\|GR)](https://sketchfab.com/3d-models/remington-870-pbrgr-26e37df4c38c4e8a9da8adeb4b66bff6) | tris.blend | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Sniper | [Sniper](https://sketchfab.com/3d-models/sniper-cdefd833b4b5407ba32c53c9e7f50cae) | DJMaesen | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Μαχαίρι | [M9 Bayonet knife](https://sketchfab.com/3d-models/m9-bayonet-knife-eb61a59f65e449d2a2eabbaef76a4a43) | Michael Karel | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Χειροβομβίδα | [M67 Fragmentation Grenade](https://sketchfab.com/3d-models/m67-fragmentation-grenade-26eda181849f4d188f69105302fd7b65) | FJH | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Drone | [Quadrocopter 2](https://sketchfab.com/3d-models/quadrocopter-2-6885c5f1a68148e1b2b3a4f69b8b3d70) | yanix | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

### Ζωντανά 3D όπλα με χέρια

Από τον [DJMaesen](https://sketchfab.com/bumstrum), με άδεια [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): [fps pistol Animated](https://sketchfab.com/3d-models/fps-pistol-animated-a8cdd6c2e936484aaf67e1786c8320d9), [fps animated carbine](https://sketchfab.com/3d-models/fps-animated-carbine-62977bb4c53047a185b9f3a0cdf56b87), [shotgun animated](https://sketchfab.com/3d-models/shotgun-animated-226237e0f49c4f69a9fc5a78df6a236c), [sniper animated](https://sketchfab.com/3d-models/sniper-animated-b48999a250b2433da59f705c371a49b2).
Αλλαγές: μικρότερες υφές, κοινά χέρια, νέος φωτισμός (`tools/build_models.mjs`). Τα υπόλοιπα όπλα του πίνακα χρησιμοποιούνται ως εικόνες όπου δεν υποστηρίζονται 3D γραφικά.

Το drone βγήκε με το `tools/render_drone.py`, βαμμένο σε σκούρο χρώμα και με έλικες σε κίνηση.

### Εχθροί

| Εχθρός | Μοντέλο | Δημιουργός | Άδεια |
|---|---|---|---|
| Τρομοκράτης | [Rocketbox Military_Male_01](https://github.com/microsoft/Microsoft-Rocketbox) | Microsoft | MIT |
| Το τουφέκι του | [fps animated carbine](https://sketchfab.com/3d-models/fps-animated-carbine-62977bb4c53047a185b9f3a0cdf56b87) | DJMaesen | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Τέρας | [Tyrant του Unvanquished](https://github.com/UnvanquishedAssets/res-players_src.dpkdir) | [Unvanquished team](https://unvanquished.net/about/) | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/) |
| Λύκος | [Λύκος του 0 A.D.](https://github.com/0ad/0ad) | Wildfire Games | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Τανκ (σκάφος, ερπύστριες) | [M113 του Project Chrono](https://github.com/projectchrono/chrono) | Project Chrono Development Team | BSD 3-Clause |

Αλλαγές: γούνα, μάτια, νέα ρούχα και κουκούλα, πόζες, πύργος και βάψιμο στο τανκ, φωτισμός (`tools/foes/`). Η εικόνα `img/foe-wolf.webp` δίνεται κι αυτή με CC BY-SA 3.0, και η `img/foe-monster.webp` με CC BY-SA 2.5. Το ίδιο ισχύει για τις μικρές εικόνες τους στο μενού, `img/pick-wolf.webp` και `img/pick-monster.webp`. Τα κείμενα των αδειών MIT και BSD είναι στο [licenses/foes.txt](licenses/foes.txt).

Φωτισμός: [Rooitou Park](https://polyhaven.com/a/rooitou_park) από το Poly Haven, CC0, μέσα από το πακέτο [@pmndrs/assets](https://www.npmjs.com/package/@pmndrs/assets).

### Εκρήξεις, καπνός, λάμψεις, κάλυκες, κουτί ζωής

Δικά μας, από προσομοίωση και Blender (`tools/fx/`). Φωτισμός στο κουτί και στους κάλυκες: [St Fagans Interior](https://polyhaven.com/a/st_fagans_interior) από το Poly Haven, CC0, μέσα από το ίδιο πακέτο.

## Ήχοι

Οι ήχοι στον φάκελο `snd/` βγήκαν με το `tools/make_sounds.py` από εγγραφές CC0:

- Βολές: [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) (AR-15, Walther PPQ, Bersa, Benelli Nova, Mossberg, Tikka)
- Γέμισμα και όπλιση: [Gun Reload Sound Effects](https://opengameart.org/content/gun-reload-sound-effects) του BMacZero και [Gun reload sounds](https://opengameart.org/content/gun-reload-sounds) του SpringySpringo
- Μαχαίρι: [20 Sword Sound Effects](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes) του StarNinjas και [Swishes Sound Pack](https://opengameart.org/content/swishes-sound-pack)

Η έκρηξη είναι οι ίδιες εγγραφές βολών, σε αργή ταχύτητα. Τα υπόλοιπα (χτυπήματα, ειδοποιήσεις) είναι δικά μας.

Οι σφαίρες στον τοίχο και οι εξοστρακισμοί βγήκαν με το `tools/make_impacts.py`, επίσης από εγγραφές CC0: [Rifle ricochets](https://freesound.org/people/craigsmith/sounds/675955/) και [Bullets flying overhead and hitting objects](https://freesound.org/people/craigsmith/sounds/675946/) του craigsmith, [Bullet Hits](https://freesound.org/s/161001/) και [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx).

Βρυχηθμός, γρύλισμα και πέσιμο βγήκαν με το `tools/make_foe_sounds.py` από εγγραφές CC0 του OpenGameArt, μέσα από το πακέτο [game-sound-effects](https://www.npmjs.com/package/game-sound-effects).
