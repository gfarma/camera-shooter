# Λύκος και σκύλος: python animal.py <wolf|shep> <φάκελος> <καρέ, π.χ. 0,1,2>
# Τρέξιμο από μπροστά (0-7) και από το πλάι (8-15), δάγκωμα (16-19), πτώση (20-23). Γούνα με τρίχες στα χρώματα της υφής.
import bpy, sys, math, os
from mathutils import Matrix, Vector

kind, out, lst = sys.argv[1:4]
SRC = os.environ['FOES_SRC']
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
rad = math.radians
FAT = float(os.environ.get('FAT', '.0006'))
ZOOM = os.environ.get('ZOOM')
root = bpy.data.objects.new('root', None)
sc.collection.objects.link(root)
C = {
    'wolf': dict(f='wolf', tex='animal_wolf_grey_eye.png', h=0.98, fur=0.02, att=(0.2, 0.38, 0.5, 0.7)),
    'shep': dict(f='wolf', tex='animal_wolf_eye.png', h=0.8, fur=0.013, att=(0.2, 0.38, 0.5, 0.7)),
}[kind]
acts = {}
NAME = {'wolf': 'wolf', 'shep': 'dog'}[kind]


def load(n):
    old = set(bpy.data.actions)
    oo = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/{C["f"]}_{n}.glb')
    acts[n] = next(a for a in bpy.data.actions if a not in old)
    return [o for o in sc.objects if o not in oo]


objs = load('run')
for n in ('attack', 'death'):
    for o in load(n):
        bpy.data.objects.remove(o)
for o in list(objs):
    if o.name.startswith('Icosphere'):
        objs.remove(o)
        bpy.data.objects.remove(o)
arm = next(o for o in objs if o.type == 'ARMATURE')
body = next(o for o in objs if o.type == 'MESH')
if arm.animation_data:
    for t in arm.animation_data.nla_tracks:
        t.mute = True


def pose(c, k):
    a = acts[c]
    arm.animation_data.action = a
    if a.slots:
        arm.animation_data.action_slot = a.slots[0]
    f0, f1 = a.frame_range
    f = f0 + (f1 - f0) * k
    sc.frame_set(int(f), subframe=f % 1)


def size():
    dg = bpy.context.evaluated_depsgraph_get()
    e = body.evaluated_get(dg)
    m = e.to_mesh()
    p = [e.matrix_world @ v.co for v in m.vertices]
    return Vector(map(min, *p)), Vector(map(max, *p))


pose('attack', 0)
bpy.context.view_layer.update()
lo, hi = size()
print('RAW', lo, hi)
s = C['h'] / (hi - lo).z
fix = Matrix.Scale(s, 4) @ Matrix.Translation(-Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)))
for o in [o for o in objs if o.parent is None]:
    m = fix @ o.matrix_world
    o.parent = root
    o.matrix_world = m
bpy.context.view_layer.update()
print('SCALE', body.matrix_world.to_scale(), body.matrix_world.to_euler())
img = bpy.data.images.load(f'{SRC}/{C["tex"]}')


def tex(nt, gamma, sat, mul):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    h = nt.nodes.new('ShaderNodeHueSaturation')
    h.inputs['Saturation'].default_value = sat
    h.inputs['Value'].default_value = mul
    g = nt.nodes.new('ShaderNodeGamma')
    g.inputs[1].default_value = gamma
    nt.links.new(t.outputs[0], g.inputs[0])
    nt.links.new(g.outputs[0], h.inputs['Color'])
    u = nt.nodes.new('ShaderNodeUVMap')
    u.uv_map = body.data.uv_layers[0].name
    nt.links.new(u.outputs[0], t.inputs[0])
    return h.outputs[0]


G = {'wolf': (1.2, 0.8, 0.62), 'shep': (1.45, 0.85, 0.6)}[kind]
skin = bpy.data.materials.new('skin')
skin.use_nodes = True
nt = skin.node_tree
p = nt.nodes['Principled BSDF']
nt.links.new(tex(nt, *G), p.inputs['Base Color'])
p.inputs['Roughness'].default_value = 0.6
hair = bpy.data.materials.new('hair')
hair.use_nodes = True
nt = hair.node_tree
hb = nt.nodes['Principled BSDF']
hb.inputs['Roughness'].default_value = 0.55
hb.inputs['Specular IOR Level'].default_value = 0.25
nt.links.new(tex(nt, *G), hb.inputs['Base Color'])
body.data.materials.clear()
body.data.materials.append(skin)
body.data.materials.append(hair)
for q in body.data.polygons:
    q.use_smooth = True
    q.material_index = 0
