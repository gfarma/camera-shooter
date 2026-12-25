# Κουτί ζωής, αλεξίπτωτο και κάλυκες: python props.py <box|chute|shells> <φάκελος>. Όλα φτιάχνονται εδώ, χωρίς ξένα μοντέλα.
# FOES_SRC: ο φάκελος με το lobby.exr (Poly Haven, CC0, από το πακέτο @pmndrs/assets του npm).
import bpy, sys, os, math
from mathutils import Vector

what, out = sys.argv[1:3]
rad = math.radians
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def mat(name, col, rough=0.5, metal=0.0, wear=None, bump=0.0, scale=6.0, trans=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes.new, nt.links.new
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*col, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    t = N('ShaderNodeTexCoord')

    def noise(s, d=8, r=0.6):
        n = N('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = s, d, r
        L(t.outputs['Object'], n.inputs['Vector'])
        return n.outputs[0]

    def ramp(v, a, b, c=0.0, d=1.0):
        q = N('ShaderNodeMapRange')
        for i, x in enumerate((a, b, c, d)):
            q.inputs[i + 1].default_value = x
        L(v, q.inputs[0])
        return q.outputs[0]

    def mix(f, a, b):
        x = N('ShaderNodeMix')
        x.data_type = 'RGBA'
        L(f, x.inputs[0])
        for i, v in ((6, a), (7, b)):
            if isinstance(v, tuple):
                x.inputs[i].default_value = (*v, 1)
            else:
                L(v, x.inputs[i])
        return x.outputs[2]

    if wear:  # βρωμιά, σκόνη και γδαρμένες ακμές
        c = mix(ramp(noise(scale), 0.35, 0.7), col, tuple(v * 0.6 for v in col))
        ao = N('ShaderNodeAmbientOcclusion')
        ao.inputs['Distance'].default_value = 0.05
        c = mix(ramp(ao.outputs['AO'], 0.4, 0.95, 0.8, 0), c, (0.015, 0.013, 0.01))
        c = mix(ramp(noise(scale * 2.5, 10, 0.7), 0.56, 0.75, 0, 0.55), c, (0.2, 0.17, 0.12))
        g = N('ShaderNodeNewGeometry')
        e = N('ShaderNodeMath')
        e.operation = 'MULTIPLY'
        L(ramp(g.outputs['Pointiness'], 0.52, 0.6), e.inputs[0])
        L(ramp(noise(scale * 4, 6), 0.42, 0.6), e.inputs[1])
        c = mix(e.outputs[0], c, wear)
        L(c, p.inputs['Base Color'])
        L(ramp(noise(scale * 3), 0.3, 0.7, rough - 0.12, rough + 0.15), p.inputs['Roughness'])
    if bump:
        b = N('ShaderNodeBump')
        b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = bump, 0.01
        L(noise(scale * 9, 5), b.inputs['Height'])
        L(b.outputs[0], p.inputs['Normal'])
    if trans:
        tr = N('ShaderNodeBsdfTranslucent')
        tr.inputs[0].default_value = (*col, 1)
        ms = N('ShaderNodeMixShader')
        ms.inputs[0].default_value = trans
        L(p.outputs[0], ms.inputs[1])
        L(tr.outputs[0], ms.inputs[2])
        L(ms.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    return m


def box(c, s, m, bev=0.01, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c, rotation=rot)
    o = bpy.context.object
    o.scale = s
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments = bev, 4
    for q in o.data.polygons:
        q.use_smooth = True
    return o


def cyl(c, r, l, m, rot=(0, 0, 0), bev=0.004, seg=48):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=l, location=c, rotation=rot, vertices=seg)
    o = bpy.context.object
    o.data.materials.append(m)
    if bev:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method = bev, 3, 'ANGLE'
    return o


def tube(points, r, m):
    cu = bpy.data.curves.new('t', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    s = cu.splines.new('POLY')
    s.points.add(len(points) - 1)
    for q, p in zip(s.points, points):
        q.co = (*p, 1)
    o = bpy.data.objects.new('t', cu)
    sc.collection.objects.link(o)
    cu.materials.append(m)
    return o


wd = bpy.data.worlds.new('w')
sc.world = wd
wd.use_nodes = True
nt = wd.node_tree
e = nt.nodes.new('ShaderNodeTexEnvironment')
e.image = bpy.data.images.load(os.environ['FOES_SRC'] + '/lobby.exr')
h = nt.nodes.new('ShaderNodeHueSaturation')
h.inputs['Saturation'].default_value = 0.4
nt.links.new(e.outputs[0], h.inputs['Color'])
nt.links.new(h.outputs[0], nt.nodes['Background'].inputs[0])
nt.nodes['Background'].inputs[1].default_value = 0.8


def lamp(loc, en, size, col=(1, 1, 1), at=(0, 0, 0)):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy, l.size, l.color = en, size, col
    o = bpy.data.objects.new('l', l)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(at) - o.location).to_track_quat('-Z', 'Y').to_euler()


cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
sc.collection.objects.link(cam)
sc.camera = cam


def look(loc, at, high, w, hh):  # high: ύψος κάδρου σε μέτρα στην απόσταση του στόχου
    cam.location = loc
    v = Vector(at) - Vector(loc)
    cam.rotation_euler = v.to_track_quat('-Z', 'Y').to_euler()
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.angle_y = 2 * math.atan(high / 2 / v.length)
    sc.render.resolution_x, sc.render.resolution_y = w, hh


sc.render.engine = 'CYCLES'
sc.cycles.samples = 96
sc.cycles.use_denoising = True
sc.render.film_transparent = True
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.55
sc.render.image_settings.color_mode = 'RGBA'


def shoot(n):
    sc.render.filepath = f'{out}/{n}.png'
    bpy.ops.render.render(write_still=True)


if what == 'box':
    shell = mat('shell', (0.085, 0.105, 0.05), 0.55, wear=(0.24, 0.25, 0.2), bump=0.25)
    steel = mat('steel', (0.32, 0.31, 0.29), 0.38, 1, wear=(0.6, 0.58, 0.54), scale=14)
    dark = mat('dark', (0.02, 0.021, 0.018), 0.6, wear=(0.1, 0.1, 0.09), bump=0.2)
    web = mat('web', (0.05, 0.048, 0.035), 0.9, bump=1.0, scale=16)
    green = mat('green', (0.015, 0.2, 0.05), 0.5, wear=(0.03, 0.05, 0.03), scale=9)
    white = mat('white', (0.75, 0.75, 0.72), 0.5, wear=(0.2, 0.2, 0.18), scale=9)
    W, D, H = 0.92, 0.6, 0.62
    box((0, 0, -0.09), (W, D, H - 0.18), shell, 0.035)
    box((0, 0, 0.235), (W, D, 0.17), shell, 0.035)
    box((0, 0, 0.145), (W + 0.025, D + 0.025, 0.028), dark, 0.008)
    for x in (-0.405, -0.27, 0.27, 0.405):  # νευρώσεις
        box((x, 0, -0.1), (0.045, D + 0.035, 0.36), shell, 0.012)
        box((x, 0, 0.235), (0.045, D + 0.035, 0.12), shell, 0.012)
    for y in (-0.16, 0.16):
        box((0, y, -0.1), (W + 0.035, 0.05, 0.36), shell, 0.012)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for z in (-0.285, 0.29):
                box((sx * (W / 2 - 0.045), sy * (D / 2 - 0.045), z), (0.12, 0.12, 0.07), steel, 0.02)
    for x in (-0.337, 0.337):  # ιμάντες και κλείστρα
        box((x, 0, 0), (0.062, D + 0.05, H + 0.03), web, 0.008)
        box((x, -D / 2 - 0.036, 0.145), (0.085, 0.03, 0.11), steel, 0.007)
        box((x, -D / 2 - 0.052, 0.12), (0.05, 0.02, 0.075), dark, 0.005)
        cyl((x, -D / 2 - 0.05, 0.185), 0.011, 0.075, steel, (0, rad(90), 0), 0.002)
        tube([(x + 0.0, 0, 0.32), (x, 0, 0.36)], 0.012, steel)
    cyl((0, -D / 2 - 0.004, -0.09), 0.185, 0.016, white, (rad(90), 0, 0), 0.003, 96)
    cyl((0, -D / 2 - 0.008, -0.09), 0.168, 0.018, green, (rad(90), 0, 0), 0.003, 96)
    box((0, -D / 2 - 0.018, -0.09), (0.07, 0.012, 0.23), white, 0.003)
    box((0, -D / 2 - 0.0181, -0.09), (0.23, 0.012, 0.07), white, 0.003)
    tube([(W / 2 + 0.01, -0.12, 0.02), (W / 2 + 0.06, -0.1, -0.02), (W / 2 + 0.06, 0.1, -0.02), (W / 2 + 0.01, 0.12, 0.02)], 0.014, dark)
    lamp((-2, -2.4, 2.8), 190, 1.4, (1, 0.96, 0.9))
    lamp((2.6, 0.6, 1.8), 130, 1.2, (0.85, 0.92, 1))
    a = rad(17)
    look((math.sin(a) * 5, -math.cos(a) * 5, 1.15), (0, 0, 0), 0.92, 640, 512)
    shoot('crate')
elif what == 'chute':
    N = 16
    cloth = [mat('a', (0.85, 0.24, 0.035), 0.75, trans=0.5, bump=0.5, scale=5), mat('b', (0.74, 0.68, 0.56), 0.75, trans=0.5, bump=0.5, scale=5)]
    cord = mat('cord', (0.32, 0.29, 0.23), 0.8)
    vs, fs, mi = [], [], []
    A, Rr = N * 10, 22
    R, HH = 1.0, 0.82
    for i in range(Rr + 1):
        t = 0.09 + (1 - 0.09) * i / Rr  # τρύπα στην κορυφή
        ph = t * rad(97)
        for j in range(A):
            th = 2 * math.pi * j / A
            g = abs(math.sin(th * N / 2))  # κάθε φύλλο φουσκώνει ανάμεσα στις ραφές
            puff = 1 + 0.085 * g**0.8 * math.sin(ph) ** 0.8 + 0.01 * math.sin(7 * th + 3 * ph)
            drop = 0.055 * (1 - g) * max(0, t - 0.75) * 4
            wr = 0.006 * math.sin(ph * 26 + 5 * math.sin(th * 3)) * t
            r = R * math.sin(ph) * puff + wr
            vs.append((r * math.cos(th), r * math.sin(th), HH * math.cos(ph) * (1 + 0.05 * g) - drop + 0.03 * g * max(0, t - 0.85) * 6))
    for i in range(Rr):
        for j in range(A):
            k = (j + 1) % A
            fs.append((i * A + j, i * A + k, (i + 1) * A + k, (i + 1) * A + j))
            mi.append((j // 10) % 2)
    me = bpy.data.meshes.new('c')
    me.from_pydata(vs, [], fs)
    for m in cloth:
        me.materials.append(m)
    for q, m in zip(me.polygons, mi):
        q.material_index, q.use_smooth = m, True
    o = bpy.data.objects.new('c', me)
    sc.collection.objects.link(o)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = 0.006
    tape = mat('tape', (0.3, 0.26, 0.19), 0.8)
    for j in range(N):
        th = 2 * math.pi * j / N
        col = [vs[i * A + j * 10] for i in range(Rr + 1)]
        tube([Vector(p) * 1.004 for p in col], 0.0065, tape)
        x, y, z = col[-1]
        tube([(x, y, z), (0.47 * (1 if x > 1e-6 or (abs(x) <= 1e-6 and y > 0) else -1), 0, -1.62)], 0.0042, cord)
    tube([vs[Rr * A + j % A] for j in range(A + 1)], 0.008, tape)
    lamp((-3, -2.6, 4), 420, 2, (1, 0.96, 0.9))
    lamp((3, 1.5, 3), 260, 2, (0.86, 0.93, 1))
    look((0, -9, -1.3), (0, 0, -0.33), 2.72, 720, 816)
    sc.render.resolution_x = 720
    shoot('chute')
else:
    brass = mat('brass', (0.78, 0.5, 0.17), 0.24, 1, wear=(0.95, 0.72, 0.36), scale=9)
    burnt = mat('burnt', (0.012, 0.011, 0.01), 0.8)
    red = mat('red', (0.36, 0.018, 0.014), 0.42, bump=0.3)
    prime = mat('prime', (0.6, 0.55, 0.45), 0.3, 1)
    look((0, -4, 0.7), (0, 0, 0), 1.08, 96, 96)
    lamp((-2, -2, 3), 170, 1)
    lamp((2, 1, 1), 90, 1, (0.85, 0.92, 1))
    root = bpy.data.objects.new('r', None)
    sc.collection.objects.link(root)
    # (ακτίνα, ύψος) από τον πάτο ως το στόμιο
    KIND = [[(0.0, 0), (0.2, 0), (0.205, 0.04), (0.17, 0.07), (0.17, 0.1), (0.2, 0.13), (0.193, 0.72), (0.172, 0.72), (0.172, 0.16), (0, 0.16)],
            [(0.0, 0), (0.2, 0), (0.2, 0.035), (0.17, 0.045), (0.17, 0.27), (0.166, 0.275), (0.166, 0.96), (0.145, 0.96), (0.145, 0.2), (0, 0.2)],
            [(0.0, 0), (0.125, 0), (0.128, 0.03), (0.107, 0.05), (0.107, 0.07), (0.126, 0.09), (0.12, 0.7), (0.075, 0.79), (0.074, 0.96), (0.06, 0.96), (0.06, 0.8), (0, 0.6)]]
    for row, prof in enumerate(KIND):
        S = 56
        L_ = prof[-3][1] if row < 2 else 0.96
        vs = [(r * math.cos(a), r * math.sin(a), z - L_ / 2) for r, z in prof for a in [2 * math.pi * i / S for i in range(S)]]
        fs = [(i * S + j, i * S + (j + 1) % S, (i + 1) * S + (j + 1) % S, (i + 1) * S + j) for i in range(len(prof) - 1) for j in range(S)]
        me = bpy.data.meshes.new('s')
        me.from_pydata(vs, [], fs)
        for m in (brass, burnt, red):
            me.materials.append(m)
        inner = len(prof) - (3 if row < 2 else 3)
        for k, q in enumerate(me.polygons):
            i = k // S
            q.use_smooth = True
            q.material_index = 1 if i >= inner else 2 if row == 1 and i in (5, 6) else 0
        o = bpy.data.objects.new('s', me)
        sc.collection.objects.link(o)
        o.modifiers.new('e', 'EDGE_SPLIT').split_angle = rad(28)
        o.parent = root
        p = cyl((0, 0, -L_ / 2 - 0.001), 0.06, 0.012, prime, bev=0.002)
        p.parent = root
        for i in range(12):
            t = 2 * math.pi * i / 12
            root.rotation_euler = (rad(28) + t, rad(74), 0.6 * math.sin(t))
            shoot(f'shell-{row * 12 + i:02d}')
        for x in (o, p):
            bpy.data.objects.remove(x)
