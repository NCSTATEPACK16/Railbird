#!/usr/bin/env python3
"""
Railbird v3.5 Colab NB 2: Fluid AI-Animated Pixel Character Loops (SVD-XT)
Takes our approved 96x96 portraits (dolly, artie, frank, nora, trixie) from /content/cast_refs.zip,
generates subtle controlled 14-frame motion on GPU via Stable Video Diffusion XT (384x384, 20 steps),
builds a seamless 10-frame ping-pong loop anchored to the crisp original portrait,
downsamples to 96x96, locks strictly to 31-color /content/railbird.hex with binary alpha & 1px ink outline.
"""
import gc
import subprocess
import sys
import time
import zipfile
from pathlib import Path

t0 = time.time()
print("[NB 2] Installing diffusers/transformers/accelerate/pillow/numpy/scipy...", flush=True)
subprocess.run(
    [sys.executable, "-m", "pip", "install", "-q", "diffusers>=0.30.0", "transformers", "accelerate", "safetensors", "pillow", "numpy", "scipy"],
    check=True,
)

import numpy as np
import torch
from PIL import Image
from scipy.ndimage import binary_dilation
from diffusers import StableVideoDiffusionPipeline

print(f"[NB 2] GPU: {torch.cuda.get_device_name(0)}", flush=True)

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
    h, w, _ = rgb.shape
    rm = (rgb[:, :, None, 0] + PAL[None, None, :, 0]) * 0.5
    dr = rgb[:, :, None, 0] - PAL[None, None, :, 0]
    dg = rgb[:, :, None, 1] - PAL[None, None, :, 1]
    db = rgb[:, :, None, 2] - PAL[None, None, :, 2]
    dist = (2.0 + rm / 256.0) * dr * dr + 4.0 * dg * dg + (2.0 + (255.0 - rm) / 256.0) * db * db
    return PAL_U8[np.argmin(dist, axis=2)]

def postprocess_frame(gen_im: Image.Image, ref_rgba: np.ndarray, ref_alpha_dilated: np.ndarray) -> Image.Image:
    # Downsample generated 384x384 -> 96x96 cleanly
    small = np.array(gen_im.resize((96, 96), Image.Resampling.BILINEAR).convert("RGB"), dtype=np.uint8)
    # Remove chroma-key magenta/green or dark background outside dilated silhouette
    # We composite onto pure #00FF00 for SVD input, so detect non-green pixels inside dilated envelope
    r, g, b = small[:, :, 0].astype(np.int32), small[:, :, 1].astype(np.int32), small[:, :, 2].astype(np.int32)
    is_bg = (g > 155) & (g - np.maximum(r, b) > 45)
    fg = ref_alpha_dilated & (~is_bg)
    # Keep bottom-rail contact solid where original portrait had pixels
    fg[88:, :] |= (ref_rgba[88:, :, 3] > 127)

    snapped = snap_palette(small)
    out = np.zeros((96, 96, 4), dtype=np.uint8)
    out[:, :, :3] = snapped
    out[:, :, 3] = np.where(fg, 255, 0)

    # Enforce crisp 1px #191526 ink outline
    pad = np.pad(fg, 1, mode='constant', constant_values=False)
    nbr = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    edge = (~fg) & nbr
    out[edge, :3] = INK
    out[edge, 3] = 255
    return Image.fromarray(out, "RGBA")

refs_dir = Path("/content/cast_refs")
refs_dir.mkdir(exist_ok=True)
with zipfile.ZipFile("/content/cast_refs.zip") as zf:
    zf.extractall(refs_dir)

print("[NB 2] Loading StableVideoDiffusionPipeline (fp16)...", flush=True)
pipe = StableVideoDiffusionPipeline.from_pretrained(
    "stabilityai/stable-video-diffusion-img2vid-xt",
    torch_dtype=torch.float16,
    variant="fp16",
)
pipe.enable_model_cpu_offload()
pipe.unet.enable_forward_chunking()

out_dir = Path("/content/nb2_loops")
out_dir.mkdir(exist_ok=True)

CAST = ["dolly", "artie", "frank", "nora", "trixie"]
for idx, who in enumerate(CAST):
    t_char = time.time()
    ref = Image.open(refs_dir / f"{who}.png").convert("RGBA")
    ref_arr = np.array(ref)
    ref_mask = ref_arr[:, :, 3] > 127
    # Allow up to 4px silhouette breathing/gesture room around original bust
    ref_dilated = binary_dilation(ref_mask, iterations=4)

    # Composite crisp portrait onto bright chroma-key green at 384x384
    canvas = Image.new("RGB", (96, 96), (0, 255, 0))
    canvas.paste(ref, (0, 0), ref)
    init_384 = canvas.resize((384, 384), Image.Resampling.NEAREST)

    gen = torch.Generator(device="cpu").manual_seed(2026 + idx * 17)
    print(f"[NB 2] Animating {who} ({idx+1}/{len(CAST)})...", flush=True)
    frames = pipe(
        init_384,
        height=384,
        width=384,
        num_frames=14,
        num_inference_steps=20,
        motion_bucket_id=34,
        noise_aug_strength=0.02,
        decode_chunk_size=4,
        generator=gen,
    ).frames[0]

    # Pick 6 smooth forward frames (frame 0 = exact original crisp portrait, then frames 2,4,6,8,10)
    # and ping-pong -> 10-frame seamless loop!
    key_indices = [2, 4, 6, 8, 10]
    forward = [ref] + [postprocess_frame(frames[k], ref_arr, ref_dilated) for k in key_indices]
    loop = forward + forward[-2:0:-1]  # 0,1,2,3,4,5,4,3,2,1 (10 frames)

    strip = Image.new("RGBA", (96 * len(loop), 96), (0, 0, 0, 0))
    for i, f_im in enumerate(loop):
        strip.paste(f_im, (i * 96, 0))
    strip.save(out_dir / f"{who}_idle_loop.png")
    print(f"[NB 2] Saved {who}_idle_loop.png (10 frames, {(time.time()-t_char):.1f}s)", flush=True)
    gc.collect()
    torch.cuda.empty_cache()

zip_path = Path("/content/v4_nb2_fluid_cast.zip")
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in sorted(out_dir.glob("*.png")):
        zf.write(p, p.name)

elapsed = (time.time() - t0) / 60.0
print(f"[NB 2 COMPLETE] Packed 5 fluid 10-frame character loops -> {zip_path} ({zip_path.stat().st_size:,} bytes) in {elapsed:.1f}m", flush=True)
