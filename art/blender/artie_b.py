"""Artie, option B (storyteller), as the full G7 sheet: eight 96x96 cells (docs/PLAN.md, G7).

Run inside Blender:
    blender -b --python art/blender/artie_b.py
It builds option B with artie_options.Builder into a fresh scene, keys one pose per frame (1-8),
saves artie_b.blend and renders art/raw/g3d-artie-b-sheet/artie_b_<n>_<cell>.png at SS x.
Then:  node art/blender/clean_trial.ts g3d-artie-b-sheet

Cells (G7 order): 1 idle, 2 blink (shoulders 1 px lower), 3 advising with a finger raised and a
wink, 4 pointing down-right at the felt, 5 approving nod, 6 thumbs up, 7 wince (pushing the cap up,
hand on the forehead), 8 shrug with a wry half-smile.
The body, light and interior lines come from the 3D scene; the face is hand-placed pixels.
"""
import math
import os
import shutil
import sys
import tempfile

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.path.dirname(bpy.data.filepath)
sys.path.insert(0, HERE)
import artie_options as ao  # noqa: E402
import render_props as rp  # noqa: E402

KEY = "b"
OUT = os.path.join(ao.REPO, "art", "raw", "g3d-artie-b-sheet")
U = 1 / 96  # one art pixel in the camera frame

# ---------------------------------------------------------------- face pixels
# Rows are built from a left half and a centre column, mirrored for the right side, so both
# eyes match; asymmetric expressions take a separate right half.
HAIR_TONES = {ao.hexrgb(h) for h in ao.HAIR}


def face(left, centre, right=None):
    right = right or left
    return [l + c + r[::-1] for l, c, r in zip(left, centre, right)]


BROWS = ["..GHHHHHHG...", ".GHHHHHHHHG.."]
FOREHEAD = [".......SSSSSS"]
EYE_OPEN = [".............", "S..SKKKKKS...", ".S.KWPPPWK...", "...SKKKKKS...", "....SSSSS...."]
EYE_HAPPY = [".............", "....KKKKK....", "...K.....K...", ".S...........", "............."]
EYE_SHUT = [".............", ".............", "S..SKKKKKS...", "....SSSSS....", "............."]
EYE_SQUEEZE = ["..GGHHH......", "...KK........", ".....KKKK....", "...KK........", "....SS......."]
BROW_SQUEEZE = [".............", "...GHHHHHHG.."]
BROW_RAISED = [".GHHHHHHHG...", "G.........G.."]

C7 = "S......"  # centre column for 7 rows: forehead line, then nothing
C8 = "S" + "." * 7

EYES = {
    "open": face(FOREHEAD + BROWS + EYE_OPEN[:4], C7),
    "blink": face(FOREHEAD + BROWS + EYE_SHUT[:4], C7),
    "happy": face(FOREHEAD + BROWS + EYE_HAPPY[:4], C7),
    "wink": face(FOREHEAD + BROWS + EYE_OPEN[:4], C7, FOREHEAD + BROWS + EYE_HAPPY[:4]),
    "squeeze": face(FOREHEAD + BROW_SQUEEZE + EYE_SQUEEZE[1:5], C7),
    "wry": face(FOREHEAD + BROW_RAISED + EYE_OPEN[:4], C7, FOREHEAD + [".............", BROWS[1]] + EYE_OPEN[:4]),
}

M_SMILE = ["S.D......", "..DK.....", "....KKKKK", ".....DSSS"]
M_GRIN = ["..D......", "...DKKKKK", "....KTTTT", "....KTTTT", ".....KMMM", "......KKK"]
M_GRIMACE = [".........", "..KKKKKKK", "..KTKTKTK", "..KKKKKKK", "D........"]
M_FLAT = [".........", ".........", "....KKKKK", "........."]
MOUTHS = {
    "smile": face(M_SMILE, "..KS"),
    "grin": face(M_GRIN, ".KTTMK"),
    "grimace": face(M_GRIMACE, ".KKK."),
    "half": face(M_FLAT, "..K.", M_SMILE),
}
CHEEKS = face(["SS............", "S............."], "..")


def stamp(img, rows, cx, cy, protect=()):
    """Paint rows centred on (cx, cy); skips transparent pixels and any colour in protect."""
    h, w = len(rows), max(len(r) for r in rows)
    x0, y0 = cx - w // 2, cy - h // 2
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            x, y = x0 + i, y0 + j
            if ch == "." or not (0 <= x < img.shape[1] and 0 <= y < img.shape[0]) or img[y, x, 3] == 0:
                continue
            if tuple(int(v) for v in img[y, x, :3]) in protect:
                continue
            img[y, x, :3] = ao.hexrgb(ao.FACE_COLOURS[ch])


# ---------------------------------------------------------------- poses

CELLS = [  # name, eyes, mouth, cheeks, visible hand parts
    ("idle", "open", "smile", True, ()),
    ("blink", "blink", "smile", True, ()),
    ("advise", "wink", "grin", True, ("finger",)),
    ("point", "open", "grin", True, ("finger",)),
    ("nod", "happy", "smile", True, ()),
    ("thumbs", "happy", "grin", True, ("thumb",)),
    ("wince", "squeeze", "grimace", False, ()),
    ("shrug", "wry", "half", False, ()),
]


