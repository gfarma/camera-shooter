# Βγάζει τους εχθρούς (σκύλος, λύκος, ένοπλος, τανκ) από μοντέλα CC0 του Quaternius (βλ. CREDITS.md), ένα φύλλο με καρέ για τον καθένα.
# python tools/render_foes.py <dog|wolf|gunman|tank> <φάκελος με τα .glb> <φάκελος για τα καρέ> [ποια καρέ, π.χ. 0,8,16]
# Θέλει το bpy του PyPI. Τα καρέ ενώνονται με tools/pack_foes.py.
import sys, math, bpy
from mathutils import Matrix, Vector, Quaternion
kind, src, out = sys.argv[1:4]
only = {int(x) for x in sys.argv[4].split(",")} if len(sys.argv) > 4 else None
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
root = bpy.data.objects.new("root", None); sc.collection.objects.link(root)
rad = math.radians
FAT = .00015  # πάχος τρίχας

def load(name):
    old = set(sc.objects); bpy.ops.import_scene.gltf(filepath=f"{src}/{name}.glb")
    new = [o for o in sc.objects if o not in old]
    for o in [o for o in new if o.name.startswith("Icosphere")]: new.remove(o); bpy.data.objects.remove(o)
    return new
def size(objs):
    dg = bpy.context.evaluated_depsgraph_get(); pts = []
    for o in objs:
        if o.type == "MESH": e = o.evaluated_get(dg); m = e.to_mesh(); pts += [e.matrix_world @ v.co for v in m.vertices]; e.to_mesh_clear()
    return Vector(map(min, *pts)), Vector(map(max, *pts))
def place(objs, scale, turn=0):  # στο έδαφος, κέντρο στο 0, μέτωπο προς την κάμερα (-Y)
    tops = [o for o in objs if o.parent is None]
    bpy.context.view_layer.update(); lo, hi = size(objs); c = (lo + hi) / 2
    fix = Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(scale / (hi - lo).z, 4) @ Matrix.Translation(-Vector((c.x, c.y, lo.z)))
    for o in tops: m = fix @ o.matrix_world; o.parent = root; o.matrix_world = m
def shade(m, color=None, rough=.8, noise=18, amount=.35, metal=0, bump=.25):  # σπάει το επίπεδο χρώμα, για να μη μοιάζει πλαστικό
    m.use_nodes = True; nt = m.node_tree; p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); col = color or p.inputs["Base Color"].default_value[:]
    for l in list(p.inputs["Base Color"].links): nt.links.remove(l)
    t = nt.nodes.new("ShaderNodeTexCoord"); n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = noise; n.inputs["Detail"].default_value = 6
    r = nt.nodes.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].position = .32; r.color_ramp.elements[1].position = .7
    r.color_ramp.elements[0].color = (*[c * (1 - amount) for c in col[:3]], 1); r.color_ramp.elements[1].color = (*[min(1, c * (1 + amount)) for c in col[:3]], 1)
    nt.links.new(t.outputs["Object"], n.inputs["Vector"]); nt.links.new(n.outputs["Fac"], r.inputs[0]); nt.links.new(r.outputs[0], p.inputs["Base Color"])
    b = nt.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = bump; b.inputs["Distance"].default_value = .01; nt.links.new(n.outputs["Fac"], b.inputs["Height"]); nt.links.new(b.outputs[0], p.inputs["Normal"])
    p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
def mat(name, color, **k): m = bpy.data.materials.new(name); m.use_nodes = True; shade(m, (*color, 1), **k); return m
def soft(objs, levels=2):
    for o in objs:
        if o.type == "MESH":
            for p in o.data.polygons: p.use_smooth = True
            w = o.modifiers.new("weld", "WELD"); w.merge_threshold = 1e-6; o.modifiers.move(len(o.modifiers) - 1, 0)
            o.modifiers.new("s", "SUBSURF").levels = levels; o.modifiers["s"].render_levels = levels

