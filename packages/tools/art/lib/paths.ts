import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Repo root: packages/tools/art/lib → ../../../.. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
