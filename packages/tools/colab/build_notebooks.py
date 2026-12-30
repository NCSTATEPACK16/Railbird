#!/usr/bin/env python3
"""
Generates the 3 sequential, credit-safe Google Colab notebooks for Railbird v2:
  1. 01_railbird_cast_and_table.ipynb  (L4 ~25m / ~2.0 CCU)
  2. 02_railbird_animations.ipynb      (L4 ~40m / ~3.2 CCU)
  3. 03_railbird_audio_and_foley.ipynb (L4 ~20m / ~1.6 CCU)

Each notebook:
  - Runs completely independently and sequentially with checkpoint/resume
  - Logs a live heartbeat to Google Drive every 5 minutes (status_01..03.json)
  - Locks all pixel art to the 31-color art/palette/railbird.hex palette + binary alpha
  - Verifies all output files & ZIPs on Drive, flushes sync, and calls runtime.unassign()
    in a try/finally block so zero CCUs leak on completion or error.
"""
import json
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent


def md_cell(text: str) -> dict:
    return {
        "cell_type": "markdown",
        "metadata": {},
        "source": [line + "\n" for line in text.strip("\n").splitlines()],
    }


def code_cell(code: str) -> dict:
    return {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "outputs": [],
        "source": [line + "\n" for line in code.strip("\n").splitlines()],
    }


def make_notebook(cells: list[dict], gpu_label: str = "L4") -> dict:
    return {
        "nbformat": 4,
        "nbformat_minor": 5,
        "metadata": {
            "colab": {
                "provenance": [],
                "gpuType": gpu_label,
                "machine_shape": "hm",
            },
            "kernelspec": {
                "name": "python3",
                "display_name": "Python 3",
            },
            "language_info": {
                "name": "python",
            },
            "accelerator": "GPU",
        },
        "cells": cells,
    }


SHARED_SETUP = r'''
import json, os, subprocess, threading, time, traceback, zipfile
from datetime import datetime, timezone
from pathlib import Path
from google.colab import drive, runtime

drive.mount('/content/drive', force_remount=False)

ROOT = Path('/content/drive/MyDrive/Railbird_v2_Colab')
REFS_DIR = ROOT / 'refs'
OUT_DIR = ROOT / 'out' / STEP_NAME
OUT_DIR.mkdir(parents=True, exist_ok=True)
STATUS_FILE = ROOT / f'status_{STEP_ID}.json'
ERROR_FILE = ROOT / f'error_{STEP_ID}.log'

# Detect GPU & estimate CCU/hr rate
try:
    gpu_info = subprocess.check_output(
        ['nvidia-smi', '--query-gpu=name,memory.total', '--format=csv,noheader'],
        text=True,
    ).strip()
except Exception:
    gpu_info = 'UNKNOWN'

CCU_PER_HR = 11.77 if 'A100' in gpu_info else (4.82 if 'L4' in gpu_info else 1.96)
START_TIME = time.time()
STATE = {
    'step': STEP_NAME,
    'step_id': STEP_ID,
    'gpu': gpu_info,
    'ccu_per_hr': CCU_PER_HR,
    'state': 'starting',
    'current_asset': None,
    'completed': 0,
    'total': 0,
    'elapsed_min': 0.0,
    'est_ccu': 0.0,
    'updated_utc': '',
    'verified_zip': None,
}
_STOP_HEARTBEAT = threading.Event()


def write_status(**updates):
    STATE.update(updates)
    elapsed_h = (time.time() - START_TIME) / 3600.0
    STATE['elapsed_min'] = round(elapsed_h * 60.0, 2)
    STATE['est_ccu'] = round(elapsed_h * CCU_PER_HR, 3)
    STATE['updated_utc'] = datetime.now(timezone.utc).isoformat()
    tmp = STATUS_FILE.with_suffix('.tmp')
    tmp.write_text(json.dumps(STATE, indent=2))
    tmp.replace(STATUS_FILE)
    try:
        os.sync()
    except Exception:
        pass


def _heartbeat_loop():
    while not _STOP_HEARTBEAT.wait(300):  # Every 5 minutes
        write_status()
        print(f"[HEARTBEAT 5m] {STATE['step']} | {STATE['completed']}/{STATE['total']} | "
              f"current={STATE['current_asset']} | {STATE['elapsed_min']}m | ~{STATE['est_ccu']} CCU")


threading.Thread(target=_heartbeat_loop, daemon=True).start()
write_status(state='running')
print(f"Started {STEP_NAME} on {gpu_info} (~{CCU_PER_HR} CCU/hr). Heartbeat -> {STATUS_FILE}")
'''