w = body.modifiers.new('w', 'WELD')
w.merge_threshold = 1e-5
body.modifiers.move(len(body.modifiers) - 1, 0)
sb = body.modifiers.new('s', 'SUBSURF')
sb.levels = sb.render_levels = 2
SH = ('Head', 'Jaw', 'ear', 'tonge', 'Toe', 'Leg3', 'Leg2')
sh = {g.index for g in body.vertex_groups if any(x in g.name for x in SH)}
none = {g.index for g in body.vertex_groups if any(x in g.name for x in ('Jaw', 'tonge'))}
L = body.vertex_groups.new(name='long')
for v in body.data.vertices:
    a = min(1, sum(g.weight for g in v.groups if g.group in sh))
    L.add([v.index], 1 - 0.8 * a, 'REPLACE')
D = body.vertex_groups.new(name='dens')
for v in body.data.vertices:
    D.add([v.index], max(0, 1 - 1.3 * sum(g.weight for g in v.groups if g.group in none)), 'REPLACE')
bpy.context.view_layer.objects.active = body
ps = body.modifiers.new('fur', 'PARTICLE_SYSTEM').particle_system
st = ps.settings
st.type = 'HAIR'
st.use_advanced_hair = True
st.count = 130000
st.hair_step = 3
st.emit_from = 'FACE'
st.use_emit_random = True
st.use_modifier_stack = True
st.hair_length = C['fur']
st.normal_factor = 0.35 * C['fur']
st.object_align_factor = (0, 0.25 * C['fur'], 1.0 * C['fur'])
st.brownian_factor = 0.12 * C['fur']
st.child_type = 'NONE'
st.rendered_child_count = 16
st.child_length = 1
st.roughness_2 = 0.0025
st.roughness_1 = 0.001
st.clump_factor = 0.35
st.radius_scale = FAT
st.root_radius = 1
st.tip_radius = 0.1
st.material = 2
ps.vertex_group_density = 'dens'
ps.vertex_group_length = 'long'
F = [('run', i / 8, 0) for i in range(8)] + [('run', i / 8, 40) for i in range(8)] + [('attack', k, 0) for k in C['att']] + [('death', k, 40) for k in (0.25, 0.5, 0.75, 1)]
wd = bpy.data.worlds.new('w')
sc.world = wd
wd.use_nodes = True
b = wd.node_tree.nodes['Background']
b.inputs[0].default_value = (0.62, 0.67, 0.74, 1)
b.inputs[1].default_value = 0.7
for loc, en, col in (((-1.1, -1.5, 1.9), 110, (1, 0.95, 0.88)), ((1.5, 0.9, 1.4), 90, (0.8, 0.89, 1)), ((0.6, -1.8, 0.5), 18, (0.95, 0.97, 1))):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy = en * 1.5
    l.size = 1
    l.color = col
    o = bpy.data.objects.new('l', l)
    sc.collection.objects.link(o)
    o.location = Vector(loc) * 1.75
    o.rotation_euler = (Vector((0, 0, 0.5)) - o.location).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
sc.collection.objects.link(cam)
sc.camera = cam
aim = Vector((0, 0, 0.52))
cam.location = (0, -4.2, 1.4)
cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.sensor_fit = 'VERTICAL'
cam.data.angle_y = 2 * math.atan(1.75 / 2 / (aim - cam.location).length)
if ZOOM:
    aim = Vector((0, 0, 0.8 if kind == 'wolf' else 0.66))
    cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.angle_y = 0.13
sc.render.engine = 'CYCLES'
sc.cycles.samples = 32
sc.cycles.use_denoising = True
sc.render.film_transparent = True
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.3
sc.render.resolution_x = sc.render.resolution_y = int(os.environ.get('RES', '384'))
sc.render.image_settings.color_mode = 'RGBA'
for i in map(int, lst.split(',')):
    f = F[i]
    pose(f[0], f[1])
    root.rotation_euler.z = rad(f[2])
    root.location.x = -0.12 * min(1, f[1] * 1.5) if f[0] == 'death' else 0
    sc.render.filepath = f'{out}/{NAME}-{i:02d}.png'
    bpy.ops.render.render(write_still=True)
