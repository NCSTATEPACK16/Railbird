#!/usr/bin/env python3
"""
Railbird v3.5 Colab NB 1:
  1. 6-frame Animated Late-Night Lounge Title Backdrop (960x360) with glowing banker's lamp & subtle light flicker
  2. Drills Hub Lounge Backdrop (960x360)
  3. 6-frame Shimmering 3D Brass RAILBIRD Marquee Logo (360x64 x 6 = 2160x64)
  4. Ring-Free Tuned Blender 3D-to-Pixel Tables (4 floors x landscape 960x360 & portrait 360x780)
     so spots.json pixel brass rings align dead-center with chip stacks.
All assets Bayer-dithered & locked to 31-color /content/railbird.hex with binary alpha (0/255).
"""
import os
import subprocess
import sys
import time
import zipfile
from pathlib import Path

t0 = time.time()
print("[NB 1] Installing headless Blender + Pillow/numpy...", flush=True)
env = {**os.environ, "DEBIAN_FRONTEND": "noninteractive"}
subprocess.run(["apt-get", "update", "-qq"], check=True, env=env)
subprocess.run(["apt-get", "install", "-y", "-qq", "blender"], check=True, env=env)
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "pillow", "numpy"], check=True)

BLENDER_SCRIPT = r'''
import math, os
import bpy
from mathutils import Vector

OUT = "/content/nb1_raw"
os.makedirs(OUT, exist_ok=True)

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def setup_cycles(w, h, samples=6, transparent=False):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 3
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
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
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.015, 0.010, 0.028, 1.0)
    bg.inputs[1].default_value = 0.25

def make_mat(name, color, rough=0.6, metallic=0.0, emission=0.0):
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

# =========================================================================
# 1. RING-FREE TUNED TABLES (4 floors x landscape + portrait)
# =========================================================================
FLOORS = {
    "lounge":        {"felt": (0.04, 0.34, 0.16), "wall": (0.18, 0.04, 0.09), "rail": (0.20, 0.11, 0.07), "lamp": (1.0, 0.86, 0.62)},
    "atlantic_city": {"felt": (0.05, 0.24, 0.36), "wall": (0.22, 0.14, 0.10), "rail": (0.24, 0.14, 0.09), "lamp": (0.92, 0.90, 0.82)},
    "vegas":         {"felt": (0.36, 0.07, 0.09), "wall": (0.16, 0.03, 0.07), "rail": (0.18, 0.09, 0.06), "lamp": (1.0, 0.80, 0.56)},
    "monaco":        {"felt": (0.07, 0.10, 0.22), "wall": (0.12, 0.09, 0.20), "rail": (0.14, 0.08, 0.06), "lamp": (1.0, 0.85, 0.55)},
}

def render_table(floor_id, portrait=False):
    clear_scene()
    w, h = (360, 780) if portrait else (960, 360)
    setup_cycles(w, h, samples=6, transparent=False)
    cfg = FLOORS[floor_id]

    m_felt = make_mat("Felt", cfg["felt"], rough=0.88)
    m_rail = make_mat("Rail", cfg["rail"], rough=0.35)
    m_wall = make_mat("Wall", cfg["wall"], rough=0.75)

    # Felt oval (NO 3D rings so spots.json pixel rings align dead-center!)
    bpy.ops.mesh.primitive_cylinder_add(vertices=72, radius=1.0, depth=0.12, location=(0, 0, -0.06))
    felt = bpy.context.active_object
    felt.scale = (4.6, 2.7, 1.0)
    felt.data.materials.append(m_felt)

    # Padded mahogany rail
    bpy.ops.mesh.primitive_torus_add(
        major_segments=72, minor_segments=20,
        major_radius=1.0, minor_radius=0.075, location=(0, 0, 0.06)
    )
    rail = bpy.context.active_object
    rail.scale = (4.65, 2.75, 1.35)
    rail.data.materials.append(m_rail)

    # Back wall
    bpy.ops.mesh.primitive_plane_add(size=16, location=(0, 3.2, 2.0), rotation=(math.radians(90), 0, 0))
    wall = bpy.context.active_object
    wall.data.materials.append(m_wall)

    # Warm overhead card-room lamp
    bpy.ops.object.light_add(type='AREA', location=(0, -0.35, 3.4))
    lamp = bpy.context.active_object
    lamp.data.energy = 135
    lamp.data.size = 3.2
    lamp.data.color = cfg["lamp"]

    # Subtle warm rim on back wall
    bpy.ops.object.light_add(type='POINT', location=(0, 2.4, 1.8))
    rim = bpy.context.active_object
    rim.data.energy = 26
    rim.data.color = (1.0, 0.72, 0.42)

    bpy.ops.object.camera_add(location=(0, -5.4, 4.9) if not portrait else (0, -6.0, 5.4))
    cam = bpy.context.active_object
    cam.data.lens = 28 if not portrait else 34
    look_at(cam, (0, 0.25, -0.05))
    bpy.context.scene.camera = cam

    fname = f"table_portrait_{floor_id}.png" if portrait else f"table_{floor_id}.png"
    bpy.context.scene.render.filepath = os.path.join(OUT, fname)
    bpy.ops.render.render(write_still=True)
    print(f"[BLENDER] Rendered ring-free {fname}", flush=True)

for fid in FLOORS:
    render_table(fid, portrait=False)
    render_table(fid, portrait=True)

# =========================================================================
# 2. ANIMATED LATE-NIGHT LOUNGE TITLE BACKDROP (6 frames, 960x360) + DRILLS BACKDROP
# =========================================================================
def build_title_lounge():
    clear_scene()
    setup_cycles(960, 360, samples=6, transparent=False)

    m_wall = make_mat("BurgundyWall", (0.19, 0.04, 0.09), rough=0.78)
    m_wainscot = make_mat("WoodWainscot", (0.17, 0.09, 0.06), rough=0.42)
    m_felt = make_mat("LoungeFelt", (0.04, 0.30, 0.14), rough=0.88)
    m_brass = make_mat("Brass", (0.85, 0.64, 0.26), rough=0.25, metallic=0.85)
    m_shade = make_mat("GreenGlass", (0.10, 0.56, 0.24), rough=0.18, emission=0.85)
    m_velvet = make_mat("VelvetCurtain", (0.26, 0.05, 0.12), rough=0.85)
    m_gold_glow = make_mat("GoldGlow", (1.0, 0.84, 0.45), rough=0.2, emission=3.0)

    # Back wall + mahogany wainscoting
    bpy.ops.mesh.primitive_plane_add(size=18, location=(0, 3.6, 2.0), rotation=(math.radians(90), 0, 0))
    bpy.context.active_object.data.materials.append(m_wall)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 3.5, 0.35), scale=(18, 0.15, 1.4))
    bpy.context.active_object.data.materials.append(m_wainscot)
    # Brass chair rail
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 3.42, 1.05), scale=(18, 0.08, 0.06))
    bpy.context.active_object.data.materials.append(m_brass)

    # Velvet side curtains (left & right framing columns)
    for side in (-1, 1):
        for k in range(3):
            x = side * (4.1 + k * 0.45)
            bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.35, depth=5.5, location=(x, 2.9 - k * 0.12, 2.0))
            bpy.context.active_object.data.materials.append(m_velvet)

    # Foreground poker table curve (low in frame so menu buttons sit cleanly above it)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=1.0, depth=0.15, location=(0, -1.6, -0.55))
    felt = bpy.context.active_object
    felt.scale = (4.8, 2.2, 1.0)
    felt.data.materials.append(m_felt)

    bpy.ops.mesh.primitive_torus_add(major_segments=64, minor_segments=16, major_radius=1.0, minor_radius=0.08, location=(0, -1.6, -0.45))
    rail = bpy.context.active_object
    rail.scale = (4.85, 2.25, 1.3)
    rail.data.materials.append(m_wainscot)

    # Hanging classic green-glass banker's lamp centered high above
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.04, depth=2.0, location=(0, 0.6, 3.5))
    bpy.context.active_object.data.materials.append(m_brass)
    bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=0.95, radius2=0.22, depth=0.55, location=(0, 0.6, 2.45))
    bpy.context.active_object.data.materials.append(m_shade)
    bpy.ops.mesh.primitive_torus_add(major_segments=28, minor_segments=10, major_radius=0.95, minor_radius=0.035, location=(0, 0.6, 2.18))
    bpy.context.active_object.data.materials.append(m_brass)

    # Brass wall sconces left and right
    sconces = []
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.14, depth=0.35, location=(side * 2.8, 3.3, 1.85))
        bpy.context.active_object.data.materials.append(m_brass)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.12, location=(side * 2.8, 3.2, 2.08))
        bpy.context.active_object.data.materials.append(m_gold_glow)
        bpy.ops.object.light_add(type='POINT', location=(side * 2.8, 2.9, 2.05))
        sc = bpy.context.active_object
        sc.data.energy = 38
        sc.data.color = (1.0, 0.72, 0.36)
        sconces.append(sc)

    # Main overhead warm lamp
    bpy.ops.object.light_add(type='SPOT', location=(0, 0.6, 2.15))
    main_lamp = bpy.context.active_object
    main_lamp.data.energy = 260
    main_lamp.data.spot_size = math.radians(108)
    main_lamp.data.spot_blend = 0.55
    main_lamp.data.color = (1.0, 0.84, 0.56)
    look_at(main_lamp, (0, -1.2, -0.5))

    # Subtle ambient fill
    bpy.ops.object.light_add(type='AREA', location=(0, -3.5, 2.2))
    fill = bpy.context.active_object
    fill.data.energy = 24
    fill.data.size = 4.0
    fill.data.color = (0.75, 0.68, 0.90)

    bpy.ops.object.camera_add(location=(0, -5.6, 1.35))
    cam = bpy.context.active_object
    cam.data.lens = 28
    look_at(cam, (0, 1.5, 0.85))
    bpy.context.scene.camera = cam

    # Render 6 subtly breathing/flickering frames for Title
    for i in range(6):
        phase = (i / 6.0) * math.tau
        main_lamp.data.energy = 255 + 22 * math.sin(phase)
        for idx, sc in enumerate(sconces):
            sc.data.energy = 36 + 8 * math.sin(phase + idx * 1.4)
        bpy.context.scene.render.filepath = os.path.join(OUT, f"title_lounge_{i:02d}.png")
        bpy.ops.render.render(write_still=True)
    print("[BLENDER] Rendered 6-frame title_lounge backdrop", flush=True)

    # Render Drills study backdrop (cooler teal-emerald study vibe)
    m_wall.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.06, 0.10, 0.19, 1.0)
    m_velvet.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.09, 0.14, 0.25, 1.0)
    main_lamp.data.energy = 220
    bpy.context.scene.render.filepath = os.path.join(OUT, "drills_backdrop.png")
    bpy.ops.render.render(write_still=True)
    print("[BLENDER] Rendered drills_backdrop.png", flush=True)

build_title_lounge()

# =========================================================================
# 3. 6-FRAME SHIMMERING 3D BRASS "RAILBIRD" MARQUEE (360x64 per frame)
# =========================================================================
def render_marquee():
    clear_scene()
    setup_cycles(360, 64, samples=8, transparent=True)

    m_gold = make_mat("MarqueeGold", (0.98, 0.78, 0.36), rough=0.22, metallic=0.88)
    m_trim = make_mat("MarqueeTrim", (0.24, 0.06, 0.12), rough=0.45)

    bpy.ops.object.text_add(location=(0, 0, 0))
    txt = bpy.context.active_object
    txt.data.body = "RAILBIRD"
    txt.data.align_x = 'CENTER'
    txt.data.align_y = 'CENTER'
    txt.data.extrude = 0.11
    txt.data.bevel_depth = 0.025
    txt.data.bevel_resolution = 2
    txt.data.space_character = 1.12
    txt.rotation_euler = (math.radians(90), 0, 0)
    txt.data.materials.append(m_gold)

    # Dark burgundy backing plaque with subtle bevel
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.18, 0.0), scale=(5.8, 0.08, 1.05))
    plaque = bpy.context.active_object
    plaque.data.materials.append(m_trim)

    # Sweeping specular highlight light + warm key
    bpy.ops.object.light_add(type='AREA', location=(0, -3.5, 1.8))
    key = bpy.context.active_object
    key.data.energy = 110
    key.data.size = 4.0
    key.data.color = (1.0, 0.88, 0.65)

    bpy.ops.object.light_add(type='POINT', location=(-3.2, -1.6, 0.4))
    sweep = bpy.context.active_object
    sweep.data.energy = 180
    sweep.data.color = (1.0, 0.96, 0.82)

    bpy.ops.object.camera_add(location=(0, -6.2, 0.05))
    cam = bpy.context.active_object
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 6.2
    look_at(cam, (0, 0, 0))
    bpy.context.scene.camera = cam

    for i in range(6):
        sweep.location.x = -3.6 + i * 1.44
        bpy.context.scene.render.filepath = os.path.join(OUT, f"marquee_{i:02d}.png")
        bpy.ops.render.render(write_still=True)
    print("[BLENDER] Rendered 6-frame shimmering RAILBIRD marquee", flush=True)

render_marquee()
'''

