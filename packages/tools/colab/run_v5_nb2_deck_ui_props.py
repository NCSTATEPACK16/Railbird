#!/usr/bin/env python3
"""
Railbird v4 App-Ready Colab NB 2: Illustrated Royal Court Cards, Dealer Chip Tray, Hanging Banker's Lamp,
Animated Streak Flame, Bankroll Chip Icon, & Blender Cycles Showdown Confetti/Victory FX.
All outputs locked strictly to 31-color /content/railbird.hex with binary alpha (0/255).
"""
import os
import subprocess
import sys
import time
import zipfile
from pathlib import Path

t0 = time.time()
print("[NB 2] Installing headless Blender + Pillow/numpy...", flush=True)
env = {**os.environ, "DEBIAN_FRONTEND": "noninteractive"}
subprocess.run(["apt-get", "update", "-qq"], check=True, env=env)
subprocess.run(["apt-get", "install", "-y", "-qq", "blender"], check=True, env=env)
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "pillow", "numpy"], check=True)

import numpy as np
from PIL import Image

def load_palette(hex_path):
    cols = []
    for line in Path(hex_path).read_text().splitlines():
        h = line.split(";")[0].strip().lstrip("#")
        if len(h) == 6:
            cols.append((int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)))
    assert len(cols) == 31
    return np.array(cols, dtype=np.float32)

PAL = load_palette("/content/railbird.hex")
PAL_U8 = PAL.astype(np.uint8)
INK = np.array([0x19, 0x15, 0x26], dtype=np.uint8)

def snap_palette(rgb_u8: np.ndarray) -> np.ndarray:
    rgb = rgb_u8.astype(np.float32)
    rm = (rgb[:, :, None, 0] + PAL[None, None, :, 0]) * 0.5
    dr = rgb[:, :, None, 0] - PAL[None, None, :, 0]
    dg = rgb[:, :, None, 1] - PAL[None, None, :, 1]
    db = rgb[:, :, None, 2] - PAL[None, None, :, 2]
    dist = (2.0 + rm / 256.0) * dr * dr + 4.0 * dg * dg + (2.0 + (255.0 - rm) / 256.0) * db * db
    return PAL_U8[np.argmin(dist, axis=2)]

