#!/usr/bin/env python3
"""
Railbird v2.5 — Colab Track 1: Headless Blender 3D-to-Pixel Tables, Chips & 3D Card Flips.
Installs headless Blender, renders 4 landscape (960x360) + 4 portrait (360x780) casino tables,
8-frame 3D card-flip sprites (52x72), and 6-frame 3D spinning clay chips (24x24 x 4 colors)
with Cycles, then applies ordered Bayer dithering into the 31-color railbird.hex palette.
Outputs: /content/v3_01_blender.zip
"""
import os, subprocess, sys, time, zipfile
from pathlib import Path

t0 = time.time()
print("[TRACK 1] Checking GPU...", flush=True)
print(subprocess.check_output(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], text=True).strip(), flush=True)

print("[TRACK 1] Installing headless Blender + Pillow/numpy...", flush=True)
subprocess.check_call(["apt-get", "-qq", "update"])
subprocess.check_call(["apt-get", "-qq", "install", "-y", "blender"])
subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "pillow", "numpy"])
print(subprocess.check_output(["blender", "--version"], text=True).splitlines()[0], flush=True)

BLENDER_SCRIPT = Path("/content/render_railbird_3d.py")
BLENDER_SCRIPT.write_text(r'''
import bpy, math, os
from pathlib import Path

RAW = Path("/content/blender_raw")
RAW.mkdir(parents=True, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 6
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.film_transparent = False
    return scene


def make_mat(name, color, roughness=0.5, metallic=0.0, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission
    return mat


THEMES = {
    "lounge":        ((0.03, 0.24, 0.12), (0.20, 0.09, 0.06), (0.24, 0.05, 0.10), (1.0, 0.78, 0.40)),
    "atlantic_city": ((0.06, 0.22, 0.28), (0.18, 0.10, 0.08), (0.10, 0.15, 0.24), (0.98, 0.80, 0.48)),
    "vegas":         ((0.02, 0.28, 0.13), (0.18, 0.07, 0.05), (0.28, 0.04, 0.09), (1.0, 0.76, 0.36)),
    "monaco":        ((0.07, 0.11, 0.22), (0.20, 0.09, 0.07), (0.18, 0.05, 0.14), (1.0, 0.82, 0.48)),
}


def render_table(theme_name, portrait=False):
    scene = reset_scene()
    felt_col, wood_col, wall_col, lamp_col = THEMES[theme_name]
    w, h = (360, 780) if portrait else (960, 360)
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100

    # World dim ink ambient
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.03, 0.02, 0.06, 1.0)
    bg.inputs[1].default_value = 0.45

    m_felt = make_mat("Felt", felt_col, roughness=0.95)
    m_wood = make_mat("Wood", wood_col, roughness=0.38)
    m_wall = make_mat("Wall", wall_col, roughness=0.88)
    m_gold = make_mat("Gold", (0.90, 0.64, 0.32), roughness=0.28, metallic=0.85)
    m_carpet = make_mat("Carpet", (0.09, 0.12, 0.19), roughness=0.95)

    # Carpet floor
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, -0.4))
    bpy.context.active_object.data.materials.append(m_carpet)

    # Back wall + wood wainscoting
    wall_y = 4.6 if portrait else 2.6
    bpy.ops.mesh.primitive_plane_add(size=24, location=(0, wall_y, 3.0), rotation=(math.radians(90), 0, 0))
    bpy.context.active_object.data.materials.append(m_wall)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, wall_y - 0.1, 0.65), scale=(20, 0.15, 1.1))
    bpy.context.active_object.data.materials.append(m_wood)

    # Half-moon felt table surface
    sx = 3.2 if portrait else 4.6
    sy = 4.2 if portrait else 2.35
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=1.0, depth=0.12, location=(0, 0.35, 0.0))
    felt_obj = bpy.context.active_object
    felt_obj.scale = (sx, sy, 1.0)
    felt_obj.data.materials.append(m_felt)

    # Padded mahogany rail torus around the felt
    bpy.ops.mesh.primitive_torus_add(
        major_segments=64, minor_segments=16, major_radius=1.0, minor_radius=0.075,
        location=(0, 0.35, 0.08),
    )
    rail = bpy.context.active_object
    rail.scale = (sx * 1.03, sy * 1.04, 1.2)
    rail.data.materials.append(m_wood)

    # Inner brass trim ring
    bpy.ops.mesh.primitive_torus_add(
        major_segments=64, minor_segments=12, major_radius=0.96, minor_radius=0.012,
        location=(0, 0.35, 0.07),
    )
    trim = bpy.context.active_object
    trim.scale = (sx, sy, 1.0)
    trim.data.materials.append(m_gold)

    # Recessed gold betting rings (Trips, Ante, Blind, Play)
    ring_coords = [
        (0.0, -0.75, 0.22),    # trips
        (-0.55, -1.20, 0.28),  # ante
        (0.55, -1.20, 0.28),   # blind
        (0.0, -1.75, 0.34),    # play
    ] if portrait else [
        (0.0, -0.58, 0.16),
        (-0.58, -0.92, 0.24),
        (0.58, -0.92, 0.24),
        (0.0, -1.36, 0.28),
    ]
    for rx, ry, rad in ring_coords:
        bpy.ops.mesh.primitive_torus_add(
            major_segments=32, minor_segments=8, major_radius=rad, minor_radius=0.016,
            location=(rx, ry, 0.068),
        )
        bpy.context.active_object.data.materials.append(m_gold)

    # Overhead warm top-left table lamp (tuned energy so felt stays rich emerald/warm gold, never washed out)
    bpy.ops.object.light_add(type='AREA', location=(-0.8, 0.0, 3.8))
    key = bpy.context.active_object
    key.data.energy = 135
    key.data.color = lamp_col
    key.data.size = 2.8
    key.rotation_euler = (math.radians(8), math.radians(-12), 0)

    # Subtle rim fill
    bpy.ops.object.light_add(type='POINT', location=(4.2, -2.5, 2.8))
    fill = bpy.context.active_object
    fill.data.energy = 30
    fill.data.color = (0.45, 0.55, 0.85)

    # Camera looking down at the classic Hoyle 3/4 card-room angle showing back wall + rail
    bpy.ops.object.camera_add(
        location=(0, -5.6 if portrait else -5.4, 7.6 if portrait else 4.9),
        rotation=(math.radians(34 if portrait else 48), 0, 0),
    )
    cam = bpy.context.active_object
    cam.data.lens = 42 if portrait else 28
    scene.camera = cam

    prefix = "table_portrait_" if portrait else "table_"
    scene.render.filepath = str(RAW / f"{prefix}{theme_name}.png")
    bpy.ops.render.render(write_still=True)
    print(f"[BLENDER] Rendered {prefix}{theme_name}.png ({w}x{h})", flush=True)


def render_card_flip_frames():
    scene = reset_scene()
    scene.render.film_transparent = True
    scene.render.resolution_x = 52
    scene.render.resolution_y = 72

    m_face = make_mat("CardFace", (0.93, 0.91, 0.86), roughness=0.35)
    m_back = make_mat("CardBack", (0.12, 0.43, 0.29), roughness=0.45)
    m_edge = make_mat("CardEdge", (0.90, 0.64, 0.32), roughness=0.25, metallic=0.6)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0), scale=(1.0, 1.38, 0.04))
    card = bpy.context.active_object
    card.data.materials.append(m_face)
    card.data.materials.append(m_back)
    card.data.materials.append(m_edge)
    # Assign back material to -Z face, face to +Z, gold edge to sides
    for poly in card.data.polygons:
        if poly.normal.z > 0.5:
            poly.material_index = 0
        elif poly.normal.z < -0.5:
            poly.material_index = 1
        else:
            poly.material_index = 2

    bpy.ops.object.light_add(type='AREA', location=(-1.8, 1.2, 3.0))
    light = bpy.context.active_object
    light.data.energy = 160
    light.data.color = (1.0, 0.84, 0.58)
    light.data.size = 2.0

    bpy.ops.object.camera_add(location=(0, 0, 4.2), rotation=(0, 0, 0))
    cam = bpy.context.active_object
    cam.data.lens = 58
    scene.camera = cam

    # 8 smooth perspective flip frames from 0 deg (back) -> 180 deg (face)
    angles = [0, 25, 52, 78, 102, 128, 155, 180]
    for i, deg in enumerate(angles):
        card.rotation_euler = (0, math.radians(180 - deg), 0)
        card.location.z = 0.25 * math.sin(math.radians(deg))
        scene.render.filepath = str(RAW / f"card_flip_{i:02d}.png")
        bpy.ops.render.render(write_still=True)
    print("[BLENDER] Rendered 8 3D card-flip frames", flush=True)


def render_chip_spin_frames():
    chip_colors = {
        "red":     (0.60, 0.22, 0.15),
        "navy":    (0.18, 0.22, 0.29),
        "magenta": (0.78, 0.15, 0.44),
        "gold":    (0.90, 0.64, 0.32),
    }
    for cname, col in chip_colors.items():
        scene = reset_scene()
        scene.render.film_transparent = True
        scene.render.resolution_x = 24
        scene.render.resolution_y = 24

        m_chip = make_mat("Chip", col, roughness=0.4)
        m_spot = make_mat("Spot", (0.93, 0.91, 0.86), roughness=0.35)

        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.85, depth=0.22, location=(0, 0, 0))
        chip = bpy.context.active_object
        chip.data.materials.append(m_chip)

        # 6 cream edge spots parented to chip
        for k in range(6):
            ang = k * math.pi / 3.0
            bpy.ops.mesh.primitive_cube_add(
                size=1,
                location=(0.76 * math.cos(ang), 0.76 * math.sin(ang), 0.0),
                rotation=(0, 0, ang),
                scale=(0.24, 0.14, 0.24),
            )
            spot = bpy.context.active_object
            spot.data.materials.append(m_spot)
            spot.parent = chip

        bpy.ops.object.light_add(type='AREA', location=(-1.6, 1.4, 2.8))
        light = bpy.context.active_object
        light.data.energy = 150
        light.data.color = (1.0, 0.84, 0.58)
        light.data.size = 1.8

        bpy.ops.object.camera_add(location=(0, -2.6, 2.4), rotation=(math.radians(47), 0, 0))
        cam = bpy.context.active_object
        cam.data.lens = 55
        scene.camera = cam

        for i in range(6):
            chip.rotation_euler = (math.radians(15 * math.sin(i * math.pi / 3.0)), 0, math.radians(i * 30))
            scene.render.filepath = str(RAW / f"chip_{cname}_{i:02d}.png")
            bpy.ops.render.render(write_still=True)
    print("[BLENDER] Rendered 24 3D spinning chip frames (4 colors x 6)", flush=True)


for t in THEMES:
    render_table(t, portrait=False)
    render_table(t, portrait=True)
render_card_flip_frames()
render_chip_spin_frames()
''')

