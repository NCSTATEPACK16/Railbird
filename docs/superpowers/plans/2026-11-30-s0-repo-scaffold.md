# S0 — Repo Scaffold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the README-only `NCSTATEPACK16/Railbird` repo into an empty, green pnpm monorepo. It carries the brief, the plan, the licenses, the concept references, the art tree, the Phaser agent skills, and automatic guardrail enforcement. It contains no game logic.

**Architecture:**
- Three workspace packages (`@railbird/core`, `@railbird/game`, `@railbird/tools`), each with only enough to typecheck, test and build.
- One dependency-free Node script, `scripts/check-guardrails.mjs`, enforces guardrails 1 and 6 in three places: pre-commit, CI, and a Claude Code PostToolUse hook.
- Everything is done on branch `s0-scaffold` in a fresh clone at `~/Documents/ClaudeWork/Railbird`.

**Tech Stack:** Node 22+ (local is 26), pnpm 10, TypeScript 7.x, Vite 8, Vitest 5, `node:test` for the root scripts, simple-git-hooks 2, GitHub Actions, macOS `sips` for the image crops.

**Spec:** `~/Documents/ClaudeWork/Pocket4xUTH/docs/PLAN.md`. This plan implements §9 S0, plus §2 (brief amendments), §5.1 (concept sorting), §5.3 (art tree) and §8 (guardrail check). `PROJECT_BRIEF.md` in the same folder is the brief.

## Global Constraints

- Banned in shipped files, and in shipped file *names*: "Ultimate Texas Hold'em", "Ultimate Hold'em", "UTH", "Hoyle" (case-insensitive). These are the brief's guardrail 1.
- The shipped roots: `packages/core/src`, `packages/game/src`, `packages/game/public`, `packages/game/index.html`, `store/`. `docs/`, `PROJECT_BRIEF.md`, `CLAUDE.md` and `art/` are **not** shipped.
- Allowed licenses for npm production dependencies: MIT, BSD-2-Clause, BSD-3-Clause, Apache-2.0, ISC, Zlib, 0BSD. No GPL or AGPL.
- Allowed licenses for assets: CC0-1.0, MIT, CC-BY-4.0, `LicenseRef-Railbird-ARR` (our own work), `LicenseRef-Attribution` (needs a non-empty `credit`), and OFL-1.1 **only when `kind` is `"font"`**.
- The code license is MIT. Art, audio and names are under an all-rights-reserved placeholder until John decides.
- Never commit `UTH Concept Prompts.rtf`, `old plan_do_not_use.md`, or `Gemini_Generated_Image_8ay6q28ay6q28ay6(1).jpg`.
- No game logic in S0. Phaser is **not** added as a dependency yet; S4 adds it.
- Commit only on branch `s0-scaffold`. **Ask John before pushing or opening the PR.**

## Review Focus

1. Banned words must match on **word boundaries**: "author", "OAuth", "south" and "Bluetooth" must not trip `\bUTH\b`. This is tested in Task 2.
2. A banned word inside a **file name** (for example `public/assets/uth_felt.png`) is caught even when the file is binary. This is tested in Task 2.
3. SPDX expressions: `(MIT OR GPL-3.0)` passes, while `MIT AND GPL-3.0`, `GPL-3.0`, `UNLICENSED` and `Unknown` fail. This is tested in Task 2.
4. The hook gets a path outside the shipped roots, a deleted file, or malformed stdin. It must exit 0 and never block Claude on noise. This is tested in Task 2.
5. The concept crops contain no text labels or arrow glyphs. This is checked visually in Task 5.

---

### Task 1: Clone the repo and build the workspace skeleton

**Files:**
- Create in `~/Documents/ClaudeWork/Railbird/`:
  - `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.nvmrc`
  - `packages/core/{package.json,tsconfig.json,vitest.config.ts,src/index.ts}`
  - `packages/game/{package.json,tsconfig.json,vite.config.ts,index.html,src/main.ts}`
  - `packages/tools/{package.json,tsconfig.json,src/index.ts}`

**Interfaces:**
- Produces these root scripts, which every later session relies on:

  | Script | Runs |
  |---|---|
  | `pnpm typecheck` | `pnpm -r typecheck` |
  | `pnpm test` | `pnpm -r test` (Task 2 appends the guardrail tests) |
  | `pnpm guardrails` | `node scripts/check-guardrails.mjs` |
  | `pnpm dev` | `pnpm --filter @railbird/game dev` |
  | `pnpm build` | `pnpm --filter @railbird/game build` |

