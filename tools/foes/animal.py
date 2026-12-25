# Λύκος: python animal.py wolf <φάκελος> <καρέ, π.χ. 0,1,2>. Βγάζει και σκύλο (dog), που δεν υπάρχει πια στο παιχνίδι.
# Τρέξιμο από μπροστά (0-11) και από το πλάι (12-23), δάγκωμα (24-29), πτώση (30-35).
# Η γούνα είναι αληθινές τρίχες: κάθε μία φυτρώνει στο δέρμα, χτενίζεται προς την ουρά ή τα πόδια, και έχει δικό της χρώμα.
import bpy, sys, math, os
import numpy as np
from mathutils import Matrix, Vector
from scipy.spatial import cKDTree

kind, out, lst = sys.argv[1:4]
SRC = os.environ['FOES_SRC']
ZOOM = os.environ.get('ZOOM')
C = {
    'wolf': dict(tex='animal_wolf_grey_eye.png', h=0.98, fur=0.034, n=520000),
    'dog': dict(tex='animal_wolf_eye.png', h=0.8, fur=0.021, n=520000),
}[kind]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
root = bpy.data.objects.new('root', None)
sc.collection.objects.link(root)
acts = {}


def load(n):
    old, oo = set(bpy.data.actions), set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/wolf_{n}.glb')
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
for t in arm.animation_data.nla_tracks if arm.animation_data else ():
    t.mute = True


def pose(c, k):
    a = acts[c]
    arm.animation_data.action = a
    if a.slots:
        arm.animation_data.action_slot = a.slots[0]
    f0, f1 = a.frame_range
    f = f0 + (f1 - f0) * k
    sc.frame_set(int(f), subframe=f % 1)


# ---------- Ζώνες του σώματος στη στάση ηρεμίας: rest = (δεξιά, πάνω, μπροστά) ----------
me = body.data
V = np.array([v.co for v in me.vertices])
rest = np.stack([V[:, 0], -V[:, 1], -V[:, 2]], 1)
names = {g.index: g.name for g in body.vertex_groups}
W = {k: np.zeros(len(V)) for k in ('head', 'jaw', 'leg', 'paw', 'tail', 'neck')}
PART = {'Head': 'head', 'Jaw': 'jaw', 'Leg2': 'leg', 'Leg3': 'leg', 'Leg1': 'leg', 'Toe': 'paw', 'Tail': 'tail', 'Neck': 'neck'}
for v in me.vertices:
    for g in v.groups:
        for k, p in PART.items():
            if k in names[g.group]:
                W[p][v.index] += g.weight * (0.45 if k == 'Leg1' else 1)
for n, d in (('rest', rest), ('zoneA', np.stack([W['head'] + W['jaw'], W['leg'], W['paw']], 1)), ('zoneB', np.stack([W['tail'], W['neck'], W['jaw']], 1))):
    me.attributes.new(n, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', d.astype('f4').ravel())
for q in me.polygons:
    q.use_smooth = True
w = body.modifiers.new('w', 'WELD')
w.merge_threshold = 0.012
body.modifiers.move(len(body.modifiers) - 1, 0)
s = body.modifiers.new('s', 'SUBSURF')
s.levels = s.render_levels = 2


def surface():  # το σώμα όπως είναι στη στάση αυτή, σε μέτρα
    e = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    m = e.to_mesh()
    n = len(m.vertices)
    get = lambda c, a, k, t='f4': (lambda b: (c.foreach_get(a, b), b.reshape(-1, k))[1])(np.empty(len(c) * k, t))
    M = np.array(e.matrix_world)
    co = get(m.vertices, 'co', 3) @ M[:3, :3].T + M[:3, 3]
    m.calc_loop_triangles()
    tri = get(m.loop_triangles, 'vertices', 3, 'i4')
    loops = get(m.loop_triangles, 'loops', 3, 'i4')
    uv = get(m.uv_layers[0].data, 'uv', 2)
    at = {k: get(m.attributes[k].data, 'vector', 3) for k in ('rest', 'zoneA', 'zoneB')}
    no = get(m.vertices, 'normal', 3) @ np.linalg.inv(M[:3, :3])
    no /= np.linalg.norm(no, axis=1, keepdims=True) + 1e-9
    e.to_mesh_clear()
    return co, no, tri, uv[loops], at


pose('attack', 0)
bpy.context.view_layer.update()
co = surface()[0]
lo, hi = co.min(0), co.max(0)
fix = Matrix.Scale(C['h'] / (hi - lo)[2], 4) @ Matrix.Translation(-Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2])))
for o in [o for o in objs if o.parent is None]:
    m = fix @ o.matrix_world
    o.parent = root
    o.matrix_world = m