SHARED_PALETTE = r'''
from PIL import Image

FALLBACK_HEX = [
    'adb6c1','cecdce','ede9dd','fefefe','563226','9a3926','a25e4d','ae8a81',
    '7a5945','ad7e51','ca795d','e5a251','e9d1ba','f5ad7e','fe8549','ffcf7a',
    '5e8d59','1e6e49','197645','124539','416672','6e9195','2d3949','356aaa',
    '191526','322531','42162a','c62570','3a1a1d','564142','692133',
]
INK = (0x19, 0x15, 0x26)


def load_railbird_palette():
    pfile = REFS_DIR / 'railbird.hex'
    lines = pfile.read_text().splitlines() if pfile.exists() else FALLBACK_HEX
    cols = []
    for line in lines:
        h = line.split(';')[0].strip().lstrip('#')
        if len(h) == 6:
            cols.append((int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)))
    assert len(cols) == 31, f'Expected 31 palette colors, got {len(cols)}'
    return cols


PALETTE = load_railbird_palette()
ALLOWED_SET = set(PALETTE)


def is_chroma_green(r, g, b):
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


def quantize_sprite(img: Image.Image, target_w: int, target_h: int, chroma_key: bool = True, align_bottom: bool = False) -> Image.Image:
    """Downscale cleanly with ink-preserving majority sampling and strict 31-color + binary alpha lock."""
    rgb = img.convert('RGB')
    w, h = rgb.size
    px = rgb.load()

    if chroma_key:
        xs, ys = [], []
        for y in range(0, h, 2):
            for x in range(0, w, 2):
                if not is_chroma_green(*px[x, y]):
                    xs.append(x)
                    ys.append(y)
        if xs and ys:
            x0, x1 = max(0, min(xs) - 2), min(w, max(xs) + 3)
            y0, y1 = max(0, min(ys) - 2), min(h, max(ys) + 3)
            rgb = rgb.crop((x0, y0, x1, y1))
            w, h = rgb.size
            px = rgb.load()

    scale = min((target_w - 2) / max(1, w), (target_h - 2) / max(1, h)) if chroma_key else min(target_w / max(1, w), target_h / max(1, h))
    step = 1.0 / max(scale, 1e-6)
    cx_src = w / 2.0
    out = Image.new('RGBA', (target_w, target_h), (0, 0, 0, 0))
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
                    if not chroma_key or not is_chroma_green(r, g, b):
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


def verify_asset_png(path: Path):
    assert path.exists() and path.stat().st_size > 100, f'Missing/empty {path}'
    im = Image.open(path).convert('RGBA')
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            assert a in (0, 255), f'Partial alpha in {path} at ({x},{y})'
            if a == 255:
                assert (r, g, b) in ALLOWED_SET, f'Off-palette {(r,g,b)} in {path}'
'''

SHARED_TEARDOWN = r'''
def finalize_and_unassign(zip_name: str, expected_files: list[Path], error: Exception | None = None):
    _STOP_HEARTBEAT.set()
    try:
        if error is not None:
            ERROR_FILE.write_text(''.join(traceback.format_exception(type(error), error, error.__traceback__)))
            write_status(state='error', current_asset=str(error))
            print(f"[ERROR] Wrote traceback to {ERROR_FILE}")
        else:
            write_status(state='verifying', current_asset=zip_name)
            for p in expected_files:
                assert p.exists() and p.stat().st_size > 0, f'Verification failed: {p}'
            zip_path = OUT_DIR / zip_name
            with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
                for p in expected_files:
                    zf.write(p, p.relative_to(OUT_DIR))
            assert zip_path.exists() and zip_path.stat().st_size > 512, f'ZIP empty: {zip_path}'
            write_status(state='done', current_asset='complete', verified_zip=str(zip_path))
            print(f"[DONE] Verified {len(expected_files)} files + ZIP ({zip_path.stat().st_size:,} bytes). "
                  f"Elapsed: {STATE['elapsed_min']}m (~{STATE['est_ccu']} CCU)")
    finally:
        # Flush Google Drive FUSE before tearing down the GPU runtime
        try:
            os.sync()
        except Exception:
            pass
        time.sleep(10)
        print("Calling runtime.unassign() to stop CCU billing immediately...")
        runtime.unassign()
'''


