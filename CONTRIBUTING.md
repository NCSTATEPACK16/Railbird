# Contributing to Railbird

Thanks for helping. A few rules keep the project clean and shippable.

1. **Original work only.** No decompiled, ripped or extracted code or art from any
   commercial game, and no code ported line-by-line from other card-game projects.
   Watching or reading other projects for technique is fine; copying is not.
2. **Permissive licenses only.** No GPL or AGPL code. Dependencies must be MIT, BSD,
   Apache-2.0, ISC, Zlib or 0BSD (fonts may be SIL OFL-1.1). Add every new asset to
   `art/manifest.json` and `CREDITS.md`.
3. **Use the game's own name.** Player-facing files must not name the trademarked casino
   game this is modelled on. Call it Railbird, or describe the rules as "dealer hold'em".
4. **Run the checks before you open a pull request:**

   ```bash
   pnpm typecheck && pnpm test && pnpm guardrails
   ```

   The pre-commit hook runs `pnpm guardrails` for you.
5. **No real money, ever.** Nothing that sells chips or points, and no strategy text about
   real casinos or real-money play.
