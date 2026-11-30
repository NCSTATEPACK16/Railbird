import { describe, expect, it } from 'vitest';

// Guardrail 5: packages/core stays pure (no Phaser, DOM, Capacitor or Node built-ins).

const sources = import.meta.glob<string>('../src/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const tsconfigText = Object.values(
  import.meta.glob<string>('../tsconfig.json', { query: '?raw', import: 'default', eager: true }),
)[0];

const ALLOWED_PACKAGES = ['phe'];
const BANNED_SPECIFIER = /phaser|capacitor|^node:|^(fs|path|os|crypto|child_process|worker_threads)$/i;
const BROWSER_GLOBAL = /\b(window|document|navigator|localStorage|sessionStorage)\s*\./;
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*)['"`]([^'"`]+)['"`]/g;

function violations(file: string, text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(SPECIFIER)) {
    const spec = match[1] ?? '';
    const relative = spec.startsWith('./') || spec.startsWith('../');
    const pkg = spec.split('/')[0] ?? '';
    if (BANNED_SPECIFIER.test(spec)) found.push(`${file}: banned import "${spec}"`);
    else if (!relative && !ALLOWED_PACKAGES.includes(pkg)) found.push(`${file}: unlisted import "${spec}"`);
  }
  if (BROWSER_GLOBAL.test(text)) found.push(`${file}: uses a browser global`);
  return found;
}

describe('core purity', () => {
  it('finds the core sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(2);
  });

  it('imports only relative modules and allowlisted packages', () => {
    const all = Object.entries(sources).flatMap(([file, text]) => violations(file, text));
    expect(all).toEqual([]);
  });

  it('flags Phaser, Capacitor, Node built-ins and DOM globals', () => {
    expect(violations('x.ts', "import Phaser from 'phaser';")).toHaveLength(1);
    expect(violations('x.ts', "import { Haptics } from '@capacitor/haptics';")).toHaveLength(1);
    expect(violations('x.ts', "import { readFileSync } from 'node:fs';")).toHaveLength(1);
    expect(violations('x.ts', "const m = await import('fs');")).toHaveLength(1);
    expect(violations('x.ts', "import 'lodash';")).toHaveLength(1);
    expect(violations('x.ts', 'const w = window.innerWidth;')).toHaveLength(1);
    expect(violations('x.ts', "import'phaser';")).toHaveLength(1);
    expect(violations('x.ts', 'const h = await import(`@capacitor/haptics`);')).toHaveLength(1);
    expect(violations('x.ts', "import { a } from './a';\nimport e from 'phe/lib/evaluator7.js';")).toEqual([]);
  });

  it('keeps the DOM lib out of the core tsconfig', () => {
    expect(tsconfigText).toBeDefined();
    const config = JSON.parse(tsconfigText ?? '{}') as { compilerOptions?: { lib?: string[]; types?: string[] } };
    const lib = config.compilerOptions?.lib ?? [];
    expect(lib.length).toBeGreaterThan(0);
    expect(lib.filter((l) => /dom/i.test(l))).toEqual([]);
    expect(config.compilerOptions?.types).toEqual([]);
  });
});
