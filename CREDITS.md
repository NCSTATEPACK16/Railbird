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

## Assets

`art:credits` (session S3) regenerates this table from `art/manifest.json`.

| Item | Source | License | AI-generated | Prompt |
|---|---|---|---|---|
