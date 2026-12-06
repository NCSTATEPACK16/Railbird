# Art

Every Gemini image is a draft. It only counts once it is on a true pixel grid, fixed by hand,
packed, and seen in the game at 1×. The full pipeline is in `docs/PLAN.md` §5; native sizes are in §3.

> **Never attach `concept/modes_mock_DO_NOT_ATTACH.jpg` to Gemini or any image model.**
> It contains trademarked text and two rejected ideas. It is a mood reference for humans only.

## Pipeline checklist
1. **Generate.** Style block + task. Save to `raw/<asset>/` with the exact prompt in `prompt.txt`.
2. **Clean.** `pnpm art:ingest` detects the scale, snaps to the grid, downscales, keys out chroma, binarizes alpha, splits sheets, fits to native and quantizes to `palette/railbird.hex` → `clean/<asset>/`.
3. **Fix by hand** in Aseprite or Pixelorama (eyes, hands, outlines) → `src/<asset>.aseprite`.
4. **Animate** the in-betweens by hand. Gemini gives key poses only.
5. **Pack.** `pnpm art:pack` → `packages/game/public/assets/<asset>.png` + `.json`.
6. **Check.** `pnpm art:check`, then look in the game at 1×, 2× and 3×. If it reads poorly at 1×, go back to step 3, not Gemini.
7. **Credit.** Add the entries to `manifest.json`. `pnpm art:credits` updates `CREDITS.md`.

## Folders
| Folder | Holds |
|---|---|
| `concept/` | `characters_sheet.jpg`, cropped refs, the do-not-attach mock |
| `style/` | G0 style sheet winner, G1 mock frame |
| `palette/` | `railbird.hex` (one color per line, ≤ 32) |
| `blender/` | `table.blend`, `renders/`, `spots.json` (session S3b) |
| `raw/<asset>/` | untouched Gemini output + `prompt.txt` |
| `clean/<asset>/` | `art:ingest` output before hand edits |
| `src/` | `<asset>.aseprite` masters, or `<asset>/` folders of hand-fixed PNG frames |
| `icon/` | `icon-1024.png` |

## Concept references (attach these to Gemini)
Cropped from `concept/characters_sheet.jpg` (2752×1536), one idle cell each, with no labels or arrows.
The crop boxes are in original pixels (x, y, w, h):

| File | Box |
|---|---|
| `ref_artie.png` | 924, 59, 369, 406 |
| `ref_frank.png` | 935, 522, 379, 445 |
| `ref_trixie.png` | 925, 1030, 385, 432 |

## G0 intake (choosing the style)
G0 is the style sheet from `docs/PLAN.md` §7. Everything after it is drawn to match the winner, so pick it on the
phone, not on a monitor.

1. **Drop each probe in its own folder:** `raw/g0-<style>/` (for example `raw/g0-warm/`, `raw/g0-thin-outline/`), with
   the sheet image and the exact prompt in `prompt.txt`, follow-ups included. `art:ingest` skips `g0-*` folders because
   they have no manifest entry; they are probes, not shipped assets.
2. **Make judging copies.** For each probe, run
   ```bash
   pnpm art:palette art/raw/g0-warm/sheet.png --out art/raw/g0-warm/palette.hex \
     --preview art/raw/g0-warm/palette.png --judge art/raw/g0-warm/judge
   ```
   This snaps the sheet to its pixel grid and writes the probe's palette, a swatch preview, and in `judge/`:
   - `sheet-1x.png`: the art as the game would store it.
   - `sheet-frame.png`: that art centred in the game's widest view, 960×360 at 1× on ink (PLAN §3). Short warm ticks
     mark the edges of the 640-wide core, where gameplay and HUD live. Art bigger than the frame is centre-cropped,
     with a warning.
   - `sheet-frame-3x.png`: the same frame as an iPhone shows it (k = 3, so 1 art px = 1 pt).

   "no pixel grid detected" or an odd grid scale is a mark against that probe.
