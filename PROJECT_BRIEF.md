# PROJECT BRIEF — Railbird (working title)

> Amended 2026-11-30 per docs/PLAN.md §2. Where this brief and docs/PLAN.md disagree, PLAN.md wins.

> A pixel-art, dealer-vs-player hold'em game (Ultimate Texas Hold'em-style rules) that teaches optimal play and still feels like an arcade game.
> **Ship plan:** free web game first, then a **one-time-purchase iOS app**.
> This file is for a Claude Code session. Read all of it before writing code. Put it in the repo root next to `CLAUDE.md`.

---

## 0. Guardrails for every session (do not break these)

1. **Naming / IP.** Never use "Ultimate Texas Hold'em", "Ultimate Hold'em", "UTH" or "Hoyle" in the product name, UI, store text, code identifiers shown to players, or asset filenames shipped to players. Light & Wonder (Shuffle Master) holds those trademarks. Internally the rules are "dealer hold'em". In player-facing text, call the game by its own name.
2. **No real money, no cash-out, ever.** Chips and comp points are earned only. **Do not sell chips, comp points or power-ups for real money.** IAP is limited to the one-time unlock (plus optional cosmetics later).
3. **Coaching is about this game.** Strategy text must not mention real casinos or "winning real money". Apple has rejected apps for real-money gambling tips, and the rating would change from "Simulated Gambling" to "Gambling".
4. **The core math stays honest.** Power-ups may change **payouts or information**, never the **deck odds**, and only inside High-Limit Climb runs. Coach Table, Heat Check and Regulars' Pit always use the pure rules.
5. **The engine stays pure.** `packages/core` has zero imports from Phaser, the DOM or Capacitor.
6. **Clean-room originals only.** This project is open source and all game code, shaders and art are original. Reference projects (§7b) may be **watched or read for technique only**. Never copy, port line-by-line or paraphrase their code. Never use anything extracted or decompiled from Balatro or any other commercial game, including "Balatro source" shaders found on shader sites. Never pull in GPL/AGPL code. Allowed dependencies: permissive licenses only (MIT, BSD, Apache-2.0, ISC, zlib) plus CC0 assets, plus SIL OFL-1.1 for fonts only. Record every dependency and asset in `CREDITS.md` with its license.

---

## 1. Naming decision (open, confirm before store listing)

| Candidate | Verdict |
|---|---|
| `Pocket4X_UTH` | ❌ "UTH" is a trademark abbreviation; the underscore doesn't work as a store name |
| `Pocket 4X` | ⚠️ Works, but "4X" is a large App Store strategy genre (Civ-likes), so search will bury it among strategy games |
| **`Railbird`** | ✅ Recommended working title: the coach Artie is a railbird, it's short and ownable, and the subtitle carries the keywords |
| `Felt & Flame`, `Max Play`, `Four-Bet Felt` | Backups |

Suggested store listing: **"Railbird: Hold'em Coach"**, subtitle *"Beat the dealer. Learn the 4x."*
**TODO (human):** check the App Store, itch.io and the USPTO (TESS) for conflicts, and register the domain or handle before committing.

---

## 2. Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Language/build | TypeScript + Vite, pnpm workspaces | Same toolchain as CasinoTycoon |
| Renderer | **Phaser 4.2.x** | `pixelArt: true`; set `roundPixels: true` explicitly (v4 defaults it to false); integer zoom |
| Base resolution | **640×360 core, width extends to 960**, integer zoom | See docs/PLAN.md §3; letterbox the remainder; safe-area aware on iPhone |
| Hand evaluator | `phe` (thlorenz, MIT) or a 2+2 / Cactus Kev lookup port | Must do >1M 7-card evals/sec in a worker |
| RNG | mulberry32 (or `seedrandom`) + Fisher–Yates | Seeded, deterministic, replayable |
| Audio | Howler.js | Sprite-sheet SFX, per-play pitch jitter |
| SFX sources | Kenney Casino Audio + card packs (CC0), jsfxr/ChipTone | Keep a `CREDITS.md` |
| Art | Aseprite → sprite sheets + JSON | Characters use 3 states minimum: idle / action / reaction |
| Web host | Netlify | Free web build |
| iOS wrapper | Capacitor | `@capacitor/haptics`, `@capacitor/preferences` |
| IAP | `@revenuecat/purchases-capacitor` | Non-consumable "Full Game" unlock only |
| Leaderboards | Game Center (Capacitor community plugin) on iOS; local and daily-seed share cards on web | |
| Tests | Vitest | Engine has >90% coverage; strategy tables are golden-tested |

