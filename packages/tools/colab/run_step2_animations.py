#!/usr/bin/env python3
"""
Railbird v2 — Colab CLI Step 2: Multi-Frame Pixel Animations & Phaser Atlases (L4 GPU).
Reads /content/step2_inputs.zip (clean poses for all 9 characters) + /content/railbird.hex,
runs Stable Video Diffusion (SVD-XT) + 96x96 railbird.hex snap, and writes /content/02_animations.zip.
"""
import json, math, subprocess, sys, time, zipfile
from pathlib import Path

print("[STEP 2] Checking GPU...", flush=True)
print(subprocess.check_output(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], text=True).strip(), flush=True)

print("[STEP 2] Installing diffusers/transformers/imageio...", flush=True)
subprocess.check_call([
    sys.executable, "-m", "pip", "install", "-q", "--upgrade",
    "diffusers", "transformers", "accelerate", "safetensors", "pillow", "imageio",
])

import torch
from PIL import Image
from diffusers import StableVideoDiffusionPipeline

IN_DIR = Path("/content/in_02")
OUT_DIR = Path("/content/out_02")
ATLAS_DIR = OUT_DIR / "atlases"
GIF_DIR = OUT_DIR / "previews"
for d in (IN_DIR, ATLAS_DIR, GIF_DIR):
    d.mkdir(parents=True, exist_ok=True)
ZIP_PATH = Path("/content/02_animations.zip")

with zipfile.ZipFile("/content/step2_inputs.zip", "r") as zf:
    zf.extractall(IN_DIR)

FALLBACK_HEX = [
    "adb6c1","cecdce","ede9dd","fefefe","563226","9a3926","a25e4d","ae8a81",
    "7a5945","ad7e51","ca795d","e5a251","e9d1ba","f5ad7e","fe8549","ffcf7a",
    "5e8d59","1e6e49","197645","124539","416672","6e9195","2d3949","356aaa",
    "191526","322531","42162a","c62570","3a1a1d","564142","692133",
]
INK = (0x19, 0x15, 0x26)


def load_palette():
    p = Path("/content/railbird.hex")
    lines = p.read_text().splitlines() if p.exists() else FALLBACK_HEX
    cols = []
    for line in lines:
        h = line.split(";")[0].strip().lstrip("#")
        if len(h) == 6:
            cols.append((int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)))
    return cols


PALETTE = load_palette()


def is_green(r, g, b):
    return (g > 135 and (g - max(r, b)) > 42) or (g > 185 and r < 140 and b < 140)


def nearest_pal(r, g, b):
    best, best_d = PALETTE[0], 1e18
    for pr, pg, pb in PALETTE:
        rm = (r + pr) * 0.5
        dr, dg, db = r - pr, g - pg, b - pb
        d = (2 + rm / 256.0) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256.0) * db * db
        if d < best_d:
            best_d, best = d, (pr, pg, pb)
    return best


def quantize_bust(img: Image.Image) -> Image.Image:
    rgb = img.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    step = w / 96.0
    out = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
    opx = out.load()
    for ty in range(96):
        sy_c = (ty + 0.5) * step
        for tx in range(96):
            sx_c = (tx + 0.5) * step
            fg, dark = [], 0
            for dy in (-0.28, 0.0, 0.28):
                for dx in (-0.28, 0.0, 0.28):
                    sx = min(w - 1, max(0, int(round(sx_c + dx * step))))
                    sy = min(h - 1, max(0, int(round(sy_c + dy * step))))
                    r, g, b = px[sx, sy]
                    if not is_green(r, g, b):
                        fg.append((r, g, b))
                        if r + g + b < 125:
                            dark += 1
            if len(fg) >= 5:
                if dark >= 3:
                    opx[tx, ty] = (*INK, 255)
                else:
                    fg.sort(key=lambda c: c[0] + c[1] + c[2])
                    mr, mg, mb = fg[len(fg) // 2]
                    if mg > mr + 24 and mg > mb + 24:
                        opx[tx, ty] = (*INK, 255)
                    else:
                        opx[tx, ty] = (*nearest_pal(mr, mg, mb), 255)
    return out


def bob_down(im: Image.Image) -> Image.Image:
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im.crop((0, 0, im.width, im.height - 1)), (0, 1))
    return out


def composite_on_green(sprite_96: Image.Image) -> Image.Image:
    bg = Image.new("RGB", (384, 384), (0, 255, 0))
    up = sprite_96.resize((384, 384), Image.Resampling.NEAREST)
    bg.paste(up, (0, 0), up)
    return bg


