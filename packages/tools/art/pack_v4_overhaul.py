#!/usr/bin/env python3
"""
Packs Railbird v3.5 Overhaul Colab NB 1-3 assets into packages/game/public/assets/,
upgrades Artie's idle loop with clean SVD-XT motion frames, updates art/manifest.json,
and enforces strict 31-color railbird.hex + binary alpha validation.
"""
import json
import math
import zipfile
from pathlib import Path
from PIL import Image

REPO = Path("/home/antigravity/NCSTATEPACK16/Railbird")
DL = REPO / "packages/tools/colab/downloads"
PUBLIC = REPO / "packages/game/public/assets"
TABLES_OUT = PUBLIC / "tables"
MENUS_OUT = PUBLIC / "menus"
PROPS_OUT = PUBLIC / "props"
MANIFEST_PATH = REPO / "art/manifest.json"
PALETTE_PATH = REPO / "art/palette/railbird.hex"


def load_palette() -> set[tuple[int, int, int]]:
    cols = set()
    for line in PALETTE_PATH.read_text().splitlines():
        h = line.split(";")[0].strip().lstrip("#")
        if len(h) == 6:
            cols.add((int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)))
    assert len(cols) == 31
    return cols


ALLOWED = load_palette()


def verify_png(path: Path) -> tuple[int, int]:
    im = Image.open(path).convert("RGBA")
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            assert a in (0, 255), f"{path.name}: partial alpha {a} at ({x},{y})"
            if a == 255:
                assert (r, g, b) in ALLOWED, f"{path.name}: off-palette {(r,g,b)} at ({x},{y})"
    return im.size


