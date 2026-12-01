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

## Scripts (`packages/tools/art`)

```bash
pnpm art:ingest [asset …]   # raw/<asset>/ → clean/<asset>/
pnpm art:pack [asset …]     # src/ or clean/ → packages/game/public/assets/
pnpm art:check              # gate: every shipped PNG is palette-only, binary alpha, native size, right frame count
pnpm art:credits [--check]  # regenerate the Assets table in CREDITS.md from manifest.json
```

`art:ingest` and `art:check` fail with a clear message until `palette/railbird.hex` exists. `art:pack` and `art:credits` don't need it. To try ingest or check before that, pass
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
exports with `--filename-format {frame} --list-tags`. Tag names become **global** animation keys, so prefix them
with the character: `artie_idle`, not `idle`.
