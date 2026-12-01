# S5 plan: Coach Table

Spec: `docs/specs/2026-12-01-s5-coach-table.md`. Test-first for everything pure.

1. **Font.** Add `, ' ! ?` glyphs to `FONT5`; `wrapText(text, maxW)` in `glyphs.ts`. Tests: widths, wrapping.
2. **Coach session** (`src/coach/session.ts`), tests in `test/coach.session.test.ts`:
   - `newSession({seed, chips})`, `startHand(s, {trips})`, `currentAdvice(s)`, `ask(s)`, `setEv(s, ev)`,
     `decide(s, action)`, `advance(s)` (CONTINUE through dealt streets to SETTLE), `chipsShown(s)`.
   - Streak rules, close-call verdicts, chips accounting from `Settlement.net`, hand number, practice top-up.
3. **Lines** (`src/coach/lines.ts`), tests in `test/coach.lines.test.ts`: every rule has right/wrong/close lines,
   the close line is chosen in close calls, river hints carry the outs count, lines fit the bubble (≤ 5 lines),
   no banned words (casino, real money, cash, $ …).
4. **EV** (`src/coach/ev.ts` pure `evFor`, `src/coach/ev.worker.ts`, `src/coach/evClient.ts`). Test `evFor`.
5. **Layout** (`src/view/coachLayout.ts`): right button column, bubble rect, HUD anchors. Tests: hit ≥ 44,
   inside the core, no overlap with Artie or the cards.
6. **Art:** felt print (`table/feltPrint.ts`, from `BLIND_PAY_TABLE`), busts, bubble, chips, HUD bar. Pure pixel
   images, tested for size and a few pixels.
7. **Scene** `CoachTableScene`, routing in `main.ts`, test hooks `window.__coach`.
8. **E2E** `e2e/coach.spec.ts`: drive a seeded hand, screenshots to `docs/screenshots/coach/`, touch targets.
   CardLab e2e moves to `?scene=lab`.
9. `/code-review`, fix, typecheck, tests one package at a time, guardrails, e2e, commit.
