# Credits

Every dependency and asset that ships in Railbird is listed here with its license
(PROJECT_BRIEF guardrail 6). `pnpm guardrails` fails if a shipped asset has no entry
in `art/manifest.json` or a dependency's license is not on the allowlist.

## Code dependencies

Production dependencies and their licenses:

```bash
pnpm licenses list --prod
```

Allowed: MIT, BSD-2-Clause, BSD-3-Clause, Apache-2.0, ISC, Zlib, 0BSD (and SIL OFL-1.1 for fonts only).

| Package | Used by | Kind | License | Source |
|---|---|---|---|---|
| `phe` 0.6.0 | `@railbird/core` evaluator | production | MIT | https://github.com/thlorenz/phe |
| `fast-check` 4.x | `@railbird/core` property tests | dev only | MIT | https://github.com/dubzzz/fast-check |
| `@vitest/coverage-v8` 5.x | `@railbird/core` coverage | dev only | MIT | https://github.com/vitest-dev/vitest |
| `phaser` 4.2.1 | `@railbird/game` renderer | production | MIT | https://github.com/phaserjs/phaser |
| `@playwright/test` 1.65.1 | `@railbird/game` WebKit screenshots (`pnpm test:e2e`) | dev only | Apache-2.0 | https://github.com/microsoft/playwright |
| `vitest` 5.x | `@railbird/game` unit tests | dev only | MIT | https://github.com/vitest-dev/vitest |
| `@types/node` 24.x | `@railbird/game` e2e and config typing | dev only | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |

## Build tools (dev only, never shipped)

The art pipeline (`packages/tools/art`, `pnpm art:*`) uses these dev dependencies:

| Package | Version | License | Used for |
|---|---|---|---|
| [pngjs](https://github.com/pngjs/pngjs) | 7.0.0 | MIT | PNG read and write |
| [jpeg-js](https://github.com/jpeg-js/jpeg-js) | 0.4.4 | BSD-3-Clause | Reading JPEG drafts |
| [maxrects-packer](https://github.com/soimy/maxrects-packer) | 3.0.0 | MIT | Atlas packing in `art:pack` |
| [vitest](https://github.com/vitest-dev/vitest) | 5.1.2 | MIT | Tests |
| [@types/pngjs](https://github.com/DefinitelyTyped/DefinitelyTyped) | 6.0.5 | MIT | Type definitions |

External programs these scripts can call if you have them installed. They are not npm dependencies and nothing from them is committed or shipped:
- **unfake CLI** ([jenissimo/unfake.js](https://github.com/jenissimo/unfake.js), MIT). `art:ingest --engine unfake|auto` uses it. Its binary links libimagequant, which is GPL-3.0-or-later, so treat it like Blender: run it locally, never bundle it.
- **Aseprite CLI** (Aseprite's own license). `art:pack` uses it for `.aseprite` masters.

## Assets

`art:credits` (session S3) regenerates this table from `art/manifest.json`.

| Item | Source | License | AI-generated | Prompt |
|---|---|---|---|---|
| `assets/artie.json` | Railbird v2 hybrid pixel-art bust (artie), 31-color railbird.hex locked and animated (breathing bob, 2-frame blink, pose bounce) by packages/tools/art/pack_v2_hybrid.py | LicenseRef-Railbird-ARR | yes | — |
| `assets/artie.png` | Railbird v4 prestige bust (artie): Gemini 4-pose master + face-locked SVD-XT fluid idle, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_card_slide_1.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_card_slide_2.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_card_slide_3.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_card_snap_1.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_card_snap_2.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_card_snap_3.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_chip_clack_1.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_chip_clack_2.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_chip_clack_3.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/foley/sfx_riffle_shuffle.ogg` | Generated on Google Colab via AudioLDM (multi-variation foley clip, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/music_atlantic_city.ogg` | Generated on Google Colab via MusicGen-medium (seamless crossfaded OGG loop) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/music_high_limit.ogg` | Generated on Google Colab via MusicGen (seamless crossfaded adaptive soundtrack stem, -14 LUFS) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/music_lounge.ogg` | Generated on Google Colab via MusicGen-medium (seamless crossfaded OGG loop) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/music_lounge_hot.ogg` | Generated on Google Colab via MusicGen-medium (hot-streak synchronized bass/brush layer) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/music_mid_heat.ogg` | Generated on Google Colab via MusicGen (seamless crossfaded adaptive soundtrack stem, -14 LUFS) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/music_monaco.ogg` | Generated on Google Colab via MusicGen-medium (seamless crossfaded OGG loop) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/music_tunica.ogg` | Generated on Google Colab via MusicGen-medium (seamless crossfaded OGG loop) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/music_vegas.ogg` | Generated on Google Colab via MusicGen-medium (seamless crossfaded OGG loop) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/sfx_big_hit.ogg` | Generated on Google Colab via AudioLDM (normalized OGG foley) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/sfx_card_slide.ogg` | Generated on Google Colab via AudioLDM (normalized OGG foley) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/sfx_card_snap.ogg` | Generated on Google Colab via AudioLDM (normalized OGG foley) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/sfx_chip_clack.ogg` | Generated on Google Colab via AudioLDM (normalized OGG foley) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/sfx_chip_stack.ogg` | Generated on Google Colab via AudioLDM (normalized OGG foley) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/sfx_chip_sweep.ogg` | Generated on Google Colab via AudioLDM (normalized OGG foley) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/sfx_room_tone.ogg` | Generated on Google Colab via AudioLDM (normalized OGG foley) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/sfx_win_chord.ogg` | Generated on Google Colab via AudioLDM (normalized OGG foley) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_artie_chuckle.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_artie_hmm.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_artie_nice.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_artie_tough.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_dolly_house.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_dolly_luck.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_dolly_nice.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_frank_win.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_lou_win.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_maya_hmm.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_nora_fold.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_tommy_tilt.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_tommy_win.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/audio/voices/voice_trixie_win.ogg` | Generated on Google Colab via Suno Bark-Small (character voice bark, normalized OGG) | LicenseRef-Railbird-ARR | yes | — |
| `assets/dealer_alt.json` | Gemini (Nano Banana Pro) character sheet; cropped, fitted and palette-locked by art:ingest (crop: rail); hand edit pending | LicenseRef-Railbird-ARR | yes | `art/raw/dealer_alt/prompt.txt` |
| `assets/dealer_alt.png` | Gemini (Nano Banana Pro) character sheet; cropped, fitted and palette-locked by art:ingest (crop: rail); hand edit pending | LicenseRef-Railbird-ARR | yes | `art/raw/dealer_alt/prompt.txt` |
| `assets/dolly.json` | Gemini (Nano Banana Pro) character sheet; cropped, fitted and palette-locked by art:ingest (crop: rail); master art/src/dolly.aseprite built by packages/tools/art/aseprite/dolly-master.lua (frame-4 mouth fix, scripted blink and breathing in-betweens) | LicenseRef-Railbird-ARR | yes | `art/raw/dolly/prompt.txt` |
| `assets/dolly.png` | Railbird v4 prestige bust (dolly): Gemini 4-pose master + face-locked SVD-XT fluid idle, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | `art/raw/dolly/prompt.txt` |
| `assets/frank.json` | Railbird v2 hybrid pixel-art bust (frank), 31-color railbird.hex locked and animated (breathing bob, 2-frame blink, pose bounce) by packages/tools/art/pack_v2_hybrid.py | LicenseRef-Railbird-ARR | yes | — |
| `assets/frank.png` | Railbird v4 prestige bust (frank): hybrid pixel portrait + face-locked SVD-XT fluid idle, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/lou.json` | Railbird v2 hybrid pixel-art bust (lou), 31-color railbird.hex locked and animated (breathing bob, 2-frame blink, pose bounce) by packages/tools/art/pack_v2_hybrid.py | LicenseRef-Railbird-ARR | yes | — |
| `assets/lou.png` | Railbird v4 prestige bust (lou): hybrid pixel portrait + face-locked SVD-XT fluid idle, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/maya.json` | Railbird v2 hybrid pixel-art bust (maya), 31-color railbird.hex locked and animated (breathing bob, 2-frame blink, pose bounce) by packages/tools/art/pack_v2_hybrid.py | LicenseRef-Railbird-ARR | yes | — |
| `assets/maya.png` | Railbird v4 prestige bust (maya): hybrid pixel portrait + face-locked SVD-XT fluid idle, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/menus/drills_backdrop.png` | Headless Blender 4.0 Cycles late-night lounge menu backdrop (drills_backdrop.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/menus/title_lounge_00.png` | Headless Blender 4.0 Cycles late-night lounge menu backdrop (title_lounge_00.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/menus/title_lounge_01.png` | Headless Blender 4.0 Cycles late-night lounge menu backdrop (title_lounge_01.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/menus/title_lounge_02.png` | Headless Blender 4.0 Cycles late-night lounge menu backdrop (title_lounge_02.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/menus/title_lounge_03.png` | Headless Blender 4.0 Cycles late-night lounge menu backdrop (title_lounge_03.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/menus/title_lounge_04.png` | Headless Blender 4.0 Cycles late-night lounge menu backdrop (title_lounge_04.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/menus/title_lounge_05.png` | Headless Blender 4.0 Cycles late-night lounge menu backdrop (title_lounge_05.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/menus/title_marquee.png` | Headless Blender 4.0 shimmering 3D brass RAILBIRD marquee (6 frames, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/nora.json` | Railbird v2 hybrid pixel-art bust (nora), 31-color railbird.hex locked and animated (breathing bob, 2-frame blink, pose bounce) by packages/tools/art/pack_v2_hybrid.py | LicenseRef-Railbird-ARR | yes | — |
| `assets/nora.png` | Railbird v4 prestige bust (nora): hybrid pixel portrait + face-locked SVD-XT fluid idle, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/banker_lamp.png` | Gemini pixel-art hanging emerald banker lamp, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/card_flip_16.png` | Headless Blender 4.0 16-frame 3D perspective card-flip strip (31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/props/card_flip_3d.png` | Headless Blender 4.0 3D perspective card-flip strip (8 frames, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/props/chips_3d.json` | Atlas metadata for chips_3d.png generated by packages/tools/art/pack_v3_tracks.py | LicenseRef-Railbird-ARR | no | — |
| `assets/props/chips_3d.png` | Headless Blender 4.0 3D spinning casino chips (4 colors x 6 frames, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/props/chips_pile.png` | Railbird v2 hybrid pixel-art prop (chips_pile), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/court_as_v4.png` | Gemini pixel-art ornate filigree Ace of Spades, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/court_j.png` | Railbird v2 hybrid pixel-art prop (court_j), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/court_j_v4.png` | Gemini pixel-art Royal Jack portrait, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/court_k.png` | Railbird v2 hybrid pixel-art prop (court_k), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/court_k_v4.png` | Gemini pixel-art Royal King portrait, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/court_q.png` | Railbird v2 hybrid pixel-art prop (court_q), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/court_q_v4.png` | Gemini pixel-art Royal Queen portrait, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/dealer_tray.png` | Gemini pixel-art mahogany dealer chip rack tray, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/fx_confetti.png` | Headless Blender 4.0 8-frame gold/magenta big-win confetti burst, 31-color railbird.hex | LicenseRef-Railbird-ARR | no | — |
| `assets/props/fx_gold_glint.png` | Crisp 8-frame diagonal gold shimmer sweep for winning cards (31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/props/fx_slam_ring.png` | Headless Blender 4.0 6-frame 4x bet golden shockwave ring (31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/props/hud_chips_icon.png` | Gemini pixel-art bankroll chip stack HUD icon, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/hud_streak_flame.png` | Gemini 6-frame animated pixel streak flame HUD icon, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/icon_hot_trips.png` | Railbird v2 hybrid pixel-art prop (icon_hot_trips), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/icon_insurance.png` | Railbird v2 hybrid pixel-art prop (icon_insurance), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/icon_peek.png` | Railbird v2 hybrid pixel-art prop (icon_peek), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/icon_stumbles.png` | Railbird v2 hybrid pixel-art prop (icon_stumbles), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/icon_whisper.png` | Railbird v2 hybrid pixel-art prop (icon_whisper), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/lamp.png` | Railbird v2 hybrid pixel-art banker lamp, 31-color railbird.hex locked (tight chroma key) | LicenseRef-Railbird-ARR | yes | — |
| `assets/props/mode_badges.png` | Headless Blender 4.0 6-frame brass/enamel mode medallions (31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/props/shoe.png` | Railbird v2 hybrid pixel-art prop (shoe), 31-color railbird.hex locked | LicenseRef-Railbird-ARR | yes | — |
| `assets/tables/table_atlantic_city.png` | Headless Blender 4.0 Cycles ring-free 3D-to-pixel table (table_atlantic_city.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/tables/table_lounge.png` | Headless Blender 4.0 Cycles ring-free 3D-to-pixel table (table_lounge.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/tables/table_monaco.png` | Headless Blender 4.0 Cycles ring-free 3D-to-pixel table (table_monaco.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/tables/table_portrait_atlantic_city.png` | Headless Blender 4.0 Cycles ring-free 3D-to-pixel table (table_portrait_atlantic_city.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/tables/table_portrait_lounge.png` | Headless Blender 4.0 Cycles ring-free 3D-to-pixel table (table_portrait_lounge.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/tables/table_portrait_monaco.png` | Headless Blender 4.0 Cycles ring-free 3D-to-pixel table (table_portrait_monaco.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/tables/table_portrait_vegas.png` | Headless Blender 4.0 Cycles ring-free 3D-to-pixel table (table_portrait_vegas.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/tables/table_vegas.png` | Headless Blender 4.0 Cycles ring-free 3D-to-pixel table (table_vegas.png, 31-color railbird.hex) | LicenseRef-Railbird-ARR | no | — |
| `assets/tommy.json` | Railbird v2 hybrid pixel-art bust (tommy), 31-color railbird.hex locked and animated (breathing bob, 2-frame blink, pose bounce) by packages/tools/art/pack_v2_hybrid.py | LicenseRef-Railbird-ARR | yes | — |
| `assets/tommy.png` | Railbird v4 prestige bust (tommy): hybrid pixel portrait + face-locked SVD-XT fluid idle, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `assets/trixie.json` | Railbird v2 hybrid pixel-art bust (trixie), 31-color railbird.hex locked and animated (breathing bob, 2-frame blink, pose bounce) by packages/tools/art/pack_v2_hybrid.py | LicenseRef-Railbird-ARR | yes | — |
| `assets/trixie.png` | Railbird v4 prestige bust (trixie): hybrid pixel portrait + face-locked SVD-XT fluid idle, 31-color railbird.hex | LicenseRef-Railbird-ARR | yes | — |
| `icons/apple-touch-icon.png` | Drawn in code by packages/game/scripts/placeholder-icon.mjs (placeholder until G16) | LicenseRef-Railbird-ARR | no | — |
| `icons/icon-192.png` | Drawn in code by packages/game/scripts/placeholder-icon.mjs (placeholder until G16) | LicenseRef-Railbird-ARR | no | — |
| `icons/icon-512.png` | Drawn in code by packages/game/scripts/placeholder-icon.mjs (placeholder until G16) | LicenseRef-Railbird-ARR | no | — |
