#!/usr/bin/env node
// Enforces PROJECT_BRIEF guardrails 1 (no trademarked names in shipped files)
// and 6 (permissive licenses only; every shipped asset credited).
// Zero npm dependencies on purpose: it must run before `pnpm install` finishes.
//
// Usage:
//   node scripts/check-guardrails.mjs                 full check (exit 1 on violations)
//   node scripts/check-guardrails.mjs --names-only f… banned-name scan of the given shipped files
//   node scripts/check-guardrails.mjs --hook          Claude Code PostToolUse hook (stdin JSON; exit 2 on violations)

import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** @typedef {{ rule: 'banned-name'|'license'|'manifest', where: string, detail: string }} Violation */
/** @typedef {{ source: string, license: string, ai_generated: boolean, kind?: 'image'|'audio'|'font'|'data', credit?: string, prompt?: string }} AssetEntry */

// realpath so a symlinked checkout (e.g. macOS /tmp) still yields correct relative paths.
const REPO = realpathSync(dirname(dirname(fileURLToPath(import.meta.url))));

// Each pattern targets one written form of the trademarked names.
export const BANNED_PATTERNS = [
  /ultimate[\W_]*(?:texas|hold)/i, // "Ultimate Texas", ultimate-texas-holdem, UltimateTexasHoldem, URL slugs
  /hoyle/i,
  /(?<![A-Z])UTH/, // all-caps acronym anywhere it isn't the tail of a caps word: UTH, isUTH, Pocket4xUTH, UTH2 (not AUTH, SOUTH, TRUTH)
  /(?<![A-Za-z])[Uu]th(?![a-z])/, // standalone or camelCase head: "uth mode", uthMode, UthMode (not author, OAuth, Uther)
  /pocket\s*4x\s*uth/i, // the project's former working name
  /\bU\.T\.H\b/i,
];

/** @returns {{ index: number, text: string } | null} the earliest banned match */
function firstBannedMatch(text) {
  let best = null;
  for (const re of BANNED_PATTERNS) {
    const m = re.exec(text);
    if (m && (best === null || m.index < best.index)) best = { index: m.index, text: m[0] };
  }
  return best;
}

export const SHIPPED_ROOTS = [
  'packages/core/src',
  'packages/game/src',
  'packages/game/public',
  'packages/game/index.html',
  'store',
];

export const NPM_ALLOWED = new Set(['MIT', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'ISC', 'Zlib', '0BSD']);

export const ASSET_ALLOWED = new Set([
  'CC0-1.0',
  'MIT',
  'CC-BY-4.0',
  'LicenseRef-Railbird-ARR',
  'LicenseRef-Attribution',
  'OFL-1.1',
]);

const TEXT_EXT = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json', '.html', '.css', '.txt', '.md',
  '.fnt', '.xml', '.svg', '.glsl', '.frag', '.vert', '.yml', '.yaml', '.webmanifest', '.csv',
]);
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git']);

const toPosix = (p) => p.split(sep).join('/');

/** Files whose contents are scanned for banned names (everything else is checked by name only). */
export function isTextPath(p) {
  return TEXT_EXT.has(extname(p).toLowerCase());
}

/** @param {string} relPath POSIX path relative to the repo root */
export function isShipped(relPath) {
  const p = toPosix(relPath);
  return SHIPPED_ROOTS.some((root) => p === root || p.startsWith(root + '/'));
}

/**
 * Paths are split on separators and underscores so `uth_felt.png` is caught;
 * content treats underscores as spaces so `UTH_MODE` is caught but `author` is not.
 * @param {{ path: string, content: string|null }[]} files
 * @returns {Violation[]}
 */
export function scanBannedNames(files) {
  /** @type {Violation[]} */
  const out = [];
  for (const { path, content } of files) {
    const nameHit = firstBannedMatch(path.replace(/[_\-./\\]/g, ' '));
    if (nameHit) out.push({ rule: 'banned-name', where: path, detail: `file name contains "${nameHit.text}"` });
    if (content != null) {
      const hit = firstBannedMatch(content.replace(/_/g, ' '));
      if (hit) {
        const line = content.slice(0, hit.index).split('\n').length;
        out.push({ rule: 'banned-name', where: `${path}:${line}`, detail: `contains "${hit.text.replace(/\s+/g, ' ')}"` });
      }
    }
  }
  return out;
}

/**
 * Evaluates an SPDX expression with correct precedence (AND binds tighter than OR,
 * parentheses group). Malformed expressions and `WITH` exceptions fail closed.
 */
export function spdxAllowed(expr, allowed) {
  if (!expr || typeof expr !== 'string') return false;
  const tokens = expr.match(/\(|\)|[^\s()]+/g) ?? [];
  let i = 0;
  const peek = () => tokens[i];
  const isOp = (t, op) => typeof t === 'string' && t.toUpperCase() === op;
  // orExpr := andExpr (OR andExpr)* ; andExpr := atom (AND atom)* ; atom := '(' orExpr ')' | id
  function orExpr() {
    let v = andExpr();
    while (isOp(peek(), 'OR')) { i++; const r = andExpr(); v = v || r; }
    return v;
  }
  function andExpr() {
    let v = atom();
    while (isOp(peek(), 'AND')) { i++; const r = atom(); v = v && r; }
    return v;
  }
  function atom() {
    const t = tokens[i++];
    if (t === undefined || t === ')' || isOp(t, 'AND') || isOp(t, 'OR')) throw new Error('bad spdx');
    if (t === '(') {
      const v = orExpr();
      if (tokens[i++] !== ')') throw new Error('bad spdx');
      return v;
    }
    if (isOp(peek(), 'WITH')) { i += 2; return false; }
    return allowed.has(t);
  }
  try {
    const v = orExpr();
    return i === tokens.length && v;
  } catch {
    return false;
  }
}