bpy.context.view_layer.update()

# ---------- Χρώμα ----------
rng = np.random.default_rng(3)
img = bpy.data.images.load(f'{SRC}/{C["tex"]}')
TW, TH = img.size
TEX = np.array(img.pixels[:], 'f4').reshape(TH, TW, 4)[..., :3]
from scipy.ndimage import gaussian_filter

SOFT = np.stack([gaussian_filter(TEX[..., i], TW / 256 * 1.6) for i in range(3)], 2)


def sample(T, uv):
    return T[np.clip((uv[:, 1] % 1 * TH).astype(int), 0, TH - 1), np.clip((uv[:, 0] % 1 * TW).astype(int), 0, TW - 1)]


waves = [(rng.normal(size=3) * f, rng.uniform(0, 6.3), a) for f, a in ((3, 1), (3, 1), (6, 0.7), (6, 0.7), (13, 0.5), (13, 0.5), (25, 0.35), (25, 0.35)) for _ in range(2)]
wob = lambda p: sum(a * np.sin(p @ k + f) for k, f, a in waves) / 2.6
_uv = np.zeros((len(V), 2))
for l in me.loops:
    _uv[l.vertex_index] = me.uv_layers[0].data[l.index].uv
TREE = cKDTree(rest)
VT = sample(SOFT, _uv) ** 2.2
VS = np.stack([VT[ix].mean(0) for ix in TREE.query_ball_point(rest, 0.42)])  # χρώμα χωρίς ραφές, μέσος όρος της γειτονιάς


def smooth(p):
    d, ix = TREE.query(p, k=8)
    k = np.exp(-(d / 0.16) ** 2) + 1e-6
    return (VS[ix] * k[..., None]).sum(1) / k.sum(1, keepdims=True)


step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, k: a + (np.asarray(b) - a) * k[:, None]


def coat(r, zA, zB, uv, n_up):
    x, up, fw = np.abs(r[:, 0]), r[:, 1], r[:, 2]
    head, leg, paw = zA.T
    tail, neck, jaw = zB.T
    n = wob(r)
    tx = mix(smooth(r), sample(SOFT, uv) ** 2.2, step(0.55, 0.95, head))
    if kind == 'wolf':
        l = tx @ np.array([0.3, 0.55, 0.15])
        c = np.stack([l * 1.02, l * 0.97, l * 0.9], 1) * 0.7
        back = step(2.45, 3.0, up + 0.12 * n) * (1 - head) * (1 - leg)
        c = mix(c, (0.05, 0.046, 0.042), back * 0.75)
        flank = step(1.8, 2.3, up + 0.1 * n) * (1 - back) * (1 - head) * (1 - leg)
        c = mix(c, (0.2, 0.17, 0.135), flank * 0.5)
        c = mix(c, (0.36, 0.32, 0.27), step(1.95, 1.6, up + 0.1 * n) * (1 - head) * (1 - leg) * 0.6)
        return c
    tan, cream, black = np.array((0.27, 0.125, 0.045)), np.array((0.37, 0.225, 0.115)), np.array((0.016, 0.013, 0.011))
    c = np.tile(tan, (len(r), 1)) * (1 + 0.12 * n)[:, None]
    c = mix(c, cream, step(2.0, 1.55, up + 0.12 * n) * (1 - leg) * 0.8)
    c = mix(c, cream, leg * step(0.32, 0.12, x) * 0.5)
    saddle = step(2.28, 2.5, up + 0.17 * n - 0.1 * np.abs(fw - 0.2)) * (1 - head) * step(-2.6, -1.9, fw) * (1 - step(1.5, 2.3, fw) * 0.45)
    c = mix(c, black, saddle * 0.97)
    c = mix(c, black, tail * step(-0.1, 0.5, n_up + 0.3 * n) * 0.85)
    c = mix(c, black, tail * step(1.5, 1.0, up) * 0.8)
    # κεφάλι: μαύρη μουσούδα και αυτιά, καστανά μάγουλα
    c = mix(c, (0.29, 0.15, 0.062), head * 0.95)
    c = mix(c, (0.05, 0.03, 0.018), step(0.26, 0.06, x + 0.05 * n) * step(3.0, 3.2, up) * head * 0.8)
    c = mix(c, black, np.exp(-((x - 0.3) ** 2 + (up - 3.14) ** 2 + (fw - 2.45) ** 2) / 0.02) * head * 0.95)
    c = mix(c, black, step(2.4, 2.55, fw + 0.05 * n) * head * 0.96)
    c = mix(c, black, step(3.36, 3.48, up + 0.03 * n) * np.minimum(1, head * 1.5) * 0.93)
    return c


