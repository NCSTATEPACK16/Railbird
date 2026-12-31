#!/usr/bin/env python3
"""
Packs Railbird v4 App-Ready Colab NB 1-3 assets into packages/game/public/assets/,
emits pure-TS illustrated court card pixel data (packages/game/src/cards/courtSprites.ts),
upgrades all 8 characters with face-locked fluid SVD-XT idle loops + new Gemini Dolly/Artie poses,
updates art/manifest.json, and verifies 31-color railbird.hex + binary alpha across every PNG.
"""
import io
import json
import math
import zipfile
from pathlib import Path
from PIL import Image

REPO = Path("/home/antigravity/NCSTATEPACK16/Railbird")
DL = REPO / "packages/tools/colab/downloads"
PUBLIC = REPO / "packages/game/public/assets"
PROPS_OUT = PUBLIC / "props"
AUDIO_OUT = PUBLIC / "audio"
MANIFEST_PATH = REPO / "art/manifest.json"
PALETTE_PATH = REPO / "art/palette/railbird.hex"
COURT_TS = REPO / "packages/game/src/cards/courtSprites.ts"


def load_palette() -> list[tuple[int, int, int]]:
    cols = []
    for line in PALETTE_PATH.read_text().splitlines():
        h = line.split(";")[0].strip().lstrip("#")
        if len(h) == 6:
            cols.append((int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)))
    assert len(cols) == 31
    return cols


PALETTE = load_palette()
ALLOWED = set(PALETTE)
PAL_TO_HEX = {rgb: f"#{rgb[0]:02x}{rgb[1]:02x}{rgb[2]:02x}" for rgb in PALETTE}


def verify_png(im: Image.Image, label: str) -> None:
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            assert a in (0, 255), f"{label}: partial alpha {a} at ({x},{y})"
            if a == 255:
                assert (r, g, b) in ALLOWED, f"{label}: off-palette {(r,g,b)} at ({x},{y})"


def bob_down(im: Image.Image, dy: int = 1) -> Image.Image:
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im.crop((0, 0, im.width, im.height - dy)), (0, dy))
    return out


def pack_atlas(who: str, frames_meta: list[tuple[Image.Image, int]], tags: list[dict]) -> int:
    n = len(frames_meta)
    cols = 6
    rows = math.ceil(n / cols)
    pad = 1
    w = cols * (96 + pad) + pad
    h = rows * (96 + pad) + pad
    sheet = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    frames_json = {}
    for i, (im, dur) in enumerate(frames_meta):
        verify_png(im, f"{who}:f{i}")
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
    png_out = PUBLIC / f"{who}.png"
    json_out = PUBLIC / f"{who}.json"
    sheet.save(png_out)
    json_out.write_text(json.dumps({
        "frames": frames_json,
        "meta": {
            "app": "railbird-v5-packer",
            "version": "4.0",
            "image": f"{who}.png",
            "format": "RGBA8888",
            "size": {"w": w, "h": h},
            "scale": "1",
            "frameTags": tags,
        },
    }, indent=2) + "\n")
    return n


def read_zip_img(zf: zipfile.ZipFile, name: str) -> Image.Image:
    return Image.open(io.BytesIO(zf.read(name))).convert("RGBA")


