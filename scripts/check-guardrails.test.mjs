import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  scanBannedNames,
  isShipped,
  spdxAllowed,
  NPM_ALLOWED,
  checkDependencyLicenses,
  checkAssetManifest,
  parseLicensesOutput,
  isTextPath,
  ASSET_ALLOWED,
} from './check-guardrails.mjs';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const SCRIPT = join(REPO, 'scripts', 'check-guardrails.mjs');

test('banned names: hits', () => {
  for (const c of ["Ultimate Texas Hold'em", 'ULTIMATE  HOLD', 'ultimate\ntexas', 'UTH mode', 'hoyle']) {
    assert.equal(scanBannedNames([{ path: 'packages/game/src/a.ts', content: c }]).length, 1, c);
  }
});

test('banned names: word-boundary non-hits', () => {
  for (const c of ['author', 'OAuth', 'south', 'Bluetooth', 'uthe']) {
    assert.equal(scanBannedNames([{ path: 'packages/game/src/a.ts', content: c }]).length, 0, c);
  }
});

test('banned name in a binary file name is caught', () => {
  const v = scanBannedNames([{ path: 'packages/game/public/assets/uth_felt.png', content: null }]);
  assert.equal(v.length, 1);
  assert.equal(v[0].rule, 'banned-name');
});

test('isShipped', () => {
  assert.ok(isShipped('packages/game/src/x.ts'));
  assert.ok(isShipped('packages/game/index.html'));
  assert.ok(!isShipped('docs/PLAN.md'));
  assert.ok(!isShipped('PROJECT_BRIEF.md'));
  assert.ok(!isShipped('art/concept/modes_mock_DO_NOT_ATTACH.jpg'));
  assert.ok(!isShipped('packages/game/srcfoo/x.ts'));
});

test('spdx expressions', () => {
  assert.ok(spdxAllowed('MIT', NPM_ALLOWED));
  assert.ok(spdxAllowed('(MIT OR GPL-3.0)', NPM_ALLOWED));
  for (const e of ['GPL-3.0', 'MIT AND GPL-3.0', 'AGPL-3.0-only', 'UNLICENSED', 'Unknown', '']) {
    assert.ok(!spdxAllowed(e, NPM_ALLOWED), e);
  }
});

test('dependency licenses', () => {
  const json = {
    MIT: [{ name: 'a', versions: ['1.0.0'] }],
    'GPL-3.0': [{ name: 'bad', versions: ['2.0.0'] }],
  };
  const v = checkDependencyLicenses(json);
  assert.equal(v.length, 1);
  assert.match(v[0].where, /bad@2\.0\.0/);
});

test('asset manifest', () => {
  const m = {
    assets: {
      'packages/game/public/assets/ok.png': { source: 'Gemini + hand edit', license: 'LicenseRef-Railbird-ARR', ai_generated: true },
      'packages/game/public/fonts/m5x7.png': { source: 'itch.io', license: 'CC0-1.0', ai_generated: false, kind: 'font' },
      'packages/game/public/fonts/ui.woff2': { source: 'x', license: 'OFL-1.1', ai_generated: false, kind: 'font' },
      'packages/game/public/assets/ofl.png': { source: 'x', license: 'OFL-1.1', ai_generated: false, kind: 'image' },
      'packages/game/public/assets/attr.png': { source: 'x', license: 'LicenseRef-Attribution', ai_generated: false },
    },
  };
  const paths = [...Object.keys(m.assets), 'packages/game/public/assets/missing.png'];
  const where = checkAssetManifest(paths, m).map((v) => v.where).sort();
  assert.deepEqual(where, [
    'packages/game/public/assets/attr.png',
    'packages/game/public/assets/missing.png',
    'packages/game/public/assets/ofl.png',
  ]);
});

function runHook(stdin) {
  return spawnSync(process.execPath, [SCRIPT, '--hook'], { input: stdin, encoding: 'utf8' });
}

test('hook mode: non-shipped path, missing file, bad stdin all exit 0', () => {
  const cases = [
    JSON.stringify({ tool_input: { file_path: join(REPO, 'docs/x.md') } }),
    JSON.stringify({ tool_input: { file_path: join(REPO, 'packages/game/src/gone.ts') } }),
    'not json',
  ];
  for (const c of cases) assert.equal(runHook(c).status, 0, c);
});

test('hook mode: shipped file with banned name exits 2', () => {
  const tmp = join(REPO, 'packages/game/src/__guardrail_tmp__.ts');
  writeFileSync(tmp, 'export const x = "Hoyle";\n');
  try {
    const r = runHook(JSON.stringify({ tool_input: { file_path: tmp } }));
    assert.equal(r.status, 2);
    assert.match(r.stderr, /hoyle/i);
  } finally {
    rmSync(tmp, { force: true });
  }
});

// ---- Final-review regressions ----

