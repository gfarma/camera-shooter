# Βγάζει τις εικόνες των όπλων από μοντέλα CC BY (βλ. CREDITS.md για τα links).
# blender -b --factory-startup --python-exit-code 1 --python tools/render_weapons.py -- <pistol|rifle|shotgun|sniper|knife|grenade> <model.glb> <sky.hdr> <φάκελος> [samples]
import sys, math
import bpy
from mathutils import Matrix, Vector

which, src, hdr, out, *rest = sys.argv[sys.argv.index("--") + 1:]
samples = int(rest[0]) if rest else 64
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in sc.objects if o.type == "MESH"]
if which == "grenade":  # το αρχείο έχει δύο, κρατάμε αυτήν με την περόνη
    for o in [o for o in meshes if ".001" in o.name]:
        bpy.data.objects.remove(o)
    meshes = [o for o in sc.objects if o.type == "MESH"]
bpy.context.view_layer.update()

# Τα κομμάτια που κινούνται σε κάθε βολή: κλείστρο πιστολιού και τρόμπα καραμπίνας.
# Βρίσκονται από τη θέση τους στο όπλο (0 έως 1), γιατί στο αρχείο είναι ενωμένα με το υπόλοιπο.
if which in ("pistol", "shotgun"):
    for o in list(meshes):
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.separate(type="LOOSE"); bpy.ops.object.mode_set(mode="OBJECT")
    meshes = [o for o in sc.objects if o.type == "MESH"]
box = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
low, high = Vector(map(min, *box)), Vector(map(max, *box))
# Κομμάτια που ακουμπούν (ίδιες κορυφές στις ραφές) είναι το ίδιο εξάρτημα.
group = {o: o for o in meshes}
def root_of(o):
    while group[o] is not o: o = group[o]
    return o
if which in ("pistol", "shotgun"):
    seen, grain = {}, (high - low).length * 2e-5
    for o in meshes:
        for v in o.data.vertices:
            k = tuple(round(c / grain) for c in o.matrix_world @ v.co)
            if k in seen: group[root_of(o)] = root_of(seen[k])
            else: seen[k] = o
members = {}
for o in meshes: members.setdefault(root_of(o), []).append(o)
def place(o):
    q = [p.matrix_world @ Vector(c) for p in members[root_of(o)] for c in p.bound_box]
    return [((min(p[i] for p in q) - low[i]) / (high[i] - low[i]), (max(p[i] for p in q) - low[i]) / (high[i] - low[i])) for i in range(3)]
def moves(o):
    x, y, z = place(o)
    if which == "pistol": return z[0] > .70 and not (x[0] < .02 and z[1] < .97) and not (x[0] > .8 and z[0] < .8)
    if which == "shotgun": return o.name.startswith("action_low") and x[0] > .5
    return False
moving = [o for o in meshes if moves(o)]
print("MOVING", which, len(moving), sum(len(o.data.polygons) for o in moving))

# Κέντρο στο μηδέν, κάννη στο +y, πραγματικό μέγεθος σε μέτρα.
turn, length, axis = {"rifle": (180, .762, 1), "pistol": (-90, .217, 0), "shotgun": (90, 1.02, 0), "sniper": (180, 1.2, 1), "knife": (180, .305, 1), "grenade": (0, .092, 2)}[which]
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo, hi = Vector(map(min, *pts)), Vector(map(max, *pts))
fix = Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Scale(length / (hi - lo)[axis], 4) @ Matrix.Translation(-(lo + hi) / 2)
root = bpy.data.objects.new("root", None); sc.collection.objects.link(root)
for o in meshes:
    m = fix @ o.matrix_world
    o.parent = None; o.matrix_world = m
bpy.context.view_layer.update()
for o in meshes:
    m = o.matrix_world.copy(); o.parent = root; o.matrix_world = m

w = bpy.data.worlds.new("w"); sc.world = w; nt = w.node_tree; bg = nt.nodes["Background"]
env = nt.nodes.new("ShaderNodeTexEnvironment"); env.image = bpy.data.images.load(hdr)
rot = nt.nodes.new("ShaderNodeMapping"); co = nt.nodes.new("ShaderNodeTexCoord"); rot.inputs["Rotation"].default_value = (0, 0, math.radians(140))
nt.links.new(co.outputs["Generated"], rot.inputs["Vector"]); nt.links.new(rot.outputs["Vector"], env.inputs["Vector"]); nt.links.new(env.outputs["Color"], bg.inputs["Color"])
bg.inputs["Strength"].default_value = .9

lamps = []
def light(loc, power, size, col, target):
    l = bpy.data.lights.new("l", "AREA"); l.energy = power; l.size = size; l.color = col
    o = bpy.data.objects.new("l", l); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - o.location).to_track_quat("-Z", "Y").to_euler(); lamps.append(o)

def pts_now():
    bpy.context.view_layer.update()
    return [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]

