#!/usr/bin/env python3
"""
Packs Railbird v2.5 Colab Tracks 1-3 downloads into the repository:
  - Track 1 (v3_01_blender.zip): 8 Blender 3D-to-pixel tables + 3D card-flip strip + 3D spinning chips atlas
  - Track 2 (v3_02_audio_v2.zip): hot-streak music layer + 14 Bark-Small voice barks + 10 multi-var AudioLDM foley clips
  - Track 3 (v3_03_solver_drills.zip): 215 curated EV trap drills + 4M-run Climb balance report
Updates art/manifest.json so `pnpm art:credits` and `pnpm art:check` pass cleanly.
"""
import json
import zipfile
from pathlib import Path
from PIL import Image

REPO = Path("/home/antigravity/NCSTATEPACK16/Railbird")
DOWNLOADS = REPO / "packages/tools/colab/downloads"
PUBLIC_ASSETS = REPO / "packages/game/public/assets"
TABLES_OUT = PUBLIC_ASSETS / "tables"
PROPS_OUT = PUBLIC_ASSETS / "props"
AUDIO_OUT = PUBLIC_ASSETS / "audio"
VOICES_OUT = AUDIO_OUT / "voices"
FOLEY_OUT = AUDIO_OUT / "foley"
DRILLS_OUT = REPO / "packages/game/src/drills"
DOCS_OUT = REPO / "docs"
MANIFEST_PATH = REPO / "art/manifest.json"
PALETTE_PATH = REPO / "art/palette/railbird.hex"


def load_palette() -> set[tuple[int, int, int]]:
    cols = set()
    for line in PALETTE_PATH.read_text().splitlines():
        h = line.split(";")[0].strip().lstrip("#")
        if len(h) == 6:
            cols.add((int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)))
    assert len(cols) == 31, f"Expected 31 palette colors, got {len(cols)}"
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


def build_chips_atlas() -> dict:
    colors = ["red", "navy", "magenta", "gold"]
    frames = {}
    tags = []
    idx = 0
    for row, col_name in enumerate(colors):
        tag_from = idx
        for col in range(6):
            frames[str(idx)] = {
                "frame": {"x": col * 24, "y": row * 24, "w": 24, "h": 24},
                "rotated": False,
                "trimmed": False,
                "spriteSourceSize": {"x": 0, "y": 0, "w": 24, "h": 24},
                "sourceSize": {"w": 24, "h": 24},
                "duration": 90,
            }
            idx += 1
        tags.append({"name": col_name, "from": tag_from, "to": idx - 1, "direction": "forward"})
    return {
        "frames": frames,
        "meta": {
            "app": "railbird-v3-packer",
            "version": "2.5",
            "image": "chips_3d.png",
            "format": "RGBA8888",
            "size": {"w": 144, "h": 96},
            "scale": "1",
            "frameTags": tags,
        },
    }


