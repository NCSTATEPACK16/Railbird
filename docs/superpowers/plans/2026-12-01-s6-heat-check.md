# S6 plan: Heat Check

Spec: `docs/specs/2026-12-01-s6-heat-check.md`.

1. `src/heat/heat.ts` (pure): `dayKey`, `dailySeed`, `newHeat`, `applyCall`, `multiplier`, `score`, `newRun`,
   `runOver`, `result`. Tests in `test/heat.test.ts`: same date → same 20 deals, different dates differ,
   tier transitions (3 right → up, mistake → down one, cap 5x, floor 1x), scoring, run ends after hand 20.
   Add a `topUp` option to `newSession` (off for Heat Check).
2. `src/heat/shareCard.ts` (pure): `shareLines(result)`, `drawShareCard(result)` at 400×210, `scaleImage(img, 3)`.
   Tests: 1200×630, deterministic, the strip squares, banned-word scan.
3. Refactor `CoachTableScene` into overridable hooks (session start, decision, reaction, settle, HUD, buttons);
   `HeatCheckScene` extends it. Routing: `?mode=heat`, plus a HEAT CHECK button at the Coach Table's betting phase.
4. E2E `e2e/heat.spec.ts`: play the 20 hands of a fixed day with a fixed policy and check the heat and score against
   the pure module. Screenshots to `docs/screenshots/heat/`, plus the share card PNG.
5. `docs/launch/netlify.md`. `/code-review`, fix, gate, commit.