def slice_chroma_prop(cell: Image.Image, tw: int, th: int, pad_px=1, outline=True, tight_green=False) -> Image.Image:
    arr = np.array(cell.convert("RGB"), dtype=np.int32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    if tight_green:
        # Tight neon-green key for emerald lamp glass so glass shade stays solid!
        is_bg = (g > 215) & (r < 85) & (b < 85)
    else:
        is_bg = (g > 175) & (g - np.maximum(r, b) > 55)
    fg = ~is_bg
    ys, xs = np.where(fg)
    if len(xs) == 0:
        return Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop_rgb = cell.crop((x0, y0, x1, y1)).convert("RGB")
    crop_mask = Image.fromarray((fg[y0:y1, x0:x1].astype(np.uint8) * 255), "L")

    cw, ch = crop_rgb.size
    scale = min((tw - 2 * pad_px) / cw, (th - 2 * pad_px) / ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    rs_rgb = np.array(crop_rgb.resize((nw, nh), Image.Resampling.BILINEAR), dtype=np.uint8)
    rs_m = np.array(crop_mask.resize((nw, nh), Image.Resampling.BILINEAR)) > 140

    if not tight_green:
        r2, g2, b2 = rs_rgb[:, :, 0].astype(np.int32), rs_rgb[:, :, 1].astype(np.int32), rs_rgb[:, :, 2].astype(np.int32)
        spill = (g2 > np.maximum(r2, b2) + 25) & (g2 > 110)
        rs_rgb[spill, 1] = np.maximum(r2[spill], b2[spill]).astype(np.uint8)

    snapped = snap_palette(rs_rgb)
    ox = (tw - nw) // 2
    oy = (th - nh) // 2
    out = np.zeros((th, tw, 4), dtype=np.uint8)
    out_m = np.zeros((th, tw), dtype=bool)
    out[oy:oy + nh, ox:ox + nw, :3] = snapped
    out[oy:oy + nh, ox:ox + nw, 3] = np.where(rs_m, 255, 0)
    out_m[oy:oy + nh, ox:ox + nw] = rs_m

    if outline:
        pad = np.pad(out_m, 1, mode='constant', constant_values=False)
        nbr = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
        edge = (~out_m) & nbr
        out[edge, :3] = INK
        out[edge, 3] = 255
    return Image.fromarray(out, "RGBA")

refs_dir = Path("/content/v5_prop_refs")
refs_dir.mkdir(exist_ok=True)
with zipfile.ZipFile("/content/v5_prop_masters.zip") as zf:
    zf.extractall(refs_dir)

out_dir = Path("/content/v5_nb2_out")
out_dir.mkdir(exist_ok=True)

# 1. Slice Gemini Royal Court Cards Master (2x2 -> K, Q, J, A-spades at 32x38 for crisp card center inlay)
cc = Image.open(refs_dir / "court_cards_master.jpg").convert("RGB")
cw, ch = cc.size[0] // 2, cc.size[1] // 2
court_cells = [
    ("court_k_v4.png",  (0, 0, cw, ch)),
    ("court_q_v4.png",  (cw, 0, cw * 2, ch)),
    ("court_j_v4.png",  (0, ch, cw, ch * 2)),
    ("court_as_v4.png", (cw, ch, cw * 2, ch * 2)),
]
for fname, box in court_cells:
    im = slice_chroma_prop(cc.crop(box), 32, 38, pad_px=1, outline=True)
    im.save(out_dir / fname)
    print(f"[NB 2] Sliced {fname} (32x38)", flush=True)

# 2. Slice Gemini HUD & Table Props Master (2x3)
hp = Image.open(refs_dir / "hud_props_master.jpg").convert("RGB")
pw, ph = hp.size[0] // 3, hp.size[1] // 2

dealer_tray = slice_chroma_prop(hp.crop((0, 0, pw, ph)), 84, 48, pad_px=1, outline=True)
dealer_tray.save(out_dir / "dealer_tray.png")

banker_lamp = slice_chroma_prop(hp.crop((pw, 0, pw * 2, ph)), 68, 48, pad_px=1, outline=True, tight_green=True)
banker_lamp.save(out_dir / "banker_lamp.png")

hud_chips = slice_chroma_prop(hp.crop((pw * 2, 0, pw * 3, ph)), 24, 24, pad_px=1, outline=True)
hud_chips.save(out_dir / "hud_chips_icon.png")

# 3 flame stages -> build 6-frame smooth dancing flame strip (144x24, 6 frames of 24x24)
f0 = slice_chroma_prop(hp.crop((0, ph, pw, ph * 2)), 24, 24, pad_px=1, outline=False)
f1 = slice_chroma_prop(hp.crop((pw, ph, pw * 2, ph * 2)), 24, 24, pad_px=1, outline=False)
f2 = slice_chroma_prop(hp.crop((pw * 2, ph, pw * 3, ph * 2)), 24, 24, pad_px=1, outline=False)
f1_flip = f1.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
f2_flip = f2.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
flame_frames = [f0, f1, f2, f1_flip, f2_flip, f1]
flame_strip = Image.new("RGBA", (24 * 6, 24), (0, 0, 0, 0))
for i, fim in enumerate(flame_frames):
    flame_strip.paste(fim, (i * 24, 0))
flame_strip.save(out_dir / "hud_streak_flame.png")
print("[NB 2] Sliced dealer_tray, banker_lamp, hud_chips_icon, hud_streak_flame (6 frames)", flush=True)

# 3. Blender Cycles 8-frame Gold Confetti Burst FX (128x96 x 8 = 1024x96) for Big Wins!
BLENDER_FX = r'''
import math, os, random
import bpy
from mathutils import Vector

OUT = "/content/nb2_fx_raw"
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 4
scene.cycles.use_denoising = False
scene.render.resolution_x = 128
scene.render.resolution_y = 96
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Standard'

def make_mat(name, col, em=1.2):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1.0)
    b.inputs["Emission Color"].default_value = (*col, 1.0)
    b.inputs["Emission Strength"].default_value = em
    return m

mats = [
    make_mat("Gold", (1.0, 0.82, 0.42), 1.4),
    make_mat("Magenta", (0.88, 0.22, 0.52), 1.2),
    make_mat("Cream", (0.98, 0.96, 0.90), 1.2),
]

rng = random.Random(2026)
pieces = []
for i in range(28):
    ang = rng.uniform(0, math.tau)
    spd = rng.uniform(0.6, 2.2)
    bpy.ops.mesh.primitive_plane_add(size=0.14, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.data.materials.append(mats[i % len(mats)])
    pieces.append((obj, math.cos(ang) * spd, math.sin(ang) * spd + 0.6, rng.uniform(-6, 6)))

bpy.ops.object.camera_add(location=(0, -5.0, 0))
cam = bpy.context.active_object
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 3.8
cam.rotation_euler = (math.radians(90), 0, 0)
scene.camera = cam

for f in range(8):
    t = (f + 1) * 0.14
    for obj, vx, vz, spin in pieces:
        obj.location.x = vx * t
        obj.location.z = vz * t - 1.2 * t * t
        obj.rotation_euler = (spin * t, spin * 0.7 * t, spin * 0.4 * t)
    scene.render.filepath = os.path.join(OUT, f"conf_{f:02d}.png")
    bpy.ops.render.render(write_still=True)
print("[BLENDER] Rendered 8-frame gold confetti burst", flush=True)
'''

Path("/content/nb2_fx.py").write_text(BLENDER_FX)
proc = subprocess.Popen(["blender", "--background", "--python", "/content/nb2_fx.py"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
for line in proc.stdout:
    if any(k in line for k in ("[BLENDER]", "Saved:", "Error")):
        print(line.rstrip(), flush=True)
if proc.wait() != 0:
    raise RuntimeError("Blender FX failed")

conf_strip = Image.new("RGBA", (128 * 8, 96), (0, 0, 0, 0))
for f in range(8):
    raw = np.array(Image.open(f"/content/nb2_fx_raw/conf_{f:02d}.png").convert("RGBA"))
    a = raw[:, :, 3] > 127
    sn = snap_palette(raw[:, :, :3])
    out = np.zeros_like(raw)
    out[:, :, :3] = sn
    out[:, :, 3] = np.where(a, 255, 0)
    conf_strip.paste(Image.fromarray(out, "RGBA"), (f * 128, 0))
conf_strip.save(out_dir / "fx_confetti.png")

zip_path = Path("/content/v5_nb2_deck_ui_props.zip")
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in sorted(out_dir.glob("*.png")):
        zf.write(p, p.name)

elapsed = (time.time() - t0) / 60.0
print(f"[NB 2 COMPLETE] Packed {len(list(out_dir.glob('*.png')))} deck/UI/FX assets -> {zip_path} ({zip_path.stat().st_size:,} bytes) in {elapsed:.1f}m", flush=True)
