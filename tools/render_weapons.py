# Φτιάχνει τις εικόνες των όπλων. Πρωτότυπα σχήματα, χωρίς μάρκες.
# blender -b --factory-startup --python-exit-code 1 --python tools/render_weapons.py -- <pistol|rifle|grenade> <out.webp>
import sys, math
import bpy
from mathutils import Matrix, Vector

which, out = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
parts = []

def mat(name, col, metal, rough, bump=0.05, scale=300):
    m = bpy.data.materials.new(name); nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale
    bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.001
    nt.links.new(n.outputs["Fac"], bp.inputs["Height"]); nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m

STEEL = mat("steel", (.055, .06, .068), .85, .36, .08)
BLACK = mat("black", (.018, .019, .021), .1, .55, .35)
TAN = mat("tan", (.23, .17, .10), 0, .6, .35)
OLIVE = mat("olive", (.075, .095, .035), .15, .5, .3)
BRASS = mat("brass", (.55, .38, .12), .9, .3)
GLOW = mat("glow", (.1, .9, .2), 0, .4)
GLOW.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (.15, 1, .25, 1)
GLOW.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 2.5

def add(o, m, bevel=.0015, rot=None):
    o.data.materials.append(m)
    if rot: o.rotation_euler = [math.radians(a) for a in rot]
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 3; b.limit_method = "ANGLE"
    parts.append(o); return o

# x δεξιά, y μπροστά (κάννη), z πάνω. Μέτρα.
def box(c, s, m, bevel=.0015, rot=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c); o = bpy.context.object; o.scale = s
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return add(o, m, bevel, rot)

def cyl(c, r, l, m, axis="y", bevel=.0008, v=40):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=l, location=c, vertices=v); o = bpy.context.object
    add(o, m, bevel, {"y": (90, 0, 0), "x": (0, 90, 0), "z": None}[axis]); bpy.ops.object.shade_auto_smooth(); return o

def ring(c, R, r, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=c, major_segments=48); o = bpy.context.object
    bpy.ops.object.shade_smooth(); return add(o, m, 0, rot)

def pistol():
    box((0, .02, .016), (.027, .19, .029), STEEL, .004)
    for i in range(7):
        for s in (-1, 1): box((s * .0136, -.062 + i * .0055, .016), (.0012, .0026, .022), BLACK, .0004)
    box((0, .03, -.008), (.024, .165, .019), BLACK, .003)
    cyl((0, .117, .018), .0075, .012, STEEL); cyl((0, .1235, .018), .0048, .001, BLACK)
    for s in (-1, 1):
        box((s * .0072, -.066, .034), (.0075, .009, .008), BLACK, .001)
        cyl((s * .0072, -.0708, .0345), .0016, .001, GLOW, bevel=0)
    box((0, .105, .0335), (.0035, .007, .007), BLACK, .0006); cyl((0, .1012, .0352), .0014, .001, GLOW, bevel=0)
    box((.0125, .025, .022), (.003, .036, .013), BRASS, .001)
    box((0, -.047, -.062), (.027, .044, .098), BLACK, .008, (-14, 0, 0))
    for i in range(8): box((0, -.069 - i * .0021, -.032 - i * .0085), (.021, .003, .0035), STEEL, .001, (-14, 0, 0))
    box((0, -.0345, -.113), (.029, .052, .010), BLACK, .003, (-14, 0, 0))
    box((0, -.076, .004), (.013, .016, .010), STEEL, .003, (25, 0, 0))
    box((0, .012, -.043), (.010, .050, .004), BLACK, .001); box((0, .036, -.030), (.010, .004, .026), BLACK, .001)
    box((0, .004, -.028), (.006, .005, .020), STEEL, .002, (12, 0, 0))