def main() -> None:
    for d in (TABLES_OUT, PROPS_OUT, VOICES_OUT, FOLEY_OUT, DRILLS_OUT, DOCS_OUT):
        d.mkdir(parents=True, exist_ok=True)

    manifest = json.loads(MANIFEST_PATH.read_text())
    assets: dict = manifest["assets"]

    # 1. Track 1: Headless Blender 3D-to-Pixel tables & props
    blender_zip = DOWNLOADS / "v3_01_blender.zip"
    with zipfile.ZipFile(blender_zip, "r") as zf:
        for member in sorted(zf.namelist()):
            if not member.endswith(".png"):
                continue
            fname = Path(member).name
            if member.startswith("tables/"):
                dest = TABLES_OUT / fname
                dest.write_bytes(zf.read(member))
                w, h = verify_png(dest)
                assets[f"packages/game/public/assets/tables/{fname}"] = {
                    "source": (
                        f"Headless Blender 4.0 Cycles 3D-to-pixel table backdrop ({fname}, "
                        "tuned warm lamp lighting, Bayer-dithered to 31-color railbird.hex)"
                    ),
                    "license": "LicenseRef-Railbird-ARR",
                    "ai_generated": False,
                    "kind": "image",
                    "native": {"w": w, "h": h},
                    "frames": 1,
                }
            elif fname == "card_flip_3d.png":
                dest = PROPS_OUT / fname
                dest.write_bytes(zf.read(member))
                w, h = verify_png(dest)
                assert (w, h) == (416, 72), f"Unexpected card_flip_3d size {(w, h)}"
                assets["packages/game/public/assets/props/card_flip_3d.png"] = {
                    "source": "Headless Blender 4.0 3D perspective card-flip strip (8 frames, 31-color railbird.hex)",
                    "license": "LicenseRef-Railbird-ARR",
                    "ai_generated": False,
                    "kind": "image",
                    "native": {"w": 52, "h": 72},
                    "frames": 8,
                }
            elif fname == "chips_3d.png":
                dest = PROPS_OUT / fname
                dest.write_bytes(zf.read(member))
                w, h = verify_png(dest)
                assert (w, h) == (144, 96), f"Unexpected chips_3d size {(w, h)}"
                atlas_path = PROPS_OUT / "chips_3d.json"
                atlas_path.write_text(json.dumps(build_chips_atlas(), indent=2) + "\n")
                assets["packages/game/public/assets/props/chips_3d.png"] = {
                    "source": "Headless Blender 4.0 3D spinning casino chips (4 colors x 6 frames, 31-color railbird.hex)",
                    "license": "LicenseRef-Railbird-ARR",
                    "ai_generated": False,
                    "kind": "image",
                    "native": {"w": 24, "h": 24},
                    "frames": 24,
                }
                assets["packages/game/public/assets/props/chips_3d.json"] = {
                    "source": "Atlas metadata for chips_3d.png generated by packages/tools/art/pack_v3_tracks.py",
                    "license": "LicenseRef-Railbird-ARR",
                    "ai_generated": False,
                    "kind": "data",
                }
    print("[PACKED] Track 1: 8 Blender tables + card_flip_3d.png + chips_3d.png/json")

    # 2. Track 2: Hot-streak music + Bark-Small voice barks + multi-variation AudioLDM foley
    audio_zip = DOWNLOADS / "v3_02_audio_v2.zip"
    audio_count = 0
    with zipfile.ZipFile(audio_zip, "r") as zf:
        for member in sorted(zf.namelist()):
            if not member.endswith(".ogg"):
                continue
            fname = Path(member).name
            if member.startswith("music/"):
                dest = AUDIO_OUT / fname
                rel = f"packages/game/public/assets/audio/{fname}"
                src = "Generated on Google Colab via MusicGen-medium (hot-streak synchronized bass/brush layer)"
            elif member.startswith("voices/"):
                dest = VOICES_OUT / fname
                rel = f"packages/game/public/assets/audio/voices/{fname}"
                src = "Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG)"
            elif member.startswith("foley/"):
                dest = FOLEY_OUT / fname
                rel = f"packages/game/public/assets/audio/foley/{fname}"
                src = "Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG)"
            else:
                continue
            dest.write_bytes(zf.read(member))
            assets[rel] = {
                "source": src,
                "license": "LicenseRef-Railbird-ARR",
                "ai_generated": True,
                "kind": "audio",
            }
            audio_count += 1
    print(f"[PACKED] Track 2: {audio_count} OGG audio files (hot music + 14 voices + 10 foley)")

    # 3. Track 3: Curated EV Trap Drills + Climb Balance Report
    drills_zip = DOWNLOADS / "v3_03_solver_drills.zip"
    with zipfile.ZipFile(drills_zip, "r") as zf:
        (DRILLS_OUT / "trapDrills.json").write_bytes(zf.read("trapDrills.json"))
        (DOCS_OUT / "climb_balance_report.json").write_bytes(zf.read("climb_balance_report.json"))
    print("[PACKED] Track 3: packages/game/src/drills/trapDrills.json + docs/climb_balance_report.json")

    manifest["assets"] = dict(sorted(assets.items()))
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"[UPDATED] {MANIFEST_PATH} ({len(manifest['assets'])} total entries)")


if __name__ == "__main__":
    main()