- Package names: `@railbird/core`, `@railbird/game`, `@railbird/tools`. Each has `typecheck` (`tsc --noEmit`) and `test` scripts. Core uses `vitest run --passWithNoTests`; game and tools use `echo "no tests"`.

- [ ] **Step 1: Clone and branch**

```bash
git clone https://github.com/NCSTATEPACK16/Railbird.git ~/Documents/ClaudeWork/Railbird
cd ~/Documents/ClaudeWork/Railbird && git checkout -b s0-scaffold
```
Expected: the clone succeeds and `git status` shows branch `s0-scaffold`.

- [ ] **Step 2: Write the root files**
  - `package.json`: `"private": true`, `"type": "module"`, `"engines": { "node": ">=22" }`, `"packageManager": "pnpm@10.28.0"`, and the scripts above.
  - `pnpm-workspace.yaml`: `packages: ["packages/*"]`.
  - `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module: "ESNext"`, `moduleResolution: "Bundler"`, `target: "ES2022"`, `skipLibCheck`.
  - `.nvmrc`: `24`.
  - `.gitignore`: `node_modules`, `dist`, `coverage`, `.DS_Store`, `*.log`, `.netlify`. Don't ignore anything under `art/`, because raw Gemini output is committed for provenance.

- [ ] **Step 3: Write the three packages**
  - **core:** `lib: ["ES2022"]`, with **no DOM lib**. This makes the brief's "core never touches the DOM" a compile error from day one. `src/index.ts` is `export {};`.
  - **game:** `lib: ["ES2022", "DOM"]`, Vite 8. `index.html` has `<title>Railbird</title>` and a `<div id="app">`. `src/main.ts` only does `document.querySelector('#app')!.textContent = 'Railbird';`.
  - **tools:** `lib: ["ES2022"]`, `types: ["node"]`. `src/index.ts` is `export {};`.
  - Dev dependencies: `typescript@^7` (root), `vitest@^5` (core), `vite@^8` (game), `@types/node` (tools).
  - **If TS 7's `tsc` breaks Vite's or Vitest's types,** pin `typescript@^6` instead and note it in the summary.

- [ ] **Step 4: Install and verify**

