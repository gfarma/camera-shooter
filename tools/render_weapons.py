# Βγάζει τις εικόνες των όπλων από μοντέλα CC BY (βλ. CREDITS.md για τα links).
# blender -b --factory-startup --python-exit-code 1 --python tools/render_weapons.py -- <pistol|rifle|shotgun|sniper|grenade> <model.glb> <sky.hdr> <φάκελος> [samples]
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

# Κέντρο στο μηδέν, κάννη στο +y, πραγματικό μέγεθος σε μέτρα.
turn, length, axis = {"rifle": (180, .762, 1), "pistol": (-90, .217, 0), "shotgun": (90, 1.02, 0), "sniper": (180, 1.2, 1), "grenade": (0, .092, 2)}[which]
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
    # Πρώτο πρόσωπο: κάτω δεξιά, στραμμένο προς το κέντρο της οθόνης.
    pos, yaw, pitch = {"pistol": ((.082, .37, -.105), 9, 6), "rifle": ((.115, .33, -.135), 9, 7),
                       "shotgun": ((.115, .47, -.175), 10, 7), "sniper": ((.125, .58, -.165), 10, 7)}[which]
    root.location = pos; root.rotation_euler = (math.radians(pitch), math.radians(-3), math.radians(yaw))
    light((-.45, .1, .55), 7, .25, (1, .95, .87), pos); light((.6, .7, .35), 9, .25, (.78, .88, 1), pos)
    look((0, 0, 0), (0, 1, 0), 46); shot(which, 1300, 1300)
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
