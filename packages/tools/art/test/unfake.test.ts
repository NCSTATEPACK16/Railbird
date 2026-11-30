import { describe, expect, it } from 'vitest';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createImage, writePng } from '../lib/image.ts';
import { findOnPath, unfakeEngine } from '../lib/unfake.ts';
import { tempDir } from './helpers.ts';

describe('unfake CLI adapter', () => {
  it('runs `detect` then `downscale -s <scale> -m dominant -o <out>` and reads the result', () => {
    const bin = tempDir('rb-fakebin-');
    const log = join(bin, 'calls.log');
    const fixture = join(bin, 'small.png');
    writePng(fixture, createImage(5, 4, [1, 2, 3, 255]));
    const fake = join(bin, 'unfake');
    writeFileSync(
      fake,
      `#!/bin/sh
echo "$@" >> "${log}"
case "$1" in
  detect) echo "4.25" ;;
  downscale) while [ $# -gt 0 ]; do if [ "$1" = "-o" ]; then cp "${fixture}" "$2"; fi; shift; done ;;
esac
`,
    );
    chmodSync(fake, 0o755);

    const work = tempDir();
    const r = unfakeEngine(fake)(createImage(20, 16, [9, 9, 9, 255]), work);
    expect(r.engine).toBe('unfake');
    expect(r.scale).toBe(4.25);
    expect([r.image.width, r.image.height]).toEqual([5, 4]);

    const calls = readFileSync(log, 'utf8').trim().split('\n');
    expect(calls[0]).toMatch(/^detect \S+\.png$/);
    expect(calls[1]).toMatch(/^downscale \S+\.png -s 4\.25 -m dominant -o \S+\.png$/);
  });

  it('fails clearly when unfake prints something unexpected', () => {
    const bin = tempDir('rb-fakebin-');
    const fake = join(bin, 'unfake');
    writeFileSync(fake, '#!/bin/sh\necho "nope"\n');
    chmodSync(fake, 0o755);
    expect(() => unfakeEngine(fake)(createImage(4, 4), tempDir())).toThrow(/unfake detect.*nope/);
  });

  it('findOnPath returns null for a missing binary', () => {
    expect(findOnPath('definitely-not-a-real-binary-rb')).toBeNull();
    expect(findOnPath('sh')).toMatch(/\/sh$/);
  });
});
