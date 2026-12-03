# Art-in-game spec: one palette, sprite busts

**Goal.** Put the locked art into the game. Two parts: every code-drawn texture uses the one game palette, and
Dolly, Frank and Trixie appear as sprite busts packed from their Gemini sheets. Sources: brief §0 (guardrails),
PLAN §3 (screen), `art/style/`, `art/palette/railbird.hex`, the G3 card reference `art/raw/card_face/card_face.jpg`.
Calls made here that the brief doesn't settle are marked *(Claude's call)*.

## Part 1: one palette

- **Source of truth.** `art/palette/railbird.hex` (31 colours). `packages/game/src/art/palette.ts` imports it raw,
  parses it into `GAME_PALETTE` and names the roles the code draws with (`PALETTE.ink`, `felt`, `accent`, …).
  `pal()` throws on an off-palette colour, so a role can't drift.
- **Ink.** The palette's `#191526` replaces the old letterbox ink everywhere (`scaling.ts`, `index.html`, the e2e
  letterbox check) *(Claude's call: one ink, not two near-identical ones)*.
- **Cards (G3).** Paper face with an inner line 3 px in that breaks around the indexes; a folded state with darker,
  cooler face and back textures (no alpha fade); a winning outline: warm outer ring, ink, a clear gap, then magenta.
- **Test.** Every drawn texture uses only palette colours with binary alpha, and no hex literal in `src/` is off
  the palette.

## Part 2: sprite busts

- **Rail crop** (`packages/tools/art/lib/bust.ts`, manifest `"crop": "rail"`). Gemini draws each cell behind a
  felt panel. The tool finds the panels along the bottom, cuts each cell at the top of its rail, and fits all cells
  with one scale (the idle cell fits 96×96) and one anchor (rail line, panel centre). Sampling is by vote over
  palette colours with the ink weighted up; connected blobs belong to the nearest panel; green fringes are cleared.
  `--align` is ignored for rail sheets (warned). The key uses the same chroma tolerance as the sampling.
- **Poses** (`packages/game/src/art/busts.ts`, pure).
  - Dealers: idle, deal, flip, push, clap. Dolly deals in `deal`, flips in `flip`, then claps if the player is up,
    pushes chips if the house is up, idles on a push.
  - Regulars: idle, action, win, loss. Idle until a bet of theirs shows (the moments `seatTag` reveals it), action
    while it rides, then win/loss at the settle; a fold shows as a loss.
- **Scenes.** Dolly on the Coach Table, Heat Check and the Pit; Frank and Trixie in the Pit. Nora and Artie keep
  drawn placeholders in palette colours. `dealer_alt` is packed but unused: there is no cosmetic hook yet.
- **Tests.** Tool: panel finding, anchoring, scale, cross-cell blobs, JPEG fringe, tolerance, `--align` warning.
  Game: atlas frames match the poses, the dealer pose rule, and a scripted Pit hand. e2e: snapshot poses at
  preflop and settle.

## Out of scope

New scenes, audio, title/settings/results/tutorial/PWA (another lane), hand edits of the sprites, a cosmetic
dealer picker.
