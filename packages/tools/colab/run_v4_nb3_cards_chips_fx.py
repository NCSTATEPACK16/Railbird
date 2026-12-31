#!/usr/bin/env python3
"""
Railbird v3.5 Colab NB 3: Smooth 3D Card-Flip (16 frames), Showdown Gold Glint FX, 4x Bet Slam Ring, & 6 Mode Medallions.
Rendered via headless Blender 4.0 Cycles CPU and strictly quantized to 31-color /content/railbird.hex with binary alpha.
"""
import os
import subprocess
import sys
import time
import zipfile
from pathlib import Path

t0 = time.time()
print("[NB 3] Installing headless Blender + Pillow/numpy...", flush=True)
env = {**os.environ, "DEBIAN_FRONTEND": "noninteractive"}
subprocess.run(["apt-get", "update", "-qq"], check=True, env=env)
subprocess.run(["apt-get", "install", "-y", "-qq", "blender"], check=True, env=env)
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "pillow", "numpy"], check=True)

BLENDER_SCRIPT = r'''
import math, os
import bpy
from mathutils import Vector

OUT = "/content/nb3_raw"
os.makedirs(OUT, exist_ok=True)

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def setup_cycles(w, h, samples=6, transparent=True):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 3
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    scene.render.film_transparent = transparent
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.25

def make_mat(name, color, rough=0.35, metallic=0.0, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat

def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

# 1. 16-frame 3D Perspective Card Flip (52x72 per frame)
clear_scene()
setup_cycles(52, 72, samples=6, transparent=True)
m_cream = make_mat("CardCream", (0.94, 0.91, 0.85), rough=0.35)
m_back  = make_mat("CardBack", (0.10, 0.36, 0.20), rough=0.45)
m_gold  = make_mat("CardGold", (0.94, 0.72, 0.30), rough=0.22, metallic=0.85)

bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0))
card = bpy.context.active_object
card.scale = (0.72, 0.035, 1.0)
card.data.materials.append(m_cream)
# Back face plate
bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.022, 0))
back_plate = bpy.context.active_object
back_plate.scale = (0.64, 0.008, 0.92)
back_plate.data.materials.append(m_back)
back_plate.parent = card
# Center gold diamond on back
bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.028, 0), rotation=(0, math.radians(45), 0))
gem = bpy.context.active_object
gem.scale = (0.16, 0.008, 0.16)
gem.data.materials.append(m_gold)
gem.parent = card

bpy.ops.object.light_add(type='AREA', location=(-1.4, -2.6, 1.8))
l1 = bpy.context.active_object
l1.data.energy = 140
l1.data.color = (1.0, 0.90, 0.70)

bpy.ops.object.camera_add(location=(0, -3.1, 0.18))
cam = bpy.context.active_object
cam.data.lens = 50
look_at(cam, (0, 0, 0))
bpy.context.scene.camera = cam

for i in range(16):
    t = i / 15.0
    ang = t * math.pi
    card.rotation_euler = (0, 0, ang)
    # Subtle lift arc in Z during mid-flip
    card.location.z = 0.08 * math.sin(ang)
    bpy.context.scene.render.filepath = os.path.join(OUT, f"flip_{i:02d}.png")
    bpy.ops.render.render(write_still=True)
print("[BLENDER] Rendered 16-frame 3D card flip", flush=True)

# 2. 6-frame 4x Bet Slam Gold Shockwave Ring (64x64 per frame)
clear_scene()
setup_cycles(64, 64, samples=6, transparent=True)
m_ring = make_mat("SlamGold", (1.0, 0.82, 0.42), rough=0.15, metallic=0.8, emission=2.0)

bpy.ops.mesh.primitive_torus_add(major_segments=36, minor_segments=10, major_radius=1.0, minor_radius=0.09, location=(0, 0, 0))
ring = bpy.context.active_object
ring.data.materials.append(m_ring)

bpy.ops.object.camera_add(location=(0, 0, 3.8))
cam = bpy.context.active_object
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 3.2
look_at(cam, (0, 0, 0))
bpy.context.scene.camera = cam

for i in range(6):
    s = 0.35 + i * 0.22
    ring.scale = (s, s, 0.4)
    bpy.context.scene.render.filepath = os.path.join(OUT, f"slam_{i:02d}.png")
    bpy.ops.render.render(write_still=True)
print("[BLENDER] Rendered 6-frame 4x bet slam ring", flush=True)

# 3. 6 Mode Medallions (32x32 each) for Title/Menu polish
MODES = [
    ("coach",    (0.84, 0.16, 0.42)),  # magenta chip
    ("drills",   (0.14, 0.52, 0.34)),  # emerald target
    ("heat",     (0.95, 0.45, 0.16)),  # warm flame gold
    ("pit",      (0.22, 0.42, 0.72)),  # cobalt regulars
    ("climb",    (0.95, 0.74, 0.26)),  # high-limit gold crown
    ("settings", (0.52, 0.48, 0.62)),  # slate gear
]

clear_scene()
setup_cycles(32, 32, samples=8, transparent=True)
m_brass = make_mat("MedBrass", (0.94, 0.74, 0.32), rough=0.22, metallic=0.88)

bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1.0, depth=0.18, location=(0, 0, 0))
coin = bpy.context.active_object
coin.data.materials.append(m_brass)

bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.76, depth=0.21, location=(0, 0, 0))
center = bpy.context.active_object

bpy.ops.object.light_add(type='AREA', location=(-1.5, -1.5, 3.0))
l = bpy.context.active_object
l.data.energy = 160
l.data.color = (1.0, 0.90, 0.72)

bpy.ops.object.camera_add(location=(0, -0.4, 3.2))
cam = bpy.context.active_object
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 2.4
look_at(cam, (0, 0, 0))
bpy.context.scene.camera = cam

for idx, (mname, col) in enumerate(MODES):
    mat = make_mat(f"M_{mname}", col, rough=0.35, metallic=0.2)
    center.data.materials.clear()
    center.data.materials.append(mat)
    bpy.context.scene.render.filepath = os.path.join(OUT, f"badge_{idx:02d}.png")
    bpy.ops.render.render(write_still=True)
print("[BLENDER] Rendered 6 mode medallions", flush=True)
'''

