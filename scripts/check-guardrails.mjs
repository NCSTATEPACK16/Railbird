#!/usr/bin/env node
// Enforces PROJECT_BRIEF guardrails 1 (no trademarked names in shipped files)
// and 6 (permissive licenses only; every shipped asset credited).
// Zero npm dependencies on purpose: it must run before `pnpm install` finishes.
//
// Usage:
//   node scripts/check-guardrails.mjs                 full check (exit 1 on violations)
//   node scripts/check-guardrails.mjs --names-only f… banned-name scan of the given shipped files
//   node scripts/check-guardrails.mjs --hook          Claude Code PostToolUse hook (stdin JSON; exit 2 on violations)

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** @typedef {{ rule: 'banned-name'|'license'|'manifest', where: string, detail: string }} Violation */
/** @typedef {{ source: string, license: string, ai_generated: boolean, kind?: 'image'|'audio'|'font'|'data', credit?: string, prompt?: string }} AssetEntry */

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));

export const BANNED_PATTERN = /ultimate\s+texas|ultimate\s+hold|\buth\b|hoyle/i;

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

const TEXT_EXT = new Set(['.ts', '.js', '.mjs', '.json', '.html', '.css', '.txt', '.md', '.fnt', '.xml', '.glsl', '.frag', '.vert']);
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git']);

const toPosix = (p) => p.split(sep).join('/');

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
    const nameHit = path.replace(/[_\-./\\]/g, ' ').match(BANNED_PATTERN);
    if (nameHit) out.push({ rule: 'banned-name', where: path, detail: `file name contains "${nameHit[0]}"` });
    if (content != null) {
      const hit = content.replace(/_/g, ' ').match(BANNED_PATTERN);
      if (hit) {
        const line = content.slice(0, hit.index).split('\n').length;
        out.push({ rule: 'banned-name', where: `${path}:${line}`, detail: `contains "${hit[0].replace(/\s+/g, ' ')}"` });
      }
    }
  }
  return out;
}

/** True if any OR-branch of the SPDX expression has every AND-part allowed. */
export function spdxAllowed(expr, allowed) {
  if (!expr || typeof expr !== 'string') return false;
  return expr
    .replace(/[()]/g, ' ')
    .trim()
    .split(/\s+OR\s+/i)
    .some((branch) => branch.split(/\s+AND\s+/i).every((part) => allowed.has(part.trim())));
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
    else if (e.license === 'LicenseRef-Attribution' && !e.credit) bad('attribution license needs a "credit"');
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
  const content = TEXT_EXT.has(extname(absPath).toLowerCase()) ? readFileSync(absPath, 'utf8') : null;
  return { path: rel, content };
}

function loadLicenses() {
  const r = spawnSync('pnpm', ['licenses', 'list', '--prod', '--json', '--recursive'], { cwd: REPO, encoding: 'utf8' });
  if (r.error) return { error: `could not run pnpm licenses: ${r.error.message}` };
  const text = (r.stdout ?? '').trim();
  if (!text || /no licenses/i.test(text)) return { json: {} };
  try {
    return { json: JSON.parse(text) };
  } catch {
    return { error: `unexpected pnpm licenses output: ${text.slice(0, 200)}` };
  }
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
    .filter((abs) => existsSync(abs) && statSync(abs).isFile() && isShipped(toPosix(relative(REPO, abs))))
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

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [mode, ...rest] = process.argv.slice(2);
  const code = mode === '--hook' ? runHook() : mode === '--names-only' ? runNamesOnly(rest) : runFull();
  process.exit(code);
}
