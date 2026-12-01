import { describe, expect, it } from 'vitest';
import { renderAssetsTable, replaceAssetsTable } from '../lib/credits.ts';
import type { Manifest } from '../lib/manifest.ts';

const manifest: Manifest = {
  assets: {
    'packages/game/public/assets/cards.png': {
      source: 'Gemini (Nano Banana Pro), hand-edited by John', license: 'LicenseRef-Railbird-ARR', ai_generated: true,
      prompt: 'art/raw/cards/prompt.txt', native: { w: 52, h: 72 }, frames: 4,
    },
    'packages/game/public/audio/chip.ogg': {
      source: 'Kenney | Casino Audio', license: 'LicenseRef-Attribution', ai_generated: false, kind: 'audio',
      credit: 'Kenney (kenney.nl)',
    },
  },
};

const HEADER = '| Item | Source | License | AI-generated | Prompt |\n|---|---|---|---|---|';

describe('renderAssetsTable', () => {
  it('renders one sorted row per manifest entry', () => {
    expect(renderAssetsTable(manifest)).toBe(
      `${HEADER}\n` +
        '| `assets/cards.png` | Gemini (Nano Banana Pro), hand-edited by John | LicenseRef-Railbird-ARR | yes | `art/raw/cards/prompt.txt` |\n' +
        '| `audio/chip.ogg` | Kenney \\| Casino Audio — Kenney (kenney.nl) | LicenseRef-Attribution | no | — |\n',
    );
  });

  it('keeps a backtick inside a code span intact', () => {
    const m: Manifest = { assets: { 'packages/game/public/assets/a.png': { source: 's', license: 'MIT', ai_generated: false, prompt: 'art/raw/odd`name/prompt.txt' } } };
    expect(renderAssetsTable(m)).toContain('| `` art/raw/odd`name/prompt.txt `` |');
  });

  it('renders just the header for an empty manifest', () => {
    expect(renderAssetsTable({ assets: {} })).toBe(`${HEADER}\n`);
  });
});

describe('replaceAssetsTable', () => {
  const md = '# Credits\n\n## Assets\n\n`art:credits` regenerates this table.\n\n' + HEADER + '\n| old | row | x | no | — |\n\n## Later\nkeep me\n';

  it('replaces only the table under ## Assets and is idempotent', () => {
    const table = renderAssetsTable(manifest);
    const once = replaceAssetsTable(md, table);
    expect(once).toContain('`art:credits` regenerates this table.');
    expect(once).not.toContain('| old |');
    expect(once).toContain('`assets/cards.png`');
    expect(once).toMatch(/\n\n## Later\nkeep me\n$/);
    expect(replaceAssetsTable(once, table)).toBe(once);
  });

  it('appends the table when the section has none yet', () => {
    const out = replaceAssetsTable('# Credits\n\n## Assets\n\nText.\n', renderAssetsTable({ assets: {} }));
    expect(out).toBe(`# Credits\n\n## Assets\n\nText.\n\n${HEADER}\n`);
  });

  it('throws when there is no ## Assets section', () => {
    expect(() => replaceAssetsTable('# Credits\n', 'x')).toThrow(/## Assets/);
  });
});
