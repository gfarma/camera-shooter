# Τρομοκράτης: python soldier.py <φάκελος> <καρέ, π.χ. 0,1,2>
# Περπάτημα (0-11), σημάδεμα (12), κλότσημα (13), πτώση (14-19). Θέλει πρώτα το textures.py.
import bpy, sys, math, os
from mathutils import Matrix, Vector, Quaternion

out, lst = sys.argv[1:3]
ZOOM = os.environ.get('ZOOM')
RES = int(os.environ.get('RES', '640'))
rad = math.radians
SRC = os.environ['FOES_SRC']
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.fbx(filepath=SRC + '/soldier/Export/Military_Male_01.fbx')
arm = bpy.data.objects['Bip01']
body = next(o for o in sc.objects if o.type == 'MESH')
arm.animation_data_clear()


def T(nt, f, cs='sRGB'):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(f)
    t.image.colorspace_settings.name = cs
    return t


# χωρίς κράνος, γυαλιά, ακουστικά και μαχαίρι: μένει η κουκούλα
import bmesh

bm = bmesh.new()
bm.from_mesh(body.data)
names = [s.material.name.split('_', 1)[1] for s in body.material_slots]
height = lambda v: (body.matrix_world @ v.co).z


def island(f):  # όσα τρίγωνα ενώνονται με αυτό
    seen, todo = {f}, [f]
    while todo:
        for e in todo.pop().edges:
            new = [g for g in e.link_faces if g not in seen]
            seen.update(new)
            todo += new
    return seen


head = {f for f in bm.faces if names[f.material_index] == 'head'}
goggles = set()
while head:
    part = island(head.pop())
    head -= part
    if min(height(v) for f in part for v in f.verts) > 1.72:
        goggles |= part


def extra(f):
    name = names[f.material_index]
    return f in goggles or name in ('helmet', 'combat_knife') or (name == 'equipment' and height(f.verts[0]) > 1.5)


off = [f for f in bm.faces if extra(f)]
bmesh.ops.delete(bm, geom=off, context='FACES')
bm.to_mesh(body.data)
for s in body.material_slots:
    n = s.material.name.split('_', 1)[1]
    m = bpy.data.materials.new(n)
    m.use_nodes = True
    s.material = m
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    D = SRC + '/soldier/Textures/sm002_' + n
    if n in ('helmet', 'combat_knife'):
        continue
    c = T(nt, f'{SRC}/m_{n}.png')
    nt.links.new(c.outputs[0], p.inputs['Base Color'])
    q = T(nt, D + '_normal.tga', 'Non-Color')
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.inputs[0].default_value = 1.3
    nt.links.new(q.outputs[0], nm.inputs['Color'])
    nt.links.new(nm.outputs[0], p.inputs['Normal'])
    p.inputs['Roughness'].default_value = {'head': 0.75, 'helmet': 0.7, 'body': 0.85, 'equipment': 0.6}.get(n, 0.4)
    p.inputs['Specular IOR Level'].default_value = 0.3
for p in body.data.polygons:
    p.use_smooth = True
rest = {}
W = arm.matrix_world.copy()
pb = arm.pose.bones
for b in pb:
    b.rotation_mode = 'QUATERNION'
    b.matrix_basis = Matrix()
bpy.context.view_layer.update()
N = lambda n: 'Bip01 ' + n
at = lambda n: W @ pb[N(n)].matrix @ Vector()
restR = {n: (W @ pb[N(n)].matrix).to_quaternion() for n in ('L Foot', 'R Foot')}
up = bpy.context.view_layer.update


def spin(n, q):
    h = at(n)
    pb[N(n)].matrix = W.inverted() @ Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ (W @ pb[N(n)].matrix)
    up()


def reach(a, b, c, goal, pole):
    A = at(a)
    l1 = (at(b) - A).length
    l2 = (at(c) - at(b)).length
    d = goal - A
    L = min(d.length, (l1 + l2) * 0.999)
    u = d.normalized()
    x = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    side = (pole - A) - u * (pole - A).dot(u)
    E = A + u * x + side.normalized() * math.sqrt(max(0, l1 * l1 - x * x))
    spin(a, (at(b) - A).rotation_difference(E - A))
    spin(b, (at(c) - at(b)).rotation_difference(A + u * L - at(b)))


