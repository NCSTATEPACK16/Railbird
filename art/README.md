# Art

Every Gemini image is a draft. It only counts once it is on a true pixel grid, fixed by hand,
packed, and seen in the game at 1×. The full pipeline is in `docs/PLAN.md` §5; native sizes are in §3.

> **Never attach `concept/modes_mock_DO_NOT_ATTACH.jpg` to Gemini or any image model.**
> It contains trademarked text and two rejected ideas. It is a mood reference for humans only.

## Pipeline checklist
1. **Generate.** Style block + task. Save to `raw/<asset>/` with the exact prompt in `prompt.txt`.
2. **Clean.** unfake: detect scale, snap, downscale to native, quantize to `palette/railbird.hex`, key out chroma → `clean/<asset>/`.
3. **Fix by hand** in Aseprite or Pixelorama (eyes, hands, outlines) → `src/<asset>.aseprite`.
4. **Animate** the in-betweens by hand. Gemini gives key poses only.
5. **Pack** with the Aseprite CLI sheet + JSON, or atlas tools → `packages/game/public/assets/`.
6. **Check** in the game at 1×, 2× and 3×. If it reads poorly at 1×, go back to step 3, not Gemini.
7. **Credit.** Add the entry to `manifest.json`. `art:credits` updates `CREDITS.md`.

## Folders
| Folder | Holds |
|---|---|
| `concept/` | `characters_sheet.jpg`, cropped refs, the do-not-attach mock |
| `style/` | G0 style sheet winner, G1 mock frame |
| `palette/` | `railbird.hex` (one color per line, ≤ 32) |
| `blender/` | `table.blend`, `renders/`, `spots.json` (session S3b) |
| `raw/<asset>/` | untouched Gemini output + `prompt.txt` |
| `clean/<asset>/` | unfake output before hand edits |
| `src/` | `.aseprite` masters |
| `icon/` | `icon-1024.png` |

## Concept references (attach these to Gemini)
Cropped from `concept/characters_sheet.jpg` (2752×1536), one idle cell each, with no labels or arrows.
The crop boxes are in original pixels (x, y, w, h):

| File | Box |
|---|---|
| `ref_artie.png` | 924, 59, 369, 406 |
| `ref_frank.png` | 935, 522, 379, 445 |
| `ref_trixie.png` | 925, 1030, 385, 432 |
