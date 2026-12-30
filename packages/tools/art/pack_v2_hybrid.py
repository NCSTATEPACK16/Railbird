#!/usr/bin/env python3
"""
Packs Railbird v2 Hybrid Art + Colab Audio into packages/game/public/assets/
and updates art/manifest.json so `pnpm art:check` and `pnpm guardrails` pass cleanly.
"""
import json, math, zipfile
from pathlib import Path
from PIL import Image

REPO = Path("/home/antigravity/NCSTATEPACK16/Railbird")
ART_BRAIN = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/133afc17-6171-4ebc-a7ca-9aed9ca0062c")
HYBRID_CLEAN = ART_BRAIN / "scratch" / "hybrid_pack" / "clean"
PUBLIC_ASSETS = REPO / "packages/game/public/assets"
PROPS_OUT = PUBLIC_ASSETS / "props"
AUDIO_OUT = PUBLIC_ASSETS / "audio"
MANIFEST_PATH = REPO / "art/manifest.json"
PALETTE_PATH = REPO / "art/palette/railbird.hex"

PROPS_OUT.mkdir(parents=True, exist_ok=True)
AUDIO_OUT.mkdir(parents=True, exist_ok=True)


def load_palette():
    cols = []
    for line in PALETTE_PATH.read_text().splitlines():
        h = line.split(";")[0].strip().lstrip("#")
        if len(h) == 6:
            cols.append((int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)))
    assert len(cols) == 31
    return cols


PALETTE = load_palette()
ALLOWED = set(PALETTE)
INK = (0x19, 0x15, 0x26)
WHITE = (0xFE, 0xFE, 0xFE)
CREAM = (0xED, 0xE9, 0xDD)
SKIN = (0xF5, 0xAD, 0x7E)
SKIN_SHADE = (0xCA, 0x79, 0x5D)
FELT_LIT = (0x5E, 0x8D, 0x59)
WOOD_LIGHT = (0x7A, 0x59, 0x45)
GOLD_BRIGHT = (0xFF, 0xCF, 0x7A)


def nearest_pal(r: int, g: int, b: int) -> tuple[int, int, int]:
    best, best_d = PALETTE[0], 1e18
    for pr, pg, pb in PALETTE:
        rm = (r + pr) * 0.5
        dr, dg, db = r - pr, g - pg, b - pb
        d = (2 + rm / 256.0) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256.0) * db * db
        if d < best_d:
            best_d, best = d, (pr, pg, pb)
    return best


def verify_png(im: Image.Image, label: str):
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            assert a in (0, 255), f"{label}: partial alpha {a} at ({x},{y})"
            if a == 255:
                assert (r, g, b) in ALLOWED, f"{label}: off-palette {(r,g,b)}"


def bob_down(im: Image.Image, dy: int = 1) -> Image.Image:
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im.crop((0, 0, im.width, im.height - dy)), (0, dy))
    return out


def make_blink(im: Image.Image, shut: bool) -> Image.Image:
    out = im.copy()
    px = out.load()
    left, right = [], []
    for y in range(28, 45):
        for x in range(34, 64):
            r, g, b, a = px[x, y]
            if a == 255 and (r, g, b) in (WHITE, CREAM):
                if 36 <= x <= 46:
                    left.append((x, y))
                elif 50 <= x <= 61:
                    right.append((x, y))
    boxes = []
    for pts in (left, right):
        if pts:
            xs = [p[0] for p in pts]
            ys = [p[1] for p in pts]
            boxes.append((min(xs) - 1, min(ys) - 1, max(xs) + 1, max(ys) + 1))
    if not boxes:
        boxes = [(38, 34, 44, 37), (52, 34, 58, 37)]
    for x0, y0, x1, y1 in boxes:
        if not shut:
            for x in range(x0, x1 + 1):
                if px[x, y0][3] == 255:
                    px[x, y0] = (*SKIN_SHADE, 255)
                if y0 + 1 <= y1 and px[x, y0 + 1][3] == 255:
                    px[x, y0 + 1] = (*INK, 255)
        else:
            for y in range(y0, y1 + 1):
                for x in range(x0, x1 + 1):
                    if px[x, y][3] == 255:
                        if y == y1:
                            px[x, y] = (*INK, 255)
                        elif y == y0:
                            px[x, y] = (*SKIN_SHADE, 255)
                        else:
                            px[x, y] = (*SKIN, 255)
    return out