def pose_cells(rig):
    ao.set_mode(rig, "POSE")
    P = rig.pose.bones
    for pb in P:
        pb.rotation_mode = "QUATERNION"
    if rig.animation_data:
        rig.animation_data_clear()
    scene = bpy.context.scene

    def clear():
        for pb in P:
            pb.location, pb.rotation_quaternion, pb.scale = (0, 0, 0), (1, 0, 0, 0), (1, 1, 1)
        P["head"].scale = (ao.HEAD_SCALE,) * 3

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

    def reach(name, target):
        bpy.context.view_layer.update()
        aim(name, Vector(target) - P[name].head)

    def head(pitch=0.0, turn=0.0, roll=0.0):
        P["head"].rotation_quaternion = (Quaternion((0, 1, 0), math.radians(turn)) @
                                         Quaternion((0, 0, 1), math.radians(roll)) @
                                         Quaternion((1, 0, 0), math.radians(pitch)))

    for f, (name, *_rest) in enumerate(CELLS, start=1):
        scene.frame_set(f)
        clear()
        if name == "blink":
            P["spine"].location = (0, -U, 0)
        elif name == "advise":  # lean in, right hand up by the face, index finger raised
            aim("upper_arm.R", (0.1, -0.3, -0.95))
            aim("forearm.R", (-0.08, -0.35, 0.93))
            aim("hand.R", (-0.05, -0.2, 0.98))
            head(pitch=4, roll=-5)
        elif name == "point":  # right arm out and down, finger at the felt
            aim("upper_arm.R", (0.2, -0.35, -0.92))
            aim("forearm.R", (-0.08, -0.85, 0.52))  # hand up at chest height, clear of the rail
            aim("hand.R", (0.6, -0.3, -0.75))  # the finger reads down-right on screen
            head(pitch=8, turn=-10)
        elif name == "nod":
            head(pitch=16)
            P["spine"].location = (0, -U, 0)
        elif name == "thumbs":  # right fist up, thumb to the ceiling
            aim("upper_arm.R", (0.12, -0.35, -0.93))
            aim("forearm.R", (0.02, -0.45, 0.89))
            aim("hand.R", (-0.9, -0.4, 0.1))  # fist turned in, so the thumb stands straight up
            head(roll=4)
        elif name == "wince":  # left hand up on the forehead, cap pushed back
            aim("upper_arm.L", (-0.4, -0.33, 0.86))  # elbow up and out to the side
            reach("forearm.L", (-0.1, -0.22, 0.8))
            aim("hand.L", (0.8, -0.2, 0.5))
            P["cap"].rotation_quaternion = Quaternion((1, 0, 0), math.radians(-14))
            P["cap"].location = (0, 0.03, 0)
            head(pitch=6, roll=3)
        elif name == "shrug":  # shoulders up a pixel, forearms out, palms up
            P["spine"].location = (0, U, 0)
            for sx, side in ((-1, "L"), (1, "R")):
                aim(f"upper_arm.{side}", (sx * 0.35, -0.2, -0.91))
                aim(f"forearm.{side}", (sx * 0.2, -0.35, 0.91))
                aim(f"hand.{side}", (sx * 0.5, -0.3, 0.8))
            head(roll=8)
        for pb in P:
            pb.keyframe_insert("location", frame=f)
            pb.keyframe_insert("rotation_quaternion", frame=f)
            pb.keyframe_insert("scale", frame=f)
    ao.set_mode(rig, "OBJECT")
    scene.frame_start, scene.frame_end = 1, len(CELLS)
    scene.frame_set(1)


# ---------------------------------------------------------------- build + render

def build():
    bpy.ops.wm.read_homefile(use_empty=True)
    ao.setup_scene()
    ao.Builder(KEY, ao.OPTIONS[KEY]).build()
    pose_cells(bpy.data.objects[f"{KEY}_rig"])
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "artie_b.blend"))


def render():
    ao.setup_scene()
    scene, vl = bpy.context.scene, bpy.context.view_layer
    obj = bpy.data.objects
    parts = {"finger": obj[f"{KEY}_finger"], "thumb": obj[f"{KEY}_thumb"]}
    tmp = tempfile.mkdtemp(prefix="rb-artie-b-")
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".png"):
            os.remove(os.path.join(OUT, f))
    idm = ao.id_material()
    written = []
    try:
        for n, (name, eyes, mouth, cheeks, show) in enumerate(CELLS, start=1):
            scene.frame_set(n)
            for k, ob in parts.items():
                ob.hide_render = k not in show
            art = rp.despeckle(rp.downsample(rp.render_rgba(scene, os.path.join(tmp, f"{name}.png"))))
            vl.material_override = idm
            try:
                idp = rp.downsample(rp.render_rgba(scene, os.path.join(tmp, f"{name}_id.png")))
            finally:
                vl.material_override = None
            art = ao.interior_lines(art, idp)
            ex, ey = ao.project(scene, obj[f"{KEY}_face_eyes"])
            mx, my = ao.project(scene, obj[f"{KEY}_face_mouth"])
            stamp(art, EYES[eyes], ex, ey - 1)
            if cheeks:
                stamp(art, CHEEKS, mx, my - 4, protect=HAIR_TONES)
            stamp(art, MOUTHS[mouth], mx, my + 1, protect=HAIR_TONES)
            art = rp.outline(art)
            fname = f"artie_b_{n}_{name}.png"
            rp.write_png(os.path.join(OUT, fname), art, scale=rp.SS)
            written.append(fname)
    finally:
        for ob in parts.values():
            ob.hide_render = False
        shutil.rmtree(tmp, ignore_errors=True)
    return written


if __name__ == "__main__":
    build()
    print(render())
