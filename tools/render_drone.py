# Βγάζει το drone της προπόνησης από μοντέλο CC BY (βλ. CREDITS.md).
# blender -b --factory-startup --python-exit-code 1 --python tools/render_drone.py -- <model.glb> <sky.hdr> <φάκελος>
import sys, math, bpy
from mathutils import Matrix, Vector
src, hdr, out = sys.argv[sys.argv.index("--") + 1:][:3]
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=src); ms = [o for o in sc.objects if o.type == "MESH"]; bpy.context.view_layer.update()
P = [o.matrix_world @ Vector(c) for o in ms for c in o.bound_box]; lo, hi = Vector(map(min, *P)), Vector(map(max, *P)); fix = Matrix.Scale(1 / (hi - lo).x, 4) @ Matrix.Translation(-(lo + hi) / 2)
root = bpy.data.objects.new("root", None); sc.collection.objects.link(root)
for o in ms: m = fix @ o.matrix_world; o.parent = None; o.matrix_world = m
bpy.context.view_layer.update()
blur = bpy.data.materials.new("blur"); b = blur.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.02, .02, .022, 1); b.inputs["Alpha"].default_value = .3; b.inputs["Roughness"].default_value = .4; blur.surface_render_method = "BLENDED"
for o in [o for o in ms if "propeller" in o.name]:  # έλικας που γυρίζει: διάφανος δίσκος με δύο ίχνη
    q = [o.matrix_world @ Vector(c) for c in o.bound_box]; c = sum(q, Vector()) / 8
    r = max((o.matrix_world @ v.co - c).to_2d().length for v in o.data.vertices)
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=.004, location=c, vertices=64); d = bpy.context.object; d.data.materials.append(blur); d.parent = root; ms.append(d)
    o.scale *= 1
for o in ms:
    if o.parent is None: m = o.matrix_world.copy(); o.parent = root; o.matrix_world = m
for m in {s.material for o in ms for s in o.material_slots if s.material and s.material != blur}:  # σκούρο στρατιωτικό
    nt = m.node_tree; p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); inp = p.inputs["Base Color"]
    x = nt.nodes.new("ShaderNodeMix"); x.data_type = "RGBA"; x.blend_type = "MULTIPLY"; x.inputs[0].default_value = 1; x.inputs[7].default_value = (.17, .18, .15, 1)
    if inp.links: nt.links.new(inp.links[0].from_socket, x.inputs[6])
    else: x.inputs[6].default_value = inp.default_value
    nt.links.new(x.outputs[2], inp); p.inputs["Roughness"].default_value = .42
w = bpy.data.worlds.new("w"); sc.world = w; nt = w.node_tree; e = nt.nodes.new("ShaderNodeTexEnvironment"); e.image = bpy.data.images.load(hdr); nt.links.new(e.outputs["Color"], nt.nodes["Background"].inputs["Color"]); nt.nodes["Background"].inputs["Strength"].default_value = 1.1
for loc, en, col in (((-1.2, -1.6, 1.4), 60, (1, .95, .87)), ((1.6, 1, .8), 70, (.75, .87, 1)), ((0, -1.5, -1), 16, (.9, .95, 1))):
    l = bpy.data.lights.new("l", "AREA"); l.energy = en; l.size = .8; l.color = col; o = bpy.data.objects.new("l", l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (-o.location).to_track_quat("-Z", "Y").to_euler()
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.angle = math.radians(27.5); cam.location = (0, -2.7, -.38); cam.rotation_euler = (-cam.location).to_track_quat("-Z", "Y").to_euler()
sc.render.engine = "BLENDER_EEVEE"; sc.eevee.taa_render_samples = 64; sc.render.film_transparent = True; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = .5
sc.render.resolution_x, sc.render.resolution_y = 640, 360; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
for name, yaw, roll, pitch in (("front", 0, 0, 10), ("left", -38, -13, 8), ("right", 38, 13, 8)):
    root.rotation_euler = (math.radians(pitch), math.radians(roll), math.radians(yaw)); sc.render.filepath = f"{out}/drone-{name}.png"; bpy.ops.render.render(write_still=True)
print("RENDER=OK")