def main() -> None:
    PROPS_OUT.mkdir(parents=True, exist_ok=True)
    AUDIO_OUT.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(MANIFEST_PATH.read_text())
    assets: dict = manifest["assets"]

    # 1. NB 1: Full-Cast Face-Locked Fluid Animations (all 8 characters)
    with zipfile.ZipFile(DL / "v5_nb1_cast_studio.zip", "r") as zf:
        # 1a. Dolly (DEALER_POSES: idle, deal, flip, push, clap)
        d_strip = read_zip_img(zf, "dolly_fluid_idle.png")
        d_idle_frames = [d_strip.crop((i * 96, 0, (i + 1) * 96, 96)) for i in range(6)]
        d_deal = read_zip_img(zf, "dolly_deal.png")
        d_win = read_zip_img(zf, "dolly_win.png")
        d_loss = read_zip_img(zf, "dolly_loss.png")
        d_frames: list[tuple[Image.Image, int]] = [
            (d_idle_frames[0], 900),
            (d_idle_frames[1], 450),
            (d_idle_frames[2], 450),
            (d_idle_frames[3], 550),
            (d_idle_frames[4], 450),
            (d_idle_frames[5], 450),
            (bob_down(d_idle_frames[0], 1), 65),
            (d_idle_frames[0], 110),
        ]
        d_tags = [{"name": "idle", "from": 0, "to": 7, "direction": "forward"}]
        for tag_name, pose_im in [("deal", d_deal), ("flip", d_deal), ("push", d_loss)]:
            tf = len(d_frames)
            d_frames.append((pose_im, 250))
            d_tags.append({"name": tag_name, "from": tf, "to": tf, "direction": "forward"})
        tf = len(d_frames)
        d_frames.extend([(d_win, 220), (bob_down(d_win, 1), 220)])
        d_tags.append({"name": "clap", "from": tf, "to": tf + 1, "direction": "forward"})
        n_d = pack_atlas("dolly", d_frames, d_tags)
        assets["packages/game/public/assets/dolly.png"]["frames"] = n_d
        assets["packages/game/public/assets/dolly.png"]["source"] = (
            "Railbird v4 prestige bust (dolly): Gemini 4-pose master + face-locked SVD-XT fluid idle, 31-color railbird.hex"
        )
        print(f"[PACKED] dolly: {n_d} frames (fluid idle + deal/flip/push/clap)")

        # 1b. Artie (COACH_POSES: idle, advise, nod, wince)
        a_strip = read_zip_img(zf, "artie_fluid_idle.png")
        a_idle_frames = [a_strip.crop((i * 96, 0, (i + 1) * 96, 96)) for i in range(6)]
        a_advise = read_zip_img(zf, "artie_advise.png")
        a_nod = read_zip_img(zf, "artie_nod.png")
        a_wince = read_zip_img(zf, "artie_wince.png")
        a_frames: list[tuple[Image.Image, int]] = [
            (a_idle_frames[0], 520),
            (a_idle_frames[1], 180),
            (a_idle_frames[2], 180),
            (a_idle_frames[3], 220),
            (a_idle_frames[4], 180),
            (a_idle_frames[5], 180),
        ]
        a_tags = [{"name": "idle", "from": 0, "to": 5, "direction": "forward"}]
        for tag_name, pose_im in [("advise", a_advise), ("nod", a_nod), ("wince", a_wince)]:
            tf = len(a_frames)
            a_frames.extend([(pose_im, 220), (bob_down(pose_im, 1), 220)])
            a_tags.append({"name": tag_name, "from": tf, "to": len(a_frames) - 1, "direction": "forward"})
        n_a = pack_atlas("artie", a_frames, a_tags)
        assets["packages/game/public/assets/artie.png"]["frames"] = n_a
        assets["packages/game/public/assets/artie.png"]["source"] = (
            "Railbird v4 prestige bust (artie): Gemini 4-pose master + face-locked SVD-XT fluid idle, 31-color railbird.hex"
        )
        print(f"[PACKED] artie: {n_a} frames (fluid idle + advise/nod/wince)")

        # 1c. All 6 Regulars (frank, nora, trixie, lou, maya, tommy): upgrade idle to face-locked SVD-XT loop, keep action/win/loss
        for who in ["frank", "nora", "trixie", "lou", "maya", "tommy"]:
            old_sheet = Image.open(PUBLIC / f"{who}.png").convert("RGBA")
            old_meta = json.loads((PUBLIC / f"{who}.json").read_text())

            def crop_old(idx: int) -> Image.Image:
                f = old_meta["frames"][str(idx)]["frame"]
                return old_sheet.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))

            r_strip = read_zip_img(zf, f"{who}_fluid_idle.png")
            r_idle = [r_strip.crop((i * 96, 0, (i + 1) * 96, 96)) for i in range(6)]
            r_frames: list[tuple[Image.Image, int]] = [
                (r_idle[0], 540),
                (r_idle[1], 190),
                (r_idle[2], 190),
                (r_idle[3], 220),
                (r_idle[4], 190),
                (r_idle[5], 190),
            ]
            r_tags = [{"name": "idle", "from": 0, "to": 5, "direction": "forward"}]
            for tag in old_meta["meta"]["frameTags"]:
                if tag["name"] == "idle":
                    continue
                tf = len(r_frames)
                for fi in range(tag["from"], tag["to"] + 1):
                    r_frames.append((crop_old(fi), old_meta["frames"][str(fi)]["duration"]))
                r_tags.append({"name": tag["name"], "from": tf, "to": len(r_frames) - 1, "direction": "forward"})
            nr = pack_atlas(who, r_frames, r_tags)
            assets[f"packages/game/public/assets/{who}.png"]["frames"] = nr
            assets[f"packages/game/public/assets/{who}.png"]["source"] = (
                f"Railbird v4 prestige bust ({who}): hybrid pixel portrait + face-locked SVD-XT fluid idle, 31-color railbird.hex"
            )
            print(f"[PACKED] {who}: {nr} frames (fluid idle + action/win/loss)")

    # 2. NB 2: Illustrated Royal Court Cards + Dealer Chip Tray + Banker's Lamp + HUD Icons + Confetti FX
    nb2_specs = {
        "court_k_v4.png": (32, 38, 1, "Gemini pixel-art Royal King portrait, 31-color railbird.hex"),
        "court_q_v4.png": (32, 38, 1, "Gemini pixel-art Royal Queen portrait, 31-color railbird.hex"),
        "court_j_v4.png": (32, 38, 1, "Gemini pixel-art Royal Jack portrait, 31-color railbird.hex"),
        "court_as_v4.png": (32, 38, 1, "Gemini pixel-art ornate filigree Ace of Spades, 31-color railbird.hex"),
        "dealer_tray.png": (84, 48, 1, "Gemini pixel-art mahogany dealer chip rack tray, 31-color railbird.hex"),
        "banker_lamp.png": (68, 48, 1, "Gemini pixel-art hanging emerald banker lamp, 31-color railbird.hex"),
        "hud_chips_icon.png": (24, 24, 1, "Gemini pixel-art bankroll chip stack HUD icon, 31-color railbird.hex"),
        "hud_streak_flame.png": (24, 24, 6, "Gemini 6-frame animated pixel streak flame HUD icon, 31-color railbird.hex"),
        "fx_confetti.png": (128, 96, 8, "Headless Blender 4.0 8-frame gold/magenta big-win confetti burst, 31-color railbird.hex"),
    }
    court_imgs: dict[str, Image.Image] = {}
    with zipfile.ZipFile(DL / "v5_nb2_deck_ui_props.zip", "r") as zf:
        for fname, (fw, fh, frames, src) in nb2_specs.items():
            im = read_zip_img(zf, fname)
            verify_png(im, fname)
            assert im.size == (fw * frames, fh), f"{fname}: got {im.size}, expected {(fw * frames, fh)}"
            im.save(PROPS_OUT / fname)
            assets[f"packages/game/public/assets/props/{fname}"] = {
                "source": src,
                "license": "LicenseRef-Railbird-ARR",
                "ai_generated": not fname.startswith("fx_"),
                "kind": "image",
                "native": {"w": fw, "h": fh},
                "frames": frames,
            }
            if fname.startswith("court_"):
                court_imgs[fname] = im

    # Emit compact pure-TS illustrated court card pixel module (32x38 cropped to 24x34 center inlay for 52x72 cards!)
    pal_chars = "0123456789abcdefghijklmnopqrstu"
    assert len(pal_chars) == 31
    rgb_to_ch = {PALETTE[i]: pal_chars[i] for i in range(31)}

    def encode_court(im: Image.Image) -> list[str]:
        # Scale 32x38 -> 24x32 crisp nearest so it nests cleanly inside cardArt's (24x40) court frame!
        small = im.resize((24, 30), Image.Resampling.NEAREST)
        px = small.load()
        rows = []
        for y in range(small.height):
            row = []
            for x in range(small.width):
                r, g, b, a = px[x, y]
                row.append("." if a == 0 else rgb_to_ch[(r, g, b)])
            rows.append("".join(row))
        return rows

    pal_hex_list = [PAL_TO_HEX[c] for c in PALETTE]
    ts_lines = [
        "// Auto-generated by packages/tools/art/pack_v5_app_ready.py from Gemini royal court card masters.",
        "// Pure 31-color railbird.hex pixel inlays (24x30) composited into 52x72 cards by src/cards/cardArt.ts.",
        f"const PAL: readonly string[] = {json.dumps(pal_hex_list)};",
        f"const CHARS = {json.dumps(pal_chars)};",
        "",
        "export type CourtKey = 'J' | 'Q' | 'K' | 'AS';",
        "",
        "export const COURT_W = 24;",
        "export const COURT_H = 30;",
        "",
        "const GRIDS: Record<CourtKey, readonly string[]> = {",
        f"  J: {json.dumps(encode_court(court_imgs['court_j_v4.png']))},",
        f"  Q: {json.dumps(encode_court(court_imgs['court_q_v4.png']))},",
        f"  K: {json.dumps(encode_court(court_imgs['court_k_v4.png']))},",
        f"  AS: {json.dumps(encode_court(court_imgs['court_as_v4.png']))},",
        "};",
        "",
        "export function courtPixel(key: CourtKey, x: number, y: number): string | null {",
        "  const ch = GRIDS[key][y]?.[x];",
        "  if (!ch || ch === '.') return null;",
        "  const idx = CHARS.indexOf(ch);",
        "  return idx >= 0 ? PAL[idx]! : null;",
        "}",
        "",
    ]
    COURT_TS.write_text("\n".join(ts_lines))
    print(f"[PACKED] NB 2: 9 props/FX + pure-TS illustrated court inlays -> {COURT_TS.name}")

    # 3. NB 3: Adaptive MusicGen Soundtrack Stems
    with zipfile.ZipFile(DL / "v5_nb3_floors_fx_audio.zip", "r") as zf:
        for fname in sorted(zf.namelist()):
            if not fname.endswith(".ogg"):
                continue
            (AUDIO_OUT / fname).write_bytes(zf.read(fname))
            assets[f"packages/game/public/assets/audio/{fname}"] = {
                "source": "Generated on Google Colab via MusicGen (seamless crossfaded adaptive soundtrack stem, -14 LUFS)",
                "license": "LicenseRef-Railbird-ARR",
                "ai_generated": True,
                "kind": "audio",
            }
    print("[PACKED] NB 3: music_mid_heat.ogg + music_high_limit.ogg")

    manifest["assets"] = dict(sorted(assets.items()))
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"[UPDATED] {MANIFEST_PATH} ({len(manifest['assets'])} total entries)")


if __name__ == "__main__":
    main()
