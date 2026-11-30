# Railbird — Refined Build Plan (v2)

> Supersedes "Railbird — Build Plan, Gemini Art Prompts & Tool Stack" (PDF, 2026-11-30).
> Read together with `PROJECT_BRIEF.md`. Where the two disagree, **this file wins** and S0 patches the brief (see §2).
> Drafted 2026-11-30. Lines marked *(Claude's call)* are proposals John hasn't confirmed yet. Change any of them.

---

## 0. What changed from v1, in one screen

| # | Change | Why |
|---|---|---|
| 1 | **Detailed art (John's pick, option B).** The base height is 360 px, characters are 96×96 busts, and cards are 52×72. | The concept character sheet is the project's strongest asset. At 64 px the expressions would be lost. |
| 2 | **The width is flexible.** The core safe area is 640×360, backgrounds are drawn 960 px wide, and the game is scaled up in whole steps (integer zoom). | iPhones in landscape are about 19.5:9, so a fixed 16:9 canvas leaves wide black bars. At 3× on an iPhone, **1 art pixel = 1 iOS point**. |
| 3 | **The character prompts are rewritten to match the concept art.** | v1's Artie, Frank and Trixie prompts described different outfits from the concept sheet. Gemini follows the text over the reference. |
| 4 | **The concept art is split into references we can attach to Gemini and references we never attach.** | The mode mock shows "ULTIMATE TEXAS HOLD'EM" on the felt and "HOYLE'S" in its titles. Attached, that text leaks into the output. |
| 5 | **An exact whole-game solver replaces the 10M-hand sim as the math gate.** | A 10M-hand sim has about ±0.3% noise and can't confirm 2.19%. The solver gives the exact house edge, and the preflop table falls out of the same run. |
| 6 | **New session S3b: Blender blockout of the table** (the Blender MCP is already connected). | It locks the camera and perspective for every table layer, and exports the betting-spot hit areas as JSON. |
| 7 | **Guardrails are enforced by script** (banned-name scan and license allowlist) in a pre-commit hook and in CI. | Guardrails 1 and 6 stop depending on memory. |
| 8 | **Claude Code workflow made explicit:** each session goes spec, then plan, then TDD; parallel sessions get worktrees; review runs before merge. | Sessions stay small, and parallel lanes can't collide. |

---

## 1. Decisions

| Decision | Status | Answer |
|---|---|---|
| Art density | ✅ John | **B — detailed**: 360-tall base, 96 px characters |
| Orientation | ✅ assumed | **Landscape** (the concept art and brief agree; the old portrait prompt is dropped) |
| Renderer | ✅ v1 rec. | **Phaser 4** (latest 4.2.x; there is no `Plane`/`Mesh`) |
| Solver language | *(Claude's call)* | **TypeScript + `worker_threads`** first; port the inner loop to Rust only if a full solve takes more than about 1 hour |
| Default dealer | *(Claude's call)* | **"Dolly"** from the concept mock: brown hair, burgundy vest, white shirt, **magenta bow tie** (the accent). A male dealer is a cosmetic unlock. |
| Felt text | *(Claude's call)* | Drawn **in code** with the pixel font: "RAILBIRD" arc, "DEALER QUALIFIES WITH PAIR OR BETTER", the Blind/Trips pay tables. This replaces the trademarked arc in the concept art. |
| Extra palette anchors | *(Claude's call)* | Carpet navy `#1b2340` and burgundy `#6e2030`, taken from the concept backgrounds |
| Asset license | open (S0) | v1 rec.: all rights reserved for art, audio and names; MIT for code |
| Name | open (before G14) | Keep "Railbird" if the App Store, itch.io and USPTO searches come back clear |
| IAP plumbing | open (S8) | RevenueCat or a small local StoreKit 2 plugin |
| iOS pricing | open (M6) | v1 rec.: free with a $4.99–$6.99 unlock |
| Android | out of scope until after P7 | — |

---

## 2. Amendments S0 applies to `PROJECT_BRIEF.md`

1. **§2 Tech stack.**
   - Renderer → "Phaser 4.2.x. `pixelArt: true`; set `roundPixels: true` explicitly (v4 defaults it to false)."
   - Base resolution → "**640×360 core, width extends to 960**, integer zoom. See PLAN §3."
2. **§7b Card feel.** Remove `Plane`.
   - CardView = a Container holding front and back Sprites, a shadow sprite and an FX layer.
   - Flip = a scaleX tween.
   - Tilt = a small rotation, a scaleY squash and a shadow offset. Write a small original perspective filter only if that isn't convincing.
   - Card art is authored at **52×72** and rendered to a 3× RenderTexture.
3. **§7b Hand fan.** "Arc radius 600 px (base res ×)" → "arc radius 800 px at 360-tall base". All §7b pixel values scale by **4/3**: lift −8 px, shadow +4 px, idle Y ±1 px stays.
4. **§5 / §9 M2.** The house-edge gate is now the **exact solver** (PLAN §6). The 10M-hand sim stays as a sanity check only.
5. **Guardrail 6.** Allow **SIL OFL-1.1 for fonts only**.
6. **§6 Heat Check.** The concept mock's "STREAK: 5 WINS" is wrong. The HUD shows a **correct-decision streak**.
7. **§3 Repo layout.**
   - Add `packages/tools/solver/`, `packages/tools/art/`, `art/blender/` and `scripts/check-guardrails.mjs`.
   - Remove `CardView (Plane-based)`.

---

## 3. Screen, scale and sizes

### Scaling rule
```
k      = largest integer with 640·k ≤ screenW and 360·k ≤ screenH   (device pixels)
gameW  = min(960, floor(screenW / k));  gameH = 360
canvas = gameW·k × 360·k, centered; letterbox any remainder in ink #1a1626
```
| Device (landscape px) | k | Game width | Note |
|---|---|---|---|
| iPhone 13/14 (2532×1170) | 3 | 844 | 1 art px = 1 pt |
| iPhone 15/16 (2556×1179) | 3 | 852 | |
| iPhone Pro Max (2868×1320) | 3 | 956 | |
| iPhone SE (1334×750) | 2 | 667 | Smallest supported |
| iPad (2360×1640) | 3 | 786 | Letterboxed top and bottom |
| 1080p browser window (~1920×950) | 2 | 960 | |

- **Gameplay, cards, buttons and HUD live inside the centered 640×360 core.** The core always sits inside the iPhone safe area: about 59 pt of notch inset per side, against at least 102 pt of spare width.
- **Backdrops, rail ends and crowd fill the extra width.** HUD corners anchor to the safe-area edges, not to the canvas edges.
- **Touch targets:** at k=3 on iPhone, 44 pt = 44 art px. Visible buttons can be smaller (for example 32 tall) if their hit area is at least 44×44.

### Native asset sizes (start here, adjust after G1)
| Asset | Native px | Frames | Notes |
|---|---|---|---|
| Card face / back | **52×72** | 1 | Rank glyphs and pips are drawn in code. The board is 5 cards: 5×52 + 4×4 gap = 276 px. |
| Court portrait (J/Q/K) | 36×44 | 1 | Sits inside a blank face |
| Suit pip | 9×9 (corner), 15×15 (center) | 1 | Hand-drawn in Aseprite |
| Chip, top | 20×20 | 1 + 4-frame spin | 6 denominations |
| Chip, side | 20×5 | 1 | Stacked in code |
| Comp token | 16×16 | 1 | Must not read as a chip |
| Character bust | **96×96** | 3 states minimum × 2–4 frames | Artie, Dolly, Frank, Nora, Trixie |
| Table felt / rail / lamp | **960×360** | 1 each | From the Blender blockout (S3b), painted over |
| Floor backdrop | 960×360 | 1–2 parallax | |
| UI panel nine-slice | 32×32 | 3 states | |
| Primary button | 96×32 visible, 44 tall hit area | 3 states | |
| Icons | 20×20 | 1 | |
| Heat bar | 160×12 + 12×12 flame × 4 frames | | |
| Shop / meta icon | 32×32 | 1 | |
| Title wordmark | 320×80 | 1 | Hand-redrawn letters |
| Share card | 400×210 → 3× = 1200×630 | 1 | Open Graph ratio |
| App icon | 128×128 → 8× = 1024 | 1 | No transparency |

---

## 4. The sequence (phases, lanes, gates)

Three lanes: **John + Gemini (art)**, **Claude Code (code)** and **the Mac (build and sign)**. Nothing before P6 needs the Mac, and every phase ends at a gate John can check.

| Phase | Gate | Art lane | Code lane |
|---|---|---|---|
| **P0 Setup** | The repo has the brief, PLAN, CLAUDE.md, licenses, CREDITS, concept refs, and green CI with the guardrail check | Sort the concept art (§5.1); start the name search | **S0** scaffold |
| **P1 Style lock** | John approves the style sheet, the palette (≤32 colors) and Artie's anchor bust | G0, then G1, then G7 (Artie first, since he's the anchor) | **S1** core engine ∥ **S3** art pipeline ∥ **S3b** Blender table |
| **P2 Engine proven** | Exact solve = 2.19% (±0.01%); golden tests pass | G2–G6 (cards, chips, table paint-over), G8 Dolly | **S2** solver + strategy |
| **P3 Card feel** | John signs off CardLab on his iPhone's Safari (Netlify preview) | Clean and animate Artie and Dolly | **S4** CardLab |
| **P4 Web game** | Public Netlify build: Coach Table + Daily Heat Check | G12 UI kit, G16 share frame | **S5** Coach Table, then **S6** Heat Check + launch |
| **P5 Full loop** | Regulars' Pit, Climb floor 1 and the Comp Shop are playable | G9 Regulars, G11 floors, G13 shop | **S7** |
| **P6 Mac** | The game runs on the iPhone from Xcode | G14 logo, G15 icon, store frames | **S8** |
| **P7 TestFlight** | Internal testers have a build; the name and IP check is done | — | Fixes from on-device testing |

**Critical path warning.** With detailed art, the art lane, not the code, sets the schedule. Each 96 px character takes roughly twice v1's cleanup and animation time. Two rules keep code unblocked:
1. Every scene ships first with **procedural placeholders**: code-drawn cards, and silhouette busts with a name tag.
2. The **web launch (P4) needs only Artie and Dolly**. The Regulars land in P5.

---

## 5. Art pipeline

### 5.1 Concept art: sort it before anything else
| File | Becomes | Attach to Gemini? |
|---|---|---|
| `Gemini_Generated_Image_8ay6…jpg` (character sheet) | `art/concept/characters_sheet.jpg` (keep), plus **cropped per-character refs** with the text labels removed: `art/concept/ref_artie.png`, `ref_frank.png`, `ref_trixie.png` | ✅ Only the cropped refs |
| `Gemini_Generated_Image_6rvt…jpg` (four-mode mock) | `art/concept/modes_mock_DO_NOT_ATTACH.jpg` | ❌ Never. It contains trademarked text and two ideas the brief rejected. Humans only, for layout mood. |
| `…8ay6(1).jpg` | Delete. It's a byte-identical duplicate. | — |
| `UTH Concept Prompts.rtf`, `old plan_do_not_use.md` | Don't commit them. They name prior-art brands, and the old plan is superseded. | — |

**Canonical character looks come from the character sheet.** Where the mode mock disagrees (for example, Artie has a beard there and Frank wears a plain blue shirt), the sheet wins.

### 5.2 Steps (unchanged from v1 except where noted)
1. **Generate** in Gemini with the style block (§7) on a flat chroma background.
   - Save the raw file to `art/raw/<asset>/`, with the exact prompt in `prompt.txt` beside it.
   - **Block sizes are standardized:** sheets use 4×4 blocks; full scenes use 3×3 blocks. unfake detects the scale either way, but consistent blocks make failures obvious.
2. **Clean** with unfake (jenissimo/unfake.js, MIT, actively maintained; or the `unfake` pip port):
   - detect the scale, snap to the grid and downscale to the native size;
   - quantize to `art/palette/railbird.hex`;
   - binarize alpha and key out the chroma color.
3. **Fix by hand** in Aseprite or Pixelorama, starting with eyes, hands, outlines and stray pixels. The master is saved as `art/src/<asset>.aseprite`.
4. **Animate** in Aseprite. Gemini supplies the key poses; John draws the in-betweens.
5. **Pack.** Aseprite CLI exports the sheet + JSON (`aseprite -b --sheet … --data …`). Phaser has a native Aseprite loader (`load.aseprite` / `anims.createFromAseprite`; S3 confirms it still exists in v4). Static atlases go through Pixel Tools Atlaspack or free-tex-packer-core.
6. **Check in the game at 1×, 2× and 3×.** If it reads poorly at 1×, it goes back to step 3, not back to Gemini.
7. **Credit.** `art:credits` regenerates `CREDITS.md` from `art/manifest.json`, including the AI-generated flag and the prompt file.

### 5.3 Folders
```
art/
  concept/   characters_sheet.jpg, ref_*.png, modes_mock_DO_NOT_ATTACH.jpg
  style/     G0 winner, G1 mock frame
  palette/   railbird.hex
  blender/   table.blend, renders/*.png, spots.json        (S3b)
  raw/<asset>/    untouched Gemini output + prompt.txt
  clean/<asset>/  unfake output before hand edits
  src/       .aseprite masters
  icon/      icon-1024.png
  manifest.json   asset → native size, frames, chroma, source, license, ai_generated
packages/game/public/assets/   packed atlases only (this is what ships)
```

---

## 6. Engine math: the exact solver (replaces the v1 M2 gate)

### Why
- **A Monte Carlo sim can't confirm 2.19%.** The game's standard deviation is about 5 Antes per hand, so 10M hands gives a 95% interval of about ±0.3%.
- **The coach's basic strategy isn't perfect play,** so its edge sits slightly above 2.19% anyway.
- **An exact solve answers both questions,** and the preflop table comes out as a by-product.

### Algorithm sketch (board-major enumeration) *(Claude's design; the builder owns the details)*
1. **Loop over all C(52,5) = 2,598,960 final boards.** For each board, rank every 2-card holding from the 47 remaining cards (1,081 holdings) with the evaluator: about 2.8B evaluations in total, roughly 3 minutes at ~16M/s.
2. **Sort the holdings by rank.** For each player holding, count the dealer holdings that **don't share a card with it**, split into: player wins vs a qualifying dealer, player wins vs a non-qualifying dealer, ties, and losses.
   - Use prefix counts over the sorted ranks, plus per-card correction lists (inclusion–exclusion on the two player cards).
   - The dealer-qualifies threshold is just a rank boundary.
   - This makes each board about O(n log n) instead of n².
3. **From those counts plus the player's Blind payout, compute the river values for this (board, holding):** EV(bet 1x), EV(fold), and the settled value of an earlier 2x or 4x Play bet.
4. **Accumulate into flop states.** Each river board belongs to C(5,3) = 10 flops. For each (flop, holding), accumulate:
   - Σ max(EV 1x, EV fold), for the check-then-river line;
   - Σ EV(2x settled), for the bet-2x line.

   That's 1,326 × 22,100 flop states, about 29M accumulator rows. It fits in memory as typed arrays.
5. **Solve the flop:** EV_flop = max(EV 2x, EV check→river). Accumulate the flop values into the 169 preflop classes together with EV(4x settled), then preflop EV = max(EV 4x, EV check).
6. **Outputs:**
   - `preflop.json`: EV(4x) vs EV(check) for all 169 classes. It ships with the game.
   - The **exact house edge under optimal play**. The test asserts it within ±0.01% of 2.19% of the Ante, with Trips excluded.
   - The **exact house edge under the coach's basic strategy**, by running the same pass with the strategy's decisions in place of max(). Report it, and assert the gap against optimal is small and documented.
   - The **close-call list**: every state where the basic strategy and the exact EV disagree, with the cost in Antes. This feeds the golden tests and Artie's "close call" lines.

**Runtime target:** under 1 hour on 8 cores in TypeScript. If it's slower, port only steps 1–4 to Rust (napi or a standalone binary); the TypeScript interfaces stay the same.

### Runtime EV (in the game)
- **River:** enumerate the 990 dealer holdings on the main thread.
- **Flop:** about 1.07M evaluations in a Web Worker through Comlink, roughly 70 ms. Cache by suit-canonical hand.
- **Preflop:** a lookup in `preflop.json`.
- **Output** keeps v1's shape: `{ action, evByAction, mistakeCost }`, with the cost in Antes.

### Evaluator
`phe` (thlorenz) is MIT-licensed and fast, but its last commit was in 2018. Keep it **behind our own interface** in `evaluator.ts`, so it can be swapped for a native or WASM evaluator if the solver needs one.

---

## 7. Gemini prompts (revised for 360-tall and the concept looks)

**How to run them** (unchanged from v1):
- Use Nano Banana Pro for G0 and the characters.
- Keep one chat per asset family.
- Use "Keep everything identical except…" to fix details rather than regenerating.
- Turn off Media Watermark first.
- **Never name an existing game, artist, studio or brand.** That includes "Hoyle", "Sierra" and "SNES" (the old prompts did this).

### Style block (paste first, every time)
```
RAILBIRD STYLE BLOCK — apply to everything below.
Use the attached images as the style reference. Match their palette, outline
weight, shading and mood.

Look: a cozy late-night card room in detailed pixel art, in the spirit of
mid-1990s hand-drawn computer game art: expressive faces, careful hand-placed
shading, warm nostalgic light. Warm lamp light pooling on green felt, dark
polished wood, patterned navy carpet in shadow. Cozy and inviting, never neon
or sleazy.

Pixel rules: true pixel art on a uniform grid. Every art pixel is a crisp
square block of the same size. No anti-aliasing, no gradients, no blur, no
painterly texture, no noise, no glow halos. Dithering only in small
deliberate patterns. Characters and props get a 1-pixel dark outline in
#1a1626 (it may lighten to a dark local color on lit edges).

Palette: about 32 colors built around felt green #1f6b45, rail wood #5a3825,
warm light #ffcf7a, accent magenta #d6337a, ink #1a1626, carpet navy #1b2340
and burgundy #6e2030, plus neutrals and a range of skin tones.

Lighting: one warm key light from above-left. Shadows are cool and dark, not
black.

Background: solid flat #00FF00 with nothing else on it (no floor, no cast
shadow, no vignette), unless the task says otherwise.

Never include: text, letters, numbers, labels, watermarks, signatures, logos,
real casino names or buildings, real people, or any character from an
existing game, film or comic.
```

### G0 — Style sheet (the master reference)
Attach `ref_artie.png`, `ref_frank.png` and `ref_trixie.png`.
```
TASK — G0 STYLE SHEET
One style-reference sheet for my pixel-art card game. 16:9 landscape, drawn on
a 480×270 art-pixel grid where each art pixel is a 4×4 block (1920×1080
image). Items in a tidy grid with clear background gaps:
1. Top row: the full palette as 32 square swatches, 6×6 art pixels each.
2. A playing-card front, 52×72 art pixels: blank (no rank, no suit, no corner
   marks), off-white, 1-pixel ink border, rounded corners.
3. A card back, same size, with a simple original geometric pattern in felt
   green and warm gold.
4. Three poker chips seen from above (20×20 each: red, black, magenta) and one
   stack of five chips seen from the side (20×5 per chip).
5. A 128×52 slice of the table: green felt with a soft pool of warm lamp
   light, meeting a dark wooden rail with a padded leather armrest and a
   bright highlight along its top edge.
6. A 96×96 head-and-shoulders portrait of Artie, matching the attached
   reference exactly: elderly man, white hair and bushy white eyebrows,
   olive-gray tweed flat cap, brown plaid flannel shirt under an olive
   sweater vest. Warm, kind, a little wry. Three-quarter view facing left.
7. A modern UI sample on the same grid: one rounded button (96×32) with a
   magenta fill and a 1-pixel light border, and one dark panel corner with a
   thin warm border.
Everything evenly lit from the top-left.
```
Follow-ups, one at a time:
- "Give me three more versions with the same layout. Vary only the outline weight and how saturated the felt is."
- "Keep this exact sheet. Merge near-duplicate colors until there are no more than 32." (v1's 24-color step is dropped, because detailed shading needs the room.)

Save the winner as `art/style/style_sheet.png` and its palette as `art/palette/railbird.hex`.

### G1 — Gameplay mock frame (layout reference, never shipped)
Attach `style_sheet.png` and `art/blender/renders/composite.png` from S3b, if it exists.
```
TASK — G1 GAMEPLAY MOCK FRAME
Using only the attached images as reference, draw a mock gameplay screenshot
for a landscape phone game: 840×360 art pixels, each a 3×3 block (2520×1080,
about 21:9). Full scene, so ignore the flat-background rule.
The camera looks down at a half-moon table at a gentle angle, matching the
attached table render if there is one. Green felt fills the lower two-thirds;
the wooden rail runs along the bottom. Near the player: a small circle on top,
two circles side by side below it, and a larger circle below those, all thin
gold lines, no labels. Two face-down dealer cards at top center, five blank
face-up community cards across the middle, two blank player cards near the
bottom. Small chip stacks on two circles.
A friendly female dealer in a burgundy vest, white shirt and magenta bow tie
stands behind the table at top center, about one-third of the screen tall.
Artie (from the style sheet) sits at the rail on the right, forearms on the
rail, about one-third of the screen tall. A column of three blank pill
buttons runs down the right edge; the top one is magenta. A slim empty heat
bar at top-left. Warm lamp glow over the table; the left and right edges fall
off into dark patterned navy carpet. Leave clean empty space wherever text
would go, and draw no text.
```
Judge it at 1× on the phone, cropped to 844×360. S5 uses it as the Coach Table layout reference.

### G2–G6 — Cards, chips and table
Run v1's prompts with these **size substitutions**:

| Item | v1 size | v2 size |
|---|---|---|
| Card (G2, G3) | 48×64 | **52×72** |
| Card blocks | 8×8 | **4×4** |
| Pips | 11×11 / 7×7 | **15×15 / 9×9** |
| Court portraits (G4) | 32×40 | **36×44** |
| Chips (G5) | 16×16 / 16×4 | **20×20 / 20×5** |
| Payout pile (G5) | 32×24 | **40×30** |
| Comp token (G5) | 12×12 | **16×16** |

**G6 table layers change approach.** Attach the S3b Blender render for each layer and ask Gemini to *paint over it in the style*, keeping every edge where it is:
```
TASK — G6A FELT (paint-over)
Repaint the attached render as pixel art in the style block. 960×360 art
pixels at 2×2 blocks (1920×720, or Gemini's nearest wide aspect, then crop).
Keep every shape, edge and circle exactly
where it is in the render; change only the surface: rich green felt with a
subtle woven dither, gold betting-spot lines, a curved recess for the dealer's
chip tray. No cards, chips, rail, people or text.
```
Do the same for G6B (rail: padded leather armrest, bright top highlight, small brass rivets), G6C (lamp glow: 4–5 stepped bands of #ffcf7a on black, blended additively) and G6D (shoe and chip tray, 64×52 and 128×20).
**Fallback if the paint-over drifts:** use the Blender render quantized through unfake directly, and hand-texture it in Aseprite.

### Character prompts (one chat per character; 4×4 blocks; 96×96 cells)
**Common framing:**
- Head and torso, forearms resting on a rail edge along the bottom of every cell.
- The head, shoulders and rail line sit in exactly the same position in every cell.
- Cells are separated by flat #00FF00 gaps.
- **Attach the character's cleaned `ref_*.png`.** After the first good sheet, attach the cleaned best cell instead; it's a stronger anchor than the concept art.

#### G7 — Artie, the coach (matches the concept sheet)
```
TASK — G7 ARTIE CHARACTER SHEET
Artie is the game's coach: a retired card-room regular who sits at the rail
and helps the player improve. Match the attached reference exactly: elderly,
white hair, bushy white eyebrows, clean-shaven, olive-gray tweed flat cap,
brown-and-tan plaid flannel shirt with rolled cuffs, olive knit sweater vest.
A plain wooden cane hooks over the rail beside him. Warm, patient, wry.
Sheet: 4 columns × 2 rows, each cell 96×96 art pixels.
Row 1: (1) idle: both hands resting on the crook of his cane at rail height,
eyes on the table, gentle smile. (2) idle: slow blink, shoulders one pixel
lower. (3) advising: leaning in with a knowing grin, one finger raised.
(4) advising: pointing down and to the right at the felt, grinning.
Row 2: (5) approving nod, eyes closed, small smile. (6) thumbs up.
(7) wincing: one hand pushing his cap up, rubbing his forehead, as if he just
watched a hand misplayed — sympathetic, never angry. (8) shrug, wry
half-smile.
```

#### G8 — Dealer "Dolly" (default) and alternate
```
TASK — G8 DEALER CHARACTER SHEET
An original card-room dealer named Dolly: shoulder-length brown hair, friendly
open face, crisp white shirt, burgundy vest, a magenta bow tie as the accent
color, a small blank brass name pin. Friendly but professional.
5 cells in a row, each 96×96, head and torso facing the camera, centered
behind the table; the table edge runs along the bottom of every cell at the
same height.
(1) idle, hands resting flat on the felt. (2) dealing: right hand extended
forward with a card between two fingers. (3) flipping a card toward the
player. (4) pushing chips forward with both hands. (5) reacting to a big win:
eyebrows up, a small clap.
```
Alternate dealer (cosmetic unlock, P5): same sheet in a new chat. A man in his 40s with neat short dark hair, the same uniform, and a magenta bow tie.

#### G9A — 4X Frank (matches the concept sheet)
```
TASK — G9A 4X FRANK
Frank always bets big. Match the attached reference exactly: man in his 50s,
dark swept-back hair, thick dark mustache, sunglasses pushed up on his head,
an open short-sleeved shirt in blue with orange and pink hibiscus flowers over
a white tee. Loud, generous, impossible to dislike.
4 cells in a row, 96×96 each, standard framing.
(1) idle: arms crossed, confident grin. (2) action: leaning in, shoving a tall
stack of chips forward with both hands, determined. (3) win: double fist
pump, big toothy grin. (4) loss: both hands thrown up, eyes squeezed shut,
laughing it off with a single sweat drop.
```

#### G9B — Nit Nora (no concept yet; v1 description stands)
Attach the cleaned Artie and Frank anchors **for style only**, then run v1's G9B text with 96×96 cells. She has a silver bob, pearl earrings, a cardigan and a teacup.

#### G9C — Trips Trixie (matches the concept sheet)
```
TASK — G9C TRIPS TRIXIE
Trixie loves the side bet. Match the attached reference exactly: woman in her
30s, big voluminous curly auburn hair, large gold hoop earrings, a
leopard-print jacket over a dark red top. Playful, warm, theatrical.
4 cells in a row, 96×96 each, standard framing.
(1) idle: chin resting on one hand, a sly playful smile. (2) action: tossing
chips toward the table with both hands, delighted. (3) big hit: both hands up,
laughing, eyes closed, a burst of sparkles made of solid pixels. (4) loss:
dramatic pout, chewing a thumbnail, shoulders slumped.
```

#### G10 — Expanding a pose into frames
Use v1's G10 text with 96×96 frames and 4×4 blocks. This is still a **guide only**; draw the in-betweens by hand.

### G11–G17 — Floors, UI, shop, logo, icon, share card, music
Run v1's prompts with these substitutions:

| Prompt | v1 size | v2 size |
|---|---|---|
| G11 floors | 480×270 | **960×360 at 2×2 blocks (1920×720)**; the table area is flat ink |
| G12 UI kit | primary button 64×20, nine-slice 24, icons 16, heat bar 120×10, flame 8×8 | **96×32, 32, 20, 160×12, 12×12** |
| G13A shop icons | 24×24 | **32×32** |
| G13B counter / lamps | 240×120 / 32×32 | **320×160 / 40×40** |
| G14 wordmark | 240×64 | **320×80** (hold until the name check clears) |
| G15 icon | 128×128 | unchanged |
| G16 share frame | 300×158 | **400×210 at 3×3 blocks (1200×630)** |
| G17 music | — | unchanged |

---

## 8. Claude Code workflow

**Per session.** Each S-session is one subsystem:
1. Start in plan mode.
2. Write a short spec in `docs/specs/`.
3. Write an implementation plan.
4. Build it test-first.
5. Run `/code-review` on the branch.
6. Merge.

Sessions never hold the whole game. They read `CLAUDE.md` + `PROJECT_BRIEF.md` + their section of this file.

**Parallel lanes.** S1, S3 and S3b don't share files, so after S0 they run at the same time, each in its **own git worktree / branch**. S2 waits for S1; S4 waits for S3 (it needs the pipeline for real card art).

**Tooling Claude Code uses:**

| Tool | Use |
|---|---|
| **Phaser agent skills** (`npx skills add phaserjs/phaser --agent claude-code`) | Keeps code on the v4 API, not v3 habits (S0) |
| **Playwright MCP + `@playwright/test` (WebKit)** | Claude clicks through CardLab and Coach Table and screenshots them; WebKit runs in CI (S4+) |
| **Blender MCP** (already connected) | The table blockout in S3b |
| **GitHub MCP / `gh`** | Issues per session, PRs, CI status |
| **Context7** | Current Phaser 4, Capacitor 8 and RevenueCat docs before writing against them |
| **Guardrail check** (`scripts/check-guardrails.mjs`) | The full check runs in pre-commit (simple-git-hooks) and CI. A Claude Code PostToolUse hook runs only the fast banned-name scan on the edited file. See below. |

**What `check-guardrails.mjs` checks:**
- **Banned names.** A case-insensitive scan of **shipped paths only** (`packages/game/src`, `packages/game/public`, `packages/core/src`, store text) for `ultimate texas`, `ultimate hold`, `\bUTH\b` and `hoyle`. `docs/` and the brief are excluded, since they describe the rule.
- **Licenses.** Production dependencies must be MIT, BSD, Apache-2.0, ISC, zlib or 0BSD; fonts may also be OFL-1.1. Uses `pnpm licenses list --prod --json`.
- **Credits.** Every file in `public/assets` has a row in `art/manifest.json`.

---

## 9. Session prompts

**S0 — Repo scaffold (P0)**
> Read `PROJECT_BRIEF.md` and `docs/PLAN.md` fully. Clone NCSTATEPACK16/Railbird and set up the skeleton only, no game logic:
> 1. pnpm workspace with `packages/core`, `packages/game`, `packages/tools`. TypeScript strict, Vite in game, Vitest in core, Node 22+.
> 2. Root `LICENSE` (MIT). `assets/LICENSE` as an all-rights-reserved placeholder with a TODO. `CREDITS.md` (item, source, license, AI-generated). `CONTRIBUTING.md` (original work only; no decompiled, ripped, GPL or AGPL code).
> 3. Apply PLAN §2 amendments to the brief.
> 4. `CLAUDE.md`: the guardrails in short form, the repo layout, the commands, "Phaser 4: no Mesh/Plane; set roundPixels explicitly", and the PLAN §3 scaling rule.
> 5. Install Phaser's agent skills.
> 6. `scripts/check-guardrails.mjs` per PLAN §8, wired into simple-git-hooks, CI and a Claude Code PostToolUse hook.
> 7. GitHub Actions: install, typecheck, test and the guardrail check on every push.
> 8. The `art/` tree from PLAN §5.3 with `.gitkeep` files, and an empty `art/manifest.json` schema.
> 9. Copy in the concept refs per PLAN §5.1. Commit only the files marked "keep"; never commit the RTF or the old plan.
>
> Summarize, and list what I need to decide.

**S1 — M1 core engine (P1).** Unchanged from v1:
- cards, seeded RNG, the evaluator behind our own interface, data-driven rules and `settle()`, and the typed hand state machine;
- Vitest for every `settle()` branch, plus fast-check properties;
- a test that fails if core imports Phaser, the DOM or Capacitor;
- core coverage above 90%.

**S2 — M2 solver and strategy (P2)**
> Read `PROJECT_BRIEF.md` §5 and `docs/PLAN.md` §6. Build:
> - `strategy.ts`: basic strategy with rule IDs and hint text. It never mentions real casinos or real money.
> - `ev/river.ts` and `ev/flop.ts`, the flop one worker-ready and cached by canonical hand.
> - `packages/tools/solver`: the board-major exact solver from §6, using `worker_threads`. It outputs `preflop.json`, the exact optimal house edge, the exact basic-strategy house edge and the close-call list.
>
> Gate: optimal edge within ±0.01% of 2.19% of the Ante. Keep a 1M-hand sim as a sanity check only. Golden tests: the strategy and the EV agree except on the generated close-call list. Report solver runtime; if it's over 1 hour, propose the Rust port of the inner loop.

**S3 — Art pipeline (P1).** v1's S3, with these changes:
- the native sizes come from PLAN §3 via `art/manifest.json`;
- unfake.js handles scale detection;
- the Aseprite CLI handles sheet export;
- confirm Phaser 4's Aseprite loader.

Test the chain on procedural cards first, then on `ref_artie.png`.

**S3b — Blender table blockout (P1, new)**
> Using the Blender MCP:
> 1. Model a half-moon table: felt surface, padded rail, Trips / Ante / Blind / Play spots in the PLAN §7 G1 layout, dealer chip tray, shoe.
> 2. Lock one camera matching a gentle top-down angle, framed so the 640×360 core holds the table and the frame extends to 960×360.
> 3. Render separate flat-shaded layers at **960×360**: felt, rail, spots (lines only), tray and shoe, plus a lamp-light pass. Also render a composite.
> 4. Export each betting spot's screen-space ellipse, plus card anchor points (dealer, board, player), to `art/blender/spots.json` for the game's hit areas and layout.
>
> Save `table.blend`. Keep it simple; this is a geometry guide, not final art.

**S4 — CardLab (P3).** v1's S4, plus:
- 52×72 procedural placeholder cards;
- the §2 scaling, with §7b numbers ×4/3;
- `spots.json` drives the layout;
- the Playwright WebKit screenshots;
- a Netlify preview for John's iPhone.

**S5 — Coach Table (P4).** v1's S5. The layout comes from G1 and `spots.json`; the felt text is drawn in code (§1); Artie's lines are keyed by rule ID, with a "close call" variant fed by the solver's list.

**S6 — Heat Check + launch (P4).** v1's S6. The HUD shows the **correct-decision streak**, not wins. The share card is 1200×630.

**S7 — Full loop (P5).** v1's S7, unchanged, including the test that no modifier touches the deck or the RNG.

**S8 — iOS on the Mac (P6–P7).** v1's S8, unchanged:
- Capacitor 8.5+ with Swift Package Manager;
- haptics and preferences;
- RevenueCat `@revenuecat/purchases-capacitor` 12.0.3+ (or StoreKit 2, if decided);
- a local Swift Game Center plugin;
- landscape only, safe areas respected;
- icons generated with `@capacitor/assets`.

Add: verify the §3 scaling on the real phone, including the safe-area anchoring.

---

## 10. Open-source tools (v1 list plus additions)

Everything in v1's tool table stands:
- phe, fast-check, unfake.js, Pixelorama, Comlink;
- Pixel Tools / free-tex-packer, Tweakpane / lil-gui, Playwright;
- Kenney Casino Audio, jsfxr, jfxr, m5x7, m6x11, vite-plugin-pwa, BeepBox;
- rembg, @capacitor/assets, fastlane.

**Additions:**

| Tool | License | For | Phase |
|---|---|---|---|
| Blender (+ connected MCP) | GPL, but nothing ships | The table blockout and perspective lock (S3b) | P1 |
| `pnpm licenses list --prod --json` | Built into pnpm | Enforces the guardrail 6 license allowlist in CI, with no extra dependency (it replaces license-checker) | P0 |
| simple-git-hooks | MIT | The pre-commit guardrail check | P0 |
| Aseprite CLI | (Aseprite license) | Headless sheet + JSON export in `art:pack` | P1 |
| Rust + napi-rs *(only if needed)* | MIT | A solver inner loop if the TypeScript solve takes more than 1 hour | P2 |
| *Optional, not open source:* Retro Diffusion, PixelLab | Paid | Native grid pixel art and animation frames, to cut cleanup on the 96 px characters. Try one sprite before paying for anything. | P1+ |

Licenses need confirming as each one goes into `CREDITS.md`.

---

## 11. Mac runbook

Unchanged from v1 (PDF pp. 26–28). In short:

**Before the Mac:**
1. Register the bundle ID `com.ncstatepack16.railbird` with the IAP and Game Center capabilities.
2. In App Store Connect, create the app record. Complete the paid-apps agreement, tax and banking. Create the non-consumable `full_game` IAP and a Heat Check leaderboard, and answer the age rating (Simulated Gambling: Frequent).
3. Set up the RevenueCat project, entitlement and offering.

**On the Mac:**
1. Install Xcode 26.x and the CLI tools, then Homebrew, `node` and `gh`. Run `corepack enable`.
2. `git clone` the repo, `pnpm install`, then run S8.
3. Build, then `npx cap sync ios`, then `npx cap open ios`.
4. In Xcode, set signing and capabilities and the landscape-only orientation.
5. Run on the iPhone, not the Simulator (8 GB of RAM).
6. Test the purchase: StoreKit config locally first, then a Sandbox account.
7. Archive, upload, then add TestFlight testers.

For every later update: build, `cap sync`, bump the build number, archive, upload.

---

## 12. Risks (v1 list plus)

- **Art lane is the critical path.** Detailed characters roughly double cleanup time. Placeholders keep code moving; P4 needs only Artie and Dolly.
- **Paint-over drift.** Gemini may not respect the Blender edges. The fallback is a quantized render plus hand texture.
- **Solver runtime.** If it's slow, port the inner loop to Rust. It's a one-time offline cost, and CI only verifies the committed output and runs small-board unit tests.
- **Safari performance at 3×** on a 960-wide canvas (2880×1080 device pixels). Profile in CardLab in P3. If the frame rate drops, cap the game width at 852 or render the FX layer at 1×.
- **Unchanged from v1:** character drift, App Review language, the 8 GB Mac, the rising SDK floor.
