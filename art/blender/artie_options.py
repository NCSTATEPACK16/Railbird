"""Artie, three 3D-built takes in the Railbird pixel style (A classic, B storyteller, C sharp).

Run inside Blender (any file; it builds into a fresh scene and saves artie_options.blend):
    blender -b --python art/blender/artie_options.py
or, with artie_options.blend open, call render_all() to re-render without rebuilding.

How it gets close to the hand-drawn busts (art/clean/dolly, art/clean/frank):
- Proportions from those sheets: a big head (~40 px wide), shoulders ~76 px, bottom row on the rail.
- Smooth toon shading: every material is a colour ramp of palette colours under one warm key
  light from above-left, so tones come out as flat clusters, not facets.
- Interior lines: an ID + depth pass; where a part sits in front of another, the pixel behind
  takes a darker palette tone (cap brim, collar, vest edge, arms over the torso).
- Faces are hand-placed pixels: small decals (eyes, brows, mouth) stamped at the head bone's
  projected eye and mouth points, so they never shimmer when the head moves.
- 1 px ink outline round the silhouette.
Frames go to art/raw/g3d-artie-<a|b|c>/ at SS x nearest (idle, nod, point).
"""
import math
import os
import shutil
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.path.dirname(bpy.data.filepath)
sys.path.insert(0, HERE)
import render_props as rp  # noqa: E402  shares downsample / despeckle / outline / write_png

REPO = os.path.normpath(os.path.join(HERE, "..", ".."))
N = 96
SS = rp.SS
HEAD_SCALE = 1.14
# rest direction of each hand: along the forearm, from the elbow to the wrist on the cane
HAND_DIR = {side: (Vector((sx * 0.07, -0.2, 0.17)) - Vector((sx * 0.34, -0.04, 0.12))).normalized()
            for sx, side in ((-1, "L"), (1, "R"))}
INK = rp.INK


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def load_palette():
    out = []
    with open(os.path.join(REPO, "art", "palette", "railbird.hex")) as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith(";"):
                out.append(hexrgb(line))
    return np.array(out, dtype=np.int32)


PAL = load_palette()


def srgb_lin(h):
    out = []
    for c in hexrgb(h):
        c /= 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


# ---------------------------------------------------------------- options

OPTIONS = {
    "a": {  # classic: the concept sheet's Artie, warm and kindly
        "title": "A classic",
        "cap": ["3a1a1d", "564142", "7a5945", "ae8a81"],
        "vest": ["322531", "564142", "7a5945"],
        "shirt": ["563226", "ad7e51", "e5a251", "f5ad7e"],
        "plaid": 0.20,
        "cap_tilt": (-8, 0), "cap_lift": 0.0,
        "mustache": False,
        "face": "warm",
    },
    "b": {  # storyteller: cap pushed back, big white mustache, open grin, navy vest, red plaid
        "title": "B storyteller",
        "cap": ["322531", "564142", "7a5945", "ae8a81"],
        "vest": ["191526", "2d3949", "416672"],
        "shirt": ["42162a", "692133", "9a3926", "ca795d"],
        "plaid": 0.22,
        "cap_tilt": (6, 0), "cap_lift": 0.025,
        "mustache": True,
        "face": "grin",
    },
    "c": {  # sharp: burgundy cardigan over a cream shirt, cap tipped low and sideways, reading glasses, smirk
        "title": "C sharp",
        "cap": ["191526", "322531", "564142", "7a5945"],
        "vest": ["3a1a1d", "692133", "9a3926"],
        "shirt": ["ae8a81", "e9d1ba", "ede9dd", "fefefe"],
        "plaid": 0.0,
        "cap_tilt": (-14, 9), "cap_lift": -0.01,
        "mustache": False,
        "face": "sly",
    },
}
SKIN = ["a25e4d", "ca795d", "f5ad7e"]
HAIR = ["adb6c1", "cecdce", "fefefe"]
CANE = ["3a1a1d", "563226", "7a5945"]


# ---------------------------------------------------------------- materials

def reset(m):
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != "OUTPUT_MATERIAL":
            nt.nodes.remove(n)
    return nt