def pack_atlas(who: str, frames_meta: list, tags: list) -> tuple[Path, Path]:
    n = len(frames_meta)
    cols = min(6, n)
    rows = math.ceil(n / cols)
    pad = 1
    w = cols * (96 + pad) + pad
    h = rows * (96 + pad) + pad
    sheet = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    frames_json = {}
    for i, (im, dur_ms) in enumerate(frames_meta):
        cx = pad + (i % cols) * (96 + pad)
        cy = pad + (i // cols) * (96 + pad)
        sheet.paste(im, (cx, cy))
        frames_json[str(i)] = {
            "frame": {"x": cx, "y": cy, "w": 96, "h": 96},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": 96, "h": 96},
            "sourceSize": {"w": 96, "h": 96},
            "duration": dur_ms,
        }
    png_path = ATLAS_DIR / f"{who}.png"
    json_path = ATLAS_DIR / f"{who}.json"
    sheet.save(png_path)
    json_path.write_text(json.dumps({
        "frames": frames_json,
        "meta": {
            "app": "railbird-colab-animator",
            "version": "2.0",
            "image": f"{who}.png",
            "format": "RGBA8888",
            "size": {"w": w, "h": h},
            "scale": "1",
            "frameTags": tags,
        },
    }, indent=2))
    return png_path, json_path


def save_gif(frames_meta: list, out_path: Path):
    bg = Image.new("RGBA", (96, 96), (0x42, 0x16, 0x2A, 255))
    rendered, durs = [], []
    for im, ms in frames_meta:
        c = bg.copy()
        c.alpha_composite(im)
        rendered.append(c.resize((384, 384), Image.Resampling.NEAREST).convert("P", palette=Image.Palette.ADAPTIVE, colors=32))
        durs.append(max(60, min(600, ms)))
    rendered[0].save(out_path, save_all=True, append_images=rendered[1:], duration=durs, loop=0, disposal=2)


ALL_CHARACTERS = [
    ("dolly", ["idle", "deal", "flip", "push", "clap"]),
    ("dealer_alt", ["idle", "deal", "flip", "push", "clap"]),
    ("frank", ["idle", "action", "win", "loss"]),
    ("trixie", ["idle", "action", "win", "loss"]),
    ("artie", ["idle", "advise", "nod", "wince"]),
    ("nora", ["idle", "action", "win", "loss"]),
    ("lou", ["idle", "action", "win", "loss"]),
    ("maya", ["idle", "action", "win", "loss"]),
    ("tommy", ["idle", "action", "win", "loss"]),
]
SVD_HERO_POSES = {"idle", "action", "advise", "clap"}

print("[STEP 2] Loading Stable Video Diffusion XT...", flush=True)
t0 = time.time()
svd = StableVideoDiffusionPipeline.from_pretrained(
    "stabilityai/stable-video-diffusion-img2vid-xt",
    torch_dtype=torch.float16,
    variant="fp16",
).to("cuda")
svd.enable_model_cpu_offload()
print(f"[STEP 2] SVD-XT ready in {time.time() - t0:.1f}s", flush=True)

generated: list[Path] = []
for idx, (who, pose_names) in enumerate(ALL_CHARACTERS):
    frames_meta = []
    tags = []
    for p_idx, pose_name in enumerate(pose_names):
        p_path = IN_DIR / who / f"{who}_{p_idx + 1:02d}.png"
        key_im = Image.open(p_path).convert("RGBA")
        tag_from = len(frames_meta)

        if pose_name in SVD_HERO_POSES:
            cond = composite_on_green(key_im)
            gen = torch.Generator("cuda").manual_seed(abs(hash(f"{who}-{pose_name}")) % (2**31))
            vid_frames = svd(
                cond,
                width=384,
                height=384,
                num_frames=6,
                num_inference_steps=14,
                decode_chunk_size=3,
                motion_bucket_id=26 if pose_name == "idle" else 48,
                noise_aug_strength=0.02,
                generator=gen,
            ).frames[0]
            m1 = quantize_bust(vid_frames[2])
            m2 = quantize_bust(vid_frames[4])
            if pose_name == "idle":
                frames_meta.extend([
                    (key_im, 900),
                    (bob_down(key_im), 650),
                    (m1, 220),
                    (m2, 220),
                    (m1, 180),
                    (key_im, 700),
                ])
            else:
                frames_meta.extend([
                    (key_im, 140),
                    (m1, 140),
                    (m2, 160),
                    (bob_down(key_im), 160),
                ])
        else:
            # Crisp 2-frame pixel bounce for quick single-beat poses (deal, flip, push, win, loss, nod, wince)
            frames_meta.extend([
                (key_im, 180),
                (bob_down(key_im), 180),
            ])
        tags.append({"name": pose_name, "from": tag_from, "to": len(frames_meta) - 1, "direction": "forward"})

    png_p, json_p = pack_atlas(who, frames_meta, tags)
    gif_p = GIF_DIR / f"{who}_4x.gif"
    save_gif(frames_meta, gif_p)
    generated.extend([png_p, json_p, gif_p])
    print(f"[STEP 2] {idx + 1}/{len(ALL_CHARACTERS)} OK: {who} ({len(frames_meta)} frames, {(time.time() - t0)/60:.1f}m)", flush=True)

with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in generated:
        zf.write(p, p.relative_to(OUT_DIR))

print(f"[STEP 2 COMPLETE] Packed {len(generated)} files -> {ZIP_PATH} ({ZIP_PATH.stat().st_size:,} bytes) in {(time.time() - t0)/60:.1f}m", flush=True)
