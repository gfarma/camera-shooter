# Τανκ: python tank.py <φάκελος> <καρέ, π.χ. 0,1,2>
# Από μπροστά (0-3) και υπό γωνία (4-7). Σκάφος και ερπύστριες M113, ο πύργος φτιάχνεται εδώ. Θέλει πρώτα το textures.py.
import bpy, sys, math, os, bmesh
from mathutils import Matrix, Vector

out, lst = sys.argv[1:3]
RES = int(os.environ.get('RES', '720'))
rad = math.radians
D = os.environ['FOES_SRC'] + '/m113/'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def imp(n):
    old = set(sc.objects)
    bpy.ops.wm.obj_import(filepath=D + n + '.obj', forward_axis='Y', up_axis='Z')
    o = [o for o in sc.objects if o not in old]
    b = o[0]
    if len(o) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for x in o:
            x.select_set(True)
        bpy.context.view_layer.objects.active = b
        bpy.ops.object.join()
    return b


T = lambda nt, f: (lambda t: (setattr(t, 'image', bpy.data.images.load(D + f)), setattr(t.image.colorspace_settings, 'name', 'Non-Color'), t)[2])(nt.nodes.new('ShaderNodeTexImage'))


def paint(name, col, maps=None, rough=0.7, metal=0, mud=0.6, camo=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N = nt.nodes.new
    L = nt.links.new
    p = nt.nodes['Principled BSDF']
    geo = N('ShaderNodeTexCoord').outputs['Object']

    def noise(sc_, det=6, a=0.4, b=0.62, r=0.6):
        n = N('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = sc_
        n.inputs['Detail'].default_value = det
        n.inputs['Roughness'].default_value = r
        L(geo, n.inputs['Vector'])
        q = N('ShaderNodeMapRange')
        q.inputs[1].default_value = a
        q.inputs[2].default_value = b
        L(n.outputs[0], q.inputs[0])
        return q.outputs[0]

    def mix(f, a, b, mode='MIX'):
        x = N('ShaderNodeMix')
        x.data_type = 'RGBA'
        x.blend_type = mode
        L(f, x.inputs[0]) if not isinstance(f, float) else setattr(x.inputs[0], 'default_value', f)
        for s, v in ((6, a), (7, b)):
            if isinstance(v, tuple):
                x.inputs[s].default_value = (*v, 1)
            else:
                L(v, x.inputs[s])
        return x.outputs[2]

    c = col
    if camo:
        c = mix(noise(0.75, 3, 0.50, 0.52, 0.45), c, camo[0])
        c = mix(noise(1.05, 3, 0.57, 0.59, 0.45), c, camo[1])
    c = mix(noise(3, 8, 0.35, 0.75), c, tuple(v * 0.55 for v in col))
    dust = (0.085, 0.068, 0.043)
    c = mix(noise(9, 10, 0.55, 0.85, 0.7), c, dust)
    # βρωμιά στις γωνίες
    ao = N('ShaderNodeAmbientOcclusion')
    ao.inputs['Distance'].default_value = 0.18
    r = N('ShaderNodeMapRange')
    r.inputs[1].default_value = 0.35
    r.inputs[2].default_value = 0.95
    r.inputs[3].default_value = 0.75
    r.inputs[4].default_value = 0
    L(ao.outputs['AO'], r.inputs[0])
    c = mix(r.outputs[0], c, (0.018, 0.016, 0.012))
    g = N('ShaderNodeNewGeometry')
    z = N('ShaderNodeSeparateXYZ')
    L(g.outputs['Position'], z.inputs[0])
    zz = N('ShaderNodeMapRange')
    zz.inputs[1].default_value = 1.25
    zz.inputs[2].default_value = 0.1
    zz.inputs[3].default_value = 0
    zz.inputs[4].default_value = 1
    L(z.outputs[2], zz.inputs[0])
    mm = N('ShaderNodeMath')
    mm.operation = 'MULTIPLY'
    L(zz.outputs[0], mm.inputs[0])
    L(noise(5, 9, 0.35, 0.6, 0.7), mm.inputs[1])
    m2 = N('ShaderNodeMath')
    m2.operation = 'MULTIPLY'
    L(mm.outputs[0], m2.inputs[0])
    m2.inputs[1].default_value = mud
    c = mix(m2.outputs[0], c, (0.085, 0.06, 0.036))
    L(c, p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    b = N('ShaderNodeBump')
    b.inputs['Strength'].default_value = 0.25
    b.inputs['Distance'].default_value = 0.01
    n = N('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 40
    n.inputs['Detail'].default_value = 6
    L(geo, n.inputs['Vector'])
    L(n.outputs[0], b.inputs['Height'])
    if maps:
        t = T(nt, 'clean_Normal.png' if 'Hull' in maps else maps + '_Normal.png')
        nm = N('ShaderNodeNormalMap')
        nm.inputs[0].default_value = 1.4
        L(t.outputs[0], nm.inputs['Color'])
        L(nm.outputs[0], b.inputs['Normal'])
        t = T(nt, maps + '_Roughness.png')
        q = N('ShaderNodeMapRange')
        q.inputs[3].default_value = 0.4
        q.inputs[4].default_value = 0.95
        L(t.outputs[0], q.inputs[0])
        L(q.outputs[0], p.inputs['Roughness'])
    L(b.outputs[0], p.inputs['Normal'])
    return m


OL = (0.036, 0.042, 0.02)
CA = ((0.012, 0.012, 0.011), (0.062, 0.04, 0.02))
H = 'M113_Texturing_M113_Hull'
R = 'M113_Texturing_Roller_Idler_Sprocket_Track'
hull = paint('hull', OL, H, camo=CA)
tur = paint('tur', OL, None, camo=CA, mud=0.1)
trk = paint('trk', (0.035, 0.032, 0.028), R, rough=0.55, metal=0.5, mud=0.75)
whl = paint('whl', OL, R, mud=0.8)
dark = paint('dark', (0.012, 0.012, 0.012), None, rough=0.45, metal=0.6, mud=0.1)
veh = bpy.data.objects.new('veh', None)
sc.collection.objects.link(veh)


def put(o, m, sm=True):
    o.data.materials.clear()
    o.data.materials.append(m)
    o.parent = veh
    for p in o.data.polygons:
        p.material_index = 0
        p.use_smooth = sm
    if sm:
        o.modifiers.new('e', 'EDGE_SPLIT').split_angle = rad(35)
    return o


ch = put(imp('Chassis'), hull)
src = {}
for n in ('TrackShoeSinglePin', 'Roller_L', 'Roller_R', 'SprocketSinglePin_L', 'SprocketSinglePin_R', 'Idler_L', 'Idler_R'):
    o = imp(n)
    put(o, trk if 'Track' in n or 'Sprocket' in n else whl)
    P = [v.co for v in o.data.vertices]
    print('PART', n, [round(x, 3) for x in (*map(min, *P), *map(max, *P))])
    src[n] = o
    o.hide_render = True


def inst(n, x, y, z, ry=0):
    o = src[n].copy()
    o.data = src[n].data
    sc.collection.objects.link(o)
    o.hide_render = False
    o.location = (x, y, z)
    o.rotation_euler = (0, ry, 0)
    return o


TY = 1.0795
XW = [-0.86, -1.52, -2.19, -2.86, -3.52]
ZW = -0.33
RW = 0.305
spin = []
for s, y in (('L', TY), ('R', -TY)):
    spin.append(inst('SprocketSinglePin_' + s, 0, y, 0))
    spin.append(inst('Idler_' + s, -3.95, y, -0.12))
    for x in XW:
        spin.append(inst('Roller_' + s, x, y, ZW))
# η ερπύστρια τυλίγει τους τροχούς
circ = [(0, 0, 0.25)] + [(x, ZW, RW) for x in XW] + [(-3.95, -0.12, 0.255)]
pts = [(x + (r + 0.035) * math.cos(t), z + (r + 0.035) * math.sin(t)) for x, z, r in circ for t in [k * math.pi / 90 for k in range(180)]]
pts = sorted(set(pts))
cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def half(P):
    h = []
    for p in P:
        while len(h) > 1 and cr(h[-2], h[-1], p) <= 0:
            h.pop()
        h.append(p)
    return h[:-1]


loop = half(pts) + half(pts[::-1])
loop.append(loop[0])
seg = [math.dist(a, b) for a, b in zip(loop, loop[1:])]
tot = sum(seg)
NS = round(tot / 0.154)
print('TRACK', tot, NS)


def along(d):
    d %= tot
    for a, b, l in zip(loop, loop[1:], seg):
        if d <= l:
            k = d / l
            return a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k
        d -= l
    return loop[0]


shoes = [(inst('TrackShoeSinglePin', 0, y, 0), i) for y in (TY, -TY) for i in range(NS)]


def roll(k):
    p = tot / NS
    for o, i in shoes:
        a = along((i - k - 0.5) * p)
        b = along((i - k + 0.5) * p)
        o.location.x = (a[0] + b[0]) / 2
        o.location.z = (a[1] + b[1]) / 2
        o.rotation_euler = (0, math.atan2(-(b[1] - a[1]), b[0] - a[0]), 0)
    for o in spin:
        o.rotation_euler = (0, -k * p / 0.3, 0)


# πύργος: κανόνι, καπνογόνα, σκοπευτικά
turret = bpy.data.objects.new('turret', None)
sc.collection.objects.link(turret)
turret.parent = veh
TC = Vector((-1.75, 0, 1.86))
turret.location = TC
turret.scale = (1.3, 1.3, 1.2)


def prism(low, high, z0, z1, m, bev=0.02, par=turret):
    me = bpy.data.meshes.new('p')
    n = len(low)
    me.from_pydata([(*p, z0) for p in low] + [(*p, z1) for p in high], [], [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])
    o = bpy.data.objects.new('p', me)
    sc.collection.objects.link(o)
    me.materials.append(m)
    o.parent = par
    b = o.modifiers.new('b', 'BEVEL')
    b.width = bev
    b.segments = 2
    return o


def box(c, s, m, bev=0.012, rot=(0, 0, 0)):
    x, y = s[0] / 2, s[1] / 2
    o = prism([(-x, -y), (x, -y), (x, y), (-x, y)], [(-x, -y), (x, -y), (x, y), (-x, y)], -s[2] / 2, s[2] / 2, m, bev)
    o.location = c
    o.rotation_euler = rot
    return o


def cyl(c, r, l, m, rot=(0, math.pi / 2, 0), r2=None, seg=32, hole=False):
    bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r, radius2=r2 or r, depth=l)
    o = bpy.context.object
    o.location = c
    o.rotation_euler = rot
    o.data.materials.append(m)
    o.parent = turret
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    b = o.modifiers.new('b', 'BEVEL')
    b.width = min(0.01, r * 0.2)
    b.segments = 2
    b.limit_method = 'ANGLE'
    return o


cyl((0, 0, 0.02), 0.86, 0.1, tur, (0, 0, 0), seg=64)
low = [(1.05, -0.42), (1.05, 0.42), (0.55, 0.93), (-0.75, 0.93), (-1.15, 0.62), (-1.15, -0.62), (-0.75, -0.93), (0.55, -0.93)]
high = [(0.62, -0.36), (0.62, 0.36), (0.32, 0.66), (-0.7, 0.68), (-1.02, 0.5), (-1.02, -0.5), (-0.7, -0.68), (0.32, -0.66)]
prism(low, high, 0.06, 0.56, tur, 0.025)
box((1.0, 0, 0.32), (0.42, 0.5, 0.36), tur, 0.04)
cyl((1.28, 0, 0.32), 0.13, 0.22, tur, r2=0.10)
cyl((1.75, 0, 0.32), 0.115, 0.85, tur, r2=0.10)
cyl((2.55, 0, 0.32), 0.085, 1.1, tur, r2=0.078)
cyl((3.16, 0, 0.32), 0.125, 0.3, dark)
cyl((2.2, 0, 0.32), 0.125, 0.3, tur)
cyl((3.305, 0, 0.32), 0.075, 0.03, paint('hole', (0.001, 0.001, 0.001), mud=0.0), seg=24)
cyl((1.35, -0.2, 0.36), 0.022, 0.55, dark)
for i in range(3):
    box((3.11 + i * 0.05, 0, 0.32), (0.02, 0.27, 0.08), dark, 0.003)
cyl((-0.25, 0.32, 0.62), 0.3, 0.12, tur, (0, 0, 0), seg=48)
cyl((-0.25, 0.32, 0.70), 0.25, 0.05, tur, (0, 0, 0), r2=0.2, seg=48)
for a in range(0, 360, 45):
    t = rad(a)
    box((-0.25 + 0.29 * math.cos(t), 0.32 + 0.29 * math.sin(t), 0.68), (0.05, 0.13, 0.07), dark, 0.008, (0, 0, t))
cyl((-0.3, -0.34, 0.6), 0.26, 0.05, tur, (0, 0, 0), seg=48)
box((0.32, -0.42, 0.68), (0.26, 0.26, 0.24), tur, 0.02)
box((0.455, -0.42, 0.69), (0.02, 0.19, 0.14), dark, 0.004)
for s in (1, -1):
    for i in range(4):
        cyl((0.52 - 0.02 * i, s * (0.72 + 0.09 * (i % 2)), 0.30 + 0.11 * (i // 2)), 0.042, 0.26, dark, (0, rad(62), s * rad(28)))
    box((0.1, s * 0.92, 0.30), (0.7, 0.05, 0.24), tur, 0.012, (s * rad(28), 0, 0))
box((-1.28, 0, 0.34), (0.34, 1.15, 0.3), tur, 0.03)
for i in range(5):
    box((-1.47, -0.48 + i * 0.24, 0.34), (0.02, 0.03, 0.32), dark, 0.004)
cyl((-0.85, 0.55, 1.0), 0.008, 0.9, dark, (0, 0, 0))
cyl((-0.85, -0.5, 1.0), 0.008, 0.9, dark, (0, 0, 0))
# πολυβόλο
box((0.12, 0.32, 0.86), (0.5, 0.07, 0.1), dark, 0.01)
cyl((0.62, 0.32, 0.87), 0.018, 0.6, dark)
box((0.1, 0.42, 0.84), (0.18, 0.12, 0.16), tur, 0.01)
cyl((0.05, 0.32, 0.77), 0.02, 0.16, dark, (0, 0, 0))
# φώτα
for s in (1, -1):
    o = cyl((0, 0, 0), 0.085, 0.1, dark)
    o.parent = veh
    o.location = (0.02, s * 0.93, 1.02)
    g = bpy.data.materials.new('lamp')
    g.use_nodes = True
    q = g.node_tree.nodes['Principled BSDF']
    q.inputs['Base Color'].default_value = (0.5, 0.5, 0.45, 1)
    q.inputs['Roughness'].default_value = 0.08
    q.inputs['Metallic'].default_value = 0.9
    o = cyl((0, 0, 0), 0.07, 0.02, g)
    o.parent = veh
    o.location = (0.08, s * 0.93, 1.02)
box2 = box((0, 0, 0), (0.03, 1.6, 0.55), dark, 0.005)
box2.parent = veh
box2.location = (-0.16, 0, 1.12)
box2.rotation_euler = (0, rad(-28), 0)
bpy.context.view_layer.update()
# ύψος εδάφους
gz = min(p[1] for p in loop) - 0.05
piv = bpy.data.objects.new('piv', None)
sc.collection.objects.link(piv)
veh.parent = piv
SC = float(os.environ.get('SC', '.68'))
# μπροστά (+X) προς την κάμερα (-Y)
base = Matrix.Scale(SC, 4) @ Matrix.Rotation(-math.pi / 2, 4, 'Z') @ Matrix.Translation((2.1, 0, -gz))
veh.matrix_world = base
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
S = 3.2
for loc, en, col in (((-1.1, -1.5, 1.9), 150, (1, 0.94, 0.84)), ((1.5, 0.5, 1.5), 130, (0.8, 0.89, 1)), ((-1, 1.2, 1.4), 90, (0.9, 0.95, 1)), ((0.6, -1.8, 0.5), 30, (0.95, 0.97, 1))):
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
aim = Vector((0, 0, 1.08))
cam.location = (0, -16, 1.4)
cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.sensor_fit = 'VERTICAL'
cam.data.angle_y = 2 * math.atan(S / 2 / (aim - cam.location).length)
sc.render.engine = 'CYCLES'
sc.cycles.samples = 40
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.render.film_transparent = True
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.5
sc.render.resolution_x = RES * 6 // 5
sc.render.resolution_y = RES
sc.render.image_settings.color_mode = 'RGBA'
from bpy_extras.object_utils import world_to_camera_view as wc

F = [(i / 4, 0) for i in range(4)] + [(i / 4, 20) for i in range(4)]
for i in map(int, lst.split(',')):
    k, yaw = F[i]
    roll(k)
    piv.rotation_euler.z = rad(yaw)
    turret.rotation_euler.z = rad(-yaw - 5)
    bpy.context.view_layer.update()
    q = wc(sc, cam, turret.matrix_world @ Vector((3.3, 0, 0.32)))
    g = wc(sc, cam, Vector())
    print('GUN', i, round((q.x - 0.5) * S * 1.2, 3), round((q.y - g.y) * S, 3), 'FOOT', round(1 - g.y, 4))
    sc.render.filepath = f'{out}/tank-{i:02d}.png'
    bpy.ops.render.render(write_still=True)