# το τουφέκι του παιχνιδιού, χωρίς τα χέρια
old = set(sc.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../models/rifle.glb'))
new = [o for o in sc.objects if o not in old]
up()
gun = bpy.data.objects.new('gun', None)
sc.collection.objects.link(gun)
K = 0.41
fix = Matrix.Scale(K, 4) @ Matrix.Translation(-Vector((0, 0.03, 0.10)))
for o in new:
    if o.type == 'MESH' and o.data.materials and o.data.materials[0].name in ('carbine', 'lens'):
        m = fix @ o.matrix_world
        o.parent = None
        for md in list(o.modifiers):
            o.modifiers.remove(md)
        o.parent = gun
        o.matrix_world = m
for o in new:
    if o.parent is not gun:
        bpy.data.objects.remove(o)


def pose(lean, step=None, kick=0, drop=0):
    for b in pb:
        b.matrix_basis = Matrix()
    gun.matrix_world = Matrix()
    up()
    dz = -0.075 - (0.02 * abs(math.sin(2 * math.pi * step)) if step is not None else 0)
    P = pb[N('Pelvis')]
    P.matrix = W.inverted() @ Matrix.Translation((0, 0, dz)) @ W @ P.matrix
    up()
    Y = Quaternion((0, 0, 1), rad(-24))
    spin('Pelvis', Y)
    spin('Spine', Quaternion((1, 0, 0), rad(4 + lean * 0.5)))
    spin('Spine2', Quaternion((1, 0, 0), rad(6 + lean * 0.5)))
    spin('Neck', Quaternion((0, 0, 1), rad(19)) @ Quaternion((1, 0, 0), rad(-2)))
    spin('Head', Quaternion((0, 1, 0), rad(8)) @ Quaternion((1, 0, 0), rad(-2)))
    for s, g in (('L', 1), ('R', -1)):
        f = Vector((0.16 * g, -0.13 * g, 0.1))
        pitch = 0
        if step is not None:
            ph = 2 * math.pi * (step + (0 if g > 0 else 0.5))
            f = Vector((0.10 * g, -0.27 * math.cos(ph) * -1, 0.1 + 0.13 * max(0, math.sin(ph))))
            pitch = 22 * math.sin(ph) if math.sin(ph) > 0 else 0
        reach(f'{s} Thigh', f'{s} Calf', f'{s} Foot', f, f + Vector((0.1 * g, -3, 0.5)))
        m = W @ pb[N(s + ' Foot')].matrix
        q = Quaternion((1, 0, 0), rad(pitch)) @ Quaternion((0, 0, 1), rad(-8 if g > 0 else -26)) @ restR[s + ' Foot']
        pb[N(s + ' Foot')].matrix = W.inverted() @ Matrix.Translation(m.translation) @ q.to_matrix().to_4x4() @ Matrix.Scale(m.to_scale().x, 4)
        up()
    G = Vector((-0.075 - 0.07 * drop, -0.30 + kick + 0.13 * drop, 1.42 - 0.30 * drop + (-0.02 if step is not None else 0)))
    R = Matrix.Rotation(rad(62 * drop), 3, 'Z') @ Matrix.Rotation(rad(14 * drop), 3, 'X')
    gun.matrix_world = Matrix.Translation(G) @ R.to_4x4() @ Matrix.Rotation(rad(-1 - kick * 60), 4, 'X') @ Matrix.Rotation(rad(2), 4, 'Z')
    reach('R UpperArm', 'R Forearm', 'R Hand', G + R @ Vector((-0.025, 0.085, -0.0)), Vector((-0.65, 0.0, 0.85)))
    reach('L UpperArm', 'L Forearm', 'L Hand', G + R @ Vector((0.045, -0.19, 0.0)), Vector((0.45, -0.25, 0.6)))
    for s, d in (('R', Vector((0.25, -0.75, -0.45))), ('L', Vector((-0.35, -0.75, 0.25)))):
        h = at(s + ' Finger2') - at(s + ' Hand')
        spin(s + ' Hand', h.rotation_difference(R @ d))
        pn = (at(s + ' Finger1') - at(s + ' Finger4')).normalized()
        for f in '1234':
            if s == 'R' and f == '1':
                continue
            for j in ('', '1', '2'):
                spin(f'{s} Finger{f}{j}', Quaternion(pn, rad(CURL[s])))


CURL = {'R': float(os.environ.get('CR', '-45')), 'L': float(os.environ.get('CL', '45'))}
root = bpy.data.objects.new('root', None)
sc.collection.objects.link(root)
frames = [(0, i / 12, 0, 0) for i in range(12)] + [(0, None, 0, 0), (-6, None, 0.05, 0), (-20, None, 0.02, 6), (-24, None, 0.02, 18), (-26, None, 0.02, 36), (-24, None, 0, 58), (-16, None, 0, 82), (-10, None, 0, 90)]
up()
arm.parent = root
arm.matrix_parent_inverse = Matrix()
gun.parent = root
wd = bpy.data.worlds.new('w')
sc.world = wd
wd.use_nodes = True
nt = wd.node_tree
e = nt.nodes.new('ShaderNodeTexEnvironment')
e.image = bpy.data.images.load(os.environ['FOES_SRC'] + '/park.exr')
hs = nt.nodes.new('ShaderNodeHueSaturation')
hs.inputs['Saturation'].default_value = 0.35
nt.links.new(e.outputs[0], hs.inputs['Color'])
nt.links.new(hs.outputs[0], nt.nodes['Background'].inputs[0])
nt.nodes['Background'].inputs[1].default_value = 0.8
S = 2.15
for loc, en, col in (((-1.1, -1.5, 1.9), 150, (1, 0.95, 0.86)), ((1.5, 0.9, 1.4), 150, (0.8, 0.89, 1)), ((-1.3, 1, 1.2), 90, (0.9, 0.94, 1)), ((0.6, -1.8, 0.5), 25, (0.95, 0.97, 1))):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy = en * S * S / 2
    l.size = S * 0.5
    l.color = col
    o = bpy.data.objects.new('l', l)
    sc.collection.objects.link(o)
    o.location = Vector(loc) * S
    o.rotation_euler = (Vector((0, 0, 0.9)) - o.location).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
sc.collection.objects.link(cam)
sc.camera = cam
aim = Vector((0, 0, 1.35 if ZOOM else 0.93))
cam.location = (0, -5, 1.4)
cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.sensor_fit = 'VERTICAL'
cam.data.angle_y = 2 * math.atan((1.0 if ZOOM else S) / 2 / (aim - cam.location).length)
sc.render.engine = 'CYCLES'
sc.cycles.samples = 48
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.render.film_transparent = True
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.5
sc.render.resolution_x = RES * 3 // 4
sc.render.resolution_y = RES
sc.render.image_settings.color_mode = 'RGBA'
from bpy_extras.object_utils import world_to_camera_view as wc

up()
print('FOOT', round(1 - wc(sc, cam, Vector()).y, 4))
for i in map(int, lst.split(',')):
    f = frames[i]
    root.matrix_world = Matrix()
    up()
    pose(*f[:3], {15: 0.3, 16: 0.6, 17: 0.9, 18: 1, 19: 1}.get(i, 0))
    print('MUZZLE', i, [round(x, 2) for x in gun.matrix_world @ (fix @ Vector((0, -1.3, 0.33)))])
    root.rotation_euler = (rad(-f[3]), 0, rad(f[3] * 0.2))
    root.location = (0.12 * math.sin(rad(f[3])), 0, 0.12 * math.sin(rad(f[3])))
    sc.render.filepath = f'{out}/gunman-{i:02d}.png'
    bpy.ops.render.render(write_still=True)