def verts_now():
    return [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.clip_start = .01
sc.render.engine = "BLENDER_EEVEE"; sc.eevee.taa_render_samples = samples; sc.eevee.use_raytracing = True; sc.render.film_transparent = True
sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = .55
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"

def shot(name, wide, high):
    sc.render.resolution_x, sc.render.resolution_y = wide, high
    sc.render.filepath = f"{out}/{name}.png"; bpy.ops.render.render(write_still=True)
    print("SHOT=OK", name)

def look(frm, to, fov):
    cam.location = frm; cam.data.angle = math.radians(fov)
    cam.rotation_euler = (Vector(to) - Vector(frm)).to_track_quat("-Z", "Y").to_euler()

if which == "grenade":
    light((-.25, -.3, .35), 2.2, .15, (1, .95, .88), (0, 0, 0)); light((.3, .15, .2), 2.5, .1, (.8, .9, 1), (0, 0, 0))
    root.rotation_euler = (0, 0, math.radians(-78)); look((0, -.36, .07), (0, 0, 0), 18); shot("grenade", 420, 420)
else:
    if which == "knife":  # έτοιμο στο χέρι με τη λάμα να φαίνεται, και τη στιγμή που καρφώνει προς το στόχαστρο
        look((0, 0, 0), (0, 1, 0), 2 * math.degrees(math.atan(.62 / 1.457)))
        sc.render.use_border = sc.render.use_crop_to_border = True
        sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = .5, 1, 0, .5
        light((-.35, .05, .45), 5, .2, (1, .95, .87), (.08, .4, -.1)); light((.5, .75, .2), 6, .2, (.78, .88, 1), (.08, .4, -.1))
        for name, pos, yaw, pitch, roll in (("knife", (.098, .40, -.110), 38, 37, 12), ("knife-back", (.043, .37, -.056), 15, 14, 52)):
            root.location = pos; root.rotation_mode = "QUATERNION"
            root.rotation_quaternion = (Matrix.Rotation(math.radians(yaw), 3, "Z") @ Matrix.Rotation(math.radians(pitch), 3, "X") @ Matrix.Rotation(math.radians(roll), 3, "Y")).to_quaternion()
            shot(name, 1800, 1800)
        sc.render.use_border = False
        root.rotation_mode = "XYZ"
        for l in lamps: bpy.data.objects.remove(l)
        lamps.clear()
        root.location = (0, 0, 0); root.rotation_euler = (0, 0, 0); d = length * 3
        light((-d, .3, d * .8), 30 * length, .5, (1, .96, .9), (0, 0, 0)); light((-d * .6, -.5, -.2), 14 * length, .4, (.8, .9, 1), (0, 0, 0))
        look((-d, 0, 0), (0, 0, 0), 21); shot("knife-side", 480, 320)
        print("RENDER=OK", which); sys.exit(0)
    # Πρώτο πρόσωπο. Η κάννη είναι παράλληλη με το βλέμμα, άρα η προοπτική της οδηγεί ακριβώς στο κέντρο της οθόνης,
    # όπου είναι το στόχαστρο. Βγαίνει μόνο το κάτω δεξί τέταρτο: η πάνω αριστερή γωνία της εικόνας είναι το στόχαστρο.
    front = max(v.y for v in pts_now()); tip = [v for v in verts_now() if v.y > front - length * .012]
    bore = Vector((sum(v.x for v in tip) / len(tip), front, (min(v.z for v in tip) + max(v.z for v in tip)) / 2))
    right, down, muzzle = {"pistol": (.058, .078, .52), "rifle": (.066, .096, .86), "shotgun": (.064, .090, 1.0), "sniper": (.070, .104, 1.16)}[which]
    root.location = (right - bore.x, muzzle - bore.y, -down - bore.z)
    pos = (right, .45, -down)
    light((-.45, .1, .55), 7, .25, (1, .95, .87), pos); light((.6, .7, .35), 9, .25, (.78, .88, 1), pos)
    look((0, 0, 0), (0, 1, 0), 2 * math.degrees(math.atan(.62 / 1.457)))
    sc.render.use_border = sc.render.use_crop_to_border = True
    sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = .5, 1, 0, .5
    shot(which, 1800, 1800)
    back = {"pistol": .036, "shotgun": .085}.get(which)
    if back:
        for o in moving: o.matrix_world = Matrix.Translation((0, -back, 0)) @ o.matrix_world
        shot(which + "-back", 1800, 1800)
        for o in moving: o.matrix_world = Matrix.Translation((0, back, 0)) @ o.matrix_world
    sc.render.use_border = False
    k = 1.457 / .62 * 100 / muzzle
    print(f"MUZZLE {which} left {right * k:.1f}% top {down * k:.1f}%")
    for l in lamps: bpy.data.objects.remove(l)
    lamps.clear()
    # Πλάγια για το κουμπί, κάννη αριστερά.
    root.location = (0, 0, 0); root.rotation_euler = (0, 0, 0); d = length * 3
    light((-d, .3, d * .8), 40 * length, .5, (1, .96, .9), (0, 0, 0)); light((-d * .6, -.5, -.2), 14 * length, .4, (.8, .9, 1), (0, 0, 0))
    look((-d, 0, 0), (0, 0, 0), 21); shot(which + "-side", 480, 320)
    if which == "rifle":
        light((.5, .9, .5), 30, .3, (1, .75, .5), (0, 0, 0))
        look((-.75, .72, .28), (.0, .05, .0), 38); shot("hero", 1300, 900)
print("RENDER=OK", which)