frames = []  # (τι στήνει το καρέ)
if kind in ("dog", "wolf"):
    objs = load({"dog": "Husky", "wolf": "Wolf"}[kind]); arm = next(o for o in objs if o.type == "ARMATURE"); clips = {a.name.split("|")[-1]: a for a in bpy.data.actions}
    def pose(clip, k):
        a = clips[clip]; arm.animation_data.action = a
        if a.slots: arm.animation_data.action_slot = a.slots[0]
        f0, f1 = a.frame_range; sc.frame_set(int(f0 + (f1 - f0) * k), subframe=(f0 + (f1 - f0) * k) % 1)
    for t in arm.animation_data.nla_tracks: t.mute = True
    pose("Idle", 0); place(objs, {"dog": .86, "wolf": 1.0}[kind]); meshes = [o for o in objs if o.type == "MESH"]
    look = {"wolf": {"Main": (.075, .072, .07), "Main_Light": (.27, .24, .2)}, "dog": {}}[kind]
    for m in {s.material for o in meshes for s in o.material_slots}:
        dark = sum(m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value[:3]) < .02
        shade(m, (*look[m.name], 1) if m.name in look else None, noise=9, rough=.3 if dark else .85)
        if m.name == "Eyes_Black" and kind == "wolf": p = m.node_tree.nodes["Principled BSDF"]; p.inputs["Emission Color"].default_value = (1, .45, .05, 1); p.inputs["Emission Strength"].default_value = 2.5
    soft(meshes, 2)
    for o in meshes:  # γούνα
        long = o.vertex_groups.new(name="long"); short = {g.index for g in o.vertex_groups if g.name.startswith(("Head", "Ear", "FF", "IK")) or "LowerLeg" in g.name}
        for v in o.data.vertices: long.add([v.index], 1 - .8 * min(1, sum(g.weight for g in v.groups if g.group in short)), "REPLACE")
        for i, s in enumerate(o.material_slots):
            area = sum(p.area for p in o.data.polygons if p.material_index == i); whole = sum(p.area for p in o.data.polygons)
            if area < whole * .02 or s.material.name in ("Eyes_Black", "Nose"): continue
            g = o.vertex_groups.new(name=f"fur{i}"); g.add(list({v for p in o.data.polygons if p.material_index == i for v in p.vertices}), 1, "REPLACE")
            bpy.context.view_layer.objects.active = o; ps = o.modifiers.new(f"fur{i}", "PARTICLE_SYSTEM").particle_system; st = ps.settings
            st.type = "HAIR"; st.count = int(9000 * area / whole); st.hair_step = 3; st.emit_from = "FACE"; st.use_emit_random = True; st.use_modifier_stack = True
            st.hair_length = {"dog": .02, "wolf": .034}[kind]; st.brownian_factor = .0015
            st.child_type = "INTERPOLATED"; st.rendered_child_count = 9; st.roughness_2 = .003; st.radius_scale = FAT; st.root_radius = 1; st.tip_radius = .15; st.material = i + 1; ps.vertex_group_density = g.name; ps.vertex_group_length = "long"
    for yaw in (0, 40):
        for i in range(8): frames.append(("Gallop", i / 8, yaw))
    for k in (.2, .38, .5, .7): frames.append(("Attack", k, 0))
    for k in (.2, .45, .7, 1): frames.append(("Death", k, 40))
    def stage(f): pose(f[0], f[1]); root.rotation_euler.z = rad(f[2]); root.location.x = -.41 * min(1, f[1] * 1.6) if f[0] == "Death" else 0  # να χωράει ξαπλωμένο
    view = dict(S=1.75, res=(320, 320), up=.52, D=4.2)