Run: `pnpm install && pnpm typecheck && pnpm test && pnpm build`
Expected: everything exits 0, and `packages/game/dist/index.html` exists.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "chore: pnpm workspace skeleton (core, game, tools)"
```

---

### Task 2: Guardrail checker (`scripts/check-guardrails.mjs`)

**Files:**
- Create: `scripts/check-guardrails.mjs` (exports + CLI)
- Test: `scripts/check-guardrails.test.mjs` (`node:test`, `node:assert/strict`)

**Interfaces:**
- Produces:
  ```js
  /** @typedef {{ rule: 'banned-name'|'license'|'manifest', where: string, detail: string }} Violation */
  export const BANNED_PATTERN        // /ultimate\s+texas|ultimate\s+hold|\buth\b|hoyle/i
  export const SHIPPED_ROOTS         // ['packages/core/src','packages/game/src','packages/game/public','packages/game/index.html','store']
  export const NPM_ALLOWED           // Set: MIT BSD-2-Clause BSD-3-Clause Apache-2.0 ISC Zlib 0BSD
  export const ASSET_ALLOWED         // Set: CC0-1.0 MIT CC-BY-4.0 LicenseRef-Railbird-ARR LicenseRef-Attribution OFL-1.1
  export function isShipped(relPath)                        // -> boolean (POSIX relative path from repo root)
  export function scanBannedNames(files)                    // files: {path, content: string|null}[] -> Violation[]
  export function spdxAllowed(expr, allowed)                // -> boolean
  export function checkDependencyLicenses(licensesJson)     // shape of `pnpm licenses list --prod --json` -> Violation[]
  export function checkAssetManifest(assetPaths, manifest)  // manifest: {assets: Record<path, AssetEntry>} -> Violation[]
  /** @typedef {{ source: string, license: string, ai_generated: boolean, kind?: 'image'|'audio'|'font'|'data', credit?: string, prompt?: string }} AssetEntry */
  ```
- CLI modes:
  - `node scripts/check-guardrails.mjs` runs the full check. It prints the violations and exits 1 if there are any, else 0.
  - `--names-only <file...>` runs only the banned-name scan, on the given files that are shipped.
  - `--hook` reads Claude Code PostToolUse JSON on stdin and takes `tool_input.file_path`. If that file is shipped and contains a banned name, it prints to stderr and **exits 2**. Otherwise it exits 0.

- [ ] **Step 1: Write the failing tests**

```js
test('banned names: hits', () => {
  for (const c of ["Ultimate Texas Hold'em", 'ULTIMATE  HOLD', 'ultimate\ntexas', 'UTH mode', 'hoyle'])
    assert.equal(scanBannedNames([{ path: 'packages/game/src/a.ts', content: c }]).length, 1, c);
});
test('banned names: word-boundary non-hits', () => {
  for (const c of ['author', 'OAuth', 'south', 'Bluetooth', 'uthe'])
    assert.equal(scanBannedNames([{ path: 'packages/game/src/a.ts', content: c }]).length, 0, c);
});
test('banned name in a binary file name is caught', () => {
  const v = scanBannedNames([{ path: 'packages/game/public/assets/uth_felt.png', content: null }]);
  assert.equal(v.length, 1); assert.equal(v[0].rule, 'banned-name');
});
test('isShipped', () => {
  assert.ok(isShipped('packages/game/src/x.ts')); assert.ok(isShipped('packages/game/index.html'));
  assert.ok(!isShipped('docs/PLAN.md')); assert.ok(!isShipped('PROJECT_BRIEF.md'));
  assert.ok(!isShipped('art/concept/modes_mock_DO_NOT_ATTACH.jpg')); assert.ok(!isShipped('packages/game/srcfoo/x.ts'));
});
test('spdx expressions', () => {
  assert.ok(spdxAllowed('MIT', NPM_ALLOWED)); assert.ok(spdxAllowed('(MIT OR GPL-3.0)', NPM_ALLOWED));
  for (const e of ['GPL-3.0', 'MIT AND GPL-3.0', 'AGPL-3.0-only', 'UNLICENSED', 'Unknown', ''])
    assert.ok(!spdxAllowed(e, NPM_ALLOWED), e);
});
test('dependency licenses', () => {
  const json = { MIT: [{ name: 'a', versions: ['1.0.0'] }], 'GPL-3.0': [{ name: 'bad', versions: ['2.0.0'] }] };
  const v = checkDependencyLicenses(json);
  assert.equal(v.length, 1); assert.match(v[0].where, /bad@2\.0\.0/);
});
test('asset manifest', () => {
  const m = { assets: {
    'packages/game/public/assets/ok.png':   { source: 'Gemini + hand edit', license: 'LicenseRef-Railbird-ARR', ai_generated: true },
    'packages/game/public/fonts/m5x7.png':  { source: 'itch.io', license: 'CC0-1.0', ai_generated: false, kind: 'font' },
    'packages/game/public/fonts/ui.woff2':  { source: 'x', license: 'OFL-1.1', ai_generated: false, kind: 'font' },
    'packages/game/public/assets/ofl.png':  { source: 'x', license: 'OFL-1.1', ai_generated: false, kind: 'image' },
    'packages/game/public/assets/attr.png': { source: 'x', license: 'LicenseRef-Attribution', ai_generated: false },
  } };
  const paths = [...Object.keys(m.assets), 'packages/game/public/assets/missing.png'];
  const where = checkAssetManifest(paths, m).map(v => v.where).sort();
  assert.deepEqual(where, ['packages/game/public/assets/attr.png', 'packages/game/public/assets/missing.png', 'packages/game/public/assets/ofl.png']);
});
test('hook mode: non-shipped path, missing file, bad stdin all exit 0', /* spawnSync node scripts/check-guardrails.mjs --hook
   with stdin = {"tool_input":{"file_path":"<repo>/docs/x.md"}}, {"tool_input":{"file_path":"<repo>/packages/game/src/gone.ts"}}, "not json";
   assert status === 0 for each */);
