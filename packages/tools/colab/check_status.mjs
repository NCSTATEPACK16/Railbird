#!/usr/bin/env node
/**
 * Reads live Colab 5-minute heartbeat status files (status_01..03.json) and any error logs
 * from Google Drive folder Railbird_v2_Colab (ID: 13lhp3ucY8-jGteuTyZ9xzFZqdqG6Ph6L).
 *
 * Usage: node packages/tools/colab/check_status.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT_ID = process.env.RAILBIRD_COLAB_DRIVE_ID ?? '13lhp3ucY8-jGteuTyZ9xzFZqdqG6Ph6L';

function gdrive(args) {
  return execFileSync('gdrive', args, { encoding: 'utf8' });
}

const files = JSON.parse(gdrive(['readonly', 'ls', ROOT_ID, '--json']));
const statusFiles = files
  .filter((f) => /^(status_\d+\.json|error_\d+\.log)$/.test(f.name))
  .sort((a, b) => a.name.localeCompare(b.name));

if (statusFiles.length === 0) {
  console.log('No Colab status files found yet in Railbird_v2_Colab/. Start Notebook 1 in Colab to begin.');
  process.exit(0);
}

for (const f of statusFiles) {
  const tmp = join(tmpdir(), `railbird-${f.name}`);
  gdrive(['readonly', 'download', f.id, '--out', tmp]);
  const content = readFileSync(tmp, 'utf8');
  unlinkSync(tmp);
  console.log(`\n=== ${f.name} (modified ${f.modifiedTime}) ===`);
  console.log(content.trim());
}
