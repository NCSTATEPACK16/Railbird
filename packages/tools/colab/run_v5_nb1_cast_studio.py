#!/usr/bin/env python3
"""
Railbird v4 App-Ready Colab NB 1: Full-Cast Prestige Animation Studio
- Slices the razor-sharp Gemini 2x4 Dolly & Artie pose sheet into 8 clean 96x96 31-color pixel sprites
  (Dolly: idle, deal, win, loss; Artie: idle, advise, nod, wince).
- Runs SVD-XT on GPU with FACE-REGION STABILITY LOCK (keeps eyes/mouth razor-sharp from the anchor
  portrait while hair, shoulders, card-slide hand, and torso breathe/animate smoothly!) for all 8 characters
  (dolly, artie, frank, nora, trixie, lou, maya, tommy).
- Outputs clean 96x96 31-color railbird.hex locked sprites + fluid idle loops -> /content/v5_nb1_cast_studio.zip
"""
import gc
import os
import subprocess
import sys
import time
import zipfile
from pathlib import Path

t0 = time.time()
print("[NB 1] Installing diffusers/transformers/accelerate/scipy/pillow/numpy...", flush=True)
subprocess.run(
    [sys.executable, "-m", "pip", "install", "-q", "diffusers>=0.30.0", "transformers", "accelerate", "safetensors", "pillow", "numpy", "scipy"],
    check=True,
)

import numpy as np
import torch
from PIL import Image
from scipy.ndimage import binary_dilation
from diffusers import StableVideoDiffusionPipeline

print(f"[NB 1] GPU: {torch.cuda.get_device_name(0)}", flush=True)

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