test('banned names: hyphenated, camelCase and URL forms are caught', () => {
  const hits = [
    'Pocket4xUTH', 'pocket4xuth.save', 'isUTH', 'uthMode', 'UthMode', 'UTH2', 'U.T.H.',
    'ultimate-texas-holdem', 'UltimateTexasHoldem', 'https://example.com/ultimate-texas-hold-em/',
  ];
  for (const c of hits) {
    assert.equal(scanBannedNames([{ path: 'packages/game/src/a.ts', content: c }]).length, 1, c);
  }
  assert.equal(scanBannedNames([{ path: 'packages/game/public/UTHfelt.png', content: null }]).length, 1, 'UTHfelt.png');
});

test('banned names: lookalike words are still not flagged', () => {
  for (const c of ['AUTH', 'SOUTH', 'TRUTH', 'YOUTH', 'MOUTHWASH', 'Uther', 'truthy', 'mouth', 'OAuth2']) {
    assert.equal(scanBannedNames([{ path: 'packages/game/src/a.ts', content: c }]).length, 0, c);
  }
});

test('spdx: operator precedence with parentheses', () => {
  assert.ok(!spdxAllowed('(MIT OR Apache-2.0) AND GPL-3.0', NPM_ALLOWED));
  assert.ok(spdxAllowed('(MIT OR Apache-2.0) AND ISC', NPM_ALLOWED));
  assert.ok(spdxAllowed('MIT OR (GPL-3.0 AND ISC)', NPM_ALLOWED));
  assert.ok(!spdxAllowed('(MIT', NPM_ALLOWED));
  assert.ok(!spdxAllowed('MIT AND', NPM_ALLOWED));
});

test('license loader output: failures fail closed', () => {
  assert.ok(parseLicensesOutput({ status: 1, stdout: '', stderr: 'boom' }).error);
  assert.ok(parseLicensesOutput({ error: new Error('ENOENT'), status: null, stdout: '' }).error);
  assert.deepEqual(parseLicensesOutput({ status: 0, stdout: 'No licenses in packages found' }).json, {});
  const withPhrase = JSON.stringify({ MIT: [{ name: 'x', versions: ['1'], description: 'has no licenses issues' }] });
  assert.deepEqual(Object.keys(parseLicensesOutput({ status: 0, stdout: withPhrase }).json), ['MIT']);
  assert.ok(parseLicensesOutput({ status: 0, stdout: 'garbage' }).error);
});

test('text files include svg, tsx, yaml and web manifests', () => {
  for (const p of ['a.svg', 'a.tsx', 'a.jsx', 'a.cjs', 'a.mts', 'a.yml', 'a.yaml', 'site.webmanifest', 'a.csv', 'a.ts']) {
    assert.ok(isTextPath(p), p);
  }
  for (const p of ['a.png', 'a.ogg', 'a.woff2']) assert.ok(!isTextPath(p), p);
});

test('script works when invoked through a symlinked repo path', () => {
  const link = join(mkdtempSync(join(tmpdir(), 'rb-link-')), 'repo');
  symlinkSync(REPO, link, 'dir');
  const tmp = join(REPO, 'packages/game/src/__guardrail_link_tmp__.ts');
  writeFileSync(tmp, 'export const x = "Hoyle";\n');
  try {
    const viaLink = join(link, 'packages/game/src/__guardrail_link_tmp__.ts');
    const hook = spawnSync(process.execPath, [join(link, 'scripts/check-guardrails.mjs'), '--hook'], {
      input: JSON.stringify({ tool_input: { file_path: viaLink } }),
      encoding: 'utf8',
    });
    assert.equal(hook.status, 2, hook.stderr);
    const names = spawnSync(process.execPath, [join(link, 'scripts/check-guardrails.mjs'), '--names-only', viaLink], { encoding: 'utf8' });
    assert.equal(names.status, 1, names.stderr);
  } finally {
    rmSync(tmp, { force: true });
    rmSync(dirname(link), { recursive: true, force: true });
  }
});

test('license enum in art/manifest.schema.json equals ASSET_ALLOWED', () => {
  const schema = JSON.parse(readFileSync(join(REPO, 'art', 'manifest.schema.json'), 'utf8'));
  const enumValues = schema.$defs.AssetEntry.properties.license.enum;
  assert.deepEqual([...enumValues].sort(), [...ASSET_ALLOWED].sort());
});

test('whitespace-only credit fails the LicenseRef-Attribution check', () => {
  const path = 'packages/game/public/assets/attr.png';
  for (const credit of ['   ', '\t\n', '']) {
    const m = { assets: { [path]: { source: 'x', license: 'LicenseRef-Attribution', ai_generated: false, credit } } };
    const v = checkAssetManifest([path], m);
    assert.equal(v.length, 1, JSON.stringify(credit));
    assert.match(v[0].detail, /credit/);
  }
});
