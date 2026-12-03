# CLAUDE.md — Railbird

Railbird is a pixel-art, dealer-vs-player hold'em game that coaches optimal play.
It ships as a free web game (Phaser 4 + Vite), then as an iOS app (Capacitor 8).

## Read first
1. `PROJECT_BRIEF.md`: the rules, modes, look and feel, and guardrails.
2. `docs/PLAN.md`: where it disagrees with the brief, PLAN wins.
3. Your session's section of PLAN §9 (S0–S8). Do one subsystem per session.

## Guardrails (short form; the full text is in brief §0)
1. Player-facing files must never use the trademarked game names. `pnpm guardrails` scans the shipped paths (`packages/*/src`, `packages/game/public`, `packages/game/index.html`, `store/`).
2. No real money and no cash-out. Never sell chips, comp points or power-ups.
3. Coaching text is about this game only: no real casinos, no "win real money".
4. Power-ups change payouts or information only, never deck odds, and only in High-Limit Climb.
5. `packages/core` has no Phaser, DOM or Capacitor imports. Its tsconfig has no DOM lib.
6. Clean-room originals only. No code from Balatro or its recreations, and no GPL/AGPL code.
   - Dependency licenses: MIT, BSD, Apache-2.0, ISC, Zlib, 0BSD. Fonts may also be OFL-1.1.
   - Dev-only build tooling may also be BlueOak-1.0.0 or CC-BY-4.0. Nothing under those licenses may ship in the game bundle; `pnpm guardrails` checks production packages only.
   - Every shipped asset needs an entry in `art/manifest.json`.

## Layout
```
packages/core    pure TS engine: cards, rng, evaluator, rules, hand machine, strategy, ev
packages/game    Phaser 4 app (Vite)
packages/tools   solver/ (exact EV, preflop table), art/ (pipeline scripts)
art/             concept refs, style, palette, raw → clean → src art, manifest.json
scripts/         check-guardrails.mjs (pre-commit, CI, Claude Code hook)
docs/            PLAN.md, specs/, superpowers/plans/
```

## Commands
```bash
pnpm install        # also installs the pre-commit hook
pnpm typecheck
pnpm test           # workspace tests + guardrail script tests
pnpm guardrails     # banned names, licenses, asset manifest
pnpm dev            # game dev server
pnpm build          # game production build
```

## Phaser 4 notes
- **There is no `Mesh` or `Plane` in Phaser 4.** Fake card tilt with rotation, squash and a shadow offset.
- Set `roundPixels: true` explicitly; v4 defaults it to false. Also set `pixelArt: true`.
- Use the Phaser agent skills in `.claude/skills/`, and Context7 for current API docs.

## Screen (PLAN §3)
- The core safe area is **640×360**. Backgrounds are drawn 960 wide.
- `k` = the largest integer zoom such that 640·k ≤ screen width and 360·k ≤ screen height.
- Game width = min(960, floor(screen width / k)); letterbox the rest in ink `#1a1626`.
- At k=3 on iPhone, **1 art px = 1 pt**. Touch targets are at least 44×44 art px.
- Gameplay and HUD stay inside the 640 core; HUD corners anchor to the safe area.

## Workflow
- Each session follows: spec (`docs/specs/`), then a plan, then test-first, then `/code-review`, then merge.
- Parallel sessions each get their own git worktree and branch. They never edit the same files.
- **Ask before pushing, opening PRs or merging.**
- Don't commit `UTH Concept Prompts.rtf`, the old plan, or anything ripped from another game.
- Never attach `art/concept/modes_mock_DO_NOT_ATTACH.jpg` to an image model.