def slice_chroma_bust(cell: Image.Image) -> Image.Image:
    """Chroma-key neon green cell -> centered bottom-aligned 96x96 31-color pixel bust with crisp 1px ink outline."""
    arr = np.array(cell.convert("RGB"), dtype=np.int32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    is_bg = (g > 175) & (g - np.maximum(r, b) > 55)
    fg = ~is_bg
    ys, xs = np.where(fg)
    if len(xs) == 0:
        return Image.new("RGBA", (96, 96), (0, 0, 0, 0))
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop_rgb = cell.crop((x0, y0, x1, y1)).convert("RGB")
    crop_mask = Image.fromarray((fg[y0:y1, x0:x1].astype(np.uint8) * 255), "L")

    cw, ch = crop_rgb.size
    # Fit into 92x92 max, anchored to bottom y=96 so waist sits cleanly on the rail
    scale = min(92.0 / cw, 92.0 / ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    rs_rgb = np.array(crop_rgb.resize((nw, nh), Image.Resampling.BILINEAR), dtype=np.uint8)
    rs_m = np.array(crop_mask.resize((nw, nh), Image.Resampling.BILINEAR)) > 140

    # Despill subtle green fringe on edge pixels
    r2, g2, b2 = rs_rgb[:, :, 0].astype(np.int32), rs_rgb[:, :, 1].astype(np.int32), rs_rgb[:, :, 2].astype(np.int32)
    spill = (g2 > np.maximum(r2, b2) + 25) & (g2 > 110)
    rs_rgb[spill, 1] = np.maximum(r2[spill], b2[spill]).astype(np.uint8)

    snapped = snap_palette(rs_rgb)
    ox = (96 - nw) // 2
    oy = 96 - nh
    out = np.zeros((96, 96, 4), dtype=np.uint8)
    out_m = np.zeros((96, 96), dtype=bool)
    out[oy:oy + nh, ox:ox + nw, :3] = snapped
    out[oy:oy + nh, ox:ox + nw, 3] = np.where(rs_m, 255, 0)
    out_m[oy:oy + nh, ox:ox + nw] = rs_m

    # Crisp 1px #191526 ink outline
    pad = np.pad(out_m, 1, mode='constant', constant_values=False)
    nbr = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    edge = (~out_m) & nbr
    out[edge, :3] = INK
    out[edge, 3] = 255
    return Image.fromarray(out, "RGBA")

refs_dir = Path("/content/v5_refs")
refs_dir.mkdir(exist_ok=True)
with zipfile.ZipFile("/content/v5_cast_masters.zip") as zf:
    zf.extractall(refs_dir)

out_dir = Path("/content/v5_nb1_out")
out_dir.mkdir(exist_ok=True)

# 1. Slice Gemini 2x4 Dolly & Artie expression master sheet
sheet = Image.open(refs_dir / "dolly_artie_poses.jpg").convert("RGB")
sw, sh = sheet.size
cw, ch = sw // 4, sh // 2
dolly_poses = ["idle", "deal", "win", "loss"]
artie_poses = ["idle", "advise", "nod", "wince"]

anchors = {}
for col, pname in enumerate(dolly_poses):
    cell = sheet.crop((col * cw, 0, (col + 1) * cw, ch))
    im = slice_chroma_bust(cell)
    im.save(out_dir / f"dolly_{pname}.png")
    if pname == "idle":
        anchors["dolly"] = im
for col, pname in enumerate(artie_poses):
    cell = sheet.crop((col * cw, ch, (col + 1) * cw, sh))
    im = slice_chroma_bust(cell)
    im.save(out_dir / f"artie_{pname}.png")
    if pname == "idle":
        anchors["artie"] = im
print("[NB 1] Sliced 8 crisp Gemini 96x96 poses for Dolly & Artie", flush=True)

for who in ["frank", "nora", "trixie", "lou", "maya", "tommy"]:
    anchors[who] = Image.open(refs_dir / f"reg_{who}.png").convert("RGBA")

# 2. Fluid SVD-XT idle loops with FACE-REGION STABILITY LOCK for all 8 characters
print("[NB 1] Loading StableVideoDiffusionPipeline (fp16)...", flush=True)
pipe = StableVideoDiffusionPipeline.from_pretrained(
    "stabilityai/stable-video-diffusion-img2vid-xt",
    torch_dtype=torch.float16,
    variant="fp16",
)
pipe.enable_model_cpu_offload()
pipe.unet.enable_forward_chunking()

def postprocess_with_face_lock(gen_im: Image.Image, ref_arr: np.ndarray, ref_dilated: np.ndarray, face_box: tuple[int, int, int, int]) -> Image.Image:
    small = np.array(gen_im.resize((96, 96), Image.Resampling.BILINEAR).convert("RGB"), dtype=np.uint8)
    r, g, b = small[:, :, 0].astype(np.int32), small[:, :, 1].astype(np.int32), small[:, :, 2].astype(np.int32)
    is_bg = (g > 150) & (g - np.maximum(r, b) > 40)
    fg = ref_dilated & (~is_bg)
    fg[88:, :] |= (ref_arr[88:, :, 3] > 127)

    # Despill edge green
    spill = (g > np.maximum(r, b) + 25) & (g > 110)
    small[spill, 1] = np.maximum(r[spill], b[spill]).astype(np.uint8)

    snapped = snap_palette(small)
    out = np.zeros((96, 96, 4), dtype=np.uint8)
    out[:, :, :3] = snapped
    out[:, :, 3] = np.where(fg, 255, 0)

    # FACE-REGION STABILITY LOCK: preserve razor-sharp eyes/nose/mouth pixels from anchor
    # so SVD-XT never smudges facial features while hair/shoulders/clothes animate fluidly!
    fx0, fy0, fx1, fy1 = face_box
    face_fg = ref_arr[fy0:fy1, fx0:fx1, 3] > 127
    out[fy0:fy1, fx0:fx1][face_fg] = ref_arr[fy0:fy1, fx0:fx1][face_fg]
    fg[fy0:fy1, fx0:fx1] |= face_fg

    # Crisp 1px #191526 ink outline
    pad = np.pad(fg, 1, mode='constant', constant_values=False)
    nbr = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    edge = (~fg) & nbr
    out[edge, :3] = INK
    out[edge, 3] = 255
    return Image.fromarray(out, "RGBA")

CAST_ORDER = ["dolly", "artie", "frank", "nora", "trixie", "lou", "maya", "tommy"]
for idx, who in enumerate(CAST_ORDER):
    t_c = time.time()
    ref = anchors[who]
    ref_arr = np.array(ref)
    ref_mask = ref_arr[:, :, 3] > 127
    ref_dilated = binary_dilation(ref_mask, iterations=3)

    # Compute tight face-lock box (upper-center facial features: eyes + mouth)
    ys, xs = np.where(ref_mask)
    y_top, y_bot = int(ys.min()), int(ys.max())
    x_mid = int((xs.min() + xs.max()) / 2)
    h_span = y_bot - y_top
    face_box = (max(0, x_mid - 14), max(0, y_top + int(h_span * 0.18)), min(96, x_mid + 14), min(96, y_top + int(h_span * 0.48)))

    canvas = Image.new("RGB", (96, 96), (0, 255, 0))
    canvas.paste(ref, (0, 0), ref)
    init_384 = canvas.resize((384, 384), Image.Resampling.NEAREST)

    gen = torch.Generator(device="cpu").manual_seed(4040 + idx * 31)
    print(f"[NB 1] Animating {who} ({idx+1}/{len(CAST_ORDER)}) with face-lock...", flush=True)
    frames = pipe(
        init_384,
        height=384,
        width=384,
        num_frames=14,
        num_inference_steps=20,
        motion_bucket_id=28,
        noise_aug_strength=0.015,
        decode_chunk_size=4,
        generator=gen,
    ).frames[0]

    # Pick 4 clean forward keyframes (skip frame 1 startup jitter) + ping-pong = 8-frame fluid loop
    key_indices = [3, 6, 9]
    forward = [ref] + [postprocess_with_face_lock(frames[k], ref_arr, ref_dilated, face_box) for k in key_indices]
    loop = forward + forward[-2:0:-1]  # 0, 1, 2, 3, 2, 1 (6 crisp frames)

    strip = Image.new("RGBA", (96 * len(loop), 96), (0, 0, 0, 0))
    for i, fim in enumerate(loop):
        strip.paste(fim, (i * 96, 0))
    strip.save(out_dir / f"{who}_fluid_idle.png")
    print(f"[NB 1] Saved {who}_fluid_idle.png ({len(loop)} frames, {(time.time()-t_c):.1f}s)", flush=True)
    gc.collect()
    torch.cuda.empty_cache()

zip_path = Path("/content/v5_nb1_cast_studio.zip")
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in sorted(out_dir.glob("*.png")):
        zf.write(p, p.name)

elapsed = (time.time() - t0) / 60.0
print(f"[NB 1 COMPLETE] Packed {len(list(out_dir.glob('*.png')))} cast studio assets -> {zip_path} ({zip_path.stat().st_size:,} bytes) in {elapsed:.1f}m", flush=True)