3. **Judge each probe:**
   - **In the 960×360 frame at 1× on the phone.** AirDrop `sheet-frame-3x.png` and view it at 100% in landscape. This is
     the size everything will really be. Does Artie's face read? Do the card, chips and felt hold up? Is the light warm,
     not muddy?
   - **Grid check (optional).** Crop about 960 px across the raw draft and look at it at 100%. Every art pixel should be a
     crisp block of the same size, with no blur, halos, gradients or in-between colours. A probe that fails here costs
     hand-fix time on every later asset.
4. **Lock the winner.** Copy it to `style/style_sheet.png`. Then make the game palette from it:
   ```bash
   pnpm art:palette art/style/style_sheet.png
   ```
   This writes `palette/railbird.hex` and `clean/palette-preview.png`. Open the preview and hand-edit the hex file if
   two swatches look the same or a ramp has a gap. The script won't overwrite it later without `--force`.
   Once the palette exists, `art:ingest` and `art:check` work.
5. **Then the rest, in this order:** G1 (mock frame: layout reference, never shipped) → G7 Artie (the anchor
   character; attach his cleaned best cell to later prompts) → G8 Dolly → G12 UI kit and G16 share frame. Each of
   these goes in `raw/<asset>/` with a manifest entry and through the pipeline checklist above.

## Scripts (`packages/tools/art`)

```bash
pnpm art:ingest [asset …]   # raw/<asset>/ → clean/<asset>/
pnpm art:pack [asset …]     # src/ or clean/ → packages/game/public/assets/
pnpm art:check              # gate: every shipped PNG is palette-only, binary alpha, native size, right frame count
pnpm art:credits [--check]  # regenerate the Assets table in CREDITS.md from manifest.json
pnpm art:palette <image>    # a ≤32-colour palette from a style sheet → palette/railbird.hex + clean/palette-preview.png
```

`art:ingest` and `art:check` fail with a clear message until `palette/railbird.hex` exists (make it with
`art:palette`). `art:pack` and `art:credits` don't need it. To try ingest or check before that, pass
`--palette packages/tools/art/test/fixtures/test-palette.hex`, which is a test fixture and not the game palette.

**One name per asset.** `raw/<asset>/`, `clean/<asset>/`, `src/<asset>…` and the manifest key
`packages/game/public/assets/<asset>.png` are all the same asset. Before you ingest, add that manifest entry with
`native` (w, h), `frames` and, if the art has greens, `"chroma": "#00FFFF"`. The packed `<asset>.json` also ships,
so it needs its own entry too (`"kind": "data"`).

### `art:ingest`
- **Input.** Every `.png`/`.jpg` in `raw/<asset>/` (`prompt.txt` is ignored). Each image is one pose, or a sheet of cells
  separated by flat chroma. A sheet comes out as `<file>_01.png`, `<file>_02.png`… in reading order.