def main() -> None:
    for d in (TABLES_OUT, MENUS_OUT, PROPS_OUT):
        d.mkdir(parents=True, exist_ok=True)

    manifest = json.loads(MANIFEST_PATH.read_text())
    assets: dict = manifest["assets"]

    # 1. NB 1: Ring-free Blender tables + 6-frame Title lounge + Drills backdrop + 6-frame Shimmer Marquee
    with zipfile.ZipFile(DL / "v4_nb1_title_tables.zip", "r") as zf:
        for name in sorted(zf.namelist()):
            if not name.endswith(".png"):
                continue
            data = zf.read(name)
            if name.startswith("table_"):
                dest = TABLES_OUT / name
                dest.write_bytes(data)
                w, h = verify_png(dest)
                assets[f"packages/game/public/assets/tables/{name}"] = {
                    "source": f"Headless Blender 4.0 Cycles ring-free 3D-to-pixel table ({name}, 31-color railbird.hex)",
                    "license": "LicenseRef-Railbird-ARR",
                    "ai_generated": False,
                    "kind": "image",
                    "native": {"w": w, "h": h},
                    "frames": 1,
                }
            elif name.startswith("title_lounge_") or name == "drills_backdrop.png":
                dest = MENUS_OUT / name
                dest.write_bytes(data)
                w, h = verify_png(dest)
                assets[f"packages/game/public/assets/menus/{name}"] = {
                    "source": f"Headless Blender 4.0 Cycles late-night lounge menu backdrop ({name}, 31-color railbird.hex)",
                    "license": "LicenseRef-Railbird-ARR",
                    "ai_generated": False,
                    "kind": "image",
                    "native": {"w": w, "h": h},
                    "frames": 1,
                }
            elif name == "title_marquee.png":
                dest = MENUS_OUT / name
                dest.write_bytes(data)
                w, h = verify_png(dest)
                assert (w, h) == (360 * 6, 64), f"Unexpected marquee size {(w, h)}"
                assets["packages/game/public/assets/menus/title_marquee.png"] = {
                    "source": "Headless Blender 4.0 shimmering 3D brass RAILBIRD marquee (6 frames, 31-color railbird.hex)",
                    "license": "LicenseRef-Railbird-ARR",
                    "ai_generated": False,
                    "kind": "image",
                    "native": {"w": 360, "h": 64},
                    "frames": 6,
                }
    print("[PACKED] NB 1: 8 ring-free tables + 6 title lounge frames + drills backdrop + 6-frame marquee")

    # 2. NB 2: Upgrade Artie's idle tag with clean SVD-XT fluid motion frames while preserving advise/nod/wince poses
    with zipfile.ZipFile(DL / "v4_nb2_fluid_cast.zip", "r") as zf:
        artie_tmp = DL / "_artie_loop.png"
        artie_tmp.write_bytes(zf.read("artie_idle_loop.png"))
        loop_im = Image.open(artie_tmp).convert("RGBA")
        artie_tmp.unlink()

    # Load existing Artie atlas to preserve his crisp advise/nod/wince frames + blink frames
    artie_png = PUBLIC / "artie.png"
    artie_json_path = PUBLIC / "artie.json"
    old_sheet = Image.open(artie_png).convert("RGBA")
    old_meta = json.loads(artie_json_path.read_text())

    def crop_old(idx: int) -> Image.Image:
        f = old_meta["frames"][str(idx)]["frame"]
        return old_sheet.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))

    # Fluid Artie idle: crisp frame 0 + SVD frames 2, 4, 5, 4, 2 + original half-blink & shut-blink
    svd_frames = [loop_im.crop((i * 96, 0, (i + 1) * 96, 96)) for i in (0, 2, 4, 5, 4, 2)]
    half_blink = crop_old(4)
    shut_blink = crop_old(5)
    new_frames: list[tuple[Image.Image, int]] = [
        (svd_frames[0], 550),
        (svd_frames[1], 190),
        (svd_frames[2], 190),
        (svd_frames[3], 240),
        (svd_frames[4], 190),
        (svd_frames[5], 190),
        (half_blink, 65),
        (shut_blink, 120),
    ]
    new_tags = [{"name": "idle", "from": 0, "to": len(new_frames) - 1, "direction": "forward"}]

    # Preserve advise, nod, wince tags verbatim
    for tag in old_meta["meta"]["frameTags"]:
        if tag["name"] == "idle":
            continue
        t_from = len(new_frames)
        for fi in range(tag["from"], tag["to"] + 1):
            dur = old_meta["frames"][str(fi)]["duration"]
            new_frames.append((crop_old(fi), dur))
        new_tags.append({"name": tag["name"], "from": t_from, "to": len(new_frames) - 1, "direction": "forward"})

    n = len(new_frames)
    cols = 6
    rows = math.ceil(n / cols)
    pad = 1
    w = cols * (96 + pad) + pad
    h = rows * (96 + pad) + pad
    sheet = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    frames_json = {}
    for i, (im, dur) in enumerate(new_frames):
        cx = pad + (i % cols) * (96 + pad)
        cy = pad + (i // cols) * (96 + pad)
        sheet.paste(im, (cx, cy))
        frames_json[str(i)] = {
            "frame": {"x": cx, "y": cy, "w": 96, "h": 96},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": 96, "h": 96},
            "sourceSize": {"w": 96, "h": 96},
            "duration": dur,
        }
    sheet.save(artie_png)
    verify_png(artie_png)
    artie_json_path.write_text(json.dumps({
        "frames": frames_json,
        "meta": {
            "app": "railbird-v4-packer",
            "version": "3.5",
            "image": "artie.png",
            "format": "RGBA8888",
            "size": {"w": w, "h": h},
            "scale": "1",
            "frameTags": new_tags,
        },
    }, indent=2) + "\n")
    assets["packages/game/public/assets/artie.png"]["frames"] = n
    assets["packages/game/public/assets/artie.png"]["source"] = (
        "Railbird v3.5 animated bust (artie): hybrid pixel portrait + Colab SVD-XT fluid idle motion "
        "and blink, 31-color railbird.hex locked"
    )
    print(f"[PACKED] NB 2: Upgraded Artie atlas to {n} frames (fluid SVD-XT idle + blink + advise/nod/wince)")

    # 3. NB 3: 16-frame 3D card flip + 6-frame 4x slam ring + 8-frame gold glint + 6 mode medallions
    nb3_specs = {
        "card_flip_16.png": (52, 72, 16, "Headless Blender 4.0 16-frame 3D perspective card-flip strip (31-color railbird.hex)"),
        "fx_slam_ring.png": (64, 64, 6, "Headless Blender 4.0 6-frame 4x bet golden shockwave ring (31-color railbird.hex)"),
        "fx_gold_glint.png": (52, 72, 8, "Crisp 8-frame diagonal gold shimmer sweep for winning cards (31-color railbird.hex)"),
        "mode_badges.png": (32, 32, 6, "Headless Blender 4.0 6-frame brass/enamel mode medallions (31-color railbird.hex)"),
    }
    with zipfile.ZipFile(DL / "v4_nb3_cards_chips_fx.zip", "r") as zf:
        for fname, (fw, fh, frames, src) in nb3_specs.items():
            dest = PROPS_OUT / fname
            dest.write_bytes(zf.read(fname))
            w, h = verify_png(dest)
            assert (w, h) == (fw * frames, fh), f"{fname}: got {(w, h)}, expected {(fw * frames, fh)}"
            assets[f"packages/game/public/assets/props/{fname}"] = {
                "source": src,
                "license": "LicenseRef-Railbird-ARR",
                "ai_generated": False,
                "kind": "image",
                "native": {"w": fw, "h": fh},
                "frames": frames,
            }
    print("[PACKED] NB 3: card_flip_16.png + fx_slam_ring.png + fx_gold_glint.png + mode_badges.png")

    manifest["assets"] = dict(sorted(assets.items()))
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"[UPDATED] {MANIFEST_PATH} ({len(manifest['assets'])} total entries)")


if __name__ == "__main__":
    main()
