#!/usr/bin/env python3
"""
Railbird v2 — Colab CLI Step 1: Cast Key Poses, Table & Props (L4 GPU).
Reads /content/railbird.hex (if uploaded), generates 31-color railbird.hex-locked sprites,
and packs /content/01_cast_and_table.zip.
"""
import json, os, subprocess, sys, time, zipfile
from pathlib import Path

print("[STEP 1] Checking GPU...", flush=True)
print(subprocess.check_output(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], text=True).strip(), flush=True)

print("[STEP 1] Installing diffusers/peft/transformers...", flush=True)
subprocess.check_call([
    sys.executable, "-m", "pip", "install", "-q", "--upgrade",
    "diffusers", "transformers", "accelerate", "peft", "safetensors", "pillow",
])

import torch
from PIL import Image
from diffusers import StableDiffusionXLPipeline

OUT_DIR = Path("/content/out_01")
OUT_DIR.mkdir(parents=True, exist_ok=True)
ZIP_PATH = Path("/content/01_cast_and_table.zip")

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
    assert len(cols) == 31, f"Expected 31 palette colors, got {len(cols)}"
    return cols


PALETTE = load_palette()
ALLOWED = set(PALETTE)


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


def quantize_sprite(img: Image.Image, target_w: int, target_h: int, chroma_key=True, align_bottom=False) -> Image.Image:
    rgb = img.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    if chroma_key:
        xs, ys = [], []
        for y in range(0, h, 2):
            for x in range(0, w, 2):
                if not is_green(*px[x, y]):
                    xs.append(x)
                    ys.append(y)
        if xs and ys:
            rgb = rgb.crop((max(0, min(xs) - 2), max(0, min(ys) - 2), min(w, max(xs) + 3), min(h, max(ys) + 3)))
            w, h = rgb.size
            px = rgb.load()

    scale = min((target_w - 2) / max(1, w), (target_h - 2) / max(1, h)) if chroma_key else min(target_w / max(1, w), target_h / max(1, h))
    step = 1.0 / max(scale, 1e-6)
    cx_src = w / 2.0
    out = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    opx = out.load()

    for ty in range(target_h):
        sy_c = (h - 1 - (target_h - 1 - ty) * step) if align_bottom else (h / 2.0 + (ty - target_h / 2.0) * step)
        if sy_c < -0.5 or sy_c >= h + 0.5:
            continue
        for tx in range(target_w):
            sx_c = cx_src + (tx - target_w / 2.0) * step
            if sx_c < -0.5 or sx_c >= w + 0.5:
                continue
            fg, dark = [], 0
            for dy in (-0.28, 0.0, 0.28):
                for dx in (-0.28, 0.0, 0.28):
                    sx = min(w - 1, max(0, int(round(sx_c + dx * step))))
                    sy = min(h - 1, max(0, int(round(sy_c + dy * step))))
                    r, g, b = px[sx, sy]
                    if not chroma_key or not is_green(r, g, b):
                        fg.append((r, g, b))
                        if r + g + b < 125:
                            dark += 1
            if not chroma_key or len(fg) >= 5:
                if chroma_key and dark >= 3:
                    opx[tx, ty] = (*INK, 255)
                else:
                    fg.sort(key=lambda c: c[0] + c[1] + c[2])
                    mr, mg, mb = fg[len(fg) // 2]
                    if chroma_key and mg > mr + 24 and mg > mb + 24:
                        opx[tx, ty] = (*INK, 255)
                    else:
                        opx[tx, ty] = (*nearest_pal(mr, mg, mb), 255)
    return out


STYLE_PREFIX = (
    "pixel art, 1990s hand-drawn computer game portrait, cozy late-night card room, "
    "warm top-left lamp light, crisp 1px dark ink outline #191526, flat #00FF00 bright green background, "
    "zero anti-aliasing, zero blur, zero text, zero watermarks, "
)
NEG_PROMPT = (
    "3d render, photo, blurry, smooth gradient, anti-aliasing, text, letters, watermark, signature, "
    "neon cyberpunk, sleazy, messy background, frame border, multiple people"
)

CHARACTER_TASKS = {
    "artie": [
        ("01_idle", "elderly retired poker coach man bust, white hair, bushy white eyebrows, olive-gray tweed flat cap, brown plaid flannel shirt, olive sweater vest, both hands resting on wooden cane, gentle warm smile"),
        ("02_advising", "elderly retired poker coach man bust, olive-gray tweed flat cap, brown plaid flannel shirt, olive sweater vest, leaning slightly forward with knowing grin, one index finger raised giving advice"),
        ("03_nod", "elderly retired poker coach man bust, olive-gray tweed flat cap, brown plaid flannel shirt, olive sweater vest, eyes happily closed in approving nod, proud smile, thumbs up"),
        ("04_wince", "elderly retired poker coach man bust, olive-gray tweed flat cap, brown plaid flannel shirt, olive sweater vest, sympathetic wince, one hand tipping cap up rubbing forehead"),
    ],
    "nora": [
        ("01_idle", "prim older woman poker regular bust, neat silver bob haircut, round gold glasses, pearl earrings, teal knit cardigan over cream blouse, composed cautious expression, hands folded"),
        ("02_action", "prim older woman poker regular bust, neat silver bob haircut, round gold glasses, pearl earrings, teal knit cardigan, adjusting glasses carefully while pushing a neat stack of chips"),
        ("03_win", "prim older woman poker regular bust, neat silver bob haircut, round gold glasses, pearl earrings, teal knit cardigan, delighted subtle smile clasping hands"),
        ("04_loss", "prim older woman poker regular bust, neat silver bob haircut, round gold glasses, pearl earrings, teal knit cardigan, clutching pearls in dismayed wince"),
    ],
    "lou": [
        ("01_idle", "boisterous middle-aged man poker regular bust, bushy brown hair, wide cheerful grin, burgundy camp collar shirt, toothpick in corner of mouth, relaxed posture"),
        ("02_action", "boisterous middle-aged man poker regular bust, bushy brown hair, burgundy camp collar shirt, tossing chips forward with big confident wink"),
        ("03_win", "boisterous middle-aged man poker regular bust, bushy brown hair, burgundy camp collar shirt, laughing joyfully pumping both fists"),
        ("04_loss", "boisterous middle-aged man poker regular bust, bushy brown hair, burgundy camp collar shirt, sheepish shrug and goofy grimace"),
    ],
    "maya": [
        ("01_idle", "sharp young woman poker shark bust, sleek dark hair in low bun, tortoiseshell glasses, dark navy blazer over cream turtleneck, calm calculating gaze"),
        ("02_action", "sharp young woman poker shark bust, sleek dark hair in low bun, tortoiseshell glasses, dark navy blazer, coolly sliding tall chip stack forward with slight smirk"),
        ("03_win", "sharp young woman poker shark bust, sleek dark hair in low bun, tortoiseshell glasses, dark navy blazer, composed confident smile with slight eyebrow raise"),
        ("04_loss", "sharp young woman poker shark bust, sleek dark hair in low bun, tortoiseshell glasses, dark navy blazer, tapping chin thoughtfully with tight frown"),
    ],
    "tommy": [
        ("01_idle", "nervous energetic young man poker regular bust, messy dark hair, loosened burgundy tie over white dress shirt, wide intense eyes staring at cards"),
        ("02_action", "nervous energetic young man poker regular bust, messy dark hair, loosened burgundy tie, shoving all chips forward eagerly with anxious grin"),
        ("03_win", "nervous energetic young man poker regular bust, messy dark hair, loosened burgundy tie, ecstatic relief arms raised wide open mouth cheer"),
        ("04_loss", "nervous energetic young man poker regular bust, messy dark hair, loosened burgundy tie, hands on head in dramatic disbelief groan"),
    ],
}

PROP_TASKS = [
    ("chips_set", 128, 64, True, "pixel art casino poker chips set: red chip, navy chip, magenta chip, gold chip, and a tall stacked chip pile, chunky bevels, cream edge spots, flat #00FF00 background"),
    ("table_lamp", 192, 64, True, "pixel art vintage banker green-glass hanging poker table lamp with brass trim and warm glowing underside, flat #00FF00 background"),
    ("table_tray_shoe", 160, 64, True, "pixel art polished mahogany card dealing shoe with brass trim and dealer chip rack tray filled with colorful chips, top-down 3/4 view, flat #00FF00 background"),
    ("wordmark", 320, 80, True, "pixel art vintage gold embossed casino marquee sign plate with mahogany trim and brass corners, ornate 1990s card room style, NO TEXT, blank gold nameplate, flat #00FF00 background"),
    ("shop_icons", 160, 32, True, "pixel art set of 5 horizontal casino charm icons: brass balance scale, shield with gold trim, stacked gold coins, peeking playing card eye, whisper speech scroll, flat #00FF00 background"),
    ("court_jack", 48, 64, True, "pixel art classic playing card Jack royal portrait bust, gold crown, crimson tunic, symmetrical vintage deck art, flat #00FF00 background"),
    ("court_queen", 48, 64, True, "pixel art classic playing card Queen royal portrait bust, gold tiara, burgundy velvet gown holding rose, vintage deck art, flat #00FF00 background"),
    ("court_king", 48, 64, True, "pixel art classic playing card King royal portrait bust, gold crown, white beard, royal robe and scepter, vintage deck art, flat #00FF00 background"),
    ("table_backdrop_lounge", 480, 180, False, "pixel art cozy late-night card room table scene, warm overhead lamp light pooling on rich green felt, polished mahogany padded rail, striped burgundy wallpaper wall, no characters, no text"),
    ("floor_vegas", 480, 180, False, "pixel art classic vintage high-limit emerald green poker table felt with warm gold lamp glow and dark walnut wood rail, burgundy velvet drapes in background, no characters, no text"),
    ("floor_monaco", 480, 180, False, "pixel art prestige European high-roller royal navy blue and gold poker table felt with warm chandelier light and dark mahogany rail, no characters, no text"),
]

print("[STEP 1] Loading SDXL + pixel-art-xl LoRA...", flush=True)
t0 = time.time()
pipe = StableDiffusionXLPipeline.from_pretrained(
    "stabilityai/stable-diffusion-xl-base-1.0",
    torch_dtype=torch.float16,
    variant="fp16",
    use_safetensors=True,
).to("cuda")
pipe.load_lora_weights("nerijs/pixel-art-xl", weight_name="pixel-art-xl.safetensors")
pipe.fuse_lora(lora_scale=1.15)
pipe.vae.enable_slicing()
print(f"[STEP 1] Model ready in {time.time() - t0:.1f}s", flush=True)

total = sum(len(v) for v in CHARACTER_TASKS.values()) + len(PROP_TASKS)
done = 0
generated: list[Path] = []

for who, poses in CHARACTER_TASKS.items():
    raw_dir = OUT_DIR / "raw" / who
    clean_dir = OUT_DIR / "clean" / who
    raw_dir.mkdir(parents=True, exist_ok=True)
    clean_dir.mkdir(parents=True, exist_ok=True)
    base_seed = abs(hash(f"railbird-v2-{who}")) % (2**31)

    for idx, (pose_tag, desc) in enumerate(poses):
        raw_path = raw_dir / f"{who}_{pose_tag}.png"
        clean_path = clean_dir / f"{who}_{idx + 1:02d}.png"
        gen = torch.Generator("cuda").manual_seed(base_seed + idx * 17)
        img = pipe(
            prompt=STYLE_PREFIX + desc,
            negative_prompt=NEG_PROMPT,
            num_inference_steps=26,
            guidance_scale=7.5,
            width=768,
            height=768,
            generator=gen,
        ).images[0]
        img.save(raw_path)
        sprite = quantize_sprite(img, 96, 96, chroma_key=True, align_bottom=True)
        sprite.save(clean_path)
        generated.extend([raw_path, clean_path])
        done += 1
        print(f"[STEP 1] {done}/{total} OK: {who}_{idx + 1:02d}.png ({(time.time() - t0)/60:.1f}m)", flush=True)

prop_raw_dir = OUT_DIR / "raw" / "props"
prop_clean_dir = OUT_DIR / "clean" / "props"
prop_raw_dir.mkdir(parents=True, exist_ok=True)
prop_clean_dir.mkdir(parents=True, exist_ok=True)

for idx, (name, tw, th, chroma, desc) in enumerate(PROP_TASKS):
    raw_path = prop_raw_dir / f"{name}.png"
    clean_path = prop_clean_dir / f"{name}.png"
    gen = torch.Generator("cuda").manual_seed(20261230 + idx * 101)
    gw = 1024 if tw >= th * 1.5 else 768
    gh = 512 if tw >= th * 1.5 else 768
    img = pipe(
        prompt="pixel art, 1990s hand-drawn casino card room game asset, crisp 1px dark outline #191526, " + desc,
        negative_prompt=NEG_PROMPT,
        num_inference_steps=26,
        guidance_scale=7.5,
        width=gw,
        height=gh,
        generator=gen,
    ).images[0]
    img.save(raw_path)
    sprite = quantize_sprite(img, tw, th, chroma_key=chroma, align_bottom=False)
    sprite.save(clean_path)
    generated.extend([raw_path, clean_path])
    done += 1
    print(f"[STEP 1] {done}/{total} OK: {name}.png ({(time.time() - t0)/60:.1f}m)", flush=True)

with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in generated:
        zf.write(p, p.relative_to(OUT_DIR))

print(f"[STEP 1 COMPLETE] Packed {len(generated)} files -> {ZIP_PATH} ({ZIP_PATH.stat().st_size:,} bytes) in {(time.time() - t0)/60:.1f}m", flush=True)