if kind == "gunman":
    objs = load("Swat"); extra = load("Casual2"); arm = next(o for o in objs if o.type == "ARMATURE")
    head = next(o for o in extra if o.name.startswith("Casual2_Head")); m = head.matrix_world.copy(); head.parent = arm; head.matrix_world = m
    for mod in head.modifiers:
        if mod.type == "ARMATURE": mod.object = arm
    for o in [o for o in extra if o is not head] + [o for o in objs if o.name.startswith("Swat_Head")]:
        if o in objs: objs.remove(o)
        bpy.data.objects.remove(o)
    objs.append(head); bpy.context.view_layer.update()
    cloth = mat("cloth", (.09, .085, .05), noise=30, amount=.5); vest = mat("vest", (.022, .023, .02), noise=40); wool = mat("wool", (.012, .012, .013), noise=60, rough=1)
    for o in objs:
        for s in getattr(o, "material_slots", []):
            n = s.material.name.split(".")[0]; s.material = {"Swat": cloth, "Swat_Black": vest, "Hair": wool, "Eyebrows": wool, "Skin_Darker": wool}.get(n, s.material if n in ("Eye",) else wool)
    # κουκούλα με άνοιγμα στα μάτια
    nt = wool.node_tree; p = nt.nodes["Principled BSDF"]; ramp = p.inputs["Base Color"].links[0].from_socket
    g = nt.nodes.new("ShaderNodeNewGeometry"); xyz = nt.nodes.new("ShaderNodeSeparateXYZ"); tc = nt.nodes.new("ShaderNodeTexCoord"); nt.links.new(tc.outputs["Object"], xyz.inputs[0])
    place(objs, 1.8); arm.data.pose_position = "POSE"; bpy.context.view_layer.update()
    eyes = [head.matrix_world @ head.data.vertices[v].co for p_ in head.data.polygons if head.material_slots[p_.material_index].material.name.startswith("Eye") and "brow" not in head.material_slots[p_.material_index].material.name for v in p_.vertices]
    ez = sum(v.z for v in eyes) / len(eyes); ey = min(v.y for v in eyes); ex = max(abs(v.x) for v in eyes)
    slit = mat("slit", (.42, .24, .16), noise=20, amount=.1); head.data.materials.append(slit); idx = len(head.data.materials) - 1
    for p_ in head.data.polygons:
        c = head.matrix_world @ p_.center; own = head.material_slots[p_.material_index].material
        if own == wool and abs(c.z - ez) < .024 and abs(c.x) < ex + .012 and c.y < ey + .05: p_.material_index = idx
    for o in objs:
        if o.type == "MESH":
            for p_ in o.data.polygons: p_.use_smooth = True
    W = arm.matrix_world; pb = arm.pose.bones; rest = {b.name: (W @ b.matrix).copy() for b in pb}
    at = lambda n: W @ pb[n].matrix @ Vector()
    def spin(name, q):  # στρέφει κόκαλο γύρω από την αρχή του, σε άξονες κόσμου
        h = at(name); m = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ (W @ pb[name].matrix); pb[name].matrix = W.inverted() @ m; bpy.context.view_layer.update()
    def reach(a, b, c, goal, pole):  # δύο κόκαλα φτάνουν έναν στόχο
        A = at(a); l1 = (at(b) - A).length; l2 = (at(c) - at(b)).length; d = goal - A; L = min(d.length, (l1 + l2) * .999); u = d.normalized()
        x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); side = (pole - A) - u * (pole - A).dot(u); E = A + u * x + side.normalized() * math.sqrt(max(0, l1 * l1 - x * x))
        spin(a, (at(b) - A).rotation_difference(E - A)); spin(b, (at(c) - at(b)).rotation_difference(A + u * L - at(b)))
    steel = mat("steel", (.02, .02, .022), rough=.4, metal=.7); wood = mat("wood", (.16, .06, .02), rough=.55)
    gun = bpy.data.objects.new("gun", None); sc.collection.objects.link(gun)
    def box(x, y, z, sx, sy, sz, m, tilt=0):
        bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = (sx, sy, sz); o.location = (x, y, z); o.rotation_euler.x = tilt; o.data.materials.append(m); o.parent = gun; b = o.modifiers.new("b", "BEVEL"); b.width = .004
    def tube(y, z, l, r, m): bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=l, location=(0, y, z), rotation=(math.pi / 2, 0, 0)); o = bpy.context.object; o.data.materials.append(m); o.parent = gun
    # μπροστά είναι το -Y, η λαβή στο 0
    box(0, -.1, .06, .042, .3, .07, steel); box(0, -.36, .06, .045, .2, .055, wood); tube(-.55, .065, .3, .011, steel); tube(-.44, .1, .22, .012, steel); box(0, -.68, .095, .008, .015, .05, steel)
    box(0, .17, .035, .036, .26, .075, wood, .14); box(0, .015, -.02, .03, .04, .1, wood, -.25)
    for i in range(4): box(0, -.13 - i * .02 - i * i * .004, -.01 - i * .042, .026, .06, .05, steel, -.2 - i * .16)
    def pose(lean, step=None, kick=0, fall=0):
        for b in pb: b.matrix_basis = Matrix()
        gun.matrix_world = Matrix(); bpy.context.view_layer.update()
        h = Vector((0, 0, -.07 - (.02 * abs(math.sin(2 * math.pi * step)) if step is not None else 0)))
        pb["Hips"].matrix = W.inverted() @ Matrix.Translation(h) @ W @ pb["Hips"].matrix; bpy.context.view_layer.update()
        spin("Hips", Quaternion((0, 0, 1), rad(-22))); spin("Torso", Quaternion((1, 0, 0), rad(10 + lean))); spin("Neck", Quaternion((0, 0, 1), rad(18)) @ Quaternion((1, 0, 0), rad(-6)))
        for s, sg in (("L", 1), ("R", -1)):
            foot = Vector((.17 * sg, -.12 * sg, .1)); lift = 0
            if step is not None: ph = 2 * math.pi * (step + (0 if sg > 0 else .5)); foot += Vector((.2 * math.cos(ph), .05 * math.cos(ph), .13 * max(0, math.sin(ph))))
            reach(f"UpperLeg.{s}", f"LowerLeg.{s}", f"Foot.{s}", foot, foot + Vector((.05 * sg, -3, .5)))
        grip = Vector((-.09, -.34 + kick, 1.4 - .07 + (-.02 if step is not None else 0)))
        gun.matrix_world = Matrix.Translation(grip) @ Matrix.Rotation(rad(-2 - kick * 60), 4, "X") @ Matrix.Rotation(rad(3), 4, "Z")
        reach("UpperArm.R", "LowerArm.R", "Hand.R", grip + Vector((-.02, .07, .0)), Vector((-.6, .1, .8)))
        reach("UpperArm.L", "LowerArm.L", "Hand.L", grip + Vector((.04, -.24, .0)), Vector((.5, -.2, .7)))
        for s, d in (("R", Vector((.12, -.55, -.35))), ("L", Vector((-.4, -.6, .15)))):
            hand = at(f"Middle2.{s}") - at(f"Hand.{s}"); spin(f"Hand.{s}", hand.rotation_difference(d))
            for f in ("Index", "Middle", "Ring", "Pinky"):
                for j in (2, 3, 4):
                    ax = (W @ pb[f"{f}{j}.{s}"].matrix).to_3x3() @ Vector((1, 0, 0)); spin(f"{f}{j}.{s}", Quaternion(ax.normalized(), rad(50)))
    G = bpy.data.objects.new("G", None); sc.collection.objects.link(G); root.parent = G; gun.parent = root
    frames = [(0, i / 8, 0, 0) for i in range(8)] + [(0, None, 0, 0), (-6, None, .05, 0), (-20, None, .02, 6), (-26, None, .02, 30), (-24, None, 0, 58), (-16, None, 0, 82), (-10, None, 0, 90)]
    def stage(f):
        G.rotation_euler = (0, 0, 0); G.location = (0, 0, 0); root.rotation_euler = (0, 0, 0); bpy.context.view_layer.update()
        pose(*f[:3]); G.rotation_euler = (rad(-f[3]), 0, rad(f[3] * .2)); G.location = (.12 * math.sin(rad(f[3])), 0, .12 * math.sin(rad(f[3])))
    view = dict(S=2.15, res=(300, 400), up=.98, D=5)