test('hook mode: shipped file with banned name exits 2', /* write a temp file under packages/game/src/__guardrail_tmp__.ts containing "Hoyle",
   run --hook, assert status 2 and stderr matches /Hoyle/i, then delete the file in finally */);
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test "scripts/**/*.test.mjs"`
Expected: FAIL, because the module `./check-guardrails.mjs` is not found.

- [ ] **Step 3: Implement `scripts/check-guardrails.mjs`**
  - **No npm dependencies.** Use only `node:fs`, `node:path`, `node:child_process` and `node:url`.
  - **`spdxAllowed`:** strip parentheses, then split on ` OR `. Each OR branch splits on ` AND `, and every AND part must be in `allowed`. The expression passes if any OR branch passes.
  - **The full run:**
    - Walk `SHIPPED_ROOTS`, reading as text the files with extensions `.ts .js .mjs .json .html .css .txt .md .fnt .xml .glsl .frag .vert`. Every other file gets `content: null`.
    - Run `pnpm licenses list --prod --json --recursive`, passing `{}` if the output is empty.
    - Read `art/manifest.json`, treating a missing file as `{assets:{}}`.
    - Check the files under `packages/game/public/` against the manifest.
  - **Repo root:** resolve it from `import.meta.url`, not from `process.cwd()`.
  - **Root `package.json`:** change `test` to `pnpm -r test && node --test "scripts/**/*.test.mjs"`.

- [ ] **Step 4: Verify that the tests and the real repo pass**

Run: `pnpm test && pnpm guardrails`
Expected: every test passes, and `pnpm guardrails` prints `guardrails: OK` and exits 0.

- [ ] **Step 5: Commit**

```bash
git add scripts && git commit -m "feat: guardrail checker for banned names, licenses and asset manifest"
```

---

### Task 3: Wire the guardrails into pre-commit, the Claude Code hook and CI

**Files:**
- Modify: `package.json` (add a `simple-git-hooks` field, a `prepare` script, and the dev dependency `simple-git-hooks@^2`)
- Create: `.claude/settings.json`
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: the Task 2 CLI modes.

- [ ] **Step 1: Pre-commit hook**
  - Add `"simple-git-hooks": { "pre-commit": "node scripts/check-guardrails.mjs" }` and `"prepare": "simple-git-hooks"` to `package.json`.
  - Run `pnpm install`. Expected: `.git/hooks/pre-commit` exists.

- [ ] **Step 2: Prove that pre-commit blocks a banned name**

Run: `printf 'export const t = "Hoyle";\n' > packages/game/src/tmp.ts && git add packages/game/src/tmp.ts && git commit -m tmp`
Expected: the commit is **rejected** and the output names `packages/game/src/tmp.ts`. Then run `git rm --cached -q packages/game/src/tmp.ts && rm packages/game/src/tmp.ts`.

- [ ] **Step 3: Claude Code hook**
  - `.claude/settings.json` gets a `hooks.PostToolUse` entry with matcher `Edit|Write|MultiEdit`.
  - The command is `node "$CLAUDE_PROJECT_DIR/scripts/check-guardrails.mjs" --hook` (type `command`).

- [ ] **Step 4: CI workflow**
  - `.github/workflows/ci.yml` runs on `push` and `pull_request`, on `ubuntu-latest`.
  - Steps: checkout → `pnpm/action-setup@v4` → `actions/setup-node@v4` (`node-version-file: .nvmrc`, `cache: pnpm`) → `pnpm install --frozen-lockfile` → `pnpm typecheck` → `pnpm test` → `pnpm guardrails`.

- [ ] **Step 5: Verify locally what CI will run**

Run: `pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm guardrails`
Expected: everything exits 0.

- [ ] **Step 6: Commit** (this also proves the hook allows a clean commit)

```bash
git add package.json pnpm-lock.yaml .claude/settings.json .github && git commit -m "ci: enforce guardrails in pre-commit, Claude Code hook and GitHub Actions"
```

---

### Task 4: Brief, plan, licenses and contributor docs

**Files:**
- Copy and then modify: `PROJECT_BRIEF.md` (from `~/Documents/ClaudeWork/Pocket4xUTH/`)
- Copy: `docs/PLAN.md` and `docs/superpowers/plans/2026-11-30-s0-repo-scaffold.md` (this file)
- Create: `LICENSE`, `assets/LICENSE`, `CREDITS.md`, `CONTRIBUTING.md`, `CLAUDE.md`
- Modify: `README.md`

- [ ] **Step 1: Copy the brief and plans in, unchanged**

Commit them before editing (`git commit -m "docs: add brief and plan v2"`), so that the next commit's diff shows exactly the §2 amendments.

- [ ] **Step 2: Apply the PLAN §2 amendments 1–7 to `PROJECT_BRIEF.md`**

Edit the named sections in place. Put a one-line note at the top: `> Amended 2026-11-30 per docs/PLAN.md §2.` Specifics:
- **§2 table:**
  - The Renderer row becomes "Phaser 4.2.x; `pixelArt: true`; set `roundPixels: true` explicitly (v4 defaults false)".
  - The Base resolution row becomes "640×360 core, width extends to 960, integer zoom — see PLAN §3".
- **§3 layout:**
  - Add `packages/tools/solver/`, `packages/tools/art/`, `art/` and `scripts/check-guardrails.mjs`.
  - Change `CardView (Plane-based)` to `CardView (Container + Sprites)`.
- **§5 / §9 M2:** the gate is the exact solver (PLAN §6), and the sim becomes a sanity check.
- **§6 Heat Check:** add "HUD shows the correct-decision streak, never a win streak."
- **§7b:**
  - Replace every `Plane` sentence with the PLAN §2 item 2 wording.
  - The card size becomes 52×72.
  - Hand-fan radius 600 → 800.
  - Hover lift −6 → −8 px, and shadow +3 → +4 px.
- **Guardrail 6:** after the license list, add "plus SIL OFL-1.1 for fonts only".

- [ ] **Step 3: Write the licenses and the contributor docs**
  - **`LICENSE`:** MIT, `Copyright (c) 2026 NCSTATEPACK16` (the GitHub handle; John can change it).
  - **`assets/LICENSE`:**
    - "All rights reserved" for art, audio, character names and the game name, under the copyright line above.
    - `TODO(John): choose all-rights-reserved or CC BY-NC 4.0 before first public build.`
    - A note that AI-assisted art is hand-edited.
  - **`CREDITS.md`:**
    - A `## Code dependencies` section, pointing to `pnpm licenses list --prod`.
    - A `## Assets` table with columns `Item | Source | License | AI-generated | Prompt`, empty for now, with a note that `art:credits` (S3) will regenerate it from `art/manifest.json`.
  - **`CONTRIBUTING.md`:**
    - Contributions must be original work. No decompiled, ripped or extracted code or art, and no GPL or AGPL code.
    - The guardrail check must pass.
    - Never name the trademarked game in shipped files.
  - **`README.md`:**
    - Title and tagline "Beat the dealer. Learn the 4x."
    - One paragraph on what the game is, written without the banned names.
    - The quick-start commands.
    - Links to the brief and the plan.