# ---------- Τρίχες: ίδιες ρίζες σε κάθε καρέ, για να μην τρεμοπαίζει ----------
pose('attack', 0)
bpy.context.view_layer.update()
_, _, TRI, UV, AT = surface()
R3 = AT['rest'][TRI]
area = np.linalg.norm(np.cross(R3[:, 1] - R3[:, 0], R3[:, 2] - R3[:, 0]), axis=1)
zc = AT['zoneA'][TRI].mean(1)
area *= 1 + 3.2 * zc[:, 0] + 0.5 * zc[:, 1]
N = int(os.environ.get('HAIR', C['n']))
T = rng.choice(len(TRI), N, p=area / area.sum())
b = rng.random((N, 2))
b[b.sum(1) > 1] = 1 - b[b.sum(1) > 1]
B = np.stack([1 - b.sum(1), b[:, 0], b[:, 1]], 1)
on = lambda q: (q[TRI[T]] * B[..., None]).sum(1)
r, zA, zB = on(AT['rest']), np.clip(on(AT['zoneA']), 0, 1), np.clip(on(AT['zoneB']), 0, 1)
uv = (UV[T] * B[..., None]).sum(1)
px = np.stack([uv[:, 0] % 1, 1 - uv[:, 1] % 1], 1) * 512
raw = sample(TEX, uv)
red = (raw[:, 0] > 1.75 * raw[:, 1]) & (raw[:, 0] > 0.25)
eye = np.hypot(px[:, 0] - 49, px[:, 1] - 379) < 8.5
rect = lambda a, b_, c, d: (px[:, 0] > a) & (px[:, 0] < c) & (px[:, 1] > b_) & (px[:, 1] < d)
bald = eye | rect(358, 28, 394, 130) | rect(350, 178, 374, 316) | rect(488, 352, 512, 462) | ((r[:, 2] > 2.97) & (zA[:, 0] > 0.5))
keep = ~bald
T, B, r, zA, zB, uv = (q[keep] for q in (T, B, r, zA, zB, uv))
N = len(T)
head, leg, paw = zA.T
tail, neck, jaw = zB.T
E = np.stack([R3[:, 1] - R3[:, 0], R3[:, 2] - R3[:, 0]], 2)[T]
rn = np.cross(E[..., 0], E[..., 1])
rn /= np.linalg.norm(rn, axis=1, keepdims=True) + 1e-9
if (rn * (r - R3.mean((0, 1)))).sum() < 0:
    rn = -rn