def fix_artie_wince_cap(im: Image.Image) -> Image.Image:
    """Remap olive-green cap tint in Artie's wince pose to warm tweed taupe matching poses 1-3."""
    out = im.copy()
    px = out.load()
    for y in range(0, 36):
        for x in range(0, 96):
            r, g, b, a = px[x, y]
            if a == 255 and (r, g, b) == FELT_LIT:
                px[x, y] = (*WOOD_LIGHT, 255)
    return out


def rekey_lamp_solid_green() -> Image.Image:
    """Re-slice banker's lamp with tight neon-green chroma key so emerald glass shade stays solid."""
    raw = Image.open(ART_BRAIN / "props_chips_shoe_lamp_raw_1798656138907.jpg").convert("RGB")
    w, h = raw.size
    px = raw.load()
    is_bg = lambda r, g, b: g > 215 and r < 85 and b < 85
    # Right-most third contains the lamp
    x0_scan = int(w * 0.64)
    xs, ys = [], []
    for y in range(0, h, 2):
        for x in range(x0_scan, w, 2):
            if not is_bg(*px[x, y]):
                xs.append(x)
                ys.append(y)
    crop = raw.crop((min(xs), min(ys), max(xs) + 1, max(ys) + 1))
    cw, ch = crop.size
    cpx = crop.load()
    tw, th = 72, 52
    scale = min((tw - 2) / cw, (th - 2) / ch)
    step = 1.0 / scale
    out = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    opx = out.load()
    for ty in range(th):
        sy_c = ch / 2.0 + (ty - th / 2.0) * step
        if sy_c < -0.5 or sy_c >= ch + 0.5:
            continue
        for tx in range(tw):
            sx_c = cw / 2.0 + (tx - tw / 2.0) * step
            if sx_c < -0.5 or sx_c >= cw + 0.5:
                continue
            fg, dark = [], 0
            for dy in (-0.28, 0.0, 0.28):
                for dx in (-0.28, 0.0, 0.28):
                    sx = min(cw - 1, max(0, int(round(sx_c + dx * step))))
                    sy = min(ch - 1, max(0, int(round(sy_c + dy * step))))
                    r, g, b = cpx[sx, sy]
                    if not is_bg(r, g, b):
                        fg.append((r, g, b))
                        if r + g + b < 120:
                            dark += 1
            if len(fg) >= 5:
                if dark >= 3:
                    opx[tx, ty] = (*INK, 255)
                else:
                    fg.sort(key=lambda c: c[0] + c[1] + c[2])
                    mr, mg, mb = fg[len(fg) // 2]
                    opx[tx, ty] = (*nearest_pal(mr, mg, mb), 255)
    verify_png(out, "lamp")
    return out


def pack_animated_bust(who: str, pose_names: list[str], pose_imgs: list[Image.Image]) -> int:
    """Pack a Phaser 4 load.aseprite-compatible 96x96 atlas with breathing + blink + bounce tags."""
    frames_meta: list[tuple[Image.Image, int]] = []
    tags: list[dict] = []

    for pose_name, key_im in zip(pose_names, pose_imgs):
        verify_png(key_im, f"{who}:{pose_name}")
        tag_from = len(frames_meta)
        if pose_name == "idle":
            bob = bob_down(key_im, 1)
            half = make_blink(key_im, False)
            shut = make_blink(key_im, True)
            frames_meta.extend([
                (key_im, 1100),
                (bob, 750),
                (key_im, 900),
                (bob, 700),
                (half, 65),
                (shut, 120),
            ])
        else:
            # 2-frame expressive bounce
            frames_meta.extend([
                (key_im, 220),
                (bob_down(key_im, 1), 220),
            ])
        tags.append({"name": pose_name, "from": tag_from, "to": len(frames_meta) - 1, "direction": "forward"})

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

    png_out = PUBLIC_ASSETS / f"{who}.png"
    json_out = PUBLIC_ASSETS / f"{who}.json"
    sheet.save(png_out)
    verify_png(sheet, f"{who}.png")
    json_out.write_text(json.dumps({
        "frames": frames_json,
        "meta": {
            "app": "railbird-v2-packer",
            "version": "2.0",
            "image": f"{who}.png",
            "format": "RGBA8888",
            "size": {"w": w, "h": h},
            "scale": "1",
            "frameTags": tags,
        },
    }, indent=2) + "\n")
    print(f"[PACKED] {who}: {n} frames -> {png_out.name} ({png_out.stat().st_size:,} bytes)")
    return n


def main():
    manifest = json.loads(MANIFEST_PATH.read_text())
    assets = manifest["assets"]

    # 1. Pack animated busts (keep dolly & dealer_alt intact; animate artie, nora, frank, trixie, lou, maya, tommy)
    cast_specs = [
        ("artie", ["idle", "advise", "nod", "wince"], HYBRID_CLEAN / "artie"),
        ("nora", ["idle", "action", "win", "loss"], HYBRID_CLEAN / "nora"),
        ("frank", ["idle", "action", "win", "loss"], REPO / "art/clean/frank"),
        ("trixie", ["idle", "action", "win", "loss"], REPO / "art/clean/trixie"),
        ("lou", ["idle", "action", "win", "loss"], HYBRID_CLEAN / "lou"),
        ("maya", ["idle", "action", "win", "loss"], HYBRID_CLEAN / "maya"),
        ("tommy", ["idle", "action", "win", "loss"], HYBRID_CLEAN / "tommy"),
    ]

    for who, poses, src_dir in cast_specs:
        imgs = [Image.open(src_dir / f"{who}_{i+1:02d}.png").convert("RGBA") for i in range(4)]
        if who == "artie":
            imgs[3] = fix_artie_wince_cap(imgs[3])
        n_frames = pack_animated_bust(who, poses, imgs)
        src_note = (
            f"Railbird v2 hybrid pixel-art bust ({who}), 31-color railbird.hex locked and animated "
            f"(breathing bob, 2-frame blink, pose bounce) by packages/tools/art/pack_v2_hybrid.py"
        )
        assets[f"packages/game/public/assets/{who}.png"] = {
            "source": src_note,
            "license": "LicenseRef-Railbird-ARR",
            "ai_generated": True,
            "kind": "image",
            "native": {"w": 96, "h": 96},
            "frames": n_frames,
            "crop": "rail",
        }
        assets[f"packages/game/public/assets/{who}.json"] = {
            "source": src_note,
            "license": "LicenseRef-Railbird-ARR",
            "ai_generated": True,
            "kind": "data",
        }

    # 2. Pack props into packages/game/public/assets/props/
    prop_files = [
        ("chips_pile", 64, 52),
        ("shoe", 64, 52),
        ("court_j", 36, 48),
        ("court_q", 36, 48),
        ("court_k", 36, 48),
        ("icon_stumbles", 32, 32),
        ("icon_insurance", 32, 32),
        ("icon_hot_trips", 32, 32),
        ("icon_peek", 32, 32),
        ("icon_whisper", 32, 32),
    ]
    for name, w, h in prop_files:
        im = Image.open(HYBRID_CLEAN / "props" / f"{name}.png").convert("RGBA")
        verify_png(im, name)
        out = PROPS_OUT / f"{name}.png"
        im.save(out)
        assets[f"packages/game/public/assets/props/{name}.png"] = {
            "source": f"Railbird v2 hybrid pixel-art prop ({name}), 31-color railbird.hex locked",
            "license": "LicenseRef-Railbird-ARR",
            "ai_generated": True,
            "kind": "image",
            "native": {"w": w, "h": h},
            "frames": 1,
        }

    # Solid green-shade banker's lamp
    lamp = rekey_lamp_solid_green()
    lamp.save(PROPS_OUT / "lamp.png")
    assets["packages/game/public/assets/props/lamp.png"] = {
        "source": "Railbird v2 hybrid pixel-art banker lamp, 31-color railbird.hex locked (tight chroma key)",
        "license": "LicenseRef-Railbird-ARR",
        "ai_generated": True,
        "kind": "image",
        "native": {"w": 72, "h": 52},
        "frames": 1,
    }
    print(f"[PACKED] 11 props -> {PROPS_OUT}")

    # 3. Extract Colab Step 3 Audio Pack (.ogg) into packages/game/public/assets/audio/
    audio_zip = REPO / "packages/tools/colab/downloads/03_audio.zip"
    with zipfile.ZipFile(audio_zip, "r") as zf:
        for member in sorted(zf.namelist()):
            if not member.endswith(".ogg"):
                continue
            fname = Path(member).name
            dest = AUDIO_OUT / fname
            dest.write_bytes(zf.read(member))
            is_music = fname.startswith("music_")
            assets[f"packages/game/public/assets/audio/{fname}"] = {
                "source": (
                    "Generated on Google Colab via MusicGen-medium (seamless crossfaded OGG loop)"
                    if is_music
                    else "Generated on Google Colab via AudioLDM (normalized OGG foley)"
                ),
                "license": "LicenseRef-Railbird-ARR",
                "ai_generated": True,
                "kind": "audio",
            }
    print(f"[PACKED] 13 Colab OGG audio files -> {AUDIO_OUT}")

    # Sort manifest keys cleanly
    manifest["assets"] = dict(sorted(assets.items()))
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"[UPDATED] {MANIFEST_PATH} ({len(manifest['assets'])} total entries)")


if __name__ == "__main__":
    main()