- [ ] **Step 4: Write `CLAUDE.md` (aim for under 80 lines)**

Sections:
1. **What this is**, in two lines.
2. **Read first:** `PROJECT_BRIEF.md`, then `docs/PLAN.md`, then your session's section in PLAN §9.
3. **Guardrails**, one line each:
   - the six from brief §0;
   - "never name the trademarked game in shipped paths; `pnpm guardrails` enforces this";
   - the license allowlist;
   - "core has no DOM/Phaser/Capacitor imports".
4. **Layout:** the repo tree.
5. **Commands:** install, typecheck, test, guardrails, dev, build.
6. **Phaser 4 notes:** "no Mesh/Plane; set `roundPixels: true` explicitly; use the installed Phaser skills in `.claude/skills/`".
7. **Screen:** the PLAN §3 scaling rule in four lines; 1 art px = 1 pt at k=3.
8. **Workflow:** one subsystem per session; spec, then plan, then TDD; a worktree per parallel lane; `/code-review` before merge; ask before pushing.

- [ ] **Step 5: Verify**

Run: `pnpm guardrails && grep -c "Plane" PROJECT_BRIEF.md`
Expected: guardrails is OK. Any remaining `Plane` mention is only in the amendment wording (for example "no Plane"). Inspect each hit.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "docs: apply plan v2 amendments; add licenses, credits, contributing, CLAUDE.md"
```

---

### Task 5: Art tree, manifest schema and concept references

**Files:**
- Create: `art/{concept,style,palette,blender,raw,clean,src,icon}/.gitkeep`
- Create: `art/manifest.json`, `art/manifest.schema.json`, `art/README.md`
- Create: `art/concept/characters_sheet.jpg`, `art/concept/modes_mock_DO_NOT_ATTACH.jpg`, `art/concept/ref_{artie,frank,trixie}.png`

**Interfaces:**
- Produces:
  - `art/manifest.json` with the shape `{ "$schema": "./manifest.schema.json", "assets": {} }`.
  - Each entry is an `AssetEntry` (Task 2), extended with optional `native: { w: number, h: number }`, `frames: number` and `chroma: "#00FF00" | "#00FFFF"`. S3 fills these in.

- [ ] **Step 1: Create the folders and the manifest**
  - The folders get `.gitkeep` files.
  - `manifest.schema.json` is JSON Schema draft 2020-12, matching `AssetEntry` plus the S3 fields:
    - `required: [source, license, ai_generated]`;
    - `license` is an enum of `ASSET_ALLOWED`;
    - `kind` is an enum.
  - `art/README.md`: the PLAN §5.2 steps as a 7-line checklist, plus the rule "**Never attach `modes_mock_DO_NOT_ATTACH.jpg` to Gemini.**"

- [ ] **Step 2: Copy the concept art**

```bash
SRC=~/Documents/ClaudeWork/Pocket4xUTH
cp "$SRC/Gemini_Generated_Image_8ay6q28ay6q28ay6.jpg" art/concept/characters_sheet.jpg
cp "$SRC/Gemini_Generated_Image_6rvtqt6rvtqt6rvt.jpg" art/concept/modes_mock_DO_NOT_ATTACH.jpg
```
Do **not** copy the `(1)` duplicate, the RTF or the old plan.

- [ ] **Step 3: Crop one idle cell per character (no labels, no arrows)**

The sheet is 2752×1536. The starting crop boxes, in original pixels (x, y, w, h), are:

| Character | Crop box |
|---|---|
| Artie | (924, 59, 369, 406) |
| Frank | (935, 555, 379, 412) |
| Trixie | (967, 1058, 315, 400) |

```bash
sips -s format png -c 406 369 --cropOffset 59 924 art/concept/characters_sheet.jpg --out art/concept/ref_artie.png
```
Repeat for Frank and Trixie. (`sips -c` takes height then width; `--cropOffset` takes y then x.)

- [ ] **Step 4: Verify the crops visually**

Open each PNG with the Read tool. Expected:
- The whole head, hat or hair and the shoulders are inside the frame.
- There are **no** letters ("IDLE", names), no arrow glyphs, and no part of a neighbouring cell.

If a crop fails, adjust the box by eye and re-run Step 3. Record the final boxes in `art/README.md`.

- [ ] **Step 5: Verify that the guardrails still pass and the concept art isn't treated as shipped**

Run: `pnpm guardrails`
Expected: OK.

- [ ] **Step 6: Commit**

```bash
git add art && git commit -m "art: tree, manifest schema, concept references (character crops, mock marked do-not-attach)"
```

---

### Task 6: Phaser agent skills

**Files:**
- Create: `.claude/skills/**` (generated)

- [ ] **Step 1: Install**

Run: `npx skills@1 add phaserjs/phaser --agent claude-code`
Expected: the command completes, and the skills land under `.claude/skills/`. Follow any interactive prompt by choosing project scope and all skills.

- [ ] **Step 2: Verify**

Run: `ls .claude/skills | wc -l && pnpm guardrails`
Expected: about 28 skill folders (the upstream `phaserjs/phaser/skills` has 28), and guardrails OK.
If the count differs, record the actual number in the summary rather than failing.

- [ ] **Step 3: Commit**

```bash
git add .claude/skills && git commit -m "chore: add Phaser 4 agent skills"
```

---

### Task 7: Final verification and hand-off

- [ ] **Step 1: Run the full check from a clean install**

Run: `rm -rf node_modules packages/*/node_modules && pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm guardrails && pnpm build`
Expected: everything exits 0.

- [ ] **Step 2: Check that the excluded files were never committed**

Run: `git log --all --name-only --format= | grep -Ei 'rtf|do_not_use|\(1\)' || echo clean`
Expected: `clean`.

- [ ] **Step 3: Ask John before pushing**

The question is: push `s0-scaffold` and open a PR to `main`? On a yes:
- run `git push -u origin s0-scaffold`;
- run `gh pr create`, with a body listing what was created and the open decisions;
- confirm that CI goes green on the PR.

- [ ] **Step 4: Write the summary for John**
  - What was created.
  - Any deviations: the TS version pin; the license check uses `pnpm licenses` instead of the license-checker package (no extra dependency); the skill count.
  - The open decisions: the asset license, the name check, IAP plumbing, pricing.
  - The next sessions: **S1 ∥ S3 ∥ S3b**, each in its own worktree.