def toon(name, colours, ambient=0.12, plaid=0.0):
    """Diffuse -> light value -> constant ramp of palette colours (dark to light), emitted as is."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    nt = reset(m)
    d = nt.nodes.new("ShaderNodeBsdfDiffuse")
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    nt.links.new(d.outputs[0], s2r.inputs[0])
    bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(s2r.outputs["Color"], bw.inputs[0])
    add = nt.nodes.new("ShaderNodeMath")
    add.operation = "ADD"
    add.inputs[1].default_value = ambient
    nt.links.new(bw.outputs[0], add.inputs[0])
    val = add.outputs[0]
    if plaid:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["Object"], sep.inputs[0])
        bands = []
        for axis in ("X", "Z"):
            mul = nt.nodes.new("ShaderNodeMath")
            mul.operation = "MULTIPLY"
            mul.inputs[1].default_value = 14.0
            nt.links.new(sep.outputs[axis], mul.inputs[0])
            fr = nt.nodes.new("ShaderNodeMath")
            fr.operation = "FRACT"
            nt.links.new(mul.outputs[0], fr.inputs[0])
            lt = nt.nodes.new("ShaderNodeMath")
            lt.operation = "LESS_THAN"
            lt.inputs[1].default_value = 0.34
            nt.links.new(fr.outputs[0], lt.inputs[0])
            bands.append(lt)
        both = nt.nodes.new("ShaderNodeMath")
        both.operation = "ADD"
        nt.links.new(bands[0].outputs[0], both.inputs[0])
        nt.links.new(bands[1].outputs[0], both.inputs[1])
        sub = nt.nodes.new("ShaderNodeMath")
        sub.operation = "MULTIPLY_ADD"
        sub.inputs[1].default_value = -plaid
        nt.links.new(both.outputs[0], sub.inputs[0])
        nt.links.new(val, sub.inputs[2])
        val = sub.outputs[0]
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.interpolation = "CONSTANT"
    cr.elements.remove(cr.elements[1])
    cr.elements[0].color = srgb_lin(colours[0])
    stops = {2: [0.36], 3: [0.24, 0.56], 4: [0.2, 0.44, 0.76]}[len(colours)]
    for pos, hx in zip(stops, colours[1:]):
        cr.elements.new(pos).color = srgb_lin(hx)
    nt.links.new(val, ramp.inputs[0])
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(ramp.outputs[0], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def id_material():
    """Override for the ID pass: R = object pass index, G = view depth."""
    m = bpy.data.materials.get("ArtieID") or bpy.data.materials.new("ArtieID")
    nt = reset(m)
    oi = nt.nodes.new("ShaderNodeObjectInfo")
    div = nt.nodes.new("ShaderNodeMath")
    div.operation = "DIVIDE"
    div.inputs[1].default_value = 64.0
    nt.links.new(oi.outputs["Object Index"], div.inputs[0])
    cam = nt.nodes.new("ShaderNodeCameraData")
    dep = nt.nodes.new("ShaderNodeMapRange")
    dep.inputs["From Min"].default_value = 2.3
    dep.inputs["From Max"].default_value = 3.5
    nt.links.new(cam.outputs["View Z Depth"], dep.inputs["Value"])
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(div.outputs[0], comb.inputs[0])
    nt.links.new(dep.outputs[0], comb.inputs[1])
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(comb.outputs[0], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


# ---------------------------------------------------------------- meshes

def lathe(profile, seg=20):
    """A surface of revolution round z from (r, z) pairs, bottom to top, capped."""
    bm = bmesh.new()
    rings = []
    for k in range(seg):
        a = 2 * math.pi * k / seg
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in profile])
    for k in range(seg):
        A, B = rings[k], rings[(k + 1) % seg]
        for i in range(len(profile) - 1):
            bm.faces.new((A[i], B[i], B[i + 1], A[i + 1]))
    bm.faces.new([rings[k][0] for k in reversed(range(seg))])
    bm.faces.new([rings[k][-1] for k in range(seg)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def sphere(seg=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    return bm


def capsule_between(p0, p1, r0, r1, seg=12):
    """A tapered rounded limb from p0 to p1."""
    p0, p1 = Vector(p0), Vector(p1)
    L = (p1 - p0).length
    prof = [(r0 * 0.4, -r0 * 0.6), (r0, 0.0), (r1, L), (r1 * 0.4, L + r1 * 0.6)]
    bm = lathe(prof, seg)
    rot = Vector((0, 0, 1)).rotation_difference((p1 - p0).normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(p0) @ rot, verts=bm.verts)
    return bm


def set_mode(ob, mode):
    """mode_set with ob active, also when run from a timer or another add-on with no active object."""
    vl = bpy.context.view_layer
    vl.objects.active = ob
    ob.select_set(True)
    win = bpy.context.window_manager.windows[0]
    with bpy.context.temp_override(window=win, view_layer=vl, active_object=ob, object=ob,
                                   selected_objects=[ob], selected_editable_objects=[ob]):
        bpy.ops.object.mode_set(mode=mode)


class Builder:
    def __init__(self, key, spec):
        self.key, self.spec = key, spec
        self.col = bpy.data.collections.new(f"Artie_{key}")
        bpy.context.scene.collection.children.link(self.col)
        self.mats = {
            "skin": toon(f"{key}_skin", SKIN),
            "hair": toon(f"{key}_hair", HAIR, ambient=0.2),
            "cap": toon(f"{key}_cap", spec["cap"]),
            "vest": toon(f"{key}_vest", spec["vest"]),
            "shirt": toon(f"{key}_shirt", spec["shirt"], plaid=spec["plaid"]),
            "cane": toon(f"{key}_cane", CANE),
        }
        self.index = 0
        self.objs = {}

    def add(self, name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), smooth=True, subsurf=True):
        me = bpy.data.meshes.new(f"{self.key}_{name}")
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(f"{self.key}_{name}", me)
        self.col.objects.link(ob)
        ob.location, ob.rotation_euler, ob.scale = loc, [math.radians(a) for a in rot], scale
        me.materials.append(self.mats[mat])
        for p in me.polygons:
            p.use_smooth = smooth
        if subsurf:
            mod = ob.modifiers.new("sub", "SUBSURF")
            mod.levels = mod.render_levels = 1
        self.index += 1
        ob.pass_index = self.index
        self.objs[name] = ob
        return ob

    def build(self):
        s = self.spec
        # torso: rounded shoulders, bottom on the rail (z = 0)
        torso_prof = [(0.32, 0.0), (0.34, 0.2), (0.36, 0.33), (0.31, 0.41), (0.2, 0.455), (0.08, 0.47)]
        self.add("torso", lathe(torso_prof), "shirt", scale=(1, 0.52, 1))
        # vest / cardigan: the same shell a touch larger, open in a V at the front, no shoulders
        vest = lathe([(r * 1.035, z) for r, z in torso_prof[:4]] + [(0.24, 0.44)])
        def in_v(c):  # buttoned below the chest, opening to a V at the collar
            return c.y < 0 and abs(c.x) < 0.17 * max(0.0, c.z - 0.2) / 0.24
        kill = [f for f in vest.faces if in_v(f.calc_center_median())]
        kill += [f for f in vest.faces if f.calc_center_median().z > 0.43]
        bmesh.ops.delete(vest, geom=list(set(kill)), context="FACES")
        self.add("vest", vest, "vest", scale=(1, 0.54, 1))
        for sx in (-1, 1):
            self.add(f"collar_{sx}", sphere(8, 6), "shirt", loc=(sx * 0.055, -0.1, 0.47), rot=(20, sx * -35, 0),
                     scale=(0.06, 0.02, 0.04))
        self.add("neck", lathe([(0.075, 0.42), (0.07, 0.56)], 12), "skin")
        # head: big, a little narrower at the jaw
        head = sphere(18, 12)
        for v in head.verts:
            if v.co.z < 0:
                v.co.x *= 0.86 + 0.14 * (1 + v.co.z)
        self.add("head", head, "skin", loc=(0, -0.01, 0.675), scale=(0.19, 0.175, 0.205))
        self.add("nose", sphere(10, 8), "skin", loc=(0, -0.185, 0.645), scale=(0.042, 0.045, 0.05))
        for sx in (-1, 1):
            self.add(f"ear_{sx}", sphere(8, 6), "skin", loc=(sx * 0.188, 0.0, 0.665), scale=(0.03, 0.022, 0.05))
            self.add(f"hair_{sx}", sphere(10, 8), "hair", loc=(sx * 0.17, 0.02, 0.715), scale=(0.065, 0.13, 0.085))
        self.add("hair_back", sphere(12, 8), "hair", loc=(0, 0.09, 0.69), scale=(0.17, 0.08, 0.1))
        if s["mustache"]:
            for sx in (-1, 1):
                self.add(f"stache_{sx}", sphere(10, 6), "hair", loc=(sx * 0.04, -0.175, 0.6), rot=(0, sx * -18, 0),
                         scale=(0.055, 0.03, 0.025))
        # flat cap: crown + brim, tilted per option
        tx, ty = s["cap_tilt"]
        lift = s["cap_lift"]
        cap = bpy.data.objects.new(f"{self.key}_cap_pivot", None)
        self.col.objects.link(cap)
        cap.location = (0, 0, 0.8 + lift)
        cap.rotation_euler = (math.radians(tx), math.radians(ty), 0)
        crown = self.add("cap", sphere(18, 10), "cap", loc=(0, 0.0, 0.03), scale=(0.215, 0.21, 0.085))
        brim = self.add("brim", sphere(16, 6), "cap", loc=(0, -0.13, 0.0), rot=(-8, 0, 0), scale=(0.185, 0.1, 0.022))
        for ob in (crown, brim):
            ob.parent = cap
        # arms resting forward, hands folded on the cane at the centre
        for sx in (-1, 1):
            self.add(f"upper_{sx}", capsule_between((sx * 0.3, 0.0, 0.36), (sx * 0.34, -0.04, 0.12), 0.085, 0.075),
                     "shirt")
            self.add(f"fore_{sx}", capsule_between((sx * 0.34, -0.04, 0.12), (sx * 0.07, -0.2, 0.17), 0.075, 0.062),
                     "shirt")
        self.add("hand_L", sphere(10, 8), "skin", loc=(-0.045, -0.22, 0.175), scale=(0.075, 0.06, 0.055))
        self.add("hand_R", sphere(10, 8), "skin", loc=(0.04, -0.245, 0.2), scale=(0.075, 0.06, 0.055))
        # index finger and thumb on the right hand, laid along the hand bone (shown per pose)
        self.add("finger", capsule_between((0.0, 0.0, 0.0), (0.0, 0.0, 0.075), 0.02, 0.017), "skin")
        self.add("thumb", capsule_between((0.0, 0.0, 0.0), (0.0, 0.0, 0.085), 0.027, 0.024), "skin")
        self.add("cane", lathe([(0.02, 0.0), (0.02, 0.16)], 8), "cane", loc=(0.0, -0.245, 0.0))
        self.add("cane_top", capsule_between((-0.07, -0.245, 0.16), (0.06, -0.245, 0.16), 0.025, 0.025), "cane")
        # face anchors, moved with the head
        for name, p in (("eyes", (0, -0.18, 0.69)), ("mouth", (0, -0.17, 0.585))):
            e = bpy.data.objects.new(f"{self.key}_face_{name}", None)
            self.col.objects.link(e)
            e.location = p
            self.objs["face_" + name] = e
        self.objs["cap_pivot"] = cap
        self.rig()

    def rig(self):
        ad = bpy.data.armatures.new(f"{self.key}_rig")
        rig = bpy.data.objects.new(f"{self.key}_rig", ad)
        self.col.objects.link(rig)
        self.objs["rig"] = rig
        vl = bpy.context.view_layer
        set_mode(rig, "EDIT")
        eb = ad.edit_bones

        def bone(name, h, t, parent=None):
            b = eb.new(name)
            b.head, b.tail = h, t
            if parent:
                b.parent = eb[parent]

        bone("spine", (0, 0, 0.02), (0, 0, 0.42))
        bone("neck", (0, 0, 0.42), (0, 0, 0.53), "spine")
        bone("head", (0, 0, 0.53), (0, 0, 0.9), "neck")
        for sx, side in ((-1, "L"), (1, "R")):
            bone(f"upper_arm.{side}", (sx * 0.3, 0, 0.36), (sx * 0.34, -0.04, 0.12), "spine")
            bone(f"forearm.{side}", (sx * 0.34, -0.04, 0.12), (sx * 0.07, -0.2, 0.17), f"upper_arm.{side}")
            wrist = Vector((sx * 0.07, -0.2, 0.17))
            bone(f"hand.{side}", wrist, wrist + HAND_DIR[side] * 0.06, f"forearm.{side}")
        bone("cap", (0, 0, 0.78), (0, 0, 0.88), "head")
        set_mode(rig, "OBJECT")
        o = self.objs
        bind = {"torso": "spine", "vest": "spine", "collar_-1": "spine", "collar_1": "spine", "cane": "spine",
                "cane_top": "spine", "neck": "neck", "head": "head", "nose": "head", "ear_-1": "head", "ear_1": "head",
                "hair_-1": "head", "hair_1": "head", "hair_back": "head", "cap_pivot": "cap", "face_eyes": "head",
                "face_mouth": "head", "upper_-1": "upper_arm.L", "upper_1": "upper_arm.R", "fore_-1": "forearm.L",
                "fore_1": "forearm.R", "hand_L": "hand.L", "hand_R": "hand.R", "finger": "hand.R", "thumb": "hand.R",
                "stache_-1": "head", "stache_1": "head"}
        # the index finger points along the hand; the thumb stands across it, on the hand's upper side
        wrist, d = Vector((0.07, -0.2, 0.17)), HAND_DIR["R"]
        side = d.cross(Vector((0, -1, 0))).normalized()
        along = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
        o["finger"].matrix_world = Matrix.Translation(wrist + d * 0.06) @ along
        across = Vector((0, 0, 1)).rotation_difference(side).to_matrix().to_4x4()
        o["thumb"].matrix_world = Matrix.Translation(wrist + d * 0.04 + side * 0.03) @ across
        vl.update()
        for n, b in bind.items():
            if n not in o:
                continue
            ob = o[n]
            mw = ob.matrix_world.copy()
            ob.parent, ob.parent_type, ob.parent_bone = rig, "BONE", b
            vl.update()
            ob.matrix_world = mw
        self.pose()

    def pose(self):
        rig = self.objs["rig"]
        set_mode(rig, "POSE")
        P = rig.pose.bones
        for pb in P:
            pb.rotation_mode = "QUATERNION"

        def clear():
            for pb in P:
                pb.location, pb.rotation_quaternion = (0, 0, 0), (1, 0, 0, 0)
            P["head"].scale = (HEAD_SCALE,) * 3  # the busts' big-head proportions, grown from the neck

        def key(f):
            for pb in P:
                pb.keyframe_insert("location", frame=f)
                pb.keyframe_insert("rotation_quaternion", frame=f)
                pb.keyframe_insert("scale", frame=f)

        def aim(name, d):
            bpy.context.view_layer.update()
            pb = P[name]
            q = (pb.tail - pb.head).normalized().rotation_difference(Vector(d).normalized())
            m = pb.matrix.copy()
            head = m.translation.copy()
            r = q.to_matrix().to_4x4() @ Matrix(m.to_3x3()).to_4x4()
            r.translation = head
            pb.matrix = r
            bpy.context.view_layer.update()

        scene = bpy.context.scene
        scene.frame_set(1)
        clear()
        key(1)
        scene.frame_set(11)  # nod
        clear()
        P["head"].rotation_quaternion = Quaternion((1, 0, 0), math.radians(14))
        P["spine"].location = (0, -1 / 96, 0)
        key(11)
        scene.frame_set(21)  # point down and to the right
        clear()
        aim("upper_arm.R", (0.12, -0.35, -0.93))
        aim("forearm.R", (0.1, -0.95, -0.3))
        P["head"].rotation_quaternion = Quaternion((0, 1, 0), math.radians(-12)) @ Quaternion((1, 0, 0), math.radians(6))
        key(21)
        set_mode(rig, "OBJECT")
        scene.frame_set(1)


# ---------------------------------------------------------------- faces (hand-placed pixels)
# Keys: K ink, W eye white, P pupil, S skin shadow, D deep skin shadow, H white hair, G grey hair,
# T teeth, M mouth dark, L lip/skin mid, F glasses frame. '.' is transparent.
FACE_COLOURS = {
    "K": "191526", "W": "ede9dd", "P": "2d3949", "S": "ca795d", "D": "a25e4d", "H": "fefefe", "G": "adb6c1",
    "T": "fefefe", "M": "42162a", "L": "f5ad7e", "F": "322531",
}

EYES = {
    "warm": [  # bushy white brows, kind smiling eyes with crow's feet
        "...GHHHHG.......GHHHHG...",
        "..GHHHHHHG.....GHHHHHHG..",
        ".........................",
        ".S.SKKKKKS.....SKKKKKS.S.",
        "S..KWPPWK.......KWPPWK..S",
        "...SKKKKS.......SKKKKS...",
        "....SSSS.........SSSS....",
    ],
    "grin": [  # brows up high, eyes crinkled with delight
        "..GHHHHHHG.....GHHHHHHG..",
        "...GHHHHG.......GHHHHG...",
        ".........................",
        "...SKKKKS.......SKKKKS...",
        "S.KWPPPWK.......KWPPPWK.S",
        ".S.SKKKS.........SKKKS.S.",
        "...SSSS...........SSSS...",
    ],
    "sly": [  # left brow cocked, half-lidded eyes behind round reading glasses
        "..GHHHHHG................",
        ".G.......G.......GHHHHHG.",
        ".FFFFFFFFF.....FFFFFFFFF.",
        "F.KKKKKKK.F...F.KKKKKKK.F",
        "F..KWPPK..FFFFF..KPPWK..F",
        "F..SSSSS..F...F..SSSSS..F",
        ".FFFFFFFFF.....FFFFFFFFF.",
    ],
}
EYES_SHUT = {  # the nod: eyes closed in contentment
    "warm": [
        "...GHHHHG.......GHHHHG...",
        "..GHHHHHHG.....GHHHHHHG..",
        ".........................",
        ".........................",
        "S..SKKKKS.......SKKKKS..S",
        "...KSSSSK.......KSSSSK...",
        "....SSSS.........SSSS....",
    ],
    "grin": [
        "..GHHHHHHG.....GHHHHHHG..",
        "...GHHHHG.......GHHHHG...",
        ".........................",
        ".........................",
        "S..KKKKKK.......KKKKKK..S",
        ".S.S....S.......S....S.S.",
        ".........................",
    ],
}
MOUTHS = {
    "warm": [
        "S.D...........D.S",
        "..DK.........KD..",
        "....KKKKKKKKK....",
        ".....DSSSSSD.....",
    ],
    "grin": [
        "..D.............D..",
        "...DKKKKKKKKKKKD...",
        "....KTTTTTTTTTK....",
        "....KTTTTTTTTTK....",
        ".....KMMMMMMMK.....",
        "......KKKKKKK......",
    ],
    "sly": [
        "..............D.",
        ".............K..",
        "....KKKKKKKKK...",
        ".....SSSS.......",
    ],
}


def stamp(img, rows, cx, cy):
    h, w = len(rows), len(rows[0])
    x0, y0 = cx - w // 2, cy - h // 2
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            x, y = x0 + i, y0 + j
            if ch == "." or not (0 <= x < img.shape[1] and 0 <= y < img.shape[0]) or img[y, x, 3] == 0:
                continue
            img[y, x, :3] = hexrgb(FACE_COLOURS[ch])


# ---------------------------------------------------------------- pixel passes

def darker(rgb):
    """The palette tone nearest to a darkened copy of rgb (never rgb itself)."""
    target = np.array(rgb, dtype=np.int32) * 0.6
    d = ((PAL - target) ** 2).sum(axis=1)
    for i in np.argsort(d):
        if tuple(PAL[i]) != tuple(rgb):
            return PAL[i]
    return np.array(INK)


def interior_lines(art, idp, eps=6):
    """Where a part sits in front of another, the pixel behind becomes a darker tone."""
    out = art.copy()
    h, w = art.shape[:2]
    ids, depth = idp[:, :, 0].astype(int), idp[:, :, 1].astype(int)
    cache = {}
    for y in range(h):
        for x in range(w):
            if art[y, x, 3] == 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                qx, qy = x + dx, y + dy
                if not (0 <= qx < w and 0 <= qy < h) or art[qy, qx, 3] == 0:
                    continue
                if ids[qy, qx] != ids[y, x] and depth[qy, qx] + eps < depth[y, x]:
                    c = tuple(int(v) for v in art[y, x, :3])
                    if c not in cache:
                        cache[c] = darker(c)
                    out[y, x, :3] = cache[c]
                    break
    return out


def project(scene, ob):
    from bpy_extras.object_utils import world_to_camera_view
    v = world_to_camera_view(scene, scene.camera, ob.matrix_world.translation)
    return int(round(v.x * N - 0.5)), int(round((1 - v.y) * N - 0.5))


# ---------------------------------------------------------------- scene + render

def setup_scene():
    scene = bpy.context.scene
    cam = bpy.data.objects.get("ArtieCam")
    if cam is None:
        cd = bpy.data.cameras.new("ArtieCam")
        cd.type, cd.ortho_scale = "ORTHO", 1.0
        cam = bpy.data.objects.new("ArtieCam", cd)
        scene.collection.objects.link(cam)
    cam.location, cam.rotation_euler = (0, -3, 0.5), (math.radians(90), 0, 0)
    scene.camera = cam
    key = bpy.data.objects.get("ArtieKey")
    if key is None:
        key = bpy.data.objects.new("ArtieKey", bpy.data.lights.new("ArtieKey", "SUN"))
        scene.collection.objects.link(key)
    key.data.energy, key.data.angle = 3.0, 0.0
    key.rotation_euler = Vector((0.35, 0.75, -0.55)).normalized().to_track_quat("-Z", "Y").to_euler()
    if scene.world is None:
        scene.world = bpy.data.worlds.new("ArtieWorld")
    scene.world.color = (0, 0, 0)
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    r = scene.render
    r.resolution_x = r.resolution_y = N * SS
    r.resolution_percentage = 100
    r.film_transparent = True
    r.filter_size = 0.0
    scene.eevee.taa_render_samples = 1
    scene.view_settings.view_transform, scene.view_settings.look = "Standard", "None"
    scene.frame_start, scene.frame_end = 1, 21


FRAMES = {"idle": 1, "nod": 11, "point": 21}


def render_option(key, tmp):
    scene, vl = bpy.context.scene, bpy.context.view_layer
    spec = OPTIONS[key]
    for lc in vl.layer_collection.children:
        lc.exclude = lc.name != f"Artie_{key}"
    finger = bpy.data.objects[f"{key}_finger"]
    thumb = bpy.data.objects.get(f"{key}_thumb")  # absent in blends built before the thumb existed
    if thumb:
        thumb.hide_render = True
    out_dir = os.path.join(REPO, "art", "raw", f"g3d-artie-{key}")
    os.makedirs(out_dir, exist_ok=True)
    idm = id_material()
    written = []
    for motion, f in FRAMES.items():
        scene.frame_set(f)
        finger.hide_render = motion != "point"
        art = rp.despeckle(rp.downsample(rp.render_rgba(scene, os.path.join(tmp, f"{key}_{motion}.png"))))
        vl.material_override = idm
        try:
            idp = rp.downsample(rp.render_rgba(scene, os.path.join(tmp, f"{key}_{motion}_id.png")))
        finally:
            vl.material_override = None
        art = interior_lines(art, idp)
        face = spec["face"]
        eyes = EYES_SHUT.get(face, EYES[face]) if motion == "nod" else EYES[face]
        stamp(art, eyes, *project(scene, bpy.data.objects[f"{key}_face_eyes"]))
        stamp(art, MOUTHS[face], *project(scene, bpy.data.objects[f"{key}_face_mouth"]))
        art = rp.outline(art)
        name = f"artie3d{key}_{motion}.png"
        rp.write_png(os.path.join(out_dir, name), art, scale=SS)
        written.append(name)
    finger.hide_render = False
    if thumb:
        thumb.hide_render = False
    for lc in vl.layer_collection.children:
        lc.exclude = False
    return written


def render_all(keys=("a", "b", "c")):
    setup_scene()
    tmp = tempfile.mkdtemp(prefix="rb-artie-opts-")
    try:
        return {k: render_option(k, tmp) for k in keys}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def build_all():
    bpy.ops.wm.read_homefile(use_empty=True)
    setup_scene()
    for k, spec in OPTIONS.items():
        Builder(k, spec).build()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "artie_options.blend"))


if __name__ == "__main__":
    build_all()
    print(render_all())