def rifle():
    box((0, .06, 0), (.036, .22, .050), STEEL, .004); box((0, .04, -.030), (.031, .17, .026), BLACK, .003)
    box((0, .29, .002), (.044, .25, .046), TAN, .007)
    for i in range(7):
        for s in (-1, 1): box((s * .0222, .195 + i * .031, .002), (.0015, .018, .012), BLACK, .0005)
    for i in range(34): box((0, -.040 + i * .0135, .0285), (.020, .0075, .006), BLACK, .0008)
    cyl((0, .47, .004), .0085, .14, STEEL); cyl((0, .555, .004), .0125, .05, BLACK)
    for i in range(3): box((0, .542 + i * .012, .004), (.027, .004, .010), STEEL, .0005)
    box((0, .405, .045), (.004, .006, .034), BLACK, .0008)
    for s in (-1, 1): box((s * .010, .405, .043), (.003, .012, .032), BLACK, .001)
    # σκοπευτικό
    box((0, .075, .038), (.030, .062, .014), BLACK, .003)
    ring((0, .078, .066), .0215, .0032, BLACK, (90, 0, 0)); cyl((0, .078, .0435), .008, .030, BLACK)
    box((.026, .078, .060), (.010, .022, .014), BLACK, .003)
    # γεμιστήρας, λαβή, κοντάκι
    for i, a in enumerate((4, 9, 15)): box((0, .088 + i * .007 + i * i * .002, -.065 - i * .038), (.024, .058, .044), BLACK, .003, (a, 0, 0))
    box((0, -.032, -.078), (.027, .040, .090), TAN, .008, (-18, 0, 0))
    cyl((0, -.10, -.002), .0145, .13, BLACK); box((0, -.135, -.018), (.033, .085, .060), TAN, .008); box((0, -.182, -.024), (.035, .014, .092), BLACK, .004)
    box((0, -.052, .021), (.040, .012, .008), STEEL, .002); box((.0185, .07, .006), (.003, .050, .017), BRASS, .001)
    box((0, .018, -.058), (.010, .055, .004), BLACK, .001)

def grenade():
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=.032); o = bpy.context.object; o.scale = (1, 1, 1.22)
    bpy.ops.object.transform_apply(scale=True); bpy.ops.object.shade_smooth(); add(o, OLIVE, 0)
    for z in (-.022, -.0075, .0075, .022): ring((0, 0, z), .0315 * math.sqrt(1 - (z / .039) ** 2) + .0006, .0017, BLACK)
    for i in range(10):
        a = math.tau * i / 10; bpy.ops.mesh.primitive_torus_add(major_radius=.0322, minor_radius=.0014, major_segments=64)
        r = bpy.context.object; r.scale = (1, 1.22, 1); r.rotation_euler = (math.pi / 2, 0, a); bpy.ops.object.shade_smooth(); add(r, BLACK, 0)
    cyl((0, 0, .043), .0125, .014, STEEL, "z"); cyl((0, 0, .054), .0095, .012, STEEL, "z")
    box((.004, 0, .062), (.030, .012, .005), OLIVE, .0015); box((.0265, 0, .040), (.004, .012, .048), OLIVE, .0012, (0, -14, 0))
    box((.0375, 0, .002), (.004, .012, .036), OLIVE, .0012, (0, -6, 0)); ring((-.026, -.004, .055), .0135, .0014, BRASS, (75, 10, 20)); cyl((-.006, 0, .055), .0014, .032, BRASS, "x")

globals()[which]()
root = bpy.data.objects.new("root", None); sc.collection.objects.link(root)
for p in parts: p.parent = root
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.clip_start = .01
if which == "grenade":
    cam.location = (0, -.30, .07); cam.data.angle = math.radians(24); target = Vector((.004, 0, .012))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler(); root.rotation_euler = (0, 0, math.radians(-25))
else:
    # πρώτο πρόσωπο: κάτω δεξιά, στραμμένο προς το κέντρο της οθόνης
    cam.rotation_euler = (math.pi / 2, 0, 0); cam.data.angle = math.radians(46)
    pos, yaw, pitch = {"pistol": ((.075, .40, -.085), 9, 7), "rifle": ((.105, .36, -.125), 9, 8)}[which]
    root.location = pos; root.rotation_euler = (math.radians(pitch), math.radians(-3), math.radians(yaw))
for loc, e, size, col in (((-.5, -.3, .8), 9, .5, (1, .96, .9)), ((.8, .1, .5), 7, .3, (.75, .87, 1)), ((0, 1.2, .5), 8, .5, (1, .9, .75))):
    l = bpy.data.lights.new("l", "AREA"); l.energy = e; l.size = size; l.color = col
    o = bpy.data.objects.new("l", l); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = ((root.location - o.location).to_track_quat("-Z", "Y")).to_euler()
w = bpy.data.worlds.new("w"); sc.world = w; w.node_tree.nodes["Background"].inputs[0].default_value = (.5, .55, .62, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = .55
sc.render.engine = "BLENDER_EEVEE"; sc.eevee.taa_render_samples = 48; sc.render.film_transparent = True
sc.view_settings.look = "AgX - Medium High Contrast"
n = 384 if which == "grenade" else 900
sc.render.resolution_x = sc.render.resolution_y = n
sc.render.image_settings.file_format = "WEBP"; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.quality = 88
sc.render.filepath = out; bpy.ops.render.render(write_still=True)
print("RENDER=OK", which)