---

## 3. Repo layout

```
railbird/
  packages/
    core/            # pure TS: cards, deck, rng, evaluator, rules, payouts, state machine, strategy, ev
      src/
        cards.ts
        rng.ts             # mulberry32 + shuffle(seed)
        evaluator.ts       # wrapper over phe / lookup tables
        rules.ts           # payout tables, qualify, settle()
        handMachine.ts     # BET -> PREFLOP -> FLOP -> RIVER -> SHOWDOWN -> SETTLE
        strategy.ts        # rule-based coach (basic strategy)
        ev/                # exact EV: river (enumerate), flop (worker), preflop (precomputed table)
        modifiers.ts       # Climb-only power-up hooks (payout/info only)
      test/
    game/            # Phaser app (scenes, UI, audio, juice)
      src/scenes/ Boot, Title, CoachTable, HeatCheck, RegularsPit, Climb, CompShop, Results, CardLab
      src/cards/       # CardView (Container + Sprites), CardSpring, HandLayout, cardFeel.config.ts
      src/fx/shaders/  # foil.frag, dissolve.frag, crt.frag, felt-glow (all original)
      src/ui/ src/audio/ src/workers/ev.worker.ts
      public/assets/
    tools/           # scripts
      solver/        # exact whole-game solver → preflop.json, house edge (PLAN §6)
      art/           # art:ingest, art:check, art:pack, art:credits (PLAN §5)
  art/               # concept refs, style, palette, raw/clean/src art, manifest.json (PLAN §5.3)
  scripts/check-guardrails.mjs  # guardrails 1 and 6, run in pre-commit, CI and a Claude Code hook
  ios/               # Capacitor (generated)
  PROJECT_BRIEF.md
  CLAUDE.md
```

---

## 4. Rules spec (implement exactly; make tables data-driven)

**Bets:** Ante = Blind (required), optional Trips side bet.
**Flow:**
1. Player and dealer each get 2 cards.
2. **Preflop:** check, or Play = **3x or 4x** Ante.
3. Flop dealt. If no Play bet yet: check, or Play = **2x** Ante.
4. Turn and river dealt together. If no Play bet yet: Play = **1x** Ante, or **fold** (lose Ante and Blind; Trips still resolves).
5. Showdown with the best 5 of 7 cards.

**Settlement:**
- Dealer **qualifies with a pair or better**.
- Dealer doesn't qualify → **Ante pushes**; Play and Blind are resolved normally.
- Player wins → Play pays 1:1; Ante pays 1:1 if dealer qualified; Blind pays per the table below (push if the winning hand is below a straight).
- Dealer wins → Ante, Blind and Play lose.
- Tie → Ante, Blind and Play push.
- Trips pays on the player's final hand regardless of the dealer's hand.

**Blind pay table:** Royal 500:1 · Straight Flush 50:1 · Quads 10:1 · Full House 3:1 · Flush 3:2 · Straight 1:1 · anything else push.
**Trips pay table (default):** Royal 50:1 · SF 40:1 · Quads 30:1 · Full House 9:1 · Flush 7:1 · Straight 4:1 · Trips 3:1.

**Target house edge with perfect play is about 2.19% of the Ante.** The gate is the exact whole-game solver (docs/PLAN.md §6): its optimal-play edge must be within ±0.01% of 2.19% (Trips excluded). A Monte Carlo sim of the coach strategy stays as a sanity check only, since 10M hands carry about ±0.3% noise.

---

## 5. Strategy engine (coach)

### 5a. Basic strategy (rule-based, human-readable; used for hint text)
- **Preflop 4x:** any pair 3-3+, any Ace, K2s+, K5o+, Q6s+, Q8o+, J8s+, JTo. Otherwise check. **Never 3x** (3x is always worse than 4x).
- **Flop 2x:** two pair or better; hidden pair (a pair that uses a hole card), except pocket 2s; four to a flush with a hidden 10 or higher of that suit. Otherwise check. **Exception (from the exact solver):** pocket 2s, 3s or 4s on a paired flop where every flop card is higher than the pair: check, even though it's two pair (`FL_UNDERPAIR`).
- **River 1x:** hidden pair or better, **or** fewer than **21 dealer outs** (dealer hole-card holdings that beat you). Otherwise fold.

Every rule has an ID (`PF_PAIR`, `FL_HIDDEN_PAIR`, `RV_21_OUTS`, …) so mastery can be tracked per rule.