def build_nb1():
    cells = [
        md_cell("""
# Railbird v2 — Notebook 1 of 3: Cast Key Poses, Table & Props
**Target GPU:** NVIDIA L4 (~25 min · ~2.0 CCU)  
**Outputs:** `/MyDrive/Railbird_v2_Colab/out/01_cast_and_table/` + `01_cast_and_table.zip`

**Run Order:** Run this notebook first (`Runtime → Change runtime type → L4 GPU → Run all`).  
It writes a 5-minute heartbeat to `status_01.json`, skips already-completed files on resume, verifies every output is locked to the 31-color `railbird.hex` palette, and calls `runtime.unassign()` automatically once Drive sync completes (or immediately on error).
"""),
        code_cell("STEP_ID = '01'\nSTEP_NAME = '01_cast_and_table'\n" + SHARED_SETUP),
        code_cell(r'''
!pip install -q --upgrade diffusers transformers accelerate peft safetensors pillow
'''),
        code_cell(SHARED_PALETTE),
        code_cell(SHARED_TEARDOWN),
        code_cell(r'''
import torch
from diffusers import StableDiffusionXLPipeline, LCMScheduler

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
    'artie': [
        ('01_idle', "elderly retired poker coach man bust, white hair, bushy white eyebrows, olive-gray tweed flat cap, brown plaid flannel shirt, olive sweater vest, both hands resting on wooden cane, gentle warm smile"),
        ('02_advising', "elderly retired poker coach man bust, olive-gray tweed flat cap, brown plaid flannel shirt, olive sweater vest, leaning slightly forward with knowing grin, one index finger raised giving advice"),
        ('03_nod', "elderly retired poker coach man bust, olive-gray tweed flat cap, brown plaid flannel shirt, olive sweater vest, eyes happily closed in approving nod, proud smile, thumbs up"),
        ('04_wince', "elderly retired poker coach man bust, olive-gray tweed flat cap, brown plaid flannel shirt, olive sweater vest, sympathetic wince, one hand tipping cap up rubbing forehead"),
    ],
    'nora': [
        ('01_idle', "prim older woman poker regular bust, neat silver bob haircut, round gold glasses, pearl earrings, teal knit cardigan over cream blouse, composed cautious expression, hands folded"),
        ('02_action', "prim older woman poker regular bust, neat silver bob haircut, round gold glasses, pearl earrings, teal knit cardigan, adjusting glasses carefully while pushing a neat stack of chips"),
        ('03_win', "prim older woman poker regular bust, neat silver bob haircut, round gold glasses, pearl earrings, teal knit cardigan, delighted subtle smile clasping hands"),
        ('04_loss', "prim older woman poker regular bust, neat silver bob haircut, round gold glasses, pearl earrings, teal knit cardigan, clutching pearls in dismayed wince"),
    ],
    'lou': [
        ('01_idle', "boisterous middle-aged man poker regular bust, bushy brown hair, wide cheerful grin, burgundy camp collar shirt, toothpick in corner of mouth, relaxed posture"),
        ('02_action', "boisterous middle-aged man poker regular bust, bushy brown hair, burgundy camp collar shirt, tossing chips forward with big confident wink"),
        ('03_win', "boisterous middle-aged man poker regular bust, bushy brown hair, burgundy camp collar shirt, laughing joyfully pumping both fists"),
        ('04_loss', "boisterous middle-aged man poker regular bust, bushy brown hair, burgundy camp collar shirt, sheepish shrug and goofy grimace"),
    ],
    'maya': [
        ('01_idle', "sharp young woman poker shark bust, sleek dark hair in low bun, tortoiseshell glasses, dark navy blazer over cream turtleneck, calm calculating gaze"),
        ('02_action', "sharp young woman poker shark bust, sleek dark hair in low bun, tortoiseshell glasses, dark navy blazer, coolly sliding tall chip stack forward with slight smirk"),
        ('03_win', "sharp young woman poker shark bust, sleek dark hair in low bun, tortoiseshell glasses, dark navy blazer, composed confident smile with slight eyebrow raise"),
        ('04_loss', "sharp young woman poker shark bust, sleek dark hair in low bun, tortoiseshell glasses, dark navy blazer, tapping chin thoughtfully with tight frown"),
    ],
    'tommy': [
        ('01_idle', "nervous energetic young man poker regular bust, messy dark hair, loosened burgundy tie over white dress shirt, wide intense eyes staring at cards"),
        ('02_action', "nervous energetic young man poker regular bust, messy dark hair, loosened burgundy tie, shoving all chips forward eagerly with anxious grin"),
        ('03_win', "nervous energetic young man poker regular bust, messy dark hair, loosened burgundy tie, ecstatic relief arms raised wide open mouth cheer"),
        ('04_loss', "nervous energetic young man poker regular bust, messy dark hair, loosened burgundy tie, hands on head in dramatic disbelief groan"),
    ],
}

PROP_TASKS = [
    ('chips_set', 128, 64, True, "pixel art casino poker chips set: red chip, navy chip, magenta chip, gold chip, and a tall stacked chip pile, chunky bevels, cream edge spots, flat #00FF00 background"),
    ('table_lamp', 192, 64, True, "pixel art vintage banker green-glass hanging poker table lamp with brass trim and warm glowing underside, flat #00FF00 background"),
    ('table_tray_shoe', 160, 64, True, "pixel art polished mahogany card dealing shoe with brass trim and dealer chip rack tray filled with colorful chips, top-down 3/4 view, flat #00FF00 background"),
    ('wordmark', 320, 80, True, "pixel art vintage gold embossed casino marquee sign plate with mahogany trim and brass corners, ornate 1990s card room style, NO TEXT, blank gold nameplate, flat #00FF00 background"),
    ('shop_icons', 160, 32, True, "pixel art set of 5 horizontal casino charm icons: brass balance scale, shield with gold trim, stacked gold coins, peeking playing card eye, whisper speech scroll, flat #00FF00 background"),
    ('court_jack', 48, 64, True, "pixel art classic playing card Jack royal portrait bust, gold crown, crimson tunic, symmetrical vintage deck art, flat #00FF00 background"),
    ('court_queen', 48, 64, True, "pixel art classic playing card Queen royal portrait bust, gold tiara, burgundy velvet gown holding rose, vintage deck art, flat #00FF00 background"),
    ('court_king', 48, 64, True, "pixel art classic playing card King royal portrait bust, gold crown, white beard, royal robe and scepter, vintage deck art, flat #00FF00 background"),
    ('table_backdrop_lounge', 480, 180, False, "pixel art cozy late-night card room table scene, warm overhead lamp light pooling on rich green felt, polished mahogany padded rail, striped burgundy wallpaper wall, no characters, no text"),
    ('floor_vegas', 480, 180, False, "pixel art classic vintage high-limit emerald green poker table felt with warm gold lamp glow and dark walnut wood rail, burgundy velvet drapes in background, no characters, no text"),
    ('floor_monaco', 480, 180, False, "pixel art prestige European high-roller royal navy blue and gold poker table felt with warm chandelier light and dark mahogany rail, no characters, no text"),
]

expected_files: list[Path] = []
fatal_err = None

try:
    total = sum(len(v) for v in CHARACTER_TASKS.values()) + len(PROP_TASKS)
    done = 0
    write_status(state='running', total=total, completed=0, current_asset='loading SDXL + pixel-art-xl')

    pipe = StableDiffusionXLPipeline.from_pretrained(
        'stabilityai/stable-diffusion-xl-base-1.0',
        torch_dtype=torch.float16,
        variant='fp16',
        use_safetensors=True,
    ).to('cuda')
    pipe.load_lora_weights('nerijs/pixel-art-xl', weight_name='pixel-art-xl.safetensors')
    pipe.fuse_lora(lora_scale=1.15)
    pipe.enable_vae_slicing()

    # 1. Character key poses (96x96 bust, rail-aligned, 31-color locked)
    for who, poses in CHARACTER_TASKS.items():
        raw_dir = OUT_DIR / 'raw' / who
        clean_dir = OUT_DIR / 'clean' / who
        raw_dir.mkdir(parents=True, exist_ok=True)
        clean_dir.mkdir(parents=True, exist_ok=True)
        base_seed = abs(hash(f'railbird-v2-{who}')) % (2**31)

        for idx, (pose_tag, desc) in enumerate(poses):
            clean_path = clean_dir / f'{who}_{idx+1:02d}.png'
            raw_path = raw_dir / f'{who}_{pose_tag}.png'
            expected_files.extend([raw_path, clean_path])
            write_status(current_asset=f'{who}:{pose_tag}', completed=done)

            if clean_path.exists() and clean_path.stat().st_size > 100:
                print(f"[SKIP] {clean_path.name} already verified")
                done += 1
                continue

            gen = torch.Generator('cuda').manual_seed(base_seed + idx * 17)
            img = pipe(
                prompt=STYLE_PREFIX + desc,
                negative_prompt=NEG_PROMPT,
                num_inference_steps=28,
                guidance_scale=7.5,
                width=768,
                height=768,
                generator=gen,
            ).images[0]
            img.save(raw_path)
            sprite = quantize_sprite(img, 96, 96, chroma_key=True, align_bottom=True)
            sprite.save(clean_path)
            verify_asset_png(clean_path)
            done += 1
            write_status(completed=done)
            print(f"[OK] {done}/{total} -> {clean_path.name}")

    # 2. Table, chips, courts, and floor props
    prop_raw_dir = OUT_DIR / 'raw' / 'props'
    prop_clean_dir = OUT_DIR / 'clean' / 'props'
    prop_raw_dir.mkdir(parents=True, exist_ok=True)
    prop_clean_dir.mkdir(parents=True, exist_ok=True)

    for idx, (name, tw, th, chroma, desc) in enumerate(PROP_TASKS):
        raw_path = prop_raw_dir / f'{name}.png'
        clean_path = prop_clean_dir / f'{name}.png'
        expected_files.extend([raw_path, clean_path])
        write_status(current_asset=f'prop:{name}', completed=done)

        if clean_path.exists() and clean_path.stat().st_size > 100:
            print(f"[SKIP] {clean_path.name} already verified")
            done += 1
            continue

        gen = torch.Generator('cuda').manual_seed(20261230 + idx * 101)
        gw = 1024 if tw >= th * 1.5 else 768
        gh = 512 if tw >= th * 1.5 else 768
        img = pipe(
            prompt=("pixel art, 1990s hand-drawn casino card room game asset, crisp 1px dark outline #191526, " + desc),
            negative_prompt=NEG_PROMPT,
            num_inference_steps=28,
            guidance_scale=7.5,
            width=gw,
            height=gh,
            generator=gen,
        ).images[0]
        img.save(raw_path)
        sprite = quantize_sprite(img, tw, th, chroma_key=chroma, align_bottom=False)
        sprite.save(clean_path)
        verify_asset_png(clean_path)
        done += 1
        write_status(completed=done)
        print(f"[OK] {done}/{total} -> {clean_path.name}")

except Exception as e:
    fatal_err = e
finally:
    finalize_and_unassign('01_cast_and_table.zip', expected_files, error=fatal_err)
'''),
    ]
    return make_notebook(cells)