print("[TRACK 1] Running headless Blender Cycles renders...", flush=True)
proc = subprocess.Popen(
    ["blender", "--background", "--python", str(BLENDER_SCRIPT)],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
    bufsize=1,
)
for line in proc.stdout:
    if line.startswith("[BLENDER]") or "Error" in line or "Traceback" in line or "Saved:" in line:
        print(line.rstrip(), flush=True)
rc = proc.wait()
if rc != 0:
    raise RuntimeError(f"Blender exited with code {rc}")

# Quantize all rendered PNGs with 4x4 Bayer dithering strictly to 31-color railbird.hex + binary alpha
import numpy as np
from PIL import Image

FALLBACK_HEX = [
    "adb6c1","cecdce","ede9dd","fefefe","563226","9a3926","a25e4d","ae8a81",
    "7a5945","ad7e51","ca795d","e5a251","e9d1ba","f5ad7e","fe8549","ffcf7a",
    "5e8d59","1e6e49","197645","124539","416672","6e9195","2d3949","356aaa",
    "191526","322531","42162a","c62570","3a1a1d","564142","692133",
]
pfile = Path("/content/railbird.hex")
lines = pfile.read_text().splitlines() if pfile.exists() else FALLBACK_HEX
PAL = np.array(
    [[int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)] for h in (l.split(";")[0].strip().lstrip("#") for l in lines) if len(h) == 6],
    dtype=np.float32,
)
INK = np.array([0x19, 0x15, 0x26], dtype=np.uint8)
BAYER4 = (np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], dtype=np.float32) / 16.0 - 0.5) * 20.0


