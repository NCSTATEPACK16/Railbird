# S3 Art Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four root pnpm scripts turn Gemini drafts into shippable pixel art. `art:ingest` cleans raw art, `art:check` gates what ships, `art:pack` builds atlases and `art:credits` regenerates the credits table.

**Architecture:** Pure functions over an in-memory RGBA image (`{ width, height, data: Uint8Array }`) live in `packages/tools/art/lib/`. Thin CLIs in `packages/tools/art/cli/` do file I/O and argument parsing. Node 24 runs the `.ts` files directly (native type stripping), so there's no build step. Tests use Vitest, run on procedurally generated images and a fixture palette, and never touch the real `art/` tree.

**Tech Stack:** TypeScript (erasable syntax only), Node 24, Vitest. The dependencies are:

| Package | License | Why |
|---|---|---|
| `pngjs` | MIT | PNG I/O |
| `jpeg-js` | BSD-3-Clause | JPEG drafts |
| `maxrects-packer` | MIT | Atlas packing |

All three have zero dependencies and are dev-only in `@railbird/tools`.

**Spec:** the S3 task brief (this session's prompt), `docs/PLAN.md` §3, §5 and §9 S3, `art/README.md` and `art/manifest.schema.json`.

## Decisions made while planning (John to review)

1. **unfake.js is now a Rust CLI, not a JS library.** jenissimo/unfake.js 1.4 is a Rust workspace (`unfake-cli`, `unfake-core`, `unfake-wasm`) plus a browser tool, and it isn't on npm. The npm package called `unfake` belongs to another author. `unfake-core` links `imagequant` 4.x, which is **GPL-3.0-or-later**, so the `unfake` binary is GPL even though unfake.js itself is MIT. To handle this:
   - `art:ingest` gets an engine switch, `--engine auto|unfake|builtin`.
   - `unfake` shells out to the `unfake` CLI (`unfake detect <in>` prints the scale; `unfake downscale <in> -s <scale> -m dominant -o <out>`). It's an external tool, like Blender, and nothing from it is vendored or shipped.
   - `builtin` is a clean-room TypeScript grid detector and dominant-colour downscaler written here from first principles, not from unfake's source.
   - `auto` uses `unfake` when it's on PATH and `builtin` otherwise, and prints which one it used.
   - We never use unfake's quantizer. Palette mapping is our own nearest-colour pass, so libimagequant is never needed.
2. **Atlas packer: neither named option fits, so we use `maxrects-packer` directly.**
   - `free-tex-packer-core` 0.4+ depends on `sharp`, whose prebuilt `@img/sharp-libvips-*` binaries are LGPL-3.0. It also depends on `tinify`, a client for a paid web API. Its 0.3.x line uses jimp 0.2, which is old and unmaintained.
   - "Pixel Tools Atlaspack" isn't an npm library. The npm `atlaspack` package is Atlassian's bundler.
   - `maxrects-packer` (MIT, no dependencies) is the packing engine inside free-tex-packer-core. Phaser's JSON-hash format is trivial to write, so this gives the same packing with three permissive packages instead of about 40.
3. **The asset name maps to its shipped path.** A raw folder `art/raw/<asset>/` and the manifest key `packages/game/public/assets/<asset>.png` are the same asset. This needs no schema change.
4. **One atlas holds exactly one asset at one native size.** `art:check` validates each frame against `native` and the frame count against `frames`:
   - The frames come from the sibling `<asset>.json`.
   - With no JSON, the PNG must be one frame at native size, or a horizontal strip of `frames` cells.
5. **Ingest splits sheets.** A G7-style sheet (cells on chroma gaps) is cut into frames:
   - it's split on fully transparent row and column bands;
   - neighbouring pieces are merged while the merged piece still fits `native`, so a cane drawn apart from the body stays in its cell;
   - each frame is centred horizontally and bottom-aligned (so the rail line stays put).

   Pixel-exact alignment is left to the Aseprite hand-fix step.
6. **Content larger than `native` at the detected scale is resampled to fit, with a warning.** It isn't treated as an error, because that's what the `ref_artie` smoke test exercises.
7. **The palette is required.** Every script that needs it exits 1 with a message naming `art/palette/railbird.hex` and the `--palette` override. The tests use `packages/tools/art/test/fixtures/test-palette.hex`, which is clearly marked as a fixture.
8. **Phaser 4 still has the Aseprite loader.**
   - Checked against phaserjs/phaser at tag v4.2.1 (the current `latest`): `src/loader/filetypes/AsepriteFile.js` exists, and `AnimationManager#createFromAseprite(key, tags?, target?)` exists. It reads `meta.frameTags` and looks frames up by `String(index)`.
   - So the `art:pack` Aseprite export must use `--filename-format "{frame}"` and `--list-tags`.
   - Tag names become **global** animation keys, so tags need character prefixes (`artie_idle`, not `idle`).

## Global Constraints

- Dependencies must be MIT, BSD, Apache-2.0, ISC, Zlib or 0BSD (fonts may also be OFL-1.1), and each one is recorded in `CREDITS.md`.
- `packages/tools` only. Don't touch `packages/core` (S1) or `art/blender` (S3b).
- `pnpm typecheck`, `pnpm test` and `pnpm guardrails` must pass. CI is Ubuntu with no Aseprite and no unfake, so tests must not need either.
- Native sizes come from the manifest `native` field. The default chroma is `#00FF00`, or `#00FFFF` when the manifest says so.
- `art/palette/railbird.hex` holds one colour per line (`rrggbb`, optional `#`) and no more than 32 colours.
- Output of the `ref_artie.png` smoke test goes to the scratchpad and is never committed.

## Review Focus

1. **JPEG noise around a chroma background.** Keying uses a distance tolerance (default 100 in RGB), so a fringe doesn't survive as green specks. Test: noisy chroma border → fully transparent border.
2. **The pixel grid is offset from (0,0).** Gemini crops rarely start on a cell boundary. Test: a ×4 image shifted by 2 px still round-trips exactly.
3. **Detection locks onto a sub-multiple of the true scale.** A grid of 4 also fits 2. The detector must return 4. Test: `detectScale` on a ×4 render returns 4, not 2.
4. **The palette file is malformed or too long.** A bad line or 33+ colours exits 1 with the line number. Test in Task 1.
5. **A shipped PNG has partial alpha.** Ingest binarizes alpha, so `art:check` rejects anything in between. Test in Task 5.

---

### Task 1: Package setup, image I/O, palette and manifest

**Files:**
- Modify: `packages/tools/package.json`, `packages/tools/tsconfig.json`, root `package.json`
- Create: `packages/tools/vitest.config.ts`, `packages/tools/art/lib/image.ts`, `palette.ts`, `manifest.ts`, `packages/tools/art/test/fixtures/test-palette.hex`, `packages/tools/art/test/{image,palette,manifest}.test.ts`

**Interfaces (produces):**
- `type Image = { width: number; height: number; data: Uint8Array }` (RGBA, row-major)
- `createImage(w, h, fill?: [r,g,b,a]): Image`, `getPx`, `setPx`
- `readImage(path): Image`, which reads PNG or JPEG by magic bytes, and `writePng(path, img): void`
- `type RGB = [number, number, number]`
- `parsePalette(text): RGB[]`, which throws `PaletteError` with the line number
- `loadPalette(path?: string): RGB[]`, which defaults to `art/palette/railbird.hex` and throws a missing-palette message
- `nearestIndex(palette, r, g, b): number`, using redmean distance
- `paletteKey(r, g, b): number`
- `REPO_ROOT`
- `type AssetEntry`, matching the schema
- `loadManifest(path?): Manifest`
- `assetPath(name) = 'packages/game/public/assets/' + name + '.png'`
- `entryForAsset(manifest, name): AssetEntry | undefined`

- [ ] Tests:
  - PNG write and read round-trip is byte-equal.
  - JPEG decode yields the right size.
  - `parsePalette` accepts `#1a1626` and `1a1626`, and skips blank lines and `;` comments.
  - It rejects `zzzzzz` (the message contains `line 2`) and 33 colours.
  - `loadPalette('/nope')` throws a message containing `art/palette/railbird.hex` and `--palette`.
  - `nearestIndex` picks the exact match.
  - `entryForAsset` finds `cards` under `packages/game/public/assets/cards.png`.
- [ ] Run them. They fail because the modules are missing.
- [ ] Implement. Add the devDeps (`pngjs`, `jpeg-js`, `maxrects-packer`, `vitest`, `@types/pngjs`). Set the tsconfig to include `art` and `src`, with `allowImportingTsExtensions` and `erasableSyntaxOnly`. The test script is `vitest run`.
- [ ] Run them. They pass. Commit.

### Task 2: Grid engine (builtin detect and downscale, unfake adapter)

**Files:** Create `packages/tools/art/lib/grid.ts`, `unfake.ts`, `packages/tools/art/test/grid.test.ts`, `unfake.test.ts`, `packages/tools/art/test/helpers.ts`

**Interfaces:**
- `upscale(img, s, opts?: { offsetX?, offsetY?, noise?, seed? }): Image` is a test helper. It simulates a Gemini render: nearest upscale, a border of `offset` px in the edge colour, and ±noise per channel.
- `detectScale(img): { scale: number; offsetX: number; offsetY: number; confidence: number }`
- `downscaleDominant(img, scale, offsetX, offsetY): Image`
- `type GridEngine = (img: Image, workDir: string) => { image: Image; scale: number; engine: 'builtin'|'unfake' }`
- `builtinEngine`
- `unfakeEngine(bin = 'unfake')`, which runs `detect` and then `downscale -m dominant`
- `findOnPath(bin): string | null`

**Detection algorithm (builtin):**
1. Build an edge profile along x. `E[x]` is the sum over rows of `max |Δchannel|` between `x-1` and `x`, with values under 24 dropped as noise. Build the same along y.
2. For each candidate period `s` in [2, 32] in steps of 0.05, score `R(s) = |Σ E[x]·e^{2πi·x/s}| / ΣE` (the Fourier magnitude), summing x and y.
3. Sub-multiples score as well as the true period, so take the **largest** `s` with `R(s) ≥ 0.9·max R`.
4. Refine it to ±0.01. The offset comes from the phase, `offset = (arg·s / 2π) mod s`.

**Downscale:**
- Cells are `[o + i·s, o + (i+1)·s)` and are fully inside the image.
- Sample the cell's inner 50%, with at least 1 px.
- Bin colours to 4 bits per channel. Output the mean of the most populous bin.

**Steps:**
- [ ] Tests:
  - A ×4 upscale of a random 13×11 palette image, with offset (2,3) and noise ±6, gives `detectScale` 4 ± 0.05 with offsets 2 and 3.
  - `downscaleDominant` returns the exact original.
  - ×3 also round-trips.
  - Fractional ×4.5 gets the right size.
  - `unfakeEngine`, driven by a fake `unfake` shell script in a temp dir, passes `detect <in>` and then `downscale <in> -s 4 -m dominant -o <out>`, and returns the image the fake wrote.
  - `findOnPath('definitely-not-here')` is null.
- [ ] Run them. They fail.
- [ ] Implement.
- [ ] Run them. They pass. Commit.

### Task 3: Ingest pipeline and `art:ingest`

**Files:** Create `packages/tools/art/lib/ingest.ts`, `packages/tools/art/cli/ingest.ts`, `packages/tools/art/lib/args.ts`, `packages/tools/art/test/placeholder.ts`, `packages/tools/art/test/ingest.test.ts`

**Interfaces:**
- `keyChroma(img, hex: '#00FF00'|'#00FFFF', tolerance = 100): Image`
- `quantize(img, palette): Image` (opaque pixels only)
- `binarizeAlpha(img, threshold = 128): Image`
- `splitFrames(img, native: {w,h}): Image[]`, which projection-splits, merges, and crops to the bounding box
- `fitToNative(img, native): { image: Image; resampled: boolean }`, which centres horizontally, bottom-aligns, and resamples dominant when the content is too big
- `ingestImage(img, opts: { native, chroma, palette, engine, workDir }): { frames: Image[]; scale: number; engine: string; warnings: string[] }`
- `ingestAll(opts: { rawDir, cleanDir, manifest, palette, engine, only?: string[] }): IngestReport[]`
  - It writes `clean/<asset>/<base>.png`, or `<base>_01.png …` for sheets.
  - It errors when there's no manifest entry or `native`.
- `placeholderCard(seed, palette): Image` makes a 52×72 card: an ink outline, a cream face and a coloured corner pip block.
- `parseArgs(argv, spec)` is a minimal `--key value` / `--flag` parser shared by every CLI.

**Pipeline order:** engine detect and downscale → key chroma → binarize alpha → quantize → split frames → fit to native.

**Steps:**
- [ ] Tests:
  - Round-trip: a placeholder card is upscaled ×4 with offset (2,1) and noise ±8, centred on a `#00FF00` canvas 40 px wider and taller. `ingestImage` gives exactly one frame equal to the original.
  - The same works with a `#00FFFF` background and `chroma: '#00FFFF'`.
  - A 2×1 sheet of two cards separated by chroma gaps gives 2 frames.
  - Oversize content gives a 52×72 frame and a warning.
  - `ingestAll` with no manifest entry throws a message naming the expected key.
  - The CLI with no palette exits 1 with the palette message.
- [ ] Run them. They fail.
- [ ] Implement, and wire `"art:ingest": "node packages/tools/art/cli/ingest.ts"`.
- [ ] Run them. They pass. Commit.

### Task 4: `art:pack`

**Files:** Create `packages/tools/art/lib/pack.ts`, `packages/tools/art/cli/pack.ts`, `packages/tools/art/test/pack.test.ts`

**Interfaces:**
- `packFrames(frames: { name: string; image: Image }[], opts?: { padding = 2, maxSize = 2048 }): { image: Image; json: PhaserAtlasJson }`
  - The JSON is Phaser JSON-hash with `frames[name] = { frame, rotated:false, trimmed:false, spriteSourceSize, sourceSize }` and `meta.app = 'railbird art:pack'`.
  - It throws if the frames need more than one bin.
- `asepriteArgs(src, outPng, outJson): string[]`
  - The arguments are `-b src --sheet outPng --data outJson --format json-hash --filename-format {frame} --list-tags --sheet-pack --shape-padding 1`.
- `packAll(opts: { artDir, outDir, aseprite: string | null }): PackReport[]`
  - Sources are `art/src/<a>.aseprite`, then `art/src/<a>/*.png`, then `art/clean/<a>/*.png` (with a warning that hand fixes are missing).
  - When Aseprite isn't available, it skips the asset with the message `Aseprite CLI not found on PATH — skipped <a>.aseprite (install Aseprite and add …/Aseprite.app/Contents/MacOS to PATH)`.

**Steps:**
- [ ] Tests:
  - Three 52×72 frames pack with no overlap, the pixels copy exactly and the JSON frame count is 3.
  - The frame names are sorted.
  - `asepriteArgs` returns the exact array.
  - `packAll` with `aseprite: null` and a `.aseprite` source reports `skipped` with the message.
  - `packAll` with a fake aseprite script records the args.
- [ ] Run them. They fail.
- [ ] Implement, and wire `art:pack`.
- [ ] Run them. They pass. Commit.

### Task 5: `art:check`

**Files:** Create `packages/tools/art/lib/check.ts`, `packages/tools/art/cli/check.ts`, `packages/tools/art/test/check.test.ts`

**Interfaces:**
- `type Problem = { where: string; detail: string }`
- `checkPng(relPath, img, atlasJson | null, entry | undefined, palette): Problem[]`, covering:
  - an off-palette colour, reported with the first coordinate and the count;
  - partial alpha;
  - no entry, or no `native`;
  - a frame `sourceSize` that isn't native;
  - a frame count that doesn't match `frames` (default 1);
  - with no JSON, a PNG size that isn't `native.w·frames × native.h`.
- `checkPublic(opts: { publicDir, manifest, palette }): Problem[]` walks every `*.png`.

**Steps:**
- [ ] Tests:
  - A packed 3-card atlas with `frames: 3` passes.
  - Each of these fails with the expected detail: an off-palette pixel, alpha 100, `frames: 2`, a 52×70 native, no `native`, and a 104×72 strip with `frames: 2` and no JSON (which passes).
  - The CLI with no palette exits 1.
- [ ] Run them. They fail.
- [ ] Implement, and wire `art:check`.
- [ ] Run them. They pass. Commit.

### Task 6: `art:credits`

**Files:** Create `packages/tools/art/lib/credits.ts`, `packages/tools/art/cli/credits.ts`, `packages/tools/art/test/credits.test.ts`; Modify `CREDITS.md`

**Interfaces:**
- `renderAssetsTable(manifest): string` has the header `| Item | Source | License | AI-generated | Prompt |`. Its rows:
  - are sorted by path, with `packages/game/public/` stripped;
  - put `credit` in the Source column as `source — credit`;
  - show AI-generated as `yes`/`no`;
  - show the prompt as `` `path` `` or `—`;
  - escape `|`.
- `replaceAssetsTable(creditsMd, table): string` replaces the table under `## Assets` and keeps the text before it. It throws if the section is missing.
- The CLI takes `--check`, which exits 1 if the file is stale.

**Steps:**
- [ ] Tests:
  - Two entries render the exact expected markdown.
  - The pipe is escaped.
  - Replacing is idempotent.
  - A missing section throws.
- [ ] Run them. They fail.
- [ ] Implement, and wire `art:credits`.
- [ ] Add a "Build tools (dev only)" table to `CREDITS.md` listing the three dependencies above plus `vitest`.
- [ ] Run them. They pass. Commit.

### Task 7: Guardrail fixes (`scripts/check-guardrails.mjs`)

- [ ] Tests in `scripts/check-guardrails.test.mjs`:
  - `license enum in manifest.schema.json equals ASSET_ALLOWED`, comparing sorted arrays.
  - `whitespace-only credit fails LicenseRef-Attribution`, with `credit: '   '` producing one violation.
- [ ] Run `node --test scripts/check-guardrails.test.mjs`. The credit test fails and the enum test passes (it's a regression lock).
- [ ] Change the check to `!e.credit?.trim()`.
- [ ] Run it. It passes. Commit.

### Task 8: Smoke tests and docs

- [ ] Run the procedural chain end to end in a scratch copy:
  - generate 4 placeholder cards ×4 on chroma into a temp `raw/cards/`;
  - add a temp manifest entry `cards` with native 52×72 and frames 4;
  - run `art:ingest` with `--palette` set to the fixture palette, then `art:pack`, then `art:check`, all against temp directories.

  Expected: all green, with 4 frames in the atlas. This is automated as `packages/tools/art/test/chain.test.ts` using temp directories.
- [ ] Real AI image: `node packages/tools/art/cli/ingest.ts --raw <scratch>/raw --clean <scratch>/clean --manifest <scratch>/manifest.json --palette <fixture>`, with `ref_artie.png` copied to `<scratch>/raw/artie/` and native 96×96.
  - Record the detected scale, any warnings, and a look at the output in the session report.
  - Nothing is committed.
- [ ] Update `art/README.md` with the commands, the engine switch, the Phaser 4 Aseprite note and the naming convention.
- [ ] Run `pnpm typecheck && pnpm test && pnpm guardrails`. All three pass. Commit.

## Findings during execution

- **The first detector failed on real AI art.** On `ref_artie.png` it found a 2 px period, which is a JPEG artefact: 4:2:0 chroma subsampling makes colour edges line up every 2 px. Its absolute peak was weak (R ≈ 0.11), so it fell back to 1×. Three fixes:
  - edges are measured on luma, so the chroma grid disappears;
  - a grid is accepted when its peak is ≥ 0.5, or when it's ≥ 0.06 and at least 3× the curve's median;
  - a period must fit at least 8 cells, because larger periods only measure noise.

  The repo's `ref_artie.png` is now a regression test and is detected at 4.05 px.
- **The smoke result for `ref_artie` (not committed)** has a 90×100 grid with 23 fixture colours. It's resampled to 96×96 because the concept crop isn't framed at bust size, and ingest warns about that.