def build_nb2():
    cells = [
        md_cell("""
# Railbird v2 — Notebook 2 of 3: Multi-Frame Pixel Animations & Phaser Atlases
**Target GPU:** NVIDIA L4 (~35–40 min · ~3.2 CCU)  
**Inputs:** `/MyDrive/Railbird_v2_Colab/refs/clean/` (Dolly, Alt Dealer, Frank, Trixie) + `/MyDrive/Railbird_v2_Colab/out/01_cast_and_table/clean/` (Artie, Nora, Lou, Maya, Tommy)  
**Outputs:** `/MyDrive/Railbird_v2_Colab/out/02_animations/` — Phaser 4 Aseprite-compatible JSON-hash atlases (`<who>.png` + `<who>.json` with `meta.frameTags`), 4× preview GIFs, and `02_animations.zip`.

**Credit-Safety:** 5-minute Drive heartbeat (`status_02.json`), per-character checkpoint resume, and guaranteed `runtime.unassign()` in `finally:`.
"""),
        code_cell("STEP_ID = '02'\nSTEP_NAME = '02_animations'\n" + SHARED_SETUP),
        code_cell(r'''
!pip install -q --upgrade diffusers transformers accelerate safetensors pillow imageio
'''),
        code_cell(SHARED_PALETTE),
        code_cell(SHARED_TEARDOWN),
        code_cell(r'''
import math, torch
from diffusers import StableVideoDiffusionPipeline
from PIL import Image

ALL_CHARACTERS = [
    ('dolly', ['idle', 'deal', 'flip', 'push', 'clap']),
    ('dealer_alt', ['idle', 'deal', 'flip', 'push', 'clap']),
    ('frank', ['idle', 'action', 'win', 'loss']),
    ('trixie', ['idle', 'action', 'win', 'loss']),
    ('artie', ['idle', 'advise', 'nod', 'wince']),
    ('nora', ['idle', 'action', 'win', 'loss']),
    ('lou', ['idle', 'action', 'win', 'loss']),
    ('maya', ['idle', 'action', 'win', 'loss']),
    ('tommy', ['idle', 'action', 'win', 'loss']),
]

SKIN = (0xF5, 0xAD, 0x7E)
SKIN_SHADE = (0xCA, 0x79, 0x5D)
WHITE = (0xFE, 0xFE, 0xFE)
CREAM = (0xED, 0xE9, 0xDD)


def locate_clean_poses(who: str, count: int) -> list[Path]:
    zref = REFS_DIR / 'refs_clean.zip'
    if zref.exists() and not (REFS_DIR / 'clean' / 'dolly' / 'dolly_01.png').exists():
        with zipfile.ZipFile(zref, 'r') as zf:
            zf.extractall(REFS_DIR / 'clean')
    for base in (OUT_DIR.parent / '01_cast_and_table' / 'clean' / who, REFS_DIR / 'clean' / who):
        paths = [base / f'{who}_{i:02d}.png' for i in range(1, count + 1)]
        if all(p.exists() for p in paths):
            return paths
    raise FileNotFoundError(f'Missing clean key poses for {who} ({count} frames)')


def composite_on_green(sprite_96: Image.Image) -> Image.Image:
    bg = Image.new('RGB', (576, 576), (0, 255, 0))
    up = sprite_96.resize((576, 576), Image.Resampling.NEAREST)
    bg.paste(up, (0, 0), up)
    return bg


def bob_down(im: Image.Image) -> Image.Image:
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste(im.crop((0, 0, im.width, im.height - 1)), (0, 1))
    return out


def pack_aseprite_atlas(who: str, frames_meta: list[tuple[Image.Image, int]], tags: list[dict], out_dir: Path) -> tuple[Path, Path]:
    """Pack 96x96 frames into a Phaser 4 load.aseprite-compatible JSON-hash sheet."""
    n = len(frames_meta)
    cols = min(6, n)
    rows = math.ceil(n / cols)
    pad = 1
    w = cols * (96 + pad) + pad
    h = rows * (96 + pad) + pad
    sheet = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    frames_json = {}

    for i, (im, dur_ms) in enumerate(frames_meta):
        cx = pad + (i % cols) * (96 + pad)
        cy = pad + (i // cols) * (96 + pad)
        sheet.paste(im, (cx, cy))
        frames_json[str(i)] = {
            'frame': {'x': cx, 'y': cy, 'w': 96, 'h': 96},
            'rotated': False,
            'trimmed': False,
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': 96, 'h': 96},
            'sourceSize': {'w': 96, 'h': 96},
            'duration': dur_ms,
        }

    png_path = out_dir / f'{who}.png'
    json_path = out_dir / f'{who}.json'
    sheet.save(png_path)
    verify_asset_png(png_path)

    data = {
        'frames': frames_json,
        'meta': {
            'app': 'railbird-colab-animator',
            'version': '2.0',
            'image': f'{who}.png',
            'format': 'RGBA8888',
            'size': {'w': w, 'h': h},
            'scale': '1',
            'frameTags': tags,
        },
    }
    json_path.write_text(json.dumps(data, indent=2))
    return png_path, json_path


def save_preview_gif(frames_meta: list[tuple[Image.Image, int]], out_path: Path):
    bg = Image.new('RGBA', (96, 96), (0x42, 0x16, 0x2A, 255))
    rendered, durs = [], []
    for im, ms in frames_meta:
        c = bg.copy()
        c.alpha_composite(im)
        rendered.append(c.resize((384, 384), Image.Resampling.NEAREST).convert('P', palette=Image.Palette.ADAPTIVE, colors=32))
        durs.append(max(60, min(600, ms)))
    rendered[0].save(out_path, save_all=True, append_images=rendered[1:], duration=durs, loop=0, disposal=2)


expected_files: list[Path] = []
fatal_err = None

try:
    write_status(state='running', total=len(ALL_CHARACTERS), completed=0, current_asset='loading SVD-XT')
    svd = StableVideoDiffusionPipeline.from_pretrained(
        'stabilityai/stable-video-diffusion-img2vid-xt',
        torch_dtype=torch.float16,
        variant='fp16',
    ).to('cuda')
    svd.enable_model_cpu_offload()

    atlas_dir = OUT_DIR / 'atlases'
    gif_dir = OUT_DIR / 'previews'
    atlas_dir.mkdir(parents=True, exist_ok=True)
    gif_dir.mkdir(parents=True, exist_ok=True)

    for idx, (who, pose_names) in enumerate(ALL_CHARACTERS):
        png_out = atlas_dir / f'{who}.png'
        json_out = atlas_dir / f'{who}.json'
        gif_out = gif_dir / f'{who}_4x.gif'
        expected_files.extend([png_out, json_out, gif_out])
        write_status(current_asset=f'animating:{who}', completed=idx)

        if png_out.exists() and json_out.exists() and gif_out.exists():
            print(f"[SKIP] {who} atlas already verified")
            continue

        pose_paths = locate_clean_poses(who, len(pose_names))
        frames_meta: list[tuple[Image.Image, int]] = []
        tags: list[dict] = []

        for p_idx, (pose_name, p_path) in enumerate(zip(pose_names, pose_paths)):
            key_im = Image.open(p_path).convert('RGBA')
            tag_from = len(frames_meta)

            # Generate subtle GPU motion in-betweens via SVD-XT, then snap strictly to 96x96 railbird.hex
            cond = composite_on_green(key_im)
            gen = torch.Generator('cuda').manual_seed(abs(hash(f'{who}-{pose_name}')) % (2**31))
            vid_frames = svd(
                cond,
                num_frames=8,
                decode_chunk_size=4,
                motion_bucket_id=26 if pose_name == 'idle' else 48,
                noise_aug_strength=0.02,
                generator=gen,
            ).frames[0]

            if pose_name == 'idle':
                # Crisp rest -> breathe bob -> subtle SVD micro-motion -> return
                m1 = quantize_sprite(vid_frames[2], 96, 96, chroma_key=True, align_bottom=True)
                m2 = quantize_sprite(vid_frames[4], 96, 96, chroma_key=True, align_bottom=True)
                frames_meta.extend([
                    (key_im, 950),
                    (bob_down(key_im), 650),
                    (m1, 220),
                    (m2, 220),
                    (m1, 180),
                    (key_im, 700),
                ])
            else:
                # Expressive 4-frame action cycle anchored by the exact key pose
                a1 = quantize_sprite(vid_frames[2], 96, 96, chroma_key=True, align_bottom=True)
                a2 = quantize_sprite(vid_frames[5], 96, 96, chroma_key=True, align_bottom=True)
                frames_meta.extend([
                    (key_im, 140),
                    (a1, 140),
                    (a2, 160),
                    (bob_down(key_im), 160),
                ])

            tags.append({'name': pose_name, 'from': tag_from, 'to': len(frames_meta) - 1, 'direction': 'forward'})

        pack_aseprite_atlas(who, frames_meta, tags, atlas_dir)
        save_preview_gif(frames_meta, gif_out)
        write_status(completed=idx + 1)
        print(f"[OK] {idx+1}/{len(ALL_CHARACTERS)} -> {who} ({len(frames_meta)} frames, {len(tags)} tags)")

except Exception as e:
    fatal_err = e
finally:
    finalize_and_unassign('02_animations.zip', expected_files, error=fatal_err)
'''),
    ]
    return make_notebook(cells)