def quantize_bayer(im: Image.Image, add_outline: bool = False) -> Image.Image:
    arr = np.array(im.convert("RGBA"), dtype=np.float32)
    h, w, _ = arr.shape
    alpha = arr[:, :, 3] >= 128
    rgb = arr[:, :, :3]
    bayer = np.tile(BAYER4, (h // 4 + 1, w // 4 + 1))[:h, :w, None]
    dithered = np.clip(rgb + bayer, 0, 255)
    # Vectorized perceptual RGB distance to 31-color railbird.hex
    diff = dithered[:, :, None, :] - PAL[None, None, :, :]
    rmean = (dithered[:, :, None, 0] + PAL[None, None, :, 0]) * 0.5
    dist = (2.0 + rmean / 256.0) * diff[:, :, :, 0] ** 2 + 4.0 * diff[:, :, :, 1] ** 2 + (2.0 + (255.0 - rmean) / 256.0) * diff[:, :, :, 2] ** 2
    idx = np.argmin(dist, axis=2)
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[alpha, :3] = PAL[idx[alpha]].astype(np.uint8)
    out[alpha, 3] = 255

    if add_outline:
        # 1px crisp #191526 outline around opaque silhouette
        pad = np.pad(alpha, 1, mode="constant", constant_values=False)
        nbr = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
        rim = (~alpha) & nbr
        out[rim, :3] = INK
        out[rim, 3] = 255
    return Image.fromarray(out, "RGBA")


RAW_DIR = Path("/content/blender_raw")
OUT_DIR = Path("/content/out_v3_01")
(OUT_DIR / "tables").mkdir(parents=True, exist_ok=True)
(OUT_DIR / "props").mkdir(parents=True, exist_ok=True)
generated = []

# Quantize 8 tables (4 landscape + 4 portrait)
for p in sorted(RAW_DIR.glob("table_*.png")):
    q = quantize_bayer(Image.open(p), add_outline=False)
    dest = OUT_DIR / "tables" / p.name
    q.save(dest)
    generated.append(dest)
    print(f"[QUANT] {dest.name} ({q.size[0]}x{q.size[1]})", flush=True)

# Pack 8-frame 3D card-flip strip (416x72)
flip_strip = Image.new("RGBA", (52 * 8, 72), (0, 0, 0, 0))
for i in range(8):
    fr = quantize_bayer(Image.open(RAW_DIR / f"card_flip_{i:02d}.png"), add_outline=True)
    flip_strip.paste(fr, (i * 52, 0))
flip_dest = OUT_DIR / "props" / "card_flip_3d.png"
flip_strip.save(flip_dest)
generated.append(flip_dest)

# Pack 4x6 spinning 3D chip sheet (144x96: 6 frames across x 4 colors down)
chip_sheet = Image.new("RGBA", (24 * 6, 24 * 4), (0, 0, 0, 0))
for r, cname in enumerate(("red", "navy", "magenta", "gold")):
    for c in range(6):
        fr = quantize_bayer(Image.open(RAW_DIR / f"chip_{cname}_{c:02d}.png"), add_outline=True)
        chip_sheet.paste(fr, (c * 24, r * 24))
chip_dest = OUT_DIR / "props" / "chips_3d.png"
chip_sheet.save(chip_dest)
generated.append(chip_dest)

ZIP_PATH = Path("/content/v3_01_blender.zip")
with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in generated:
        zf.write(p, p.relative_to(OUT_DIR))

print(f"[TRACK 1 COMPLETE] Packed {len(generated)} 31-color assets -> {ZIP_PATH} ({ZIP_PATH.stat().st_size:,} bytes) in {(time.time() - t0)/60:.1f}m", flush=True)