### 5b. Exact EV (drives the "X-Ray Felt" overlay)
- **River:** enumerate all C(45,2) = **990** dealer holdings and return EV(bet 1x) vs EV(fold). Instant on the main thread.
- **Flop:** enumerate turn/river × dealer holdings (≈ **1.07M** evals) **in a Web Worker** and return EV(2x) vs EV(check → optimal river). Cache by canonical hand.
- **Preflop:** **precompute** EV(4x) vs EV(check) for all **169** starting-hand classes with `tools/gen-preflop.ts` and ship it as JSON.
- Output: `{ action, evByAction, mistakeCost }`, where the mistake cost is in Antes, e.g. "that check cost 0.34 Antes".
- Golden test: the EV engine and basic strategy must agree except on documented close calls.

---

## 6. Game modes

| Mode | Web (free) | iOS (paid) | Core loop |
|---|---|---|---|
| **Coach Table** | ✅ full | ✅ | Artie gives a hint before each decision (toggleable). X-Ray Felt tints betting spots by EV. A post-hand "mistake receipt" shows the cost in Antes. Drills: Preflop Flashcards, River Outs Speed Round. |
| **Heat Check** (arcade) | ✅ daily seed only | ✅ + unlimited seeds | 20-hand shoe. **Heat builds on correct decisions, not on wins.** The HUD shows the correct-decision streak, never a win streak. The multiplier goes 1x → 2x → 3x → 5x; a mistake drops a tier. Score = chips × heat. Shareable daily-seed result card. |
| **Regulars' Pit** | 1 table preview | ✅ | 3 AI seats with fixed, readable strategies: **4X Frank** (always 4x a wide range), **Nit Nora** (only premium hands), **Trips Trixie** (max Trips, loose). Their bankrolls drift visibly, so the player sees the math play out over time. |
| **High-Limit Climb** (roguelite) | ❌ (teaser screen) | ✅ | Floors: Tunica → Atlantic City → Vegas → Monaco. Each floor has N hands and a chip quota. Between floors you visit the Comp Shop and spend earned comp points. Fail the quota and the run ends; meta-unlocks persist. |

**Comp Shop examples (Climb only; payout/info changes only):**
- *Dealer Stumbles:* the dealer qualifies only with a pair of 4s or better, for this floor.
- *4x Insurance:* the first lost 4x Play bet this floor is refunded at 50%.
- *Hot Trips:* Trips pays one tier higher this floor. This **replaces** the "Suited Trips Magnet" concept, which changed deck odds.
- *Peek:* reveal one dealer hole card on 3 hands.
- *Coach's Whisper:* show the exact EV numbers for the next 5 decisions.

**Meta (cosmetic, earned):** felts, card backs, chip sets, dealer outfits, table lamps, music tracks.

---

## 7. Look & feel

**Direction:** pixel-art world + crisp modern UI. Cozy, not neon-sleazy.
- **Cozy:** warm lamp-light glow over the felt (additive radial sprite), dark wood rail, a slow ambient crowd loop, lo-fi lounge music, a calm pace (the player always controls the speed).
- **Modern:** clean panels drawn on top of the pixel art, one accent color (magenta, as on the "2x PLAY" button), large touch targets (≥44pt), and a clear typographic hierarchy using a pixel font plus one clean UI font for numbers.
- **Palette:** felt green `#1f6b45`, rail wood `#5a3825`, warm light `#ffcf7a`, accent `#d6337a`, ink `#1a1626`.

**Juice checklist:**
- Card deal: slide in over 140 ms with ease-out, then a small settle bounce.
- Card flip: scale X to 0 and back over 120 ms, with a slight Y squash.
- Chips: stack one at a time with pitch rising +1 semitone per chip.
- Heat bar: pitch and fire particles scale with the tier; a soft "whoosh" on tier up.
- Big win: an 80 ms screen shake (wins of Flush or better only), plus confetti chips.
- Haptics (iOS): light on each deal, medium on Play bet, heavy on Trips hit or Royal.
- Every SFX gets ±5% random pitch and 1–3 layered variants. Card sound = snap + felt slide.
- Characters react: Artie nods or facepalms; Frank shoves or throws his hands up; Trixie squeals.

---

## 7b. Card feel spec (Balatro-*like* feel, built from scratch)

**Goal:** cards that feel alive, weighty and responsive, getting the *feel* of Balatro without using any of its code, shaders or art. All of this is ordinary game-feel technique: springs, easing, layered feedback.