Path("/content/nb1_blender.py").write_text(BLENDER_SCRIPT)
print("[NB 1] Running headless Blender Cycles renders...", flush=True)
proc = subprocess.Popen(
    ["blender", "--background", "--python", "/content/nb1_blender.py"],
    stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1,
)
for line in proc.stdout:
    if any(k in line for k in ("[BLENDER]", "Saved:", "Error")):
        print(line.rstrip(), flush=True)
if proc.wait() != 0:
    raise RuntimeError(f"Blender failed with exit code {proc.returncode}")

# Quantize all renders to 31-color railbird.hex with ordered Bayer 4x4 dithering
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
INK = (0x19, 0x15, 0x26)
BAYER4 = (np.array([
    [0,  8,  2, 10],
    [12, 4, 14,  6],
    [3, 11,  1,  9],
    [15, 7, 13,  5],
], dtype=np.float32) / 16.0 - 0.5) * 14.0

def quantize_img(im: Image.Image, alpha_outline=False) -> Image.Image:
    rgba = np.array(im.convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape
    alpha = rgba[:, :, 3] > 127
    rgb = rgba[:, :, :3].copy()
    by = np.arange(h)[:, None] % 4
    bx = np.arange(w)[None, :] % 4
    rgb = np.clip(rgb + BAYER4[by, bx, None], 0, 255)
    # Chunked nearest-color search
    out_rgb = np.zeros((h, w, 3), dtype=np.uint8)
    pal_u8 = PAL.astype(np.uint8)
    for y0 in range(0, h, 48):
        y1 = min(h, y0 + 48)
        chunk = rgb[y0:y1]
        rm = (chunk[:, :, None, 0] + PAL[None, None, :, 0]) * 0.5
        dr = chunk[:, :, None, 0] - PAL[None, None, :, 0]
        dg = chunk[:, :, None, 1] - PAL[None, None, :, 1]
        db = chunk[:, :, None, 2] - PAL[None, None, :, 2]
        dist = (2.0 + rm / 256.0) * dr * dr + 4.0 * dg * dg + (2.0 + (255.0 - rm) / 256.0) * db * db
        idx = np.argmin(dist, axis=2)
        out_rgb[y0:y1] = pal_u8[idx]

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = out_rgb
    out[:, :, 3] = np.where(alpha, 255, 0)

    if alpha_outline:
        # Add crisp 1px #191526 ink outline around transparent silhouette
        pad = np.pad(alpha, 1, mode='constant', constant_values=False)
        nbr = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
        edge = (~alpha) & nbr
        out[edge] = (*INK, 255)
    return Image.fromarray(out, "RGBA")

raw_dir = Path("/content/nb1_raw")
out_dir = Path("/content/nb1_quant")
out_dir.mkdir(exist_ok=True)

# Quantize 8 ring-free tables + drills backdrop
for p in sorted(raw_dir.glob("table_*.png")) + [raw_dir / "drills_backdrop.png"]:
    q = quantize_img(Image.open(p), alpha_outline=False)
    q.save(out_dir / p.name)
    print(f"[QUANT] {p.name} ({q.size})", flush=True)

# Quantize 6-frame title lounge backdrop
for i in range(6):
    p = raw_dir / f"title_lounge_{i:02d}.png"
    q = quantize_img(Image.open(p), alpha_outline=False)
    q.save(out_dir / p.name)
print("[QUANT] 6-frame title_lounge_00..05.png", flush=True)

# Quantize and pack 6-frame shimmering marquee strip (2160x64)
strip = Image.new("RGBA", (360 * 6, 64), (0, 0, 0, 0))
for i in range(6):
    q = quantize_img(Image.open(raw_dir / f"marquee_{i:02d}.png"), alpha_outline=True)
    strip.paste(q, (i * 360, 0))
strip.save(out_dir / "title_marquee.png")
print("[QUANT] title_marquee.png (2160x64, 6 frames)", flush=True)

zip_path = Path("/content/v4_nb1_title_tables.zip")
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in sorted(out_dir.glob("*.png")):
        zf.write(p, p.name)

elapsed = (time.time() - t0) / 60.0
print(f"[NB 1 COMPLETE] Packed {len(list(out_dir.glob('*.png')))} assets -> {zip_path} ({zip_path.stat().st_size:,} bytes) in {elapsed:.1f}m", flush=True)