- **Grid engines** (`--engine`):
  - `builtin` is the clean-room detector in this repo.
  - `unfake` is the [unfake CLI](https://github.com/jenissimo/unfake.js) (`crates/unfake-cli`). Its binary links
    GPL libimagequant, so run it locally and never vendor or ship it.
  - `auto` (the default) uses unfake if it's on PATH and builtin otherwise.
- **Options:**
  - `--align bottom` sits busts on the rail line; the default is `center`.
  - `--chroma-tolerance` (default 100, RGB distance) widens or narrows the key.
- **Character sheets on a felt panel** (`"crop": "rail"` in the manifest entry): Gemini draws each cell behind a
  wooden rail with felt below it. Ingest finds each panel and the top of its rail, drops the rail and felt (the game
  draws its own table), and samples the raw image straight to `native` with one scale and one anchor for the whole
  sheet: the bust's bottom row is the rail line and its centre is the panel's centre. The scale fits the first
  (idle) cell's whole figure; later poses are clipped, not shrunk. Each connected blob belongs to the panel nearest its
  middle, so a raised arm stays with its own figure. The outline ink wins ties so 1-px outlines survive. The grid
  engine isn't used. Code: `packages/tools/art/lib/bust.ts`.
- **Warnings worth reading:**
  - "no pixel grid detected" means it isn't on a grid.
  - "larger than native … resampled" means the grid is off, or the drawing is bigger than its cell.
  - A frame count that doesn't match the manifest means the sheet didn't split the way you expected.
- **Limits:**
  - Scales from 2 to 32 px per art pixel, with at least 8 cells across.
  - Frames from a sheet are aligned per cell, so pixel-exact alignment between frames is a hand-fix job.
  - In a sheet, the widest chroma gaps separate cells and narrower gaps inside a cell are bridged. Leave cells
    clearly wider gaps than any gap inside a drawing.
  - Re-ingesting a raw file replaces all of its earlier outputs. Clean files with no raw source get a warning
    and are left alone.

### `art:palette`
- **What it does.** Snaps the image to its pixel grid (like ingest), keys out the chroma, then picks at most `--max`
  colours (default 32) in CIELAB: variance-reducing splits, k-means, then merging of near-duplicates. The hex file is
  sorted neutrals first, then by hue, each group dark → light. The same image always gives the same file.
- **Options:**
  - `--out` (default `palette/railbird.hex`) and `--preview` (default `clean/palette-preview.png`).
  - `--chroma #00FFFF` for art drawn on cyan.
  - `--merge` (default 6, ΔE) merges colours closer than this, and nearby colours that are only noise between two
    stronger ones. Lower it (3–4) if a tight shading ramp collapses; raise it if JPEG noise leaves near-twins.
  - `--judge <dir>` also writes `<name>-1x.png`, `<name>-frame.png` (in the 960×360 game frame) and
    `<name>-frame-3x.png` (that frame at phone scale). See G0 intake.
  - `--force` replaces an existing palette. Without it the script refuses, because the locked palette is hand-edited.

### `art:pack`
- Sources, in priority order: `src/<asset>.aseprite`, then `src/<asset>/*.png`, then `clean/<asset>/*.png`. Packing from
  `clean/` warns that the art isn't hand-fixed yet.
- PNG frames go through [maxrects-packer](https://github.com/soimy/maxrects-packer) into one Phaser JSON-hash atlas.
  Frame names are the file names. There's no trimming, so every frame keeps its native size.
- `.aseprite` masters use the Aseprite CLI when `aseprite` is on PATH. Otherwise they're skipped with a message. On a Mac:
  `export PATH="/Applications/Aseprite.app/Contents/MacOS:$PATH"`.

### Phaser 4 and Aseprite
Phaser 4 still has the Aseprite loader. As of v4.2.1, `src/loader/filetypes/AsepriteFile.js` exists, and so does
`AnimationManager#createFromAseprite(key, tags?, target?)`:

```ts
this.load.aseprite('artie', 'assets/artie.png', 'assets/artie.json');
this.anims.createFromAseprite('artie');   // one animation per Aseprite tag
```

`createFromAseprite` looks frames up by index (`"0"`, `"1"`…) and reads `meta.frameTags`. That's why `art:pack`
exports with `--filename-format {frame} --list-tags`. Called with no `target`, tag names become **global** animation
keys. The busts avoid that: `packages/game/src/art/bustSprite.ts` passes the sprite as `target`, so each bust's
tags are its own animations and are named after the poses in `busts.ts` (`idle`, `deal`…), with no prefix.

### Animated busts (Dolly pilot)
A bust becomes animated when it has a master `src/<who>.aseprite` with one tag per pose and the game lists it in
`ANIMATED_BUSTS` (`packages/game/src/art/busts.ts`). A tag of several frames loops; under reduce motion the bust
rests on the tag's first frame. Frame durations come from the master.

Dolly's master is built by script from her cleaned key poses, so it can be rebuilt after a re-ingest:
```bash
export PATH="/Applications/Aseprite.app/Contents/MacOS:$PATH"
aseprite -b --script-param root="$PWD" --script packages/tools/art/aseprite/dolly-master.lua
pnpm art:pack dolly
```
The script checks every pixel against `palette/railbird.hex`, fixes the frame-4 mouth, and adds the in-betweens as
pixel edits of the key poses: a 1 px breathing bob (the bottom row stays on the rail line), a two-frame blink, and a
clap bounce. Hand edits made in the Aseprite app are lost if the script runs again, so once a master is hand-edited,
edit the master, not the script. To look at the frames at 4×:
`aseprite -b art/src/dolly.aseprite --scale 4 --save-as docs/screenshots/art-pilot/dolly-{tag}-{tagframe}.png`.