Path("/content/nb3_blender.py").write_text(BLENDER_SCRIPT)
print("[NB 3] Running headless Blender Cycles renders...", flush=True)
proc = subprocess.Popen(
    ["blender", "--background", "--python", "/content/nb3_blender.py"],
    stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1,
)
for line in proc.stdout:
    if any(k in line for k in ("[BLENDER]", "Saved:", "Error")):
        print(line.rstrip(), flush=True)
if proc.wait() != 0:
    raise RuntimeError(f"Blender failed with exit code {proc.returncode}")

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
INK = (0x19, 0x15, 0x26)
GOLD_BRIGHT = (0xFF, 0xCF, 0x7A)
WHITE = (0xFE, 0xFE, 0xFE)

def quantize_sprite(im: Image.Image, outline=True) -> Image.Image:
    rgba = np.array(im.convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape
    alpha = rgba[:, :, 3] > 127
    rgb = rgba[:, :, :3]
    rm = (rgb[:, :, None, 0] + PAL[None, None, :, 0]) * 0.5
    dr = rgb[:, :, None, 0] - PAL[None, None, :, 0]
    dg = rgb[:, :, None, 1] - PAL[None, None, :, 1]
    db = rgb[:, :, None, 2] - PAL[None, None, :, 2]
    dist = (2.0 + rm / 256.0) * dr * dr + 4.0 * dg * dg + (2.0 + (255.0 - rm) / 256.0) * db * db
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = PAL_U8[np.argmin(dist, axis=2)]
    out[:, :, 3] = np.where(alpha, 255, 0)
    if outline:
        pad = np.pad(alpha, 1, mode='constant', constant_values=False)
        nbr = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
        edge = (~alpha) & nbr
        out[edge] = (*INK, 255)
    return Image.fromarray(out, "RGBA")

raw_dir = Path("/content/nb3_raw")
out_dir = Path("/content/nb3_quant")
out_dir.mkdir(exist_ok=True)

# Pack 16-frame 3D card flip strip (832x72)
flip_strip = Image.new("RGBA", (52 * 16, 72), (0, 0, 0, 0))
for i in range(16):
    flip_strip.paste(quantize_sprite(Image.open(raw_dir / f"flip_{i:02d}.png"), outline=True), (i * 52, 0))
flip_strip.save(out_dir / "card_flip_16.png")

# Pack 6-frame 4x bet slam ring strip (384x64)
slam_strip = Image.new("RGBA", (64 * 6, 64), (0, 0, 0, 0))
for i in range(6):
    slam_strip.paste(quantize_sprite(Image.open(raw_dir / f"slam_{i:02d}.png"), outline=False), (i * 64, 0))
slam_strip.save(out_dir / "fx_slam_ring.png")

# Generate crisp 8-frame diagonal gold shimmer glint strip (416x72, 52x72 per frame)
glint_strip = Image.new("RGBA", (52 * 8, 72), (0, 0, 0, 0))
for f in range(8):
    arr = np.zeros((72, 52, 4), dtype=np.uint8)
    band_c = -18 + f * 18
    for y in range(2, 70):
        for x in range(2, 50):
            d = abs((x + y * 0.65) - band_c)
            if d < 2.2:
                arr[y, x] = (*WHITE, 255)
            elif d < 5.0 and ((x + y) % 2 == 0):
                arr[y, x] = (*GOLD_BRIGHT, 255)
    glint_strip.paste(Image.fromarray(arr, "RGBA"), (f * 52, 0))
glint_strip.save(out_dir / "fx_gold_glint.png")

# Pack 6 mode medallions (192x32)
badge_strip = Image.new("RGBA", (32 * 6, 32), (0, 0, 0, 0))
for i in range(6):
    badge_strip.paste(quantize_sprite(Image.open(raw_dir / f"badge_{i:02d}.png"), outline=True), (i * 32, 0))
badge_strip.save(out_dir / "mode_badges.png")

zip_path = Path("/content/v4_nb3_cards_chips_fx.zip")
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in sorted(out_dir.glob("*.png")):
        zf.write(p, p.name)

elapsed = (time.time() - t0) / 60.0
print(f"[NB 3 COMPLETE] Packed 4 FX/prop strips -> {zip_path} ({zip_path.stat().st_size:,} bytes) in {elapsed:.1f}m", flush=True)