col = np.clip(coat(r, zA, zB, uv, rn[:, 1]), 0.004, 0.8)
# προς τα πού χτενίζεται, στη στάση ηρεμίας
flow = np.zeros((N, 3))
flow += (1 - np.maximum(leg, head))[:, None] * np.array((0, -0.45, -1))
flow += leg[:, None] * np.array((0, -1, -0.25)) + head[:, None] * np.array((0, 0.25, -1))
flow += tail[:, None] * np.array((0, -0.7, 0))
flow[:, 0] += np.sign(r[:, 0]) * head * 0.35
sway = np.stack([wob(r * 1.7 + 9), wob(r * 1.7 + 31), wob(r * 1.7 + 57)], 1)
flow += 0.3 * sway * (1 - head)[:, None] + 0.13 * rng.normal(size=(N, 3))
flow -= (flow * rn).sum(1, keepdims=True) * rn
G = np.einsum('nij,nik->njk', E, E)
ab = np.linalg.solve(G + np.eye(2) * 1e-9, np.einsum('nij,ni->nj', E, flow)[..., None])[..., 0]
long = 1 - 0.72 * head - 0.62 * leg * (1 - head) - 0.15 * paw + 0.35 * tail + 0.3 * neck * (1 - head)
long += 0.35 * step(0.55, 0.95, np.abs(rn[:, 1])) * (1 - head) * (1 - leg) + head * 0.45 * step(2.3, 1.9, r[:, 2])
long += 1.3 * np.exp(-(((np.abs(r) - (0.45, 2.35, 0)) * (1, 1, 0)) ** 2).sum(1) / 0.05 - (r[:, 2] + 1.0) ** 2 / 0.05)  # σκεπάζει την πτυχή στον γοφό
LEN = C['fur'] * np.clip(long, 0.1, 1.8) * rng.uniform(0.55, 1.15, N)
lift = (0.34 + 0.2 * rng.random(N)) * (1 - 0.6 * head)
guide = rng.choice(N, N // 26, replace=False)
g = guide[cKDTree(r[guide]).query(r)[1]]
shade = rng.lognormal(0, 0.26, N) * (1 + 0.16 * wob(r * 4 + 5)) * rng.lognormal(0, 0.16, N)[g]
P = 6
hc = bpy.data.hair_curves.new('fur')
hc.add_curves([P] * N)
fur = bpy.data.objects.new('fur', hc)
sc.collection.objects.link(fur)
u = np.linspace(0, 1, P)
hc.attributes.new('radius', 'FLOAT', 'POINT').data.foreach_set('value', (np.tile((1 - u**1.7) * 0.92 + 0.08, N).reshape(N, P) * (0.00042 * (1 - 0.2 * head) * C['h'] / 0.9)[:, None]).astype('f4').ravel())
# οι άκρες πιο ανοιχτές, οι ρίζες πιο σκούρες
band = 0.62 + 0.62 * u ** 1.2
c4 = np.ones((N, P, 4), 'f4')
c4[..., :3] = np.clip(col[:, None] * shade[:, None, None] * band[None, :, None], 0.003, 0.9)
hc.attributes.new('tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c4.ravel())


def grow():
    co, no, tri, _, _ = surface()
    q = co[tri[T]]
    p = (q * B[..., None]).sum(1)
    n = (no[tri[T]] * B[..., None]).sum(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    t = (q[:, 1] - q[:, 0]) * ab[:, :1] + (q[:, 2] - q[:, 0]) * ab[:, 1:]
    t -= (t * n).sum(1, keepdims=True) * n
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    L = LEN[:, None]
    pts = np.empty((N, P, 3), 'f4')
    tip = p + L * (t + 0.35 * n * lift[:, None] * 2)
    pull = np.clip(np.linalg.norm(p[g] - p, axis=1), 1e-6, None)
    near = (pull < C['fur'] * 0.9)[:, None]
    for i, k in enumerate(u):
        a = p + L * (t * (k - 0.12 * k * k) + n * (lift[:, None] * (1.5 * k - 0.95 * k * k)))
        a[:, 2] -= LEN * 0.12 * k * k
        pts[:, i] = a + near * (p[g] - p) * 0.55 * k**1.5
    pts[:, 0] -= n * 0.0006
    hc.attributes['position'].data.foreach_set('vector', pts.ravel())
    hc.update_tag()


# ---------- Υλικά ----------
hair = bpy.data.materials.new('hair')
hair.use_nodes = True
nt = hair.node_tree
nt.nodes.clear()
o = nt.nodes.new('ShaderNodeOutputMaterial')
h = nt.nodes.new('ShaderNodeBsdfHairPrincipled')
h.parametrization = 'COLOR'
a = nt.nodes.new('ShaderNodeAttribute')
a.attribute_name = 'tint'
nt.links.new(a.outputs['Color'], h.inputs['Color'])
h.inputs['Roughness'].default_value = 0.42
h.inputs['Radial Roughness'].default_value = 0.6
if 'Coat' in h.inputs:
    h.inputs['Coat'].default_value = 0
nt.links.new(h.outputs[0], o.inputs['Surface'])
hc.materials.append(hair)
skin = bpy.data.materials.new('skin')
skin.use_nodes = True
nt = skin.node_tree
p = nt.nodes['Principled BSDF']
t = nt.nodes.new('ShaderNodeTexImage')
t.image = img
gm = nt.nodes.new('ShaderNodeGamma')
gm.inputs[1].default_value = 1.35
nt.links.new(t.outputs[0], gm.inputs[0])
nt.links.new(gm.outputs[0], p.inputs['Base Color'])
p.inputs['Roughness'].default_value = 0.8
# κάτω από τις τρίχες το δέρμα έχει το χρώμα τους, αλλιώς φαίνεται η παλιά υφή. Μάτια, στόμα και μύτη μένουν από την υφή.
vuv = np.zeros((len(V), 2))
for l in me.loops:
    vuv[l.vertex_index] = me.uv_layers[0].data[l.index].uv
under = np.ones((len(V), 4), 'f4')
vn = np.array([v.normal for v in me.vertices])
under[:, :3] = np.clip(coat(rest, np.clip(np.stack([W['head'] + W['jaw'], W['leg'], W['paw']], 1), 0, 1), np.clip(np.stack([W['tail'], W['neck'], W['jaw']], 1), 0, 1), vuv, -vn[:, 1]), 0.004, 0.8) * 0.6
me.attributes.new('under', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', under.ravel())
yy, xx = np.mgrid[0:512, 0:512]
mk = np.hypot(xx - 49, yy - 379) < 9.5
for a_, b_, c_, d_ in ((358, 28, 394, 130), (350, 178, 374, 316), (488, 352, 512, 462)):
    mk |= (xx > a_) & (xx < c_) & (yy > b_) & (yy < d_)
mk = gaussian_filter(mk.astype('f4'), 1.2)[::-1]
mi = bpy.data.images.new('mask', 512, 512)
mi.colorspace_settings.name = 'Non-Color'
mi.pixels.foreach_set(np.repeat(mk[..., None], 4, 2).astype('f4').ravel())
mt = nt.nodes.new('ShaderNodeTexImage')
mt.image = mi
ua = nt.nodes.new('ShaderNodeAttribute')
ua.attribute_name = 'under'
ra = nt.nodes.new('ShaderNodeAttribute')
ra.attribute_name = 'rest'
sx = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(ra.outputs['Vector'], sx.inputs[0])
ns = nt.nodes.new('ShaderNodeMapRange')  # η άκρη της μύτης
ns.inputs[1].default_value, ns.inputs[2].default_value = 2.94, 2.99
nt.links.new(sx.outputs[2], ns.inputs[0])
sat = nt.nodes.new('ShaderNodeHueSaturation')
sat.inputs['Saturation'].default_value, sat.inputs['Value'].default_value = 0.72, 0.6
nt.links.new(gm.outputs[0], sat.inputs['Color'])


def blend(f, a_, b_):
    x = nt.nodes.new('ShaderNodeMix')
    x.data_type = 'RGBA'
    nt.links.new(f, x.inputs[0])
    for q, v in ((6, a_), (7, b_)):
        if isinstance(v, tuple):
            x.inputs[q].default_value = v
        else:
            nt.links.new(v, x.inputs[q])
    return x.outputs[2]


rg = nt.nodes.new('ShaderNodeMath')
rg.operation = 'MAXIMUM'
nt.links.new(mt.outputs[0], rg.inputs[0])
nt.links.new(ns.outputs[0], rg.inputs[1])
rm = nt.nodes.new('ShaderNodeMapRange')
rm.inputs[3].default_value, rm.inputs[4].default_value = 0.85, 0.22
nt.links.new(rg.outputs[0], rm.inputs[0])
nt.links.new(rm.outputs[0], p.inputs['Roughness'])
nt.links.new(blend(mt.outputs[0], blend(ns.outputs[0], ua.outputs['Color'], (0.012, 0.011, 0.011, 1)), sat.outputs[0]), p.inputs['Base Color'])
me.materials.clear()
me.materials.append(skin)

F = [('run', i / 12, 0) for i in range(12)] + [('run', i / 12, 40) for i in range(12)] + [('attack', k, 0) for k in (0.14, 0.27, 0.38, 0.47, 0.58, 0.72)] + [('death', k, 40) for k in (0.16, 0.33, 0.5, 0.67, 0.84, 1)]
rad = math.radians
wd = bpy.data.worlds.new('w')
sc.world = wd
wd.use_nodes = True
nt = wd.node_tree
e = nt.nodes.new('ShaderNodeTexEnvironment')
e.image = bpy.data.images.load(f'{SRC}/park.exr')
hs = nt.nodes.new('ShaderNodeHueSaturation')
hs.inputs['Saturation'].default_value = 0.35
nt.links.new(e.outputs[0], hs.inputs['Color'])
nt.links.new(hs.outputs[0], nt.nodes['Background'].inputs[0])
nt.nodes['Background'].inputs[1].default_value = 0.75
for loc, en, col_ in (((-1.1, -1.5, 1.9), 95, (1, 0.96, 0.9)), ((1.5, 0.9, 1.4), 80, (0.86, 0.92, 1)), ((0.6, -1.8, 0.5), 16, (0.97, 0.98, 1))):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy = en * 1.5
    l.size = 1
    l.color = col_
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
    aim = Vector((0, 0, 0.72 if kind == 'wolf' else 0.6))
    cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.angle_y = 0.2
sc.render.engine = 'CYCLES'
sc.cycles.samples = int(os.environ.get('SPP', '40'))
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.render.film_transparent = True
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.1
sc.render.resolution_x = sc.render.resolution_y = int(os.environ.get('RES', '576'))
sc.render.image_settings.color_mode = 'RGBA'
for i in map(int, lst.split(',')):
    f = F[i]
    pose(f[0], f[1])
    root.rotation_euler.z = rad(f[2])
    root.location.x = -0.12 * min(1, f[1] * 1.5) if f[0] == 'death' else 0
    bpy.context.view_layer.update()
    grow()
    sc.render.filepath = f'{out}/{kind}-{i:02d}.png'
    bpy.ops.render.render(write_still=True)
