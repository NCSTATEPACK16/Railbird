import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assetPath, entryForAsset, loadManifest } from '../lib/manifest.ts';
import { tempDir } from './helpers.ts';

describe('manifest', () => {
  it('maps an asset name to its shipped path', () => {
    expect(assetPath('cards')).toBe('packages/game/public/assets/cards.png');
  });

  it('finds the entry for an asset', () => {
    const m = {
      assets: {
        'packages/game/public/assets/cards.png': {
          source: 'procedural', license: 'LicenseRef-Railbird-ARR' as const, ai_generated: false,
          native: { w: 52, h: 72 }, frames: 4,
        },
      },
    };
    expect(entryForAsset(m, 'cards')?.native).toEqual({ w: 52, h: 72 });
    expect(entryForAsset(m, 'chips')).toBeUndefined();
  });

  it('loads a manifest file and names the file on bad JSON', () => {
    const d = tempDir();
    writeFileSync(join(d, 'ok.json'), '{"assets":{}}');
    expect(loadManifest(join(d, 'ok.json'))).toEqual({ assets: {} });
    writeFileSync(join(d, 'bad.json'), '{');
    expect(() => loadManifest(join(d, 'bad.json'))).toThrow(/bad\.json/);
  });
});