if kind == "tank":
    objs = load("Tank2"); arm = next(o for o in objs if o.type == "ARMATURE"); act = next(a for a in bpy.data.actions if a.name.endswith("Tank_Forward"))
    for t in arm.animation_data.nla_tracks: t.mute = True
    arm.animation_data.action = act; arm.animation_data.action_slot = act.slots[0]
    place(objs, 1.5, math.pi / 2); print([(o.name, [tuple(round(x, 2) for x in q) for q in size([o])]) for o in objs if o.type == "MESH"])
    for m in {s.material for o in objs if o.type == "MESH" for s in o.material_slots}:
        n = m.name.split(".")[0]; c = {"Main": (.085, .095, .05), "Main_Light": (.13, .135, .075), "Main_Dark": (.045, .05, .03), "Main_Details": (.03, .031, .03), "Wheels": (.035, .035, .03)}.get(n)
        shade(m, (*c, 1) if c else None, noise=2.2, amount=.55, rough=.62, metal=.25, bump=.4)
    for o in objs:
        if o.type == "MESH" and not o.name.startswith("Track"): b = o.modifiers.new("b", "BEVEL"); b.width = .02; b.width = .02 / o.matrix_world.to_scale().x; b.segments = 2
    turret = [o for o in objs if o.name.startswith(("Tank_Turret", "Tank_Gun"))]; base = {o: o.matrix_world.copy() for o in turret}
    tl, th = size([o for o in turret if o.name.startswith("Tank_Turret")]); pivot = Vector(((tl.x + th.x) / 2, (tl.y + th.y) / 2, 0))
    frames = [(i / 4 / 4, 0) for i in range(4)] + [(i / 4 / 4, 20) for i in range(4)]
    def stage(f):
        f0, f1 = act.frame_range; k = f0 + (f1 - f0) * f[0]; sc.frame_set(int(k), subframe=k % 1); root.rotation_euler.z = 0; bpy.context.view_layer.update()
        turn = Matrix.Translation(pivot) @ Matrix.Rotation(rad(-f[1] - 7), 4, "Z") @ Matrix.Translation(-pivot)
        for o in turret: o.matrix_world = turn @ base[o]
        root.rotation_euler.z = rad(f[1])
    view = dict(S=3.2, res=(600, 400), up=.85, D=16)