### Reference list (technique only; see guardrail 6)
| Reference | What to learn from it | Use |
|---|---|---|
| Mix and Jam — "Balatro feel" Unity recreation (André Cardoso), video breakdown + GitHub | Spring-follow, velocity tilt, hover states | Watch the video. Don't port the code |
| Mitfart/U.Learn.Game_Feel.Balatro (itch.io demo + GitHub) | Hand fan layout, hover lift | Play the demo and note the timings |
| SunsetSamu/balatro-cards-effect-css | Idle drift, hover slow-down | Read for the concept only |
| Defold "Recreate Balatro card effects" community challenge entries | Burn/foil shader *ideas* | Read for the concept; write our own GLSL |
| Phaser official examples and the installed Phaser 4 agent skills | **Phaser API usage** (v4 has no `Plane`/`Mesh`) | Phaser docs/examples are fine to learn the API from |
| ❌ Shader-site ports labeled "from Balatro source", ❌ onebit5/balatro-visuals (GPL-3.0) | — | **Do not open while coding** |

### Architecture
- `CardView extends Phaser.GameObjects.Container` holds a front Sprite and a back Sprite (Phaser 4 has no `Plane`), plus a shadow sprite and an FX layer. Flip = scaleX tween. Tilt = small rotation + scaleY squash + shadow offset toward the pointer; only if that isn't convincing, write one small original perspective filter with Phaser 4's filter system. It has no game logic; it receives `{target, state}` from `HandLayout`.
- `CardSpring` is a tiny critically-damped spring integrator (position, rotation, scale). Every card moves by **springing to a target**, never by snapping. Tweens are only for one-shot events (flip, pop).
- `cardFeel.config.ts` holds every number below in one object, with a dev-only tuning panel (lil-gui or a custom DOM panel) in the `CardLab` scene. **Tune by feel, then commit the numbers.**

### Starting numbers (tune in CardLab)
| Behavior | Spec |
|---|---|
| Spring follow | stiffness 220, damping 22 (slightly under-damped → tiny overshoot) |
| Velocity tilt | `rotation = clamp(vx * 0.0018, -0.22, 0.22)` rad, spring-smoothed |
| Idle sway | ±1.5° rotation, ±1 px Y, period 2.4–3.2 s, random phase per card |
| Hand fan | arc radius 800 px at the 360-tall base, ±6° spread, 5 px vertical arc |
| Hover / press | lift −8 px, scale 1.08 (back-out 160 ms), shadow offset +4 px and blur ↑, card fakes a tilt toward the pointer (rotation + squash) up to 12° |
| Release | spring back; small 1.02 → 1.0 settle |
| Deal | from shoe: arc path 220 ms ease-out, 40 ms stagger, land with a squash (scaleY 0.92 → 1, 90 ms) |
| Flip | scaleX 1 → 0 (70 ms in), swap texture, 0 → 1 (90 ms out, back-out), 1.06 pop |
| Fold | dissolve shader 350 ms (original noise-threshold shader), slight float upward |
| Win pop (per scoring card) | scale 1.15 over 100 ms, ±3° random rotation, sequential 80 ms apart, rising pitch |
| Chip counter | digits **roll**, not jump; duration scales with log(amount), max 900 ms |
| Big win (Flush+) | layer stack: card pops → counter roll → chip cascade → 80 ms screen nudge → heavy haptic |
| Trips hit | foil sheen sweep across the card (original shader or Phaser Shine FX) |

### Layered-feedback rule
Every meaningful moment fires **at least 3 channels at once**: motion (tween/spring), sound (layered, ±5% pitch), and one of particles, shader, haptic or text pop. Small moments get 3 channels; big moments get all of them, in sequence rather than all at once.

### Shaders to write (originals, in `src/fx/shaders/`)
- `foil.frag`: diagonal band of hue-shifted highlight driven by tilt angle + time; masked to the card's non-transparent pixels.
- `dissolve.frag`: value-noise threshold with a 2-px warm-orange edge glow.
- `crt.frag` (optional arcade toggle): scanlines + slight vignette + 0.5 px chromatic offset. Off by default in Coach mode.
- Felt glow: additive radial lamp sprite (no shader needed).

### Pixel-art crispness rules
- Card art is authored at 1x (**52×72**) and **rendered to a 3x RenderTexture** before going on the card sprite, so tilt and rotation stay sharp.
- Cap tilt at 12° and rotation at ±0.22 rad. Snap resting positions to whole pixels at the base resolution.
- Respect `prefers-reduced-motion` and add an in-game "Reduce motion" toggle that disables sway, shake and CRT.

