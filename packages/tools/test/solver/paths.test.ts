import { describe, expect, it } from 'vitest';
import { outputPaths } from '../../solver/paths';

describe('outputPaths', () => {
  const repo = '/repo';
  const here = '/repo/packages/tools/solver';

  it('writes a full solve to the committed locations', () => {
    expect(outputPaths({ smoke: false, repo, here })).toEqual({
      preflop: '/repo/packages/core/src/data/preflop.json',
      dir: '/repo/packages/tools/solver/out',
    });
  });

  it('writes anywhere --out says', () => {
    expect(outputPaths({ smoke: true, outDir: '/tmp/x', repo, here })).toEqual({
      preflop: '/tmp/x/preflop.json',
      dir: '/tmp/x',
    });
  });

  it('refuses a smoke run that would overwrite the committed outputs', () => {
    expect(() => outputPaths({ smoke: true, repo, here })).toThrow(/--out/);
  });
});
