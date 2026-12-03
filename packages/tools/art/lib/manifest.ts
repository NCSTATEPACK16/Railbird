// art/manifest.json: one entry per shipped file, keyed by repo-relative path (see art/manifest.schema.json).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './paths.ts';

export type Chroma = '#00FF00' | '#00FFFF';
export type AssetLicense =
  | 'CC0-1.0' | 'MIT' | 'CC-BY-4.0' | 'LicenseRef-Railbird-ARR' | 'LicenseRef-Attribution' | 'OFL-1.1';

export type AssetEntry = {
  source: string;
  license: AssetLicense;
  ai_generated: boolean;
  kind?: 'image' | 'audio' | 'font' | 'data';
  credit?: string;
  prompt?: string;
  native?: { w: number; h: number };
  frames?: number;
  chroma?: Chroma;
  /** "rail": sheet cells stand behind a felt panel; ingest crops each at the top of its rail (lib/bust.ts). */
  crop?: 'rail';
};

export type Manifest = { $schema?: string; assets: Record<string, AssetEntry> };

export const DEFAULT_MANIFEST = join(REPO_ROOT, 'art', 'manifest.json');
export const PUBLIC_ASSETS = 'packages/game/public/assets';

/** Convention: `art/raw/<name>/` ships as `packages/game/public/assets/<name>.png` (+ `.json` atlas data). */
export const assetPath = (name: string): string => `${PUBLIC_ASSETS}/${name}.png`;

export function entryForAsset(manifest: Manifest, name: string): AssetEntry | undefined {
  return manifest.assets[assetPath(name)];
}

export function loadManifest(path: string = DEFAULT_MANIFEST): Manifest {
  if (!existsSync(path)) throw new Error(`Manifest not found: ${path}`);
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    throw new Error(`${path}: invalid JSON (${(e as Error).message})`);
  }
  const m = json as Partial<Manifest>;
  if (!m || typeof m !== 'object' || typeof m.assets !== 'object' || m.assets === null) {
    throw new Error(`${path}: expected an object with an "assets" map`);
  }
  return m as Manifest;
}