/**
 * @param {Record<string, { name: string, versions?: string[], license?: string }[]>} licensesJson
 *   shape of `pnpm licenses list --prod --json`
 * @returns {Violation[]}
 */
export function checkDependencyLicenses(licensesJson) {
  /** @type {Violation[]} */
  const out = [];
  for (const [license, pkgs] of Object.entries(licensesJson ?? {})) {
    for (const pkg of pkgs ?? []) {
      const lic = pkg.license ?? license;
      if (!spdxAllowed(lic, NPM_ALLOWED)) {
        out.push({
          rule: 'license',
          where: `${pkg.name}@${(pkg.versions ?? []).join(',')}`,
          detail: `license "${lic}" is not on the allowlist`,
        });
      }
    }
  }
  return out;
}

/**
 * @param {string[]} assetPaths repo-relative paths of files under packages/game/public
 * @param {{ assets?: Record<string, AssetEntry> }} manifest
 * @returns {Violation[]}
 */
export function checkAssetManifest(assetPaths, manifest) {
  /** @type {Violation[]} */
  const out = [];
  const assets = manifest?.assets ?? {};
  for (const path of assetPaths) {
    const e = assets[path];
    const bad = (detail) => out.push({ rule: 'manifest', where: path, detail });
    if (!e) {
      bad('no entry in art/manifest.json');
      continue;
    }
    if (!e.source) bad('missing "source"');
    if (typeof e.ai_generated !== 'boolean') bad('missing boolean "ai_generated"');
    if (!ASSET_ALLOWED.has(e.license)) bad(`license "${e.license}" is not on the asset allowlist`);
    else if (e.license === 'OFL-1.1' && e.kind !== 'font') bad('OFL-1.1 is allowed for fonts only');
    else if (e.license === 'LicenseRef-Attribution' && !(typeof e.credit === 'string' && e.credit.trim())) bad('attribution license needs a "credit"');
  }
  return out;
}

// ---------------------------------------------------------------- CLI

function walk(absPath) {
  if (!existsSync(absPath)) return [];
  if (statSync(absPath).isFile()) return [absPath];
  return readdirSync(absPath, { withFileTypes: true }).flatMap((d) =>
    SKIP_DIRS.has(d.name) ? [] : walk(join(absPath, d.name)),
  );
}

function readForScan(absPath) {
  const rel = toPosix(relative(REPO, absPath));
  const content = isTextPath(absPath) ? readFileSync(absPath, 'utf8') : null;
  return { path: rel, content };
}

/** @param {{ error?: Error, status: number|null, stdout?: string, stderr?: string }} r a spawnSync result */
export function parseLicensesOutput(r) {
  if (r.error) return { error: `could not run pnpm licenses: ${r.error.message}` };
  if (r.status !== 0) return { error: `pnpm licenses exited ${r.status}: ${(r.stderr ?? '').trim().slice(0, 200)}` };
  const text = (r.stdout ?? '').trim();
  if (!text) return { json: {} };
  try {
    return { json: JSON.parse(text) };
  } catch {
    // pnpm prints a plain sentence instead of JSON when there are no production deps.
    if (/^No licenses/i.test(text)) return { json: {} };
    return { error: `unexpected pnpm licenses output: ${text.slice(0, 200)}` };
  }
}

function loadLicenses() {
  return parseLicensesOutput(
    spawnSync('pnpm', ['licenses', 'list', '--prod', '--json', '--recursive'], { cwd: REPO, encoding: 'utf8' }),
  );
}

function report(violations) {
  for (const v of violations) console.error(`✖ [${v.rule}] ${v.where} — ${v.detail}`);
}

function runFull() {
  const shipped = SHIPPED_ROOTS.flatMap((root) => walk(join(REPO, root))).map(readForScan);
  const violations = scanBannedNames(shipped);

  const lic = loadLicenses();
  if (lic.error) violations.push({ rule: 'license', where: 'pnpm licenses', detail: lic.error });
  else violations.push(...checkDependencyLicenses(lic.json));

  const manifestPath = join(REPO, 'art', 'manifest.json');
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { assets: {} };
  const assetPaths = walk(join(REPO, 'packages/game/public')).map((p) => toPosix(relative(REPO, p)));
  violations.push(...checkAssetManifest(assetPaths, manifest));

  if (violations.length) {
    report(violations);
    console.error(`guardrails: ${violations.length} violation(s)`);
    return 1;
  }
  console.log('guardrails: OK');
  return 0;
}

function scanGivenFiles(paths) {
  const files = paths
    .map((p) => resolve(p))
    .filter((abs) => existsSync(abs))
    .map((abs) => realpathSync(abs))
    .filter((abs) => statSync(abs).isFile() && isShipped(toPosix(relative(REPO, abs))))
    .map(readForScan);
  return scanBannedNames(files);
}

function runNamesOnly(paths) {
  const v = scanGivenFiles(paths);
  if (v.length) {
    report(v);
    return 1;
  }
  return 0;
}

function runHook() {
  let filePath;
  try {
    filePath = JSON.parse(readFileSync(0, 'utf8'))?.tool_input?.file_path;
  } catch {
    return 0;
  }
  if (typeof filePath !== 'string') return 0;
  const v = scanGivenFiles([filePath]);
  if (v.length) {
    report(v);
    console.error('Guardrail 1: player-facing files must not use the trademarked game names. Rename it.');
    return 2;
  }
  return 0;
}

const isMain = Boolean(process.argv[1]) && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  const [mode, ...rest] = process.argv.slice(2);
  const code = mode === '--hook' ? runHook() : mode === '--names-only' ? runNamesOnly(rest) : runFull();
  process.exit(code);
}
