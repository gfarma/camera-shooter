# Τέρας: python monster.py <φάκελος> <καρέ, π.χ. 0,1,2>
# Τρέξιμο από μπροστά (0-11) και από το πλάι (12-23), χτύπημα με τα δρεπάνια (24-29), πτώση (30-35).
import bpy, sys, math, os
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from iqe import IQE

out, lst = sys.argv[1:3]
SRC = os.environ['FOES_SRC']
RES = int(os.environ.get('RES', '640'))
SCALE, S = 0.3, 2.7  # μέτρα ανά μονάδα του μοντέλου, μέτρα στο ύψος του καρέ
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
model = IQE(SRC + '/tyrant/level4.iqe')


def skin(name, glow):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']

    def image(suffix, space):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(f'{SRC}/tyrant/{name}{suffix}.png')
        t.image.colorspace_settings.name = space
        return t.outputs[0]

    color = nt.nodes.new('ShaderNodeHueSaturation')
    color.inputs['Saturation'].default_value, color.inputs['Value'].default_value = 1.15, float(os.environ.get('VAL', '1'))
    nt.links.new(image('', 'sRGB'), color.inputs['Color'])
    nt.links.new(color.outputs[0], p.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeNormalMap')
    bump.inputs[0].default_value = 1.3
    nt.links.new(image('_n', 'Non-Color'), bump.inputs['Color'])
    nt.links.new(bump.outputs[0], p.inputs['Normal'])
    wet = nt.nodes.new('ShaderNodeMapRange')  # όπου γυαλίζει, είναι υγρό
    wet.inputs[1].default_value, wet.inputs[2].default_value, wet.inputs[3].default_value, wet.inputs[4].default_value = 0, 0.5, 0.55, 0.2
    nt.links.new(image('_s', 'Non-Color'), wet.inputs[0])
    nt.links.new(wet.outputs[0], p.inputs['Roughness'])
    if glow:
        nt.links.new(image('_a', 'sRGB'), p.inputs['Emission Color'])
        p.inputs['Emission Strength'].default_value = 6
    return m


root = bpy.data.objects.new('root', None)
sc.collection.objects.link(root)
parts = []
for m, (tex, glow) in zip(model.meshes, (('level4b', False), ('level4h', True))):
    me = bpy.data.meshes.new(tex)
    me.from_pydata(m['rest'][:, :3].tolist(), [], [f[::-1] for f in m['fm']])
    uv = me.uv_layers.new()
    for l in me.loops:
        u, v = m['vt'][l.vertex_index][:2]
        uv.data[l.index].uv = (u, 1 - v)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(skin(tex, glow))
    o = bpy.data.objects.new(tex, me)
    sc.collection.objects.link(o)
    o.parent = root
    s = o.modifiers.new('s', 'SUBSURF')
    s.levels = s.render_levels = 1
    parts.append(o)


def pose(anim, k, fall=0):
    for o, v in zip(parts, model.skin(anim, k)):
        # το μοντέλο κοιτά στο +X, εδώ η κάμερα είναι στο -Y
        o.data.vertices.foreach_set('co', (np.c_[v[:, 1], -v[:, 0] + 1.6 * fall, v[:, 2] + 0.6 * fall] * SCALE).ravel())
        o.data.update()


rad = math.radians
F = [('run', i / 12, 0) for i in range(12)] + [('run', i / 12, 40) for i in range(12)] + [('attack', k, 0) for k in (0.3, 0.5, 0.6, 0.65, 0.75, 0.85)] + [('die', k, 40) for k in (0.86, 0.89, 0.92, 0.945, 0.97, 1)]
wd = bpy.data.worlds.new('w')
sc.world = wd
wd.use_nodes = True
nt = wd.node_tree
e = nt.nodes.new('ShaderNodeTexEnvironment')
e.image = bpy.data.images.load(SRC + '/park.exr')
hs = nt.nodes.new('ShaderNodeHueSaturation')
hs.inputs['Saturation'].default_value = 0.35
nt.links.new(e.outputs[0], hs.inputs['Color'])
nt.links.new(hs.outputs[0], nt.nodes['Background'].inputs[0])
nt.nodes['Background'].inputs[1].default_value = 0.8
for loc, en, col in (((-1.1, -1.5, 1.9), 130, (1, 0.96, 0.9)), ((1.5, 0.9, 1.4), 150, (0.86, 0.92, 1)), ((-1.3, 1, 1.2), 90, (0.9, 0.94, 1)), ((0.6, -1.8, 0.5), 25, (0.97, 0.98, 1))):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy = en * S * S / 2
    l.size = S * 0.5
    l.color = col
    o = bpy.data.objects.new('l', l)
    sc.collection.objects.link(o)
    o.location = Vector(loc) * S
    o.rotation_euler = (Vector((0, 0, 0.8)) - o.location).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
sc.collection.objects.link(cam)
sc.camera = cam
aim = Vector((0, 0, 0.8))
cam.location = (0, -6, 1.4)
cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.sensor_fit = 'VERTICAL'
cam.data.angle_y = 2 * math.atan(S / 2 / (aim - cam.location).length)
sc.render.engine = 'CYCLES'
sc.cycles.samples = 48
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.render.film_transparent = True
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.4
sc.render.resolution_x = sc.render.resolution_y = RES
sc.render.image_settings.color_mode = 'RGBA'
from bpy_extras.object_utils import world_to_camera_view as wc

bpy.context.view_layer.update()
print('FOOT', round(1 - wc(sc, cam, Vector()).y, 4))
for i in map(int, lst.split(',')):
    anim, k, yaw = F[i]
    pose(anim, k, max(0, i - 30) / 5)  # πέφτοντας γέρνει μπροστά, και κρατιέται μέσα στο καρέ
    root.rotation_euler.z = rad(yaw)
    sc.render.filepath = f'{out}/monster-{i:02d}.png'
    bpy.ops.render.render(write_still=True)