# Φως σε δωμάτιο: απαλό από πάνω, λίγο πιο ζεστό από τη μία πλευρά.
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes["Background"]; bg.inputs[0].default_value = (.62, .67, .74, 1); bg.inputs[1].default_value = .55
big = view["S"]
for loc, en, col in (((-1.1, -1.5, 1.9), 95, (1, .94, .85)), ((1.5, .9, 1.4), 80, (.78, .88, 1)), ((.6, -1.8, .5), 14, (.95, .97, 1))):
    l = bpy.data.lights.new("l", "AREA"); l.energy = en * big * big / 2; l.size = big * .6; l.color = col; o = bpy.data.objects.new("l", l); sc.collection.objects.link(o); o.location = Vector(loc) * big; o.rotation_euler = (Vector((0, 0, .4 * big)) - o.location).to_track_quat("-Z", "Y").to_euler()
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
aim = Vector((0, 0, view["up"])); cam.location = (0, -view["D"], 1.4); cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler(); cam.data.sensor_fit = "VERTICAL"; cam.data.angle_y = 2 * math.atan(view["S"] / 2 / (aim - cam.location).length)
sc.render.engine = "CYCLES"; sc.cycles.samples = 40; sc.cycles.use_denoising = kind == "tank" or kind == "gunman"; sc.cycles.max_bounces = 4; sc.render.film_transparent = True; sc.render.use_persistent_data = False
sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = .4
sc.render.resolution_x, sc.render.resolution_y = view["res"]; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
from bpy_extras.object_utils import world_to_camera_view
bpy.context.view_layer.update(); print("FOOT", kind, round(1 - world_to_camera_view(sc, cam, Vector()).y, 4))
for i, f in enumerate(frames):
    if only and i not in only: continue
    stage(f); sc.render.filepath = f"{out}/{kind}-{i:02d}.png"; bpy.ops.render.render(write_still=True)