### Acceptance (CardLab scene)
- 7 cards (2 hole + 5 board) fanned, hoverable and flippable at a steady 60 fps on an iPhone 12-class device in Safari.
- Buttons for each event: Deal, Flip, Fold, Win pop, Trips hit, Big win.
- Every number in the table lives in `cardFeel.config.ts` and is tunable live.

---

## 8. Monetization & store

- **Web (Netlify, itch.io, CrazyGames):** free with Coach Table, Daily Heat Check and a Regulars' Pit preview. No ads at launch. End-of-session CTA: "Get the full game on iOS."
- **iOS:** free download with a one-time **"Full Game" unlock (non-consumable, $4.99–$6.99)** via RevenueCat, **or** a paid-upfront app. Decide at M6; a free download with an unlock usually converts better from a web funnel. Include Restore Purchases and Family Sharing.
- **Age rating:** answer **Simulated Gambling: Frequent** → expect the top tier (18+ under the 2025+ system; R18+ in Australia). Do **not** answer "Gambling" (we have no real money and no real-money tips).
- **Privacy:** no tracking SDKs; local saves plus iCloud via Preferences or CloudKit later.

### Open-source licensing (decide at M1, write `LICENSE` files)
- **Code** (`packages/*`, shaders): **MIT**. Simple, and it lets other people learn from the card-feel code.
- **Art, audio, character names and the game name:** recommended **separate license** such as CC BY-NC 4.0 or "all rights reserved" (`assets/LICENSE`), so others can fork the code but can't re-skin and resell your exact game on the App Store. A fully open approach (CC BY 4.0 on art) is also viable; choose deliberately.
- Third-party content is limited to permissive dependencies and CC0 assets (Kenney), all listed in `CREDITS.md`.
- Add `CONTRIBUTING.md` with a note that contributions must be original work (no decompiled or GPL code).

---

## 9. Milestones (solo, about 6 weeks to TestFlight)

| # | Deliverable | Done when |
|---|---|---|
| M1 | `core`: cards, seeded RNG, evaluator, rules, hand state machine | Vitest green; the settle() matrix covers every outcome |
| M2 | Strategy plus EV (river, flop worker, exact solver → preflop table) | Exact solver's optimal edge = 2.19% ±0.01%; golden tests pass |
| M2.5 | **CardLab**: CardView, CardSpring, HandLayout, original shaders, tuning panel (§7b) | CardLab acceptance passes; the feel is signed off by John |
| M3 | Phaser Coach Table: deal, bet, hints, X-Ray Felt, SFX, juice | One full hand is playable and feels good on a phone browser |
| M4 | Heat Check plus daily seed plus share card; Netlify deploy | Public web build live |
| M5 | Regulars' Pit AI plus Climb floor 1 plus Comp Shop | Full loop playable |
| M6 | Capacitor iOS, haptics, RevenueCat unlock, Game Center | TestFlight build; name and IP check done |

---

## 10. First task for Claude Code

> Scaffold the pnpm monorepo above. Implement `packages/core` through M1: `cards.ts`, `rng.ts` (seeded mulberry32 + Fisher–Yates), `evaluator.ts` (wrap `phe`), `rules.ts` (data-driven Blind/Trips tables, `settle()`), and `handMachine.ts` (typed state machine with events). Write Vitest tests for every branch of `settle()` (dealer qualifies or not × win/lose/tie × fold, Trips independent). No Phaser yet. Stop after tests pass and summarize.

**Alternate first task, for a design session:**

> Read §7b. Scaffold only `packages/game` with Phaser + Vite and build the **CardLab** scene: `CardView` (Container + Sprites, rendered from a 3x RenderTexture), `CardSpring`, `HandLayout`, `cardFeel.config.ts` with a live tuning panel, and original `foil.frag` / `dissolve.frag`. Use placeholder pixel cards drawn procedurally (rank and suit glyphs on a 52×72 canvas) so no third-party art is needed. Follow guardrail 6: do not consult or reproduce code from any Balatro recreation. Stop when the §7b acceptance checklist passes.

---

## 11. Open questions
- Final name (see §1).
- Paid-upfront vs free with an unlock on iOS.
- Phaser 3 vs 4 (check v4 stability at kickoff).
- Android later? (Capacitor makes it cheap, but it isn't in scope now.)