def build_nb3():
    cells = [
        md_cell("""
# Railbird v2 — Notebook 3 of 3: Lounge Music Loops & Casino Foley
**Target GPU:** NVIDIA L4 (~20 min · ~1.6 CCU)  
**Outputs:** `/MyDrive/Railbird_v2_Colab/out/03_audio/` — 5 seamless `.ogg` lounge music loops + 8 crisp casino foley `.ogg` clips + `03_audio.zip`.

**Credit-Safety:** 5-minute Drive heartbeat (`status_03.json`), per-track checkpoint resume, and guaranteed `runtime.unassign()` in `finally:`.
"""),
        code_cell("STEP_ID = '03'\nSTEP_NAME = '03_audio'\n" + SHARED_SETUP),
        code_cell(r'''
!pip install -q --upgrade transformers diffusers accelerate scipy soundfile
!apt-get -qq install -y ffmpeg > /dev/null
'''),
        code_cell(SHARED_TEARDOWN),
        code_cell(r'''
import numpy as np
import scipy.io.wavfile as wavfile
import subprocess, torch
from transformers import AutoProcessor, MusicgenForConditionalGeneration
from diffusers import AudioLDM2Pipeline

MUSIC_TRACKS = [
    ('music_lounge', "warm cozy late-night vintage jazz lounge loop, upright bass, brushed snare drums, mellow Rhodes electric piano, relaxed 88 BPM, seamless instrumental background, no vocals"),
    ('music_tunica', "warm southern riverboat blues lounge instrumental loop, mellow acoustic bass, soft Hammond organ, gentle brushed drums, late-night card room ambiance, 86 BPM, no vocals"),
    ('music_atlantic_city', "classic boardwalk vintage cocktail jazz loop, warm muted trumpet, walking upright bass, soft piano chords, cozy 1990s casino lounge, 94 BPM, no vocals"),
    ('music_vegas', "sleek classic vintage Las Vegas midnight lounge jazz loop, crisp brushed snare, warm vibraphone, smooth upright bass, classy high-roller mood, 100 BPM, no vocals"),
    ('music_monaco', "prestigious Monte Carlo midnight grand salon jazz loop, warm acoustic grand piano, subtle cello pad, brushed cymbals, refined high-stakes atmosphere, 92 BPM, no vocals"),
]

FOLEY_CLIPS = [
    ('sfx_card_snap', "crisp single playing card snap onto green felt poker table, clean dry studio foley, no background music", 1.5),
    ('sfx_card_slide', "playing card sliding swiftly across wool felt poker table, crisp tactile foley, no music", 1.5),
    ('sfx_chip_clack', "two heavy clay casino poker chips clacking sharply together, crisp dry studio foley", 1.2),
    ('sfx_chip_stack', "short rhythmic stack of clay poker chips dropping neatly onto felt table, crisp casino foley", 2.0),
    ('sfx_chip_sweep', "dealer sweeping a pile of clay poker chips smoothly across felt table, crisp foley", 2.2),
    ('sfx_win_chord', "warm vintage Rhodes electric piano major ninth chord chime, short tasteful celebratory sting, cozy jazz", 2.5),
    ('sfx_big_hit', "warm brass and vibraphone triumphant classic casino jazz fanfare chord, short crisp 2 second sting", 3.0),
    ('sfx_room_tone', "subtle quiet cozy late-night card room ambient murmur, distant soft chip clinks, low steady room tone", 8.0),
]


def save_normalized_ogg(audio_1d: np.ndarray, sr: int, out_ogg: Path, crossfade_loop: bool = False):
    arr = np.asarray(audio_1d, dtype=np.float32).squeeze()
    if arr.ndim > 1:
        arr = arr.mean(axis=0)
    if crossfade_loop and len(arr) > sr * 4:
        # 1.5-second equal-power crossfade so loop boundary is seamless
        cf = int(sr * 1.5)
        fade_out = np.cos(np.linspace(0, np.pi / 2, cf, dtype=np.float32))
        fade_in = np.sin(np.linspace(0, np.pi / 2, cf, dtype=np.float32))
        head = arr[:cf] * fade_in + arr[-cf:] * fade_out
        arr = np.concatenate([head, arr[cf:-cf]])
    peak = float(np.max(np.abs(arr))) + 1e-8
    arr = np.clip(arr / peak * 0.88, -1.0, 1.0)
    tmp_wav = out_ogg.with_suffix('.wav')
    wavfile.write(tmp_wav, sr, (arr * 32767.0).astype(np.int16))
    subprocess.check_call(
        ['ffmpeg', '-y', '-loglevel', 'error', '-i', str(tmp_wav), '-c:a', 'libvorbis', '-q:a', '4', str(out_ogg)]
    )
    tmp_wav.unlink(missing_ok=True)
    assert out_ogg.exists() and out_ogg.stat().st_size > 500, f'Bad ogg: {out_ogg}'


expected_files: list[Path] = []
fatal_err = None

try:
    total = len(MUSIC_TRACKS) + len(FOLEY_CLIPS)
    done = 0
    music_dir = OUT_DIR / 'music'
    sfx_dir = OUT_DIR / 'sfx'
    music_dir.mkdir(parents=True, exist_ok=True)
    sfx_dir.mkdir(parents=True, exist_ok=True)

    # 1. MusicGen-medium for the 5 seamless lounge loops (~24s each -> ~22.5s seamless loop)
    write_status(state='running', total=total, completed=0, current_asset='loading MusicGen-medium')
    processor = AutoProcessor.from_pretrained('facebook/musicgen-medium')
    mg_model = MusicgenForConditionalGeneration.from_pretrained(
        'facebook/musicgen-medium',
        torch_dtype=torch.float16,
    ).to('cuda')
    mg_sr = mg_model.config.audio_encoder.sampling_rate

    for idx, (name, prompt) in enumerate(MUSIC_TRACKS):
        out_ogg = music_dir / f'{name}.ogg'
        expected_files.append(out_ogg)
        write_status(current_asset=name, completed=done)
        if out_ogg.exists() and out_ogg.stat().st_size > 1000:
            print(f"[SKIP] {out_ogg.name}")
            done += 1
            continue
        torch.manual_seed(202600 + idx)
        inputs = processor(text=[prompt], padding=True, return_tensors='pt').to('cuda')
        audio_vals = mg_model.generate(**inputs, do_sample=True, guidance_scale=3.0, max_new_tokens=1200)
        save_normalized_ogg(audio_vals[0, 0].float().cpu().numpy(), mg_sr, out_ogg, crossfade_loop=True)
        done += 1
        write_status(completed=done)
        print(f"[OK] {done}/{total} -> {out_ogg.name} ({out_ogg.stat().st_size:,} bytes)")

    del mg_model, processor
    torch.cuda.empty_cache()

    # 2. AudioLDM2 for crisp casino foley
    write_status(current_asset='loading AudioLDM2', completed=done)
    ldm = AudioLDM2Pipeline.from_pretrained('cvssp/audioldm2', torch_dtype=torch.float16).to('cuda')

    for idx, (name, prompt, dur_s) in enumerate(FOLEY_CLIPS):
        out_ogg = sfx_dir / f'{name}.ogg'
        expected_files.append(out_ogg)
        write_status(current_asset=name, completed=done)
        if out_ogg.exists() and out_ogg.stat().st_size > 500:
            print(f"[SKIP] {out_ogg.name}")
            done += 1
            continue
        gen = torch.Generator('cuda').manual_seed(202650 + idx)
        audio = ldm(
            prompt,
            negative_prompt='low quality, muffled, loud static, speech, vocals',
            num_inference_steps=60,
            audio_length_in_s=dur_s,
            generator=gen,
        ).audios[0]
        save_normalized_ogg(audio, 16000, out_ogg, crossfade_loop=(name == 'sfx_room_tone'))
        done += 1
        write_status(completed=done)
        print(f"[OK] {done}/{total} -> {out_ogg.name} ({out_ogg.stat().st_size:,} bytes)")

except Exception as e:
    fatal_err = e
finally:
    finalize_and_unassign('03_audio.zip', expected_files, error=fatal_err)
'''),
    ]
    return make_notebook(cells)


def main():
    outputs = [
        ('01_railbird_cast_and_table.ipynb', build_nb1()),
        ('02_railbird_animations.ipynb', build_nb2()),
        ('03_railbird_audio_and_foley.ipynb', build_nb3()),
    ]
    for fname, nb in outputs:
        path = OUT_DIR / fname
        path.write_text(json.dumps(nb, indent=2) + '\n')
        print(f'Wrote {path}')


if __name__ == '__main__':
    main()
